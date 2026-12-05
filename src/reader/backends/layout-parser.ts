import type { PixelBox, RawPageExtraction, RawRow } from "../types";

export interface OcrBox {
  text: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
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
  /^(datum|date|data|impfstoff|handelsname|vaccin|vaccino|nom|nome|commercial|commerciale|lot|lotto|ch\.?-?b\.?|stempel|unterschrift|timbre|timbro|signature|firma|e|\.|\/|-)$/i;
const HEADER_TOKEN_RE =
  /^(datum|date|data|datu|impfstoff?|hande[ls]{1,2}name|handel|ame|vaccin|vaccino|nom|nome|commercial|commerciale|lot|lotto|ch\.?-?[b8]\.?[b8]?|stempel|und|et|e|unterschrift|unte|timbre|timbro|signature|firma|\.|\/|-)$/i;
const HEADER_PHRASE_RE =
  /\b(impfstof[f]?|hande[ls]{1,2}name|vaccino?|nom\s+commercial|nome\s+commerciale|stempel|unterschrift|timbre|timbro|signature|firma)\b/i;
const FOOTER_LINE_RE = /f[il]c[tl]i?onal|start\s*hack|league\s*zurich|not\s*a\s*real|real\s*docu?ment/i;
const FOOTER_WORD_RE = /^(fictional|start|hack|league|zurich|2026|not|a|real|document|\d{1,2})$/i;
const PUNCT_ONLY_RE = /^[\s|—_=.,:;\\/[\]()*+~`"'<>-]+$/;
const STAMP_KEYWORDS_RE =
  /\b(dr\.?|dresse|dres\.?|dott\.?(?:ssa)?|med\.?|fmh|apotheke|pharmacie|farmacia|praxis|cabinet|studio\s+medico|ambulatorio|impfzentrum|reisemedizin|service|sant[eé]|allgemein|kinder|p[eé]diatrie|pediatria|m[eé]decine|medicina|z[üu]rich|bern|lausanne|neuch[âa]tel|brig|visp|lugano|bellinzona|locarno|mendrisio|chiasso|strasse|rue|place|piazza|corso|av\.?)\b|\b[1-9]\d{3}\b/i;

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
    if (yBirth === null && (lower.includes("geburtsdatum") || lower.includes("naissance") || lower.includes("nascita"))) {
      yBirth = b.ncy;
    }
    if (yAllergies === null && (lower.includes("allergien") || lower.includes("allergies") || lower.includes("allergie"))) {
      yAllergies = b.ny1;
    }
    if (yRemarks === null && (lower.includes("bemerkungen") || lower.includes("remarques") || lower.includes("osservazioni"))) {
      yRemarks = b.ny1;
    }
  }

  let birthDateRaw: string | null = null;
  let birthDateBox: PixelBox | null = null;
  if (yBirth !== null) {
    const birthBoxes = boxes.filter(
      (b) => Math.abs(b.ncy - yBirth!) < 0.032 && b.nx0 > 0.25 && !/(geburtsdatum|naissance|nascita|date|\bdata\b)/i.test(b.text),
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
            b.text.toLowerCase().includes("nascita")) &&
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
    const endY = yRemarks !== null ? yRemarks - 0.04 : yAllergies + 0.14;
    const allergyBoxes = boxes.filter(
      (b) => b.ny0 > yAllergies! + 0.008 && b.ny1 < endY && b.nx0 > 0.04 && !/allergi/i.test(b.text),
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

const DATE_TOKEN_RE = /\d{1,2}[./]\d{1,2}[./]\d{2,4}|\?\.[01]?\d\.\d{4}|(?<![\d.])\b(?:19|20)\d{2}\b(?![\d.])/;
const DOSE_TOKEN_RE = /\b(1re\s*dose|2e\s*dose|3e\s*dose|1a\s*dose|2a\s*dose|3a\s*dose|[12]\/[23]|rappel|richiamo|auffrischung|booster|2x)\b/i;

function normalizeOcrDateTokens(text: string): string {
  if (/[./]\s*\d\s+\d$/.test(text) || /[./]\s*\d\s+[./]/.test(text)) {
    return text;
  }
  return text.replace(
    /(^|\s)([\doO?]{1,2}(?:\s+[\doO])?)\s*([./])\s*([\doO]{1,2}(?:\s+[\doO])?)\s*([./])\s*([\doO]{2,4}|[\doO]\s+[\doO]{3})(?=\s|$)/g,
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
  const dateMatch = normalized.match(DATE_TOKEN_RE);
  if (!dateMatch) {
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

/**
 * Converts OCR word/region bounding boxes for one booklet half-page into a RawPageExtraction.
 */
export function parseOcrBoxesToPage(
  boxes: OcrBox[],
  width: number,
  height: number,
  side: "left" | "right" | "single" = "single",
): RawPageExtraction {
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
