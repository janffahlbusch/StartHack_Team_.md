import { TARGETS, type Target, type VaccineResult } from '../../../src/engine/types';
import { ENGINE_COPY, formatRuleText, isNotIndicated } from '../i18n/engine';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { formatValue } from '../domain/format';
import { referenceDocuments } from '../domain/referenceDocuments';
import { isParamId } from '../domain/params';
import { yearsBetween } from '../domain/parse';
import { CANTON_BY_CODE, DISPLAY_CODE, GROUP_OF, isDue } from '../domain/vaccines';
import { DICTS, fmt, forAudience, formatDate } from '../i18n';
import { VACCINE_DETAIL_COPY } from '../i18n/vaccineDetails';
import { basicsMissing, openQuestions, screenValue, useStore } from '../store';
import type { Lang } from '../types';
import { VaccineGlyph } from './Glyphs';
import { DocumentLinks, type ReaderSelection } from './SourceReader';
import { TransferSheet } from './TransferSheet';
import { Icon, cx } from './ui';
import { TONE_TEXT, VaccineDetails, type Tone } from './VaccineDetails';
import { VaccineInfoReader, VaccinePanel } from './VaccineInformation';

type CardState = 'booster_due' | 'catch_up_needed' | 'up_to_date' | 'information_missing' | 'not_recommended' | 'undetermined' | 'unclear' | 'pending';

const RANK: Record<CardState, number> = {
  booster_due: 0,
  catch_up_needed: 1,
  undetermined: 2,
  information_missing: 3,
  unclear: 4,
  up_to_date: 5,
  not_recommended: 6,
  pending: 7,
};

function cardState(result: VaccineResult | undefined, questionOpen: boolean): CardState {
  if (!result) return 'pending';
  if (result.result === 'unknown') return 'unclear';
  if (result.result === 'follow_up_question') return questionOpen ? 'undetermined' : 'unclear';
  const { reason, status } = result.recommendation;
  return status === 'up_to_date' && isNotIndicated(reason) ? 'not_recommended' : status;
}

type Group = 'due' | 'review' | 'done' | 'skip';

/**
 * Section of the list a card sits in. "Not recommended" gets its own section:
 * the vaccination was not given, so it does not belong with the done ones.
 * Cards still waiting for the engine get no section.
 */
function groupOf(state: CardState): Group | null {
  if (state === 'booster_due' || state === 'catch_up_needed') return 'due';
  if (state === 'up_to_date') return 'done';
  if (state === 'not_recommended') return 'skip';
  if (state === 'pending') return null;
  return 'review';
}

const TONE_OF_GROUP: Record<Group, Tone> = { due: 'due', review: 'warn', done: 'ok', skip: 'none' };

function toneOf(state: CardState): Tone {
  const group = groupOf(state);
  return group ? TONE_OF_GROUP[group] : 'none';
}

export function Outcome({ onOpenSources, dismissDisabled, recommendationsOnly = false }: {
  onOpenSources: (selection: ReaderSelection) => void;
  dismissDisabled: boolean;
  recommendationsOnly?: boolean;
}) {
  const lang = useStore((s) => s.lang);
  const response = useStore((s) => s.response);
  const engine = useStore((s) => s.engine);
  const answered = useStore((s) => s.answered);
  const stream = useStore((s) => s.stream);
  const highlight = useStore((s) => s.highlight);
  const [expanded, setExpanded] = useState<Target[]>([]);
  const [mobileTarget, setMobileTarget] = useState<Target>();
  const [infoTarget, setInfoTarget] = useState<Target>();
  const [transferOpen, setTransferOpen] = useState(false);
  // Only the recommended vaccinations start open; the other sections fold away.
  const [folded, setFolded] = useState<Group[]>(['review', 'done', 'skip']);
  const resultsPanel = useRef<HTMLElement>(null);
  const t = DICTS[lang];

  useEffect(() => {
    if (dismissDisabled || mobileTarget || infoTarget || transferOpen || !expanded.length) return;
    const dismiss = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (event.target instanceof HTMLElement && resultsPanel.current?.contains(event.target)) {
        event.target.closest('article')?.querySelector<HTMLElement>('button[aria-expanded="true"]')?.focus({ preventScroll: true });
      }
      setExpanded([]);
    };
    window.addEventListener('keydown', dismiss);
    return () => window.removeEventListener('keydown', dismiss);
  }, [dismissDisabled, expanded.length, infoTarget, mobileTarget, transferOpen]);

  const byTarget = new Map(response?.results.map((result) => [result.vaccine, result]));
  const cards = TARGETS.map((target, index) => {
    const result = byTarget.get(target);
    const field = result?.result === 'follow_up_question' ? result.question.field : null;
    const questionOpen = !recommendationsOnly && field !== null && isParamId(field) && !answered[field];
    return { target, group: GROUP_OF[target], result, state: cardState(result, questionOpen), index };
  }).sort((a, b) => RANK[a.state] - RANK[b.state] || a.index - b.index);

  const mobileCard = cards.find((card) => card.target === mobileTarget);
  const due = response?.results.filter(isDue).length ?? 0;
  const order = cards.map((c) => c.target).join();
  const sameVisit = response?.same_visit;
  const copy = ENGINE_COPY[lang];
  const labels = VACCINE_DETAIL_COPY[lang];
  const waiting = !recommendationsOnly && basicsMissing(answered).length > 0;
  const hasOpenQuestions = !recommendationsOnly && openQuestions({ stream, answered }).length > 0;
  const groupSize = (group: Group) => cards.filter((card) => groupOf(card.state) === group).length;

  return (
    <aside ref={resultsPanel} className={cx(
      'scroll-quiet flex min-h-0 w-full flex-col overflow-y-auto',
      recommendationsOnly ? 'max-w-3xl pt-10' : 'border-line lg:w-[440px] lg:shrink-0 lg:border-l xl:w-[480px]',
    )}>
      {!recommendationsOnly && <Patient />}

      <div className="px-5 pb-8 sm:px-7">
        <div className={cx('px-2 sm:px-0', recommendationsOnly ? 'pt-0' : 'pt-6')}>
          <div className="display text-[84px] tabular-nums">
            <Count value={response ? due : null} />
          </div>
          <div className="mt-1 text-[22px] font-semibold tracking-tight">
            {labels.dueCount[due === 1 ? 0 : 1]}
          </div>
          {waiting && <div className="mt-2 text-[13px] text-muted">{t.ui.waitingBasics}</div>}
        </div>

        {response && !waiting && !hasOpenQuestions && (
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={(event) => { event.currentTarget.focus({ preventScroll: true }); setTransferOpen(true); }}
            className="mt-6 flex h-12 w-full items-center gap-3 rounded-2xl bg-fg px-4 text-[15px] font-semibold text-bg transition-opacity hover:opacity-85"
          >
            <Icon.qr />
            <span className="flex-1 text-left">{labels.transfer}</span>
            <Icon.chevron className="-rotate-90" />
          </button>
        )}

        <div className="mt-2">
        {sameVisit && (
          <div className="mb-3 rounded-2xl border border-line p-4 text-[13px]">
            <Detail title={copy.sameVisit}>
              <p className="mb-1 font-semibold">
                {new Intl.ListFormat(lang).format(sameVisit.vaccines.map((target) => t.vaccines[DISPLAY_CODE[target]].short))}
              </p>
              <p>{formatRuleText(sameVisit.reason, lang, copy.sameVisitUnknown)}</p>
            </Detail>
            <DocumentLinks documents={referenceDocuments(sameVisit.sources, response.sources)} lang={lang} onOpen={onOpenSources} />
          </div>
        )}
        </div>

        {/*
          Cards slide (a transform) only when their order changes. Size changes
          animate the real height instead, so neighbours flow with them and are
          never drawn on top of each other. Each card is its own compositing
          layer, which keeps Safari from leaving stale paint behind a moved card.
        */}
        <div className="flex flex-col gap-2">
          {cards.map((c, index) => {
            const group = groupOf(c.state);
            const heading = group && group !== (index > 0 ? groupOf(cards[index - 1].state) : null);
            const isFolded = !!group && folded.includes(group);
            return [
              heading && (
                <motion.h3
                  key={`group-${group}`}
                  layout="position"
                  layoutDependency={order}
                  className="mt-6 first:mt-4"
                >
                  <button
                    type="button"
                    aria-expanded={!isFolded}
                    onClick={() => setFolded((current) => current.includes(group) ? current.filter((g) => g !== group) : [...current, group])}
                    className="flex w-full items-baseline justify-between rounded-lg px-2 text-left text-xl font-bold tracking-tight sm:px-0"
                  >
                    {labels.groups[group]}
                    <span className="flex items-center gap-1 text-[13px] font-medium tracking-normal text-muted">
                      {groupSize(group)}
                      <Icon.chevron className={cx('transition-transform', isFolded && '-rotate-90')} />
                    </span>
                  </button>
                </motion.h3>
              ),
              !isFolded && <motion.div
              key={c.target}
              layout="position"
              layoutDependency={order}
              transition={{ type: 'spring', stiffness: 380, damping: 36 }}
              style={{ willChange: 'transform' }}
            >
              <VaccineCard
                target={c.target}
                onOpenSources={onOpenSources}
                onOpenMobile={() => setMobileTarget(c.target)}
                onOpenInfo={() => setInfoTarget(c.target)}
                open={expanded.includes(c.target)}
                onToggle={() => setExpanded((current) =>
                  current.includes(c.target) ? current.filter((target) => target !== c.target) : [...current, c.target],
                )}
                result={c.result}
                state={c.state}
                busy={engine === 'loading'}
                emphasis={highlight.length === 0 ? null : highlight.includes(c.group) ? 'on' : 'off'}
                scrollTo={highlight[0] !== undefined && cards.find((x) => highlight.includes(x.group))?.target === c.target}
              />
            </motion.div>,
            ];
          })}
        </div>
      </div>
      <AnimatePresence>
        {response && mobileCard && (
          <VaccinePanel
            key={mobileCard.target}
            title={t.vaccines[DISPLAY_CODE[mobileCard.target]].name}
            lang={lang}
            onClose={() => setMobileTarget(undefined)}
          >
            <div className="mx-auto max-w-xl pb-6">
              <VaccineDetails
                target={mobileCard.target}
                result={mobileCard.result}
                status={statusLabel(mobileCard.state, lang)}
                tone={toneOf(mobileCard.state)}
                onOpenSources={onOpenSources}
                onOpenInfo={() => setInfoTarget(mobileCard.target)}
              />
            </div>
          </VaccinePanel>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {response && infoTarget && (
          <VaccineInfoReader
            key={infoTarget}
            target={infoTarget}
            info={byTarget.get(infoTarget)?.info}
            lang={lang}
            onOpenSources={onOpenSources}
            onClose={() => setInfoTarget(undefined)}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {transferOpen && <TransferSheet lang={lang} onClose={() => setTransferOpen(false)} />}
      </AnimatePresence>
    </aside>
  );
}

function Count({ value }: { value: number | null }) {
  return (
    <AnimatePresence mode="popLayout" initial={false}>
      <motion.span
        key={value ?? 'none'}
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -18 }}
        transition={{ duration: 0.22 }}
        className="inline-block"
      >
        {value ?? <span className="mb-[0.18em] inline-block h-[0.07em] w-[0.5em] rounded-full bg-faint align-middle" />}
      </motion.span>
    </AnimatePresence>
  );
}

function Patient() {
  const lang = useStore((s) => s.lang);
  const audience = useStore((s) => s.audience);
  const values = useStore((s) => s.values);
  const answered = useStore((s) => s.answered);
  const requestFocus = useStore((s) => s.requestFocus);
  const t = DICTS[lang];
  const dob = values.birth_date as string | undefined;
  const today = values.consultation_date as string;
  const age = dob ? yearsBetween(dob, today) : null;
  const canton = CANTON_BY_CODE[values.canton as string];

  const chips: { key: string; label: string; onClick?: () => void; strong?: boolean }[] = [
    { key: 'canton', label: canton?.name ?? '', onClick: () => requestFocus('canton') },
  ];
  if (answered.visit_reason) {
    chips.push({
      key: 'reason',
      label: formatValue('visit_reason', values.visit_reason, lang, values),
      onClick: () => requestFocus('visit_reason'),
    });
  }
  for (const screen of ['risk_screen', 'risk_groups'] as const) {
    const picked = screenValue(screen, values);
    if (picked.length) {
      chips.push({
        key: screen,
        label: formatValue(screen, picked, lang, values),
        onClick: () => requestFocus(screen),
        strong: true,
      });
    }
  }
  if (values['conditions.immunodeficient'] === true) {
    chips.push({ key: 'immuno', label: t.params['conditions.immunodeficient'].label, strong: true });
  }

  return (
    <div className="px-7 pt-6">
      <div className="text-[13px] text-muted">
        {age === null ? forAudience(t.ui.noPatient, audience) : `${age} ${t.ui.years}`}
        {dob && ` · ${fmt(t.ui.born, { date: formatDate(dob) })}`}
      </div>
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        <AnimatePresence initial={false}>
          {chips.map((c) => (
            <motion.button
              key={c.key}
              type="button"
              layout="position"
              initial={{ opacity: 0, scale: 0.85 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.85 }}
              onClick={c.onClick}
              disabled={!c.onClick}
              className={cx(
                'max-w-full truncate rounded-full border px-3 py-1 text-[12px] font-medium transition-colors',
                c.strong ? 'border-fg bg-fg text-bg' : 'border-line text-fg enabled:hover:border-fg',
              )}
            >
              {c.label}
            </motion.button>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}

function VaccineCard({
  target,
  onOpenSources,
  onOpenMobile,
  onOpenInfo,
  open,
  onToggle,
  result,
  state,
  busy,
  emphasis,
  scrollTo,
}: {
  target: Target;
  onOpenSources: (selection: ReaderSelection) => void;
  onOpenMobile: () => void;
  onOpenInfo: () => void;
  open: boolean;
  onToggle: () => void;
  result?: VaccineResult;
  state: CardState;
  busy: boolean;
  /** Set while an arrow in the path that concerns this vaccine is hovered or open. */
  emphasis: 'on' | 'off' | null;
  scrollTo: boolean;
}) {
  const cardRef = useRef<HTMLDivElement>(null);
  // The card's height follows its content with an animation (see the list above).
  const contentRef = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = contentRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setHeight(el.offsetHeight + 2)); // + top and bottom border
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    if (scrollTo) cardRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [scrollTo]);
  const lang = useStore((s) => s.lang);
  const t = DICTS[lang];
  const group = GROUP_OF[target];
  const doctor = result?.result === 'answer' && result.doctor_needed.value;
  const title = t.vaccines[DISPLAY_CODE[target]].name;

  return (
    <motion.article
      ref={cardRef}
      initial={false}
      animate={{ height: height ?? 'auto' }}
      transition={{ type: 'tween', duration: 0.25, ease: [0.4, 0, 0.2, 1] }}
      className={cx(
        'overflow-hidden rounded-2xl border border-line bg-surface transition-[opacity,box-shadow] duration-300',
        emphasis === 'on' && 'shadow-[0_0_0_2px_var(--card-ring-gap,var(--bg)),0_0_0_4px_var(--card-ring,var(--fg))]',
        emphasis === 'off' && 'opacity-30',
        state === 'pending' && 'border-dashed bg-transparent',
      )}
    >
      <div ref={contentRef}>
        <div className={cx('relative transition-colors', !!result && 'hover:bg-raised/45')}>
          <header className="flex items-center gap-3 px-4 py-3.5">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-raised"><VaccineGlyph group={group} size={28} /></span>
            <div className="min-w-0 flex-1">
              <h3 id={`vaccine-${target}-title`} className="flex items-center gap-1.5 text-[15px] font-semibold leading-snug">
                <span className="min-w-0">{title}</span>
                {doctor && <DoctorMark label={VACCINE_DETAIL_COPY[lang].doctorMark} />}
              </h3>
              <Verdict state={state} busy={busy && (state === 'pending' || state === 'undetermined')} expanded={open} />
            </div>
            <Icon.chevron className={cx('-rotate-90 shrink-0 text-faint transition-transform lg:rotate-0', open && 'lg:rotate-180', !result && 'lg:hidden')} />
          </header>

          {result && (
            <button
              type="button"
              aria-labelledby={`vaccine-${target}-title`}
              aria-expanded={open}
              onClick={onToggle}
              className="absolute inset-0 hidden size-full rounded-2xl focus-visible:-outline-offset-2 lg:block"
            />
          )}
          <button
            type="button"
            aria-labelledby={`vaccine-${target}-title`}
            aria-haspopup="dialog"
            onClick={(event) => { event.currentTarget.focus({ preventScroll: true }); onOpenMobile(); }}
            className="absolute inset-0 size-full rounded-2xl focus-visible:-outline-offset-2 lg:hidden"
          />
        </div>

        <AnimatePresence initial={false}>
          {open && result && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} className="hidden lg:block">
              <VaccineDetails
                target={target}
                result={result}
                status={statusLabel(state, lang)}
                tone={toneOf(state)}
                onOpenSources={onOpenSources}
                onOpenInfo={onOpenInfo}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.article>
  );
}

function Detail({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <div className="mb-1 text-[10px] font-semibold uppercase tracking-[0.14em] opacity-55">{title}</div>
      {children}
    </div>
  );
}

function statusLabel(state: CardState, lang: Lang): string {
  if (state === 'booster_due' || state === 'catch_up_needed' || state === 'information_missing') return ENGINE_COPY[lang][state];
  return DICTS[lang].ui.rec[state];
}

function DoctorMark({ label }: { label: string }) {
  return (
    <span role="img" aria-label={label} title={label} className="grid size-4 shrink-0 place-items-center rounded-full border-[1.5px] border-warn text-[10px] font-extrabold leading-none text-warn">
      !
    </span>
  );
}

function Verdict({ state, busy, expanded }: { state: CardState; busy: boolean; expanded: boolean }) {
  const lang = useStore((s) => s.lang);
  const tone = toneOf(state);
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={state}
        initial={{ opacity: 0, y: 3 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -3 }}
        transition={{ duration: 0.16 }}
        className={cx(
          'mt-0.5 text-[13px] leading-snug',
          TONE_TEXT[tone],
          tone !== 'none' && 'font-semibold',
          busy && 'shimmer',
          expanded && 'lg:hidden',
        )}
      >
        {statusLabel(state, lang)}
      </motion.div>
    </AnimatePresence>
  );
}
