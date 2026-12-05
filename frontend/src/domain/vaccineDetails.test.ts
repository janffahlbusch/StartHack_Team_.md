import { describe, expect, it } from 'vitest';
import type { CalculationStep, Verdict } from '../../../src/engine/types';
import { calendarInterval, nextDoseStep } from './vaccineDetails';

const lastDose: CalculationStep = {
  key: 'calc.add_years',
  source: 'booster',
  params: { from: '2009-03-20', years: 10, result: '2019-03-20' },
};

function recommendation(date: string, calculation: CalculationStep[]): Verdict['recommendation'] {
  return { status: 'booster_due', reason: { key: 'test' }, next_dose: { date }, calculation, sources: [] };
}

describe('dose timing evidence', () => {
  it('uses the interval that led to the actual eligibility threshold for a due-now result', () => {
    const today = '2026-12-05';
    const compare = { key: 'calc.compare_today', source: null, params: { date: '2019-03-20', today, result: 'due' } };
    const unrelated = { key: 'calc.add_months', source: 'other', params: { from: today, months: 2, result: '2027-02-05' } };
    const step = nextDoseStep(recommendation(today, [lastDose, compare, unrelated]), today);
    expect(step?.source).toBe('booster');
    expect(calendarInterval(step)).toEqual({ from: '2009-03-20', date: '2019-03-20', amount: 10, unit: 'years' });
  });

  it('uses a matching future date without claiming unrelated calculations as evidence', () => {
    expect(nextDoseStep(recommendation('2019-03-20', [lastDose]), '2019-01-01')).toBe(lastDose);
    expect(nextDoseStep(recommendation('2019-01-01', [lastDose]), '2019-01-01')).toBeUndefined();
    expect(nextDoseStep(recommendation('2019-03-21', [lastDose]), '2019-01-01')).toBeUndefined();
  });
});
