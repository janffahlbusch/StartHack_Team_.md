// Booklet reader (Maxi). Turns photos into unconfirmed entries.
// Keep the method behind this one function so it can be swapped
// (in-browser OCR, on-device model, or a self-hosted model).
// Never persist or log the image or the extracted data.
import type { BookletPage1, Entry } from "../engine/types";

export interface ReadResult {
  page1: BookletPage1 | null;
  entries: Entry[]; // confirmed_by_pharmacist is always false here
}

export async function readBooklet(_images: File[]): Promise<ReadResult> {
  return { page1: null, entries: [] };
}
