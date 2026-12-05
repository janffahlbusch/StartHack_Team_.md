import { DICTS } from '../i18n';
import { INDICATIONS } from '../types';

export type ParamKind = 'date' | 'bool' | 'enum' | 'multi' | 'canton' | 'dose';

export type ParamId = keyof (typeof DICTS)['en']['params'];

export interface ParamDef {
  /**
   * The field path in the backend input (`birth_date`, `conditions.tbe_exposure`),
   * so a field the engine asks for maps straight to its question. Settings
   * (`canton`, `consultation_date`) and the one-step screens are frontend-only.
   */
  id: ParamId;
  kind: ParamKind;
  /** Option values for `enum` and `multi`. */
  options?: readonly string[];
  /** The backend takes `null`, so "unknown" is a valid answer. */
  nullable?: boolean;
  /** Dates only: must not lie after the consultation date. */
  past?: boolean;
  /** Lists can hold several entries (doses). */
  list?: boolean;
}

export const VISIT_REASONS = ['routine', 'injury', 'travel', 'occupational', 'patient_request'] as const;

/** RSV is one tick in the risk groups; a follow-up asks for the level, which fills the two backend flags. */
export const RSV_LEVELS = ['high', 'very_high'] as const;
export type RsvLevel = (typeof RSV_LEVELS)[number];
export const RSV_LEVEL_FIELD: Record<RsvLevel, ParamId> = {
  high: 'conditions.indications.rsv_high_risk',
  very_high: 'conditions.indications.rsv_very_high_risk',
};
const NON_RSV_INDICATIONS = INDICATIONS.filter((k) => k !== 'rsv_high_risk' && k !== 'rsv_very_high_risk');
/** Options of the risk-group screen, in order: RSV sits where its two levels used to be. */
export const RISK_GROUP_OPTIONS = ['influenza_risk', 'covid_risk', 'pneumo_risk', 'rsv_risk', 'men_risk'] as const;

/**
 * Questions that fill several backend fields in one step. The option keys of
 * a screen are ticked (true) or not (false) once the card is answered.
 */
export const SCREENS = {
  risk_screen: {
    pregnant: 'conditions.pregnant',
    autoimmune: 'conditions.autoimmune',
    contraindication_or_allergy_noted: 'conditions.contraindication_or_allergy_noted',
  },
  risk_groups: {
    ...Object.fromEntries(NON_RSV_INDICATIONS.map((k) => [k, `conditions.indications.${k}`])),
    rsv_risk: 'rsv_risk',
  },
} as const satisfies Record<string, Record<string, string>>;
export type ScreenId = keyof typeof SCREENS;

export function isScreen(id: string): id is ScreenId {
  return id in SCREENS;
}

/** "Reason for visit" fills post_exposure and work_or_travel. */
export function visitReasonFields(reason: string): { post_exposure: boolean; work_or_travel: boolean } {
  return { post_exposure: reason === 'injury', work_or_travel: reason === 'travel' || reason === 'occupational' };
}

export const PARAMS: ParamDef[] = [
  { id: 'birth_date', kind: 'date', past: true },
  { id: 'visit_reason', kind: 'enum', options: VISIT_REASONS },
  { id: 'history_known', kind: 'bool' },
  { id: 'entries', kind: 'dose', list: true },
  { id: 'risk_screen', kind: 'multi', options: Object.keys(SCREENS.risk_screen) },
  { id: 'risk_groups', kind: 'multi', options: RISK_GROUP_OPTIONS },
  { id: 'rsv_risk', kind: 'bool' },
  { id: 'rsv_risk_level', kind: 'enum', options: RSV_LEVELS },
  { id: 'conditions.pregnant', kind: 'bool', nullable: true },
  { id: 'conditions.immunodeficient', kind: 'bool', nullable: true },
  { id: 'conditions.autoimmune', kind: 'bool', nullable: true },
  { id: 'conditions.contraindication_or_allergy_noted', kind: 'bool', nullable: true },
  { id: 'conditions.post_exposure', kind: 'bool', nullable: true },
  { id: 'conditions.healthy_for_pharmacy', kind: 'bool', nullable: true },
  { id: 'conditions.tbe_series_verified', kind: 'bool', nullable: true },
  { id: 'conditions.risk_conditions', kind: 'multi', options: ['nursing_home', 'infant_contact', 'risk_person_contact', 'health_worker'], nullable: true },
  { id: 'conditions.tbe_exposure', kind: 'bool', nullable: true },
  { id: 'conditions.work_or_travel', kind: 'bool', nullable: true },
  { id: 'conditions.covid_infection_date', kind: 'date', past: true, nullable: true },
  ...INDICATIONS.map((k): ParamDef => ({ id: `conditions.indications.${k}`, kind: 'bool', nullable: true })),
  { id: 'canton', kind: 'canton' },
  { id: 'consultation_date', kind: 'date' },
];

export const PARAM_BY_ID = Object.fromEntries(PARAMS.map((p) => [p.id, p])) as Record<ParamId, ParamDef>;

/**
 * Asked by the frontend itself before the engine is called. The canton comes first: its rules apply to everything after.
 * `rsv_risk_level` is only asked when RSV is ticked in the risk groups; otherwise it counts as answered.
 */
export const BASICS: ParamId[] = ['canton', 'birth_date', 'visit_reason', 'history_known', 'risk_screen', 'risk_groups', 'rsv_risk_level'];

export function isParamId(x: string): x is ParamId {
  return x in PARAM_BY_ID;
}

/** Lower-case, strip accents and punctuation: "Gürtelrose" -> "gurtelrose". */
export function norm(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9?]+/g, ' ')
    .trim();
}

/** Score a query against one candidate string. 0 = no match. */
export function score(query: string, candidate: string): number {
  const q = norm(query);
  const c = norm(candidate);
  if (!q) return 1;
  if (c === q) return 100;
  if (c.startsWith(q)) return 80 - Math.min(20, c.length - q.length);
  if (c.split(' ').some((w) => w.startsWith(q))) return 55;
  if (c.includes(q)) return 40;
  // subsequence match for typos like "brth"
  let i = 0;
  for (const ch of c) if (ch === q[i]) i++;
  return i === q.length && q.length >= 3 ? 15 : 0;
}
