import type { BookletPage1, Confidence, Entry, ReaderIssue } from "../engine/types";
import { classifyVaccine, vaccineEarliestYear } from "./catalog";
import { parseSwissDate } from "./dates";
import { issue, issueText } from "./issues";
import type { PreparedPage, RawPageExtraction, RawRow } from "./types";

const SELF_REPORTED_RE =
  /\b[le1i]t\.?\s*pat|laut\s+pat|selbst|selon\s+(?:le|la)\s+pat|secondo\s+il\s+paz|riferit[oa]|dichiarat[oa]|d[eé]clar[eé]/i;
const DOSE_LABEL_RE = /\b(1re\s*dose|2e\s*dose|3e\s*dose|1a\s*dose|2a\s*dose|3a\s*dose|[12]\/[23]|auffrischung|rappel|richiamo|booster|2x|[123]\.)(?=\s|$)/i;
const DATE_ANNOTATION_RE = /\b\d{1,2}\.?\s*ssw\b/i;
const LOT_RE = /(?:lot(?:to)?|ch\.?)\s*[:.]?\s*([A-Z0-9-]{4,12})/i;
const PERSONAL_NAME_RE = /\b(name|vorname|nom|pr[eé]nom|cognome|adresse|address|indirizzo|str\.?|strasse|rue|chemin)\b/i;

const CONFIDENCE_RANK: Record<Confidence, number> = {
  low: 0,
  medium: 1,
  high: 2,
};

function minConfidence(a: Confidence, b: Confidence): Confidence {
  return CONFIDENCE_RANK[a] <= CONFIDENCE_RANK[b] ? a : b;
}

function cleanText(value: string | null | undefined): string | null {
  if (!value) {
    return null;
  }
  const trimmed = value.replace(/\s+/g, " ").trim();
  return trimmed.length > 0 ? trimmed : null;
}

function extractBookletPrefix(fileName: string): string {
  const match = fileName.match(/(?:^|[^a-z0-9])([BR]\d+)(?:[^a-z0-9]|$)/i);
  return match ? match[1].toUpperCase() : "entry";
}

function sanitizeLot(rawLot: string | null | undefined, productRaw: string | null): string | null {
  const candidate = cleanText(rawLot);
  if (candidate) {
    // Reject barcodes (>= 11 digits) and expiry dates (MM.YYYY)
    if (!/^\d{11,}$/.test(candidate) && !/^\d{2}\.\d{4}$/.test(candidate)) {
      return candidate.replace(/^(?:lot(?:to)?|ch\.?)\s*[:.]?\s*/i, "");
    }
  }
  if (productRaw) {
    const match = productRaw.match(LOT_RE);
    if (match && !/^\d{11,}$/.test(match[1])) {
      return match[1];
    }
  }
  return null;
}

function extractDoseAndCleanDate(
  rawDate: string | null | undefined,
  rawDose: string | null | undefined,
  productRaw: string | null,
): { dateRaw: string | null; doseLabel: string | null } {
  let doseLabel = cleanText(rawDose);
  let dateRaw = cleanText(rawDate);

  if (dateRaw) {
    const doseInDate = dateRaw.match(DOSE_LABEL_RE);
    if (doseInDate) {
      if (!doseLabel) {
        doseLabel = doseInDate[1];
      }
      dateRaw = cleanText(dateRaw.replace(doseInDate[0], " "));
    }
    if (dateRaw && DATE_ANNOTATION_RE.test(dateRaw)) {
      dateRaw = cleanText(dateRaw.replace(DATE_ANNOTATION_RE, " "));
    }
  }

  if (!doseLabel && productRaw) {
    const doseInProduct = productRaw.match(DOSE_LABEL_RE);
    if (doseInProduct) {
      doseLabel = doseInProduct[1];
    }
  }

  return { dateRaw, doseLabel };
}

function normalizePage1(rawPage1: RawPageExtraction["page1"]): BookletPage1 | null {
  if (!rawPage1) {
    return null;
  }
  const parsedBirth = parseSwissDate(cleanText(rawPage1.birth_date_raw));
  const birthDate = parsedBirth.date_precision === "day" ? parsedBirth.date : null;

  const allergiesRaw = cleanText(rawPage1.allergies_raw);
  const remarksRaw = cleanText(rawPage1.remarks_raw);

  return {
    birth_date: birthDate,
    allergies_raw: allergiesRaw && !PERSONAL_NAME_RE.test(allergiesRaw) ? allergiesRaw : null,
    remarks_raw: remarksRaw && !PERSONAL_NAME_RE.test(remarksRaw) ? remarksRaw : null,
  };
}

function normalizeRow(
  page: PreparedPage,
  headingRaw: string | null,
  rawRow: RawRow,
  rowIndex: number,
  birthYear: number | null,
): Entry {
  const productRaw = cleanText(rawRow.product_raw);
  const { dateRaw, doseLabel } = extractDoseAndCleanDate(rawRow.date_raw, rawRow.dose_label, productRaw);
  const lot = sanitizeLot(rawRow.lot, productRaw);

  const parsedDate = parseSwissDate(dateRaw, { birthYear });
  const classification = classifyVaccine(productRaw);

  const selfReported =
    SELF_REPORTED_RE.test(productRaw ?? "") ||
    SELF_REPORTED_RE.test(rawRow.unclear_reason ?? "") ||
    SELF_REPORTED_RE.test(dateRaw ?? "");

  const hasStamp = Boolean(rawRow.has_stamp);
  const hasSignature = Boolean(rawRow.has_signature);

  const issues: ReaderIssue[] = [...parsedDate.issueCodes];
  let confidence: Confidence = parsedDate.confidenceCap;

  if (classification.unclearCode) {
    issues.push(issue(classification.unclearCode));
    confidence = minConfidence(confidence, "low");
  } else if (classification.fuzzy) {
    issues.push(issue("product_fuzzy"));
    confidence = minConfidence(confidence, "medium");
  }

  if (parsedDate.date) {
    const parsedYear = Number(parsedDate.date.slice(0, 4));
    const earliestYear = vaccineEarliestYear(classification.vaccine);
    if (earliestYear !== null && parsedYear < earliestYear) {
      issues.push(issue("date_out_of_range"));
      confidence = minConfidence(confidence, "low");
    }
  }

  if (selfReported) {
    issues.push(issue("self_reported"));
    confidence = minConfidence(confidence, "low");
  }

  if (!hasStamp) {
    issues.push(issue(hasSignature ? "stamp_signature_only" : "stamp_missing"));
    confidence = minConfidence(confidence, "medium");
  }

  if (rawRow.is_handwritten && !lot && classification.vaccine === "tbe" && parsedDate.issues.length > 0) {
    issues.push(issue("handwritten_no_lot"));
    confidence = minConfidence(confidence, "medium");
  }

  if (rawRow.is_unclear) {
    // The reader's own note is kept verbatim; it is not translated or interpreted.
    const reason = cleanText(rawRow.unclear_reason);
    if (!issues.some((i) => issueText(i).toLowerCase() === reason?.toLowerCase())) {
      issues.push(issue("marked_unclear", reason ? { reason } : undefined));
    }
    confidence = minConfidence(confidence, "low");
  }

  const dedupedCodes = issues.filter((item, i) => issues.findIndex((other) => issueText(other) === issueText(item)) === i);
  const rowNumber = rawRow.row > 0 ? rawRow.row : rowIndex + 1;
  const prefix = extractBookletPrefix(page.fileName);

  return {
    entry_id: `${prefix}-p${page.pageNumber}-r${rowNumber}`,
    vaccine: classification.vaccine,
    product_raw: productRaw,
    page_heading_raw: cleanText(headingRaw),
    date_raw: dateRaw,
    date: parsedDate.date,
    date_precision: parsedDate.date_precision,
    dose_label: doseLabel,
    lot,
    has_stamp: hasStamp,
    self_reported: selfReported,
    source: {
      kind: "booklet",
      file: page.fileName,
      page: page.pageNumber,
      row: rowNumber,
    },
    confidence,
    issues: dedupedCodes.map(issueText),
    issue_codes: dedupedCodes,
    confirmed_by_pharmacist: false,
  };
}

/**
 * Converts raw page extractions into normalized BookletPage1 + unconfirmed Entry[] records.
 */
export function normalizeExtractions(
  pages: ReadonlyArray<{ page: PreparedPage; raw: RawPageExtraction }>,
): { page1: BookletPage1 | null; entries: Entry[] } {
  let page1: BookletPage1 | null = null;

  for (const item of pages) {
    if (!item.raw.page1 && !item.raw.is_page1) {
      continue;
    }
    const candidate = normalizePage1(item.raw.page1);
    if (!candidate) {
      continue;
    }
    if (!page1) {
      page1 = candidate;
    } else {
      page1 = {
        birth_date: page1.birth_date ?? candidate.birth_date,
        allergies_raw: page1.allergies_raw ?? candidate.allergies_raw,
        remarks_raw: page1.remarks_raw ?? candidate.remarks_raw,
      };
    }
  }

  const birthYear = page1?.birth_date ? Number(page1.birth_date.slice(0, 4)) : null;
  const entries: Entry[] = [];

  for (const item of pages) {
    const rows = item.raw.rows ?? [];
    if (item.raw.is_page1 && rows.length === 0) {
      continue;
    }
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      if (!cleanText(row.date_raw) && !cleanText(row.product_raw) && !row.is_unclear) {
        continue;
      }
      entries.push(normalizeRow(item.page, item.raw.page_heading_raw, row, i, birthYear));
    }
  }

  return { page1, entries };
}
