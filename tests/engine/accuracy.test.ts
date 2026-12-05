import { describe, expect, it } from 'vitest';
import { evaluate, entry, person, B1_ENTRIES, RULEBOOK } from './fixtures';
import { evaluateVisit } from '../../src/engine';
import { isRulebook } from '../../src/engine/rulebook';
import type { CounterInput, Target } from '../../src/engine/types';
const run = (p: CounterInput, target: Target = 'tbe') => evaluate({ ...p, question: { vaccines: [target] } })[0];

describe('accuracy regressions', () => {
  it('requires review of independently uncertain doses', () => {
    const p = person({ age: 34, entries: ['2015-01-01', '2026-12-01'].map(d => entry('tbe', d, { confirmed_by_pharmacist: false })) });
    expect(run(p)).toMatchObject({ result: 'unknown', needs_review: p.entries.map(e => e.entry_id) });
  });
  it('does not count repeated same-day doses as a complete series', () => {
    expect(run(person({ age: 34, entries: [1,2,3].map(() => entry('tbe', '2026-01-01')) }))).toMatchObject({ result: 'unknown' });
  });
  it('asks the pharmacist to verify a complete TBE series against the product schedule', () => {
    expect(run(person({ birth_date:'1992-03-14', entries:B1_ENTRIES }))).toMatchObject({result:'follow_up_question',question:{field:'conditions.tbe_series_verified',source:'IMPFPLAN_3.1A_TBE_SCHEDULE'}});
    expect(run(person({ birth_date:'1992-03-14', entries:B1_ENTRIES, conditions:{tbe_series_verified:false} }))).toMatchObject({result:'unknown'});
  });
  it('does not compute a product-dependent TBE second dose date', () => {
    expect(run(person({ age:34, entries:[entry('tbe','2026-11-01')] }))).toMatchObject({result:'unknown',where_to_check:{key:'check.tbe_product_schedule'}});
  });
  it('requires product/schedule review before dating TBE dose 3 after a delayed second dose', () => {
    expect(run(person({ age: 34, entries: [entry('tbe', '2020-01-01'), entry('tbe', '2026-12-01')] }))).toMatchObject({ result: 'unknown' });
  });
  it('does not ignore an unclassified vaccination', () => {
    expect(run(person({ age: 68, entries: [entry('unknown', '2026-11-01')] }), 'influenza')).toMatchObject({ result: 'unknown' });
  });
  it.each(['2026-02-31', '2025-02-29', 'garbage'])('rejects impossible date %s', date => {
    expect(run(person({ age: 34, entries: [entry('tbe', date)] }))).toMatchObject({ result: 'unknown' });
  });
  it('rejects contradictory age and date of birth', () => {
    expect(run(person({ age: 20, birth_date: '1992-03-14' }))).toMatchObject({ result: 'unknown' });
  });
  it('rejects duplicate row identifiers', () => {
    expect(run(person({ age: 34, entries: [entry('tbe', '2025-01-01', {entry_id:'same'}), entry('tbe', '2025-02-01', {entry_id:'same'})] }))).toMatchObject({ result: 'unknown' });
  });
  it('rejects a string instead of a safety boolean', () => {
    const p = person({ age: 34 });
    (p.conditions as any).pregnant = 'false';
    expect(run(p)).toMatchObject({ result: 'unknown' });
  });
  it('applies healthy-only conditions even when age supplies the indication', () => {
    const r = run(person({ pharmacy_canton:'BE', age:68, conditions:{ indications:{influenza_risk:true} } }), 'influenza');
    expect(r).toMatchObject({ result:'answer', doctor_needed:{value:true} });
  });
  it('does not grant plain dT permission from a dTpa table row', () => {
    for (const canton of ['ZH','GL','GR','VD']) {
      expect(run(person({ pharmacy_canton:canton, birth_date:'1992-03-14', entries:B1_ENTRIES }), 'dt')).toMatchObject({ result:'answer', pharmacy:{permission:'not_confirmed',min_age:null} });
    }
  });
  it('does not infer physician-administered first dose from a booklet date', () => {
    expect(run(person({ pharmacy_canton:'GR', age:70, entries:[entry('pneumo_pcv13','2025-01-01')] }), 'pneumococcal')).toMatchObject({ result:'answer', pharmacy:{permission:'follow_up_only'} });
  });
  it('applies work/travel exclusion despite an independent doctor gate', () => {
    expect(run(person({ age:34, today:"2027-01-02", conditions:{pregnant:true, work_or_travel:true} }))).toMatchObject({ result:'answer', insurance:{covered:'no', reason:{key:'ins.work_or_travel'}} });
  });
  it('keeps the doctor order for a covered vaccination after the rules take effect', () => {
    expect(run(person({ age:34, today:"2027-01-02", conditions:{pregnant:true, work_or_travel:false} }))).toMatchObject({ result:'answer', insurance:{covered:'medical_order_needed'} });
  });
  it('records the engine and rulebook used for each visit', () => {
    const r = evaluateVisit(person({ age:34, question:{vaccines:['tbe']} }), RULEBOOK);
    expect(r).toMatchObject({engine_version:'0.2.0',rules_version:RULEBOOK.version,evaluated_on:'2026-12-05',validation_errors:[]});
  });
  it('asks about healthy-only conditions when the answer is unknown', () => {
    expect(run(person({ pharmacy_canton:'BE', age:68, conditions:{healthy_for_pharmacy:null} }), 'influenza')).toMatchObject({result:'follow_up_question',question:{field:'conditions.healthy_for_pharmacy'}});
  });
  it('does not apply 2027 insurance rules before their effective date', () => {
    expect(run(person({ age:34 }))).toMatchObject({ result:'answer', insurance:{covered:'unknown', reason:{key:'ins.rules_not_yet_effective'}, as_of:'2027-01-01'} });
  });
  it('computes the 2027 coverage in advance without changing today\'s answer', () => {
    const before = run(person({ age:34 }));
    const after = run(person({ age:34, today:'2027-01-01' }));
    expect(before).toMatchObject({ insurance:{ covered:'unknown', sources:[] } });
    expect(before.result === 'answer' && after.result === 'answer').toBe(true);
    if (before.result !== 'answer' || after.result !== 'answer') return;
    expect(before.insurance.upcoming).toEqual({ covered:after.insurance.covered, reason:after.insurance.reason, sources:after.insurance.sources });
    expect(after.insurance.upcoming).toBeUndefined();
  });
  it('does not mark too-close MenB doses complete', () => {
    expect(run(person({ birth_date:'2007-01-01', conditions:{indications:{men_risk:false}}, entries:[entry('men_b','2026-11-01'),entry('men_b','2026-11-02')] }), 'men_b')).toMatchObject({ result:'unknown' });
  });
  it('does not mark too-close zoster doses complete', () => {
    expect(run(person({ age:68, entries:[entry('herpes_zoster','2026-11-01'),entry('herpes_zoster','2026-11-02')] }), 'herpes_zoster')).toMatchObject({ result:'unknown' });
  });
  it('does not approve a combined visit while a result is unresolved', () => {
    const r = evaluateVisit(person({ age:68, conditions:{pregnant:null}, question:{vaccines:['influenza','herpes_zoster']} }), RULEBOOK);
    expect(r.same_visit?.same_visit).toBe('unknown');
  });
});

describe('rulebook structural safety', () => {
  it('rejects an empty but hashable rulebook', () => {
    expect(isRulebook({schema_version:1,version:'bad',vaccines:{},canton_conditions:{},cantonal:{rules:[]},sources:[]})).toBe(false);
  });
  it.each(['missing target','missing parameter','negative interval','duplicate source','missing source','duplicate canton row','incompatible engine'])('%s', kind => {
    const r = structuredClone(RULEBOOK);
    if(kind==='missing target') delete r.vaccines.tbe;
    if(kind==='missing parameter') delete r.vaccines.tbe.basic_doses;
    if(kind==='negative interval') r.vaccines.tbe.booster_interval_years.value = -10;
    if(kind==='duplicate source') r.sources.push(r.sources[0]);
    if(kind==='missing source') r.sources = r.sources.filter(s=>s.id !== 'IMPFPLAN_3.1A_TBE_BOOSTER');
    if(kind==='duplicate canton row') r.cantonal.rules.push(r.cantonal.rules[0]);
    if(kind==='incompatible engine') (r as any).engine_contract = 99;
    expect(isRulebook(r)).toBe(false);
  });
});

describe('canton and coverage checks', () => {
  it.each(Object.keys(RULEBOOK.cantonal.cantons))('uses the recorded TBE permission and source for %s', canton => {
    const result = run(person({ pharmacy_canton:canton, age:34 }));
    expect(result.result).toBe('answer');
    if (result.result !== 'answer') return;
    expect(result.pharmacy.sources).toContain(`CANTON_${canton}_TBE`);
    const row = RULEBOOK.cantonal.rules.find(r => r.canton === canton && r.vaccine === 'tbe');
    expect(result.pharmacy.permission).toBe(row?.permission);
  });
  it('rejects a birth date implying an implausible age without a separate age field', () => {
    expect(run(person({birth_date:'1800-01-01'}))).toMatchObject({result:'unknown',where_to_check:{key:'check.invalid_input'}});
  });
  it('preserves the supplied full rulebook fingerprint in a visit', () => {
    const digest = 'a'.repeat(64);
    expect(evaluateVisit(person({age:34}), RULEBOOK, {rulebook_sha256:digest}).rulebook_sha256).toBe(digest);
  });
});
