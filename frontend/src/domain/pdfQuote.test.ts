import { describe, expect, it } from 'vitest';
import { indexPdfQuotes } from './pdfQuote';

describe('PDF quote matching', () => {
  it('locates a wrapped word and returns offsets into the original text runs', () => {
    const locate = indexPdfQuotes(['Eine Auffrisch-', 'impfung wird empfohlen.']);
    expect(locate('Auffrischimpfung wird empfohlen.')).toMatchObject([
      { first: { run: 0, start: 5 }, last: { run: 1, end: 22 } },
    ]);
  });

  it('locates separated table clauses with the known KLV font encoding', () => {
    const locate = indexPdfQuotes([
      'Personen ab 16 Jahren aufgrund einer der folgenden Indikationen:',
      'Kardiovaskul‰re Erkrankungen',
      '1 Dosis im Herbst/Winter (unabh‰ngig von vorg‰ngiger Anzahl Dosen / Erkrankungen)',
    ], true);
    expect(locate('Personen ab 16 Jahren aufgrund einer der folgenden Indikationen: 1 Dosis im Herbst/Winter (unabhängig von vorgängiger Anzahl Dosen / Erkrankungen)')).toMatchObject([
      { first: { run: 0 }, last: { run: 0 } },
      { first: { run: 2 }, last: { run: 2 } },
    ]);
  });

  it('highlights repeated verbatim text while leaving ambiguous typography matches unpositioned', () => {
    const locate = indexPdfQuotes(['Kostenübernahme', 'Kostenübernahme']);
    expect(locate('Kostenübernahme')).toHaveLength(2);
    expect(locate('Kosten-übernahme')).toEqual([]);
  });

  it('preserves numeric separators and refuses to highlight only part of a combined quote', () => {
    expect(indexPdfQuotes(['25 Monate'])('2,5 Monate')).toEqual([]);
    expect(indexPdfQuotes(['Personen ab 16 Jahren mit erhöhtem Risiko'])(
      'Personen ab 16 Jahren mit erhöhtem Risiko: Zwei Dosen im Abstand von einem Monat.',
    )).toEqual([]);
  });
});
