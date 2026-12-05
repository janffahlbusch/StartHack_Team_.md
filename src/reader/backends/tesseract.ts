import { createWorker, setLogging } from "tesseract.js";
import type { PreparedPage, RawPageExtraction } from "../types";
import { parseOcrBoxesToPage, type OcrBox } from "./layout-parser";

function extractBoxesFromBlocks(data: unknown): OcrBox[] {
  const boxes: OcrBox[] = [];
  const pageData = data as {
    blocks?: Array<{
      paragraphs?: Array<{
        lines?: Array<{
          words?: Array<{ text: string; bbox: { x0: number; y0: number; x1: number; y1: number } }>;
        }>;
      }>;
    }>;
  };

  for (const block of pageData.blocks ?? []) {
    for (const para of block.paragraphs ?? []) {
      for (const line of para.lines ?? []) {
        for (const word of line.words ?? []) {
          if (word.text?.trim() && word.bbox) {
            boxes.push({
              text: word.text,
              x0: word.bbox.x0,
              y0: word.bbox.y0,
              x1: word.bbox.x1,
              y1: word.bbox.y1,
            });
          }
        }
      }
    }
  }
  return boxes;
}

/**
 * Reads booklet pages locally using Tesseract.js (deu+fra) in-browser or in Node.
 */
export async function readPagesWithTesseract(
  pages: ReadonlyArray<PreparedPage>,
  onProgress?: (stage: string) => void,
): Promise<RawPageExtraction[]> {
  setLogging(false);

  const workerOptions: Record<string, unknown> = {};
  if (typeof window === "undefined") {
    const pathMod = await import(/* @vite-ignore */ "node:path");
    const fsMod = await import(/* @vite-ignore */ "node:fs");
    const cacheDir = pathMod.resolve(process.cwd(), "node_modules", ".cache", "tesseract");
    fsMod.mkdirSync(cacheDir, { recursive: true });
    workerOptions.cachePath = cacheDir;
  }

  onProgress?.("tesseract:initializing");
  const worker = await createWorker(["deu", "fra"], undefined, workerOptions);

  try {
    const results: RawPageExtraction[] = [];
    for (let i = 0; i < pages.length; i++) {
      const page = pages[i];
      onProgress?.(`tesseract:page-${i + 1}/${pages.length}`);
      const input =
        typeof Buffer !== "undefined"
          ? Buffer.from(page.jpegBuffer)
          : new Blob([new Uint8Array(page.jpegBuffer)], { type: "image/jpeg" });

      const recognized = await worker.recognize(input, {}, { text: true, blocks: true });
      const boxes = extractBoxesFromBlocks(recognized.data);
      results.push(parseOcrBoxesToPage(boxes, page.width, page.height, page.side));
    }
    return results;
  } finally {
    await worker.terminate();
  }
}
