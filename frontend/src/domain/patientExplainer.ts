import type { Source, Target, Text, VaccineResult } from '../../../src/engine/types';
import common from '../../../rules/vaccine_info/_common.json';
import covid_19 from '../../../rules/vaccine_info/covid_19.json';
import dt from '../../../rules/vaccine_info/dt.json';
import herpes_zoster from '../../../rules/vaccine_info/herpes_zoster.json';
import influenza from '../../../rules/vaccine_info/influenza.json';
import men_acwy from '../../../rules/vaccine_info/men_acwy.json';
import men_b from '../../../rules/vaccine_info/men_b.json';
import pertussis from '../../../rules/vaccine_info/pertussis.json';
import pneumococcal from '../../../rules/vaccine_info/pneumococcal.json';
import rsv from '../../../rules/vaccine_info/rsv.json';
import tbe from '../../../rules/vaccine_info/tbe.json';
import infoSources from '../../../rules/vaccine_info_sources.json';
import { DICTS, fmt, formatDate } from '../i18n';
import { isNotIndicated } from '../i18n/engine';
import { PATIENT_COPY, PATIENT_FALLBACK, PATIENT_REASONS, SIDE_EFFECT_TRANSLATIONS } from '../i18n/patientExplainer';
import type { Indication, Lang } from '../types';
import { yearsBetween } from './parse';
import type { Values } from './payload';
import { isDue } from './vaccines';

// Patient explainer (brief Part A): side effects from rules/vaccine_info (Infovac, DE/FR, with
// EN/IT translations) and a personal "why" line built only from the engine result and the
// answers already on this device. Nothing here decides anything; the engine has done that.

interface InfoFile {
  side_effects?: { common: string[]; rare: string[]; note?: string; sources: string[] };
  messages: Record<string, { de: string; fr: string }>;
}

const INFO: Record<Target, InfoFile> = { covid_19, dt, herpes_zoster, influenza, men_acwy, men_b, pertussis, pneumococcal, rsv, tbe };
const MESSAGES: Record<string, { de: string; fr: string }> = Object.assign(
  {}, common.messages, ...Object.values(INFO).map((file) => file.messages),
);
const SOURCES = new Map((infoSources as Source[]).map((source) => [source.id, source]));

export function infoText(key: string, lang: Lang): string {
  if (lang === 'de' || lang === 'fr') return MESSAGES[key]?.[lang] ?? key;
  return SIDE_EFFECT_TRANSLATIONS[key]?.[lang] ?? MESSAGES[key]?.de ?? key;
}

export interface SideEffects {
  common: string[];
  rare: string[];
  note: string | null;
  sources: Source[];
  /** EN/IT texts are translations of the German source text. */
  translated: boolean;
}

export function sideEffects(target: Target, lang: Lang): SideEffects | null {
  const block = INFO[target].side_effects;
  if (!block) return null;
  return {
    common: block.common.map((key) => infoText(key, lang)),
    rare: block.rare.map((key) => infoText(key, lang)),
    note: block.note ? infoText(block.note, lang) : null,
    sources: block.sources.flatMap((id) => SOURCES.get(id) ?? []),
    translated: lang === 'en' || lang === 'it',
  };
}

/** One line per cited side-effect passage: publisher, section and version date. */
export function sideEffectSourceLabel(source: Source, lang: Lang): string {
  return fmt(PATIENT_COPY[lang].sideEffectsSource, {
    publisher: source.publisher.replace(/\s*\(.*\)$/, ''),
    section: source.section,
    date: formatDate(source.date),
  });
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
  influenza: ['nursing_home', 'infant_contact', 'risk_person_contact', 'health_worker'],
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
  const template = PATIENT_REASONS[reason.key]?.[lang];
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
  if (/_risk$|risk\b/.test(reason.key)) {
    for (const group of RISK_GROUPS[result.vaccine] ?? []) {
      if (values[`conditions.indications.${group}`] === true) facts.push(t.params[`conditions.indications.${group}`].label);
    }
    if (values['conditions.pregnant'] === true && result.vaccine === 'covid_19') facts.push(t.options.risk_screen.pregnant);
  }
  if (/contact/.test(reason.key)) {
    const picked = Array.isArray(values['conditions.risk_conditions']) ? values['conditions.risk_conditions'] as string[] : [];
    const labels = t.options['conditions.risk_conditions'] as Record<string, string>;
    for (const contact of CONTACTS[result.vaccine] ?? []) if (picked.includes(contact)) facts.push(labels[contact]);
  }
  if (reason.key.startsWith('herpes_zoster.immunodeficient')) facts.push(t.params['conditions.immunodeficient'].label);
  return { due, text: patientReason(reason, lang, due), facts, sources: result.recommendation.sources };
}
