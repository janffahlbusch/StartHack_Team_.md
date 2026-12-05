import type { PreparedPage, PreparedSpread, RawPageExtraction } from "../types";
import {
  BOOKLET_VLM_PROMPT,
  PAGE_EXTRACTION_JSON_SCHEMA,
  parseCompactSpreadLines,
  parseVlmJson,
  SPREAD_COMPACT_PROMPT,
} from "./vlm-prompt";

export const DEFAULT_OLLAMA_URL = "http://127.0.0.1:11434";
export const DEFAULT_OLLAMA_MODEL = "glm-ocr";

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

/**
 * Verifies that an Ollama endpoint strictly points to loopback so images never leave the device.
 */
export function assertLoopbackUrl(urlString: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(urlString);
  } catch {
    throw new Error(`Invalid Ollama URL: ${urlString}`);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`Unsupported Ollama URL protocol: ${parsed.protocol}`);
  }
  if (!LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase())) {
    throw new Error(
      `Refusing non-local Ollama host "${parsed.hostname}": photos must never leave the device.`,
    );
  }
  return parsed;
}

export interface OllamaAvailability {
  available: boolean;
  modelInstalled: boolean;
  availableModels: string[];
}

/**
 * Checks whether a local Ollama daemon is reachable and whether the requested model tag is installed.
 */
export async function checkOllama(
  ollamaUrl: string = DEFAULT_OLLAMA_URL,
  model: string = DEFAULT_OLLAMA_MODEL,
): Promise<OllamaAvailability> {
  const base = assertLoopbackUrl(ollamaUrl);
  const tagsUrl = new URL("/api/tags", base);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 1500);

  try {
    const res = await fetch(tagsUrl, { signal: controller.signal });
    if (!res.ok) {
      return { available: false, modelInstalled: false, availableModels: [] };
    }
    const data = (await res.json()) as { models?: Array<{ name?: string }> };
    const availableModels = (data.models ?? []).map((m) => m.name ?? "").filter(Boolean);
    const modelInstalled = availableModels.some(
      (installed) => installed === model || installed.startsWith(`${model}:`),
    );
    return { available: true, modelInstalled, availableModels };
  } catch {
    return { available: false, modelInstalled: false, availableModels: [] };
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Reads booklet pages via a local Ollama vision model running strictly on loopback.
 */
export async function readPagesWithOllama(
  pages: ReadonlyArray<PreparedPage>,
  opts?: {
    ollamaUrl?: string;
    model?: string;
    onProgress?: (stage: string) => void;
  },
): Promise<RawPageExtraction[]> {
  const base = assertLoopbackUrl(opts?.ollamaUrl ?? DEFAULT_OLLAMA_URL);
  const model = opts?.model ?? DEFAULT_OLLAMA_MODEL;
  const chatUrl = new URL("/api/chat", base);

  const results: RawPageExtraction[] = [];
  for (let i = 0; i < pages.length; i++) {
    const page = pages[i];
    opts?.onProgress?.(`ollama:${model}:page-${i + 1}/${pages.length}`);

    const res = await fetch(chatUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        stream: false,
        think: false,
        format: PAGE_EXTRACTION_JSON_SCHEMA,
        options: {
          temperature: 0,
          num_ctx: 3072,
          num_predict: 1024,
        },
        messages: [
          {
            role: "user",
            content: BOOKLET_VLM_PROMPT,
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
    results.push(parseVlmJson(payload.message?.content ?? ""));
  }

  return results;
}

/**
 * Reads full double-page spreads in 1 Ollama call per photo using the ultra-compact line protocol.
 */
export async function readSpreadsWithOllama(
  spreads: ReadonlyArray<PreparedSpread>,
  opts?: {
    ollamaUrl?: string;
    model?: string;
    onProgress?: (stage: string) => void;
  },
): Promise<Array<{ page: PreparedPage; raw: RawPageExtraction }>> {
  const base = assertLoopbackUrl(opts?.ollamaUrl ?? DEFAULT_OLLAMA_URL);
  const model = opts?.model ?? DEFAULT_OLLAMA_MODEL;
  const chatUrl = new URL("/api/chat", base);

  const paired: Array<{ page: PreparedPage; raw: RawPageExtraction }> = [];
  for (let i = 0; i < spreads.length; i++) {
    const spread = spreads[i];
    opts?.onProgress?.(`ollama:${model}:spread-${i + 1}/${spreads.length}`);

    const res = await fetch(chatUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        stream: false,
        think: false,
        options: {
          temperature: 0,
          num_ctx: 3072,
          num_predict: 800,
        },
        messages: [
          {
            role: "user",
            content: SPREAD_COMPACT_PROMPT,
            images: [spread.base64],
          },
        ],
      }),
    });

    if (!res.ok) {
      const bodyText = await res.text().catch(() => "");
      throw new Error(`Ollama /api/chat failed (${res.status}): ${bodyText}`);
    }

    const payload = (await res.json()) as { message?: { content?: string } };
    const { left, right } = parseCompactSpreadLines(payload.message?.content ?? "");

    if (spread.isSpread) {
      paired.push(
        {
          page: {
            fileName: spread.fileName,
            pageNumber: spread.leftPageNumber,
            side: "left",
            width: Math.round(spread.width / 2),
            height: spread.height,
            jpegBuffer: spread.jpegBuffer,
            base64: "",
          },
          raw: left,
        },
        {
          page: {
            fileName: spread.fileName,
            pageNumber: spread.rightPageNumber,
            side: "right",
            width: Math.round(spread.width / 2),
            height: spread.height,
            jpegBuffer: spread.jpegBuffer,
            base64: "",
          },
          raw: right,
        },
      );
    } else {
      paired.push({
        page: {
          fileName: spread.fileName,
          pageNumber: spread.leftPageNumber,
          side: "single",
          width: spread.width,
          height: spread.height,
          jpegBuffer: spread.jpegBuffer,
          base64: "",
        },
        raw: left.is_page1 || left.rows.length >= right.rows.length ? left : right,
      });
    }
  }

  return paired;
}
