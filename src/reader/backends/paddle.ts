import { classifyVaccine, vaccineEarliestYear } from "../catalog";
import { parseSwissDate } from "../dates";
import { cropPageRegionJpeg, detectStampInkInBoxes, frameInkBoxesInPage, type RectBox } from "../preprocess";
import type { PixelBox, PreparedPage, RawPageExtraction, RawRow } from "../types";
import {
  buildRecoveredBandRow,
  findOfficialCardTableCrop,
  findOrphanLowConfRowBands,
  normalizeDateRawText,
  parseOcrBoxesToPage,
  type OcrBox,
} from "./layout-parser";

export const DEFAULT_PADDLE_MODEL = "v5-latin-mobile";
const STAGE2_PRIMARY_PRESET = "v6-medium";
const STAGE2_SECONDARY_PRESET = "v5-en-mobile";
const STAGE2_DATE_MIN_CONFIDENCE = 0.88;
const STAGE2_VERIFY_DATE_MIN_CONFIDENCE = 0.94;
const STAGE2_VERIFY_MONTH_MIN_CONFIDENCE = 0.90;
const STAGE2_PRODUCT_MIN_CONFIDENCE = 0.70;
const STAGE2_TIGHT_PAD_Y = 0.12;
const STAGE2_TIGHT_PAD_X = 0.16;
const SELF_REPORTED_STAMP_SKIP_RE =
  /\b[le1i]t\.?\s*pat|laut\s+pat|selbst|selon\s+(?:le|la)\s+pat|secondo\s+il\s+paz|riferit[oa]|dichiarat[oa]|d[eé]clar[eé]/i;
const SELF_REPORTED_CLAUSE_RE =
  /\(?\s*(?:\b[le1i]t\.?\s*pat\.?|laut\s+pat\S*|selbst\S*|selon\s+(?:le|la)\s+pat\S*|secondo\s+il\s+paz\S*|riferit[oa]|dichiarat[oa]|d[eé]clar[eé])\s*\)?/i;

/**
 * Merges a Stage-2 single-line product read onto the Stage-1 product text without discarding
 * any self-reported disclaimer (e.g. "(dichiarato)", "lt. Pat") detected on a second line.
 */
export function mergeStage2ProductText(prevRaw: string | null | undefined, nextText: string): string {
  const cleaned = nextText.replace(/\s+/g, " ").trim();
  if (prevRaw && SELF_REPORTED_STAMP_SKIP_RE.test(prevRaw) && !SELF_REPORTED_STAMP_SKIP_RE.test(cleaned)) {
    const clause = prevRaw.match(SELF_REPORTED_CLAUSE_RE)?.[0]?.trim();
    if (clause) {
      const balanced = clause.startsWith("(") && !clause.endsWith(")") ? `${clause})` : clause;
      return `${cleaned} ${balanced}`;
    }
  }
  return cleaned;
}

interface ModelUrlsLike {
  detection: string;
  recognition: string;
  charactersDictionary: string;
}

interface PaddleRecognitionItem {
  text: string;
  box: { x: number; y: number; width: number; height: number };
  confidence: number;
}

interface PaddleServiceLike {
  initialize(): Promise<void>;
  recognize(
    image: ArrayBuffer,
    options?: {
      flatten?: boolean;
      noCache?: boolean;
      minimumConfidence?: number;
      spaceRecovery?: boolean;
    },
  ): Promise<{ results?: PaddleRecognitionItem[]; lines?: PaddleRecognitionItem[][] }>;
  destroy(): Promise<void>;
}

interface OrtSessionLike {
  release(): Promise<void>;
}

interface OrtModuleLike {
  InferenceSession: {
    create(data: Uint8Array, options?: Record<string, unknown>): Promise<OrtSessionLike>;
  };
}

interface RecognitionServiceLike {
  run(
    image: ArrayBuffer,
    detection: Array<{ x: number; y: number; width: number; height: number }>,
    charactersDictionary?: string[],
    strategy?: "per-box" | "per-line" | "cross-line",
    perCallOptions?: { minimumConfidence?: number; spaceRecovery?: boolean },
  ): Promise<PaddleRecognitionItem[]>;
}

interface PaddleModuleLike {
  PaddleOcrService: new (options?: Record<string, unknown>) => PaddleServiceLike;
  RecognitionService: new (
    session: OrtSessionLike,
    options?: Record<string, unknown>,
    debugging?: Record<string, unknown>,
  ) => RecognitionServiceLike;
  MODEL_PRESETS?: Record<string, ModelUrlsLike>;
  V5_LATIN_MOBILE_MODEL?: ModelUrlsLike;
  mirrorUrl?: (url: string) => string | null;
  getDefaultWebExecutionProviders?: () => Promise<string[]>;
}

export interface ReadPaddleOptions {
  model?: string;
  minimumConfidence?: number;
  spaceRecovery?: boolean;
  maxSideLength?: number | "auto";
  processingEngine?: "opencv" | "canvas-native";
  stage2?: boolean;
  onProgress?: (stage: string) => void;
}

interface Stage2Task {
  pageIndex: number;
  kind: "dob" | "date" | "date_verify" | "date_verify_year" | "product";
  raw: RawPageExtraction;
  row?: RawRow;
  prevRaw: string | null | undefined;
  rawBox: PixelBox;
  minPlausibleYear?: number | null;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(copy).set(bytes);
  return copy;
}

// Cross-origin isolated pages (COOP/COEP headers, see vercel.json) get multithreaded WASM, which
// measured faster and steadier than WebGPU on an integrated GPU; without isolation WASM is
// single-threaded, so WebGPU is preferred when the device has it.
async function webExecutionProviders(mod: PaddleModuleLike): Promise<string[]> {
  if (globalThis.crossOriginIsolated) {
    return ["wasm"];
  }
  return (await mod.getDefaultWebExecutionProviders?.()) ?? ["wasm"];
}

function resolveModelPreset(mod: PaddleModuleLike, presetName: string): ModelUrlsLike {
  const fromPreset = mod.MODEL_PRESETS?.[presetName];
  if (fromPreset) {
    return fromPreset;
  }
  if (mod.V5_LATIN_MOBILE_MODEL) {
    return mod.V5_LATIN_MOBILE_MODEL;
  }
  throw new Error(`Unknown PaddleOCR model preset "${presetName}"`);
}

async function fetchModelBytes(url: string, mirrorFn?: (u: string) => string | null): Promise<ArrayBuffer> {
  const candidates = [url];
  const mirrored = mirrorFn?.(url);
  if (mirrored) {
    candidates.push(mirrored);
  }

  let lastErr: unknown;
  for (const candidate of candidates) {
    try {
      const res = await fetch(candidate, {
        signal: AbortSignal.timeout(120_000),
        referrerPolicy: "no-referrer",
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} ${res.statusText}`);
      }
      return await res.arrayBuffer();
    } catch (err) {
      lastErr = err;
    }
  }
  throw new Error(`Failed to fetch PaddleOCR resource ${url}: ${String(lastErr)}`);
}

// Browser model cache. A cold scan otherwise downloads ~100 MB of models from Hugging Face
// (the Stage-2 v6-medium recogniser alone is 77 MB). Bytes are kept in Cache Storage so later
// visits start from disk, and each URL is fetched once per page load even when preload and a
// scan ask for it at the same time. Only public model files are cached, never booklet data.
const MODEL_CACHE_NAME = "piks-ocr-models-v1";
const browserModelBytes = new Map<string, Promise<ArrayBuffer>>();

function fetchBrowserModelBytes(url: string, mirrorFn?: (u: string) => string | null): Promise<ArrayBuffer> {
  let pending = browserModelBytes.get(url);
  if (!pending) {
    pending = (async () => {
      const cache = await globalThis.caches?.open(MODEL_CACHE_NAME).catch(() => undefined);
      const hit = await cache?.match(url).catch(() => undefined);
      if (hit?.ok) {
        return hit.arrayBuffer();
      }
      const bytes = await fetchModelBytes(url, mirrorFn);
      await cache?.put(url, new Response(bytes.slice(0))).catch(() => undefined);
      return bytes;
    })();
    pending.catch(() => browserModelBytes.delete(url));
    browserModelBytes.set(url, pending);
  }
  // Callers may hand the buffer to a worker, which detaches it: give each one its own copy.
  return pending.then((bytes) => bytes.slice(0));
}

async function ensureNodeCachedFile(
  url: string,
  cacheDir: string,
  mirrorFn?: (u: string) => string | null,
): Promise<string> {
  const cryptoMod = await import(/* @vite-ignore */ "node:crypto");
  const fsMod = await import(/* @vite-ignore */ "node:fs");
  const pathMod = await import(/* @vite-ignore */ "node:path");

  const hash = cryptoMod.createHash("sha256").update(url).digest("hex").slice(0, 12);
  const fileName = pathMod.basename(new URL(url).pathname);
  const targetDir = pathMod.join(cacheDir, hash);
  const targetFile = pathMod.join(targetDir, fileName);

  if (fsMod.existsSync(targetFile) && fsMod.statSync(targetFile).size > 0) {
    return targetFile;
  }

  const data = await fetchModelBytes(url, mirrorFn);
  fsMod.mkdirSync(targetDir, { recursive: true });
  const tmpFile = `${targetFile}.tmp`;
  fsMod.writeFileSync(tmpFile, Buffer.from(data));
  fsMod.renameSync(tmpFile, targetFile);
  return targetFile;
}

async function loadPaddleModule(): Promise<PaddleModuleLike> {
  if (typeof window !== "undefined") {
    return (await import("ppu-paddle-ocr/web")) as unknown as PaddleModuleLike;
  }
  const pkg = "ppu-paddle-ocr";
  return (await import(/* @vite-ignore */ pkg)) as unknown as PaddleModuleLike;
}

async function createStage1Service(
  mod: PaddleModuleLike,
  presetName: string,
  options?: ReadPaddleOptions,
): Promise<PaddleServiceLike> {
  const isBrowser = typeof window !== "undefined";
  const presetUrls = resolveModelPreset(mod, presetName);
  let modelConfig: ModelUrlsLike | Record<keyof ModelUrlsLike, ArrayBuffer> = presetUrls;
  let sessionOptions: Record<string, unknown> | undefined;

  if (isBrowser) {
    const [detection, recognition, charactersDictionary] = await Promise.all([
      fetchBrowserModelBytes(presetUrls.detection, mod.mirrorUrl),
      fetchBrowserModelBytes(presetUrls.recognition, mod.mirrorUrl),
      fetchBrowserModelBytes(presetUrls.charactersDictionary, mod.mirrorUrl),
    ]);
    modelConfig = { detection, recognition, charactersDictionary };
    sessionOptions = { executionProviders: await webExecutionProviders(mod), graphOptimizationLevel: "all" };
  } else {
    const pathMod = await import(/* @vite-ignore */ "node:path");
    const cacheDir = pathMod.resolve(process.cwd(), "node_modules", ".cache", "ppu-paddle-ocr");
    const [detPath, recPath, dictPath] = await Promise.all([
      ensureNodeCachedFile(presetUrls.detection, cacheDir, mod.mirrorUrl),
      ensureNodeCachedFile(presetUrls.recognition, cacheDir, mod.mirrorUrl),
      ensureNodeCachedFile(presetUrls.charactersDictionary, cacheDir, mod.mirrorUrl),
    ]);
    modelConfig = {
      detection: detPath,
      recognition: recPath,
      charactersDictionary: dictPath,
    };
  }

  const service = new mod.PaddleOcrService({
    model: modelConfig,
    debugging: { verbose: false, debug: false },
    recognition: {
      charactersDictionary: [],
      // Keep low-confidence detections so readPagesWithPaddle can separate them at minimumConfidence
      // without silently dropping creased/faded rows.
      minimumConfidence: 0.0,
      spaceRecovery: options?.spaceRecovery ?? false,
    },
    detection: {
      maxSideLength: options?.maxSideLength ?? 1400,
    },
    ...(options?.processingEngine ? { processing: { engine: options.processingEngine } } : {}),
    ...(sessionOptions ? { session: sessionOptions } : {}),
  });
  await service.initialize();
  return service;
}

function padCropBox(
  box: PixelBox,
  pageWidth: number,
  pageHeight: number,
  padYFrac = 0.25,
  padXFrac = 0.28,
): { x: number; y: number; width: number; height: number } {
  const bh = Math.max(1, box.y1 - box.y0);
  const padY = Math.round(bh * padYFrac);
  const padX = Math.max(6, Math.round(bh * padXFrac));
  const x0 = Math.max(0, Math.floor(box.x0) - padX);
  const y0 = Math.max(0, Math.floor(box.y0) - padY);
  const x1 = Math.min(pageWidth, Math.ceil(box.x1) + padX);
  const y1 = Math.min(pageHeight, Math.ceil(box.y1) + padY);
  return {
    x: x0,
    y: y0,
    width: Math.max(1, x1 - x0),
    height: Math.max(1, y1 - y0),
  };
}

function boxKey(b: { x: number; y: number; width: number; height: number }): string {
  return `${b.x},${b.y},${b.width},${b.height}`;
}

/**
 * Validates whether a Stage 2 date candidate is safe to replace a failed Stage 1 date.
 */
export function isSafeStage2DateCandidate(
  prevRaw: string | null | undefined,
  candidateText: string,
  confidence: number,
  birthYear?: number | null,
): { accepted: boolean; dateRaw: string | null } {
  if (confidence < STAGE2_DATE_MIN_CONFIDENCE) {
    return { accepted: false, dateRaw: null };
  }

  const trimmed = candidateText.trim();
  if (!trimmed) {
    return { accepted: false, dateRaw: null };
  }

  // Never guess a concrete day when Stage 1 recorded "?" placeholder uncertainty.
  if (prevRaw?.includes("?")) {
    const mmYYYY = trimmed.match(/(\d{1,2})\s*[./]\s*(\d{4})/);
    if (!mmYYYY) {
      return { accepted: false, dateRaw: null };
    }
    const monthCandidate = `?.${mmYYYY[1]}.${mmYYYY[2]}`;
    const parsedMonth = parseSwissDate(monthCandidate, { birthYear });
    return parsedMonth.date !== null && parsedMonth.date_precision === "month"
      ? { accepted: true, dateRaw: monthCandidate }
      : { accepted: false, dateRaw: null };
  }

  const normalized = normalizeDateRawText(trimmed);
  if (!normalized) {
    return { accepted: false, dateRaw: null };
  }

  // Reject 2-digit year truncation when Stage 1 already detected a 4-digit year prefix (incl. OCR 'o'/'s').
  if (prevRaw && /[./]\s*(?:19|2[0o])\s*[\dsoO]/i.test(prevRaw) && /[./]\d{2}$/.test(normalized)) {
    return { accepted: false, dateRaw: null };
  }

  // If Stage 1 saw a 4-digit year with 3+ preceding day+month digits (e.g. "411.2002"),
  // reject a candidate that silently drops a digit before the year (e.g. "4.1.2002").
  const prevBefore4Year = prevRaw?.trim().match(/^([\d./\s]+)[./]\s*((?:19|20)\d{2})$/);
  const candBefore4Year = normalized.match(/^(\d{1,2})[./](\d{1,2})[./]((?:19|20)\d{2})$/);
  if (prevBefore4Year && candBefore4Year && prevBefore4Year[2] === candBefore4Year[3]) {
    const prevDmDigits = prevBefore4Year[1].replace(/\D/g, "").length;
    const candDmDigits = candBefore4Year[1].length + candBefore4Year[2].length;
    if (prevDmDigits >= 3 && candDmDigits < prevDmDigits) {
      return { accepted: false, dateRaw: null };
    }
  }

  // If Stage 1 already read two trailing year digits (e.g. "86.81") and Stage 2 proposes
  // a different 2-digit year (e.g. "8.6.87"), treat as conflicting rather than guessing.
  const prevTwoDigitYear = prevRaw?.trim().match(/(\d{2})$/);
  const candTwoDigitYear = normalized.match(/[./](\d{2})$/);
  if (prevTwoDigitYear && candTwoDigitYear && prevTwoDigitYear[1] !== candTwoDigitYear[1]) {
    return { accepted: false, dateRaw: null };
  }

  const parsed = parseSwissDate(normalized, { birthYear });
  return parsed.date !== null ? { accepted: true, dateRaw: normalized } : { accepted: false, dateRaw: null };
}

/**
 * Validates whether a Stage 2 product candidate is safe to replace a failed Stage 1 product.
 */
export function isSafeStage2ProductCandidate(
  prevRaw: string | null | undefined,
  candidateText: string,
  confidence: number,
): boolean {
  if (!candidateText.trim() || /\.\.|…|\?/.test(prevRaw ?? "")) {
    return false;
  }
  if (confidence < STAGE2_PRODUCT_MIN_CONFIDENCE) {
    return false;
  }
  const candCls = classifyVaccine(candidateText);
  if (candCls.vaccine === "unknown") {
    return false;
  }
  const prevCls = classifyVaccine(prevRaw ?? null);
  if (prevCls.fuzzy) {
    return !candCls.fuzzy;
  }
  return true;
}

function collectPendingStage2Tasks(
  pages: ReadonlyArray<PreparedPage>,
  rawPages: ReadonlyArray<RawPageExtraction>,
  dateVerifyMode: "none" | "primary" | "secondary" = "none",
): { tasks: Stage2Task[]; birthYear: number | null } {
  let birthYear: number | null = null;
  for (const raw of rawPages) {
    if (raw.page1?.birth_date_raw) {
      const parsed = parseSwissDate(raw.page1.birth_date_raw);
      if (parsed.date_precision === "day" && parsed.date) {
        birthYear = Number(parsed.date.slice(0, 4));
        break;
      }
    }
  }

  const tasks: Stage2Task[] = [];
  for (let i = 0; i < pages.length; i++) {
    const raw = rawPages[i];
    if (!raw || pages[i].isBlank || pages[i].jpegBuffer.byteLength === 0) {
      continue;
    }

    if (raw.page1) {
      const parsedDob = parseSwissDate(raw.page1.birth_date_raw ?? null);
      if (parsedDob.date_precision !== "day" && raw.page1.birth_date_box) {
        tasks.push({
          pageIndex: i,
          kind: "dob",
          raw,
          prevRaw: raw.page1.birth_date_raw,
          rawBox: raw.page1.birth_date_box,
        });
      }
      if (raw.is_page1 && raw.rows.length === 0) {
        continue;
      }
    }

    const rowParsedDates = raw.rows.map((r) => parseSwissDate(r.date_raw, { birthYear }));
    const rowYears = rowParsedDates.map((p) => (p.date ? Number(p.date.slice(0, 4)) : null));

    for (let rIdx = 0; rIdx < raw.rows.length; rIdx++) {
      const row = raw.rows[rIdx];
      const parsedDate = rowParsedDates[rIdx];
      const cls = classifyVaccine(row.product_raw);

      if (parsedDate.date === null && row.date_box) {
        tasks.push({
          pageIndex: i,
          kind: "date",
          raw,
          row,
          prevRaw: row.date_raw,
          rawBox: row.date_box,
        });
      } else if (dateVerifyMode !== "none" && row.date_box && row.date_raw) {
        const curYear = rowYears[rIdx];
        const earliestYear = vaccineEarliestYear(cls.vaccine);
        let prevNonNullYear: number | null = null;
        for (let k = rIdx - 1; k >= 0; k--) {
          if (rowYears[k] !== null) {
            prevNonNullYear = rowYears[k];
            break;
          }
        }
        let nextNonNullYear: number | null = null;
        for (let k = rIdx + 1; k < rowYears.length; k++) {
          if (rowYears[k] !== null) {
            nextNonNullYear = rowYears[k];
            break;
          }
        }
        const predatesVaccine = earliestYear !== null && curYear !== null && curYear < earliestYear;
        const chronologicalDip =
          curYear !== null &&
          prevNonNullYear !== null &&
          nextNonNullYear !== null &&
          prevNonNullYear > curYear + 2 &&
          nextNonNullYear > curYear + 2;

        if (parsedDate.date_precision === "day" && (predatesVaccine || chronologicalDip)) {
          tasks.push({
            pageIndex: i,
            kind: "date_verify_year",
            raw,
            row,
            prevRaw: row.date_raw,
            rawBox: row.date_box,
            minPlausibleYear: earliestYear ?? (prevNonNullYear !== null ? prevNonNullYear - 2 : null),
          });
        } else if (
          // Suspect dropped-"1" month after 2-digit day (e.g. "06.2.2021" -> "06.12.2021", "18.1.2010" -> "18.11.2010")
          // or dropped leading day digit (e.g. "4.6.99" -> "14.6.99", "1.10.2024" -> "21.10.2024")
          /^\d{2}[./][12][./](?:19|20)\d{2}$/.test(row.date_raw.trim()) ||
          (dateVerifyMode === "primary" && /^[1-9][./]\d{1,2}[./](?:\d{2}|(?:19|20)\d{2})$/.test(row.date_raw.trim()))
        ) {
          tasks.push({
            pageIndex: i,
            kind: "date_verify",
            raw,
            row,
            prevRaw: row.date_raw,
            rawBox: row.date_box,
          });
        }
      }

      if ((cls.vaccine === "unknown" || cls.fuzzy) && !/\.\.|…|\?/.test(row.product_raw ?? "")) {
        const firstLine = row.product_line_boxes?.[0];
        const firstLineTooNarrow =
          firstLine !== undefined && firstLine.x1 - firstLine.x0 < pages[i].width * 0.045;
        const box = (!firstLineTooNarrow ? firstLine : undefined) ?? row.product_box;
        if (box) {
          tasks.push({
            pageIndex: i,
            kind: "product",
            raw,
            row,
            prevRaw: row.product_raw,
            rawBox: box,
          });
        }
      }
    }
  }

  return { tasks, birthYear };
}

async function createRecognitionPassSession(
  mod: PaddleModuleLike,
  presetName: string,
): Promise<{ session: OrtSessionLike; recognizer: RecognitionServiceLike; dict: string[] }> {
  const isBrowser = typeof window !== "undefined";
  const urls = resolveModelPreset(mod, presetName);

  let recBytes: Uint8Array;
  let dictText: string;
  let ortMod: OrtModuleLike;

  if (isBrowser) {
    const [recBuf, dictBuf, loadedOrt] = await Promise.all([
      fetchBrowserModelBytes(urls.recognition, mod.mirrorUrl),
      fetchBrowserModelBytes(urls.charactersDictionary, mod.mirrorUrl),
      import("onnxruntime-web") as unknown as Promise<OrtModuleLike>,
    ]);
    recBytes = new Uint8Array(recBuf);
    dictText = new TextDecoder("utf-8").decode(dictBuf);
    ortMod = loadedOrt;
  } else {
    const fsMod = await import(/* @vite-ignore */ "node:fs");
    const pathMod = await import(/* @vite-ignore */ "node:path");
    const ortPkg = "onnxruntime-node";
    const cacheDir = pathMod.resolve(process.cwd(), "node_modules", ".cache", "ppu-paddle-ocr");
    const [recPath, dictPath, loadedOrt] = await Promise.all([
      ensureNodeCachedFile(urls.recognition, cacheDir, mod.mirrorUrl),
      ensureNodeCachedFile(urls.charactersDictionary, cacheDir, mod.mirrorUrl),
      import(/* @vite-ignore */ ortPkg) as Promise<OrtModuleLike>,
    ]);
    recBytes = new Uint8Array(fsMod.readFileSync(recPath));
    dictText = fsMod.readFileSync(dictPath, "utf8");
    ortMod = loadedOrt;
  }

  const dict = dictText.split(/\r?\n/);
  const providers = isBrowser ? await webExecutionProviders(mod) : ["cpu"];

  let session: OrtSessionLike;
  try {
    session = await ortMod.InferenceSession.create(recBytes, {
      executionProviders: providers,
      graphOptimizationLevel: "all",
    });
  } catch {
    session = await ortMod.InferenceSession.create(recBytes, {
      executionProviders: [isBrowser ? "wasm" : "cpu"],
      graphOptimizationLevel: "all",
    });
  }

  const recognizer = new mod.RecognitionService(
    session,
    { charactersDictionary: dict, minimumConfidence: 0.20, spaceRecovery: false },
    { verbose: false, debug: false },
  );

  return { session, recognizer, dict };
}

function applyStage2DateCandidate(
  task: Stage2Task,
  match: PaddleRecognitionItem | undefined,
  birthYear: number | null,
): boolean {
  if (!match?.text?.trim()) {
    return false;
  }
  if (task.kind === "dob" && task.raw.page1) {
    const check = isSafeStage2DateCandidate(task.prevRaw, match.text, match.confidence);
    if (check.accepted && check.dateRaw) {
      const parsed = parseSwissDate(check.dateRaw);
      if (parsed.date_precision === "day") {
        task.raw.page1.birth_date_raw = check.dateRaw;
        return true;
      }
    }
    return false;
  }
  if (task.kind === "date" && task.row) {
    const check = isSafeStage2DateCandidate(task.prevRaw, match.text, match.confidence, birthYear);
    if (check.accepted && check.dateRaw) {
      task.row.date_raw = check.dateRaw;
      return true;
    }
  }
  if (task.kind === "date_verify" && task.row && match.confidence >= STAGE2_VERIFY_MONTH_MIN_CONFIDENCE) {
    const check = isSafeStage2DateCandidate(task.prevRaw, match.text, match.confidence, birthYear);
    if (check.accepted && check.dateRaw) {
      const prevParsed = parseSwissDate(task.prevRaw ?? null, { birthYear });
      const nextParsed = parseSwissDate(check.dateRaw, { birthYear });
      if (
        prevParsed.date &&
        nextParsed.date &&
        nextParsed.date_precision === "day" &&
        prevParsed.date.slice(0, 4) === nextParsed.date.slice(0, 4)
      ) {
        const prevMonth = Number(prevParsed.date.slice(5, 7));
        const nextMonth = Number(nextParsed.date.slice(5, 7));
        const prevDay = Number(prevParsed.date.slice(8, 10));
        const nextDay = Number(nextParsed.date.slice(8, 10));
        // Upgrade dropped-"1" month (e.g. 06.2.2021 -> 06.12.2021, 18.1.2010 -> 18.11.2010)
        const monthExpanded = prevDay === nextDay && (prevMonth === 1 || prevMonth === 2) && nextMonth >= 10 && nextMonth % 10 === prevMonth;
        // Upgrade dropped leading day digit (e.g. 4.6.99 -> 14.6.99) at strict >= 0.94 confidence
        const dayExpanded =
          match.confidence >= STAGE2_VERIFY_DATE_MIN_CONFIDENCE &&
          prevMonth === nextMonth &&
          prevDay < 10 &&
          nextDay >= 10 &&
          nextDay % 10 === prevDay;
        if (monthExpanded || dayExpanded) {
          task.row.date_raw = check.dateRaw;
          return true;
        }
      }
    }
  }
  if (task.kind === "date_verify_year" && task.row && match.confidence >= STAGE2_DATE_MIN_CONFIDENCE) {
    const check = isSafeStage2DateCandidate(task.prevRaw, match.text, match.confidence, birthYear);
    if (check.accepted && check.dateRaw) {
      const prevParsed = parseSwissDate(task.prevRaw ?? null, { birthYear });
      const nextParsed = parseSwissDate(check.dateRaw, { birthYear });
      if (
        prevParsed.date &&
        nextParsed.date &&
        nextParsed.date_precision === "day" &&
        prevParsed.date.slice(5, 10) === nextParsed.date.slice(5, 10)
      ) {
        const prevYear = Number(prevParsed.date.slice(0, 4));
        const nextYear = Number(nextParsed.date.slice(0, 4));
        if (nextYear !== prevYear && (task.minPlausibleYear == null || nextYear >= task.minPlausibleYear)) {
          task.row.date_raw = check.dateRaw;
          return true;
        }
      }
    }
  }
  return false;
}

async function runDateCropRetryPass(
  recognizer: RecognitionServiceLike,
  dict: string[],
  page: PreparedPage,
  pageTasks: ReadonlyArray<Stage2Task>,
  taskIndices: ReadonlyArray<number>,
  cropByIndex: ReadonlyArray<RectBox>,
  resolved: Set<number>,
  birthYear: number | null,
): Promise<void> {
  if (taskIndices.length === 0) {
    return;
  }
  const uniqueInputs = Array.from(new Map(cropByIndex.map((b) => [boxKey(b), b])).values());
  const recognized = await recognizer.run(
    toArrayBuffer(page.jpegBuffer),
    uniqueInputs,
    dict,
    "per-box",
    { minimumConfidence: 0.20, spaceRecovery: false },
  );
  const resultByBox = new Map<string, PaddleRecognitionItem>();
  for (const item of recognized) {
    resultByBox.set(boxKey(item.box), item);
  }
  for (let j = 0; j < taskIndices.length; j++) {
    const idx = taskIndices[j];
    if (applyStage2DateCandidate(pageTasks[idx], resultByBox.get(boxKey(cropByIndex[j])), birthYear)) {
      resolved.add(idx);
    }
  }
}

async function runStage2RecognitionPass(
  mod: PaddleModuleLike,
  presetName: string,
  pages: ReadonlyArray<PreparedPage>,
  tasks: ReadonlyArray<Stage2Task>,
  birthYear: number | null,
): Promise<void> {
  if (tasks.length === 0) {
    return;
  }

  const { recognizer, dict, done } = await acquireRecognitionPassSession(mod, presetName);
  let failed = false;
  try {
    const byPage = new Map<number, Stage2Task[]>();
    for (const task of tasks) {
      const list = byPage.get(task.pageIndex) ?? [];
      list.push(task);
      byPage.set(task.pageIndex, list);
    }

    for (const [pageIdx, pageTasks] of byPage) {
      const page = pages[pageIdx];
      const paddedByTask = pageTasks.map((t) =>
        padCropBox(
          t.rawBox,
          page.width,
          page.height,
          0.25,
          t.kind === "product" ? 0.25 : 0.28,
        ),
      );
      const cropInputs = Array.from(
        new Map(paddedByTask.map((b) => [boxKey(b), b])).values(),
      );
      const recognized = await recognizer.run(
        toArrayBuffer(page.jpegBuffer),
        cropInputs,
        dict,
        "per-box",
        { minimumConfidence: 0.20, spaceRecovery: false },
      );

      const resultByBox = new Map<string, PaddleRecognitionItem>();
      for (const item of recognized) {
        resultByBox.set(boxKey(item.box), item);
      }

      const resolved = new Set<number>();
      for (let i = 0; i < pageTasks.length; i++) {
        const task = pageTasks[i];
        const match = resultByBox.get(boxKey(paddedByTask[i]));
        if (!match?.text?.trim()) {
          continue;
        }

        if (
          task.kind === "dob" ||
          task.kind === "date" ||
          task.kind === "date_verify" ||
          task.kind === "date_verify_year"
        ) {
          if (applyStage2DateCandidate(task, match, birthYear)) {
            resolved.add(i);
          }
        } else if (task.kind === "product" && task.row) {
          if (isSafeStage2ProductCandidate(task.prevRaw, match.text, match.confidence)) {
            task.row.product_raw = mergeStage2ProductText(task.prevRaw, match.text);
            resolved.add(i);
          }
        }
      }

      const unresolvedDateIndices = () => {
        const out: number[] = [];
        for (let i = 0; i < pageTasks.length; i++) {
          const task = pageTasks[i];
          if (
            !resolved.has(i) &&
            (task.kind === "dob" ||
              task.kind === "date" ||
              task.kind === "date_verify" ||
              task.kind === "date_verify_year")
          ) {
            out.push(i);
          }
        }
        return out;
      };

      // Pass 2a: tighter crop retry on still-unresolved product boxes (dense Official Card rows spill into neighbors at 25% pad)
      const unresolvedProdIndices: number[] = [];
      for (let i = 0; i < pageTasks.length; i++) {
        if (!resolved.has(i) && pageTasks[i].kind === "product" && pageTasks[i].row) {
          unresolvedProdIndices.push(i);
        }
      }
      if (unresolvedProdIndices.length > 0) {
        const prodRetryInputs: Array<{ idx: number; box: RectBox }> = [];
        for (const idx of unresolvedProdIndices) {
          const task = pageTasks[idx];
          prodRetryInputs.push({
            idx,
            box: padCropBox(task.rawBox, page.width, page.height, 0.08, 0.12),
          });
          // Very tight horizontal crop avoids bleeding into an adjacent date column (e.g. "Prevenar13" touching column border).
          prodRetryInputs.push({
            idx,
            box: padCropBox(task.rawBox, page.width, page.height, 0.06, 0.04),
          });
          // When DBNet merges 2-3 stacked lines (brand + lot + EXP) into a single tall box,
          // single-line OCR squishes them together — slice the top and upper-middle single-line bands.
          const bh = task.rawBox.y1 - task.rawBox.y0;
          if (bh > page.height * 0.025) {
            const topHalf: PixelBox = {
              x0: task.rawBox.x0,
              y0: task.rawBox.y0,
              x1: task.rawBox.x1,
              y1: Math.round(task.rawBox.y0 + bh * 0.52),
            };
            prodRetryInputs.push({
              idx,
              box: padCropBox(topHalf, page.width, page.height, 0.08, 0.08),
            });
            const upperMid: PixelBox = {
              x0: task.rawBox.x0,
              y0: Math.round(task.rawBox.y0 + bh * 0.12),
              x1: task.rawBox.x1,
              y1: Math.round(task.rawBox.y0 + bh * 0.56),
            };
            prodRetryInputs.push({
              idx,
              box: padCropBox(upperMid, page.width, page.height, 0.06, 0.08),
            });
          }
          // For degenerate 1-2 char product boxes (e.g. Official Card sticker where topBrandBox sat high),
          // also probe one band lower aligned directly with the row's date line.
          if ((task.prevRaw ?? "").replace(/[^a-z0-9]/gi, "").length <= 2) {
            const dy = Math.round(0.008 * page.height);
            prodRetryInputs.push({
              idx,
              box: padCropBox(
                {
                  x0: task.rawBox.x0,
                  y0: Math.min(page.height - 2, task.rawBox.y0 + dy),
                  x1: task.rawBox.x1,
                  y1: Math.min(page.height, task.rawBox.y1 + dy),
                },
                page.width,
                page.height,
                0.04,
                0.06,
              ),
            });
          }
        }
        const uniqueProdBoxes = Array.from(new Map(prodRetryInputs.map((x) => [boxKey(x.box), x.box])).values());
        const prodOut = await recognizer.run(
          toArrayBuffer(page.jpegBuffer),
          uniqueProdBoxes,
          dict,
          "per-box",
          { minimumConfidence: 0.20, spaceRecovery: false },
        );
        const prodByBox = new Map<string, PaddleRecognitionItem>();
        for (const item of prodOut) {
          prodByBox.set(boxKey(item.box), item);
        }
        for (const { idx, box } of prodRetryInputs) {
          if (resolved.has(idx)) continue;
          const task = pageTasks[idx];
          const match = prodByBox.get(boxKey(box));
          if (match?.text?.trim() && task.row && isSafeStage2ProductCandidate(task.prevRaw, match.text, match.confidence)) {
            task.row.product_raw = mergeStage2ProductText(task.prevRaw, match.text);
            resolved.add(idx);
          }
        }
      }

      // Pass 2: tight fixed-fraction crop retry so form underlines don't merge digits.
      const tightIndices = unresolvedDateIndices();
      if (tightIndices.length > 0) {
        const tightBoxes = tightIndices.map((idx) =>
          padCropBox(
            pageTasks[idx].rawBox,
            page.width,
            page.height,
            STAGE2_TIGHT_PAD_Y,
            STAGE2_TIGHT_PAD_X,
          ),
        );
        await runDateCropRetryPass(
          recognizer,
          dict,
          page,
          pageTasks,
          tightIndices,
          tightBoxes,
          resolved,
          birthYear,
        );
      }

      // Pass 3: ink-content tight framing on still-unresolved date/DOB boxes to remove excess blank paper.
      const inkIndices = unresolvedDateIndices();
      if (inkIndices.length > 0) {
        const framedBoxes = await frameInkBoxesInPage(
          page,
          inkIndices.map((idx) => paddedByTask[idx]),
        );
        await runDateCropRetryPass(
          recognizer,
          dict,
          page,
          pageTasks,
          inkIndices,
          framedBoxes,
          resolved,
          birthYear,
        );
      }
    }
  } catch (err) {
    failed = true;
    throw err;
  } finally {
    await done(failed);
  }
}

// In the browser the OCR sessions stay alive between scans: building them (and compiling the
// 77 MB Stage-2 model) costs seconds that a counter visit cannot spare. A session that failed is
// dropped so the next scan starts clean. Node (tests, benchmarks) keeps the release-per-run behaviour.
const browserStage1 = new Map<string, Promise<PaddleServiceLike>>();
const browserStage2 = new Map<string, Promise<RecognitionPassSession>>();

type RecognitionPassSession = Awaited<ReturnType<typeof createRecognitionPassSession>>;

async function acquireStage1Service(
  mod: PaddleModuleLike,
  presetName: string,
  options?: ReadPaddleOptions,
): Promise<{ service: PaddleServiceLike; done: (failed: boolean) => Promise<void> }> {
  if (typeof window === "undefined") {
    const service = await createStage1Service(mod, presetName, options);
    return { service, done: () => service.destroy() };
  }
  const key = JSON.stringify([
    presetName,
    options?.minimumConfidence,
    options?.spaceRecovery,
    options?.maxSideLength,
    options?.processingEngine,
  ]);
  let pending = browserStage1.get(key);
  if (!pending) {
    pending = createStage1Service(mod, presetName, options);
    pending.catch(() => browserStage1.delete(key));
    browserStage1.set(key, pending);
  }
  const service = await pending;
  return {
    service,
    done: async (failed) => {
      if (failed && browserStage1.get(key) === pending) {
        browserStage1.delete(key);
        await service.destroy().catch(() => undefined);
      }
    },
  };
}

async function acquireRecognitionPassSession(
  mod: PaddleModuleLike,
  presetName: string,
): Promise<RecognitionPassSession & { done: (failed: boolean) => Promise<void> }> {
  if (typeof window === "undefined") {
    const pass = await createRecognitionPassSession(mod, presetName);
    return { ...pass, done: () => pass.session.release() };
  }
  let pending = browserStage2.get(presetName);
  if (!pending) {
    pending = createRecognitionPassSession(mod, presetName);
    pending.catch(() => browserStage2.delete(presetName));
    browserStage2.set(presetName, pending);
  }
  const pass = await pending;
  return {
    ...pass,
    done: async (failed) => {
      if (failed && browserStage2.get(presetName) === pending) {
        browserStage2.delete(presetName);
        await pass.session.release().catch(() => undefined);
      }
    },
  };
}

/**
 * Starts downloading and compiling the default reader models in the background, so the first
 * scan of a visit does not wait for them. Browser only; safe to call more than once. Errors are
 * swallowed here: a scan retries the same steps and reports any failure itself.
 */
export function preloadPaddleReader(): Promise<void> {
  if (typeof window === "undefined") {
    return Promise.resolve();
  }
  return loadPaddleModule()
    .then(async (mod) => {
      // Stage 1 first: it is needed for every page, Stage 2 only for uncertain fields.
      await acquireStage1Service(mod, DEFAULT_PADDLE_MODEL);
      await acquireRecognitionPassSession(mod, STAGE2_PRIMARY_PRESET);
      await acquireRecognitionPassSession(mod, STAGE2_SECONDARY_PRESET);
    })
    .catch(() => undefined);
}

/**
 * Reads booklet pages locally on-device using 2-stage PaddleOCR (PP-OCRv5 + targeted Stage-2 crop recognition).
 */
export async function readPagesWithPaddle(
  pages: ReadonlyArray<PreparedPage>,
  options?: ReadPaddleOptions,
): Promise<RawPageExtraction[]> {
  const modelName = options?.model ?? DEFAULT_PADDLE_MODEL;
  options?.onProgress?.(`paddle:initializing:${modelName}`);

  const mod = await loadPaddleModule();
  const { service: stage1, done: releaseStage1 } = await acquireStage1Service(mod, modelName, options);
  const rawPages: RawPageExtraction[] = [];

  let stage1Failed = false;
  try {
    const minConf = options?.minimumConfidence ?? 0.30;
    for (let i = 0; i < pages.length; i++) {
      const page = pages[i];
      options?.onProgress?.(`paddle:page-${i + 1}/${pages.length}`);

      const output = await stage1.recognize(toArrayBuffer(page.jpegBuffer), {
        flatten: true,
        noCache: true,
        minimumConfidence: 0.0,
        spaceRecovery: options?.spaceRecovery ?? false,
      });

      const items = (output.results ?? (output.lines ? output.lines.flat() : [])).filter((item) => item.text?.trim());
      const toOcrBox = (item: PaddleRecognitionItem, ox = 0, oy = 0): OcrBox => ({
        text: item.text,
        x0: item.box.x + ox,
        y0: item.box.y + oy,
        x1: item.box.x + item.box.width + ox,
        y1: item.box.y + item.box.height + oy,
        confidence: item.confidence,
      });
      let boxes: OcrBox[] = items
        .filter((item) => (item.confidence ?? 1) >= minConf)
        .map((item) => toOcrBox(item));
      let lowConfBoxes: OcrBox[] = items
        .filter((item) => (item.confidence ?? 1) < minConf)
        .map((item) => toOcrBox(item));

      // On Official Swiss Cards (BAG 311.230), re-detect the table band below the 60° diagonal headers
      // and inside dark desk margins so DBNet captures all dense rows cleanly.
      const tableCrop = findOfficialCardTableCrop(boxes, page.width, page.height, page.side);
      if (tableCrop) {
        const cropped = await cropPageRegionJpeg(page, tableCrop);
        const cropOut = await stage1.recognize(toArrayBuffer(cropped.jpegBuffer), {
          flatten: true,
          noCache: true,
          minimumConfidence: 0.0,
          spaceRecovery: options?.spaceRecovery ?? false,
        });
        const cropItems = (cropOut.results ?? (cropOut.lines ? cropOut.lines.flat() : [])).filter((item) => item.text?.trim());
        const cropBoxes: OcrBox[] = cropItems
          .filter((item) => (item.confidence ?? 1) >= minConf)
          .map((item) => toOcrBox(item, cropped.left, cropped.top));
        lowConfBoxes = cropItems
          .filter((item) => (item.confidence ?? 1) < minConf)
          .map((item) => toOcrBox(item, cropped.left, cropped.top));
        const outsideTable = boxes.filter((b) => {
          const cy = (b.y0 + b.y1) / 2;
          return cy < tableCrop.y0 || cy > tableCrop.y1;
        });
        const dateQualityRank = (text: string): number => {
          const norm = normalizeDateRawText(text);
          if (!norm) return 0;
          const p = parseSwissDate(norm);
          if (!p.date) return 0;
          return p.date_precision === "day" ? 3 : p.date_precision === "month" ? 2 : 1;
        };
        const isGoodVaccine = (text: string): boolean => {
          const cls = classifyVaccine(text);
          return cls.vaccine !== "unknown" && !cls.fuzzy;
        };
        const overlapsBox = (a: OcrBox, b: OcrBox): boolean => {
          const ax = (a.x0 + a.x1) / 2;
          const ay = (a.y0 + a.y1) / 2;
          const bx = (b.x0 + b.x1) / 2;
          const by = (b.y0 + b.y1) / 2;
          const h = Math.min(a.y1 - a.y0, b.y1 - b.y0);
          return (
            Math.abs(ay - by) <= Math.max(6, h * 0.75) &&
            ((ax >= b.x0 - 8 && ax <= b.x1 + 8) || (bx >= a.x0 - 8 && bx <= a.x1 + 8))
          );
        };
        const origInTable = boxes.filter((b) => {
          const cy = (b.y0 + b.y1) / 2;
          return cy >= tableCrop.y0 && cy <= tableCrop.y1;
        });
        // Keep full-page table boxes that the crop missed OR that parsed a higher-precision date / cleaner vaccine.
        const keptCropBoxes = [...cropBoxes];
        const keptOrigBoxes: OcrBox[] = [];
        for (const orig of origInTable) {
          const matchingIndices: number[] = [];
          for (let ci = 0; ci < keptCropBoxes.length; ci++) {
            if (overlapsBox(orig, keptCropBoxes[ci])) {
              matchingIndices.push(ci);
            }
          }
          if (matchingIndices.length === 0) {
            keptOrigBoxes.push(orig);
            continue;
          }
          const origDateRank = dateQualityRank(orig.text);
          const origHasVac = isGoodVaccine(orig.text);
          if (origDateRank === 0 && !origHasVac) {
            continue;
          }
          const cropDateRank = Math.max(0, ...matchingIndices.map((ci) => dateQualityRank(keptCropBoxes[ci].text)));
          const cropHasVac = matchingIndices.some((ci) => isGoodVaccine(keptCropBoxes[ci].text));
          if (origDateRank > cropDateRank || (origHasVac && !cropHasVac)) {
            for (let k = matchingIndices.length - 1; k >= 0; k--) {
              keptCropBoxes.splice(matchingIndices[k], 1);
            }
            keptOrigBoxes.push(orig);
          }
        }
        boxes = [...outsideTable, ...keptCropBoxes, ...keptOrigBoxes];
      }

      const parsedPage = parseOcrBoxesToPage(boxes, page.width, page.height, page.side);

      // Recover or flag any orphan low-confidence row bands between detected rows so creased/faded
      // rows never vanish silently.
      if (!parsedPage.is_page1 && parsedPage.rows.length >= 2 && lowConfBoxes.length > 0) {
        const orphanBands = findOrphanLowConfRowBands(
          lowConfBoxes,
          parsedPage.rows,
          page.width,
          page.height,
          tableCrop,
        );
        if (orphanBands.length > 0) {
          const baseRows = [...parsedPage.rows];
          const addedRows: RawRow[] = [];
          for (const band of orphanBands) {
            const padY = Math.max(40, Math.round(page.height * 0.038));
            const stripBox: PixelBox = {
              x0: tableCrop ? tableCrop.x0 : 0,
              y0: Math.max(0, band.y0 - padY),
              x1: tableCrop ? tableCrop.x1 : page.width,
              y1: Math.min(page.height, band.y1 + padY),
            };
            let recoveredBoxes: OcrBox[] = [];
            try {
              const stripCrop = await cropPageRegionJpeg(page, stripBox);
              const stripOut = await stage1.recognize(toArrayBuffer(stripCrop.jpegBuffer), {
                flatten: true,
                noCache: true,
                minimumConfidence: minConf,
                spaceRecovery: options?.spaceRecovery ?? false,
              });
              const stripItems = (stripOut.results ?? (stripOut.lines ? stripOut.lines.flat() : [])).filter(
                (item) => item.text?.trim() && (item.confidence ?? 1) >= minConf,
              );
              recoveredBoxes = stripItems.map((item) => toOcrBox(item, stripCrop.left, stripCrop.top));
            } catch {
              recoveredBoxes = [];
            }
            addedRows.push(
              buildRecoveredBandRow(
                band,
                recoveredBoxes,
                baseRows,
                page.width,
                page.height,
                Boolean(tableCrop),
              ),
            );
          }

          const rowMidY = (r: RawRow): number => {
            const b = r.row_box ?? r.date_box ?? r.product_box;
            return b ? (b.y0 + b.y1) / 2 : Number.MAX_SAFE_INTEGER;
          };
          parsedPage.rows = [...baseRows, ...addedRows]
            .sort((a, b) => rowMidY(a) - rowMidY(b))
            .map((r, idx) => ({ ...r, row: idx + 1 }));
        }
      }

      rawPages.push(parsedPage);
    }
  } catch (err) {
    stage1Failed = true;
    throw err;
  } finally {
    await releaseStage1(stage1Failed);
  }

  const enableStage2 = options?.stage2 ?? (modelName === DEFAULT_PADDLE_MODEL);
  if (enableStage2) {
    const firstPass = collectPendingStage2Tasks(pages, rawPages, "primary");
    if (firstPass.tasks.length > 0) {
      options?.onProgress?.(`paddle:stage2:${STAGE2_PRIMARY_PRESET}`);
      await runStage2RecognitionPass(mod, STAGE2_PRIMARY_PRESET, pages, firstPass.tasks, firstPass.birthYear);

      const remaining = collectPendingStage2Tasks(pages, rawPages, "secondary");
      if (remaining.tasks.length > 0) {
        options?.onProgress?.(`paddle:stage2:${STAGE2_SECONDARY_PRESET}`);
        await runStage2RecognitionPass(mod, STAGE2_SECONDARY_PRESET, pages, remaining.tasks, remaining.birthYear);
      }
    }

    // Clear the unreadable-row placeholder marker if Stage 2 recovered readable text;
    // any still-missing field continues to be flagged low-confidence by normalizeExtractions.
    for (const raw of rawPages) {
      for (const row of raw.rows) {
        if (row.unclear_reason === "row present but unreadable" && (row.date_raw || row.product_raw)) {
          row.is_unclear = false;
          row.unclear_reason = null;
        }
      }
    }
  }

  for (let i = 0; i < pages.length; i++) {
    const raw = rawPages[i];
    if (!raw || raw.is_page1 || pages[i].isBlank) {
      continue;
    }
    const candidates = raw.rows.filter(
      (row) =>
        !row.has_stamp &&
        !row.has_signature &&
        Boolean(row.stamp_box) &&
        !SELF_REPORTED_STAMP_SKIP_RE.test(row.product_raw ?? "") &&
        !SELF_REPORTED_STAMP_SKIP_RE.test(row.date_raw ?? ""),
    );
    if (candidates.length === 0) {
      continue;
    }
    const hits = await detectStampInkInBoxes(
      pages[i],
      candidates.map((row) => row.stamp_box!),
    );
    for (let j = 0; j < candidates.length; j++) {
      if (hits[j]) {
        candidates[j].has_stamp = true;
      }
    }
  }

  return rawPages;
}
