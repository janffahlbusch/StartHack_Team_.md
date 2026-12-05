import type { BookletPage1, Entry } from "../engine/types";

export type ReaderBackend = "auto" | "ollama" | "paddle" | "webgpu" | "tesseract";

export interface ReadBookletOptions {
  backend?: ReaderBackend;
  ollamaUrl?: string;
  ollamaModel?: string;
  ollamaMode?: "spread" | "page";
  paddleModel?: string;
  webgpuModel?: string;
  includeRowPreviews?: boolean;
  onProgress?: (stage: string) => void;
}

export interface ReadMeta {
  backend: Exclude<ReaderBackend, "auto">;
  model?: string;
  durationMs: number;
  perPageMs: number;
  fallbackReason?: string;
}

export interface ReadResult {
  page1: BookletPage1 | null;
  entries: Entry[]; // confirmed_by_pharmacist is always false here
  rowPreviews?: Record<string, string>;
  meta?: ReadMeta;
}

export interface PixelBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface PreparedPage {
  fileName: string;
  pageNumber: number;
  side: "left" | "right" | "single";
  width: number;
  height: number;
  isBlank?: boolean;
  jpegBuffer: Uint8Array;
  base64: string;
}

export interface PreparedSpread {
  fileName: string;
  isSpread: boolean;
  leftPageNumber: number;
  rightPageNumber: number;
  width: number;
  height: number;
  jpegBuffer: Uint8Array;
  base64: string;
}

export interface RawRow {
  row: number;
  date_raw: string | null;
  product_raw: string | null;
  dose_label?: string | null;
  lot?: string | null;
  has_stamp: boolean;
  has_signature?: boolean;
  is_handwritten?: boolean;
  is_unclear?: boolean;
  unclear_reason?: string | null;
  date_box?: PixelBox | null;
  product_box?: PixelBox | null;
  product_line_boxes?: PixelBox[];
  row_box?: PixelBox | null;
  stamp_box?: PixelBox | null;
}

export interface RawPage1 {
  birth_date_raw?: string | null;
  allergies_raw?: string | null;
  remarks_raw?: string | null;
  birth_date_box?: PixelBox | null;
}

export interface RawPageExtraction {
  is_page1: boolean;
  page1?: RawPage1 | null;
  page_heading_raw: string | null;
  rows: RawRow[];
}
