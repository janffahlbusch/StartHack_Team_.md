import { DICTS } from '../i18n';
import { LANGS, VACCINE_CODES, type Lang } from '../types';
import { norm, score, type ParamDef } from './params';
import { CANTONS } from './vaccines';

/* ------------------------------------------------------------------ */
/* Dates                                                               */
/* ------------------------------------------------------------------ */

export type DatePrecision = 'day' | 'month' | 'year';
export interface ParsedDate {
  iso: string;
  precision: DatePrecision;
}

const pad = (n: number) => String(n).padStart(2, '0');

function validYmd(y: number, m: number, d: number): boolean {
  if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1) return false;
  return d <= new Date(Date.UTC(y, m, 0)).getUTCDate();
}

function fullYear(yy: number, today: string): number {
  const current = Number(today.slice(0, 4));
  return 2000 + yy > current ? 1900 + yy : 2000 + yy;
}

/**
 * Accepts 14.03.1958, 14/3/58, 14-03-1958, 14031958, 1958-03-14 and, when
 * `partial` is set, 03.1958 (month) or 1958 (year).
 */
export function parseDate(text: string, today: string, partial = false): ParsedDate | null {
  const s = text.trim();
  if (!s) return null;
  for (const lang of LANGS) {
    if (DICTS[lang].words.today.includes(norm(s))) return { iso: today, precision: 'day' };
  }
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (m) {
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    return validYmd(y, mo, d) ? { iso: `${y}-${pad(mo)}-${pad(d)}`, precision: 'day' } : null;
  }
  m = /^(\d{1,2})[./\-\s](\d{1,2})[./\-\s](\d{4}|\d{2})$/.exec(s) ?? /^(\d{2})(\d{2})(\d{4})$/.exec(s);
  if (m) {
    const d = Number(m[1]);
    const mo = Number(m[2]);
    const y = m[3].length === 2 ? fullYear(Number(m[3]), today) : Number(m[3]);
    return validYmd(y, mo, d) ? { iso: `${y}-${pad(mo)}-${pad(d)}`, precision: 'day' } : null;
  }
  if (!partial) return null;
  m = /^(\d{1,2})[./\-\s](\d{4})$/.exec(s);
  if (m) {
    const [mo, y] = [Number(m[1]), Number(m[2])];
    return validYmd(y, mo, 1) ? { iso: `${y}-${pad(mo)}-01`, precision: 'month' } : null;
  }
  m = /^(\d{4})$/.exec(s);
  if (m) {
    const y = Number(m[1]);
    return validYmd(y, 1, 1) ? { iso: `${y}-01-01`, precision: 'year' } : null;
  }
  return null;
}

/**
 * Turn typed digits into dd.mm.yyyy while the user types. Dots the user typed
 * by hand ("2.5.13") are left alone.
 */
export function maskDate(raw: string): string {
  if (!/^[\d.]*$/.test(raw)) return raw; // other formats pass through untouched
  const shape = (d: string) =>
    d.length <= 2 ? d : d.length <= 4 ? `${d.slice(0, 2)}.${d.slice(2)}` : `${d.slice(0, 2)}.${d.slice(2, 4)}.${d.slice(4, 8)}`;
  const digits = raw.replace(/\./g, '');
  if (!raw.includes('.')) return shape(digits);
  const before = raw.slice(0, -1);
  const stillMasked = /\d$/.test(raw) && before === shape(before.replace(/\./g, ''));
  return stillMasked ? shape(digits) : raw;
}

/** Completed years between two ISO dates. */
export function yearsBetween(from: string, to: string): number {
  const [fy, fm, fd] = from.split('-').map(Number);
  const [ty, tm, td] = to.split('-').map(Number);
  let years = ty - fy;
  if (tm < fm || (tm === fm && td < fd)) years--;
  return years;
}

export function addYears(iso: string, years: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const day = Math.min(d, new Date(Date.UTC(y + years, m, 0)).getUTCDate());
  return `${y + years}-${pad(m)}-${pad(day)}`;
}

export function addMonths(iso: string, months: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  const day = Math.min(d, new Date(Date.UTC(ny, nm, 0)).getUTCDate());
  return `${ny}-${pad(nm)}-${pad(day)}`;
}

export function todayIso(): string {
  const n = new Date();
  return `${n.getFullYear()}-${pad(n.getMonth() + 1)}-${pad(n.getDate())}`;
}

/* ------------------------------------------------------------------ */
/* Options                                                             */
/* ------------------------------------------------------------------ */

export interface Option {
  key: string;
  value: unknown;
  label: string;
  hint?: string;
  /** Extra strings this option can be found by (other languages, codes). */
  terms: string[];
}

function wordsAll(kind: 'yes' | 'no' | 'unknown' | 'none'): string[] {
  return LANGS.flatMap((l) => [DICTS[l][kind], ...DICTS[l].words[kind]]);
}

export function vaccineOptions(lang: Lang): Option[] {
  return VACCINE_CODES.map((code) => ({
    key: code,
    value: code,
    label: DICTS[lang].vaccines[code].name,
    terms: [code, ...LANGS.flatMap((l) => [DICTS[l].vaccines[code].short, ...DICTS[l].vaccines[code].aliases])],
  }));
}

/** The choices a parameter offers, in the given language. */
export function optionsFor(def: ParamDef, lang: Lang): Option[] {
  const t = DICTS[lang];
  switch (def.kind) {
    case 'bool':
      return [
        { key: 'yes', value: true, label: t.yes, terms: wordsAll('yes') },
        { key: 'no', value: false, label: t.no, terms: wordsAll('no') },
        ...(def.nullable ? [{ key: '__unknown', value: null, label: t.unknown, terms: wordsAll('unknown') }] : []),
      ];
    case 'enum':
    case 'multi': {
      const labelIn = (l: Lang, v: string): string =>
        (DICTS[l].options as Record<string, Record<string, string>>)[def.id]?.[v] ?? v;
      return (def.options ?? []).map((v) => ({
        key: v,
        value: v,
        label: labelIn(lang, v),
        terms: [v.replace(/_/g, ' '), ...LANGS.map((l) => labelIn(l, v))],
      }));
    }
    case 'canton':
      return CANTONS.map((c) => ({ key: c.code, value: c.code, label: c.name, hint: c.code, terms: [c.code] }));
    default:
      return [];
  }
}

export function filterOptions(options: Option[], query: string): Option[] {
  if (!norm(query)) return options;
  return options
    .map((o) => ({ o, s: Math.max(score(query, o.label), ...o.terms.map((x) => score(query, x) * 0.95)) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .map((x) => x.o);
}
