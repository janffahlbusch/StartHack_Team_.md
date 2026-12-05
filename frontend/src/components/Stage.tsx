import { AnimatePresence, LayoutGroup, motion } from 'motion/react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useQuestionReasons } from '../api/questionReasons';
import { groupReferenceSources, type ReferenceDocument } from '../domain/referenceDocuments';
import { formatDose, formatValue } from '../domain/format';
import { entryReviewFields } from '../domain/payload';
import { scanBlocker } from '../domain/scanReview';
import { GROUP_OF, type VaccineGroup } from '../domain/vaccines';
import { DICTS, fmt, type Dict } from '../i18n';
import { ENGINE_COPY } from '../i18n/engine';
import type { Lang } from '../types';
import { basicsMissing, displayValue, openQuestions, useStore, type StreamItem } from '../store';
import { VaccineGlyph } from './Glyphs';
import { QuestionCard, RecordCard, StatusCard } from './QuestionCard';
import { DocumentLinks, type ReaderSelection } from './SourceReader';
import { Icon, IconButton, cx } from './ui';

/**
 * One big question card in the middle. Each answer shrinks into a small box
 * and moves up into a linear path; the arrow into every box (and into the
 * card) explains why that question was asked.
 */

type EntryItem = Extract<StreamItem, { type: 'entry' }>;
type ScanItem = Extract<StreamItem, { type: 'scan' }>;
type PathItem = EntryItem | ScanItem;

interface EdgeInfo {
  kind: 'why' | 'entered' | 'scanned';
  reason: string | null;
  explanation: string | null;
  documents: ReferenceDocument[];
  affects: VaccineGroup[];
  blocking: boolean;
  basics: boolean;
}

const spring = { type: 'spring', stiffness: 260, damping: 30 } as const;

/** Phones have no room beside the arrow, so the why-card opens on top of it there. */
const PHONE_QUERY = '(max-width: 639px)';
function useIsPhone() {
  const [phone, setPhone] = useState(() => window.matchMedia(PHONE_QUERY).matches);
  useEffect(() => {
    const mq = window.matchMedia(PHONE_QUERY);
    const update = () => setPhone(mq.matches);
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);
  return phone;
}

function edgeFor(item: PathItem, lang: Lang, reasons: Record<string, string>): EdgeInfo {
  const base: EdgeInfo = { kind: 'entered', reason: null, explanation: null, documents: [], affects: [], blocking: true, basics: false };
  if (item.type === 'scan') return { ...base, kind: 'scanned' };
  if (item.refId || !item.asked) return base;
  // The reason text is a Supabase row per question field (table question_reasons).
  const reason = reasons[item.param] ?? null;
  if (item.asked === 'basics') return { ...base, kind: 'why', reason, basics: true };
  const input = item.input;
  return {
    ...base,
    kind: 'why',
    reason: reason ?? (input ? fmt(ENGINE_COPY[lang].followUp, { n: input.affects.length }) : null),
    documents: groupReferenceSources(input?.sources ?? []),
    affects: [...new Set((input?.affects ?? []).map((v) => GROUP_OF[v]))],
    blocking: input?.blocking ?? true,
  };
}


type Current =
  | { kind: 'question'; param: EntryItem['param']; item?: EntryItem; editing: boolean }
  | { kind: 'record' }
  | { kind: 'loading' | 'done' | 'error' };

export function Stage({ onOpenSources, dismissDisabled }: {
  onOpenSources: (selection: ReaderSelection) => void;
  dismissDisabled: boolean;
}) {
  const lang = useStore((s) => s.lang);
  const stream = useStore((s) => s.stream);
  const answered = useStore((s) => s.answered);
  const activeParam = useStore((s) => s.activeParam);
  const recordStage = useStore((s) => s.recordStage);
  const recordYes = useStore((s) => s.values.history_known === true);
  const engine = useStore((s) => s.engine);
  const hasResponse = useStore((s) => !!s.response);
  const setHighlight = useStore((s) => s.setHighlight);
  const reasons = useQuestionReasons(lang);
  const t = DICTS[lang];
  const scroller = useRef<HTMLDivElement>(null);
  const [openEdge, setOpenEdge] = useState<string | null>(null);
  const [hoverEdge, setHoverEdge] = useState<string | null>(null);
  const phone = useIsPhone();

  // On a phone the card covers the path, so a tap anywhere else closes it.
  useEffect(() => {
    if (!phone || !openEdge) return;
    const close = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (document.getElementById(`why-${openEdge}`)?.contains(target)) return;
      if (document.getElementById(`why-toggle-${openEdge}`)?.contains(target)) return;
      setOpenEdge(null);
      setHoverEdge(null);
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [phone, openEdge]);

  useEffect(() => {
    if (dismissDisabled) return;
    const dismiss = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      const popover = openEdge && document.getElementById(`why-${openEdge}`);
      if (popover && event.target instanceof Node && popover.contains(event.target)) {
        document.getElementById(`why-toggle-${openEdge}`)?.focus({ preventScroll: true });
      }
      setOpenEdge(null);
      setHoverEdge(null);
    };
    window.addEventListener('keydown', dismiss);
    return () => window.removeEventListener('keydown', dismiss);
  }, [openEdge, dismissDisabled]);

  /* ---- what the big card shows -------------------------------------- */
  const open = openQuestions({ stream, answered });
  const entryFor = (param: EntryItem['param']) =>
    stream.find((i): i is EntryItem => i.type === 'entry' && i.param === param && !i.refId);
  let current: Current;
  if (activeParam) current = { kind: 'question', param: activeParam, item: entryFor(activeParam), editing: !!answered[activeParam] };
  else if (recordYes && recordStage !== 'done') current = { kind: 'record' };
  else if (open[0]) current = { kind: 'question', param: open[0].param, item: open[0], editing: false };
  else if (engine === 'error') current = { kind: 'error' };
  else if (engine === 'loading' || (!hasResponse && basicsMissing(answered).length === 0)) current = { kind: 'loading' };
  else current = { kind: 'done' };

  /* ---- the path above it -------------------------------------------- */
  const editingId = current.kind === 'question' && current.editing ? current.item?.id : undefined;
  const items = stream.filter(
    (i): i is PathItem =>
      i.id !== editingId && (i.type === 'scan' || (i.type === 'entry' && (!!i.refId || !!answered[i.param]))),
  );
  const edges = new Map(items.map((i) => [i.id, edgeFor(i, lang, reasons)]));
  const cardItem = current.kind === 'question' && !current.editing ? current.item : undefined;
  const cardEdge = cardItem?.asked ? edgeFor(cardItem, lang, reasons) : null;
  if (cardItem && cardEdge) edges.set(cardItem.id, cardEdge);

  const focusEdge = hoverEdge ?? openEdge;
  const highlightKey = (focusEdge && edges.get(focusEdge)?.affects.join()) || '';
  useEffect(() => {
    setHighlight(highlightKey ? (highlightKey.split(',') as VaccineGroup[]) : []);
  }, [highlightKey, setHighlight]);

  const cardKey =
    current.kind === 'question' ? (current.item?.id ?? `edit-${current.param}`) : current.kind === 'record' ? 'record-step' : `status-${current.kind}`;

  /*
   * Keep the big card in the vertical centre: the space below it is half of
   * what the card leaves free, and the view stays scrolled to the bottom, so
   * the path grows upwards out of view however long it gets.
   */
  const cardBox = useRef<HTMLDivElement>(null);
  const [viewH, setViewH] = useState(0);
  const [cardH, setCardH] = useState(0);
  useEffect(() => {
    const view = scroller.current;
    const card = cardBox.current;
    if (!view || !card) return;
    const ro = new ResizeObserver(() => {
      setViewH(view.clientHeight);
      setCardH(card.offsetHeight);
    });
    ro.observe(view);
    ro.observe(card);
    return () => ro.disconnect();
  }, []);
  const below = Math.max(24, Math.round((viewH - cardH) / 2));

  useEffect(() => {
    const el = scroller.current;
    if (el) requestAnimationFrame(() => el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' }));
  }, [cardKey, items.length, below]);

  const edgeProps = (id: string, target: string, pending = false) => ({
    id,
    info: edges.get(id)!,
    target,
    pending,
    open: openEdge === id,
    overlay: phone,
    onToggle: () => setOpenEdge((e) => (e === id ? null : id)),
    onClose: () => {
      setOpenEdge(null);
      setHoverEdge(null);
      document.getElementById(`why-toggle-${id}`)?.focus({ preventScroll: true });
    },
    onOpenSources,
    onHover: (on: boolean) => setHoverEdge(on ? id : null),
  });

  return (
    <section ref={scroller} className="scroll-quiet min-h-0 min-w-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex min-h-full w-full max-w-[860px] flex-col items-center justify-end px-6 pt-12">
        <LayoutGroup>
          <AnimatePresence initial={false}>
            {items.map((item, i) => (
              <motion.div
                key={item.id}
                data-path-item
                layout="position"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1, transition: { duration: 0.2, delay: 0.06 } }}
                exit={{ opacity: 0, height: 0, transition: { duration: 0.18, ease: [0.4, 0, 0.2, 1] } }}
                transition={spring}
                className={cx('flex w-full shrink-0 flex-col items-center', phone && openEdge === item.id && 'relative z-30')}
              >
                {i > 0 && <Edge {...edgeProps(item.id, targetLabel(item, t))} />}
                {item.type === 'scan' ? <ScanNode item={item} /> : <AnswerNode item={item} />}
              </motion.div>
            ))}
          </AnimatePresence>

          {items.length > 0 && (
            <motion.div
              layout="position"
              transition={spring}
              data-path-item
              className={cx('flex w-full shrink-0 flex-col items-center', phone && cardItem && openEdge === cardItem.id && 'relative z-30')}
            >
              {cardItem && cardEdge ? (
                <Edge {...edgeProps(cardItem.id, t.params[cardItem.param].label, true)} />
              ) : (
                <PlainArrow />
              )}
            </motion.div>
          )}

          <div ref={cardBox} className="relative z-10 flex w-full shrink-0 justify-center">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.div key={cardKey} layout="position" transition={spring} className="flex w-full justify-center">
              {current.kind === 'question' ? (
                <QuestionCard param={current.param} editing={current.editing} />
              ) : current.kind === 'record' ? (
                <RecordCard />
              ) : (
                <StatusCard kind={current.kind} />
              )}
            </motion.div>
          </AnimatePresence>
          </div>
        </LayoutGroup>
        <div aria-hidden className="shrink-0 transition-[height] duration-300 ease-out" style={{ height: below }} />
      </div>
    </section>
  );
}

function targetLabel(item: PathItem, t: Dict): string {
  return item.type === 'entry' ? t.params[item.param].label : t.ui.scan;
}

function PlainArrow() {
  return (
    <div className="flex h-12 flex-col items-center">
      <Line className="flex-1" />
      <ArrowHead />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Edges                                                               */
/* ------------------------------------------------------------------ */

function Line({ dashed, className }: { dashed?: boolean; className?: string }) {
  return (
    <span
      aria-hidden
      className={cx('w-0 border-l', dashed ? 'border-dashed border-faint' : 'border-solid border-muted/60', className)}
    />
  );
}

function ArrowHead() {
  return (
    <svg width="12" height="7" viewBox="0 0 12 7" aria-hidden className="-mt-px text-muted">
      <path d="M1 1l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Edge({
  id,
  info,
  target,
  open,
  overlay,
  pending,
  onToggle,
  onClose,
  onHover,
  onOpenSources,
}: {
  id: string;
  info: EdgeInfo;
  target: string;
  open: boolean;
  overlay: boolean;
  pending: boolean;
  onToggle: () => void;
  onClose: () => void;
  onHover: (on: boolean) => void;
  onOpenSources: (selection: ReaderSelection) => void;
}) {
  const lang = useStore((s) => s.lang);
  const t = DICTS[lang];
  const clickable = info.kind === 'why';
  const dashed = !info.blocking || pending;

  return (
    <div className={cx('relative grid min-h-[52px] w-full grid-cols-[1fr_auto_1fr]', open && overlay && 'z-20')}>
      <div aria-hidden />

      <div className="flex flex-col items-center">
        <Line dashed={dashed} className="min-h-3 flex-1" />
        {clickable ? (
          <button
            type="button"
            id={`why-toggle-${id}`}
            onClick={onToggle}
            onMouseEnter={() => onHover(true)}
            onMouseLeave={() => onHover(false)}
            onFocus={() => onHover(true)}
            onBlur={() => onHover(false)}
            aria-expanded={open}
            aria-controls={`why-${id}`}
            aria-label={`${t.ui.path.showWhy}: ${target}`}
            className={cx(
              'my-1 flex h-6 w-6 items-center justify-center rounded-full border text-[11px] font-bold transition-[background-color,color,transform] hover:scale-110',
              open ? 'border-fg bg-fg text-bg' : 'border-muted bg-bg text-muted hover:border-fg hover:bg-fg hover:text-bg',
            )}
          >
            ?
          </button>
        ) : (
          <span className="my-1 h-1.5 w-1.5 rounded-full bg-faint" aria-hidden />
        )}
        <Line dashed={dashed} className="min-h-2 flex-1" />
        <ArrowHead />
      </div>

      <div className="flex min-w-0 items-center py-2 pl-4">
        <AnimatePresence initial={false} mode="wait">
          {open && clickable && !overlay ? (
            <WhyCard key="card" id={id} info={info} target={target} onOpenSources={onOpenSources} />
          ) : info.kind !== 'why' ? (
            <span key="tag" className="text-[11px] text-faint">
              {info.kind === 'scanned' ? t.ui.path.scanned : t.ui.path.entered}
            </span>
          ) : null}
        </AnimatePresence>
      </div>

      {/* Phone: the card lies on top of the arrow instead of beside it. */}
      <AnimatePresence initial={false}>
        {open && clickable && overlay && (
          <div className="absolute inset-x-0 top-0 flex justify-center">
            <WhyCard key="overlay" id={id} info={info} target={target} onOpenSources={onOpenSources} overlay onClose={onClose} />
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

function WhyCard({ id, info, target, onOpenSources, overlay = false, onClose }: {
  id: string;
  info: EdgeInfo;
  target: string;
  onOpenSources: (selection: ReaderSelection) => void;
  overlay?: boolean;
  onClose?: () => void;
}) {
  const lang = useStore((s) => s.lang);
  const t = DICTS[lang];
  const ref = useRef<HTMLDivElement>(null);

  return (
    <motion.div
      ref={ref}
      id={`why-${id}`}
      // Once the card has its full height, bring it and the question it explains into view.
      onAnimationComplete={() =>
        (overlay ? ref.current : (ref.current?.closest('[data-path-item]') ?? ref.current))?.scrollIntoView({
          block: 'nearest',
          behavior: 'smooth',
        })
      }
      initial={overlay ? { opacity: 0, y: -6, scale: 0.97 } : { opacity: 0, x: -10, height: 0 }}
      animate={overlay ? { opacity: 1, y: 0, scale: 1 } : { opacity: 1, x: 0, height: 'auto' }}
      exit={overlay ? { opacity: 0, y: -4, scale: 0.98 } : { opacity: 0, x: -6, height: 0 }}
      transition={{ duration: 0.22, ease: [0.4, 0, 0.2, 1] }}
      role={overlay ? 'dialog' : undefined}
      aria-label={overlay ? target : undefined}
      className={cx('w-full max-w-[340px]', !overlay && 'overflow-hidden')}
    >
      <div
        className={cx(
          'relative rounded-2xl border border-line bg-surface p-4 text-[13px] leading-relaxed',
          overlay && 'shadow-[0_12px_40px_-12px_rgba(0,0,0,0.35)]',
        )}
      >
        {overlay && onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label={t.ui.close}
            className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full text-muted hover:bg-raised hover:text-fg"
          >
            <Icon.cross width={12} height={12} />
          </button>
        )}
        <div className={cx('text-[10px] font-semibold uppercase tracking-[0.14em] text-muted', overlay && 'pr-8')}>{t.ui.path.why}</div>
        <div className={cx('mt-0.5 text-[15px] font-semibold leading-snug', overlay && 'pr-8')}>{target}</div>
        {info.reason && <p className="mt-2 text-[14px] leading-snug">{info.reason}</p>}
        {info.explanation && <p className="mt-2 text-muted">{info.explanation}</p>}
        {info.affects.length > 0 && (
          <div className="mt-3">
            <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">{t.ui.path.affects}</div>
            <div className="flex flex-wrap gap-1.5">
              {info.affects.map((g) => (
                <span key={g} className="inline-flex items-center gap-1.5 rounded-full bg-raised py-0.5 pl-1 pr-2.5 text-[12px] font-medium">
                  <VaccineGlyph group={g} size={18} />
                  {t.groups[g]}
                </span>
              ))}
            </div>
          </div>
        )}
        <div className="mt-3 flex items-center gap-2 text-[12px] text-muted">
          <span
            className={cx('h-0 w-4 border-t', info.blocking ? 'border-solid border-muted' : 'border-dashed border-muted')}
            aria-hidden
          />
          {info.basics ? t.ui.path.basics : info.blocking ? t.ui.path.required : t.ui.path.optional}
        </div>
        <DocumentLinks documents={info.documents} lang={lang} onOpen={onOpenSources} compact />
      </div>
    </motion.div>
  );
}


/* ------------------------------------------------------------------ */
/* Small boxes                                                         */
/* ------------------------------------------------------------------ */

/** Settles into the path from below, where the card it summarises just left. */
function NodeShell({ children }: { children: ReactNode }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 14, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ ...spring, delay: 0.06, opacity: { duration: 0.2, delay: 0.06 } }}
      className="relative w-full max-w-[360px] rounded-[18px] border border-line bg-surface"
    >
      {children}
    </motion.div>
  );
}

function AnswerNode({ item }: { item: EntryItem }) {
  const lang = useStore((s) => s.lang);
  const values = useStore((s) => s.values);
  const dose = useStore((s) => s.doses.find((d) => d.id === item.refId));
  const requestFocus = useStore((s) => s.requestFocus);
  const removeItem = useStore((s) => s.removeItem);
  const t = DICTS[lang];

  let value: string;
  if (item.refId) {
    if (dose) {
      const d = formatDose(dose, lang);
      value = `${d.name} · ${d.detail}`;
    } else return null;
  } else {
    const raw = displayValue(item.param, values);
    value = formatValue(item.param, raw, lang, values);
  }

  return (
    <NodeShell>
      <div className="group flex items-center gap-2 px-4 py-2.5">
        <button
          type="button"
          disabled={!!item.refId}
          onClick={() => requestFocus(item.param)}
          title={item.refId ? undefined : t.ui.edit}
          className="min-w-0 flex-1 text-left"
        >
          <div className="text-[10px] font-medium uppercase tracking-[0.1em] text-muted">{t.params[item.param].label}</div>
          <div className="truncate text-[15px] font-semibold leading-snug">{value}</div>
        </button>
        {item.refId ? (
          <button
            type="button"
            onClick={() => removeItem(item.id)}
            aria-label={t.ui.remove}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-faint opacity-0 transition-opacity hover:bg-raised hover:text-fg focus-visible:opacity-100 group-hover:opacity-100"
          >
            <Icon.cross width={12} height={12} />
          </button>
        ) : (
          <Icon.pencil width={13} height={13} className="shrink-0 text-faint opacity-0 transition-opacity group-hover:opacity-100" />
        )}
      </div>
    </NodeShell>
  );
}

function ScanNode({ item }: { item: ScanItem }) {
  const lang = useStore((s) => s.lang);
  const doses = useStore((s) => s.doses);
  const removeDose = useStore((s) => s.removeDose);
  const setScanDialog = useStore((s) => s.setScanDialog);
  const today = useStore((s) => s.values.consultation_date as string);
  const birthDate = useStore((s) => s.values.birth_date as string | undefined);
  const [open, setOpen] = useState(false);
  const t = DICTS[lang];
  const mine = doses.filter((d) => item.doseIds.includes(d.id));
  // Same rule as "To review" in the booklet review: entries the engine cannot use yet.
  const missing = mine.filter((d) => scanBlocker(entryReviewFields(d), today, birthDate)).length;
  return (
    <NodeShell>
      <div className="flex items-center pr-3">
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex min-w-0 flex-1 items-center gap-2 py-2.5 pl-4 pr-2 text-left">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-[0.1em] text-muted">
              <Icon.scan width={11} height={11} />
              {fmt(t.ui.dosesOnRecord, { n: mine.length })}
            </div>
            <div className="truncate text-[15px] font-semibold leading-snug">
              {[...new Set(mine.map((d) => t.vaccines[d.vaccine].short))].join(' · ')}
            </div>
          </div>
          {missing > 0 && (
            <span title={fmt(t.ui.scanToReview, { n: missing })} className="flex h-5 shrink-0 items-center rounded-full border border-review px-1.5 text-[10px] font-semibold text-review">
              ! {missing}
            </span>
          )}
          <Icon.chevron width={13} height={13} className={cx('shrink-0 text-faint transition-transform', open && 'rotate-180')} />
        </button>
        <IconButton onClick={() => setScanDialog({ kind: 'edit', scanId: item.id })} aria-label={t.ui.scanEdit} title={t.ui.scanEdit}>
          <Icon.pencil width={15} height={15} />
        </IconButton>
      </div>
      <AnimatePresence initial={false}>
        {open && (
          <motion.ul
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden border-t border-line px-4"
          >
            {mine.map((d) => {
              const f = formatDose(d, lang);
              return (
                <li key={d.id} className="flex items-center gap-3 py-1.5 text-[13px]">
                  <span className="w-20 shrink-0 font-semibold">{f.name}</span>
                  <span className="min-w-0 flex-1 truncate text-muted">{f.detail}</span>
                  <button
                    type="button"
                    onClick={() => removeDose(d.id)}
                    className="shrink-0 rounded-lg px-2 py-1 font-medium text-review hover:bg-raised"
                  >
                    {t.ui.delete}
                  </button>
                </li>
              );
            })}
          </motion.ul>
        )}
      </AnimatePresence>
    </NodeShell>
  );
}
