import type { ReaderIssueCode } from '../../../src/engine/types';
import type { Dose } from '../types';

const STAMP_ISSUES = new Set<ReaderIssueCode>(['stamp_missing', 'stamp_signature_only']);
const DATE_ISSUES = new Set<ReaderIssueCode>([
  'date_missing', 'date_unreadable', 'date_year_only', 'date_before_birth', 'date_year_unreadable',
  'date_day_missing', 'date_out_of_range', 'date_slash', 'date_slash_short_year', 'date_short',
]);
const PRODUCT_ISSUES = new Set<ReaderIssueCode>(['product_missing', 'product_truncated', 'product_unrecognized', 'product_fuzzy']);

/** No vaccine type the rules can use; `pneumococcal` is sent as `unknown`. */
const unclassified = (vaccine: Dose['vaccine']) => vaccine === 'unknown' || vaccine === 'pneumococcal';

/**
 * Whether a row must be confirmed by the pharmacist before the rules may use it. A missing stamp
 * alone does not need it: the row counts as read and is only highlighted. Any other reader finding
 * (approximate product, ambiguous or partial date, self-reported, ...) does. Entering a new exact
 * date clears the date findings, and choosing the vaccine clears the product findings; editing the
 * product text does not, since the rules use the vaccine, not the text. Rows without reader evidence
 * (demo, older data) fall back to `confidence`.
 */
export function doseNeedsConfirmation(dose: Pick<Dose, 'vaccine' | 'date' | 'confidence' | 'reader'>): boolean {
  if (dose.date === null || unclassified(dose.vaccine)) return true;
  const reader = dose.reader;
  if (!reader) return dose.confidence === 'low';
  if (reader.self_reported) return true;
  // Without codes the findings cannot be told apart: any finding needs confirmation.
  if (!reader.issue_codes) return dose.confidence === 'low' || reader.issues.length > 0;
  return reader.issue_codes.some(({ code }) =>
    !STAMP_ISSUES.has(code) &&
    !(reader.correctedDate && DATE_ISSUES.has(code)) &&
    !(reader.correctedVaccine && PRODUCT_ISSUES.has(code)));
}

/**
 * The date a newly entered exact date must differ from to count as a correction: the reader's own
 * exact date. None once the date was corrected, or when only the month or year was read (stored as
 * the 1st), so any exact date then counts.
 */
export function correctionBaseline(dose: Pick<Dose, 'date' | 'date_precision' | 'reader'>): string | null {
  return dose.reader?.correctedDate || dose.date_precision !== 'day' ? null : dose.date;
}

/** Only a new exact date corrects the reading; retyping the same date or a partial one does not. */
export function isDateCorrection(parsed: { iso: string; precision: string }, baseline: string | null): boolean {
  return parsed.precision === 'day' && parsed.iso !== baseline;
}

/** What the rules receive as `confirmed_by_pharmacist`. A row without a date or vaccine type never is. */
export function isDoseConfirmed(dose: Pick<Dose, 'vaccine' | 'date' | 'confidence' | 'reader' | 'confirmed'>): boolean {
  if (dose.date === null || unclassified(dose.vaccine)) return false;
  return dose.confirmed || !doseNeedsConfirmation(dose);
}

/**
 * What stops the engine from using an entry, mirroring `entryReviewFlags` in src/engine: an unknown
 * vaccine, no date, a date in the future or before the date of birth, or an unconfirmed entry.
 * A confirmed month- or year-only date is not a blocker: the engine checks both ends of the period.
 */
export type ScanBlocker = 'vaccine' | 'date' | 'beforeBirth' | 'confirm';

export function scanBlocker(
  entry: { vaccine: string; date: string | null; confirmed_by_pharmacist: boolean },
  today: string,
  birthDate?: string | null,
): ScanBlocker | null {
  if (entry.vaccine === 'unknown') return 'vaccine';
  if (!entry.date || entry.date > today.slice(0, entry.date.length)) return 'date';
  if (birthDate && entry.date < birthDate.slice(0, entry.date.length)) return 'beforeBirth';
  if (!entry.confirmed_by_pharmacist) return 'confirm';
  return null;
}

/**
 * How loudly a scanned row asks for attention. `block`: the engine cannot use it (red, counted as
 * "to review"). `check`: worth a look but counted as read (orange, optional). `clear`: nothing to do;
 * information-only notes such as a self-reported entry may still be shown.
 */
export type ScanTier = 'block' | 'check' | 'clear';

export function scanTier(row: { blocker: ScanBlocker | null; optionalIssues: number; checked: boolean }): ScanTier {
  if (row.blocker) return 'block';
  return row.optionalIssues > 0 && !row.checked ? 'check' : 'clear';
}

/**
 * Which exclusion action a scanned row offers during booklet review. Excluding is reversible and
 * keeps the row out of the doses passed on. An unclear vaccine is offered as "not a vaccination";
 * any other flagged scanned row can be left uncounted. Rows read cleanly need no decision.
 */
export function scanExclusion(row: {
  scanned: boolean;
  editing: boolean;
  vaccineUnclear: boolean;
  needsReview: boolean;
}): 'notVaccination' | 'exclude' | null {
  if (!row.scanned) return null;
  if (row.vaccineUnclear) return 'notVaccination';
  // Edit mode already offers Delete in the details panel.
  if (row.editing) return null;
  return row.needsReview ? 'exclude' : null;
}
