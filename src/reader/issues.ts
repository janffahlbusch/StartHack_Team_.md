import type { ReaderIssue, ReaderIssueCode } from "../engine/types";

/** English text per code, as `Entry.issues` has always carried it. */
export const READER_ISSUE_TEXT: Record<ReaderIssueCode, string> = {
  date_missing: "missing date",
  date_unreadable: "unreadable or invalid date",
  date_year_only: "year-only date",
  date_before_birth: "date precedes recorded birth year",
  date_year_unreadable: "unreadable or out-of-range year",
  date_day_missing: "unreadable or missing day in date",
  date_out_of_range: "date out of plausible range",
  date_slash: "slash date format",
  date_slash_short_year: "slash date format, read as D/M/YY",
  date_short: "short date format, read as D.M.YY",
  product_missing: "missing product text",
  product_truncated: "blurred or truncated product text",
  product_unrecognized: "unrecognized vaccine product",
  product_fuzzy: "fuzzy-matched product from OCR — please verify",
  self_reported: "self-reported/copied entry",
  stamp_signature_only: "no official stamp (signature only)",
  stamp_missing: "no stamp or signature",
  handwritten_no_lot: "handwritten entry without sticker or lot",
  marked_unclear: "marked unclear by reader",
};

export function issue(code: ReaderIssueCode, params?: ReaderIssue["params"]): ReaderIssue {
  return params ? { code, params } : { code };
}

/** Legacy English string for an issue. A reader note is passed through as written. */
export function issueText(item: ReaderIssue): string {
  return item.params?.reason ?? READER_ISSUE_TEXT[item.code];
}
