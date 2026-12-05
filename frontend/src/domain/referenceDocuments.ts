import type { PdfRect, Source, VaccineResult } from '../../../src/engine/types';
import type { Lang } from '../types';

/** A cited passage; `reference` is the German original when the passage is the official FR/IT version. */
export type Passage = Source & { reference?: Source; translated?: Partial<Record<'fr' | 'it', Source>> };

export interface ReferenceDocument {
  key: string;
  document: string;
  passages: Passage[];
}

/** Attach the official FR (D06) and IT (D07) passage to each Impfplan source, once per rulebook. */
export function withTranslations(sources: Record<string, Source>): Record<string, Passage> {
  return Object.fromEntries(Object.entries(sources).map(([id, source]) => {
    const translated = Object.fromEntries(Object.entries(source.translations ?? {})
      .flatMap(([lang, tid]) => (tid && sources[tid] ? [[lang, sources[tid]]] : [])));
    return [id, Object.keys(translated).length ? { ...source, translated } : source];
  }));
}

/**
 * The document in the reading language: an Impfplan passage becomes the official French or Italian
 * passage (own page and version), with the German reference quote kept beside it. German and English
 * show the German reference document.
 */
export function localizeDocument(doc: ReferenceDocument, lang: Lang): ReferenceDocument {
  if (lang !== 'fr' && lang !== 'it') return doc;
  const passages = doc.passages.map((p) => (p.translated?.[lang] ? { ...p.translated[lang]!, reference: p } : p));
  if (passages.every((p, i) => p === doc.passages[i])) return doc;
  return { key: `${doc.key}:${lang}`, document: passages[0].document, passages };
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
    ...result.checks.map((check) => check.source),
    ...result.warnings.map((warning) => warning.source),
  ];
}

export function referenceDocuments(ids: (string | null | undefined)[], sources?: Record<string, Passage>): ReferenceDocument[] {
  return groupReferenceSources([...new Set(ids)].flatMap((id) => id && sources?.[id] ? [sources[id]] : []));
}

export function groupReferenceSources(sources: Passage[]): ReferenceDocument[] {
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
  'BAG_Plan_de_vaccination_2026_FR.pdf': {
    url: '/reference-pdfs/D06',
    sha256: 'bb589c75fdcb86ebabadebd351460cc1465c29099eb6364c568fd62c498e26bf',
  },
  'BAG_Calendario_vaccinale_svizzero_2026_IT.pdf': {
    url: '/reference-pdfs/D07',
    sha256: '669473f8db4ca74d2edc396a6f2e019918e30e105b27c1dc97cafeeeb55d414a',
  },
};

export function pdfAsset(source: Source): { url: string; sha256?: string } | undefined {
  if (!citedPage(source)) return undefined;
  const explicit = webUrl(source.pdf_url);
  return explicit ? { url: explicit } : PUBLIC_PDFS[source.file];
}
