import type { Audience, Lang } from '../types';
import { en, type Dict } from './en';
import { de } from './de';
import { fr } from './fr';
import { it } from './it';

export type { Dict };
export const DICTS: Record<Lang, Dict> = { en, de, fr, it };

/** A text that exists in both wordings: for the pharmacist and for the patient (easy language). */
export interface AudienceText {
  pharmacist: string;
  patient: string;
}

/** Pick the wording for the person using the app. Plain strings pass through. */
export function forAudience(text: string | AudienceText, audience: Audience): string {
  return typeof text === 'string' ? text : text[audience];
}

/** Replace `{name}` placeholders. */
export function fmt(template: string, vars: Record<string, string | number> = {}): string {
  return template.replace(/\{(\w+)\}/g, (_, k: string) => (k in vars ? String(vars[k]) : `{${k}}`));
}

const LOCALES: Record<Lang, string> = { en: 'en-GB', de: 'de-CH', fr: 'fr-CH', it: 'it-CH' };

/** ISO date -> dd.mm.yyyy (the Swiss convention in all four languages). */
export function formatDate(iso: string | null | undefined, precision: 'day' | 'month' | 'year' | 'unknown' = 'day'): string {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  if (precision === 'year') return y;
  if (precision === 'month') return `${m}.${y}`;
  return `${d}.${m}.${y}`;
}

export function formatLongDate(iso: string, lang: Lang): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Intl.DateTimeFormat(LOCALES[lang], { day: 'numeric', month: 'long', year: 'numeric' }).format(
    new Date(Date.UTC(y, m - 1, d)),
  );
}
