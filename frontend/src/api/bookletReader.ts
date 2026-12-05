import type { Dose } from '../types';

/**
 * PLACEHOLDER for the booklet reader. It ignores the image and returns the
 * same sample entries every time. Replace the body of `readBooklet` with the
 * real call; the UI only relies on this signature.
 */
export const SAMPLE_BOOKLET: Dose[] = [
  { vaccine: 'tbe', product: 'Encepur N', date: '2008-04-11', date_precision: 'day', confidence: 'high' },
  { vaccine: 'tbe', product: 'Encepur N', date: '2008-05-16', date_precision: 'day', confidence: 'high' },
  { vaccine: 'tbe', product: 'Encepur N', date: '2009-03-20', date_precision: 'day', confidence: 'high' },
  { vaccine: 'dtpa', product: 'Boostrix', date: '2013-05-02', date_precision: 'day', confidence: 'high' },
  { vaccine: 'pneumo_pcv13', product: 'Prevenar 13', date: '2016-01-01', date_precision: 'year', confidence: 'low' },
  { vaccine: 'covid19', product: 'Comirnaty', date: '2023-11-01', date_precision: 'month', confidence: 'medium' },
  { vaccine: 'influenza', product: 'Fluarix Tetra', date: '2025-10-28', date_precision: 'day', confidence: 'high' },
];

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const bookletReaderIsSample = true;

/** Reads a booklet photo. `onEntry` fires as each entry is recognised. */
export async function readBooklet(
  _image: File | 'sample',
  onEntry?: (dose: Dose, index: number, total: number) => void,
): Promise<Dose[]> {
  await wait(700);
  for (let i = 0; i < SAMPLE_BOOKLET.length; i++) {
    await wait(330);
    onEntry?.(SAMPLE_BOOKLET[i], i, SAMPLE_BOOKLET.length);
  }
  await wait(450);
  return SAMPLE_BOOKLET.map((d) => ({ ...d }));
}
