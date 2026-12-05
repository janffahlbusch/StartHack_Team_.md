import cantonal from '../../../rules/cantonal.json';
import type { Target, VaccineResult } from '../../../src/engine/types';
import type { VaccineCode } from '../types';

export type VaccineGroup = 'influenza' | 'covid19' | 'tbe' | 'herpes_zoster' | 'dtp' | 'pneumococcal' | 'meningococcal' | 'rsv';

export const GROUP_OF: Record<Target, VaccineGroup> = {
  influenza: 'influenza',
  covid_19: 'covid19',
  tbe: 'tbe',
  herpes_zoster: 'herpes_zoster',
  dt: 'dtp',
  pertussis: 'dtp',
  pneumococcal: 'pneumococcal',
  men_acwy: 'meningococcal',
  men_b: 'meningococcal',
  rsv: 'rsv',
};

export const DISPLAY_CODE: Record<Target, VaccineCode> = {
  influenza: 'influenza',
  covid_19: 'covid19',
  tbe: 'tbe',
  herpes_zoster: 'herpes_zoster',
  dt: 'dt',
  pertussis: 'dtpa',
  pneumococcal: 'pneumococcal',
  men_acwy: 'meningococcal_acwy',
  men_b: 'meningococcal_b',
  rsv: 'rsv',
};

export function isDue(result: VaccineResult): boolean {
  return result.result === 'answer' &&
    (result.recommendation.status === 'booster_due' || result.recommendation.status === 'catch_up_needed');
}

export const CANTONS = Object.entries(cantonal.cantons).map(([code, { name }]) => ({ code, name }));
export const CANTON_BY_CODE = Object.fromEntries(CANTONS.map((c) => [c.code, c]));
