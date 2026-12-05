import { TARGETS, type Reason, type Target, type VaccineResult } from '../../../src/engine/types';
import { ENGINE_COPY, formatRuleText, isNotIndicated } from '../i18n/engine';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { formatValue } from '../domain/format';
import { citationIds, referenceDocuments } from '../domain/referenceDocuments';
import { isParamId } from '../domain/params';
import { yearsBetween } from '../domain/parse';
import { CANTON_BY_CODE, DISPLAY_CODE, GROUP_OF, isDue } from '../domain/vaccines';
import { DICTS, fmt, formatDate } from '../i18n';
import { REFERENCES } from '../i18n/references';
import { basicsMissing, screenValue, useStore } from '../store';
import type { Lang } from '../types';
import { VaccineGlyph } from './Glyphs';
import { PatientHandout } from './PatientHandout';
import { DocumentLinks, type ReaderSelection } from './SourceReader';
import { Icon, cx } from './ui';
import { VaccineInfoPreview, VaccineInfoReader, VaccinePanel } from './VaccineInformation';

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

export function Outcome({ onOpenSources, dismissDisabled }: {
  onOpenSources: (selection: ReaderSelection) => void;
  dismissDisabled: boolean;
}) {
  const lang = useStore((s) => s.lang);
  const response = useStore((s) => s.response);
  const engine = useStore((s) => s.engine);
  const answered = useStore((s) => s.answered);
  const highlight = useStore((s) => s.highlight);
  const [expanded, setExpanded] = useState<Target[]>([]);
  const [mobileTarget, setMobileTarget] = useState<Target>();
  const [infoTarget, setInfoTarget] = useState<Target>();
  const resultsPanel = useRef<HTMLElement>(null);
  const t = DICTS[lang];

  useEffect(() => {
    if (dismissDisabled || mobileTarget || infoTarget || !expanded.length) return;
    const dismiss = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (event.target instanceof HTMLElement && resultsPanel.current?.contains(event.target)) {
        event.target.closest('article')?.querySelector<HTMLElement>('button[aria-expanded="true"]')?.focus({ preventScroll: true });
      }
      setExpanded([]);
    };
    window.addEventListener('keydown', dismiss);
    return () => window.removeEventListener('keydown', dismiss);
  }, [dismissDisabled, expanded.length, infoTarget, mobileTarget]);

  const byTarget = new Map(response?.results.map((result) => [result.vaccine, result]));
  const cards = TARGETS.map((target, index) => {
    const result = byTarget.get(target);
    const field = result?.result === 'follow_up_question' ? result.question.field : null;
    const questionOpen = field !== null && isParamId(field) && !answered[field];
    return { target, group: GROUP_OF[target], result, state: cardState(result, questionOpen), index };
  }).sort((a, b) => RANK[a.state] - RANK[b.state] || a.index - b.index);

  const mobileCard = cards.find((card) => card.target === mobileTarget);
  const due = response?.results.filter(isDue).length ?? 0;
  const order = cards.map((c) => c.target).join();
  const assessed = cards.filter((c) => c.result?.result === 'answer').length;
  const sameVisit = response?.same_visit;
  const copy = ENGINE_COPY[lang];
  const waiting = basicsMissing(answered).length > 0;

  return (
    <aside ref={resultsPanel} className="scroll-quiet flex min-h-0 w-full flex-col overflow-y-auto border-line lg:w-[440px] lg:shrink-0 lg:border-l xl:w-[480px]">
      <Patient />

      <div className="px-7 pb-8">
        <div className="mb-5 flex items-end justify-between">
          <div>
            <div className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted">{t.ui.vaccines}</div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="display text-[56px] tabular-nums">
                <Count value={response ? due : null} />
              </span>
              <span className="text-[17px] font-medium text-muted">{t.ui.due}</span>
            </div>
          </div>
          <div className="pb-2 text-right text-[12px] text-muted">
            {waiting ? t.ui.waitingBasics : fmt(t.ui.resolved, { n: assessed, total: TARGETS.length })}
            <div className="mt-2 flex justify-end gap-1" aria-hidden>
              {cards.map((c) => (
                <motion.span
                  key={c.target}
                  layout
                  className={cx(
                    'h-1.5 w-5 rounded-full',
                    (c.state === 'booster_due' || c.state === 'catch_up_needed') && 'bg-fg',
                    (c.state === 'up_to_date' || c.state === 'not_recommended' || c.state === 'information_missing' || c.state === 'unclear') && 'bg-faint',
                    (c.state === 'pending' || c.state === 'undetermined') && 'bg-line',
                  )}
                />
              ))}
            </div>
          </div>
        </div>

        {response && !waiting && <PatientHandout />}

        {sameVisit && sameVisit.same_visit === 'allowed' && (
          <div className="mb-3 rounded-2xl border border-line p-4 text-[13px]">
            <Detail title={copy.sameVisit}>{copy.sameVisitAllowed}</Detail>
            <DocumentLinks documents={referenceDocuments(sameVisit.sources, response.sources)} lang={lang} onOpen={onOpenSources} />
          </div>
        )}

        {/*
          Cards slide (a transform) only when their order changes. Size changes
          animate the real height instead, so neighbours flow with them and are
          never drawn on top of each other. Each card is its own compositing
          layer, which keeps Safari from leaving stale paint behind a moved card.
        */}
        <div className="flex flex-col gap-2">
          {cards.map((c) => (
            <motion.div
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
            </motion.div>
          ))}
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
              <div className="flex items-center gap-3 px-4 py-4">
                <span className="flex size-11 items-center justify-center rounded-xl bg-raised">
                  <VaccineGlyph group={mobileCard.group} size={32} />
                </span>
                <StatusPill
                  state={mobileCard.state}
                  due={!!mobileCard.result && isDue(mobileCard.result)}
                  busy={engine === 'loading' && (mobileCard.state === 'pending' || mobileCard.state === 'undetermined')}
                />
              </div>
              {mobileCard.result?.result === 'answer' && <VaccineDecisions answer={mobileCard.result} lang={lang} />}
              <VaccineDetails
                target={mobileCard.target}
                result={mobileCard.result}
                onOpenSources={onOpenSources}
                onOpenInfo={() => setInfoTarget(mobileCard.target)}
              />
            </div>
          </VaccinePanel>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {response && infoTarget && (
          <VaccineInfoReader key={infoTarget} target={infoTarget} lang={lang} onClose={() => setInfoTarget(undefined)} />
        )}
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
  const values = useStore((s) => s.values);
  const answered = useStore((s) => s.answered);
  const doses = useStore((s) => s.doses);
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
  if (doses.length) chips.push({ key: 'doses', label: fmt(t.ui.dosesOnRecord, { n: doses.length }) });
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
    <div className="px-7 pb-7 pt-8">
      <div className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted">{t.ui.patient}</div>
      <div className="mt-2 flex items-baseline gap-2">
        <span className="display text-[88px] tabular-nums">
          <Count value={age} />
        </span>
        <span className="text-[17px] font-medium text-muted">
          {age === null ? t.ui.noPatient : t.ui.years}
          {dob && <span className="block text-[13px] font-normal">{fmt(t.ui.born, { date: formatDate(dob) })}</span>}
        </span>
      </div>
      <div className="mt-4 flex flex-wrap gap-1.5">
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
  const due = result ? isDue(result) : false;
  const group = GROUP_OF[target];
  const title = t.vaccines[DISPLAY_CODE[target]].name;
  const answer = result?.result === 'answer' ? result : undefined;

  return (
    <motion.article
      ref={cardRef}
      initial={false}
      animate={{ height: height ?? 'auto' }}
      transition={{ type: 'tween', duration: 0.25, ease: [0.4, 0, 0.2, 1] }}
      className={cx(
        'overflow-hidden rounded-2xl border border-line bg-surface transition-[opacity,box-shadow] duration-300',
        due && 'vaccine-card-due',
        emphasis === 'on' && 'shadow-[0_0_0_2px_var(--card-ring-gap,var(--bg)),0_0_0_4px_var(--card-ring,var(--fg))]',
        emphasis === 'off' && 'opacity-30',
        state === 'pending' && 'border-dashed bg-transparent',
      )}
    >
      <div ref={contentRef}>
        <div className={cx('relative transition-colors', !!result && 'hover:bg-raised/45')}>
          <header className="flex items-center gap-3 px-4 pb-2 pt-3.5">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-raised"><VaccineGlyph group={group} size={26} /></span>
            <h3 id={`vaccine-${target}-title`} className="min-w-0 flex-1 text-[15px] font-semibold leading-snug">{title}</h3>
            <StatusPill state={state} busy={busy && (state === 'pending' || state === 'undetermined')} due={due} />
            <Icon.chevron className={cx('-rotate-90 shrink-0 text-muted transition-transform lg:rotate-0', open && 'lg:rotate-180', !result && 'lg:hidden')} />
          </header>

          {answer && <VaccineDecisions answer={answer} lang={lang} />}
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
              <VaccineDetails target={target} result={result} onOpenSources={onOpenSources} onOpenInfo={onOpenInfo} />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.article>
  );
}

function VaccineDetails({ target, result, onOpenSources, onOpenInfo }: {
  target: Target;
  result?: VaccineResult;
  onOpenSources: (selection: ReaderSelection) => void;
  onOpenInfo: () => void;
}) {
  const lang = useStore((s) => s.lang);
  const sources = useStore((s) => s.response?.sources);
  const doses = useStore((s) => s.doses);
  const today = useStore((s) => s.values.consultation_date as string);
  const t = DICTS[lang];
  const copy = ENGINE_COPY[lang];
  const answer = result?.result === 'answer' ? result : undefined;
  const unknown = result?.result === 'unknown' ? result : undefined;
  const nextDose = answer?.recommendation.next_dose;
  const reason = answer && formatRuleText(answer.recommendation.reason, lang, '');
  const review = unknown?.needs_review.flatMap((id) => doses.filter((dose) => dose.id === id)) ?? [];
  const documents = result ? referenceDocuments(citationIds(result), sources) : [];

  return (
    <>
      {result && (
        <div className="space-y-3 border-t border-line px-4 pb-3 pt-3 text-sm leading-relaxed">
          {answer && (
            <>
              {reason && <p>{reason}</p>}
              {nextDose && (
                <Detail title={nextDose.earliest ? copy.earliest : t.ui.nextDose}>
                  {nextDose.date <= today ? t.ui.dueNow : formatDate(nextDose.date)}
                </Detail>
              )}
              {!!answer.doctor_needed.reasons.length && (
                <RuleNotes items={answer.doctor_needed.reasons} lang={lang} />
              )}
              {(answer.pharmacy.min_age != null || answer.pharmacy.conditions_key) && (
                <Detail title={t.ui.pharmacy.title}>
                  {answer.pharmacy.min_age != null && <div>{fmt(t.ui.minAge, { n: answer.pharmacy.min_age })}</div>}
                  {answer.pharmacy.conditions_key && <div>{formatRuleText({ key: answer.pharmacy.conditions_key }, lang, '')}</div>}
                </Detail>
              )}
              <Detail title={t.ui.coverage.title}>
                {formatRuleText(answer.insurance.reason, lang, fmt(copy.asOf, { date: formatDate(answer.insurance.as_of) }))}
              </Detail>
              {!!answer.checks.length && <Detail title={copy.checks}><RuleNotes items={answer.checks} lang={lang} /></Detail>}
              {!!answer.warnings.length && <Detail title={copy.warnings}><RuleNotes items={answer.warnings} lang={lang} /></Detail>}
              {!!answer.recommendation.calculation.length && (
                <details>
                  <summary className="cursor-pointer font-medium">{copy.calculation}</summary>
                  <ol className="ml-4 mt-2 list-decimal space-y-1">
                    {answer.recommendation.calculation.map((step, i) => <li key={i}>{formatRuleText(step, lang, copy.step)}</li>)}
                  </ol>
                </details>
              )}
            </>
          )}
          {unknown && (
            <>
              <p>{formatRuleText(unknown.where_to_check, lang, review.length ? copy.review : unknown.where_to_check.source ? copy.checkSource : copy.unresolved)}</p>
              {!!review.length && (
                <ul className="list-inside list-disc">
                  {review.map((dose) => (
                    <li key={dose.id}>{t.vaccines[dose.vaccine].short} · {dose.date ? formatDate(dose.date, dose.date_precision) : t.ui.dateUnknown}</li>
                  ))}
                </ul>
              )}
            </>
          )}
          {result.result === 'follow_up_question' && (
            <p>{isParamId(result.question.field) ? t.params[result.question.field].q : copy.unresolved}</p>
          )}
        </div>
      )}
      <div className={cx('px-4 pb-4', !result && 'pt-3')}>
        <VaccineInfoPreview target={target} lang={lang} onOpen={onOpenInfo} />
      </div>
      <DocumentLinks documents={documents} lang={lang} onOpen={onOpenSources} />
    </>
  );
}

function VaccineDecisions({ answer, lang }: { answer: Extract<VaccineResult, { result: 'answer' }>; lang: Lang }) {
  const t = DICTS[lang];
  const copy = ENGINE_COPY[lang];
  const labels = REFERENCES[lang];

  return (
    <dl className="grid grid-cols-2 gap-x-3 gap-y-2 px-4 pb-3 pt-0.5">
      {answer.doctor_needed.value && (
        <div className="col-span-2 flex items-center gap-2 rounded-xl bg-amber-500/10 px-3 py-2">
          <span aria-hidden="true" className="flex size-5 shrink-0 items-center justify-center rounded-full border border-amber-500/50 text-xs font-bold">!</span>
          <dt className="sr-only">{labels.doctor}</dt>
          <dd className="text-[15px] font-semibold leading-snug">{copy.doctor}</dd>
        </div>
      )}
      <Decision label={t.ui.pharmacy.title} value={labels.pharmacy[answer.pharmacy.permission]} />
      <Decision label={t.ui.coverage.title} value={labels.coverage[answer.insurance.covered]} />
    </dl>
  );
}

function Decision({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-xl bg-raised px-3 py-2">
      <dt className="mb-0.5 text-xs text-muted">{label}</dt>
      <dd className="text-[15px] font-semibold leading-snug">{value}</dd>
    </div>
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

function RuleNotes({ items, lang }: { items: Reason[]; lang: Lang }) {
  const notes = [...new Set(items.map((item) =>
    formatRuleText(item, lang, item.source ? ENGINE_COPY[lang].checkSource : ''),
  ).filter(Boolean))];
  return notes.length ? <ul className="space-y-1">{notes.map((note) => <li key={note}>{note}</li>)}</ul> : null;
}

function statusLabel(state: CardState, lang: Lang): string {
  if (state === 'booster_due' || state === 'catch_up_needed' || state === 'information_missing') return ENGINE_COPY[lang][state];
  return DICTS[lang].ui.rec[state];
}

function StatusPill({ state, busy, due }: { state: CardState; busy: boolean; due: boolean }) {
  const lang = useStore((s) => s.lang);
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.span
        key={state}
        initial={{ opacity: 0, scale: 0.8 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.8 }}
        transition={{ duration: 0.16 }}
        className={cx(
          'inline-flex max-w-[42%] shrink-0 items-center gap-1.5 rounded-lg px-2 py-1 text-center text-xs font-semibold leading-tight',
          due && 'bg-fg text-bg',
          state === 'up_to_date' && 'bg-raised text-fg',
          (state === 'undetermined' || state === 'unclear') && 'border border-dashed border-muted text-muted',
          (state === 'not_recommended' || state === 'pending') && 'text-faint',
          busy && 'shimmer',
        )}
      >
        {state === 'up_to_date' && <Icon.check width={12} height={12} />}
        {statusLabel(state, lang)}
      </motion.span>
    </AnimatePresence>
  );
}
