import { expect, it, vi } from 'vitest';
import type { Entry } from '../../../src/engine/types';
import { readBooklet as readPhotos } from '../../../src/reader';
import { entryReviewFields } from '../domain/payload';
import { readBooklet } from './bookletReader';

vi.mock('../../../src/reader', () => ({ readBooklet: vi.fn() }));

const unstamped: Entry = {
  entry_id: 'B4-p3-r1',
  vaccine: 'tbe',
  product_raw: 'FSME-Immun',
  page_heading_raw: null,
  date: '2015-04-03',
  date_raw: '03.04.2015',
  date_precision: 'day',
  dose_label: null,
  lot: null,
  has_stamp: false,
  self_reported: false,
  confidence: 'medium',
  issues: ['no stamp or signature'],
  confirmed_by_pharmacist: false,
  source: { kind: 'booklet', file: 'B4.jpg', page: 3, row: 1 },
};

async function scanEntry(entry: Entry) {
  vi.mocked(readPhotos).mockResolvedValueOnce({ page1: null, entries: [entry] });
  const result = await readBooklet([new File([], 'B4.jpg')]);
  return result.doses[0];
}

it.each(['no stamp or signature', 'no official stamp (signature only)'])(
  'keeps "%s" visible without requiring individual confirmation',
  async (issue) => {
    const dose = await scanEntry({ ...unstamped, issues: [issue] });
    expect(dose.reader).toMatchObject({ has_stamp: false, issues: [issue] });
    expect(entryReviewFields(dose).confirmed_by_pharmacist).toBe(true);
  },
);

it.each<Partial<Entry>>([
  { date: null, date_precision: null },
  { vaccine: 'unknown' },
  { confidence: 'low' },
  { self_reported: true },
  { issues: ['short date format, read as D.M.YY', 'no stamp or signature'] },
])('keeps an unstamped entry with unresolved reading evidence under review (%j)', async (patch) => {
  const dose = await scanEntry({ ...unstamped, ...patch });
  expect(entryReviewFields(dose).confirmed_by_pharmacist).toBe(false);
});
