// Exact calendar arithmetic on ISO dates (YYYY-MM-DD). No clock, no time zones.
// Adding months/years clamps to the month end (2024-02-29 + 1 year = 2025-02-28).

export type ISODate = string;

function parts(d: ISODate): [number, number, number] {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d);
  if (!m) throw new Error(`not an ISO date: ${d}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

function fmt(y: number, m: number, d: number): ISODate {
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export function isISODate(d: unknown): d is ISODate {
  if (typeof d !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  const [y, m, day] = parts(d);
  return m >= 1 && m <= 12 && day >= 1 && day <= daysInMonth(y, m);
}

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function addMonths(d: ISODate, months: number): ISODate {
  const [y, m, day] = parts(d);
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return fmt(ny, nm, Math.min(day, daysInMonth(ny, nm)));
}

export function addYears(d: ISODate, years: number): ISODate {
  return addMonths(d, years * 12);
}

export function addDays(d: ISODate, days: number): ISODate {
  const [y, m, day] = parts(d);
  const t = new Date(Date.UTC(y, m - 1, day + days));
  return fmt(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

/** Completed years on `on` ("ab 65 Jahren" = from the 65th birthday, KLV 3). */
export function ageOn(birth: ISODate, on: ISODate): number {
  const [by, bm, bd] = parts(birth);
  const [y, m, d] = parts(on);
  let age = y - by;
  if (m < bm || (m === bm && d < bd)) age -= 1;
  return age;
}

/** Date of the n-th birthday (29 Feb → 28 Feb in non-leap years). */
export function birthday(birth: ISODate, n: number): ISODate {
  return addYears(birth, n);
}

export function cmp(a: ISODate, b: ISODate): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export const maxDate = (a: ISODate, b: ISODate): ISODate => (a >= b ? a : b);

export function month(d: ISODate): number {
  return parts(d)[1];
}

export function year(d: ISODate): number {
  return parts(d)[0];
}

/** Range of real dates an entry can stand for, given its precision. Never guesses inside the range. */
export function dateRange(date: string, precision: "day" | "month" | "year" | null): [ISODate, ISODate] {
  // Booklet entries keep their precision in the string itself ("1975", "2013-06").
  const [y, m] = [Number(date.slice(0, 4)), Number(date.slice(5, 7) || 1)];
  if (precision === "year") return [fmt(y, 1, 1), fmt(y, 12, 31)];
  if (precision === "month") return [fmt(y, m, 1), fmt(y, m, daysInMonth(y, m))];
  return [date, date];
}
