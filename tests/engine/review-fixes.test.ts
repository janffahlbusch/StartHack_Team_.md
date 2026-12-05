// Regressions from the review of the evidence branch:
// - under-16 must never return medical_order_needed (ALL-I02: OKP in pharmacy only from 16)
// - immunodeficient people boost dT every 10 years (DT-S10, IMPFPLAN_T1_FN13_IMMUNO)
// - the basic-dose schedule cites its actual source (IMPFPLAN_T4_AGE_DOSES)
import { describe, expect, it } from 'vitest';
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
