import type { Target, Text, VaccineResult } from '../../../src/engine/types';
import { DICTS, fmt, formatDate } from '../i18n';
import { isNotIndicated } from '../i18n/engine';
import { PATIENT_COPY, PATIENT_FALLBACK, PATIENT_REASONS, SIDE_EFFECT_TRANSLATIONS } from '../i18n/patientExplainer';
import type { Indication, Lang } from '../types';
import { yearsBetween } from './parse';
import type { Values } from './payload';
import { isDue } from './vaccines';
import type { VaccineInfoPayload, vaccineInfoView } from './vaccineInfo';

// Patient explainer (brief Part A): side effects from rules/vaccine_info (Infovac, DE/FR, with
// EN/IT translations) and a personal "why" line built only from the engine result and the
// answers already on this device. Nothing here decides anything; the engine has done that.

export function patientSideEffects(info: VaccineInfoPayload, view: ReturnType<typeof vaccineInfoView>, lang: Lang) {
  const fallback = { ...view.sideEffects, language: view.contentLanguage, translated: false };
  if (lang !== 'en' && lang !== 'it') return fallback;
  const { common, rare } = info.side_effects;
  const note = 'note' in info.side_effects ? info.side_effects.note : null;
  const translate = (text: Text | string) => typeof text === 'string' ? undefined : SIDE_EFFECT_TRANSLATIONS[text.key]?.[lang];
  const translateList = (items: (Text | string)[]) => items.flatMap((item) => translate(item) ?? []);
  const commonTranslated = translateList(common);
  const rareTranslated = translateList(rare);
  const noteTranslated = note ? translate(note) : undefined;
  if (commonTranslated.length !== common.length || rareTranslated.length !== rare.length || (note && !noteTranslated)) return fallback;
  return {
    ...view.sideEffects,
    common: commonTranslated,
    rare: rareTranslated,
    note: noteTranslated,
    language: lang,
    translated: true,
  };
}

const RISK_GROUPS: Partial<Record<Target, Indication[]>> = {
  influenza: ['influenza_risk'],
  covid_19: ['covid_risk'],
  pneumococcal: ['pneumo_risk'],
  rsv: ['rsv_high_risk', 'rsv_very_high_risk'],
  men_acwy: ['men_risk'],
  men_b: ['men_risk'],
};

const CONTACTS: Partial<Record<Target, string[]>> = {
  influenza: ['infant_contact', 'risk_person_contact', 'health_worker'],
  pertussis: ['infant_contact'],
};

export interface Explanation {
  /** True when a dose is due today, so the heading reads "why it is recommended". */
  due: boolean;
  text: string;
  /** Personal facts the line rests on: age, risk group or contact the pharmacist entered. */
  facts: string[];
  /** Rule source ids behind the recommendation (rules/sources.json). */
  sources: string[];
}

/** Plain-language sentence for an engine reason; falls back to a neutral sentence per outcome. */
export function patientReason(reason: Text, lang: Lang, due: boolean): string {
  const sharedKey = reason.key.replace(/^herpes_zoster\.immunodeficient\.(?!start_series$)/, 'herpes_zoster.');
  const template = PATIENT_REASONS[sharedKey]?.[lang];
  if (!template) {
    return PATIENT_FALLBACK[due ? 'due' : isNotIndicated(reason) ? 'notIndicated' : 'upToDate'][lang];
  }
  const params = Object.fromEntries(Object.entries(reason.params ?? {}).map(([key, value]) => [
    key, typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? formatDate(value) : String(value),
  ]));
  return fmt(template, params);
}

/** Why this vaccine is (or is not) recommended for this person. Null until the engine has answered. */
export function explain(result: VaccineResult | undefined, values: Values, lang: Lang): Explanation | null {
  if (result?.result !== 'answer') return null;
  const due = isDue(result);
  const reason = result.recommendation.reason;
  const t = DICTS[lang];
  const facts: string[] = [];
  const birth = values.birth_date;
  const today = values.consultation_date;
  if (typeof birth === 'string' && typeof today === 'string') {
    facts.push(fmt(PATIENT_COPY[lang].age, { n: yearsBetween(birth, today) }));
  }
  // Only name a risk group or contact when the engine's reason rests on it.
  const picked = Array.isArray(values['conditions.risk_conditions']) ? values['conditions.risk_conditions'] : [];
  const labels = t.options['conditions.risk_conditions'] as Record<string, string>;
  if (reason.key.endsWith('_risk')) {
    for (const group of RISK_GROUPS[result.vaccine] ?? []) {
      if (values[`conditions.indications.${group}`] === true) facts.push(t.params[`conditions.indications.${group}`].label);
    }
    if (result.vaccine === 'influenza' || result.vaccine === 'covid_19') {
      if (values['conditions.pregnant'] === true) facts.push(t.options.risk_screen.pregnant);
    }
    if (result.vaccine === 'influenza' && picked.includes('nursing_home')) facts.push(labels.nursing_home);
  }
  if (/contact/.test(reason.key)) {
    for (const contact of CONTACTS[result.vaccine] ?? []) if (picked.includes(contact)) facts.push(labels[contact]);
  }
  if (reason.key.startsWith('herpes_zoster.immunodeficient')) facts.push(t.params['conditions.immunodeficient'].label);
  return { due, text: patientReason(reason, lang, due), facts, sources: result.recommendation.sources };
}
