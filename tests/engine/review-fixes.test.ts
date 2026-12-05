// Regressions from the review of the evidence branch:
// - under-16 must never return medical_order_needed (ALL-I02: OKP in pharmacy only from 16)
// - immunodeficient people boost dT every 10 years (DT-S10, IMPFPLAN_T1_FN13_IMMUNO)
// - the basic-dose schedule cites its actual source (IMPFPLAN_T4_AGE_DOSES)
import { describe, expect, it } from 'vitest';
import { evaluate as evaluateWithRulebook } from '../../src/engine';
import { isRulebook } from '../../src/engine/rulebook';
import { evaluate, entry, person, RULEBOOK } from './fixtures';
import type { CounterInput, Target } from '../../src/engine/types';

const run = (p: CounterInput, target: Target) => evaluate({ ...p, question: { vaccines: [target] } })[0];

describe('review regressions', () => {
  it('under-16 with unknown status: coverage "no" citing KOMM_2.1_AGE16, not a medical order', () => {
    const r = run(person({ age: 11, today: '2027-01-02', history_known: false }), 'dt');
    expect(r).toMatchObject({
      result: 'answer',
      insurance: { covered: 'no', reason: { key: 'ins.under_16' }, sources: ['KOMM_2.1_AGE16'] },
      doctor_needed: { value: true },
    });
  });

  it('under-16 with a due dose: coverage stays "no" (a medical order does not unlock pharmacy billing)', () => {
    const p = person({
      birth_date: '2016-03-01',
      today: '2027-12-01',
      conditions: { tbe_series_verified: true },
      entries: [entry('tbe', '2016-04-03'), entry('tbe', '2016-05-08'), entry('tbe', '2017-01-19')],
    });
    const r = run(p, 'tbe');
    expect(r).toMatchObject({
      result: 'answer',
      recommendation: { status: 'booster_due' },
      insurance: { covered: 'no', reason: { key: 'ins.under_16' }, sources: ['KOMM_2.1_AGE16'] },
      doctor_needed: { value: true },
    });
  });

  const dtEntries = () => [
    entry('dtpa_ipv', '1986-04-01'), entry('dtpa_ipv', '1986-06-01'), entry('dtpa_ipv', '1986-10-01'),
    entry('dtpa_ipv', '1988-01-01'), entry('dtpa', '2016-06-01'), // last dose at age 30
  ];

  it('dT interval is 20 years at 25–64', () => {
    expect(run(person({ birth_date: '1986-01-01', entries: dtEntries() }), 'dt')).toMatchObject({
      result: 'answer',
      recommendation: { status: 'up_to_date', next_dose: { date: '2036-06-01' } },
    });
  });

  it('dT interval is 10 years when immunodeficient (so the booster is due)', () => {
    const r = run(person({ birth_date: '1986-01-01', entries: dtEntries(), conditions: { immunodeficient: true } }), 'dt');
    expect(r).toMatchObject({
      result: 'answer',
      recommendation: { status: 'booster_due' },
    });
    expect((r as any).recommendation.reason.params.due_since).toBe('2026-06-01');
  });

  it('the basic-dose schedule cites Table 4 (3–5 doses by age), not the ≥65 booster quote', () => {
    const p = RULEBOOK.vaccines.dt.basic_doses_by_age_at_first_dose;
    expect(p.source).toBe('IMPFPLAN_T4_AGE_DOSES');
    const s = RULEBOOK.sources.find((x) => x.id === p.source)!;
    expect(s.quote).toContain('3–5 Dosen');
    expect(s.locator).toMatchObject({ pdf_page: 21 });
  });
});

describe('cantonal dTpa-IPV restrictions', () => {
  const restricted = 'warn.no_ipv_combination_in_canton';
  const review = 'warn.ipv_formulation_review';
  const input = (canton: string) => person({
    pharmacy_canton: canton,
    birth_date: '2001-01-01',
    entries: [entry('dtpa', '2012-01-01')],
    question: { vaccines: ['pertussis'] },
  });

  it('does not warn when the workbook lists dTpa-IPV in St. Gallen', () => {
    const result = evaluate(input('SG'))[0];
    expect(result).toMatchObject({ result: 'answer', recommendation: { status: 'booster_due' } });
    expect(result).not.toMatchObject({ warnings: expect.arrayContaining([expect.objectContaining({ key: restricted })]) });
    expect(result).not.toMatchObject({ warnings: expect.arrayContaining([expect.objectContaining({ key: review })]) });
  });

  it.each([['FR', 'allowed'], ['VD', 'follow_up_only']])('shows the cited restriction in %s and preserves %s', (canton, permission) => {
    expect(evaluate(input(canton))[0]).toMatchObject({
      result: 'answer',
      pharmacy: { permission },
      warnings: expect.arrayContaining([{ key: restricted, source: `CANTON_${canton}_DTPA`, params: { canton } }]),
    });
  });

  it('asks for review when the workbook leaves the formulation unclear', () => {
    expect(evaluate(input('ZH'))[0]).toMatchObject({
      result: 'answer',
      warnings: expect.arrayContaining([{ key: review, source: 'CANTON_ZH_DTPA', params: { canton: 'ZH' } }]),
    });
  });

  it('accepts legacy rulebooks and asks for review when their structured value is absent', () => {
    const legacy = structuredClone(RULEBOOK);
    for (const row of legacy.cantonal.rules) delete row.dtpa_ipv_permission;
    expect(isRulebook(legacy)).toBe(true);
    expect(evaluateWithRulebook(input('FR'), legacy)[0]).toMatchObject({
      result: 'answer',
      warnings: expect.arrayContaining([{ key: review, source: 'CANTON_FR_DTPA', params: { canton: 'FR' } }]),
    });
  });

  it('does not use the St. Gallen listing to establish plain dT permission', () => {
    expect(run(input('SG'), 'dt')).toMatchObject({
      result: 'answer',
      pharmacy: { permission: 'not_confirmed', conditions_key: 'pharmacy.dt_formulation_review' },
    });
  });
});
