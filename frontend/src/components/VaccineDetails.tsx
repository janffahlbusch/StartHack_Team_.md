import type { ReactNode } from 'react';
import type { Reason, Target, VaccineResult, Verdict } from '../../../src/engine/types';
import { isParamId } from '../domain/params';
import { citationIds, referenceDocuments } from '../domain/referenceDocuments';
import { calendarInterval, nextDoseStep } from '../domain/vaccineDetails';
import { CANTON_BY_CODE, isDue } from '../domain/vaccines';
import { DICTS, fmt, formatDate } from '../i18n';
import { ENGINE_COPY, formatRuleText } from '../i18n/engine';
import { REFERENCES } from '../i18n/references';
import { VACCINE_DETAIL_COPY } from '../i18n/vaccineDetails';
import { useStore } from '../store';
import type { Lang } from '../types';
import { DocumentLinks, type ReaderSelection } from './SourceReader';
import { cx } from './ui';
import { VaccineInfoPreview } from './VaccineInformation';

type SourceButton = (label: string, ids: (string | null | undefined)[]) => ReactNode;

export function VaccineDetails({ target, result, status, onOpenSources, onOpenInfo }: {
  target: Target;
  result?: VaccineResult;
  status: string;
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
  const requiresReview = !!(unknown || question || answer?.recommendation.status === 'information_missing');

  const sourceButton: SourceButton = (label, ids) => {
    const verifiedIds = ids.filter((id) => id && sources?.[id]?.quote.trim());
    const documents = referenceDocuments(verifiedIds, sources);
    if (!documents.length) return null;
    return <CitationButton label={label} lang={lang} onClick={() => onOpenSources({ documents, index: 0 })} />;
  };

  return (
    <>
      <div className="space-y-3 border-t border-line px-4 pb-4 pt-4">
        <section className={cx(
          'rounded-2xl border px-4 pb-4 pt-3',
          requiresReview ? 'border-amber-500/35 bg-amber-500/10'
            : result && isDue(result) ? 'border-sky-500/35 bg-sky-500/10'
            : 'border-line bg-raised/65',
        )}>
          <div className="flex min-h-9 items-center justify-between gap-2">
            <h4 className="text-xl font-semibold leading-tight tracking-tight">{status}</h4>
            {answer && sourceButton(t.ui.why, [timingStep?.source, ...reasonSources])}
            {unknown && sourceButton(labels.review, [unknown.where_to_check.source])}
            {question && sourceButton(labels.followUp, [question.source])}
          </div>
          {(reason || reviewText || questionText) && (
            <p className="mt-1 text-sm leading-relaxed">{reason || reviewText || questionText}</p>
          )}
          {!!review.length && (
            <ul className="mt-3 flex flex-wrap gap-1.5">
              {review.map((dose) => (
                <li key={dose.id} className="rounded-lg border border-amber-500/30 px-2 py-1 text-xs">
                  {t.vaccines[dose.vaccine].short} · {dose.date ? formatDate(dose.date, dose.date_precision) : t.ui.dateUnknown}
                </li>
              ))}
            </ul>
          )}
        </section>
        {!!answer?.checks.length && (
          <DetailCard title={copy.checks}>
            <Notes items={answer.checks} lang={lang} title={copy.checks} sourceButton={sourceButton} />
          </DetailCard>
        )}
        {answer?.doctor_needed.value && (
          <section className="rounded-2xl border border-amber-500/35 bg-amber-500/10 px-4 py-3">
            <h4 className="flex items-center gap-2 text-sm font-semibold">
              <span aria-hidden className="grid size-5 shrink-0 place-items-center rounded-full border border-amber-500/70">!</span>
              {copy.doctor}
            </h4>
            <Notes items={answer.doctor_needed.reasons} lang={lang} title={copy.doctor} sourceButton={sourceButton} />
          </section>
        )}
        {answer && (
          <VerdictDetails answer={answer} today={today} lang={lang} timingStep={timingStep} reasonSources={reasonSources} sourceButton={sourceButton} />
        )}
        <VaccineInfoPreview target={target} info={result?.info} lang={lang} onOpen={onOpenInfo} />
      </div>
      <DocumentLinks documents={documents} lang={lang} onOpen={onOpenSources} />
    </>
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
  const { recommendation, pharmacy, insurance, warnings } = answer;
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
  const minimumAge = pharmacy.min_age == null ? undefined : fmt(t.ui.minAge, { n: pharmacy.min_age });
  const coverageDate = fmt(copy.asOf, { date: formatDate(insurance.as_of) });
  const coverageReason = formatRuleText(insurance.reason, lang, '');
  const nextLabel = nextDose?.earliest ? copy.earliest : t.ui.nextDose;
  const nextValue = nextDose && (nextDose.date <= today ? t.ui.dueNow : formatDate(nextDose.date));
  const dueFromRecommendation = !timingStep && nextDose?.date === today && isDue(answer) && reasonSources.length > 0;
  const timingSources = dueFromRecommendation ? reasonSources : [timingStep?.source];
  const timingSource = sourceButton(nextLabel, timingSources);

  return (
    <>
      {(nextDose || recommendation.calculation.length > 0) && (
        <DetailCard title={labels.timing}>
          {nextDose && (
            <>
              <DetailHeading title={nextLabel} source={timingSource}>
                {nextValue}
              </DetailHeading>
              {!timingSource && <p className="mt-2 text-xs text-muted">{labels.noTimingPassage}</p>}
              {interval && (
                <div className="mt-3 rounded-xl border border-line bg-raised/50 px-3 py-3 text-sm">
                  <ol className="space-y-2 border-l border-line pl-3">
                    <li className="relative flex flex-wrap items-baseline justify-between gap-x-2 before:absolute before:-left-4 before:top-[0.42rem] before:size-[7px] before:rounded-full before:bg-muted">
                      <span className="text-muted">{recommendation.reason.key === 'covid_19.after_infection' ? labels.infectionUsed : labels.doseUsed}</span>
                      <time dateTime={interval.from} className="font-medium tabular-nums">{formatDate(interval.from)}</time>
                    </li>
                    <li className="text-xs text-muted">
                      + {fmt(labels.interval, { n: interval.amount, unit: labels.units[interval.unit][Number(interval.amount !== 1)] })}
                    </li>
                    <li className="relative flex flex-wrap items-baseline justify-between gap-x-2 before:absolute before:-left-4 before:top-[0.42rem] before:size-[7px] before:rounded-full before:bg-sky-500">
                      <span className="text-muted">{labels.eligibleFrom}</span>
                      <time dateTime={interval.date} className="font-medium tabular-nums">{formatDate(interval.date)}</time>
                    </li>
                  </ol>
                </div>
              )}
            </>
          )}
          {!!recommendation.calculation.length && (
            <details className="mt-2">
              <summary className="cursor-pointer py-2 text-sm font-semibold">{copy.calculation}</summary>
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
        </DetailCard>
      )}
      <DetailCard title={`${t.ui.pharmacy.title} · ${CANTON_BY_CODE[pharmacy.canton]?.name ?? pharmacy.canton}`}>
        <DetailHeading source={sourceButton(t.ui.pharmacy.title, pharmacyEvidence)}>
          {references.pharmacy[pharmacy.permission]}
        </DetailHeading>
        {(minimumAge || pharmacyReason) && (
          <div className="mt-2 divide-y divide-line border-t border-line text-sm">
            {minimumAge && (
              <div className="flex min-h-10 items-center justify-between gap-2">
                <span>{minimumAge}</span>
                {sourceButton(minimumAge, [cantonRow])}
              </div>
            )}
            {pharmacyReason && (
              <div className="flex min-h-10 items-center justify-between gap-2 py-1">
                <span>{pharmacyReason}</span>
                {sourceButton(pharmacyReason, conditionsEvidence)}
              </div>
            )}
          </div>
        )}
      </DetailCard>
      <DetailCard title={t.ui.coverage.title}>
        <DetailHeading source={sourceButton(t.ui.coverage.title, insurance.sources)}>
          {references.coverage[insurance.covered]}
        </DetailHeading>
        {coverageReason && <p className="mt-1 text-sm leading-relaxed">{coverageReason}</p>}
        <div className="mt-2 flex min-h-10 items-center justify-between gap-2 border-t border-line text-xs text-muted">
          <span>{coverageDate}</span>
          {sourceButton(coverageDate, insurance.sources)}
        </div>
      </DetailCard>
      {!!warnings.length && (
        <DetailCard title={copy.warnings} collapsible>
          <Notes items={warnings} lang={lang} title={copy.warnings} sourceButton={sourceButton} />
        </DetailCard>
      )}
    </>
  );
}

function DetailCard({ title, children, collapsible }: { title: string; children: ReactNode; collapsible?: boolean }) {
  const style = 'rounded-2xl border border-line bg-bg/40 px-3.5 py-3';
  if (collapsible) {
    return (
      <details className={style}>
        <summary className="cursor-pointer py-1 text-sm font-semibold">{title}</summary>
        {children}
      </details>
    );
  }

  return (
    <section className={style}>
      <h4 className="text-xs font-semibold text-muted">{title}</h4>
      {children}
    </section>
  );
}

function DetailHeading({ title, children, source }: { title?: string; children: ReactNode; source: ReactNode }) {
  return (
    <div className="flex min-h-9 items-center justify-between gap-2">
      <div className="min-w-0">
        {title && <div className="mt-2 text-xs font-medium text-muted">{title}</div>}
        <div className="text-base font-semibold leading-snug">{children}</div>
      </div>
      {source}
    </div>
  );
}

function Notes({ items, lang, title, sourceButton }: { items: Reason[]; lang: Lang; title: string; sourceButton: SourceButton }) {
  const notes = new Map<string, (string | null)[]>();
  for (const item of items) {
    const text = formatRuleText(item, lang, item.source ? ENGINE_COPY[lang].checkSource : '');
    if (text) notes.set(text, [...notes.get(text) ?? [], item.source]);
  }
  return (
    <ul className="mt-2 divide-y divide-line text-sm">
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
      className="grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-raised hover:text-fg"
    >
      <span aria-hidden className="grid size-[19px] place-items-center rounded-full border border-current font-serif text-xs font-bold leading-none">i</span>
    </button>
  );
}
