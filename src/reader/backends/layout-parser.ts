import { classifyVaccine } from "../catalog";
import { parseSwissDate } from "../dates";
import type { PixelBox, RawPageExtraction, RawRow } from "../types";

export interface OcrBox {
  text: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  confidence?: number;
}

export interface OrphanLowConfBand {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  boxes: OcrBox[];
}

function unionBoxes(boxes: ReadonlyArray<Pick<OcrBox, "x0" | "y0" | "x1" | "y1">>): PixelBox | null {
  if (boxes.length === 0) {
    return null;
  }
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const b of boxes) {
    if (b.x0 < x0) x0 = b.x0;
    if (b.y0 < y0) y0 = b.y0;
    if (b.x1 > x1) x1 = b.x1;
    if (b.y1 > y1) y1 = b.y1;
  }
  return {
    x0: Math.round(x0),
    y0: Math.round(y0),
    x1: Math.round(x1),
    y1: Math.round(y1),
  };
}

interface NormBox extends OcrBox {
  nx0: number;
  ny0: number;
  nx1: number;
  ny1: number;
  ncx: number;
  ncy: number;
}

const HEADER_WORDS_RE =
  /^(datum|date|data|datu|impfstoff|handelsname|hersteller|vaccin|vaccino|nom|nome|commercial|commerciale|fabricant|lot|lotto|lot-?nr\.?|n°|de|ch\.?-?b\.?|stempel|unterschrift|timbre|timbro|signature|firma|e|\.|\/|-)$/i;
const HEADER_TOKEN_RE =
  /^(datum|date|data|datu|impfstoff?|mpfstof|pfsto|i|hande[ls]{1,2}name|handesnam|handel|ame|hersteller|vaccin|vaccino|nom|nome|commercial|commerciale|fabricant|lot|lotto|lot-?n[rs]?\.?|n°|de|ch\.?-?[b8]\.?[b8]?|stempel|und|et|e|unterschrift|unte|timbre|timbro|signature|firma|\.|\/|-)$/i;
const HEADER_PHRASE_RE =
  /\b(impfstof[f]?|hande[ls]{1,2}name|handesnam|pfsto|vaccino?|nom\s+commercial|nome\s+commerciale|stempel|unterschrift|timbre|timbro|signature|firma)\b/i;
const FOOTER_LINE_RE = /f[il]c[tl]i?onal|anonymised|start\s*hack|league\s*zurich|not\s*a\s*real|real\s*docu?ment/i;
const FOOTER_WORD_RE = /^(fictional|anonymised|start|hack|league|zurich|2026|not|a|real|document|\d{1,2})$/i;
const PUNCT_ONLY_RE = /^[\s|—_=.,:;\\/[\]()*+~`"'<>-]+$/;
const STAMP_KEYWORDS_RE =
  /\b(dr\.?|dresse|dres\.?|dott\.?(?:ssa)?|med\.?|fmh|apotheke|pharmacie|farmacia|praxis|kinderarzt\w*|hausarzt\w*|schularzt\w*|cabinet|studio\s+medico|ambulatorio|impfzentrum|reisemedizin|service|sant[eé]|allgemein|kinder|p[eé]diatrie|pediatria|m[eé]decine|medicina|z[üu]rich|bern|basel|luzern|st\.?\s*gallen|gen[eè]ve|k[öo]niz|lausanne|neuch[âa]tel|brig|visp|lugano|bellinzona|locarno|mendrisio|chiasso|strasse|rue|route|place|piazza|corso|av\.?)\b|\b[1-9]\d{3}\b/i;

function isHeaderText(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (HEADER_WORDS_RE.test(trimmed)) return true;
  if (HEADER_PHRASE_RE.test(trimmed) && !/\d{1,2}[./]\d{1,2}[./]\d{2,4}/.test(trimmed)) {
    return true;
  }
  const tokens = trimmed.split(/[\s/]+/).filter(Boolean);
  if (tokens.length < 2) return false;
  return (
    tokens.some((tok) => HEADER_WORDS_RE.test(tok) && !/^[./-]$/.test(tok)) &&
    tokens.every((tok) => HEADER_TOKEN_RE.test(tok))
  );
}

function isFooterBox(b: { text: string; ny0: number; nx0: number; nx1: number }): boolean {
  if (b.ny0 > 0.885 || FOOTER_LINE_RE.test(b.text)) {
    return true;
  }
  if (b.ny0 >= 0.83 && FOOTER_WORD_RE.test(b.text)) {
    return true;
  }
  if (
    b.ny0 >= 0.842 &&
    !/\d{1,2}[./]\d{1,2}[./]\d{2,4}/.test(b.text) &&
    ((b.nx0 < 0.28 && b.nx1 - b.nx0 > 0.24) || /^[A-Z\s]{2,10}$/.test(b.text))
  ) {
    return true;
  }
  return false;
}

function normalizeBoxes(boxes: OcrBox[], width: number, height: number): NormBox[] {
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  return boxes
    .map((b) => ({
      ...b,
      text: b.text.replace(/\s+/g, " ").trim(),
      nx0: b.x0 / w,
      ny0: b.y0 / h,
      nx1: b.x1 / w,
      ny1: b.y1 / h,
      ncx: (b.x0 + b.x1) / 2 / w,
      ncy: (b.y0 + b.y1) / 2 / h,
    }))
    .filter((b) => {
      if (!b.text || PUNCT_ONLY_RE.test(b.text) || isFooterBox(b)) {
        return false;
      }
      return true;
    });
}

function joinLines(boxes: NormBox[]): string {
  const sorted = [...boxes].sort((a, b) => (Math.abs(a.ncy - b.ncy) < 0.015 ? a.nx0 - b.nx0 : a.ncy - b.ncy));
  return sorted.map((b) => b.text).join(" ").replace(/\s+/g, " ").trim();
}

function parsePage1Boxes(boxes: NormBox[], width: number, height: number): RawPageExtraction {
  let yBirth: number | null = null;
  let yAllergies: number | null = null;
  let yRemarks: number | null = null;

  for (const b of boxes) {
    const lower = b.text.toLowerCase();
    if (yBirth === null && (lower.includes("geburtsdatum") || lower.includes("naissance") || lower.includes("nascit"))) {
      yBirth = b.ncy;
    }
    if (yAllergies === null && (lower.includes("allergien") || lower.includes("allergies") || lower.includes("allergie"))) {
      yAllergies = b.ny1;
    }
    if (
      yRemarks === null &&
      (lower.includes("bemerk") || lower.includes("remarq") || lower.includes("osservaz"))
    ) {
      yRemarks = b.ny1;
    }
  }

  let birthDateRaw: string | null = null;
  let birthDateBox: PixelBox | null = null;
  if (yBirth !== null) {
    const birthBoxes = boxes.filter(
      (b) => Math.abs(b.ncy - yBirth!) < 0.032 && b.nx0 > 0.25 && !/(geburtsdatum|naissance|nascit|date|\bdata\b)/i.test(b.text),
    );
    const joined = joinLines(birthBoxes);
    const dateMatch = joined.match(/\d{1,2}[./]\d{1,2}[./]\d{2,4}/);
    birthDateRaw = dateMatch ? dateMatch[0] : joined || null;
    birthDateBox = unionBoxes(birthBoxes);

    if (!birthDateRaw) {
      const inlineBirthLine = boxes.find(
        (b) =>
          (b.text.toLowerCase().includes("geburtsdatum") ||
            b.text.toLowerCase().includes("naissance") ||
            b.text.toLowerCase().includes("nascit")) &&
          /\d{1,2}[./]\d{1,2}[./]\d{2,4}/.test(b.text),
      );
      if (inlineBirthLine) {
        birthDateRaw = inlineBirthLine.text.match(/\d{1,2}[./]\d{1,2}[./]\d{2,4}/)?.[0] ?? null;
        birthDateBox = unionBoxes([inlineBirthLine]);
      }
    }

    if (!birthDateBox) {
      birthDateBox = {
        x0: Math.round(0.35 * width),
        y0: Math.round(Math.max(0, yBirth - 0.025) * height),
        x1: Math.round(0.65 * width),
        y1: Math.round(Math.min(1, yBirth + 0.025) * height),
      };
    }
  }

  let allergiesRaw: string | null = null;
  if (yAllergies !== null) {
    const endY = yRemarks !== null ? yRemarks - 0.04 : yAllergies + 0.088;
    const allergyBoxes = boxes.filter(
      (b) =>
        b.ny0 > yAllergies! + 0.008 &&
        b.ny1 < endY &&
        b.nx0 > 0.04 &&
        !/allergi|bemer|remarq|osservaz/i.test(b.text),
    );
    allergiesRaw = joinLines(allergyBoxes) || null;
  }

  let remarksRaw: string | null = null;
  if (yRemarks !== null) {
    const remarkBoxes = boxes.filter(
      (b) => b.ny0 > yRemarks! + 0.008 && b.ny1 < 0.89 && b.nx0 > 0.04 && !/bemerkung|remarque|osservaz/i.test(b.text),
    );
    remarksRaw = joinLines(remarkBoxes) || null;
  }

  return {
    is_page1: true,
    page1: {
      birth_date_raw: birthDateRaw,
      allergies_raw: allergiesRaw,
      remarks_raw: remarksRaw,
      birth_date_box: birthDateBox,
    },
    page_heading_raw: null,
    rows: [],
  };
}

const WRITTEN_MONTH_TOKEN =
  "(?:jan(?:uar|vier|v)?|j[äa]n(?:uar)?|feb(?:r|ruar|braio)?|f[eé]v(?:r|rier)?|mrz|m[äa]rz|mars|mar(?:zo)?|apr(?:il|ile)?|avr(?:il)?|mai|may|mag(?:gio)?|jun[i]?|juin|giu(?:gno)?|jul[i]?|juil(?:let)?|lug(?:lio)?|aug(?:ust)?|ao[uû]t|ago(?:sto)?|sep(?:t|tember|tembre)?|sett(?:embre)?|okt(?:ober)?|oct(?:obre)?|ott(?:obre)?|nov(?:ember|embre)?|dez(?:ember)?|d[eé]c(?:embre)?|dic(?:embre)?)";
const WRITTEN_MONTH_DATE_RE = new RegExp(
  `(?:\\d{1,2}|\\d\\s+\\d)\\s*\\.?\\s*${WRITTEN_MONTH_TOKEN}\\.?\\s*(?:\\d{4}|\\d{2})(?![\\d])`,
  "i",
);
const DATE_TOKEN_RE = new RegExp(
  `${WRITTEN_MONTH_DATE_RE.source}|\\d{1,2}[./]\\d{1,2}[./]\\d{2,4}|\\?\\.[01]?\\d\\.\\d{4}|(?<![\\d.])\\b(?:19|20)\\d{2}\\b(?![\\d.])`,
  "i",
);
const DOSE_TOKEN_RE = /\b(1re\s*dose|2e\s*dose|3e\s*dose|1a\s*dose|2a\s*dose|3a\s*dose|[12]\/[23]|rappel|richiamo|auffrischung|booster|2x)\b/i;

function normalizeOcrDateTokens(text: string): string {
  // Collapse OCR space inside 2-digit day before a written month (e.g., "0 3. FEB. 1997" -> "03. FEB. 1997")
  const monthFixed = text.replace(
    new RegExp(`(^|\\s)([\\doO])\\s+([\\doO])(\\s*\\.?\\s*${WRITTEN_MONTH_TOKEN}\\.?\\s*(?:\\d{4}|\\d{2}))`, "gi"),
    (_, lead: string, d1: string, d2: string, rest: string) =>
      `${lead}${d1.replace(/[oO]/g, "0")}${d2.replace(/[oO]/g, "0")}${rest}`,
  );
  // Restore faint dot before a complete 4-digit year (e.g. "14.04 2014" -> "14.04.2014")
  const dotFixed = monthFixed.replace(
    /(^|\s)(\d{1,2})([./])(\d{2})\s+((?:19|20)\d{2})(?=\s|$)/g,
    "$1$2$3$4.$5",
  );
  if (/[./]\s*\d\s+\d$/.test(dotFixed) || /[./]\s*\d\s+[./]/.test(dotFixed)) {
    return dotFixed;
  }
  return dotFixed.replace(
    /(^|\s)([\doO?]{1,2}(?:\s+[\doO])?)\s*([./])\s*([\doO]{1,2}(?:\s+[\doO])?)\s*([./])\s*([\doO]{2,4}|[\doO]\s+[\doO]{3})(?!\s+[\doOsS]{1,2}(?:\s|$))(?=\s|$)/g,
    (fullMatch, lead: string, d: string, s1: string, m: string, s2: string, y: string) => {
      const fix = (s: string) => s.replace(/\s+/g, "").replace(/[oO]/g, "0");
      const dy = fix(d);
      const mo = fix(m);
      const yr = fix(y);
      if (dy.length > 2 || mo.length > 2 || (yr.length !== 2 && yr.length !== 4)) {
        return fullMatch;
      }
      return `${lead}${dy}${s1}${mo}${s2}${yr}`;
    },
  );
}

export function normalizeDateRawText(text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const normalized = normalizeOcrDateTokens(trimmed);
  // Do not match a split-year token (e.g. "10.03.2o 2s") as a 2-digit year "10.03.20"
  if (/\d{1,2}[./]\d{1,2}[./]\s*(?:19|2[0o])\s+[\doOsS]{1,2}\b/i.test(normalized)) {
    return normalized;
  }
  const dateMatch = normalized.match(DATE_TOKEN_RE);
  if (!dateMatch) {
    return normalized;
  }
  // Never discard a preceding day/month prefix (numeric or garbled month letters like "02 Jn 1996") to match a bare 4-digit year alone
  if (
    /^(?:19|20)\d{2}$/.test(dateMatch[0]) &&
    (/\d{1,2}[./]\d{1,2}/.test(normalized) ||
      /\d{3,4}[./](?:19|20)\d{2}/.test(normalized) ||
      /(?:^|\s)\d{1,2}\s*[./a-z]/i.test(normalized))
  ) {
    return normalized;
  }
  const doseMatch = normalized.match(DOSE_TOKEN_RE);
  return doseMatch ? `${dateMatch[0]} ${doseMatch[1]}` : dateMatch[0];
}

function extractCleanDateText(boxes: NormBox[]): string | null {
  const joined = joinLines(boxes);
  return joined ? normalizeDateRawText(joined) : null;
}

function cleanProductLines(boxes: NormBox[]): { productRaw: string | null; lot: string | null } {
  // Group into visual lines within the row
  const sorted = [...boxes].sort((a, b) => (Math.abs(a.ncy - b.ncy) < 0.012 ? a.nx0 - b.nx0 : a.ncy - b.ncy));
  const lines: string[] = [];
  let currentY = -1;
  let currentTokens: string[] = [];

  for (const b of sorted) {
    if (currentY < 0 || Math.abs(b.ncy - currentY) < 0.013) {
      currentTokens.push(b.text);
      currentY = currentY < 0 ? b.ncy : (currentY + b.ncy) / 2;
    } else {
      lines.push(currentTokens.join(" "));
      currentTokens = [b.text];
      currentY = b.ncy;
    }
  }
  if (currentTokens.length > 0) {
    lines.push(currentTokens.join(" "));
  }

  let lot: string | null = null;
  const kept: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    // Pure barcode digits
    if (/^\d{8,14}$/.test(trimmed)) continue;

    // Expiry line
    if (/^exp[:.\s]/i.test(trimmed)) continue;

    const lotMatch = trimmed.match(/(?:lot(?:to)?|ch\.?)\s*[:.]?\s*([A-Z0-9-]{4,14})/i);
    if (lotMatch) {
      lot = lotMatch[1];
      if (/^lot(?:to)?[:.\s]/i.test(trimmed)) {
        continue;
      }
    }

    // Remove trailing barcode numbers from merged sticker lines
    const cleanedLine = trimmed.replace(/\b\d{10,14}\b/g, "").replace(/\bEXP\s*[:.]?\s*\d{2}\.\d{4}\b/gi, "").trim();
    if (cleanedLine) {
      kept.push(cleanedLine);
    }
  }

  return {
    productRaw: kept.length > 0 ? kept.join(" ").replace(/\s+/g, " ").trim() : null,
    lot,
  };
}

function toNormBoxesRaw(boxes: OcrBox[], width: number, height: number): NormBox[] {
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  return boxes
    .map((b) => ({
      ...b,
      text: b.text.replace(/\s+/g, " ").trim(),
      nx0: b.x0 / w,
      ny0: b.y0 / h,
      nx1: b.x1 / w,
      ny1: b.y1 / h,
      ncx: (b.x0 + b.x1) / 2 / w,
      ncy: (b.y0 + b.y1) / 2 / h,
    }))
    .filter((b) => Boolean(b.text) && !PUNCT_ONLY_RE.test(b.text));
}

const OFFICIAL_CARD_TEXT_RE =
  /basisimpfungen|vaccinations\s+de\s+base|vaccinazioni\s+di\s+base|pro\s+impfstoff|une\s+ligne\s+par\s+vaccin|una\s+riga\s+per\s+vaccino|wichtige\s+angaben|indications?\s*im(?:port|ort|ot)|indicazioni\s+importanti|varizellendiagnose|maserndiagnose|impfausweis\s*\/\s*vaccination|certificat\s+de\s+vaccination\s*\/\s*vaccination|n[äa]chster\s+impftermin|prochaine\s+vacc|prossima\s+vacc|311\.230|bundesamt\s+f[üu]r\s+gesundheit|confederaziun\s+svizra/i;

const OFFICIAL_CARD_COL_HEADER_RE =
  /^(impfstoff?|mpfstof|pfsto|hande[ls]{1,2}name|handel\s*am|herstell?er|vaccin|nom\s+c[o0]?mmerc\w*|fabricant|datum|date|data|stempel\s*\/?\s*unter\w*|timbre\s*\/?\s*sign\w*)$/i;

const OFFICIAL_CARD_LOT_HEADER_RE = /^(lot-?n[rs]?\.?[:_]*|n°\s*de\s*lot)$/i;

const OFFICIAL_CARD_PERSONAL_ROW_RE =
  /^(?:name|nom|vorname|pr[eé]nom|geburtsdatum|date\s+de\s+naissance|data\s+di\s+nascit|adresse|address|prochaine\s+vacc|n[äa]chster\s+impf)/i;

const OFFICIAL_CARD_BOTTOM_MARKER_RE =
  /wichtige\s+angaben|indications?\s*im(?:port|ort|ot)|indicazioni\s+importanti|impfausweis\s*\/\s*vaccination|certificat\s+de\s+vaccination|varizellendiagnose|maserndiagnose|anonymised|fictional|n[äa]chster\s+impftermin|prochaine\s+vacc|schweizerische\s+eidgenossenschaft/i;

const OFFICIAL_CARD_BRAND_START_RE =
  /^(?:infanrix|prevenar|priorix|proquad|bo[o0]strix|b[co0]strix|td[- ]?pur|revaxis|bexsero|menveo|encepur|fsme[- ]?immun|havrix|twin[rv]ix|spikevax|comi[rmn]aty|shingrix|efluelda|influvac|vaxigrip|fluad|pneumovax|arexvy|gardasil|menjugate)/i;

const OFFICIAL_CARD_X_TICK_RE = /^[xX×*+KTY0-9/\\|_-]{1,3}$/;
const OFFICIAL_CARD_TRAILING_X_RE = /(?:\s*[xX×*+K]+){1,}$/;

function isOfficialSwissCard(allNorm: NormBox[], side: "left" | "right" | "single"): boolean {
  if (side !== "single") {
    return false;
  }
  const fullText = allNorm.map((b) => b.text).join(" ");
  if (OFFICIAL_CARD_TEXT_RE.test(fullText)) {
    return true;
  }
  const topHeaders = allNorm.filter((b) => b.ny0 <= 0.34);
  const datumBox = topHeaders.find((b) => /^(datum|date|data)$/i.test(b.text));
  const prodHeader = topHeaders.find((b) =>
    /^(impfstoff?|mpfstof|vaccin|hande[ls]{1,2}name|herstell?er|fabricant|lot-?n[rs]?\.?|n°\s*de\s*lot)$/i.test(
      b.text,
    ),
  );
  if (datumBox && prodHeader && prodHeader.nx0 + 0.05 < datumBox.nx0) {
    return true;
  }
  return false;
}

function estimateOfficialCardBounds(allNorm: NormBox[]): {
  cardX0: number;
  cardX1: number;
  tableY0: number;
  tableY1: number;
  isPage1Card: boolean;
} {
  const x0s = allNorm.map((b) => b.nx0).sort((a, b) => a - b);
  const x1s = allNorm.map((b) => b.nx1).sort((a, b) => a - b);
  const cardX0 = Math.max(0, (x0s[Math.min(1, x0s.length - 1)] ?? 0.05) - 0.035);
  const cardX1 = Math.min(1, (x1s[Math.max(0, x1s.length - 2)] ?? 0.95) + 0.045);

  const explicitBottomMarkers = allNorm.filter(
    (b) => b.ny0 >= 0.54 && OFFICIAL_CARD_BOTTOM_MARKER_RE.test(b.text),
  );
  const personalBottomMarkers = allNorm.filter(
    (b) =>
      b.ny0 >= 0.56 &&
      /^(name|nom|vorname|pr[eé]nom|geburtsdatum|date\s+de\s+naissance|adresse)\s*:/i.test(b.text),
  );
  const bottomCutoffs: number[] = [];
  if (explicitBottomMarkers.length > 0) {
    bottomCutoffs.push(Math.min(...explicitBottomMarkers.map((b) => b.ny0)) - 0.008);
  }
  if (personalBottomMarkers.length > 0) {
    // Certificate banner sits ~0.06 above Name:/Nom: on Page 2 when banner OCR was missed
    bottomCutoffs.push(Math.min(...personalBottomMarkers.map((b) => b.ny0)) - 0.068);
  }
  const tableY1 =
    bottomCutoffs.length > 0
      ? Math.max(0.50, Math.min(0.76, Math.min(...bottomCutoffs)))
      : 0.66;

  const topPersonal = allNorm.filter(
    (b) =>
      b.ny0 < 0.16 &&
      /^(name|nom|vorname|pr[eé]nom|geburtsdatum|date\s+de\s+naissance|data\s+di\s+nascit)/i.test(b.text),
  );
  const hasBottomCertificate = allNorm.some(
    (b) => b.ny0 >= 0.55 && /impfausweis|certificat\s+de\s+vaccination|n[äa]chster\s+impftermin|prochaine\s+vacc/i.test(b.text),
  );
  const isPage1Card = topPersonal.length > 0 || !hasBottomCertificate;

  const colHeaders = allNorm.filter(
    (b) => b.ny0 >= 0.12 && b.ny0 <= 0.32 && OFFICIAL_CARD_COL_HEADER_RE.test(b.text),
  );
  let tableY0: number;
  if (colHeaders.length > 0) {
    tableY0 = Math.max(0.11, Math.min(...colHeaders.map((b) => b.ny0)) - 0.006);
  } else if (isPage1Card && topPersonal.length > 0) {
    const topY = Math.min(...topPersonal.map((b) => b.ny0));
    tableY0 = Math.max(0.16, Math.min(0.28, topY + 0.15));
  } else {
    tableY0 = Math.max(0.12, Math.min(0.22, tableY1 - 0.51));
  }

  return { cardX0, cardX1, tableY0, tableY1, isPage1Card };
}

/**
 * Detects an Official Swiss Vaccination Card (BAG 311.230) and returns the pixel bounding box
 * of its vaccination table (below the 60-degree diagonal column headers and above the bottom
 * certificate/notes block) so PaddleOCR can re-detect dense rows cleanly without header/border interference.
 */
export function findOfficialCardTableCrop(
  boxes: OcrBox[],
  width: number,
  height: number,
  side: "left" | "right" | "single" = "single",
): PixelBox | null {
  if (side !== "single" || boxes.length === 0) {
    return null;
  }
  const allNorm = toNormBoxesRaw(boxes, width, height);
  if (!isOfficialSwissCard(allNorm, side)) {
    return null;
  }
  const { cardX0, cardX1, tableY0, tableY1 } = estimateOfficialCardBounds(allNorm);
  const x0 = Math.max(0, Math.floor(cardX0 * width));
  const y0 = Math.max(0, Math.floor(tableY0 * height));
  const x1 = Math.min(width, Math.ceil(cardX1 * width));
  const y1 = Math.min(height, Math.ceil(tableY1 * height));
  if (x1 - x0 < 120 || y1 - y0 < 120) {
    return null;
  }
  return { x0, y0, x1, y1 };
}

function extractOfficialCardBirthDate(
  allNorm: NormBox[],
  width: number,
  height: number,
): { birth_date_raw: string | null; birth_date_box: PixelBox | null } | null {
  const dobLabel = allNorm.find(
    (b) =>
      (b.ny0 < 0.16 || b.ny0 > 0.56) &&
      /(geburtsdatum|naissance|nascit)/i.test(b.text),
  );
  if (!dobLabel) {
    return null;
  }

  const dobDateRe = /\d{1,2}[./]\d{1,2}[./]\d{2,4}|\d{2}\s+\d{2}\s+\d{4}/;
  const inlineMatch = dobLabel.text.match(dobDateRe);
  if (inlineMatch) {
    const labelW = dobLabel.x1 - dobLabel.x0;
    return {
      birth_date_raw: inlineMatch[0],
      birth_date_box: {
        x0: Math.round(dobLabel.x0 + labelW * 0.42),
        y0: Math.round(dobLabel.y0),
        x1: Math.round(dobLabel.x1),
        y1: Math.round(dobLabel.y1),
      },
    };
  }

  const rightBoxes = allNorm.filter(
    (b) =>
      b !== dobLabel &&
      Math.abs(b.ncy - dobLabel.ncy) < 0.026 &&
      b.nx0 >= dobLabel.nx1 - 0.035 &&
      b.nx0 <= dobLabel.nx1 + 0.25 &&
      !/^(?:[xX2□]?\s*[MFW](?:\s+[□]?[MFW])?)$/i.test(b.text),
  );

  if (rightBoxes.length > 0) {
    const joined = joinLines(rightBoxes).replace(/^[:;.\s]+/, "").trim();
    const match = joined.match(dobDateRe);
    return {
      birth_date_raw: match ? match[0] : joined || null,
      birth_date_box: unionBoxes(rightBoxes),
    };
  }

  return {
    birth_date_raw: null,
    birth_date_box: {
      x0: Math.round(Math.min(width - 10, dobLabel.x1 + 2)),
      y0: Math.round(Math.max(0, dobLabel.y0 - 4)),
      x1: Math.round(Math.min(width, dobLabel.x1 + width * 0.18)),
      y1: Math.round(Math.min(height, dobLabel.y1 + 4)),
    },
  };
}

function cleanOfficialDateText(raw: string): string | null {
  const stripped = raw
    .replace(/(\d{2,4})[xX×*+]+(?=\s|$)/g, "$1")
    .replace(OFFICIAL_CARD_TRAILING_X_RE, "")
    .trim();
  return stripped ? normalizeDateRawText(stripped) : null;
}

function parseOfficialCardBoxes(
  allNorm: NormBox[],
  width: number,
  height: number,
): RawPageExtraction {
  const { cardX0, cardX1, tableY0, tableY1 } = estimateOfficialCardBounds(allNorm);
  const cardW = Math.max(0.3, cardX1 - cardX0);
  const w = Math.max(1, width);

  const dobInfo = extractOfficialCardBirthDate(allNorm, width, height);

  const headingBox = allNorm.find(
    (b) =>
      b.ny0 >= 0.07 &&
      b.ny0 <= tableY0 + 0.02 &&
      /(basisimpfungen|vaccinations\s+de\s+base|vaccinazioni\s+di\s+base|andere\s+impfungen|autres\s+vaccinations|altre\s+vaccinazioni)/i.test(
        b.text,
      ),
  );
  const pageHeadingRaw = headingBox?.text ?? null;

  const colHeaders = allNorm.filter(
    (b) => b.ny0 >= tableY0 - 0.02 && b.ny0 <= tableY0 + 0.08 && OFFICIAL_CARD_COL_HEADER_RE.test(b.text),
  );
  const headerBottomY =
    colHeaders.length > 0 ? Math.max(...colHeaders.map((b) => b.ny1)) - 0.004 : tableY0;

  const datumHeader = colHeaders.find((b) => /^(datum|date|data)$/i.test(b.text));
  const stampHeader = colHeaders.find((b) => /^(stempel|timbre)/i.test(b.text));

  const bodyCandidates = allNorm.filter((b) => {
    if (b.ny0 < headerBottomY - 0.003 || b.ny1 > tableY1 + 0.01) {
      return false;
    }
    if (
      OFFICIAL_CARD_COL_HEADER_RE.test(b.text) ||
      OFFICIAL_CARD_BOTTOM_MARKER_RE.test(b.text) ||
      OFFICIAL_CARD_PERSONAL_ROW_RE.test(b.text)
    ) {
      return false;
    }
    if (b.ny0 <= headerBottomY + 0.018 && OFFICIAL_CARD_LOT_HEADER_RE.test(b.text)) {
      return false;
    }
    // Filter diagonal header slash garbage right on the top border
    if (b.ny0 <= headerBottomY + 0.015 && /\/.*\/.*\//.test(b.text)) {
      return false;
    }
    return true;
  });

  // Anchor date column left edge from Datum/Date header or median date box position
  let dateColX0: number;
  if (datumHeader) {
    dateColX0 = Math.max(cardX0 + 0.16 * cardW, datumHeader.nx0 - 0.014);
  } else {
    const dateStarts = bodyCandidates
      .filter(
        (b) =>
          b.nx0 >= cardX0 + 0.16 * cardW &&
          b.nx0 <= cardX0 + 0.38 * cardW &&
          DATE_TOKEN_RE.test(b.text),
      )
      .map((b) => b.nx0)
      .sort((a, b) => a - b);
    dateColX0 =
      dateStarts.length > 0
        ? dateStarts[Math.floor(dateStarts.length / 2)] - 0.012
        : cardX0 + 0.25 * cardW;
  }

  const stampColX0 = stampHeader
    ? Math.max(dateColX0 + 0.25 * cardW, stampHeader.nx0 - 0.05)
    : cardX0 + 0.72 * cardW;
  const dateColX1 = Math.min(dateColX0 + 0.195 * cardW, stampColX0 - 0.12 * cardW);

  const productBoxesAll: NormBox[] = [];
  const dateBoxesAll: NormBox[] = [];
  const stampBoxesAll: NormBox[] = [];

  const MERGED_PROD_DATE_RE = new RegExp(`^(.+?)\\s*(${DATE_TOKEN_RE.source})(?:\\s*[xX×*+K]+)*$`, "i");

  for (const box of bodyCandidates) {
    // Column 4: Stamp / signature
    if (box.ncx >= stampColX0 || box.nx0 >= stampColX0 - 0.01) {
      stampBoxesAll.push(box);
      continue;
    }

    // Column 3: X-tick grid between Date and Stamp — ignore completely
    if (box.nx0 >= dateColX1 - 0.012) {
      continue;
    }

    // Column 2: Date box (possibly merged with trailing X ticks!)
    if (box.nx0 >= dateColX0 - 0.015) {
      if (OFFICIAL_CARD_X_TICK_RE.test(box.text) && !/\d{2}/.test(box.text)) {
        continue;
      }
      const hadTrailingX =
        /(\d{2,4})[xX×*+]+(?=\s|$)/.test(box.text) || OFFICIAL_CARD_TRAILING_X_RE.test(box.text);
      const clampedX1 =
        hadTrailingX || box.nx1 > dateColX1 + 0.025
          ? Math.min(box.x1, Math.round((dateColX1 + 0.008) * w))
          : box.x1;
      const cleanedText = box.text
        .replace(/(\d{2,4})[xX×*+]+(?=\s|$)/g, "$1")
        .replace(OFFICIAL_CARD_TRAILING_X_RE, "")
        .trim();
      if (cleanedText) {
        dateBoxesAll.push({
          ...box,
          text: cleanedText,
          x1: Math.max(box.x0 + 6, clampedX1),
          nx1: Math.max(box.x0 + 6, clampedX1) / w,
          ncx: (box.nx0 + Math.max(box.x0 + 6, clampedX1) / w) / 2,
        });
      }
      continue;
    }

    // Column 1: Product box — check if it merged across into the Date column
    if (box.nx1 > dateColX0 + 0.045) {
      const mergedMatch = box.text.match(MERGED_PROD_DATE_RE);
      if (mergedMatch && mergedMatch[1].trim() && mergedMatch[2].trim()) {
        const prodEndX = Math.max(box.x0 + 6, Math.round((dateColX0 - 0.004) * w));
        const dateStartX = Math.min(box.x1 - 6, Math.round((dateColX0 + 0.002) * w));
        const dateEndX = Math.min(box.x1, Math.round((dateColX1 + 0.008) * w));
        productBoxesAll.push({
          ...box,
          text: mergedMatch[1].trim(),
          x1: prodEndX,
          nx1: prodEndX / w,
          ncx: (box.nx0 + prodEndX / w) / 2,
        });
        dateBoxesAll.push({
          ...box,
          text: mergedMatch[2].trim(),
          x0: dateStartX,
          x1: Math.max(dateStartX + 6, dateEndX),
          nx0: dateStartX / w,
          nx1: Math.max(dateStartX + 6, dateEndX) / w,
          ncx: (dateStartX / w + Math.max(dateStartX + 6, dateEndX) / w) / 2,
        });
        continue;
      }
      // Even when merged text is garbled (e.g. sticker + rubber stamp across vertical border),
      // split geometrically at dateColX0 so Stage 2 receives the exact single-line date cell crop.
      if (box.nx1 > dateColX0 + 0.065) {
        const prodEndX = Math.max(box.x0 + 6, Math.round((dateColX0 - 0.004) * w));
        const dateStartX = Math.min(box.x1 - 6, Math.round((dateColX0 + 0.002) * w));
        const dateEndX = Math.min(box.x1, Math.round((dateColX1 + 0.008) * w));
        productBoxesAll.push({
          ...box,
          x1: prodEndX,
          nx1: prodEndX / w,
          ncx: (box.nx0 + prodEndX / w) / 2,
        });
        dateBoxesAll.push({
          ...box,
          text: "",
          x0: dateStartX,
          x1: Math.max(dateStartX + 6, dateEndX),
          nx0: dateStartX / w,
          nx1: Math.max(dateStartX + 6, dateEndX) / w,
          ncx: (dateStartX / w + Math.max(dateStartX + 6, dateEndX) / w) / 2,
        });
        continue;
      }
    }

    productBoxesAll.push(box);
  }

  // Group product boxes into per-row clusters (tight vertical limits for BAG 311.230 rows)
  const sortedProducts = [...productBoxesAll].sort((a, b) => a.ncy - b.ncy || a.nx0 - b.nx0);
  interface CardRowCluster {
    minY: number;
    maxY: number;
    productBoxes: NormBox[];
    dateBoxes: NormBox[];
    stampBoxes: NormBox[];
  }
  const clusters: CardRowCluster[] = [];

  for (const box of sortedProducts) {
    const last = clusters[clusters.length - 1];
    const startsNewBrand =
      OFFICIAL_CARD_BRAND_START_RE.test(box.text) &&
      last !== undefined &&
      last.productBoxes.some((pb) => OFFICIAL_CARD_BRAND_START_RE.test(pb.text));
    const overlapsVertically = last !== undefined && box.ny0 < last.maxY;
    if (
      last &&
      !startsNewBrand &&
      ((box.ny0 - last.maxY < 0.008 && box.ny1 - last.minY < 0.036 && box.ny0 - last.minY < 0.024) ||
        (overlapsVertically && box.ny1 - last.minY < 0.044))
    ) {
      last.productBoxes.push(box);
      last.minY = Math.min(last.minY, box.ny0);
      last.maxY = Math.max(last.maxY, box.ny1);
    } else {
      clusters.push({
        minY: box.ny0,
        maxY: box.ny1,
        productBoxes: [box],
        dateBoxes: [],
        stampBoxes: [],
      });
    }
  }

  // Assign each date box to its closest overlapping product cluster (or create a date-only row)
  const sortedDates = [...dateBoxesAll].sort((a, b) => a.ncy - b.ncy);
  for (const dBox of sortedDates) {
    let bestCluster: CardRowCluster | null = null;
    let bestDist = Infinity;
    for (const c of clusters) {
      const center = (c.minY + c.maxY) / 2;
      const dist = Math.abs(dBox.ncy - center);
      if (dist < bestDist) {
        bestDist = dist;
        bestCluster = c;
      }
    }
    if (bestCluster && bestDist <= 0.022) {
      bestCluster.dateBoxes.push(dBox);
      bestCluster.minY = Math.min(bestCluster.minY, dBox.ny0);
      bestCluster.maxY = Math.max(bestCluster.maxY, dBox.ny1);
    } else {
      clusters.push({
        minY: dBox.ny0,
        maxY: dBox.ny1,
        productBoxes: [],
        dateBoxes: [dBox],
        stampBoxes: [],
      });
    }
  }

  clusters.sort((a, b) => a.minY - b.minY);

  // Attach column 4 stamps/signatures to the closest row cluster
  for (const stamp of stampBoxesAll) {
    let bestCluster: CardRowCluster | null = null;
    let bestDist = Infinity;
    for (const c of clusters) {
      const center = (c.minY + c.maxY) / 2;
      const dist = Math.abs(stamp.ncy - center);
      if (dist < bestDist) {
        bestDist = dist;
        bestCluster = c;
      }
    }
    if (bestCluster && bestDist <= 0.028) {
      bestCluster.stampBoxes.push(stamp);
    }
  }

  const rows: RawRow[] = [];
  for (const cluster of clusters) {
    const { productRaw, lot } = cleanProductLines(cluster.productBoxes);
    const stampBoxes = cluster.stampBoxes;
    const stampText = joinLines(stampBoxes);
    const totalStampWords = stampBoxes.reduce(
      (sum, b) => sum + b.text.split(/\s+/).filter(Boolean).length,
      0,
    );
    const hasStamp =
      stampBoxes.length >= 2 ||
      totalStampWords >= 3 ||
      (stampText.length > 0 && STAMP_KEYWORDS_RE.test(stampText));
    const hasSignature = !hasStamp && stampText.length > 0;

    // Drop degenerate top-edge mangled header ghosts (e.g. garbled "Hersteller / Datum" when
    // no vaccine, no valid date, and no stamp are present right at the table top border).
    if (cluster.maxY <= headerBottomY + 0.036 && !hasStamp) {
      const hasKnownVaccine = classifyVaccine(productRaw).vaccine !== "unknown";
      const hasValidDate = cluster.dateBoxes.some(
        (db) => parseSwissDate(cleanOfficialDateText(db.text)).date !== null,
      );
      if (!hasKnownVaccine && !hasValidDate) {
        continue;
      }
    }

    let productBox = unionBoxes(cluster.productBoxes);
    const productLineBoxes = cluster.productBoxes
      .filter((b) => !/^\d{8,14}$/.test(b.text) && !/^exp[:.\s]/i.test(b.text) && !/^lot(?:to)?[:.\s]/i.test(b.text))
      .map((b) => ({
        x0: Math.round(b.x0),
        y0: Math.round(b.y0),
        x1: Math.round(b.x1),
        y1: Math.round(b.y1),
      }));

    const isDegenerateProd =
      !productBox ||
      productBox.x1 - productBox.x0 < width * 0.045 ||
      (productRaw !== null && productRaw.replace(/[^a-z0-9]/gi, "").length <= 2);
    if (isDegenerateProd && cluster.dateBoxes.length > 0) {
      const topDateY = Math.min(...cluster.dateBoxes.map((b) => b.y0));
      const prodHeader = allNorm.find(
        (b) =>
          b.ny0 >= tableY0 - 0.04 &&
          b.ny0 <= headerBottomY + 0.01 &&
          b.nx0 < dateColX0 &&
          /^(impfstoff|vaccin|vaccino|handelsname|nom\s+commerc|nome\s+commerc)/i.test(b.text.trim()),
      );
      const prodStart = prodHeader
        ? Math.max(cardX0 + 0.01 * cardW, prodHeader.nx0 - 0.004)
        : cardX0 + 0.01 * cardW;
      const prodWidth = Math.max(0.08, dateColX0 - prodStart);
      // Target the upper-left brand-name line of the Official Card cell (avoids right-side sticker barcode)
      const topBrandBox: PixelBox = {
        x0: Math.round(prodStart * width),
        y0: Math.max(0, Math.round(topDateY - 0.011 * height)),
        x1: Math.round((prodStart + prodWidth * 0.60) * width),
        y1: Math.min(height, Math.round(topDateY + 0.009 * height)),
      };
      productBox = topBrandBox;
      productLineBoxes.length = 0;
      productLineBoxes.push(topBrandBox);
    }

    const rowBox = unionBoxes([...cluster.productBoxes, ...cluster.dateBoxes, ...stampBoxes]);
    const stampX0 = Math.round(Math.min(0.95, stampColX0) * width);
    const stampX1 = Math.round(Math.min(0.98, cardX1) * width);
    const rowCy = Math.round(((cluster.minY + cluster.maxY) / 2) * height);
    const halfH = Math.max(Math.round(0.018 * height), Math.round(((cluster.maxY - cluster.minY) * height) / 2));
    const stampBox: PixelBox | null =
      stampX1 > stampX0 + 8 && Math.min(height, rowCy + halfH) > Math.max(0, rowCy - halfH) + 8
        ? { x0: stampX0, y0: Math.max(0, rowCy - halfH), x1: stampX1, y1: Math.min(height, rowCy + halfH) }
        : null;

    // Group date boxes into distinct stacked visual lines (handles 2 doses written in one cell!)
    const sortedClusterDates = [...cluster.dateBoxes].sort((a, b) => a.ncy - b.ncy || a.nx0 - b.nx0);
    const dateGroups: NormBox[][] = [];
    for (const db of sortedClusterDates) {
      const prevGroup = dateGroups[dateGroups.length - 1];
      if (prevGroup && Math.abs(db.ncy - prevGroup[0].ncy) < 0.009) {
        prevGroup.push(db);
      } else {
        dateGroups.push([db]);
      }
    }

    if (dateGroups.length === 0) {
      if (!productRaw || PUNCT_ONLY_RE.test(productRaw)) {
        continue;
      }
      const fallbackDateBox: PixelBox = {
        x0: Math.round(dateColX0 * width),
        y0: Math.round(cluster.minY * height),
        x1: Math.round(dateColX1 * width),
        y1: Math.round(cluster.maxY * height),
      };
      rows.push({
        row: rows.length + 1,
        date_raw: null,
        product_raw: productRaw,
        lot,
        has_stamp: hasStamp,
        has_signature: hasSignature,
        date_box: fallbackDateBox,
        product_box: productBox,
        product_line_boxes: productLineBoxes,
        row_box: rowBox,
        stamp_box: stampBox,
      });
      continue;
    }

    for (const dGroup of dateGroups) {
      const dateRaw = cleanOfficialDateText(joinLines(dGroup));
      if ((!dateRaw || PUNCT_ONLY_RE.test(dateRaw)) && (!productRaw || PUNCT_ONLY_RE.test(productRaw))) {
        continue;
      }
      rows.push({
        row: rows.length + 1,
        date_raw: dateRaw,
        product_raw: productRaw,
        lot,
        has_stamp: hasStamp,
        has_signature: hasSignature,
        date_box: unionBoxes(dGroup),
        product_box: productBox,
        product_line_boxes: productLineBoxes,
        row_box: rowBox,
        stamp_box: stampBox,
      });
    }
  }

  return {
    is_page1: false,
    page1: dobInfo
      ? {
          birth_date_raw: dobInfo.birth_date_raw,
          allergies_raw: null,
          remarks_raw: null,
          birth_date_box: dobInfo.birth_date_box,
        }
      : null,
    page_heading_raw: pageHeadingRaw,
    rows,
  };
}

/**
 * Converts OCR word/region bounding boxes for one booklet half-page into a RawPageExtraction.
 */
export function parseOcrBoxesToPage(
  boxes: OcrBox[],
  width: number,
  height: number,
  side: "left" | "right" | "single" = "single",
): RawPageExtraction {
  const allNorm = toNormBoxesRaw(boxes, width, height);
  if (isOfficialSwissCard(allNorm, side)) {
    return parseOfficialCardBoxes(allNorm, width, height);
  }

  const norm = normalizeBoxes(boxes, width, height);
  const fullTextLower = norm.map((b) => b.text.toLowerCase()).join(" ");

  const looksLikeTable =
    fullTextLower.includes("impfstoff") ||
    fullTextLower.includes("handelsname") ||
    fullTextLower.includes("nom commercial") ||
    fullTextLower.includes("vaccino") ||
    fullTextLower.includes("nome commerciale") ||
    fullTextLower.includes("stempel") ||
    fullTextLower.includes("timbre") ||
    fullTextLower.includes("timbro") ||
    fullTextLower.includes("firma");

  const looksLikePage1 =
    !looksLikeTable &&
    (fullTextLower.includes("persönliche angaben") ||
      fullTextLower.includes("données personnelles") ||
      fullTextLower.includes("dati personali") ||
      fullTextLower.includes("geburtsdatum") ||
      fullTextLower.includes("date de naissance") ||
      fullTextLower.includes("data di nascita") ||
      fullTextLower.includes("impfausweis") ||
      fullTextLower.includes("certificato di vaccinazione"));

  if (looksLikePage1) {
    return parsePage1Boxes(norm, width, height);
  }

  // Locate table column header row and column split X coordinates
  const headerCandidates = norm.filter(
    (b) => b.ny0 >= 0.07 && b.ny0 <= 0.23 && isHeaderText(b.text),
  );
  const headerY = headerCandidates.length > 0
    ? Math.max(...headerCandidates.map((b) => b.ny1))
    : 0.17;

  const defaultCol2 = side === "left" ? 0.28 : side === "right" ? 0.175 : 0.235;
  const defaultCol3 = side === "left" ? 0.625 : side === "right" ? 0.515 : 0.60;
  const col2Header = headerCandidates.find((b) =>
    /^(impfstoff?|vaccino?|hande[ls]{1,2}name|nom\s+commercial|nome\s+commerciale)/i.test(b.text),
  );
  const col3Header = headerCandidates.find((b) =>
    /^(stempel|timbre|timbro|unterschrift|signature|firma)/i.test(b.text),
  );
  const col2X = col2Header ? Math.max(0.14, col2Header.nx0 - 0.015) : defaultCol2;
  const col3X = col3Header ? Math.max(col2X + 0.2, col3Header.nx0 - 0.015) : defaultCol3;

  const headingBoxes = norm.filter((b) => b.ny0 >= 0.03 && b.ny1 <= headerY - 0.012);
  let pageHeadingRaw: string | null = null;
  if (headingBoxes.length > 0) {
    const minY = Math.min(...headingBoxes.map((b) => b.ny0));
    const topLineBoxes = headingBoxes.filter((b) => b.ny0 <= minY + 0.035);
    pageHeadingRaw = joinLines(topLineBoxes) || null;
  }

  const rawBodyBoxes = norm.filter(
    (b) => b.ny0 > headerY - 0.015 && !isHeaderText(b.text),
  );
  const splitBoxes: NormBox[] = [];
  const MERGED_DATE_PROD_RE = new RegExp(`^(${DATE_TOKEN_RE.source})\\s+(.+)$`);
  const w = Math.max(1, width);
  for (const box of rawBodyBoxes) {
    if (box.nx0 < col2X && box.nx1 > col2X + 0.08) {
      const mergedMatch = box.text.match(MERGED_DATE_PROD_RE);
      if (mergedMatch && mergedMatch[2].trim()) {
        const dateEndX = Math.min(box.x1, Math.round(Math.max(0.05, col2X - 0.02) * w));
        const prodStartX = Math.max(box.x0, Math.round((col2X + 0.02) * w));
        if (dateEndX > box.x0 && box.x1 > prodStartX) {
          const dateNx1 = dateEndX / w;
          const prodNx0 = prodStartX / w;
          splitBoxes.push({
            ...box,
            text: mergedMatch[1],
            x1: dateEndX,
            nx1: dateNx1,
            ncx: (box.nx0 + dateNx1) / 2,
          });
          splitBoxes.push({
            ...box,
            text: mergedMatch[2].trim(),
            x0: prodStartX,
            nx0: prodNx0,
            ncx: (prodNx0 + box.nx1) / 2,
          });
          continue;
        }
      }
    }
    splitBoxes.push(box);
  }

  // Cluster column 1+2 (date + product) into rows first so angled column 3 stamps never merge adjacent rows.
  const col12Boxes = splitBoxes.filter((b) => b.ncx < col3X && b.ny0 > headerY + 0.002);
  const col3Boxes = splitBoxes.filter((b) => b.ncx >= col3X);
  if (col12Boxes.length === 0) {
    return { is_page1: false, page_heading_raw: pageHeadingRaw, rows: [] };
  }

  const sortedByY = [...col12Boxes].sort((a, b) => a.ncy - b.ncy);
  const clusters: { minY: number; maxY: number; boxes: NormBox[]; stampBoxes: NormBox[] }[] = [];

  for (const box of sortedByY) {
    const last = clusters[clusters.length - 1];
    if (
      last &&
      box.ny0 - last.maxY < 0.017 &&
      box.ny1 - last.minY < 0.084
    ) {
      last.boxes.push(box);
      last.minY = Math.min(last.minY, box.ny0);
      last.maxY = Math.max(last.maxY, box.ny1);
    } else {
      clusters.push({ minY: box.ny0, maxY: box.ny1, boxes: [box], stampBoxes: [] });
    }
  }

  // Attach column 3 stamps/signatures to the closest overlapping or nearby row cluster.
  for (const stamp of col3Boxes) {
    let bestCluster: (typeof clusters)[number] | null = null;
    let bestDist = Infinity;
    for (const c of clusters) {
      const center = (c.minY + c.maxY) / 2;
      const dist = Math.abs(stamp.ncy - center);
      if (dist < bestDist) {
        bestDist = dist;
        bestCluster = c;
      }
    }
    if (bestCluster && bestDist <= 0.055) {
      bestCluster.stampBoxes.push(stamp);
    }
  }

  const rows: RawRow[] = [];
  for (const cluster of clusters) {
    const dateBoxes = cluster.boxes.filter((b) => b.ncx < col2X);
    const productBoxes = cluster.boxes.filter((b) => b.ncx >= col2X);
    const stampBoxes = cluster.stampBoxes;

    const dateRaw = extractCleanDateText(dateBoxes);
    const { productRaw, lot } = cleanProductLines(productBoxes);
    if ((!dateRaw || PUNCT_ONLY_RE.test(dateRaw)) && (!productRaw || PUNCT_ONLY_RE.test(productRaw))) {
      continue;
    }

    const stampText = joinLines(stampBoxes);
    const totalStampWords = stampBoxes.reduce(
      (sum, b) => sum + b.text.split(/\s+/).filter(Boolean).length,
      0,
    );
    const hasStamp =
      stampBoxes.length >= 3 ||
      totalStampWords >= 3 ||
      (stampText.length > 0 && STAMP_KEYWORDS_RE.test(stampText));
    const hasSignature = !hasStamp && stampText.length > 0;

    const productBox = unionBoxes(productBoxes);
    const productLineBoxes = productBoxes
      .filter((b) => !/^\d{8,14}$/.test(b.text) && !/^exp[:.\s]/i.test(b.text) && !/^lot(?:to)?[:.\s]/i.test(b.text))
      .map((b) => ({
        x0: Math.round(b.x0),
        y0: Math.round(b.y0),
        x1: Math.round(b.x1),
        y1: Math.round(b.y1),
      }));
    let dateBox = unionBoxes(dateBoxes);
    if (!dateBox && productBoxes.length > 0) {
      const col1Start = side === "left" ? 0.15 : 0.04;
      dateBox = {
        x0: Math.round(col1Start * width),
        y0: Math.round(cluster.minY * height),
        x1: Math.round(col2X * width),
        y1: Math.round(cluster.maxY * height),
      };
    }
    const rowBox = unionBoxes([...cluster.boxes, ...stampBoxes]);

    const stampX0 = Math.round(Math.min(0.95, col3X + 0.015) * width);
    const maxRight = side === "left" ? 0.94 : side === "right" ? 0.85 : 0.95;
    const stampX1 = Math.round(Math.min(col3X + 0.32, maxRight) * width);
    const rowCy = Math.round(((cluster.minY + cluster.maxY) / 2) * height);
    const halfH = Math.max(Math.round(0.036 * height), Math.round(((cluster.maxY - cluster.minY) * height) / 2));
    const stampY0 = Math.max(0, rowCy - halfH);
    const stampY1 = Math.min(height, rowCy + halfH);
    const stampBox: PixelBox | null =
      stampX1 > stampX0 + 8 && stampY1 > stampY0 + 8
        ? { x0: stampX0, y0: stampY0, x1: stampX1, y1: stampY1 }
        : null;

    rows.push({
      row: rows.length + 1,
      date_raw: dateRaw,
      product_raw: productRaw,
      lot,
      has_stamp: hasStamp,
      has_signature: hasSignature,
      date_box: dateBox,
      product_box: productBox,
      product_line_boxes: productLineBoxes,
      row_box: rowBox,
      stamp_box: stampBox,
    });
  }

  return {
    is_page1: false,
    page_heading_raw: pageHeadingRaw,
    rows,
  };
}

function medianNumber(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

/**
 * Finds horizontal row bands formed by low-confidence Stage-1 detections (below minimumConfidence)
 * that sit cleanly between already-parsed rows inside the table area. Prevents creased or faded
 * rows from vanishing silently without a recovery pass or pharmacist review flag.
 */
export function findOrphanLowConfRowBands(
  lowConfBoxes: ReadonlyArray<OcrBox>,
  existingRows: ReadonlyArray<RawRow>,
  width: number,
  height: number,
  tableCrop?: PixelBox | null,
): OrphanLowConfBand[] {
  if (lowConfBoxes.length === 0 || existingRows.length < 2 || width <= 0 || height <= 0) {
    return [];
  }

  const rowRanges: Array<{ y0: number; y1: number }> = [];
  for (const row of existingRows) {
    const box =
      row.row_box ??
      unionBoxes([row.date_box, row.product_box].filter((b): b is PixelBox => Boolean(b)));
    if (box) {
      rowRanges.push({ y0: box.y0, y1: box.y1 });
    }
  }
  if (rowRanges.length < 2) {
    return [];
  }

  const tableTopY = Math.min(...rowRanges.map((r) => r.y0));
  const tableBottomY = Math.max(...rowRanges.map((r) => r.y1));

  const orphans = lowConfBoxes.filter((b) => {
    const trimmed = b.text.trim();
    if (!trimmed || PUNCT_ONLY_RE.test(trimmed)) return false;
    if (isHeaderText(trimmed)) return false;
    const ny0 = b.y0 / height;
    const nx0 = b.x0 / width;
    const nx1 = b.x1 / width;
    if (isFooterBox({ text: trimmed, ny0, nx0, nx1 })) return false;

    const cx = (b.x0 + b.x1) / 2;
    const cy = (b.y0 + b.y1) / 2;
    if (tableCrop && (cx < tableCrop.x0 || cx > tableCrop.x1 || cy < tableCrop.y0 || cy > tableCrop.y1)) {
      return false;
    }
    if (cy <= tableTopY || cy >= tableBottomY) {
      return false;
    }
    if (rowRanges.some((r) => cy >= r.y0 - 4 && cy <= r.y1 + 4)) {
      return false;
    }
    return true;
  });

  if (orphans.length === 0) {
    return [];
  }

  const sorted = [...orphans].sort((a, b) => (a.y0 + a.y1) / 2 - (b.y0 + b.y1) / 2 || a.x0 - b.x0);
  const yTol = Math.max(14, height * 0.018);
  const rawBands: OcrBox[][] = [];
  for (const box of sorted) {
    const cy = (box.y0 + box.y1) / 2;
    const last = rawBands[rawBands.length - 1];
    if (last) {
      const lastCy = last.reduce((s, x) => s + (x.y0 + x.y1) / 2, 0) / last.length;
      if (Math.abs(cy - lastCy) <= yTol) {
        last.push(box);
        continue;
      }
    }
    rawBands.push([box]);
  }

  const bands: OrphanLowConfBand[] = [];
  for (const group of rawBands) {
    const box = unionBoxes(group);
    if (!box) continue;
    // Require real text content in the date/product half of the page (>= 4 alnum chars)
    // so stamp-column smudges (even paired with a 1-char speck) never trigger a false-positive row.
    const leftHalfAlnum = group
      .filter((b) => b.x0 / width < 0.55)
      .reduce((sum, b) => sum + b.text.replace(/[^a-z0-9]/gi, "").length, 0);
    if (leftHalfAlnum < 4) continue;

    const alnumCount = group.reduce((sum, b) => sum + b.text.replace(/[^a-z0-9]/gi, "").length, 0);
    const spanW = box.x1 - box.x0;
    const looksLikeRow =
      alnumCount >= 5 &&
      ((group.length >= 2 && spanW >= width * 0.12) ||
        (group.length === 1 && spanW >= width * 0.08 && box.x0 / width < 0.55));
    if (!looksLikeRow) continue;

    // Reject if the combined band substantially overlaps an existing row vertically.
    const bandH = Math.max(1, box.y1 - box.y0);
    const overlapsExisting = rowRanges.some((r) => {
      const overlap = Math.min(box.y1, r.y1) - Math.max(box.y0, r.y0);
      return overlap > bandH * 0.4;
    });
    if (overlapsExisting) continue;

    bands.push({ ...box, boxes: group });
  }

  return bands;
}

/**
 * Builds a RawRow for a detected low-confidence orphan band, incorporating any boxes recovered
 * from a zoomed Stage-1 band re-run (or emitting a flagged unreadable-row safety-net placeholder).
 */
export function buildRecoveredBandRow(
  band: OrphanLowConfBand,
  recoveredBoxes: ReadonlyArray<OcrBox>,
  existingRows: ReadonlyArray<RawRow>,
  width: number,
  height: number,
  isOfficialCard: boolean,
): RawRow {
  const dateX0 = medianNumber(existingRows.map((r) => r.date_box?.x0).filter((v): v is number => v != null));
  const dateX1 = medianNumber(existingRows.map((r) => r.date_box?.x1).filter((v): v is number => v != null));
  const prodX0 = medianNumber(existingRows.map((r) => r.product_box?.x0).filter((v): v is number => v != null));
  const prodX1 = medianNumber(existingRows.map((r) => r.product_box?.x1).filter((v): v is number => v != null));
  const stampX0 = medianNumber(existingRows.map((r) => r.stamp_box?.x0).filter((v): v is number => v != null));
  const stampX1 = medianNumber(existingRows.map((r) => r.stamp_box?.x1).filter((v): v is number => v != null));

  const bandYTol = Math.max(10, Math.round(height * 0.008));
  const inBand = recoveredBoxes.filter((b) => {
    const trimmed = b.text.trim();
    if (!trimmed || PUNCT_ONLY_RE.test(trimmed)) return false;
    const cy = (b.y0 + b.y1) / 2;
    return cy >= band.y0 - bandYTol && cy <= band.y1 + bandYTol;
  });

  const w = Math.max(1, width);
  const h = Math.max(1, height);
  const toNorm = (b: OcrBox): NormBox => ({
    ...b,
    text: b.text.replace(/\s+/g, " ").trim(),
    nx0: b.x0 / w,
    ny0: b.y0 / h,
    nx1: b.x1 / w,
    ny1: b.y1 / h,
    ncx: (b.x0 + b.x1) / (2 * w),
    ncy: (b.y0 + b.y1) / (2 * h),
  });

  const prodBoxes: NormBox[] = [];
  const dateBoxes: NormBox[] = [];
  const stampBoxes: NormBox[] = [];

  for (const rawBox of inBand) {
    const nb = toNorm(rawBox);
    const cx = (rawBox.x0 + rawBox.x1) / 2;
    if (stampX0 != null && (cx >= stampX0 - width * 0.02 || rawBox.x0 >= stampX0 - width * 0.015)) {
      stampBoxes.push(nb);
      continue;
    }
    if (dateX0 != null && dateX1 != null && prodX0 != null && prodX1 != null) {
      // Skip Official Card X-tick grid between date and stamp columns
      if (isOfficialCard && stampX0 != null && dateX1 < stampX0 && rawBox.x0 >= dateX1 + width * 0.015 && cx < stampX0 - width * 0.02) {
        continue;
      }
      const dateCenter = (dateX0 + dateX1) / 2;
      const prodCenter = (prodX0 + prodX1) / 2;
      if (Math.abs(cx - dateCenter) <= Math.abs(cx - prodCenter)) {
        dateBoxes.push(nb);
      } else {
        prodBoxes.push(nb);
      }
    } else if (DATE_TOKEN_RE.test(nb.text)) {
      dateBoxes.push(nb);
    } else {
      prodBoxes.push(nb);
    }
  }

  const { productRaw: candidateProductRaw, lot } = cleanProductLines(prodBoxes);
  const rawDateJoined = dateBoxes.length > 0 ? joinLines(dateBoxes) : null;
  const candidateDateRaw = rawDateJoined
    ? (isOfficialCard ? cleanOfficialDateText(rawDateJoined) : extractCleanDateText(dateBoxes))
    : null;

  // Never trust a low-confidence zoomed-band Stage-1 read unverified: require >= 0.75 confidence
  // to accept text directly; otherwise leave null while preserving the tight cell box so Stage 2
  // must verify it through strict thresholds (or keep the row flagged low-confidence).
  const RECOVERED_DIRECT_MIN_CONF = 0.75;
  const prodConfOk =
    prodBoxes.length > 0 &&
    prodBoxes.every((b) => (b.confidence ?? 1) >= RECOVERED_DIRECT_MIN_CONF);
  const prodCls = classifyVaccine(candidateProductRaw);
  const productRaw =
    prodConfOk && prodCls.vaccine !== "unknown" && !prodCls.fuzzy ? candidateProductRaw : null;

  const dateConfOk =
    dateBoxes.length > 0 &&
    dateBoxes.every((b) => (b.confidence ?? 1) >= RECOVERED_DIRECT_MIN_CONF);
  const dateRaw = dateConfOk ? candidateDateRaw : null;

  const stampText = joinLines(stampBoxes);
  const totalStampWords = stampBoxes.reduce((sum, b) => sum + b.text.split(/\s+/).filter(Boolean).length, 0);
  const hasStamp =
    stampBoxes.length >= (isOfficialCard ? 2 : 3) ||
    totalStampWords >= 3 ||
    (stampText.length > 0 && STAMP_KEYWORDS_RE.test(stampText));
  const hasSignature = !hasStamp && stampText.length > 0;

  const fallbackDateBox: PixelBox | null =
    dateX0 != null && dateX1 != null && dateX1 > dateX0 + 4
      ? { x0: Math.round(dateX0), y0: band.y0, x1: Math.round(dateX1), y1: band.y1 }
      : null;
  const fallbackProdBox: PixelBox | null =
    prodX0 != null && prodX1 != null && prodX1 > prodX0 + 4
      ? { x0: Math.round(prodX0), y0: band.y0, x1: Math.round(prodX1), y1: band.y1 }
      : null;

  const dateBox = unionBoxes(dateBoxes) ?? fallbackDateBox;
  const productBox = unionBoxes(prodBoxes) ?? fallbackProdBox;
  const productLineBoxes = prodBoxes
    .filter((b) => !/^\d{8,14}$/.test(b.text) && !/^exp[:.\s]/i.test(b.text) && !/^lot(?:to)?[:.\s]/i.test(b.text))
    .map((b) => ({ x0: Math.round(b.x0), y0: Math.round(b.y0), x1: Math.round(b.x1), y1: Math.round(b.y1) }));
  if (productLineBoxes.length === 0 && productBox) {
    productLineBoxes.push(productBox);
  }

  const stampBox: PixelBox | null =
    stampX0 != null && stampX1 != null && stampX1 > stampX0 + 8
      ? {
          x0: Math.round(stampX0),
          y0: Math.max(0, band.y0 - Math.round(height * 0.008)),
          x1: Math.round(stampX1),
          y1: Math.min(height, band.y1 + Math.round(height * 0.008)),
        }
      : null;

  const rowBox = unionBoxes(
    [band, ...inBand, dateBox, productBox, stampBox].filter((b): b is PixelBox => Boolean(b)),
  );

  const recoveredAnyText = Boolean(productRaw || dateRaw);
  return {
    row: existingRows.length + 1,
    date_raw: dateRaw,
    product_raw: productRaw,
    lot,
    has_stamp: hasStamp,
    has_signature: hasSignature,
    is_unclear: !recoveredAnyText,
    unclear_reason: !recoveredAnyText ? "row present but unreadable" : null,
    date_box: dateBox,
    product_box: productBox,
    product_line_boxes: productLineBoxes,
    row_box: rowBox,
    stamp_box: stampBox,
  };
}
