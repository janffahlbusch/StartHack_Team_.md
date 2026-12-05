import type { PreparedPage, RawPageExtraction } from "../types";
import { parseOcrBoxesToPage, type OcrBox } from "./layout-parser";
import { BOOKLET_VLM_PROMPT, parseVlmJson } from "./vlm-prompt";

export const DEFAULT_WEBGPU_MODEL = "onnx-community/Florence-2-base-ft";
export const QWEN3_VL_WEBGPU_MODEL = "onnx-community/Qwen3-VL-2B-Instruct-ONNX";

async function configureNodeCache(env: { cacheDir?: string | null }): Promise<void> {
  if (typeof window === "undefined") {
    const pathMod = await import(/* @vite-ignore */ "node:path");
    const fsMod = await import(/* @vite-ignore */ "node:fs");
    const cacheDir = pathMod.resolve(process.cwd(), "node_modules", ".cache", "huggingface");
    fsMod.mkdirSync(cacheDir, { recursive: true });
    env.cacheDir = cacheDir;
  }
}

function detectDevice(): "webgpu" | "cpu" {
  if (typeof navigator !== "undefined" && "gpu" in navigator) {
    return "webgpu";
  }
  return "cpu";
}

function quadBoxesToOcrBoxes(labels: unknown[], quadBoxes: unknown[]): OcrBox[] {
  const out: OcrBox[] = [];
  for (let i = 0; i < labels.length; i++) {
    const text = String(labels[i] ?? "").trim();
    const coords = quadBoxes[i];
    if (!text || !Array.isArray(coords) || coords.length < 8) {
      continue;
    }
    const xs = [coords[0], coords[2], coords[4], coords[6]].map(Number);
    const ys = [coords[1], coords[3], coords[5], coords[7]].map(Number);
    out.push({
      text,
      x0: Math.min(...xs),
      y0: Math.min(...ys),
      x1: Math.max(...xs),
      y1: Math.max(...ys),
    });
  }
  return out;
}

async function runFlorence2(
  pages: ReadonlyArray<PreparedPage>,
  modelId: string,
  device: "webgpu" | "cpu",
  onProgress?: (stage: string) => void,
): Promise<RawPageExtraction[]> {
  const { AutoProcessor, Florence2ForConditionalGeneration, RawImage } = await import(
    "@huggingface/transformers"
  );

  onProgress?.(`webgpu:loading:${modelId}`);
  const processor = await AutoProcessor.from_pretrained(modelId);
  const model = await Florence2ForConditionalGeneration.from_pretrained(modelId, {
    dtype:
      device === "webgpu"
        ? {
            embed_tokens: "fp16",
            vision_encoder: "fp16",
            encoder_model: "q4",
            decoder_model_merged: "q4",
          }
        : "q4",
    device,
  });

  const task = "<OCR_WITH_REGION>";
  const prompts = (processor as unknown as { construct_prompts: (t: string) => string[] }).construct_prompts(task);
  const results: RawPageExtraction[] = [];

  try {
    for (let i = 0; i < pages.length; i++) {
      const page = pages[i];
      onProgress?.(`webgpu:${modelId}:page-${i + 1}/${pages.length}`);
      const blob = new Blob([new Uint8Array(page.jpegBuffer)], { type: "image/jpeg" });
      const image = await RawImage.fromBlob(blob);
      const inputs = await processor(image, prompts);
      const generatedIds = await model.generate({
        ...(inputs as Record<string, unknown>),
        max_new_tokens: 1024,
      });
      const decoded = processor.batch_decode(generatedIds as Parameters<typeof processor.batch_decode>[0], {
        skip_special_tokens: false,
      })[0];
      const post = (
        processor as unknown as {
          post_process_generation: (
            text: string,
            t: string,
            size: [number, number],
          ) => Record<string, { labels?: unknown[]; quad_boxes?: unknown[] }>;
        }
      ).post_process_generation(decoded, task, image.size);

      const regionData = post[task] ?? {};
      const boxes = quadBoxesToOcrBoxes(regionData.labels ?? [], regionData.quad_boxes ?? []);
      results.push(parseOcrBoxesToPage(boxes, image.width, image.height, page.side));
    }
    return results;
  } finally {
    await (model as unknown as { dispose?: () => Promise<void> }).dispose?.();
  }
}

async function runQwen3VL(
  pages: ReadonlyArray<PreparedPage>,
  modelId: string,
  device: "webgpu" | "cpu",
  onProgress?: (stage: string) => void,
): Promise<RawPageExtraction[]> {
  const { AutoProcessor, Qwen3VLForConditionalGeneration, RawImage } = await import(
    "@huggingface/transformers"
  );

  onProgress?.(`webgpu:loading:${modelId}`);
  const processor = await AutoProcessor.from_pretrained(modelId);
  const model = await Qwen3VLForConditionalGeneration.from_pretrained(modelId, {
    dtype: device === "webgpu" ? "q4f16" : "q4",
    device,
  });

  const results: RawPageExtraction[] = [];
  try {
    for (let i = 0; i < pages.length; i++) {
      const page = pages[i];
      onProgress?.(`webgpu:${modelId}:page-${i + 1}/${pages.length}`);
      const blob = new Blob([new Uint8Array(page.jpegBuffer)], { type: "image/jpeg" });
      const image = await RawImage.fromBlob(blob);

      const messages = [
        {
          role: "user",
          content: [{ type: "image" }, { type: "text", text: BOOKLET_VLM_PROMPT }],
        },
      ];
      const prompt = processor.apply_chat_template(messages, { add_generation_prompt: true }) as string;
      const inputs = (await processor(prompt, image)) as Record<string, unknown> & {
        input_ids: { dims: number[] };
      };
      const generatedIds = (await model.generate({
        ...inputs,
        max_new_tokens: 900,
        do_sample: false,
      })) as { slice: (a: null, b: [number, null]) => unknown };

      const promptLen = inputs.input_ids.dims[1];
      const trimmed = generatedIds.slice(null, [promptLen, null]);
      const decoded = processor.batch_decode(trimmed as Parameters<typeof processor.batch_decode>[0], {
        skip_special_tokens: true,
      })[0];

      try {
        results.push(parseVlmJson(decoded));
      } catch {
        results.push({ is_page1: false, page_heading_raw: null, rows: [] });
      }
    }
    return results;
  } finally {
    await (model as unknown as { dispose?: () => Promise<void> }).dispose?.();
  }
}

/**
 * Reads booklet pages locally in-browser via WebGPU (or ONNX CPU in Node) with Transformers.js.
 */
export async function readPagesWithWebGpu(
  pages: ReadonlyArray<PreparedPage>,
  opts?: {
    model?: string;
    onProgress?: (stage: string) => void;
  },
): Promise<RawPageExtraction[]> {
  const { env, LogLevel } = await import("@huggingface/transformers");
  env.logLevel = LogLevel.ERROR;
  await configureNodeCache(env);

  const modelId = opts?.model ?? DEFAULT_WEBGPU_MODEL;
  const device = detectDevice();

  if (/qwen/i.test(modelId)) {
    return runQwen3VL(pages, modelId, device, opts?.onProgress);
  }
  return runFlorence2(pages, modelId, device, opts?.onProgress);
}
