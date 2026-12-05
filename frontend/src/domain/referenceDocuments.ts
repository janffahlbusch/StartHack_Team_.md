import type { PdfRect, Source, VaccineResult } from '../../../src/engine/types';

export interface ReferenceDocument {
  key: string;
  document: string;
  passages: Source[];
}

export function citationIds(result: VaccineResult): (string | null | undefined)[] {
  if (result.result === 'unknown') return [result.where_to_check.source];
  if (result.result === 'follow_up_question') return [result.question.source];
  return [
    ...result.recommendation.calculation
      .filter((step) => step.key !== 'calc.age' && step.key !== 'calc.age_at_dose')
      .map((step) => step.source).reverse(),
    ...result.recommendation.sources,
    ...result.pharmacy.sources,
    ...result.doctor_needed.reasons.map((reason) => reason.source),
    ...result.insurance.sources,
    ...(result.insurance.upcoming?.sources ?? []),
    ...result.checks.map((check) => check.source),
    ...result.warnings.map((warning) => warning.source),
  ];
}

export function referenceDocuments(ids: (string | null | undefined)[], sources?: Record<string, Source>): ReferenceDocument[] {
  return groupReferenceSources([...new Set(ids)].flatMap((id) => id && sources?.[id] ? [sources[id]] : []));
}

export function groupReferenceSources(sources: Source[]): ReferenceDocument[] {
  const documents = new Map<string, ReferenceDocument>();
  for (const source of sources) {
    const key = JSON.stringify([source.doc_id, source.file, source.version]);
    const document = documents.get(key) ?? { key, document: source.document, passages: [] };
    document.passages.push(source);
    documents.set(key, document);
  }
  return [...documents.values()];
}

export function citedPage(source: Source): number | undefined {
  return 'pdf_page' in source.locator ? source.locator.pdf_page : undefined;
}

export function pdfRects(source: Source): PdfRect[] {
  if (!('rects' in source.locator) || !Array.isArray(source.locator.rects)) return [];
  return source.locator.rects.filter((rect) =>
    Array.isArray(rect) && rect.length === 4 && rect.every(Number.isFinite) && rect[0] < rect[2] && rect[1] < rect[3],
  );
}

export function webUrl(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value, window.location.origin);
    if (url.protocol === 'https:' || (url.protocol === 'http:' && url.origin === window.location.origin)) return url.href;
  } catch {
    return undefined;
  }
}

// These public originals are byte-identical to the rulebook's reference files.
const PUBLIC_PDFS: Record<string, { url: string; sha256: string }> = {
  'BAG_Schweizerischer_Impfplan_2026_DE.pdf': {
    url: '/reference-pdfs/D01',
    sha256: '2b1612b9f2f6e5b9b44fe216869ecec4ce032b9da475c28f6ddba4326698287a',
  },
  'BAG_KLV_Art12a_Referenzdokument_Impfungen_2027-01-01.pdf': {
    url: '/reference-pdfs/D02',
    sha256: '0f7bf2abd18ece46c7223a175a18ea7d490300a46993e1407e288628d1641b5b',
  },
  'BAG_Kommentar_KLV_Aenderungen_2026-07-01_2027-01-01.pdf': {
    url: '/reference-pdfs/D03',
    sha256: 'dbaf7bbdcf25c529e7d1582bc6161b2b02587765ec93aea8933ef8eef7b35689',
  },
};

export function pdfAsset(source: Source): { url: string; sha256?: string } | undefined {
  if (!citedPage(source)) return undefined;
  const explicit = webUrl(source.pdf_url);
  return explicit ? { url: explicit } : PUBLIC_PDFS[source.file];
}
