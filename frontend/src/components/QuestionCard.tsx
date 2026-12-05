import { isDue } from '../domain/vaccines';
import { ENGINE_COPY } from '../i18n/engine';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { PARAM_BY_ID, type ParamDef, type ParamId } from '../domain/params';
import { filterOptions, optionsFor, parseDate, vaccineOptions, type Option } from '../domain/parse';
import { CANTON_BY_CODE } from '../domain/vaccines';
import { DICTS, fmt, forAudience, formatDate } from '../i18n';
import { displayValue, useStore } from '../store';
import type { Dose, Lang, VaccineCode } from '../types';
import { CantonMap } from './CantonMap';
import { ConsultationQr } from './ConsultationQr';
import { DatePicker } from './DatePicker';
import { Spinner } from './Glyphs';
import { usePatientHandout } from './PatientHandout';
import { Button, Icon, Kbd, cx, prefersTyping } from './ui';

/* ------------------------------------------------------------------ */
/* Shell                                                               */
/* ------------------------------------------------------------------ */

/**
 * The big card. It is deliberately not a shared-layout morph into the small
 * answer box: stretching a card full of content down to one line distorts
 * the text. Instead the old card lifts away and fades while the next one
 * rises in just behind it.
 */
export function CardShell({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 24, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1, transition: { ...cardSpring, delay: 0.1, opacity: { duration: 0.22, delay: 0.1 } } }}
      exit={{
        opacity: 0,
        y: -24,
        scale: 0.96,
        // Fade fast so the old and new card barely overlap; the lift can take a little longer.
        transition: { duration: 0.2, ease: [0.4, 0, 1, 1], opacity: { duration: 0.12, ease: 'easeOut' } },
      }}
      className={cx(
        'w-full max-w-[580px] rounded-[32px] border border-line bg-surface p-8 shadow-[0_30px_80px_-30px_rgb(0_0_0/0.45)]',
        className,
      )}
    >
      {children}
    </motion.div>
  );
}

const cardSpring = { type: 'spring', stiffness: 300, damping: 32 } as const;

function CardHeader({ label, question, onCancel }: { label: string; question: string; onCancel?: () => void }) {
  const lang = useStore((s) => s.lang);
  return (
    <div className="mb-7 flex items-start gap-4">
      <div className="min-w-0 flex-1">
        <div className="text-[12px] font-medium uppercase tracking-[0.12em] text-muted">{label}</div>
        <h2 className="mt-2 text-[30px] font-semibold leading-[1.1] tracking-[-0.03em]">{question}</h2>
      </div>
      {onCancel && (
        <button
          type="button"
          onClick={onCancel}
          aria-label={DICTS[lang].ui.card.cancel}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-raised hover:text-fg"
        >
          <Icon.cross />
        </button>
      )}
    </div>
  );
}

/** Shake an element to say "not like this". */
function shake(el: HTMLElement | null) {
  el?.animate([0, -7, 7, -4, 4, 0].map((x) => ({ transform: `translateX(${x}px)` })), { duration: 320, easing: 'ease-out' });
}

/* ------------------------------------------------------------------ */
/* One question                                                        */
/* ------------------------------------------------------------------ */

export function QuestionCard({ param, editing }: { param: ParamId; editing: boolean }) {
  const lang = useStore((s) => s.lang);
  const audience = useStore((s) => s.audience);
  const values = useStore((s) => s.values);
  const commit = useStore((s) => s.commit);
  const setActiveParam = useStore((s) => s.setActiveParam);
  const activeParam = useStore((s) => s.activeParam);
  const t = DICTS[lang];
  const def = PARAM_BY_ID[param];
  const today = values.consultation_date as string;
  const current = displayValue(param, values);
  const done = (v: unknown) => commit(param, v);

  let body: ReactNode;
  switch (def.kind) {
    case 'bool':
    case 'enum':
      body = <SingleChoice options={optionsFor(def, lang)} current={editing ? current : undefined} onPick={done} />;
      break;
    case 'multi':
      body = <MultiChoice def={def} lang={lang} initial={(current as string[] | undefined) ?? []} onDone={done} />;
      break;
    case 'canton':
      body = <CantonChoice lang={lang} current={(current as string | null | undefined) ?? null} onPick={done} />;
      break;
    case 'date':
      body = <DateAnswer def={def} lang={lang} today={today} initial={current as string | null | undefined} onDone={done} />;
      break;
    case 'dose':
      body = <DoseForm />;
      break;
    default:
      body = null;
  }

  return (
    <CardShell>
      <CardHeader
        label={editing ? `${t.ui.card.change} · ${t.params[param].label}` : t.params[param].label}
        question={forAudience(t.params[param].q, audience)}
        onCancel={editing || activeParam === param ? () => setActiveParam(null) : undefined}
      />
      {body}
    </CardShell>
  );
}

/* ---- single choice: tick one, it moves on --------------------------- */

function useDigitKeys(count: number, onDigit: (index: number) => void) {
  const handler = useRef(onDigit);
  handler.current = onDigit;
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const el = document.activeElement;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') || e.metaKey || e.ctrlKey || e.altKey) return;
      const n = Number(e.key);
      if (Number.isInteger(n) && n >= 1 && n <= count) {
        e.preventDefault();
        handler.current(n - 1);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [count]);
}

function SingleChoice({ options, current, onPick }: { options: Option[]; current?: unknown; onPick: (v: unknown) => void }) {
  const [picked, setPicked] = useState<string | null>(null);
  const first = useRef<HTMLButtonElement>(null);

  function choose(o: Option) {
    if (picked) return;
    setPicked(o.key);
    // Let the tick land before the card leaves.
    setTimeout(() => onPick(o.value), 220);
  }
  useDigitKeys(options.length, (i) => choose(options[i]));
  useEffect(() => first.current?.focus({ preventScroll: true }), []);

  return (
    <div className="flex flex-col gap-2" role="radiogroup">
      {options.map((o, i) => {
        const on = picked === o.key || (picked === null && current !== undefined && o.value === current);
        return (
          <button
            key={o.key}
            ref={i === 0 ? first : undefined}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => choose(o)}
            className={cx(
              'group flex h-14 items-center gap-4 rounded-2xl border px-5 text-left text-[17px] font-medium transition-[background-color,border-color,color] duration-150',
              on ? 'border-fg bg-fg text-bg' : 'border-line hover:border-fg',
              o.value === null && !on && 'border-dashed text-muted',
            )}
          >
            <span
              className={cx(
                'flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-[1.5px] transition-colors',
                on ? 'border-bg bg-bg text-fg' : 'border-faint group-hover:border-fg',
              )}
            >
              <AnimatePresence>
                {on && (
                  <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 600, damping: 25 }}>
                    <Icon.check width={14} height={14} />
                  </motion.span>
                )}
              </AnimatePresence>
            </span>
            <span className="flex-1">{o.label}</span>
            <span aria-hidden className={cx('transition-opacity', on ? 'opacity-0' : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100')}>
              <Kbd>{i + 1}</Kbd>
            </span>
          </button>
        );
      })}
    </div>
  );
}

/* ---- multiple choice: tick any, then continue ----------------------- */

function MultiChoice({ def, lang, initial, onDone }: { def: ParamDef; lang: Lang; initial: string[]; onDone: (v: string[] | null) => void }) {
  const t = DICTS[lang];
  const options = optionsFor(def, lang).filter((o) => o.key !== '__none');
  const [picked, setPicked] = useState<string[]>(initial);
  const toggle = (k: string) => setPicked((p) => (p.includes(k) ? p.filter((x) => x !== k) : [...p, k]));
  useDigitKeys(Math.min(9, options.length), (i) => toggle(options[i].key));

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Enter' && (document.activeElement?.tagName ?? 'BODY') !== 'BUTTON') {
        // Without this the same Enter also "clicks" the first option of a follow-up card (RSV risk level).
        e.preventDefault();
        onDone(picked);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [picked, onDone]);

  const groups: Option[][] = [options];

  let index = 0;
  return (
    <div>
      <div className="flex flex-col gap-4">
        {groups.map((group, gi) => (
          <div key={gi} className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {group.map((o) => {
              const on = picked.includes(o.key);
              const n = ++index;
              return (
                <button
                  key={o.key}
                  type="button"
                  role="checkbox"
                  aria-checked={on}
                  onClick={() => toggle(o.key)}
                  className={cx(
                    'group flex min-h-12 items-center gap-3 rounded-2xl border px-4 py-2.5 text-left text-[15px] font-medium leading-tight transition-colors',
                    on ? 'border-fg bg-fg text-bg' : 'border-line hover:border-fg',
                  )}
                >
                  <span
                    className={cx(
                      'flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-[1.5px] transition-colors',
                      on ? 'border-bg bg-bg text-fg' : 'border-faint group-hover:border-fg',
                    )}
                  >
                    {on && <Icon.check width={12} height={12} />}
                  </span>
                  <span className="flex-1">{o.label}</span>
                  {n <= 9 && (
                    <span aria-hidden className={cx('transition-opacity', on ? 'opacity-0' : 'opacity-0 group-hover:opacity-100')}>
                      <Kbd>{n}</Kbd>
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </div>
      <div className="mt-7 flex items-center justify-end gap-3">
        <AnimatePresence>
          {picked.length > 0 && (
            <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="mr-auto text-[13px] text-muted">
              {fmt(t.ui.card.selected, { n: picked.length })}
            </motion.span>
          )}
        </AnimatePresence>
        {def.nullable && <Button onClick={() => onDone(null)}>{t.unknown}</Button>}
        <Button variant="solid" onClick={() => onDone(picked)} className="h-12 px-7 text-[15px]">
          {picked.length ? t.ui.card.continue : t.ui.card.none}
          <Icon.arrow width={14} height={14} />
        </Button>
      </div>
    </div>
  );
}

/* ---- canton ---------------------------------------------------------- */

function CantonChoice({ lang, current, onPick }: { lang: Lang; current: string | null; onPick: (v: string) => void }) {
  const t = DICTS[lang];
  const [q, setQ] = useState('');
  const [hover, setHover] = useState<string | null>(null);
  const searching = q.trim().length > 0;
  const suggested = current || searching ? null : lastCanton();
  const list = filterOptions(optionsFor(PARAM_BY_ID.canton, lang), q);
  const hit = searching ? (list[0]?.key ?? null) : null;
  // While typing, the search hit leads; otherwise the canton under the pointer.
  const active = searching ? hit : hover;
  const shown = active ?? current ?? suggested;
  const box = useRef<HTMLDivElement>(null);

  function submit() {
    const pick = hit ?? (searching ? null : (current ?? suggested));
    if (pick) onPick(pick);
    else shake(box.current);
  }

  return (
    <div ref={box}>
      <CantonSelect lang={lang} current={current} suggested={suggested} onPick={onPick} />
      <div className="hidden sm:block">
        <input
          autoFocus={prefersTyping()}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') submit();
          }}
          placeholder={t.ui.card.searchCanton}
          className="mb-4 h-12 w-full rounded-2xl border border-line bg-bg px-4 text-[16px] placeholder:text-faint focus:border-fg"
        />
        <CantonMap
          selected={current}
          suggested={suggested}
          active={active}
          matches={searching ? new Set(list.map((o) => o.key)) : null}
          onPick={onPick}
          onHover={setHover}
        />
        <div className="mt-3 flex h-6 items-center gap-2 text-[14px]">
          {shown ? (
            <>
              <span className="font-mono text-[12px] text-muted">{shown}</span>
              <span className="font-medium">{CANTON_BY_CODE[shown]?.name}</span>
              {shown === suggested && !active && <span className="text-faint">· {t.ui.card.lastCanton}</span>}
            </>
          ) : (
            <span className="text-faint">{searching ? t.ui.card.noCanton : t.ui.card.mapHint}</span>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * On phones the map is too small to tap, so the canton is picked from the
 * native list instead (the iOS / Android picker wheel).
 */
function CantonSelect({
  lang,
  current,
  suggested,
  onPick,
}: {
  lang: Lang;
  current: string | null;
  suggested: string | null;
  onPick: (v: string) => void;
}) {
  const t = DICTS[lang];
  const [value, setValue] = useState(current ?? suggested ?? '');
  const options = optionsFor(PARAM_BY_ID.canton, lang)
    .slice()
    .sort((a, b) => a.label.localeCompare(b.label, lang));

  return (
    <div className="sm:hidden">
      <div className="relative">
        <select
          value={value}
          onChange={(e) => setValue(e.target.value)}
          aria-label={t.params.canton.label}
          className={cx(
            'h-14 w-full appearance-none rounded-2xl border border-line bg-bg pl-5 pr-12 text-[17px] font-medium focus:border-fg',
            !value && 'text-faint',
          )}
        >
          <option value="" disabled>
            {t.params.canton.label}
          </option>
          {suggested && (
            <optgroup label={t.ui.card.lastCanton}>
              <option value={suggested}>
                {CANTON_BY_CODE[suggested]?.name} ({suggested})
              </option>
            </optgroup>
          )}
          <optgroup label={t.params.canton.label}>
            {options.map((o) => (
              <option key={o.key} value={o.key}>
                {o.label} ({o.key})
              </option>
            ))}
          </optgroup>
        </select>
        <Icon.chevron width={14} height={14} className="pointer-events-none absolute right-5 top-1/2 -translate-y-1/2 text-muted" />
      </div>
      <div className="mt-5 flex justify-end">
        <Button variant="solid" onClick={() => value && onPick(value)} disabled={!value} className="h-12 px-7 text-[15px]">
          {t.ui.card.continue}
          <Icon.arrow width={14} height={14} />
        </Button>
      </div>
    </div>
  );
}

/** The canton picked in the last consultation on this device, offered as a hint only. */
function lastCanton(): string | null {
  try {
    const code = localStorage.getItem('clara.canton');
    return code && code in CANTON_BY_CODE ? code : null;
  } catch {
    return null;
  }
}

/* ---- date ------------------------------------------------------------ */

function DateAnswer({
  def,
  lang,
  today,
  initial,
  onDone,
}: {
  def: ParamDef;
  lang: Lang;
  today: string;
  initial: string | null | undefined;
  onDone: (v: string | null) => void;
}) {
  const t = DICTS[lang];
  const [text, setText] = useState(initial && initial !== 'none' ? formatDate(initial) : '');
  const [error, setError] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const parsed = parseDate(text, today);
  const invalid = !!parsed && !!def.past && parsed.iso > today;

  function submit() {
    if (!parsed) {
      setError(text.trim() ? t.ui.errDate : null);
      return shake(box.current);
    }
    if (invalid) {
      setError(t.ui.errFuture);
      return shake(box.current);
    }
    onDone(parsed.iso);
  }

  return (
    <div ref={box}>
      <DatePicker
        lang={lang}
        today={today}
        value={text}
        onChange={(v) => {
          setText(v);
          setError(null);
        }}
        onSubmit={submit}
        past={def.past}
        showAge={def.id === 'birth_date'}
      />
      <div className="mt-6 flex items-center justify-end gap-3">
        {error && <span className="mr-auto text-[14px] font-medium">{error}</span>}
        {def.id === 'conditions.covid_infection_date' && (
          <Button onClick={() => onDone('none')}>{ENGINE_COPY[lang].noInfection}</Button>
        )}
        {def.nullable && (
          <Button onClick={() => onDone(null)} className="h-12 border-dashed px-6 text-muted">
            {t.unknown}
          </Button>
        )}
        <Button variant="solid" onClick={submit} disabled={!parsed} className="h-12 px-7 text-[15px]">
          {t.ui.card.continue}
          <Icon.arrow width={14} height={14} />
        </Button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Vaccination record: scan or enter by hand                           */
/* ------------------------------------------------------------------ */

export function RecordCard() {
  const lang = useStore((s) => s.lang);
  const audience = useStore((s) => s.audience);
  const stage = useStore((s) => s.recordStage);
  const doseCount = useStore((s) => s.doses.length);
  const setRecordStage = useStore((s) => s.setRecordStage);
  const setScanDialog = useStore((s) => s.setScanDialog);
  const t = DICTS[lang];

  return (
    <CardShell>
      {stage === 'manual' ? (
        <>
          <CardHeader label={t.params.history_known.label} question={forAudience(t.ui.card.doseTitle, audience)} />
          <DoseForm />
          <div className="mt-6 flex items-center justify-between border-t border-line pt-5">
            <span className="text-[13px] text-muted">{fmt(t.ui.card.dosesAdded, { n: doseCount })}</span>
            <Button variant="solid" onClick={() => setRecordStage('done')} className="h-11 px-6">
              {t.ui.done}
              <Icon.arrow width={14} height={14} />
            </Button>
          </div>
        </>
      ) : (
        <>
          <CardHeader label={t.params.history_known.label} question={forAudience(t.ui.card.recordTitle, audience)} />
          <p className="-mt-3 mb-7 text-[16px] text-muted">{forAudience(t.ui.card.recordBody, audience)}</p>
          <div className="flex flex-col gap-2">
            <button
              type="button"
              autoFocus
              onClick={() => setScanDialog({ kind: 'new' })}
              className="flex h-16 items-center gap-4 rounded-2xl bg-fg px-5 text-left text-[17px] font-semibold text-bg transition-opacity hover:opacity-90"
            >
              <Icon.scan width={20} height={20} />
              <span className="flex-1">{t.ui.scan}</span>
              <Icon.arrow />
            </button>
            <button
              type="button"
              onClick={() => setRecordStage('manual')}
              className="flex h-14 items-center gap-4 rounded-2xl border border-line px-5 text-left text-[16px] font-medium transition-colors hover:border-fg"
            >
              <Icon.pencil />
              <span className="flex-1">{t.ui.card.recordManual}</span>
            </button>
            <button
              type="button"
              onClick={() => setRecordStage('done')}
              className="h-12 rounded-2xl px-5 text-left text-[15px] text-muted transition-colors hover:text-fg"
            >
              {forAudience(t.ui.card.recordSkip, audience)}
            </button>
          </div>
        </>
      )}
    </CardShell>
  );
}

/** Vaccine, date, product: one step at a time, then the dose joins the path. */
function DoseForm() {
  const lang = useStore((s) => s.lang);
  const audience = useStore((s) => s.audience);
  const today = useStore((s) => s.values.consultation_date as string);
  const commit = useStore((s) => s.commit);
  const t = DICTS[lang];
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<Partial<Dose>>({});
  const [dateText, setDateText] = useState('');
  const [product, setProduct] = useState('');
  const box = useRef<HTMLDivElement>(null);

  function reset() {
    setStep(0);
    setDraft({});
    setDateText('');
    setProduct('');
  }
  function save() {
    commit('entries', {
      vaccine: draft.vaccine,
      product: product.trim() || null,
      date: draft.date ?? null,
      date_precision: draft.date_precision ?? 'unknown',
      confidence: 'high',
      confirmed: true,
    } satisfies Partial<Dose>);
    reset();
  }
  function submitDate(skip = false) {
    if (skip) {
      setDraft((d) => ({ ...d, date: null, date_precision: 'unknown' }));
    } else {
      const parsed = parseDate(dateText, today, true);
      if (!parsed || parsed.iso > today) return shake(box.current);
      setDraft((d) => ({ ...d, date: parsed.iso, date_precision: parsed.precision }));
    }
    setStep(2);
  }

  const crumbs = [
    draft.vaccine && t.vaccines[draft.vaccine].short,
    step > 1 && (draft.date ? formatDate(draft.date, draft.date_precision) : t.ui.dateUnknown),
  ].filter(Boolean);

  return (
    <div ref={box}>
      {crumbs.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-1.5">
          {crumbs.map((c, i) => (
            <span key={i} className="rounded-full bg-fg px-3 py-1 text-[13px] font-semibold text-bg">
              {c}
            </span>
          ))}
          <button type="button" onClick={reset} className="ml-1 text-[13px] text-muted hover:text-fg">
            {t.ui.card.cancel}
          </button>
        </div>
      )}
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={step} initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }} transition={{ duration: 0.16 }}>
          {step === 0 && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {vaccineOptions(lang).map((o) => (
                <button
                  key={o.key}
                  type="button"
                  onClick={() => {
                    setDraft({ vaccine: o.value as VaccineCode });
                    setStep(1);
                  }}
                  className="rounded-2xl border border-line px-4 py-3 text-left text-[15px] font-semibold transition-colors hover:border-fg"
                >
                  {t.vaccines[o.value as VaccineCode].short}
                </button>
              ))}
            </div>
          )}
          {step === 1 && (
            <div>
              <div className="mb-3 text-[16px] font-medium">
                {t.ui.card.doseDate} <span className="text-muted">· {t.ui.card.doseDateHint}</span>
              </div>
              <DatePicker lang={lang} today={today} value={dateText} onChange={setDateText} onSubmit={() => submitDate()} past partial />
              <div className="mt-5 flex justify-end gap-3">
                <Button onClick={() => submitDate(true)} className="h-11 border-dashed px-5 text-muted">
                  {t.ui.dateUnknown}
                </Button>
                <Button variant="solid" onClick={() => submitDate()} disabled={!parseDate(dateText, today, true)} className="h-11 px-6">
                  {t.ui.card.continue}
                  <Icon.arrow width={14} height={14} />
                </Button>
              </div>
            </div>
          )}
          {step === 2 && (
            <div>
              <div className="mb-3 text-[16px] font-medium">{forAudience(t.ui.card.doseProduct, audience)}</div>
              <input
                autoFocus={prefersTyping()}
                value={product}
                onChange={(e) => setProduct(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && save()}
                placeholder={forAudience(t.ui.card.doseProductPlaceholder, audience)}
                className="h-14 w-full rounded-2xl border border-line bg-bg px-5 text-[18px] font-medium placeholder:text-faint focus:border-fg"
              />
              <div className="mt-5 flex justify-end">
                <Button variant="solid" onClick={save} className="h-11 px-6">
                  <Icon.plus />
                  {t.ui.card.addDose}
                </Button>
              </div>
            </div>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Waiting, done, error                                                */
/* ------------------------------------------------------------------ */

export function StatusCard({ kind }: { kind: 'loading' | 'done' | 'error' }) {
  const lang = useStore((s) => s.lang);
  const audience = useStore((s) => s.audience);
  const due = useStore((s) => s.response?.results.filter(isDue).length ?? 0);
  const reset = useStore((s) => s.reset);
  const retry = useStore((s) => s.retry);
  const handout = usePatientHandout();
  const t = DICTS[lang];

  if (kind === 'loading') {
    return (
      <CardShell className="flex items-center justify-center gap-3 !p-6 text-muted">
        <Spinner size={20} busy />
        <span className="shimmer text-[16px] font-medium">{t.ui.card.checking}</span>
      </CardShell>
    );
  }
  if (kind === 'error') {
    return (
      <CardShell>
        <p className="text-[17px] font-medium">{t.ui.engineError}</p>
        <Button variant="solid" onClick={retry} className="mt-6 h-11 px-6">
          {t.ui.retry}
        </Button>
      </CardShell>
    );
  }
  return (
    <CardShell className="text-center">
      <div className="flex justify-center">
        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-fg text-bg">
          <Icon.check width={24} height={24} />
        </span>
      </div>
      <h2 className="mt-5 text-[30px] font-semibold tracking-[-0.03em]">{t.ui.card.doneTitle}</h2>
      <p className="mt-2 text-[17px] text-muted">{fmt(t.ui.card.doneBody, { n: due })}</p>
      <ConsultationQr />
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        <Button onClick={reset} className="h-12 !px-3.5">
          <Icon.refresh width={14} height={14} />
          {forAudience(t.ui.newPatient, audience)}
        </Button>
        <Button onClick={handout.download} disabled={!handout.ready || handout.busy} aria-busy={handout.busy} className="h-12 !px-3.5">
          <Icon.download width={14} height={14} />
          {t.ui.exportPdf}
        </Button>
      </div>
    </CardShell>
  );
}
