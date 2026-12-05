import type { CalculationStep, Verdict } from '../../../src/engine/types';

const INTERVAL_UNITS = {
  'calc.add_years': 'years',
  'calc.add_months': 'months',
  'calc.add_weeks': 'weeks',
} as const;

export function calendarInterval(step: CalculationStep | undefined) {
  if (!step || !(step.key in INTERVAL_UNITS)) return undefined;
  const unit = INTERVAL_UNITS[step.key as keyof typeof INTERVAL_UNITS];
  const from = step.params?.from;
  const date = step.params?.result;
  const amount = step.params?.[unit];
  if (typeof from === 'string' && typeof date === 'string' && typeof amount === 'number') {
    return { from, date, amount, unit };
  }
}

/** A due-now verdict can report today's date even though the calculated threshold was earlier. */
export function nextDoseStep(recommendation: Verdict['recommendation'], today: string): CalculationStep | undefined {
  const { next_dose, calculation } = recommendation;
  if (!next_dose) return undefined;

  const matches = (step: CalculationStep, date: string) =>
    step.params?.result === date && (step.key in INTERVAL_UNITS || step.key === 'calc.dt.booster_at_age');
  const comparisons = calculation.slice().reverse();
  if (next_dose.date !== today) return comparisons.find((step) => matches(step, next_dose.date));

  for (const [index, comparison] of comparisons.entries()) {
    const date = comparison.params?.date;
    if (comparison.key !== 'calc.compare_today' || comparison.params?.today !== today ||
        comparison.params?.result !== 'due' || typeof date !== 'string') continue;
    const step = comparisons.slice(index + 1).find((step) => matches(step, date));
    if (step) return step;
  }
}
