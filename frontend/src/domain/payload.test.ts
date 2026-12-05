import { describe, expect, it } from 'vitest';
import { buildPayload, type StoredDose } from './payload';

const dose = (over: Partial<StoredDose>): StoredDose => ({
  id: 'd1',
  origin: 'scan',
  vaccine: 'dt',
  product: 'dT',
  date: '1996-01-01',
  date_precision: 'year',
  confidence: 'high',
  confirmed: false,
  ...over,
});
const entries = (doses: StoredDose[]) => buildPayload({ lang: 'de', values: {}, doses }).input.entries;

describe('booklet doses to engine entries', () => {
  it('keeps only the known parts of an imprecise date', () => {
    expect(entries([dose({})])[0]).toMatchObject({ date: '1996', date_precision: 'year' });
    expect(entries([dose({ date: '2013-06-01', date_precision: 'month' })])[0]).toMatchObject({ date: '2013-06', date_precision: 'month' });
    expect(entries([dose({ date: null, date_precision: 'unknown' })])[0]).toMatchObject({ date: null, date_precision: null });
  });

  it('carries reader evidence and leaves unchecked flagged lines unconfirmed', () => {
    const reader = { issues: ['no official stamp'], has_stamp: false, self_reported: true, source: { kind: 'booklet' as const, file: 'B4.jpg', page: 2, row: 1 } };
    const [unchecked, checked] = entries([dose({ reader }), dose({ id: 'd2', confirmed: true, reader })]);
    expect(unchecked).toMatchObject({ confirmed_by_pharmacist: false, has_stamp: false, self_reported: true, issues: reader.issues, source: reader.source });
    expect(checked.confirmed_by_pharmacist).toBe(true);
  });

  it('keeps the reader confidence as read and treats manual entries as confirmed', () => {
    const reader = { issues: ['product matched approximately'], issue_codes: [{ code: 'product_fuzzy' as const }], has_stamp: true, self_reported: false, source: { kind: 'booklet' as const, file: 'B3.jpg', page: 2, row: 1 } };
    const [scan] = entries([dose({ confidence: 'low', confirmed: true, reader })]);
    expect(scan).toMatchObject({ confidence: 'low', confirmed_by_pharmacist: true });
    expect(entries([dose({ origin: 'manual', confidence: 'low' })])[0].confirmed_by_pharmacist).toBe(true);
  });
});
