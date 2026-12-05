import { readBooklet as readPhotos } from '../../../src/reader';
import type { Entry, VaccineKey } from '../../../src/engine/types';
import type { Dose, VaccineCode } from '../types';

const DOSE_VACCINE: Partial<Record<VaccineKey, VaccineCode>> = {
  covid_19: 'covid19',
  men_acwy: 'meningococcal_acwy',
  men_b: 'meningococcal_b',
};

export function stampNotice(issue: string) {
  if (issue === 'no official stamp (signature only)') return 'scanSignatureOnly';
  if (issue === 'no stamp or signature') return 'scanNoStamp';
}

function needsCheck(e: Entry): boolean {
  // The reader caps confidence at medium for a missing stamp. Low confidence
  // may also come from an unclear reading, even if the reader reused the stamp message.
  if (e.confidence === 'low' || e.self_reported || e.date === null || e.vaccine === 'unknown') return true;
  if (e.issues.some((issue) => !stampNotice(issue))) return true;
  return e.confidence === 'medium' && (e.has_stamp || e.issues.length === 0);
}

function toDose(e: Entry, preview: string | undefined): Dose {
  const date = !e.date ? null : e.date_precision === 'year' ? `${e.date}-01-01` : e.date_precision === 'month' ? `${e.date}-01` : e.date;
  return {
    vaccine: DOSE_VACCINE[e.vaccine] ?? (e.vaccine as VaccineCode),
    product: e.product_raw,
    date,
    date_precision: date ? (e.date_precision ?? 'unknown') : 'unknown',
    confidence: needsCheck(e) ? 'low' : 'high',
    reader: { issues: e.issues, has_stamp: e.has_stamp, self_reported: e.self_reported, source: e.source, preview },
  };
}

export interface BookletRead {
  doses: Dose[];
  /** Page 1 birth date as read, unconfirmed. */
  birthDate: string | null;
}

/**
 * Reads booklet photos on this device (PaddleOCR in the browser). Photos and results stay in memory.
 * `onEntry` fires as each entry is recognised; `onProgress` reports the reader's stage.
 */
export async function readBooklet(
  images: File[],
  onEntry?: (dose: Dose, index: number, total: number) => void,
  onProgress?: (stage: string) => void,
): Promise<BookletRead> {
  const result = await readPhotos(images, { backend: 'paddle', includeRowPreviews: true, onProgress });
  const doses = result.entries.map((e) => toDose(e, result.rowPreviews?.[e.entry_id]));
  doses.forEach((d, i) => onEntry?.(d, i, doses.length));
  return { doses, birthDate: result.page1?.birth_date ?? null };
}
