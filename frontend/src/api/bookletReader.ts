import { preloadReader, readBooklet as readPhotos } from '../../../src/reader';
import type { Entry, VaccineKey } from '../../../src/engine/types';
import type { Dose, VaccineCode } from '../types';

/** Fictional sample for demos without photos. */
export const SAMPLE_BOOKLET: Dose[] = [
  { vaccine: 'tbe', product: 'Encepur N', date: '2008-04-11', date_precision: 'day', confidence: 'high' },
  { vaccine: 'tbe', product: 'Encepur N', date: '2008-05-16', date_precision: 'day', confidence: 'high' },
  { vaccine: 'tbe', product: 'Encepur N', date: '2009-03-20', date_precision: 'day', confidence: 'high' },
  { vaccine: 'dtpa', product: 'Boostrix', date: '2013-05-02', date_precision: 'day', confidence: 'high' },
  { vaccine: 'pneumo_pcv13', product: 'Prevenar 13', date: '2016-01-01', date_precision: 'year', confidence: 'low' },
  { vaccine: 'covid19', product: 'Comirnaty', date: '2023-11-01', date_precision: 'month', confidence: 'medium' },
  { vaccine: 'influenza', product: 'Fluarix Tetra', date: '2025-10-28', date_precision: 'day', confidence: 'high' },
];

/**
 * Downloads and compiles the reader models while the pharmacist sets up the visit, so the first
 * scan does not start with a ~100 MB download. Runs once, when the browser is idle.
 */
export function preloadBookletReader(): void {
  const start = () => void preloadReader();
  if ('requestIdleCallback' in window) window.requestIdleCallback(start, { timeout: 3000 });
  else setTimeout(start, 1000);
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const DOSE_VACCINE: Partial<Record<VaccineKey, VaccineCode>> = {
  covid_19: 'covid19',
  men_acwy: 'meningococcal_acwy',
  men_b: 'meningococcal_b',
};

/** Same rule as the reader's review list: anything uncertain needs the pharmacist's eyes. */
function needsCheck(e: Entry): boolean {
  return e.confidence !== 'high' || e.issues.length > 0 || !e.has_stamp || e.self_reported || e.date === null || e.vaccine === 'unknown';
}

function toDose(e: Entry, preview: string | undefined): Dose {
  const date = !e.date ? null : e.date_precision === 'year' ? `${e.date}-01-01` : e.date_precision === 'month' ? `${e.date}-01` : e.date;
  return {
    vaccine: DOSE_VACCINE[e.vaccine] ?? (e.vaccine as VaccineCode),
    product: e.product_raw,
    date,
    date_precision: date ? (e.date_precision ?? 'unknown') : 'unknown',
    confidence: needsCheck(e) ? 'low' : e.confidence,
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
  images: File[] | 'sample',
  onEntry?: (dose: Dose, index: number, total: number) => void,
  onProgress?: (stage: string) => void,
): Promise<BookletRead> {
  if (images === 'sample') {
    await wait(700);
    for (let i = 0; i < SAMPLE_BOOKLET.length; i++) {
      await wait(330);
      onEntry?.(SAMPLE_BOOKLET[i], i, SAMPLE_BOOKLET.length);
    }
    await wait(450);
    return { doses: SAMPLE_BOOKLET.map((d) => ({ ...d })), birthDate: null };
  }
  const result = await readPhotos(images, { backend: 'paddle', includeRowPreviews: true, onProgress });
  const doses = result.entries.map((e) => toDose(e, result.rowPreviews?.[e.entry_id]));
  doses.forEach((d, i) => onEntry?.(d, i, doses.length));
  return { doses, birthDate: result.page1?.birth_date ?? null };
}
