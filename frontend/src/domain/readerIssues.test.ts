import { describe, expect, it } from 'vitest';
import type { ReaderIssueCode } from '../../../src/engine/types';
import { READER_ISSUE_TEXT } from '../../../src/reader/issues';
import { DICTS } from '../i18n';
import { LANGS, type Dose } from '../types';
import { buildPayload, type StoredDose } from './payload';
import { readerIssueLabels } from './readerIssues';

const CODES = Object.keys(READER_ISSUE_TEXT) as ReaderIssueCode[];
const reader = (over: Partial<NonNullable<Dose['reader']>>): NonNullable<Dose['reader']> => ({
  issues: [],
  has_stamp: true,
  self_reported: false,
  source: { kind: 'booklet', file: 'B3.jpg', page: 2, row: 1 },
  ...over,
});

describe('reader issue labels', () => {
  it('has a label for every reader code in every language', () => {
    for (const lang of LANGS) {
      for (const code of CODES) expect(DICTS[lang].ui.scanIssues[code], `${lang}.${code}`).toBeTruthy();
    }
  });

  it('localizes coded issues and keeps the order', () => {
    const r = reader({
      issues: [READER_ISSUE_TEXT.date_day_missing, READER_ISSUE_TEXT.product_truncated],
      issue_codes: [{ code: 'date_day_missing' }, { code: 'product_truncated' }],
    });
    expect(readerIssueLabels(r, DICTS.de)).toEqual(['Tag unleserlich oder fehlt', 'Produktetikette unscharf oder abgeschnitten']);
    expect(readerIssueLabels(r, DICTS.en)).toEqual(['Day unreadable or missing', 'Product label blurred or cut off']);
  });

  it('quotes the reader’s own note verbatim', () => {
    const r = reader({ issues: ['Penicillin? {n}'], issue_codes: [{ code: 'marked_unclear', params: { reason: 'Penicillin? {n}' } }] });
    expect(readerIssueLabels(r, DICTS.fr)[0]).toContain('Penicillin? {n}');
    expect(readerIssueLabels(reader({ issues: ['x'], issue_codes: [{ code: 'marked_unclear' }] }), DICTS.it)).toEqual([DICTS.it.ui.scanIssues.marked_unclear]);
  });

  it('falls back to the English text when a dose has no codes', () => {
    expect(readerIssueLabels(reader({ issues: ['no stamp or signature'] }), DICTS.de)).toEqual(['no stamp or signature']);
  });

  it('does not send issue codes to the rule engine', () => {
    const dose: StoredDose = {
      id: 'd1',
      origin: 'scan',
      vaccine: 'dtpa',
      product: 'dTpa',
      date: '2013-06-01',
      date_precision: 'month',
      confidence: 'low',
      confirmed: false,
      reader: reader({ issues: ['unreadable or missing day in date'], issue_codes: [{ code: 'date_day_missing' }] }),
    };
    const [entry] = buildPayload({ lang: 'de', values: {}, doses: [dose] }).input.entries;
    expect(entry).not.toHaveProperty('issue_codes');
    expect(entry.issues).toEqual(['unreadable or missing day in date']);
  });
});
