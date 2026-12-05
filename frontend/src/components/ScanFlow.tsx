import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { readBooklet } from '../api/bookletReader';
import { parseDate } from '../domain/parse';
import { readerIssueLabels } from '../domain/readerIssues';
import { DICTS, fmt, formatDate } from '../i18n';
import { useStore } from '../store';
import { VACCINE_CODES, type Dose, type VaccineCode } from '../types';
import { BookletArt } from './Glyphs';
import { Button, Icon, IconButton, cx } from './ui';

type Stage = 'pick' | 'reading' | 'review';
/** Page 1 free text as read. Shown for review only; never parsed or passed on. */
interface PageNotes {
  allergies: string | null;
  remarks: string | null;
}
const NO_NOTES: PageNotes = { allergies: null, remarks: null };
interface Row extends Dose {
  key: number;
  include: boolean;
  dateText: string;
  dateBad: boolean;
}

const toRow = (d: Dose, key: number): Row => ({
  ...d,
  key,
  include: true,
  dateText: d.date ? formatDate(d.date, d.date_precision) : '',
  dateBad: false,
});

export function ScanFlow() {
  const open = useStore((s) => s.scanOpen);
  const setOpen = useStore((s) => s.setScanOpen);
  const addScanned = useStore((s) => s.addScanned);
  const lang = useStore((s) => s.lang);
  const today = useStore((s) => s.values.consultation_date as string);
  const knownBirthDate = useStore((s) => !!s.values.birth_date);
  const t = DICTS[lang];

  const [stage, setStage] = useState<Stage>('pick');
  const [image, setImage] = useState<string | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [usedSample, setUsedSample] = useState(false);
  const [birthText, setBirthText] = useState('');
  const [birthInclude, setBirthInclude] = useState(true);
  const [notes, setNotes] = useState<PageNotes>(NO_NOTES);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const run = useRef(0);

  useEffect(() => {
    if (!open) return;
    setStage('pick');
    setRows([]);
    setImage(null);
    setProgress(null);
    setBirthText('');
    setNotes(NO_NOTES);
    setError(null);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => {
      run.current++;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, setOpen]);

  useEffect(() => () => void (image && URL.revokeObjectURL(image)), [image]);

  async function start(source: File[] | 'sample') {
    const id = ++run.current;
    setImage(source === 'sample' ? null : URL.createObjectURL(source[0]));
    setUsedSample(source === 'sample');
    setRows([]);
    setNotes(NO_NOTES);
    setError(null);
    setStage('reading');
    try {
      const read = await readBooklet(
        source,
        (dose, i) => {
          if (id === run.current) setRows((r) => [...r, toRow(dose, i)]);
        },
        (stage) => id === run.current && setProgress(stage),
      );
      if (id !== run.current) return;
      setRows(read.doses.map(toRow));
      setBirthText(read.birthDate ? formatDate(read.birthDate) : '');
      setBirthInclude(true);
      setNotes({ allergies: read.allergiesRaw, remarks: read.remarksRaw });
      setStage('review');
    } catch (e) {
      if (id !== run.current) return;
      setError(e instanceof Error ? e.message : String(e));
      setStage('pick');
    } finally {
      if (id === run.current) setProgress(null);
    }
  }

  const imagesOf = (files: FileList | null | undefined) =>
    [...(files ?? [])].filter((f) => f.type.startsWith('image/')).sort((a, b) => a.name.localeCompare(b.name));
  const birth = birthText.trim() ? parseDate(birthText, today, true) : null;
  const birthBad = !knownBirthDate && birthInclude && !!birthText.trim() && (!birth || birth.precision !== 'day' || birth.iso > today);

  function patch(key: number, change: Partial<Row>) {
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...change } : r)));
  }

  function editDate(row: Row, text: string) {
    const parsed = text.trim() ? parseDate(text, today, true) : null;
    if (!text.trim()) return patch(row.key, { dateText: text, date: null, date_precision: 'unknown', dateBad: false });
    if (!parsed || parsed.iso > today) return patch(row.key, { dateText: text, dateBad: true });
    // A date the pharmacist typed is a confirmed one.
    patch(row.key, { dateText: text, date: parsed.iso, date_precision: parsed.precision, dateBad: false, confidence: 'high' });
  }

  const chosen = rows.filter((r) => r.include && !r.dateBad);

  function confirm() {
    addScanned(
      chosen.map(({ vaccine, product, date, date_precision, confidence, reader }) => ({
        vaccine,
        product: product || null,
        date,
        date_precision,
        confidence,
        reader,
      })),
      !knownBirthDate && birthInclude && birth && !birthBad ? birth.iso : null,
    );
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}
        >
          <motion.div
            role="dialog"
            aria-modal
            aria-label={t.ui.scanTitle}
            initial={{ opacity: 0, y: 24, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 380, damping: 34 }}
            className="flex max-h-full w-full max-w-[920px] flex-col overflow-hidden rounded-[32px] border border-line bg-bg"
          >
            <div className="flex h-16 shrink-0 items-center justify-between border-b border-line pl-7 pr-4">
              <h2 className="text-[17px] font-semibold tracking-tight">{stage === 'review' ? t.ui.scanReview : t.ui.scanTitle}</h2>
              <IconButton onClick={() => setOpen(false)} aria-label={t.ui.close}>
                <Icon.cross />
              </IconButton>
            </div>

            {stage === 'pick' && (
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
                  {error && <p role="alert" className="text-[13px] text-muted">{error}</p>}
                  <div className="flex flex-wrap justify-center gap-2">
                    <Button variant="solid" onClick={() => fileRef.current?.click()} autoFocus>
                      <Icon.scan />
                      {t.ui.scanChoose}
                    </Button>
                    <Button onClick={() => void start('sample')}>
                      {t.ui.scanSample}
                    </Button>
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
                      if (files.length) void start(files);
                    }}
                  />
                </div>
              </div>
            )}

            {stage === 'reading' && (
              <div className="grid min-h-0 gap-7 p-7 md:grid-cols-[300px_1fr]">
                <div className="relative mx-auto h-[380px] w-[300px] overflow-hidden rounded-2xl">
                  {image ? (
                    <img src={image} alt="" className="h-full w-full object-cover grayscale" />
                  ) : (
                    <BookletArt className="h-full w-full text-fg" />
                  )}
                  <div className="sweep absolute inset-x-0 h-0.5 bg-fg shadow-[0_0_24px_6px_var(--fg)]" />
                </div>
                <div className="min-w-0">
                  <div className="shimmer text-[15px] font-medium">{t.ui.scanReading}</div>
                  <div className="mt-1 text-[13px] tabular-nums text-muted">{progress ?? fmt(t.ui.scanFound, { n: rows.length })}</div>
                  <ul className="mt-5 space-y-1.5">
                    {rows.map((r) => (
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

            {stage === 'review' && (
              <>
                <div className="scroll-quiet min-h-0 flex-1 overflow-y-auto px-7 py-5">
                  <p className="mb-4 text-[13px] text-muted">{t.ui.scanReviewHint}</p>
                  {(notes.allergies || notes.remarks) && (
                    <section role="note" aria-label={t.ui.scanNotesTitle} className="hatch mb-4 rounded-2xl border border-fg p-3">
                      <h3 className="text-[14px] font-semibold">{t.ui.scanNotesTitle}</h3>
                      <p className="mt-0.5 text-[12px] text-muted">{t.ui.scanNotesHint}</p>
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
                  {!usedSample && !knownBirthDate && (
                    <div
                      className={cx(
                        'mb-4 flex flex-wrap items-center gap-3 rounded-2xl border p-3',
                        !birthText.trim() ? 'hatch border-fg' : 'border-line',
                        !birthInclude && 'opacity-40',
                      )}
                    >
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
                      <span className="text-[14px] font-semibold">{t.ui.scanBirthDate}</span>
                      <input
                        value={birthText}
                        onChange={(e) => setBirthText(e.target.value)}
                        placeholder={t.ui.datePlaceholder}
                        aria-label={t.ui.scanBirthDate}
                        aria-invalid={birthBad}
                        className={cx(
                          'h-9 w-40 rounded-xl border bg-bg px-3 text-[14px] tabular-nums',
                          birthBad ? 'border-fg underline decoration-wavy' : 'border-line focus:border-fg',
                        )}
                      />
                    </div>
                  )}
                  <ul className="space-y-2">
                    {rows.map((r) => {
                      const low = r.confidence === 'low';
                      return (
                        <li
                          key={r.key}
                          className={cx(
                            'grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2 rounded-2xl border p-3 transition-opacity md:grid-cols-[auto_190px_150px_1fr_auto]',
                            low ? 'hatch border-fg' : 'border-line',
                            !r.include && 'opacity-40',
                          )}
                        >
                          <button
                            type="button"
                            role="checkbox"
                            aria-checked={r.include}
                            aria-label={t.ui.include}
                            onClick={() => patch(r.key, { include: !r.include })}
                            className={cx(
                              'flex h-6 w-6 items-center justify-center rounded-lg border',
                              r.include ? 'border-fg bg-fg text-bg' : 'border-faint',
                            )}
                          >
                            {r.include && <Icon.check width={13} height={13} />}
                          </button>
                          <select
                            value={r.vaccine}
                            onChange={(e) => patch(r.key, { vaccine: e.target.value as VaccineCode })}
                            aria-label={t.ui.stepVaccine}
                            className="h-9 min-w-0 rounded-xl border border-line bg-bg px-2.5 text-[14px] font-semibold"
                          >
                            {VACCINE_CODES.map((c) => (
                              <option key={c} value={c}>
                                {t.vaccines[c].short}
                              </option>
                            ))}
                          </select>
                          <input
                            value={r.dateText}
                            onChange={(e) => editDate(r, e.target.value)}
                            placeholder={t.ui.datePlaceholder}
                            aria-label={t.ui.stepDate}
                            aria-invalid={r.dateBad}
                            className={cx(
                              'col-start-2 h-9 min-w-0 rounded-xl border bg-bg px-3 text-[14px] tabular-nums md:col-start-auto',
                              r.dateBad ? 'border-fg underline decoration-wavy' : 'border-line focus:border-fg',
                            )}
                          />
                          <input
                            value={r.product ?? ''}
                            onChange={(e) => patch(r.key, { product: e.target.value })}
                            placeholder={t.ui.stepProduct}
                            aria-label={t.ui.stepProduct}
                            className="col-start-2 h-9 min-w-0 rounded-xl border border-line bg-bg px-3 text-[14px] focus:border-fg md:col-start-auto"
                          />
                          {low && r.reader ? (
                            <button
                              type="button"
                              onClick={() => patch(r.key, { confidence: 'high' })}
                              className="col-start-2 justify-self-start rounded-full bg-fg px-2.5 py-1 text-[11px] font-semibold text-bg md:col-start-auto md:justify-self-end"
                            >
                              {t.ui.scanMarkChecked}
                            </button>
                          ) : (
                            <span
                              className={cx(
                                'col-start-2 justify-self-start rounded-full px-2.5 py-1 text-[11px] font-semibold md:col-start-auto md:justify-self-end',
                                low ? 'bg-fg text-bg' : 'border border-line text-muted',
                              )}
                            >
                              {low ? t.ui.scanLow : r.reader && r.reader.issues.length ? t.ui.scanChecked : t.ui.confidence[r.confidence]}
                            </span>
                          )}
                          {r.reader && (r.reader.preview || r.reader.issues.length > 0) && (
                            <div className="col-span-full col-start-2 space-y-1.5">
                              {r.reader.preview && <img src={r.reader.preview} alt="" className="max-h-24 max-w-full rounded-lg border border-line" />}
                              {readerIssueLabels(r.reader, t).map((issue, i) => (
                                <div key={i} className="text-[12px] text-muted">{issue}</div>
                              ))}
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-3 border-t border-line px-7 py-4">
                  {usedSample && <span className="text-[12px] text-muted">{t.ui.scanSampleNote}</span>}
                  <div className="flex-1" />
                  <Button onClick={() => setStage('pick')}>{t.ui.scanBack}</Button>
                  <Button variant="solid" onClick={confirm} disabled={chosen.length === 0 || birthBad || rows.some((row) => row.include && row.dateBad)} autoFocus>
                    {fmt(t.ui.scanAdd, { n: chosen.length })}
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
