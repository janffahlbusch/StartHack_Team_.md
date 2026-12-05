// Booklet reader (Maxi). Turns photos into unconfirmed entries.
// Keep the method behind this one function so it can be swapped
// (in-browser OCR, on-device model, or local Ollama model).
// Never persist or log the image or the extracted data.
import { GLM_OCR_MODEL, readPagesWithGlmOcr } from "./backends/glm-ocr";
import {
  checkOllama,
  DEFAULT_OLLAMA_MODEL,
  DEFAULT_OLLAMA_URL,
  readPagesWithOllama,
  readSpreadsWithOllama,
} from "./backends/ollama";
import { DEFAULT_PADDLE_MODEL, readPagesWithPaddle } from "./backends/paddle";
import { readPagesWithTesseract } from "./backends/tesseract";
import { DEFAULT_WEBGPU_MODEL, readPagesWithWebGpu } from "./backends/webgpu";
import { normalizeExtractions } from "./normalize";
import { cropRowPreviewDataUrl, preparePages, prepareSpreads } from "./preprocess";
import type { PreparedPage, RawPageExtraction, ReadBookletOptions, ReadResult, ReaderBackend } from "./types";

export type { ReadBookletOptions, ReadMeta, ReadResult, ReaderBackend } from "./types";

async function runBackend(
  backend: Exclude<ReaderBackend, "auto">,
  images: File[],
  options?: ReadBookletOptions,
): Promise<{ paired: Array<{ page: PreparedPage; raw: RawPageExtraction }>; model?: string }> {
  if (backend === "ollama") {
    const model = options?.ollamaModel ?? DEFAULT_OLLAMA_MODEL;
    const ollamaUrl = options?.ollamaUrl ?? DEFAULT_OLLAMA_URL;

    if (model.startsWith(GLM_OCR_MODEL)) {
      const pages = await preparePages(images, { maxDim: 768, page1MaxDim: 832, trimEmptyTable: true });
      const rawPages = await readPagesWithGlmOcr(pages, {
        ollamaUrl,
        model,
        onProgress: options?.onProgress,
      });
      return {
        paired: pages.map((page, i) => ({
          page,
          raw: rawPages[i] ?? { is_page1: false, page_heading_raw: null, rows: [] },
        })),
        model,
      };
    }

    const mode = options?.ollamaMode ?? "spread";

    if (mode === "spread") {
      const spreads = await prepareSpreads(images, { maxDim: 1280 });
      const paired = await readSpreadsWithOllama(spreads, {
        ollamaUrl,
        model,
        onProgress: options?.onProgress,
      });
      return { paired, model };
    }

    const pages = await preparePages(images, { maxDim: 1024 });
    const rawPages = await readPagesWithOllama(pages, {
      ollamaUrl,
      model,
      onProgress: options?.onProgress,
    });
    return {
      paired: pages.map((page, i) => ({
        page,
        raw: rawPages[i] ?? { is_page1: false, page_heading_raw: null, rows: [] },
      })),
      model,
    };
  }

  if (backend === "paddle") {
    const requestedModel = options?.paddleModel ?? DEFAULT_PADDLE_MODEL;
    const pages = await preparePages(images, { maxDim: 1600 });
    const rawPages = await readPagesWithPaddle(pages, {
      model: requestedModel,
      onProgress: options?.onProgress,
    });
    const modelLabel =
      requestedModel === DEFAULT_PADDLE_MODEL
        ? `${requestedModel}+v6-medium`
        : requestedModel;
    return {
      paired: pages.map((page, i) => ({
        page,
        raw: rawPages[i] ?? { is_page1: false, page_heading_raw: null, rows: [] },
      })),
      model: modelLabel,
    };
  }

  if (backend === "webgpu") {
    const model = options?.webgpuModel ?? DEFAULT_WEBGPU_MODEL;
    const pages = await preparePages(images, { maxDim: 1024 });
    const rawPages = await readPagesWithWebGpu(pages, {
      model,
      onProgress: options?.onProgress,
    });
    return {
      paired: pages.map((page, i) => ({
        page,
        raw: rawPages[i] ?? { is_page1: false, page_heading_raw: null, rows: [] },
      })),
      model,
    };
  }

  const pages = await preparePages(images, { maxDim: 1400 });
  const rawPages = await readPagesWithTesseract(pages, options?.onProgress);
  return {
    paired: pages.map((page, i) => ({
      page,
      raw: rawPages[i] ?? { is_page1: false, page_heading_raw: null, rows: [] },
    })),
    model: "tesseract.js@7.0.0",
  };
}

/**
 * Reads vaccination booklet photos on-device and returns unconfirmed Entry[] + BookletPage1.
 */
export async function readBooklet(
  images: File[],
  options?: ReadBookletOptions,
): Promise<ReadResult> {
  if (images.length === 0) {
    return { page1: null, entries: [] };
  }

  const startMs = Date.now();
  const requested = options?.backend ?? "auto";

  let fallbackReason: string | undefined;
  let candidates: Array<Exclude<ReaderBackend, "auto">>;

  if (requested === "auto") {
    const ollamaUrl = options?.ollamaUrl ?? DEFAULT_OLLAMA_URL;
    const ollamaModel = options?.ollamaModel ?? DEFAULT_OLLAMA_MODEL;
    const status = await checkOllama(ollamaUrl, ollamaModel);
    if (status.available && status.modelInstalled) {
      candidates = ["ollama", "paddle", "tesseract"];
    } else {
      candidates = ["paddle", "tesseract"];
      fallbackReason = status.available
        ? `Ollama model "${ollamaModel}" not installed`
        : "Local Ollama daemon not reachable";
    }
  } else {
    candidates = [requested];
  }

  let chosenBackend: Exclude<ReaderBackend, "auto"> = candidates[0];
  let paired: Array<{ page: PreparedPage; raw: RawPageExtraction }> = [];
  let model: string | undefined;

  for (let i = 0; i < candidates.length; i++) {
    const candidate = candidates[i];
    try {
      const out = await runBackend(candidate, images, options);
      chosenBackend = candidate;
      paired = out.paired;
      model = out.model;
      break;
    } catch (err) {
      if (i === candidates.length - 1) {
        throw err;
      }
      const errMsg = err instanceof Error ? err.message : `${candidate} reader backend failed`;
      fallbackReason = fallbackReason ? `${fallbackReason}; ${errMsg}` : errMsg;
    }
  }

  const normalized = normalizeExtractions(paired);
  let rowPreviews: Record<string, string> | undefined;

  if (options?.includeRowPreviews) {
    const previews: Record<string, string> = {};
    for (const entry of normalized.entries) {
      const flagged =
        entry.confidence !== "high" ||
        entry.issues.length > 0 ||
        !entry.has_stamp ||
        entry.self_reported ||
        entry.date === null ||
        entry.vaccine === "unknown";
      if (!flagged || entry.source.kind !== "booklet") {
        continue;
      }
      const { file, page: pageNum, row: rowNum } = entry.source;
      const item = paired.find((p) => p.page.fileName === file && p.page.pageNumber === pageNum);
      const rawRow = item?.raw.rows.find((r) => r.row === rowNum);
      if (item && rawRow?.row_box) {
        previews[entry.entry_id] = await cropRowPreviewDataUrl(item.page, rawRow.row_box);
      }
    }
    rowPreviews = previews;
  }

  const durationMs = Date.now() - startMs;

  return {
    page1: normalized.page1,
    entries: normalized.entries,
    ...(rowPreviews ? { rowPreviews } : {}),
    meta: {
      backend: chosenBackend,
      model,
      durationMs,
      perPageMs: Math.round(durationMs / Math.max(1, paired.length)),
      fallbackReason,
    },
  };
}
