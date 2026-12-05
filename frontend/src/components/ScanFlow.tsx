import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { entryReviewImpact, type Rulebook } from '../../../src/engine';
import { TARGETS } from '../../../src/engine/types';
import { readBooklet } from '../api/bookletReader';
import { getRulebook } from '../api/engine';
import { parseDate } from '../domain/parse';
import { entryReviewFields } from '../domain/payload';
import { correctionBaseline, doseNeedsConfirmation, isDateCorrection, scanBlocker, scanExclusion, scanTier } from '../domain/scanReview';
import { DISPLAY_CODE } from '../domain/vaccines';
import { DICTS, fmt, forAudience, formatDate } from '../i18n';
import { useStore } from '../store';
import { VACCINE_CODES, type Dose, type VaccineCode } from '../types';
import { BookletCamera } from './BookletCamera';
import { DateField } from './DatePicker';
import { BookletArt } from './Glyphs';
import { Button, Icon, IconButton, cx } from './ui';
import type { Dict } from '../i18n';

type Stage = 'pick' | 'reading' | 'review';
/** Page 1 free text as read. Shown for review only; never parsed or passed on. */
interface PageNotes {
  allergies: string | null;
  remarks: string | null;
}
const NO_NOTES: PageNotes = { allergies: null, remarks: null };
interface Row extends Dose {
  key: string;
  storedId?: string;
  dateText: string;
  dateBad: boolean;
  /** See `correctionBaseline`. */
  dateBaseline: string | null;
  /** A row without reader evidence whose date the pharmacist corrected: counts as confirmed while it holds. */
  dateCorrected?: boolean;
  /** Unset until first shown; then fixed, starting open for rows the engine cannot use. */
  previewOpen?: boolean;
  excluded?: boolean;
}

const isDateIssue = (issue: string) => /\b(?:date|year)\b/.test(issue);
const fuzzyProductIssue = 'fuzzy-matched product from OCR — please verify';
const productIssues = new Set(['product', 'approximateProduct']);
const reviewField = 'aria-invalid:border-review aria-invalid:text-review aria-invalid:placeholder:text-review aria-invalid:focus:border-review aria-invalid:focus:ring-1 aria-invalid:focus:ring-review';
const SCAN_TIMEOUT_MS = 55_000;

function issueLabel(issue: string): keyof Dict['ui']['scanIssue'] {
  if (issue === 'date precedes recorded birth year') return 'dateBeforeBirth';
  if (isDateIssue(issue)) return 'date';
  if (issue === fuzzyProductIssue) return 'approximateProduct';
  if (issue.includes('product text') || issue === 'unrecognized vaccine product') return 'product';
  if (issue === 'self-reported/copied entry') return 'selfReported';
  if (issue === 'no official stamp (signature only)') return 'signatureOnly';
  if (issue === 'no stamp or signature') return 'noStamp';
  if (issue === 'handwritten entry without sticker or lot') return 'handwritten';
  return 'other';
}

const toRow = (d: Dose, key: string, storedId?: string): Row => ({
  ...d,
  key,
  storedId,
  dateText: d.date ? formatDate(d.date, d.date_precision) : '',
  dateBad: false,
  dateBaseline: correctionBaseline(d),
});

export function ScanFlow() {
  const dialog = useStore((s) => s.scanDialog);
  const setDialog = useStore((s) => s.setScanDialog);
  const addScanned = useStore((s) => s.addScanned);
  const updateScanned = useStore((s) => s.updateScanned);
  const lang = useStore((s) => s.lang);
  const audience = useStore((s) => s.audience);
  const today = useStore((s) => s.values.consultation_date as string);
  const knownBirthDate = useStore((s) => s.values.birth_date as string | undefined);
  const editId = dialog?.kind === 'edit' ? dialog.scanId : undefined;
  const t = DICTS[lang];

  const [stage, setStage] = useState<Stage>('pick');
  const [image, setImage] = useState<string | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [rulebook, setRulebook] = useState<Rulebook | null>(null);
  const [removedIds, setRemovedIds] = useState<string[]>([]);
  const [readingRows, setReadingRows] = useState<Row[]>([]);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState<{ page: number; total: number } | null>(null);
  const [birthText, setBirthText] = useState('');
  const [birthInclude, setBirthInclude] = useState(true);
  const [error, setError] = useState<'scanNoEntries' | 'scanFailed' | 'scanTimedOut' | null>(null);
  const [notes, setNotes] = useState<PageNotes>(NO_NOTES);
  const fileRef = useRef<HTMLInputElement>(null);
  const birthEdited = useRef(false);
  const exclusionActionFocus = useRef<string | null>(null);
  const run = useRef(0);
  const readTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    setImage(null);
    setCameraOpen(false);
    setReadingRows([]);
    setRemovedIds([]);
    setProgress(null);
    setNotes(NO_NOTES);
    setError(null);
    setBirthInclude(true);
    birthEdited.current = false;
    const { doses, stream, values } = useStore.getState();
    const scan = editId ? stream.find((item) => item.id === editId) : undefined;
    setStage(scan?.type === 'scan' ? 'review' : 'pick');
    setRows(scan?.type === 'scan' ? doses.filter((dose) => scan.doseIds.includes(dose.id)).map((dose) => toRow(dose, dose.id, dose.id)) : []);
    setBirthText(scan?.type === 'scan' ? formatDate(values.birth_date as string | undefined) : '');
    if (!dialog) return;
    let cancelled = false;
    void getRulebook().then((result) => {
      if (!cancelled && result.ok) setRulebook(result.rulebook);
    });
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setDialog(null);
    window.addEventListener('keydown', onKey);
    return () => {
      cancelled = true;
      run.current++;
      clearTimeout(readTimer.current);
      window.removeEventListener('keydown', onKey);
    };
  }, [dialog, editId, setDialog]);

  useLayoutEffect(() => {
    if (!exclusionActionFocus.current) return;
    document.getElementById(exclusionActionFocus.current)?.focus();
    exclusionActionFocus.current = null;
  }, [rows]);

  useEffect(() => () => void (image && URL.revokeObjectURL(image)), [image]);

  async function start(source: File[], append = false) {
    const id = ++run.current;
    setCameraOpen(false);
    setImage(URL.createObjectURL(source[0]));
    setReadingRows([]);
    if (!append) setNotes(NO_NOTES);
    setError(null);
    setStage('reading');
    const timer = setTimeout(() => {
      if (id !== run.current) return;
      run.current++;
      setError('scanTimedOut');
      setStage(append ? 'review' : 'pick');
      setImage(null);
      setReadingRows([]);
      setProgress(null);
    }, SCAN_TIMEOUT_MS);
    readTimer.current = timer;
    try {
      const read = await readBooklet(
        source,
        (dose, i) => {
          if (id === run.current) setReadingRows((r) => [...r, toRow(dose, `${id}-${i}`)]);
        },
        (stage) => {
          if (id !== run.current) return;
          const match = /^paddle:page-(\d+)\/(\d+)$/.exec(stage);
          if (match) setProgress({ page: Number(match[1]), total: Number(match[2]) });
        },
      );
      if (id !== run.current) return;
      if (!read.doses.length && !read.birthDate) {
        setError('scanNoEntries');
        setStage(append ? 'review' : 'pick');
        return;
      }
      const additions = read.doses.map((dose, i) => toRow(dose, `${id}-${i}`));
      setRows((current) => append ? [...current, ...additions] : additions);
      if (!append) {
        birthEdited.current = false;
        setBirthText(formatDate(read.birthDate));
        setBirthInclude(true);
        setNotes({ allergies: read.allergiesRaw, remarks: read.remarksRaw });
      } else if (!birthEdited.current && read.birthDate) {
        setBirthText((current) => current.trim() ? current : formatDate(read.birthDate));
      }
      setStage('review');
    } catch {
      if (id !== run.current) return;
      setError('scanFailed');
      setStage(append ? 'review' : 'pick');
    } finally {
      clearTimeout(timer);
      if (id === run.current) {
        setImage(null);
        setReadingRows([]);
        setProgress(null);
      }
    }
  }

  const imagesOf = (files: FileList | null | undefined) =>
    [...(files ?? [])].filter((f) => f.type.startsWith('image/')).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const birth = birthText.trim() ? parseDate(birthText, today, true) : null;
  const showBirth = !!editId || !knownBirthDate;
  const birthBad = showBirth && birthInclude && !!birthText.trim() && (!birth || birth.precision !== 'day' || birth.iso > today);
  const birthNeedsReview = birthInclude && (!birthText.trim() || birthBad);
  const birthLabel = editId ? t.params.birth_date.label : t.ui.scanBirthDate;
  const draftBirthDate = showBirth && !birthBad && birthInclude ? birth?.iso ?? null : null;
  const impactBirthDate = editId ? draftBirthDate : knownBirthDate ?? draftBirthDate;
  const vaccineList = new Intl.ListFormat(lang);

  function patch(key: string, change: Partial<Row>) {
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...change } : r)));
  }

  function editDate(row: Row, text: string) {
    const parsed = text.trim() ? parseDate(text, today, true) : null;
    if (!text.trim()) {
      return patch(row.key, {
        dateText: text, date: null, date_precision: 'unknown', dateBad: false, dateCorrected: false,
        reader: row.reader && { ...row.reader, correctedDate: false },
      });
    }
    if (!parsed || parsed.iso > today) return patch(row.key, { dateText: text, dateBad: true });
    // Retyping the same date or entering a partial one still needs Mark as checked, so an accidental
    // edit never confirms a doubtful date. Reverting a correction undoes it.
    const corrected = isDateCorrection(parsed, row.dateBaseline);
    patch(row.key, {
      dateText: text,
      date: parsed.iso,
      date_precision: parsed.precision,
      dateBad: false,
      reader: row.reader && { ...row.reader, correctedDate: corrected },
      // Rows without reader evidence (demo data) have no findings to clear: a new exact date confirms them.
      dateCorrected: !row.reader && corrected,
    });
  }

  function toggleExclusion(row: Row) {
    exclusionActionFocus.current = 'scan-exclusion-' + row.key;
    patch(row.key, { excluded: !row.excluded });
  }

  function toggleChecked(row: Row) {
    exclusionActionFocus.current = 'scan-check-' + row.key;
    patch(row.key, { confirmed: !row.confirmed });
  }

  function deleteRow({ key, storedId }: Row) {
    setRows((current) => current.filter((row) => row.key !== key));
    if (storedId) setRemovedIds((current) => [...current, storedId]);
  }

  function review(r: Row) {
    const current: Row = { ...r, confirmed: r.confirmed || !!r.dateCorrected, ...(r.dateBad && { date: null, date_precision: 'unknown' as const }) };
    const needsConfirmation = doseNeedsConfirmation(current);
    const entry = entryReviewFields(current);
    const blocker = scanBlocker(entry, today, impactBirthDate);
    // Checked: the pharmacist confirmed a row that needed it and nothing else blocks it (green toggle).
    const checked = r.confirmed && needsConfirmation && !blocker;
    const impact = entryReviewImpact(entry, TARGETS, today, impactBirthDate, rulebook);
    const partialDate = !!entry.date && entry.date_precision !== 'day';
    // Corrected fields drop the reader's warning about them; edited product text alone does not.
    const issues = [...new Set(r.reader?.issues.map(issueLabel))].filter((issue) =>
      !(r.reader?.correctedDate && (issue === 'date' || issue === 'dateBeforeBirth')) &&
      !(r.reader?.correctedVaccine && productIssues.has(issue)));
    if (!r.product?.trim() && !issues.includes('product')) issues.push('product');
    // A confirmed month- or year-only date and a self-reported entry are information.
    const info = (issue: string) => issue === 'selfReported' || (partialDate && issue === 'date' && entry.confirmed_by_pharmacist);
    const tier = scanTier({ blocker, optionalIssues: issues.filter((issue) => !info(issue)).length, checked });
    return { blocker, impact, issues, info, tier, needsConfirmation, checked };
  }

  const activeRows = rows.filter((row) => !row.excluded);
  const reviews = new Map(activeRows.map((row) => [row.key, review(row)]));
  const blockedRows = activeRows.filter((row) => reviews.get(row.key)!.tier === 'block');
  const toReview = blockedRows.length;

  // Rows the engine cannot use start open. Fix that once, so resolving a row never folds it away
  // under the pharmacist's cursor.
  useEffect(() => {
    if (!rows.some((row) => row.previewOpen === undefined)) return;
    setRows((rs) => rs.map((row) => row.previewOpen === undefined ? { ...row, previewOpen: reviews.get(row.key)?.tier === 'block' } : row));
  }, [rows]); // eslint-disable-line react-hooks/exhaustive-deps
  const blockedVaccines = (row: Row) =>
    reviews.get(row.key)!.impact?.targets.map((target) => t.vaccines[DISPLAY_CODE[target]].short) ?? [t.vaccines[row.vaccine].short];
  const unresolved = vaccineList.format([...new Set(blockedRows.flatMap(blockedVaccines))]);
  const removed = [...removedIds, ...rows.flatMap((row) => row.excluded && row.storedId ? [row.storedId] : [])];
  const canConfirm = (activeRows.length > 0 || removed.length > 0 || !!draftBirthDate) && !birthBad && !activeRows.some((row) => row.dateBad);

  function confirm() {
    if (!canConfirm) return;
    const additions: Dose[] = [];
    const edits: (Dose & { id: string })[] = [];
    for (const { storedId, vaccine, product, date, date_precision, confidence, confirmed, dateCorrected, reader } of activeRows) {
      const dose = { vaccine, product: product || null, date, date_precision, confidence, confirmed: confirmed || !!dateCorrected, reader };
      if (storedId) edits.push({ ...dose, id: storedId });
      else additions.push(dose);
    }
    if (editId) updateScanned(editId, edits, additions, removed, draftBirthDate);
    else addScanned(additions, draftBirthDate);
  }

  return (
    <AnimatePresence>
      {dialog && (
        <motion.div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onMouseDown={(e) => e.target === e.currentTarget && setDialog(null)}
        >
          <motion.div
            role="dialog"
            aria-modal
            aria-label={editId ? t.ui.scanEdit : t.ui.scanTitle}
            initial={{ opacity: 0, y: 24, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 380, damping: 34 }}
            className="flex max-h-full w-full max-w-[920px] flex-col overflow-hidden rounded-[32px] border border-line bg-bg"
          >
            <div className="flex h-16 shrink-0 items-center justify-between border-b border-line pl-7 pr-4">
              <h2 className="text-[17px] font-semibold tracking-tight">{editId ? t.ui.scanEdit : stage === 'review' ? t.ui.scanReview : t.ui.scanTitle}</h2>
              <IconButton onClick={() => setDialog(null)} aria-label={t.ui.close}>
                <Icon.cross />
              </IconButton>
            </div>

            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              multiple
              hidden
              onChange={(e) => {
                const files = imagesOf(e.target.files);
                e.target.value = '';
                if (files.length) void start(files, stage === 'review');
              }}
            />

            {cameraOpen && (
              <BookletCamera
                copy={t.ui}
                onBack={() => setCameraOpen(false)}
                onChoose={() => fileRef.current?.click()}
                onScan={(photos) => void start(photos, stage === 'review')}
              />
            )}

            {!cameraOpen && stage === 'pick' && (
              <div className="p-7">
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragging(false);
                    const files = imagesOf(e.dataTransfer.files);
                    if (files.length) void start(files);
                  }}
                  className={cx(
                    'flex flex-col items-center gap-6 rounded-3xl border border-dashed px-6 py-12 text-center transition-colors',
                    dragging ? 'border-fg bg-raised' : 'border-line',
                  )}
                >
                  <BookletArt className="drift h-44 w-auto text-fg" />
                  <p className="text-[17px] font-medium">{t.ui.scanDrop}</p>
                  {error && <p role="alert" className="text-[13px] text-muted">{t.ui[error]}</p>}
                  <div className="flex flex-wrap justify-center gap-2">
                    <Button variant="solid" onClick={() => setCameraOpen(true)} autoFocus>
                      <Icon.scan />
                      {t.ui.scanCamera}
                    </Button>
                    <Button onClick={() => fileRef.current?.click()}>{t.ui.scanChoose}</Button>
                  </div>
                </div>
              </div>
            )}

            {stage === 'reading' && (
              <div className="scroll-quiet grid min-h-0 gap-7 overflow-y-auto p-7 md:grid-cols-[300px_1fr]">
                <div className="relative mx-auto h-[380px] w-[300px] overflow-hidden rounded-2xl">
                  {image ? (
                    <img src={image} alt="" className="h-full w-full object-cover grayscale" />
                  ) : (
                    <BookletArt className="h-full w-full text-fg" />
                  )}
                  <div aria-hidden className="sweep pointer-events-none absolute inset-0">
                    <div className="h-0.5 bg-fg shadow-[0_0_24px_6px_var(--fg)]" />
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="shimmer text-[15px] font-medium">{t.ui.scanReading}</div>
                  <div className="mt-1 text-[13px] tabular-nums text-muted">
                    {readingRows.length || !progress ? fmt(t.ui.scanFound, { n: readingRows.length }) : fmt(t.ui.scanPage, progress)}
                  </div>
                  <ul className="mt-5 space-y-1.5">
                    {readingRows.map((r) => (
                      <motion.li
                        key={r.key}
                        initial={{ opacity: 0, x: -12 }}
                        animate={{ opacity: 1, x: 0 }}
                        className="flex items-center gap-3 rounded-2xl bg-surface px-4 py-2.5 text-[14px]"
                      >
                        <span className="w-28 shrink-0 font-semibold">{t.vaccines[r.vaccine].short}</span>
                        <span className="flex-1 truncate text-muted">{r.product}</span>
                        <span className="tabular-nums">{r.dateText}</span>
                      </motion.li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            {!cameraOpen && stage === 'review' && (
              <>
                <div className="scroll-quiet min-h-0 flex-1 overflow-y-auto px-7 py-5">
                  <p className="mb-4 text-[13px] text-muted">
                    {rows.length ? t.ui.scanReviewHint : fmt(t.ui.dosesOnRecord, { n: 0 })}
                  </p>
                  {error && <p role="alert" className="mb-4 text-[13px] text-review">{t.ui[error]}</p>}
                  {(notes.allergies || notes.remarks) && (
                    <section role="note" aria-label={t.ui.scanNotesTitle} className="hatch mb-4 rounded-2xl border border-fg p-3">
                      <h3 className="text-[14px] font-semibold">{t.ui.scanNotesTitle}</h3>
                      <p className="mt-0.5 text-[12px] text-muted">{forAudience(t.ui.scanNotesHint, audience)}</p>
                      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[14px]">
                        {notes.allergies && (
                          <>
                            <dt className="text-muted">{t.ui.scanAllergies}</dt>
                            <dd className="whitespace-pre-wrap break-words font-mono">{notes.allergies}</dd>
                          </>
                        )}
                        {notes.remarks && (
                          <>
                            <dt className="text-muted">{t.ui.scanRemarks}</dt>
                            <dd className="whitespace-pre-wrap break-words font-mono">{notes.remarks}</dd>
                          </>
                        )}
                      </dl>
                    </section>
                  )}
                  {showBirth && (
                    <div
                      className={cx(
                        'mb-4 flex flex-wrap items-center gap-3 rounded-2xl border p-3',
                        birthNeedsReview ? 'border-review' : 'border-line',
                        !birthInclude && 'opacity-40',
                      )}
                    >
                      {!editId && (
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={birthInclude}
                          aria-label={t.ui.include}
                          onClick={() => setBirthInclude(!birthInclude)}
                          className={cx('flex h-6 w-6 items-center justify-center rounded-lg border', birthInclude ? 'border-fg bg-fg text-bg' : 'border-faint')}
                        >
                          {birthInclude && <Icon.check width={13} height={13} />}
                        </button>
                      )}
                      <span className="text-[14px] font-semibold">{birthLabel}</span>
                      <DateField
                        lang={lang}
                        today={today}
                        past
                        value={birthText}
                        onChange={(text) => {
                          birthEdited.current = true;
                          setBirthText(text);
                        }}
                        placeholder={t.ui.datePlaceholder}
                        aria-label={birthLabel}
                        aria-invalid={birthNeedsReview}
                        className="w-44"
                        inputClassName={cx(
                          'h-9 rounded-xl border border-line bg-bg px-3 text-[14px] tabular-nums focus:border-fg',
                          reviewField,
                        )}
                      />
                      {birthNeedsReview && <span className="text-[11px] font-semibold text-review">{t.ui.scanNeedsReview}</span>}
                    </div>
                  )}
                  <ul className="space-y-2">
                    {rows.map((r) => {
                      const exclusionActionId = 'scan-exclusion-' + r.key;
                      if (r.excluded) {
                        return (
                          <li key={r.key} className="flex flex-wrap items-center gap-3 rounded-2xl border border-dashed border-line p-3">
                            <div className="min-w-0 flex-1 break-words text-[13px]">
                              <p className="font-semibold">{r.vaccine === 'unknown' ? t.ui.scanNotVaccination : t.ui.scanExcluded}</p>
                              <p className="text-muted">{[r.product || t.vaccines[r.vaccine].short, r.dateText].filter(Boolean).join(' · ')}</p>
                            </div>
                            <Button id={exclusionActionId} size="sm" onClick={() => toggleExclusion(r)}>{t.ui.scanRestoreEntry}</Button>
                            {r.reader?.preview && <img src={r.reader.preview} alt={t.ui.scanPhoto} className="basis-full max-h-24 max-w-full rounded-lg border border-line object-contain object-left" />}
                          </li>
                        );
                      }
                      const { blocker, issues, info, tier, needsConfirmation, checked } = reviews.get(r.key)!;
                      const impactId = 'scan-impact-' + r.key;
                      const block = tier === 'block';
                      const check = tier === 'check';
                      const vaccineBlocked = blocker === 'vaccine';
                      const dateBlocked = blocker === 'date' || blocker === 'beforeBirth';
                      // Only an unconfirmed entry is resolved by confirming it; a missing date needs the date.
                      const canMarkChecked = needsConfirmation && !vaccineBlocked && (blocker === 'confirm' || checked);
                      const preview = r.reader?.preview;
                      const selfReported = !!r.reader?.self_reported || issues.includes('selfReported');
                      const canToggle = !!(preview || editId);
                      const detailsOpen = (r.previewOpen ?? block) || !canToggle;
                      const describedBy = block && detailsOpen ? impactId : undefined;
                      const exclusion = scanExclusion({
                        scanned: !!r.reader,
                        editing: !!editId,
                        vaccineUnclear: vaccineBlocked,
                        needsReview: block || check,
                      });

                      return (
                        <li
                          key={r.key}
                          className={cx(
                            'relative isolate grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 rounded-2xl border p-3 md:grid-cols-[minmax(0,190px)_150px_minmax(0,1fr)_auto]',
                            block ? 'border-review' : check ? 'border-warn' : 'border-line',
                          )}
                        >
                          <select
                            value={r.vaccine}
                            onChange={(e) => patch(r.key, {
                              vaccine: e.target.value as VaccineCode,
                              reader: r.reader && { ...r.reader, correctedVaccine: true },
                            })}
                            aria-label={t.ui.stepVaccine}
                            aria-describedby={describedBy}
                            aria-invalid={vaccineBlocked}
                            className={cx('relative z-10 h-9 min-w-0 rounded-xl border border-line bg-bg px-2.5 text-[14px] font-semibold', reviewField)}
                          >
                            {VACCINE_CODES.map((c) => (
                              <option key={c} value={c}>
                                {t.vaccines[c].short}
                              </option>
                            ))}
                          </select>
                          <DateField
                            lang={lang}
                            today={today}
                            past
                            partial
                            value={r.dateText}
                            onChange={(text) => editDate(r, text)}
                            placeholder={t.ui.datePlaceholder}
                            aria-label={t.ui.stepDate}
                            aria-describedby={describedBy}
                            aria-invalid={dateBlocked}
                            className="z-10 col-span-full min-w-0 md:col-span-1"
                            inputClassName={cx(
                              'h-9 min-w-0 rounded-xl border border-line bg-bg px-3 text-[14px] tabular-nums focus:border-fg',
                              reviewField,
                            )}
                          />
                          <input
                            value={r.product ?? ''}
                            onChange={(e) => patch(r.key, { product: e.target.value })}
                            placeholder={t.ui.stepProduct}
                            aria-label={t.ui.stepProduct}
                            className={cx(
                              'relative z-10 col-span-full h-9 min-w-0 rounded-xl border border-line bg-bg px-3 text-[14px] focus:border-fg md:col-span-1',
                              reviewField,
                            )}
                          />
                          <div className="col-start-2 row-start-1 flex items-center justify-end gap-1 md:col-start-auto md:row-start-auto">
                            {/* One status at most: red blocks, orange is optional; a checked row shows its green toggle when open. */}
                            {(block || check || (checked && !detailsOpen) || selfReported) && (
                              <span
                                className={cx(
                                  'rounded-full border px-2.5 py-1 text-[11px] font-semibold',
                                  block ? 'border-review text-review' : check ? 'border-warn text-warn' : selfReported ? 'border-line text-muted' : 'border-ok text-ok',
                                )}
                              >
                                {block ? t.ui.scanNeedsReview : check ? t.ui.scanOptional : selfReported ? t.ui.scanDeclared : t.ui.scanChecked}
                              </span>
                            )}
                            {canToggle && (
                              <IconButton
                                aria-label={preview ? t.ui.scanPhoto : t.ui.scanEntryDetails}
                                aria-expanded={detailsOpen}
                                onClick={() => patch(r.key, { previewOpen: !detailsOpen })}
                                className={cx(
                                  'after:absolute after:inset-0 after:rounded-2xl',
                                  block && 'text-review hover:text-review',
                                  check && 'text-warn hover:text-warn',
                                )}
                              >
                                {block || check ? <Icon.warning className={block ? 'text-review' : 'text-warn'} /> : <Icon.chevron className={cx(detailsOpen && 'rotate-180')} />}
                              </IconButton>
                            )}
                          </div>
                          {block && detailsOpen && (
                            <p id={impactId} className="col-span-full min-w-0 text-[13px] font-medium text-review">
                              {vaccineBlocked
                                ? t.ui.scanImpactUnknown
                                : fmt(blocker === 'beforeBirth' ? t.ui.scanImpactBeforeBirth : blocker === 'date' ? t.ui.scanImpactDate : t.ui.scanImpactConfirm, {
                                    vaccines: vaccineList.format(blockedVaccines(r)),
                                    birth: formatDate(impactBirthDate ?? undefined),
                                  })}
                            </p>
                          )}
                          {detailsOpen && !!issues.length && (
                            <div className="col-span-full space-y-1.5">
                              {issues.map((issue) => (
                                <div
                                  key={issue}
                                  className={cx(
                                    'text-[12px]',
                                    info(issue) || checked ? 'text-muted' : block ? 'text-review' : 'text-warn',
                                  )}
                                >
                                  {info(issue) && issue === 'date'
                                    ? r.date_precision === 'year' ? t.ui.scanYearOnly : t.ui.scanMonthOnly
                                    : t.ui.scanIssue[issue]}
                                </div>
                              ))}
                            </div>
                          )}
                          {detailsOpen && canToggle && (
                            <div className="col-span-full flex flex-wrap items-start justify-between gap-2">
                              {preview && <img src={preview} alt={t.ui.scanPhoto} className="max-h-24 max-w-full rounded-lg border border-line" />}
                              {editId && (
                                <button
                                  type="button"
                                  onClick={() => deleteRow(r)}
                                  className="relative z-10 ml-auto rounded-lg px-2 py-1 text-[13px] font-medium text-review hover:bg-raised"
                                >
                                  {t.ui.delete}
                                </button>
                              )}
                            </div>
                          )}
                          {detailsOpen && ((exclusion && !checked) || canMarkChecked) && (
                            <div className="col-span-full flex flex-wrap justify-end gap-2">
                              {exclusion && !checked && (
                                <Button id={exclusionActionId} size="sm" className="relative z-10" onClick={() => toggleExclusion(r)}>
                                  <Icon.cross width={13} height={13} />
                                  {exclusion === 'notVaccination' ? t.ui.scanNotVaccination : t.ui.scanExclude}
                                </Button>
                              )}
                              {canMarkChecked && (
                                <button
                                  id={'scan-check-' + r.key}
                                  type="button"
                                  aria-pressed={checked}
                                  onClick={() => toggleChecked(r)}
                                  className={cx(
                                    'relative z-10 inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium text-bg transition-[background-color,opacity,transform] duration-150 hover:opacity-85 active:scale-[0.97]',
                                    checked ? 'bg-ok' : 'bg-review',
                                  )}
                                >
                                  {checked && <Icon.check width={13} height={13} />}
                                  {checked ? t.ui.scanChecked : t.ui.scanMarkChecked}
                                </button>
                              )}
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-3 border-t border-line px-7 py-4">
                  {/* The camera view also offers choosing photos, so one entry point is enough. */}
                  <Button onClick={() => setCameraOpen(true)}>{t.ui.scanAddPages}</Button>
                  <div className="flex-1" />
                  {toReview > 0 && <span className="text-[13px] font-medium tabular-nums text-review">{fmt(t.ui.scanToReviewTargets, { n: toReview, vaccines: unresolved })}</span>}
                  {editId
                    ? <Button onClick={() => setDialog(null)}>{t.ui.card.cancel}</Button>
                    : <Button onClick={() => setStage('pick')}>{t.ui.scanBack}</Button>}
                  <Button variant="solid" onClick={confirm} disabled={!canConfirm} autoFocus>
                    {editId ? t.ui.scanSave : activeRows.length ? fmt(t.ui.scanAdd, { n: activeRows.length }) : t.ui.scanUseBirthDate}
                  </Button>
                </div>
              </>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
