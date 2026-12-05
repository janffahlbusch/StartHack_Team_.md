const STAMP_ISSUES = new Set(['stamp_missing', 'stamp_signature_only']);

/**
 * Whether a booklet row must be confirmed by the pharmacist before the rules may use it. A missing
 * stamp alone does not need it: the row counts as read and is only highlighted. Any other reader
 * finding (approximate product, ambiguous date, self-reported, ...) does.
 */
export function readerNeedsConfirmation(e: {
  confidence: string;
  date: string | null;
  vaccine: string;
  self_reported: boolean;
  issues: string[];
  issue_codes?: { code: string }[];
}): boolean {
  if (e.confidence === 'low' || e.date === null || e.vaccine === 'unknown' || e.self_reported) return true;
  // Rows without codes (older data) cannot be told apart: any finding needs confirmation.
  if (!e.issue_codes) return e.issues.length > 0;
  return e.issue_codes.some(({ code }) => !STAMP_ISSUES.has(code));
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
