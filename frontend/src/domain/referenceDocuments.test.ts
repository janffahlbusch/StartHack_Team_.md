import { describe, expect, it } from 'vitest';
import type { Source } from '../../../src/engine/types';
import { pdfRects, referenceDocuments } from './referenceDocuments';

const source: Source = {
  id: 'a', doc_id: 'D01', document: 'Test reference', file: 'test.pdf', publisher: 'Test',
  version: '1', date: '2026-12-02', section: '1', locator: { pdf_page: 1 }, quote: 'Cited passage.', url: null,
};

describe('document citations', () => {
  it('shows each edition once and keeps every distinct passage in citation order', () => {
    const second = { ...source, id: 'b', locator: { pdf_page: 3 } };
    const laterEdition = { ...source, id: 'c', version: '2' };
    const documents = referenceDocuments(['b', null, 'a', 'b', 'missing', 'c'], { a: source, b: second, c: laterEdition });
    expect(documents.map((document) => document.passages)).toEqual([[second, source], [laterEdition]]);
  });

  it('accepts valid positioning and ignores missing or unusable coordinates', () => {
    expect(pdfRects(source)).toEqual([]);
    const positioned: Source = {
      ...source, locator: { pdf_page: 1, rects: [[30, 40, 120, 60], [90, 40, 20, 60], [0, 0, 20, Infinity]] },
    };
    expect(pdfRects(positioned)).toEqual([[30, 40, 120, 60]]);
  });
});
