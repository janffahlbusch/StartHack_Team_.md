// Validate runtime callers as well as the typed UI. Errors contain field paths only, never patient data.
import { ageOn, isISODate } from './dates';
import { TARGETS, type Target } from './types';
export const VACCINE_KEYS = ['influenza','covid_19','tbe','herpes_zoster','herpes_zoster_live','tetanus','dt','dt_ipv','dtpa','dtpa_ipv','pneumo_pcv13','pneumo_pcv15','pneumo_pcv20','pneumo_pcv21','pneumo_ppv23','men_acwy','men_b','rsv','other','unknown'];
const RISKS = ['heart','lung','metabolic','kidney','liver','spleen','neuro_muscular','cancer_or_transplant','nursing_home','infant_contact','risk_person_contact','health_worker'];
const INDICATIONS = ['influenza_risk','covid_risk','pneumo_risk','rsv_high_risk','rsv_very_high_risk','men_risk'];
const obj = (x: any): x is Record<string, any> => !!x && typeof x === 'object' && !Array.isArray(x);
const tri = (x: unknown) => x == null || typeof x === 'boolean';
// FORMATS.md: imprecise booklet dates keep only the known parts ("1977" year, "2013-06" month).
const partialDate = (d: unknown, p: unknown) => typeof d === 'string' && ((p === 'year' && /^\d{4}$/.test(d)) || (p === 'month' && /^\d{4}-(0[1-9]|1[0-2])$/.test(d)));
export function requestedTargets(input: any): Target[] {
  return Array.isArray(input?.question?.vaccines) ? [...new Set<Target>(input.question.vaccines.filter((t: any) => TARGETS.includes(t)))] : [];
}
export function inputErrors(input: unknown, today: string): string[] {
  const x = input as any;
  if (!obj(x)) return ['input'];
  const errors: string[] = [];
  const check = (ok: unknown, path: string) => { if (!ok) errors.push(path); };
  check(isISODate(today), 'today');
  check(typeof x.pharmacy_canton === 'string', 'pharmacy_canton');
  check(['en','de','fr'].includes(x.language), 'language');
  check(x.age === null || (Number.isInteger(x.age) && x.age >= 0 && x.age <= 130), 'age');
  if (x.birth_date != null) {
    check(isISODate(x.birth_date) && x.birth_date <= today, 'birth_date');
    if (isISODate(x.birth_date) && isISODate(today)) {
      check(ageOn(x.birth_date,today) <= 130, 'birth_date');
      if (x.age != null) check(x.age === ageOn(x.birth_date,today), 'age_birth_date_conflict');
    }
  }
  check(tri(x.history_known), 'history_known');
  check(Array.isArray(x.question?.vaccines) && x.question.vaccines.every((t: any) => TARGETS.includes(t)) && new Set(x.question.vaccines).size === x.question.vaccines.length, 'question.vaccines');
  if (!obj(x.conditions)) errors.push('conditions');
  else {
    for (const k of ['pregnant','immunodeficient','autoimmune','contraindication_or_allergy_noted','post_exposure','tbe_series_verified','tbe_exposure','work_or_travel','healthy_for_pharmacy']) check(tri(x.conditions[k]), `conditions.${k}`);
    const risks = x.conditions.risk_conditions;
    check(risks === null || (Array.isArray(risks) && risks.every((r: any) => RISKS.includes(r))), 'conditions.risk_conditions');
    const inds = x.conditions.indications;
    check(inds === undefined || (obj(inds) && Object.entries(inds).every(([k,v]) => INDICATIONS.includes(k) && tri(v))), 'conditions.indications');
    const inf = x.conditions.covid_infection_date;
    check(inf == null || inf === 'none' || (isISODate(inf) && inf <= today && (!x.birth_date || inf >= x.birth_date)), 'conditions.covid_infection_date');
  }
  if (!Array.isArray(x.entries)) errors.push('entries');
  else {
    const ids = new Set();
    for (const [i,e] of x.entries.entries()) {
      if (!obj(e)) { errors.push(`entries.${i}`); continue; }
      check(typeof e.entry_id === 'string' && e.entry_id.length > 0 && !ids.has(e.entry_id), `entries.${i}.entry_id`);
      ids.add(e.entry_id);
      check(VACCINE_KEYS.includes(e.vaccine), `entries.${i}.vaccine`);
      check(e.date === null || isISODate(e.date) || partialDate(e.date, e.date_precision), `entries.${i}.date`);
      check([null,'day','month','year'].includes(e.date_precision), `entries.${i}.date_precision`);
      for (const k of ['confirmed_by_pharmacist','has_stamp','self_reported']) check(typeof e[k] === 'boolean', `entries.${i}.${k}`);
      check(['high','medium','low'].includes(e.confidence), `entries.${i}.confidence`);
      check(Array.isArray(e.issues) && e.issues.every((s: any) => typeof s === 'string'), `entries.${i}.issues`);
      check(obj(e.source) && (e.source.kind === 'manual' || (e.source.kind === 'booklet' && typeof e.source.file === 'string' && Number.isInteger(e.source.page) && e.source.page > 0 && Number.isInteger(e.source.row) && e.source.row > 0)), `entries.${i}.source`);
    }
  }
  return errors;
}
