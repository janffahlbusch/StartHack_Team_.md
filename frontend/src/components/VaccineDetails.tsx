import type { ReactNode } from 'react';
import type { Reason, Target, VaccineResult, Verdict } from '../../../src/engine/types';
import { isParamId } from '../domain/params';
import { citationIds, referenceDocuments } from '../domain/referenceDocuments';
import { calendarInterval, nextDoseStep } from '../domain/vaccineDetails';
import { CANTON_BY_CODE, GROUP_OF } from '../domain/vaccines';
import { DICTS, fmt, formatDate } from '../i18n';
import { ENGINE_COPY, formatRuleText } from '../i18n/engine';
import { REFERENCES } from '../i18n/references';
import { VACCINE_DETAIL_COPY } from '../i18n/vaccineDetails';
import { useStore } from '../store';
import type { Lang } from '../types';
import { VaccineGlyph } from './Glyphs';
import { DocumentLinks, type ReaderSelection } from './SourceReader';
import { Icon, cx } from './ui';
import { VaccineInfoPreview } from './VaccineInformation';

/** Colour of a verdict. Colour is reserved for the verdict; everything else stays black and white. */
export type Tone = 'due' | 'warn' | 'ok' | 'none';
export const TONE_TEXT: Record<Tone, string> = { due: 'text-due', warn: 'text-warn', ok: 'text-ok', none: 'text-faint' };

type SourceButton = (label: string, ids: (string | null | undefined)[]) => ReactNode;

/**
 * One vaccine, top to bottom: the verdict, the doctor note, an overview of
 * timing, pharmacy and coverage, the schedule, the vaccine information card,
 * and folded checks, warnings and sources.
 */
export function VaccineDetails({ target, result, status, tone, onOpenSources, onOpenInfo }: {
  target: Target;
  result?: VaccineResult;
  status: string;
  tone: Tone;
  onOpenSources: (selection: ReaderSelection) => void;
  onOpenInfo: () => void;
}) {
  const lang = useStore((s) => s.lang);
  const sources = useStore((s) => s.response?.sources);
  const doses = useStore((s) => s.doses);
  const today = useStore((s) => s.values.consultation_date as string);
  const t = DICTS[lang];
  const copy = ENGINE_COPY[lang];
  const labels = VACCINE_DETAIL_COPY[lang];
  const answer = result?.result === 'answer' ? result : undefined;
  const unknown = result?.result === 'unknown' ? result : undefined;
  const question = result?.result === 'follow_up_question' ? result.question : undefined;
  const timingStep = answer && nextDoseStep(answer.recommendation, today);
  const interval = calendarInterval(timingStep);
  const review = unknown?.needs_review.flatMap((id) => doses.filter((dose) => dose.id === id)) ?? [];
  const documents = result ? referenceDocuments(citationIds(result), sources) : [];
  const reason = answer && formatRuleText(answer.recommendation.reason, lang, '');
  const reasonSources = answer?.recommendation.sources.filter((id) =>
    id !== 'KLV_3_AGE_DEF' && !answer.checks.some((check) => check.source === id) &&
    !answer.recommendation.calculation.some((step) => step.key === 'calc.age' && step.source === id),
  ) ?? [];
  const questionText = question && (isParamId(question.field) ? t.params[question.field].q : copy.unresolved);
  const reviewText = unknown && formatRuleText(unknown.where_to_check, lang,
    review.length ? copy.review : unknown.where_to_check.source ? copy.checkSource : copy.unresolved);
  const nextDose = answer?.recommendation.next_dose;
  const nextLabel = nextDose?.earliest ? copy.earliest : t.ui.nextDose;
  const subline = !nextDose ? null
    : interval && interval.date < today ? fmt(labels.dueSince, { date: formatDate(interval.date) })
    : nextDose.date <= today ? t.ui.dueNow
    : `${nextLabel} ${formatDate(nextDose.date)}`;

  const sourceButton: SourceButton = (label, ids) => {
    const verifiedIds = ids.filter((id) => id && sources?.[id]?.quote.trim());
    const documents = referenceDocuments([...new Set(verifiedIds)], sources);
    if (!documents.length) return null;
    return <CitationButton label={label} lang={lang} onClick={() => onOpenSources({ documents, index: 0 })} />;
  };

  return (
    <div className="pb-2 lg:border-t lg:border-line">
      <section className="px-5 pt-5">
        <span className="mb-4 flex size-13 items-center justify-center rounded-2xl bg-raised lg:hidden">
          <VaccineGlyph group={GROUP_OF[target]} size={36} />
        </span>
        <div className="flex items-start justify-between gap-2">
          <h4 className={cx('text-[34px] font-bold leading-[1.1] tracking-[-0.03em]', TONE_TEXT[tone])}>{status}</h4>
          {answer && sourceButton(t.ui.why, [timingStep?.source, ...reasonSources])}
          {unknown && sourceButton(labels.review, [unknown.where_to_check.source])}
          {question && sourceButton(labels.followUp, [question.source])}
        </div>
        {subline && <p className="mt-2 text-[15px] font-semibold">{subline}</p>}
        {(reason || reviewText || questionText) && (
          <p className="mt-3 text-sm leading-relaxed text-muted">{reason || reviewText || questionText}</p>
        )}
        {!!review.length && (
          <ul className="mt-3 flex flex-wrap gap-1.5">
            {review.map((dose) => (
              <li key={dose.id} className="rounded-lg border border-line px-2 py-1 text-xs">
                {t.vaccines[dose.vaccine].short} · {dose.date ? formatDate(dose.date, dose.date_precision) : t.ui.dateUnknown}
              </li>
            ))}
          </ul>
        )}
      </section>

      {answer?.doctor_needed.value && (
        <section className="mx-4 mt-5 flex gap-2.5 rounded-2xl border border-line bg-surface px-4 py-3">
          <span aria-hidden className="mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border-[1.5px] border-warn text-[10px] font-extrabold leading-none text-warn">!</span>
          <div className="min-w-0 flex-1">
            <h4 className="text-sm font-semibold">{copy.doctor}</h4>
            <Notes items={answer.doctor_needed.reasons} lang={lang} title={copy.doctor} sourceButton={sourceButton} muted />
          </div>
        </section>
      )}

      {answer && (
        <VerdictDetails
          answer={answer}
          today={today}
          lang={lang}
          timingStep={timingStep}
          reasonSources={reasonSources}
          sourceButton={sourceButton}
        />
      )}

      <Heading>{labels.about}</Heading>
      <div className="px-4">
        <VaccineInfoPreview target={target} info={result?.info} lang={lang} onOpen={onOpenInfo} />
      </div>

      <div className="mx-5 mt-6 border-t border-line">
        {!!answer?.checks.length && (
          <Fold title={copy.checks} count={answer.checks.length}>
            <Notes items={answer.checks} lang={lang} title={copy.checks} sourceButton={sourceButton} />
          </Fold>
        )}
        {!!answer?.warnings.length && (
          <Fold title={copy.warnings} count={answer.warnings.length}>
            <Notes items={answer.warnings} lang={lang} title={copy.warnings} sourceButton={sourceButton} />
          </Fold>
        )}
      </div>
      <DocumentLinks documents={documents} lang={lang} onOpen={onOpenSources} />
    </div>
  );
}

function VerdictDetails({ answer, today, lang, timingStep, reasonSources, sourceButton }: {
  answer: Verdict;
  today: string;
  lang: Lang;
  timingStep: ReturnType<typeof nextDoseStep>;
  reasonSources: string[];
  sourceButton: SourceButton;
}) {
  const t = DICTS[lang];
  const copy = ENGINE_COPY[lang];
  const labels = VACCINE_DETAIL_COPY[lang];
  const references = REFERENCES[lang];
  const { recommendation, pharmacy, insurance } = answer;
  const nextDose = recommendation.next_dose;
  const interval = calendarInterval(timingStep);
  // The engine lists the vaccine-specific cantonal row before general conditions and federal context.
  const [cantonRow, ...pharmacyContext] = pharmacy.sources;
  const pharmacyEvidence = answer.vaccine === 'dt' && pharmacy.permission === 'not_confirmed'
    ? pharmacyContext.filter((id) => id === 'IMPFPLAN_T1_FN13_NO_DT')
    : pharmacy.sources;
  const conditionsEvidence = pharmacy.conditions_key === 'pharmacy.first_dose_by_doctor' ||
    pharmacy.conditions_key === 'pharmacy.below_min_age' ? [cantonRow] : pharmacyEvidence;
  const pharmacyReason = pharmacy.conditions_key && formatRuleText({ key: pharmacy.conditions_key }, lang, '');
  const pharmacyLabel = `${t.ui.pharmacy.title} · ${CANTON_BY_CODE[pharmacy.canton]?.name ?? pharmacy.canton}`;
  // Before the OKP rules apply, show what they will say from as_of (computed by the engine).
  const upcoming = insurance.upcoming;
  const coverageDate = formatDate(insurance.as_of);
  const coverageValue = upcoming
    ? fmt(copy.coverageFrom, { date: coverageDate, value: references.coverage[upcoming.covered] })
    : references.coverage[insurance.covered];
  const coverageNote = upcoming
    ? [formatRuleText(upcoming.reason, lang, ''), copy.notBillableYet]
    : [formatRuleText(insurance.reason, lang, ''), fmt(copy.asOf, { date: coverageDate })];
  const coverageSources = upcoming ? upcoming.sources : insurance.sources;
  const nextLabel = nextDose?.earliest ? copy.earliest : t.ui.nextDose;
  const nextValue = nextDose && (nextDose.date <= today ? t.ui.dueNow : formatDate(nextDose.date));
  const dueFromRecommendation = !timingStep && nextDose?.date === today &&
    (recommendation.status === 'booster_due' || recommendation.status === 'catch_up_needed') && reasonSources.length > 0;
  const timingSources = dueFromRecommendation ? reasonSources : [timingStep?.source];
  const timingSource = sourceButton(nextLabel, timingSources);
  // Without an interval step the schedule still shows the last recorded dose (or none) and the next date.
  const counted = recommendation.calculation.find((step) => step.key === 'calc.count_doses')?.params?.doses;
  const counts = Array.isArray(counted);
  const lastDose = counts ? counted.filter((date): date is string => typeof date === 'string').sort().at(-1) : undefined;

  return (
    <>
      <Heading>{labels.overview}</Heading>
      <dl className="mx-5 divide-y divide-line">
        {nextDose && nextValue && (
          <Row label={nextLabel} note={timingSource ? undefined : labels.noTimingPassage} source={timingSource}>
            {nextValue}
          </Row>
        )}
        <Row label={pharmacyLabel} note={pharmacyReason || undefined} source={sourceButton(pharmacyLabel, [...pharmacyEvidence, ...(pharmacyReason ? conditionsEvidence : [])])}>
          {references.pharmacy[pharmacy.permission]}
        </Row>
        {pharmacy.min_age != null && (
          <Row label={labels.minAge} source={sourceButton(labels.minAge, [cantonRow])}>
            {pharmacy.min_age} {t.ui.years}
          </Row>
        )}
        <Row label={t.ui.coverage.title} note={coverageNote.filter(Boolean).join(' · ')} source={sourceButton(t.ui.coverage.title, coverageSources)}>
          {coverageValue}
        </Row>
      </dl>

      {(nextDose || counts || recommendation.calculation.length > 0) && (
        <>
          <Heading>{labels.schedule}</Heading>
          <div className="mx-5">
            {(interval || nextDose || counts) && (
              <ol className="ml-1 space-y-1 border-l-2 border-line pl-4 text-sm">
                {interval ? (
                  <>
                    <TimelineItem label={recommendation.reason.key === 'covid_19.after_infection' ? labels.infectionUsed : labels.doseUsed} date={interval.from} />
                    <li className="py-0.5 text-xs text-muted">
                      + {fmt(labels.interval, { n: interval.amount, unit: labels.units[interval.unit][Number(interval.amount !== 1)] })}
                    </li>
                    <TimelineItem label={labels.eligibleFrom} date={interval.date} strong />
                  </>
                ) : (
                  <>
                    {counts && <TimelineItem label={labels.lastDose} date={lastDose} empty={labels.noDose} />}
                    {nextDose && (nextDose.date <= today
                      ? <TimelineItem label={labels.vaccinateToday} date={today} strong due />
                      : <TimelineItem label={nextLabel} date={nextDose.date} strong />)}
                  </>
                )}
              </ol>
            )}
            {!!recommendation.calculation.length && (
              <details className="group mt-3">
                <summary className="flex cursor-pointer list-none items-center justify-between py-2 text-sm font-semibold [&::-webkit-details-marker]:hidden">
                  {copy.calculation}
                  <Icon.chevron className="-rotate-90 text-faint transition-transform group-open:rotate-0" />
                </summary>
                <ol className="mt-1 list-decimal space-y-1 border-t border-line pl-5 pt-2 text-sm">
                  {recommendation.calculation.map((step, index) => {
                    const text = formatRuleText(step, lang, copy.step);
                    return (
                      <li key={index}>
                        <div className="flex items-center justify-between gap-2">
                          <span>{text}</span>
                          {sourceButton(text, [step.source])}
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </details>
            )}
          </div>
        </>
      )}
    </>
  );
}

function Heading({ children }: { children: ReactNode }) {
  return <h4 className="px-5 pb-1 pt-7 text-xl font-bold tracking-tight">{children}</h4>;
}

function Row({ label, note, source, children }: { label: string; note?: string; source: ReactNode; children: ReactNode }) {
  return (
    <div className="py-2">
      <div className="flex min-h-9 items-center gap-3">
        <dt className="min-w-0 flex-1 text-sm text-muted">{label}</dt>
        <dd className="max-w-[60%] text-right text-[15px] font-semibold leading-snug">{children}</dd>
        {source ?? <span aria-hidden className="-mr-2.5 w-11 shrink-0" />}
      </div>
      {note && <dd className="pr-9 text-xs leading-snug text-faint">{note}</dd>}
    </div>
  );
}

function TimelineItem({ label, date, empty, strong, due }: { label: string; date?: string; empty?: string; strong?: boolean; due?: boolean }) {
  return (
    <li className={cx(
      'relative flex flex-wrap items-baseline justify-between gap-x-2 py-1',
      'before:absolute before:-left-[1.4rem] before:top-[0.6rem] before:size-2.5 before:rounded-full',
      due ? 'before:bg-due' : strong ? 'before:bg-fg' : 'before:bg-faint',
    )}>
      <span className="text-muted">{label}</span>
      {date
        ? <time dateTime={date} className={cx('font-semibold tabular-nums', due && 'text-due')}>{formatDate(date)}</time>
        : <span className="font-semibold text-faint">{empty}</span>}
    </li>
  );
}

function Fold({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  return (
    <details className="group border-b border-line">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 text-[15px] font-semibold [&::-webkit-details-marker]:hidden">
        {title}
        <span className="flex items-center gap-1 text-sm font-normal text-faint">
          {count}
          <Icon.chevron className="-rotate-90 transition-transform group-open:rotate-0" />
        </span>
      </summary>
      <div className="pb-3">{children}</div>
    </details>
  );
}

function Notes({ items, lang, title, sourceButton, muted }: { items: Reason[]; lang: Lang; title: string; sourceButton: SourceButton; muted?: boolean }) {
  const notes = new Map<string, (string | null)[]>();
  for (const item of items) {
    const text = formatRuleText(item, lang, item.source ? ENGINE_COPY[lang].checkSource : '');
    if (text) notes.set(text, [...notes.get(text) ?? [], item.source]);
  }
  return (
    <ul className={cx('divide-y divide-line text-sm', muted && 'text-muted')}>
      {[...notes].map(([text, ids]) => (
        <li key={text} className="flex min-h-9 items-center justify-between gap-2 py-1">
          <span>{text}</span>
          {sourceButton(title + ' · ' + text, ids)}
        </li>
      ))}
    </ul>
  );
}

function CitationButton({ label, lang, onClick }: { label: string; lang: Lang; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      aria-label={fmt(VACCINE_DETAIL_COPY[lang].sourceFor, { detail: label })}
      onClick={(event) => { event.currentTarget.focus({ preventScroll: true }); onClick(); }}
      className="-mr-2.5 grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-raised hover:text-fg"
    >
      <span aria-hidden className="grid size-[19px] place-items-center rounded-full border border-current font-serif text-xs font-bold leading-none">i</span>
    </button>
  );
}
