import { fmt, type Dict } from '../i18n';
import type { Dose } from '../types';

/**
 * Reader findings in the pharmacist's language. A note the reader wrote itself is quoted as read,
 * and doses without codes (older data) fall back to the reader's English text.
 */
export function readerIssueLabels(reader: NonNullable<Dose['reader']>, t: Dict): string[] {
  if (!reader.issue_codes) return reader.issues;
  return reader.issue_codes.map(({ code, params }) =>
    code === 'marked_unclear' && params?.reason ? fmt(t.ui.scanReaderNote, { reason: params.reason }) : t.ui.scanIssues[code],
  );
}
