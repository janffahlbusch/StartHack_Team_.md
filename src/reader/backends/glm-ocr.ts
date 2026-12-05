import type { PreparedPage, RawPageExtraction, RawRow } from "../types";
import { assertLoopbackUrl, DEFAULT_OLLAMA_URL } from "./ollama";

export const GLM_OCR_MODEL = "glm-ocr";

const FOOTER_RE = /fictional|start\s*hack|not\s*a\s*real\s*document/i;
const HEADER_LINE_RE = /\b(datum|date)\b.*\b(impfstoff|handelsname|vaccin|stempel|timbre)\b/i;
const DATE_START_RE = /^\s*([?\uFFFD*]+\.[01]?\d\.\d{4}|\d{1,2}[./]\d{1,2}[./]\d{2,4}|(?:19|20)\d{2})(?=\s|$)(.*)$/;
const CITY_AFTER_YEAR_RE = /^(?:19|20)\d{2}\s+(?:neuch[âa]tel|z[üu]rich|bern|lausanne|brig|visp|gen[eè]ve|basel|b[âa]le)/i;
const STAMP_START_RE = /\b(dr\.?|dresse|dres\.?|apotheke|pharmacie|impfzentrum|reisemedizin|gem[a-z]{0,3}inschaftspraxis|breitenrain|cabine[t]?(?:\s+m[eé]dical)?|service\s+de\s+sant[eé]|praxis)\b/i;
const STAMP_KEYWORDS_RE =
  /\b(dr\.?|dresse|dres\.?|med\.?|fmh|apotheke|pharmacie|praxis|cabine[t]?|impfzentrum|reisemedizin|gem[a-z]{0,3}inschaftspraxis|breitenrain|service|sant[eé]|allgemein|kinder|p[eé]diatrie|pediatric|m[eé]decine|z[üu]rich|bern|lausanne|neuch[âa]tel|brig|visp|seyon|riponne|viktoriaplatz|hohlweg|brunner|vuill[eè]me|siegenthaler|jaquier|corth[eé]s?y|imboden|strasse|str\.|rue|place|av\.?|platz)\b|\b[1-9]\d{3}\b/i;
const STAMP_CONTINUATION_RE =
  /\b(fmh|allgemein|innere|kinder|jugendmedizin|p[eé]diatrie|pediatric|m[eé]decine|g[eé]n[eé]rale|[eé]tablissement|secondaire|impf-?\s*und\s*beratungs|str\.?|strasse|rue|place|av\.?|b[eé]thusy)\b|\b[1-9]\d{3}\s+[A-ZÄÖÜÉ]/i;
const DOSE_LINE_RE = /^(1re\s*dose|2e\s*dose|3e\s*dose|[12]\/[23]|rappel|auffrischung|booster|2x|[123]\.)$/i;
const BARE_SIGNATURE_RE = /^(?:[A-Z]\.\s*)?[A-ZÄÖÜ][a-zäöüéèà]{2,14}(?:\s+[A-Z]\.\s*[A-ZÄÖÜ][a-zäöüéèà]+)?$/;

function decodeHtml(text: string): string {
  return text
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&nbsp;/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/[ \t]+/g, " ")
    .trim();
}

function cleanProductCell(lines: string[]): { productRaw: string | null; lot: string | null } {
  let lot: string | null = null;
  const kept: string[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (/^\d{8,14}$/.test(line)) continue;
    if (/^exp\s*[:.\s]/i.test(line)) continue;

    const lotMatch = line.match(/(?:^|\s)(?:lot|ch\.?)\s*[:.]?\s*([A-Z0-9-]{4,14})/i);
    if (lotMatch && !/^\d{10,14}$/.test(lotMatch[1])) {
      lot = lotMatch[1];
      if (/^(?:lot|ch\.?)\s*[:.]?/i.test(line)) {
        continue;
      }
    }

    const stripped = line
      .replace(/\bEXP\s*[:.]?\s*\d{2}[./]\d{2,4}\b/gi, "")
      .replace(/\b\d{10,14}\b/g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (stripped) {
      kept.push(stripped);
    }
  }

  return {
    productRaw: kept.length > 0 ? kept.join(" ").replace(/\s+/g, " ").trim() : null,
    lot,
  };
}

function parseStampCell(stampText: string): { hasStamp: boolean; hasSignature: boolean } {
  const cleaned = stampText.trim();
  if (!cleaned) {
    return { hasStamp: false, hasSignature: false };
  }
  if (STAMP_KEYWORDS_RE.test(cleaned)) {
    return { hasStamp: true, hasSignature: true };
  }
  return { hasStamp: false, hasSignature: true };
}

function parsePage1Text(lines: string[]): RawPageExtraction {
  let birthDateRaw: string | null = null;
  const allergies: string[] = [];
  const remarks: string[] = [];
  let section: "none" | "allergies" | "remarks" = "none";

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (FOOTER_RE.test(line)) continue;

    if (/geburtsdatum|date\s+de\s+naissance|data\s+di\s+nascita/i.test(line)) {
      const m = line.match(/\d{1,2}[./]\d{1,2}[./]\d{2,4}/) ?? lines[i + 1]?.match(/\d{1,2}[./]\d{1,2}[./]\d{2,4}/);
      if (m) birthDateRaw = m[0];
      section = "none";
      continue;
    }

    if (/allergien|allergies|allergie/i.test(line)) {
      section = "allergies";
      const afterColon = line.replace(/^.*allergi[a-z/ ]*[:\-]?\s*/i, "").trim();
      if (afterColon && !/allergi/i.test(afterColon)) {
        allergies.push(afterColon);
      }
      continue;
    }

    if (/bemerkungen|remarques|osservazioni/i.test(line)) {
      section = "remarks";
      const afterColon = line.replace(/^.*(?:bemerkungen|remarques|osservazioni)[a-z/ ]*[:\-]?\s*/i, "").trim();
      if (afterColon) {
        remarks.push(afterColon);
      }
      continue;
    }

    if (section === "allergies") {
      allergies.push(line);
    } else if (section === "remarks") {
      remarks.push(line);
    }
  }

  return {
    is_page1: true,
    page1: {
      birth_date_raw: birthDateRaw,
      allergies_raw: allergies.length > 0 ? allergies.join(" ").trim() : null,
      remarks_raw: remarks.length > 0 ? remarks.join(" ").trim() : null,
    },
    page_heading_raw: null,
    rows: [],
  };
}

function splitStampInline(text: string): { prod: string; stamp: string } {
  const m = text.match(STAMP_START_RE);
  if (!m || m.index === undefined) {
    return { prod: text, stamp: "" };
  }
  return {
    prod: text.slice(0, m.index).trim(),
    stamp: text.slice(m.index).trim(),
  };
}

function parseHtmlTable(text: string): RawPageExtraction {
  const beforeTable = text.split(/<table/i)[0] ?? "";
  const headingLines = beforeTable
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !FOOTER_RE.test(l));
  const pageHeadingRaw = headingLines[0] ?? null;

  const rows: RawRow[] = [];
  const trMatches = text.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi);
  for (const tr of trMatches) {
    const rowHtml = tr[1];
    if (/<th\b/i.test(rowHtml)) continue;
    const cells = Array.from(rowHtml.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)).map((m) =>
      decodeHtml(m[1]),
    );
    if (cells.length === 0) continue;

    const dateCell = cells[0]?.replace(/\n+/g, " ").trim() || null;
    const rawProductLines = (cells[1] ?? "").split(/\n+/).map((l) => l.trim()).filter(Boolean);
    let stampCell = cells.slice(2).join("\n").trim();

    if (dateCell && HEADER_LINE_RE.test(`${dateCell} ${rawProductLines.join(" ")}`)) continue;
    if (!dateCell && rawProductLines.length === 0) continue;

    const productLines: string[] = [];
    if (!stampCell) {
      const stampParts: string[] = [];
      let inInlineStamp = false;
      for (const pl of rawProductLines) {
        const split = splitStampInline(pl);
        if (split.stamp) {
          if (split.prod) productLines.push(split.prod);
          stampParts.push(split.stamp);
          inInlineStamp = true;
        } else if (inInlineStamp && !/^(?:lot|ch\.?|exp)\b/i.test(pl)) {
          stampParts.push(pl);
        } else {
          productLines.push(pl);
        }
      }
      stampCell = stampParts.join(" ").trim();
    } else {
      productLines.push(...rawProductLines);
    }

    const { productRaw, lot } = cleanProductCell(productLines);
    if (!dateCell && !productRaw) continue;

    const { hasStamp, hasSignature } = parseStampCell(stampCell);
    rows.push({
      row: rows.length + 1,
      date_raw: dateCell,
      product_raw: productRaw,
      lot,
      has_stamp: hasStamp,
      has_signature: hasSignature,
    });
  }

  return {
    is_page1: false,
    page_heading_raw: pageHeadingRaw,
    rows,
  };
}

/**
 * Parses GLM-OCR output (HTML table or plain text lines) into a RawPageExtraction.
 */
export function parseGlmOcrOutput(rawText: string): RawPageExtraction {
  const lines = rawText
    .replace(/```[^\n]*\n?/g, "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !FOOTER_RE.test(l) && !/^[1-8]$/.test(l));

  const joinedLower = lines.join(" ").toLowerCase();
  const looksLikeTable =
    /<table/i.test(rawText) ||
    joinedLower.includes("impfstoff") ||
    joinedLower.includes("handelsname") ||
    joinedLower.includes("nom commercial") ||
    joinedLower.includes("stempel") ||
    joinedLower.includes("timbre");

  const looksLikePage1 =
    !looksLikeTable &&
    (joinedLower.includes("persönliche angaben") ||
      joinedLower.includes("données personnelles") ||
      joinedLower.includes("geburtsdatum") ||
      joinedLower.includes("date de naissance"));

  if (looksLikePage1) {
    return parsePage1Text(lines);
  }

  if (/<table/i.test(rawText)) {
    return parseHtmlTable(rawText);
  }

  const headerIdx = lines.findIndex((l) => HEADER_LINE_RE.test(l));
  const headingLines = headerIdx > 0 ? lines.slice(0, headerIdx) : [];
  const pageHeadingRaw = headingLines[0] ?? (!headerIdx && lines[0] && !DATE_START_RE.test(lines[0]) ? lines[0] : null);
  const bodyLines = headerIdx >= 0 ? lines.slice(headerIdx + 1) : lines;

  interface TempRow {
    dateRaw: string;
    doseLabel: string | null;
    productLines: string[];
    stampLines: string[];
    inStampBlock: boolean;
  }

  const grouped: TempRow[] = [];

  for (const line of bodyLines) {
    if (HEADER_LINE_RE.test(line)) continue;
    const current = grouped[grouped.length - 1];
    const isPostalLine = CITY_AFTER_YEAR_RE.test(line) || (Boolean(current?.inStampBlock) && /^(?:19|20)\d{2}\b/.test(line));
    const dateStart = isPostalLine ? null : line.match(DATE_START_RE);
    if (dateStart) {
      const dateRaw = dateStart[1].trim();
      const rest = dateStart[2].trim();
      const { prod, stamp } = splitStampInline(rest);
      grouped.push({
        dateRaw,
        doseLabel: null,
        productLines: prod ? [prod] : [],
        stampLines: stamp ? [stamp] : [],
        inStampBlock: Boolean(stamp),
      });
      continue;
    }

    const prev = grouped[grouped.length - 1];
    if (!prev) continue;

    if (!prev.doseLabel && DOSE_LINE_RE.test(line)) {
      prev.doseLabel = line;
      continue;
    }

    const { prod, stamp } = splitStampInline(line);
    if (stamp) {
      if (prod) prev.productLines.push(prod);
      prev.stampLines.push(stamp);
      prev.inStampBlock = true;
      continue;
    }

    if (prev.inStampBlock && !/^(?:lot|ch\.?|exp)\b/i.test(line)) {
      prev.stampLines.push(line);
      continue;
    }

    if (STAMP_CONTINUATION_RE.test(line) && !/^(?:lot|ch\.?|exp)\b/i.test(line)) {
      prev.stampLines.push(line);
      prev.inStampBlock = true;
      continue;
    }

    // Bare handwritten signature line (no stamp keywords, short proper name after product already seen)
    if (
      prev.productLines.length > 0 &&
      BARE_SIGNATURE_RE.test(line) &&
      !/^(Boostrix|Shingrix|Comirnaty|Spikevax|Encepur|Priorix|Twinrix|Menveo|Gardasil|Bexsero|Efluelda|Vaxigrip|Revaxis|Infanrix|Pneumovax|Tetanus|Td|dT)$/i.test(
        line,
      )
    ) {
      prev.stampLines.push(line);
      continue;
    }

    prev.productLines.push(line);
  }

  const rows: RawRow[] = [];
  for (const item of grouped) {
    const { productRaw, lot } = cleanProductCell(item.productLines);
    if (!item.dateRaw && !productRaw) continue;
    const { hasStamp, hasSignature } = parseStampCell(item.stampLines.join(" "));
    rows.push({
      row: rows.length + 1,
      date_raw: item.dateRaw,
      product_raw: productRaw,
      dose_label: item.doseLabel,
      lot,
      has_stamp: hasStamp,
      has_signature: hasSignature,
    });
  }

  return {
    is_page1: false,
    page_heading_raw: pageHeadingRaw,
    rows,
  };
}

/**
 * Reads booklet pages locally via Ollama GLM-OCR (0.9B document/table OCR model) on loopback.
 */
export async function readPagesWithGlmOcr(
  pages: ReadonlyArray<PreparedPage>,
  opts?: {
    ollamaUrl?: string;
    model?: string;
    onProgress?: (stage: string) => void;
  },
): Promise<RawPageExtraction[]> {
  const base = assertLoopbackUrl(opts?.ollamaUrl ?? DEFAULT_OLLAMA_URL);
  const model = opts?.model ?? GLM_OCR_MODEL;
  const chatUrl = new URL("/api/chat", base);

  const results: RawPageExtraction[] = [];
  for (let i = 0; i < pages.length; i++) {
    const page = pages[i];
    if (page.isBlank) {
      results.push({ is_page1: false, page1: null, page_heading_raw: null, rows: [] });
      continue;
    }

    opts?.onProgress?.(`ollama:${model}:page-${i + 1}/${pages.length}`);
    const prompt = page.pageNumber === 1 ? "Text Recognition:" : "Table Recognition:";

    const res = await fetch(chatUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        stream: false,
        options: {
          temperature: 0,
          num_ctx: 2048,
          num_predict: 900,
        },
        messages: [
          {
            role: "user",
            content: prompt,
            images: [page.base64],
          },
        ],
      }),
    });

    if (!res.ok) {
      const bodyText = await res.text().catch(() => "");
      throw new Error(`Ollama /api/chat failed (${res.status}): ${bodyText}`);
    }

    const payload = (await res.json()) as { message?: { content?: string } };
    results.push(parseGlmOcrOutput(payload.message?.content ?? ""));
  }

  return results;
}
