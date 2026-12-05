import type { RawPageExtraction } from "../types";

export const PAGE_EXTRACTION_JSON_SCHEMA = {
  type: "object",
  properties: {
    is_page1: { type: "boolean" },
    page1: {
      type: ["object", "null"],
      properties: {
        birth_date_raw: { type: ["string", "null"] },
        allergies_raw: { type: ["string", "null"] },
        remarks_raw: { type: ["string", "null"] },
      },
      required: ["birth_date_raw", "allergies_raw", "remarks_raw"],
    },
    page_heading_raw: { type: ["string", "null"] },
    rows: {
      type: "array",
      items: {
        type: "object",
        properties: {
          row: { type: "integer" },
          date_raw: { type: ["string", "null"] },
          product_raw: { type: ["string", "null"] },
          dose_label: { type: ["string", "null"] },
          lot: { type: ["string", "null"] },
          has_stamp: { type: "boolean" },
          has_signature: { type: "boolean" },
          is_handwritten: { type: "boolean" },
          is_unclear: { type: "boolean" },
          unclear_reason: { type: ["string", "null"] },
        },
        required: [
          "row",
          "date_raw",
          "product_raw",
          "dose_label",
          "lot",
          "has_stamp",
          "has_signature",
          "is_handwritten",
          "is_unclear",
          "unclear_reason",
        ],
      },
    },
  },
  required: ["is_page1", "page1", "page_heading_raw", "rows"],
} as const;

export const BOOKLET_VLM_PROMPT = `You are reading a single page of a Swiss paper vaccination booklet ("Impfausweis / Certificat de vaccination").
Return ONLY valid JSON matching the schema. Do NOT guess unreadable text.

Rules:
1. If this is Page 1 ("Persönliche Angaben" / "Données personnelles"):
   - Set "is_page1": true, "rows": [], "page_heading_raw": null.
   - Extract ONLY "birth_date_raw" (exact text next to Geburtsdatum / Date de naissance), "allergies_raw" (exact text inside Allergien / Allergies box, or null if empty), and "remarks_raw" (exact text inside Bemerkungen / Remarques box, or null if empty).
   - PRIVACY: NEVER extract or return patient name, surname, sex, or street/address.

2. If this is a vaccination table page:
   - Set "is_page1": false, "page1": null, and "page_heading_raw" to the main top heading (e.g. "Frühsommer-Meningoenzephalitis (FSME)").
   - Read every non-empty row in order from top to bottom ("row": 1, 2, ...). Ignore empty grid rows.
   - "date_raw": exact date text in the left Datum/Date column (e.g. "3.4.15", "19/1/16", "1977", "?.06.2013"). Preserve "?" or "/" verbatim. If a dose note like "1re dose" or "1/2" appears below the date, put that note in "dose_label" instead of "date_raw".
   - "product_raw": exact vaccine name / generic / qualifier text in the middle column (from sticker or handwriting). Include qualifiers like "lt. Pat", "(recopié)", "Dukor.. 2x", "Hochdosis", "Zona (Herpès zoster)". Exclude "Lot: ...", "EXP: ...", and long numeric barcodes.
   - "lot": only the Lot or Ch. code (e.g. "VR2Q41", "FE2083", "3008471"), NEVER the EXP date or 12-digit barcode number. null if none.
   - "has_stamp": true ONLY if the right "Stempel / Timbre" column has a rectangular printed practice/pharmacy/clinic stamp box. Set false if column 3 is completely empty OR has ONLY a bare handwritten signature/name without a rectangular stamp box.
   - "has_signature": true if column 3 contains a handwritten signature/name, else false.
   - "is_handwritten": true if column 2 has no printed sticker (handwritten entry), else false.
   - "is_unclear": true ONLY if the date or product text is blurred, truncated (e.g. "Dukor.."), has "?" (e.g. "?.06.2013"), or cannot be read with certainty.`;

/**
 * Parses JSON text emitted by a vision-language model into a RawPageExtraction.
 */
export function parseVlmJson(content: string): RawPageExtraction {
  const cleaned = content
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "");
  const jsonStart = cleaned.indexOf("{");
  const jsonEnd = cleaned.lastIndexOf("}");
  const slice = jsonStart >= 0 && jsonEnd > jsonStart ? cleaned.slice(jsonStart, jsonEnd + 1) : cleaned;
  const parsed = JSON.parse(slice) as Partial<RawPageExtraction>;
  return {
    is_page1: Boolean(parsed.is_page1),
    page1: parsed.page1 ?? null,
    page_heading_raw: parsed.page_heading_raw ?? null,
    rows: Array.isArray(parsed.rows) ? parsed.rows : [],
  };
}

export const SPREAD_COMPACT_PROMPT = `Read this Swiss vaccination booklet photo (double-page spread: L=left page, R=right page). Output ONLY pipe-delimited lines, NO prose or markdown fences.

Line types:
P1|birth_date_raw|allergies_raw|remarks_raw
HEAD|L|left_page_heading
HEAD|R|right_page_heading
ROW|L_or_R|date_raw|product_raw|lot|dose_label|stamp_Y_or_N|sig_Y_or_N|unclear_Y_or_N|reason

Rules:
- If L is Page 1 ("Persönliche Angaben"/"Données personnelles"), emit P1|... (NEVER output name, surname, sex, or address!). Put "-" when empty.
- Emit HEAD|L|... or HEAD|R|... for each vaccination table page's top heading. Ignore empty pages with 0 rows.
- For every non-empty row top-to-bottom on L or R, emit one ROW|... line (use "-" for null):
  - date_raw: exact date text (keep "?" in "?.06.2013", "/" in "19/1/16", year-only "1977"/"1968"/"1996"). Put dose notes like "1re dose" or "1/2" into dose_label, NOT date_raw.
  - product_raw: vaccine brand/text from sticker or handwriting (keep "lt. Pat", "(recopié)", "Dukor.. 2x"). Omit Lot/EXP/barcodes from product_raw.
  - lot: only Lot/Ch. code (never EXP date or 12-digit barcode).
  - stamp_Y_or_N: Y ONLY if column 3 has a rectangular printed clinic/doctor/pharmacy/service stamp box; N if blank or bare signature only.
  - sig_Y_or_N: Y if column 3 has a handwritten signature.
  - unclear_Y_or_N: Y if blurred/truncated ("Dukor..", "?.06.2013") or unreadable.`;

function compactCell(parts: string[], idx: number): string | null {
  const raw = (parts[idx] ?? "").trim();
  if (!raw || raw === "-" || /^(null|none|n\/a|empty)$/i.test(raw)) {
    return null;
  }
  return raw;
}

function compactBool(parts: string[], idx: number): boolean {
  return /^(y|yes|true|1)$/i.test((parts[idx] ?? "").trim());
}

/**
 * Parses compact pipe-delimited lines for a spread into [leftExtraction, rightExtraction].
 */
export function parseCompactSpreadLines(text: string): {
  left: RawPageExtraction;
  right: RawPageExtraction;
} {
  const left: RawPageExtraction = { is_page1: false, page1: null, page_heading_raw: null, rows: [] };
  const right: RawPageExtraction = { is_page1: false, page1: null, page_heading_raw: null, rows: [] };

  const lines = text
    .replace(/```[^\n]*\n?/g, "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  for (const line of lines) {
    const parts = line.split("|");
    const tag = (parts[0] ?? "").trim().toUpperCase();

    if (tag === "P1") {
      left.is_page1 = true;
      left.page1 = {
        birth_date_raw: compactCell(parts, 1),
        allergies_raw: compactCell(parts, 2),
        remarks_raw: compactCell(parts, 3),
      };
      continue;
    }

    if (tag === "HEAD") {
      const side = (parts[1] ?? "").trim().toUpperCase();
      const heading = compactCell(parts, 2);
      if (side === "R") {
        right.page_heading_raw = heading;
      } else {
        left.page_heading_raw = heading;
      }
      continue;
    }

    if (tag === "ROW") {
      const side = (parts[1] ?? "").trim().toUpperCase();
      const target = side === "R" ? right : left;
      const dateRaw = compactCell(parts, 2);
      const productRaw = compactCell(parts, 3);
      if (!dateRaw && !productRaw) continue;

      target.rows.push({
        row: target.rows.length + 1,
        date_raw: dateRaw,
        product_raw: productRaw,
        lot: compactCell(parts, 4),
        dose_label: compactCell(parts, 5),
        has_stamp: compactBool(parts, 6),
        has_signature: compactBool(parts, 7),
        is_unclear: compactBool(parts, 8),
        unclear_reason: compactCell(parts, 9),
      });
    }
  }

  return { left, right };
}
