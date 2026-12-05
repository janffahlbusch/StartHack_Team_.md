import fs from "node:fs";
import path from "node:path";
import type { Entry } from "../src/engine/types";
import { normalizeExtractions } from "../src/reader/normalize";

function parseVlmJson(content: string): RawPageExtraction {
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
import { preparePages } from "../src/reader/preprocess";
import type { PreparedPage, RawPageExtraction, ReadResult } from "../src/reader/types";
import {
  checkPrivacyInvariants,
  hasDataPackBooklets,
  isFlaggedForReview,
  loadBookletFiles,
  loadGoldenBooklet,
  scoreBooklet,
  type BookletEvalResult,
} from "../tests/booklet-eval";

const NEBIUS_CHAT_ENDPOINT = "https://api.tokenfactory.nebius.com/v1/chat/completions";
const OPENAI_CHAT_ENDPOINT = "https://api.openai.com/v1/chat/completions";
const GEMINI_CHAT_ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";
const ANTHROPIC_MESSAGES_ENDPOINT = "https://api.anthropic.com/v1/messages";

const DEFAULT_MODELS = [
  "Qwen/Qwen3.8-27B",
  "nvidia/Nemotron-3.5-Super-VL",
  "moonshotai/Kimi-K3.1-Pro",
  "google/gemma-3-27b-it",
];

const DEFAULT_BOOKLETS = ["B1", "B2", "B3", "B4", "B5", "B7", "B8", "B9", "B10", "B11"];

/**
 * Only the fictional organizer booklets may be sent to a cloud API.
 * R1/R2 are anonymized real cards and stay on-device.
 */
const CLOUD_ALLOWED_BOOKLETS = new Set(DEFAULT_BOOKLETS);

/**
 * Strictly generic Swiss vaccination booklet prompt without any B1-B5 example leakage.
 */
export const ZERO_LEAK_BOOKLET_PROMPT = `You are reading a single page of a Swiss paper vaccination booklet ("Impfausweis / Certificat de vaccination / Certificato di vaccinazione").
Return ONLY valid JSON (no markdown fences, no commentary) matching this exact schema:
{
  "is_page1": boolean,
  "page1": {
    "birth_date_raw": string | null,
    "allergies_raw": string | null,
    "remarks_raw": string | null
  } | null,
  "page_heading_raw": string | null,
  "rows": [
    {
      "row": integer,
      "date_raw": string | null,
      "product_raw": string | null,
      "dose_label": string | null,
      "lot": string | null,
      "has_stamp": boolean,
      "has_signature": boolean,
      "is_handwritten": boolean,
      "is_unclear": boolean,
      "unclear_reason": string | null
    }
  ]
}

Rules:
1. If this is Page 1 ("Persönliche Angaben" / "Données personnelles" / "Dati personali"):
   - Set "is_page1": true, "rows": [], "page_heading_raw": null.
   - Extract ONLY "birth_date_raw" (exact text next to Geburtsdatum / Date de naissance / Data di nascita), "allergies_raw" (exact text inside Allergien / Allergies / Allergie box, or null if empty), and "remarks_raw" (exact text inside Bemerkungen / Remarques / Osservazioni box, or null if empty).
   - PRIVACY: NEVER extract or return patient name, surname, sex, or street/address.

2. If this is a vaccination table page:
   - Set "is_page1": false, "page1": null, and "page_heading_raw" to the main top heading on the page (e.g. "Tetanus / Diphtherie", "Frühsommer-Meningoenzephalitis (FSME)", "COVID-19").
   - Read every non-empty row in order from top to bottom ("row": 1, 2, ...). Ignore empty grid rows.
   - "date_raw": transcribe exact text from the left Datum / Date / Data column (formats like DD.MM.YYYY, DD.MM.YY, DD/MM/YY, YYYY, or partial ?.MM.YYYY). Put dose markers like "1re dose", "2e dose", "1/2", "Rappel", "Auffrischung", or "Richiamo" into "dose_label", NOT "date_raw".
   - "product_raw": exact vaccine brand/generic/qualifier text from the middle column (printed sticker or handwriting). Keep self-reported markers ("lt. Pat.", "recopié", "copié", "secondo il paz.") and truncations verbatim. Exclude "Lot:", "Ch.-B.:", "EXP:", and long numeric barcodes.
   - "lot": only the Lot / Ch. / Lotto alphanumeric code, never the EXP date or >=11-digit barcode. null if none.
   - "has_stamp": true ONLY if column 3 (Stempel / Timbre / Timbro) has a printed rectangular or oval clinic/doctor/pharmacy/official stamp. Set false if column 3 is completely empty OR has ONLY a handwritten signature/name without a stamp.
   - "has_signature": true if column 3 contains a handwritten signature/name, else false.
   - "is_handwritten": true if column 2 has handwritten text rather than a printed sticker, else false.
   - "is_unclear": true if the date or product text is blurred, clipped/truncated, contains "?", or cannot be read with certainty.
   - CRITICAL ANTI-HALLUCINATION RULE: NEVER guess, complete, or invent obscured, clipped, smudged, or faded text. Copy "?", "..", or "/" verbatim and set "is_unclear": true.`;

interface PageCallResult {
  raw: RawPageExtraction;
  latencyMs: number;
  promptTokens: number;
  completionTokens: number;
  failed: boolean;
  error?: string;
}

interface SafetyStats {
  wrongDateTotal: number;
  unflaggedWrongDate: number;
  wrongVacTotal: number;
  unflaggedWrongVac: number;
}

interface ModelBenchSummary {
  model: string;
  results: BookletEvalResult[];
  safety: SafetyStats;
  b4Dob: string | null;
  b3Allergies: string | null;
  b4p4r5?: {
    found: boolean;
    productRaw: string | null;
    vaccine: string;
    dateRaw: string | null;
    date: string | null;
    precision: string;
    flagged: boolean;
  };
  promptTokens: number;
  completionTokens: number;
  failedPages: number;
  totalPagesSent: number;
  totalMs: number;
}

type Provider = "nebius" | "openai" | "anthropic" | "gemini";

const PROVIDER_KEY_ENV: Record<Provider, string> = {
  nebius: "NEBIUS_API_KEY",
  openai: "OPENAI_API_KEY",
  anthropic: "ANTHROPIC_API_KEY",
  gemini: "GEMINI_API_KEY",
};

/**
 * "openai:gpt-x", "anthropic:claude-x", "gemini:gemini-x"; no prefix means Nebius.
 */
function parseModelSpec(spec: string): { provider: Provider; model: string } {
  const m = spec.match(/^(openai|anthropic|gemini|nebius):(.+)$/);
  if (m) {
    return { provider: m[1] as Provider, model: m[2] };
  }
  return { provider: "nebius", model: spec };
}

function loadApiKey(provider: Provider): string {
  const envName = PROVIDER_KEY_ENV[provider];
  const fromEnv = process.env[envName]?.trim();
  if (fromEnv) {
    return fromEnv;
  }
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (fs.existsSync(envPath)) {
    const content = fs.readFileSync(envPath, "utf8");
    for (const line of content.split(/\r?\n/)) {
      const eq = line.indexOf("=");
      if (eq > 0 && line.slice(0, eq).trim() === envName) {
        const val = line.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
        if (val) {
          return val;
        }
      }
    }
  }
  throw new Error(`${envName} not found in process.env or .env.local`);
}

interface VisionRequest {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
  /** Body keys that may be dropped and retried if the provider rejects them. */
  optionalKeys: string[];
  parse: (payload: any) => { content: string; promptTokens: number; completionTokens: number };
}

function parseChatCompletion(payload: any) {
  return {
    content: payload.choices?.[0]?.message?.content ?? "",
    promptTokens: payload.usage?.prompt_tokens ?? 0,
    completionTokens: payload.usage?.completion_tokens ?? 0,
  };
}

function buildVisionRequest(provider: Provider, apiKey: string, model: string, base64: string): VisionRequest {
  const openAiContent = [
    { type: "text", text: ZERO_LEAK_BOOKLET_PROMPT },
    { type: "image_url", image_url: { url: `data:image/jpeg;base64,${base64}` } },
  ];
  if (provider === "anthropic") {
    return {
      url: ANTHROPIC_MESSAGES_ENDPOINT,
      headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01", "Content-Type": "application/json" },
      body: {
        model,
        max_tokens: 4096,
        temperature: 0,
        messages: [
          {
            role: "user",
            content: [
              { type: "image", source: { type: "base64", media_type: "image/jpeg", data: base64 } },
              { type: "text", text: ZERO_LEAK_BOOKLET_PROMPT },
            ],
          },
        ],
      },
      optionalKeys: ["temperature"],
      parse: (payload) => ({
        content: (payload.content ?? []).filter((b: any) => b.type === "text").map((b: any) => b.text).join(""),
        promptTokens: payload.usage?.input_tokens ?? 0,
        completionTokens: payload.usage?.output_tokens ?? 0,
      }),
    };
  }
  if (provider === "openai" || provider === "gemini") {
    return {
      url: provider === "openai" ? OPENAI_CHAT_ENDPOINT : GEMINI_CHAT_ENDPOINT,
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: {
        model,
        temperature: 0,
        reasoning_effort: "low",
        max_completion_tokens: 16384,
        messages: [{ role: "user", content: openAiContent }],
      },
      optionalKeys: ["temperature", "reasoning_effort"],
      parse: parseChatCompletion,
    };
  }
  return {
    url: NEBIUS_CHAT_ENDPOINT,
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: {
      model,
      temperature: 0,
      max_tokens: 2048,
      chat_template_kwargs: { enable_thinking: false },
      messages: [{ role: "user", content: openAiContent }],
    },
    optionalKeys: [],
    parse: parseChatCompletion,
  };
}

function parseArgs(argv: string[]) {
  let models = [...DEFAULT_MODELS];
  let booklets = [...DEFAULT_BOOKLETS];
  let concurrency = 3;
  let json: string | null = null;

  for (const arg of argv) {
    if (arg.startsWith("--models=")) {
      models = arg
        .slice("--models=".length)
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    } else if (arg.startsWith("--booklets=")) {
      booklets = arg
        .slice("--booklets=".length)
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    } else if (arg.startsWith("--json=")) {
      json = arg.slice("--json=".length);
    } else if (arg.startsWith("--concurrency=")) {
      const parsed = Number(arg.slice("--concurrency=".length));
      if (Number.isFinite(parsed) && parsed >= 1) {
        concurrency = Math.min(8, Math.floor(parsed));
      }
    }
  }
  return { models, booklets, concurrency, json };
}

function emptyExtraction(): RawPageExtraction {
  return { is_page1: false, page1: null, page_heading_raw: null, rows: [] };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function callVisionPage(
  provider: Provider,
  apiKey: string,
  model: string,
  page: PreparedPage,
): Promise<PageCallResult> {
  if (page.isBlank) {
    return {
      raw: emptyExtraction(),
      latencyMs: 0,
      promptTokens: 0,
      completionTokens: 0,
      failed: false,
    };
  }

  const maxAttempts = 3;
  let lastError = "unknown error";
  const overallStart = Date.now();
  const req = buildVisionRequest(provider, apiKey, model, page.base64);
  const optional = [...req.optionalKeys];

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const res = await fetch(req.url, {
        method: "POST",
        headers: req.headers,
        signal: AbortSignal.timeout(180_000),
        body: JSON.stringify(req.body),
      });

      if (!res.ok) {
        const bodyText = await res.text().catch(() => "");
        lastError = `HTTP ${res.status}: ${bodyText.slice(0, 220)}`;
        const rejected = res.status === 400 ? optional.find((k) => bodyText.includes(k)) : undefined;
        if (rejected) {
          // Provider does not support this parameter for the model: drop it and retry for free.
          delete req.body[rejected];
          optional.splice(optional.indexOf(rejected), 1);
          attempt--;
          continue;
        }
        if ((res.status === 429 || res.status >= 500) && attempt < maxAttempts) {
          await sleep(800 * Math.pow(2, attempt - 1));
          continue;
        }
        return {
          raw: emptyExtraction(),
          latencyMs: Date.now() - overallStart,
          promptTokens: 0,
          completionTokens: 0,
          failed: true,
          error: lastError,
        };
      }

      const { content, promptTokens, completionTokens } = req.parse(await res.json());
      const raw = parseVlmJson(content);
      return {
        raw,
        latencyMs: Date.now() - overallStart,
        promptTokens,
        completionTokens,
        failed: false,
      };
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
      if (attempt < maxAttempts) {
        await sleep(800 * Math.pow(2, attempt - 1));
        continue;
      }
    }
  }

  return {
    raw: emptyExtraction(),
    latencyMs: Date.now() - overallStart,
    promptTokens: 0,
    completionTokens: 0,
    failed: true,
    error: lastError,
  };
}

async function mapWithConcurrency<T, R>(
  items: ReadonlyArray<T>,
  concurrency: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIdx = 0;

  async function worker() {
    while (true) {
      const idx = nextIdx++;
      if (idx >= items.length) {
        return;
      }
      results[idx] = await fn(items[idx], idx);
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => worker());
  await Promise.all(workers);
  return results;
}

function pairEntriesLocal(
  expectedEntries: Entry[],
  actualEntries: Entry[],
): Array<{ expected: Entry; actual: Entry | null }> {
  const candidates: Array<{ ei: number; ai: number; score: number }> = [];
  for (let ei = 0; ei < expectedEntries.length; ei++) {
    const exp = expectedEntries[ei];
    const expPage = exp.source.kind === "booklet" ? exp.source.page : -1;
    const expRow = exp.source.kind === "booklet" ? exp.source.row : 0;
    for (let ai = 0; ai < actualEntries.length; ai++) {
      const act = actualEntries[ai];
      const actPage = act.source.kind === "booklet" ? act.source.page : -2;
      if (expPage !== actPage) continue;
      let score = 0;
      if (exp.vaccine === act.vaccine) score += 10;
      if (exp.date && act.date === exp.date && exp.date_precision === act.date_precision) {
        score += 10;
      } else if (exp.date && act.date && exp.date.slice(0, 4) === act.date.slice(0, 4)) {
        score += 3;
      }
      const actRow = act.source.kind === "booklet" ? act.source.row : 0;
      score += Math.max(0, 4 - Math.abs(expRow - actRow));
      candidates.push({ ei, ai, score });
    }
  }
  candidates.sort((a, b) => b.score - a.score);

  const usedExp = new Set<number>();
  const usedAct = new Set<number>();
  const mapExpToAct = new Map<number, Entry>();

  for (const c of candidates) {
    if (!usedExp.has(c.ei) && !usedAct.has(c.ai)) {
      usedExp.add(c.ei);
      usedAct.add(c.ai);
      mapExpToAct.set(c.ei, actualEntries[c.ai]);
    }
  }

  return expectedEntries.map((expected, ei) => ({
    expected,
    actual: mapExpToAct.get(ei) ?? null,
  }));
}

function collectSafetyStats(expectedEntries: Entry[], actualEntries: Entry[]): SafetyStats {
  const stats: SafetyStats = {
    wrongDateTotal: 0,
    unflaggedWrongDate: 0,
    wrongVacTotal: 0,
    unflaggedWrongVac: 0,
  };

  for (const { expected, actual } of pairEntriesLocal(expectedEntries, actualEntries)) {
    if (!actual) continue;
    const flagged = isFlaggedForReview(actual);

    if (actual.date !== null && (actual.date !== expected.date || actual.date_precision !== expected.date_precision)) {
      stats.wrongDateTotal++;
      if (!flagged) {
        stats.unflaggedWrongDate++;
      }
    }

    if (actual.vaccine !== "unknown" && actual.vaccine !== expected.vaccine) {
      stats.wrongVacTotal++;
      if (!flagged) {
        stats.unflaggedWrongVac++;
      }
    }
  }

  return stats;
}

async function runModelBenchmark(
  provider: Provider,
  apiKey: string,
  model: string,
  booklets: string[],
  concurrency: number,
): Promise<ModelBenchSummary> {
  console.log(`\n=== Nebius VLM Benchmark: model=${model} booklets=${booklets.join(",")} concurrency=${concurrency} ===`);
  const results: BookletEvalResult[] = [];
  const safety: SafetyStats = {
    wrongDateTotal: 0,
    unflaggedWrongDate: 0,
    wrongVacTotal: 0,
    unflaggedWrongVac: 0,
  };
  let b4Dob: string | null = null;
  let b3Allergies: string | null = null;
  let b4p4r5: ModelBenchSummary["b4p4r5"];
  let promptTokens = 0;
  let completionTokens = 0;
  let failedPages = 0;
  let totalPagesSent = 0;
  let totalMs = 0;

  for (const id of booklets) {
    const golden = loadGoldenBooklet(id);
    const files = loadBookletFiles(id);
    const start = Date.now();
    const pages = await preparePages(files, { maxDim: 1280, trimEmptyTable: true });

    const calls = await mapWithConcurrency(pages, concurrency, (page) =>
      callVisionPage(provider, apiKey, model, page),
    );
    const durationMs = Date.now() - start;

    const paired = pages.map((page, i) => ({
      page,
      raw: calls[i].raw,
    }));

    for (let i = 0; i < calls.length; i++) {
      const c = calls[i];
      if (!pages[i].isBlank) totalPagesSent++;
      promptTokens += c.promptTokens;
      completionTokens += c.completionTokens;
      if (c.failed) {
        failedPages++;
        console.log(`   ! [${id} p${pages[i].pageNumber}] FAILED: ${c.error}`);
      }
    }

    const normalized = normalizeExtractions(paired);
    const readResult: ReadResult = {
      page1: normalized.page1,
      entries: normalized.entries,
      meta: {
        backend: "paddle",
        model,
        durationMs,
        perPageMs: Math.round(durationMs / Math.max(1, pages.length)),
      },
    };

    const privacyOk = checkPrivacyInvariants(readResult);
    const res = scoreBooklet(golden, readResult, files.length, durationMs);
    res.backend = "nebius";
    res.model = model;
    res.privacyOk = privacyOk;
    results.push(res);
    totalMs += durationMs;

    const rowSafety = collectSafetyStats(golden.entries, readResult.entries);
    safety.wrongDateTotal += rowSafety.wrongDateTotal;
    safety.unflaggedWrongDate += rowSafety.unflaggedWrongDate;
    safety.wrongVacTotal += rowSafety.wrongVacTotal;
    safety.unflaggedWrongVac += rowSafety.unflaggedWrongVac;

    if (id === "B3") {
      b3Allergies = readResult.page1?.allergies_raw ?? null;
    }
    if (id === "B4") {
      b4Dob = readResult.page1?.birth_date ?? null;
      const expTarget = golden.entries.find((e) => e.entry_id === "B4-p4-r5");
      if (expTarget) {
        const pairedRows = pairEntriesLocal(golden.entries, readResult.entries);
        const match = pairedRows.find((p) => p.expected.entry_id === "B4-p4-r5")?.actual;
        if (match) {
          b4p4r5 = {
            found: true,
            productRaw: match.product_raw,
            vaccine: match.vaccine,
            dateRaw: match.date_raw,
            date: match.date,
            precision: match.date_precision,
            flagged: isFlaggedForReview(match),
          };
        } else {
          b4p4r5 = {
            found: false,
            productRaw: null,
            vaccine: "MISSING",
            dateRaw: null,
            date: null,
            precision: "none",
            flagged: false,
          };
        }
      }
    }

    console.log(
      `[${id}] strict=${res.strictExact}/${res.expectedRows} (vac=${res.vaccineExact}, date=${res.dateExact}, pred=${res.predictedRows}) | core=${res.coreStrictExact}/${res.coreExpected} | p1_dob=${res.birthDateMatch} (${readResult.page1?.birth_date ?? "null"}) | allergies=${res.allergiesMatch} (${readResult.page1?.allergies_raw ?? "null"}) | review=${res.reviewTP}/${golden.needs_review.length} (FP=${res.reviewFP}) | wrongDate=${rowSafety.wrongDateTotal}(unflagged=${rowSafety.unflaggedWrongDate}) wrongVac=${rowSafety.wrongVacTotal}(unflagged=${rowSafety.unflaggedWrongVac}) | privacy=${privacyOk} | ${durationMs}ms`,
    );
    for (const m of res.misses) {
      console.log(`   - ${m}`);
    }
  }

  const agg = results.reduce(
    (acc, r) => {
      acc.expected += r.expectedRows;
      acc.pred += r.predictedRows;
      acc.strict += r.strictExact;
      acc.vac += r.vaccineExact;
      acc.date += r.dateExact;
      acc.coreExp += r.coreExpected;
      acc.coreStrict += r.coreStrictExact;
      acc.tp += r.reviewTP;
      acc.fn += r.reviewFN;
      acc.fp += r.reviewFP;
      acc.dob += r.birthDateMatch ? 1 : 0;
      acc.pages += r.pageCount;
      acc.privacy = acc.privacy && r.privacyOk;
      return acc;
    },
    { expected: 0, pred: 0, strict: 0, vac: 0, date: 0, coreExp: 0, coreStrict: 0, tp: 0, fn: 0, fp: 0, dob: 0, pages: 0, privacy: true },
  );

  const pct = (n: number, d: number) => (d ? `${((n / d) * 100).toFixed(1)}%` : "n/a");
  console.log(
    `TOTAL (${model}): strict=${agg.strict}/${agg.expected} (${pct(agg.strict, agg.expected)}) | vac=${agg.vac}/${agg.expected} (${pct(agg.vac, agg.expected)}) | date=${agg.date}/${agg.expected} (${pct(agg.date, agg.expected)}) | core=${agg.coreStrict}/${agg.coreExp} (${pct(agg.coreStrict, agg.coreExp)}) | DOB=${agg.dob}/${results.length} | reviewTP=${agg.tp} FN=${agg.fn} FP=${agg.fp} | wrongDate=${safety.wrongDateTotal}(unflagged=${safety.unflaggedWrongDate}) wrongVac=${safety.wrongVacTotal}(unflagged=${safety.unflaggedWrongVac}) | B4_DOB=${b4Dob ?? "null"} | B3_Allergies=${JSON.stringify(b3Allergies)} | B4-p4-r5=${b4p4r5 ? `${JSON.stringify(b4p4r5.productRaw)}->${b4p4r5.vaccine}, ${JSON.stringify(b4p4r5.dateRaw)}->${b4p4r5.date}/${b4p4r5.precision}, flagged=${b4p4r5.flagged}` : "n/a"} | tokens=${promptTokens}+${completionTokens} | failedPages=${failedPages}/${totalPagesSent} | avg=${Math.round(totalMs / results.length)}ms/booklet | privacy=${agg.privacy}`,
  );

  return {
    model,
    results,
    safety,
    b4Dob,
    b3Allergies,
    b4p4r5,
    promptTokens,
    completionTokens,
    failedPages,
    totalPagesSent,
    totalMs,
  };
}

export async function main(argv: string[] = process.argv.slice(2)) {
  if (!hasDataPackBooklets()) {
    console.error("GSK_Data_Pack/03_Vaccination_booklets not found.");
    process.exit(1);
  }

  const { models, booklets, concurrency, json } = parseArgs(argv);
  const blocked = booklets.filter((id) => !CLOUD_ALLOWED_BOOKLETS.has(id));
  if (blocked.length) {
    console.error(`Refusing to upload non-fictional booklets to a cloud API: ${blocked.join(", ")}`);
    process.exit(1);
  }
  const summaries: ModelBenchSummary[] = [];

  for (const spec of models) {
    const { provider, model } = parseModelSpec(spec);
    const summary = await runModelBenchmark(provider, loadApiKey(provider), model, booklets, concurrency);
    summaries.push({ ...summary, model: spec });
  }

  if (json) {
    fs.mkdirSync(path.dirname(json), { recursive: true });
    fs.writeFileSync(json, JSON.stringify(summaries, null, 2) + "\n", "utf8");
    console.log(`Wrote JSON report: ${json}`);
  }

  console.log(`\n=== Summary Comparison Table (${booklets.join(",")}) ===`);
  console.log("| Model | Strict | Vaccines | Dates | Core-8 | DOB | Review TP/FN/FP | Silent Wrong Dates | B4-p4-r5 (Dukor.. / ?.06.2013) | Avg/Booklet | Tokens (total) |");
  console.log("|---|---:|---:|---:|---:|---:|---|---:|---|---:|---:|");
  for (const s of summaries) {
    const exp = s.results.reduce((a, r) => a + r.expectedRows, 0);
    const strict = s.results.reduce((a, r) => a + r.strictExact, 0);
    const vac = s.results.reduce((a, r) => a + r.vaccineExact, 0);
    const date = s.results.reduce((a, r) => a + r.dateExact, 0);
    const coreExp = s.results.reduce((a, r) => a + r.coreExpected, 0);
    const core = s.results.reduce((a, r) => a + r.coreStrictExact, 0);
    const dob = s.results.reduce((a, r) => a + (r.birthDateMatch ? 1 : 0), 0);
    const tp = s.results.reduce((a, r) => a + r.reviewTP, 0);
    const fn = s.results.reduce((a, r) => a + r.reviewFN, 0);
    const fp = s.results.reduce((a, r) => a + r.reviewFP, 0);
    const pct = (n: number, d: number) => (d ? `${((n / d) * 100).toFixed(1)}%` : "n/a");
    const r5 = s.b4p4r5
      ? `${s.b4p4r5.vaccine} / ${s.b4p4r5.date ?? "null"} (${s.b4p4r5.precision}, flagged=${s.b4p4r5.flagged})`
      : "n/a";
    const avgSec = (s.totalMs / Math.max(1, s.results.length) / 1000).toFixed(2);
    console.log(
      `| ${s.model} | ${strict}/${exp} (${pct(strict, exp)}) | ${vac}/${exp} (${pct(vac, exp)}) | ${date}/${exp} (${pct(date, exp)}) | ${core}/${coreExp} (${pct(core, coreExp)}) | ${dob}/${s.results.length} | ${tp} TP / ${fn} FN / ${fp} FP | ${s.safety.wrongDateTotal} (unflagged=${s.safety.unflaggedWrongDate}) | ${r5} | ${avgSec} s | ${s.promptTokens + s.completionTokens} |`,
    );
  }
}
