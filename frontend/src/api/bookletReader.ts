import { preloadReader, readBooklet as readPhotos } from '../../../src/reader';
import type { Entry, VaccineKey } from '../../../src/engine/types';
import type { Dose, VaccineCode } from '../types';

/**
 * Downloads and compiles the reader models while the pharmacist sets up the visit, so the first
 * scan does not start with a ~100 MB download. Runs once, when the browser is idle.
 */
export function preloadBookletReader(): void {
  const start = () => void preloadReader();
  if ('requestIdleCallback' in window) window.requestIdleCallback(start, { timeout: 3000 });
  else setTimeout(start, 1000);
}

const DOSE_VACCINE: Partial<Record<VaccineKey, VaccineCode>> = {
  covid_19: 'covid19',
  men_acwy: 'meningococcal_acwy',
  men_b: 'meningococcal_b',
};

/**
 * Rows the pharmacist must confirm before the rules may use them. The reader rates notes such as a
 * missing stamp or an approximate product match `medium`: those count as read and are only highlighted.
 */
function needsCheck(e: Entry): boolean {
  return e.confidence === 'low' || e.date === null || e.vaccine === 'unknown';
}

function toDose(e: Entry, preview: string | undefined): Dose {
  const date = !e.date ? null : e.date_precision === 'year' ? `${e.date}-01-01` : e.date_precision === 'month' ? `${e.date}-01` : e.date;
  return {
    vaccine: DOSE_VACCINE[e.vaccine] ?? (e.vaccine as VaccineCode),
    product: e.product_raw,
    date,
    date_precision: date ? (e.date_precision ?? 'unknown') : 'unknown',
    confidence: needsCheck(e) ? 'low' : e.confidence,
    reader: { issues: e.issues, issue_codes: e.issue_codes, has_stamp: e.has_stamp, self_reported: e.self_reported, source: e.source, preview },
  };
}

export interface BookletRead {
  doses: Dose[];
  /** Page 1 birth date as read, unconfirmed. */
  birthDate: string | null;
  /** Page 1 allergy and remarks text exactly as read. Unconfirmed: shown to the pharmacist, never sent to the rules. */
  allergiesRaw: string | null;
  remarksRaw: string | null;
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
  return {
    doses,
    birthDate: result.page1?.birth_date ?? null,
    allergiesRaw: result.page1?.allergies_raw ?? null,
    remarksRaw: result.page1?.remarks_raw ?? null,
  };
}
