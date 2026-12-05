import type { PixelBox, PreparedPage, PreparedSpread } from "./types";

function inferPageNumbers(fileName: string, index: number, isSpread: boolean): [number, number] {
  const pairMatch = fileName.match(/p(\d+)-(\d+)/i);
  if (pairMatch) {
    return [Number(pairMatch[1]), Number(pairMatch[2])];
  }
  const singleMatch = fileName.match(/p(\d+)/i);
  if (singleMatch) {
    const p = Number(singleMatch[1]);
    return [p, p + 1];
  }
  return isSpread ? [index * 2 + 1, index * 2 + 2] : [index + 1, index + 1];
}

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(bytes).toString("base64");
  }
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

/**
 * Inspects inner-table ink density across horizontal 2% bands (y = 22%..82%) to detect
 * completely blank pages and trim empty grid rows below the last filled entry.
 */
function analyzeTableInk(
  pixels: Uint8Array | Uint8ClampedArray,
  rw: number,
  rh: number,
  channels: number,
  side: PreparedPage["side"],
): { isBlank: boolean; cropBottomRatio: number } {
  const x0 = Math.round(rw * (side === "left" ? 0.20 : side === "right" ? 0.12 : 0.14));
  const x1 = Math.round(rw * (side === "left" ? 0.80 : side === "right" ? 0.72 : 0.86));
  let lastActiveBottom = 0;
  let activeBands = 0;

  for (let by = 0.22; by < 0.82; by += 0.02) {
    const y0 = Math.round(rh * by);
    const y1 = Math.min(rh, Math.round(rh * (by + 0.02)));
    let ink = 0;
    let total = 0;

    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const idx = (y * rw + x) * channels;
        const r = pixels[idx];
        const g = pixels[idx + 1];
        const b = pixels[idx + 2];
        const luma = 0.299 * r + 0.587 * g + 0.114 * b;
        const sat = Math.max(r, g, b) - Math.min(r, g, b);
        if (luma < 135 || (sat > 45 && luma < 175)) {
          ink++;
        }
        total++;
      }
    }

    if (ink / Math.max(1, total) > 0.005) {
      activeBands++;
      lastActiveBottom = by + 0.02;
    }
  }

  if (activeBands === 0) {
    return { isBlank: true, cropBottomRatio: 1 };
  }
  return {
    isBlank: false,
    cropBottomRatio: Math.min(0.93, Math.max(0.40, lastActiveBottom + 0.11)),
  };
}

interface RegionSpec {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  side: PreparedPage["side"];
  pageNumber: number;
  isBlank?: boolean;
}

function buildHalfPageRegions(
  w: number,
  h: number,
  fileName: string,
  index: number,
): RegionSpec[] {
  const isSpread = w > h * 1.15;
  const [leftNum, rightNum] = inferPageNumbers(fileName, index, isSpread);
  if (isSpread) {
    return [
      { sx: 0, sy: 0, sw: Math.round(w * 0.51), sh: h, side: "left", pageNumber: leftNum },
      { sx: Math.round(w * 0.49), sy: 0, sw: w - Math.round(w * 0.49), sh: h, side: "right", pageNumber: rightNum },
    ];
  }
  return [{ sx: 0, sy: 0, sw: w, sh: h, side: "single", pageNumber: leftNum }];
}

async function encodeRegionsBrowser(
  file: File,
  buildSpecs: (w: number, h: number) => RegionSpec[],
  maxDim: number,
  trimEmptyTable: boolean,
  page1MaxDim?: number,
): Promise<Array<{ width: number; height: number; jpegBuffer: Uint8Array; base64: string; spec: RegionSpec }>> {
  const bitmap = await createImageBitmap(file);
  try {
    const w = bitmap.width;
    const h = bitmap.height;
    const specs = buildSpecs(w, h);
    const out: Array<{ width: number; height: number; jpegBuffer: Uint8Array; base64: string; spec: RegionSpec }> = [];

    for (const spec of specs) {
      const targetSpec = { ...spec };
      if (trimEmptyTable && targetSpec.pageNumber !== 1) {
        const probeScale = Math.min(1, 480 / Math.max(targetSpec.sw, targetSpec.sh));
        const pw = Math.max(1, Math.round(targetSpec.sw * probeScale));
        const ph = Math.max(1, Math.round(targetSpec.sh * probeScale));
        const probeCanvas =
          typeof OffscreenCanvas !== "undefined"
            ? new OffscreenCanvas(pw, ph)
            : Object.assign(document.createElement("canvas"), { width: pw, height: ph });
        const pctx = probeCanvas.getContext("2d") as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
        if (pctx) {
          pctx.drawImage(bitmap, targetSpec.sx, targetSpec.sy, targetSpec.sw, targetSpec.sh, 0, 0, pw, ph);
          const imgData = pctx.getImageData(0, 0, pw, ph);
          const ink = analyzeTableInk(imgData.data, pw, ph, 4, targetSpec.side);
          if (ink.isBlank) {
            targetSpec.isBlank = true;
            out.push({ width: targetSpec.sw, height: targetSpec.sh, jpegBuffer: new Uint8Array(), base64: "", spec: targetSpec });
            continue;
          }
          targetSpec.sh = Math.max(1, Math.round(targetSpec.sh * ink.cropBottomRatio));
        }
      }

      const effectiveMaxDim = targetSpec.pageNumber === 1 && page1MaxDim ? page1MaxDim : maxDim;
      const scale = Math.min(1, effectiveMaxDim / Math.max(targetSpec.sw, targetSpec.sh));
      const outW = Math.max(1, Math.round(targetSpec.sw * scale));
      const outH = Math.max(1, Math.round(targetSpec.sh * scale));

      let blob: Blob;
      if (typeof OffscreenCanvas !== "undefined") {
        const canvas = new OffscreenCanvas(outW, outH);
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("2D context unavailable");
        ctx.drawImage(bitmap, targetSpec.sx, targetSpec.sy, targetSpec.sw, targetSpec.sh, 0, 0, outW, outH);
        blob = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.92 });
      } else {
        const canvas = document.createElement("canvas");
        canvas.width = outW;
        canvas.height = outH;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("2D context unavailable");
        ctx.drawImage(bitmap, targetSpec.sx, targetSpec.sy, targetSpec.sw, targetSpec.sh, 0, 0, outW, outH);
        blob = await new Promise<Blob>((resolve, reject) => {
          canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob failed"))), "image/jpeg", 0.92);
        });
      }

      const jpegBuffer = new Uint8Array(await blob.arrayBuffer());
      out.push({ width: outW, height: outH, jpegBuffer, base64: bytesToBase64(jpegBuffer), spec: targetSpec });
    }
    return out;
  } finally {
    bitmap.close();
  }
}

async function encodeRegionsNode(
  file: File,
  buildSpecs: (w: number, h: number) => RegionSpec[],
  maxDim: number,
  trimEmptyTable: boolean,
  page1MaxDim?: number,
): Promise<Array<{ width: number; height: number; jpegBuffer: Uint8Array; base64: string; spec: RegionSpec }>> {
  const pkg = "sharp";
  const sharpMod = await import(/* @vite-ignore */ pkg);
  const sharp = sharpMod.default ?? sharpMod;
  const inputBuffer = Buffer.from(await file.arrayBuffer());
  const meta = await sharp(inputBuffer).rotate().metadata();
  const w = meta.width ?? 0;
  const h = meta.height ?? 0;
  if (!w || !h) {
    throw new Error(`Unable to read image dimensions for ${file.name}`);
  }

  const specs = buildSpecs(w, h);
  const out: Array<{ width: number; height: number; jpegBuffer: Uint8Array; base64: string; spec: RegionSpec }> = [];

  for (const spec of specs) {
    const targetSpec = { ...spec };
    if (trimEmptyTable && targetSpec.pageNumber !== 1) {
      const probe = await sharp(inputBuffer)
        .rotate()
        .extract({ left: targetSpec.sx, top: targetSpec.sy, width: targetSpec.sw, height: targetSpec.sh })
        .resize(480, 480, { fit: "inside" })
        .raw()
        .toBuffer({ resolveWithObject: true });

      const ink = analyzeTableInk(
        probe.data,
        probe.info.width,
        probe.info.height,
        probe.info.channels,
        targetSpec.side,
      );
      if (ink.isBlank) {
        targetSpec.isBlank = true;
        out.push({ width: targetSpec.sw, height: targetSpec.sh, jpegBuffer: new Uint8Array(), base64: "", spec: targetSpec });
        continue;
      }
      targetSpec.sh = Math.max(1, Math.round(targetSpec.sh * ink.cropBottomRatio));
    }

    const effectiveMaxDim = targetSpec.pageNumber === 1 && page1MaxDim ? page1MaxDim : maxDim;
    const scale = Math.min(1, effectiveMaxDim / Math.max(targetSpec.sw, targetSpec.sh));
    const outW = Math.max(1, Math.round(targetSpec.sw * scale));
    const outH = Math.max(1, Math.round(targetSpec.sh * scale));

    const jpegBuf = await sharp(inputBuffer)
      .rotate()
      .extract({ left: targetSpec.sx, top: targetSpec.sy, width: targetSpec.sw, height: targetSpec.sh })
      .resize(outW, outH, { fit: "inside" })
      .jpeg({ quality: 92 })
      .toBuffer();

    const uint8 = new Uint8Array(jpegBuf);
    out.push({
      width: outW,
      height: outH,
      jpegBuffer: uint8,
      base64: Buffer.from(jpegBuf).toString("base64"),
      spec: targetSpec,
    });
  }
  return out;
}

async function encodeRegions(
  file: File,
  buildSpecs: (w: number, h: number) => RegionSpec[],
  maxDim: number,
  trimEmptyTable: boolean,
  page1MaxDim?: number,
) {
  return typeof createImageBitmap !== "undefined"
    ? encodeRegionsBrowser(file, buildSpecs, maxDim, trimEmptyTable, page1MaxDim)
    : encodeRegionsNode(file, buildSpecs, maxDim, trimEmptyTable, page1MaxDim);
}

/**
 * Splits double-page booklet photos into left/right pages and optionally trims blank table bottoms.
 */
export async function preparePages(
  images: File[],
  opts?: { maxDim?: number; page1MaxDim?: number; trimEmptyTable?: boolean },
): Promise<PreparedPage[]> {
  const maxDim = opts?.maxDim ?? 1024;
  const page1MaxDim = opts?.page1MaxDim;
  const trimEmptyTable = opts?.trimEmptyTable ?? false;
  const pages: PreparedPage[] = [];

  for (let i = 0; i < images.length; i++) {
    const file = images[i];
    const encoded = await encodeRegions(
      file,
      (w, h) => buildHalfPageRegions(w, h, file.name, i),
      maxDim,
      trimEmptyTable,
      page1MaxDim,
    );

    for (const item of encoded) {
      pages.push({
        fileName: file.name,
        pageNumber: item.spec.pageNumber,
        side: item.spec.side,
        width: item.width,
        height: item.height,
        isBlank: item.spec.isBlank,
        jpegBuffer: item.jpegBuffer,
        base64: item.base64,
      });
    }
  }

  return pages;
}

/**
 * Keeps full double-page spreads intact (1 resized JPEG per photo) for multi-column VLM reading.
 */
export async function prepareSpreads(images: File[], opts?: { maxDim?: number }): Promise<PreparedSpread[]> {
  const maxDim = opts?.maxDim ?? 1280;
  const spreads: PreparedSpread[] = [];

  for (let i = 0; i < images.length; i++) {
    const file = images[i];
    let isSpread = false;
    let leftPageNumber = i * 2 + 1;
    let rightPageNumber = i * 2 + 2;

    const [encoded] = await encodeRegions(
      file,
      (w, h) => {
        isSpread = w > h * 1.15;
        [leftPageNumber, rightPageNumber] = inferPageNumbers(file.name, i, isSpread);
        return [{ sx: 0, sy: 0, sw: w, sh: h, side: "single", pageNumber: leftPageNumber }];
      },
      maxDim,
      false,
    );

    spreads.push({
      fileName: file.name,
      isSpread,
      leftPageNumber,
      rightPageNumber,
      width: encoded.width,
      height: encoded.height,
      jpegBuffer: encoded.jpegBuffer,
      base64: encoded.base64,
    });
  }

  return spreads;
}

/**
 * Analyzes background-relative ink density and chromaticity inside a stamp-column box.
 * Separating chromatic ink from neutral luminance gradients prevents grey lighting shadows
 * or compact dark pen signatures from registering as an official colored stamp.
 */
export function analyzeStampInkPixels(
  pixels: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
  channels: number,
  box: PixelBox,
): { hasStampInk: boolean; inkRatio: number; chromaRatio: number; spanX: number; spanY: number } {
  const x0 = Math.max(0, Math.floor(box.x0));
  const y0 = Math.max(0, Math.floor(box.y0));
  const x1 = Math.min(width, Math.ceil(box.x1));
  const y1 = Math.min(height, Math.ceil(box.y1));
  const bw = x1 - x0;
  const bh = y1 - y0;

  if (bw < 8 || bh < 8 || channels < 3) {
    return { hasStampInk: false, inkRatio: 0, chromaRatio: 0, spanX: 0, spanY: 0 };
  }

  const rs: number[] = [];
  const gs: number[] = [];
  const bs: number[] = [];
  for (let y = y0; y < y1; y += 2) {
    for (let x = x0; x < x1; x += 2) {
      const idx = (y * width + x) * channels;
      rs.push(pixels[idx]);
      gs.push(pixels[idx + 1]);
      bs.push(pixels[idx + 2]);
    }
  }

  if (rs.length === 0) {
    return { hasStampInk: false, inkRatio: 0, chromaRatio: 0, spanX: 0, spanY: 0 };
  }

  rs.sort((a, b) => a - b);
  gs.sort((a, b) => a - b);
  bs.sort((a, b) => a - b);
  const p75 = Math.floor(rs.length * 0.75);
  const bgR = rs[p75];
  const bgG = gs[p75];
  const bgB = bs[p75];
  const bgLuma = 0.299 * bgR + 0.587 * bgG + 0.114 * bgB;

  let total = 0;
  let inkPx = 0;
  let chromaInkPx = 0;
  let minInkX = width;
  let maxInkX = 0;
  let minInkY = height;
  let maxInkY = 0;

  for (let y = y0; y < y1; y += 2) {
    for (let x = x0; x < x1; x += 2) {
      const idx = (y * width + x) * channels;
      const r = pixels[idx];
      const g = pixels[idx + 1];
      const b = pixels[idx + 2];
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      const dR = r - bgR;
      const dG = g - bgG;
      const dB = b - bgB;
      const dMean = (dR + dG + dB) / 3;
      const chromaShift = Math.hypot(dR - dMean, dG - dMean, dB - dMean);
      const darkness = bgLuma - luma;
      total++;

      if (darkness > 24 || (darkness > 12 && chromaShift > 14)) {
        inkPx++;
        if (x < minInkX) minInkX = x;
        if (x > maxInkX) maxInkX = x;
        if (y < minInkY) minInkY = y;
        if (y > maxInkY) maxInkY = y;
      }
      if (chromaShift > 16 && darkness > 10) {
        chromaInkPx++;
      }
    }
  }

  const inkRatio = inkPx / total;
  const chromaRatio = chromaInkPx / total;
  const spanX = inkPx > 0 ? (maxInkX - minInkX) / bw : 0;
  const spanY = inkPx > 0 ? (maxInkY - minInkY) / bh : 0;
  const hasStampInk = inkRatio >= 0.15 && chromaRatio >= 0.08 && spanX >= 0.50 && spanY >= 0.45;

  return { hasStampInk, inkRatio, chromaRatio, spanX, spanY };
}

/**
 * Decodes a prepared page once (browser canvas or Node sharp) and evaluates stamp-column boxes.
 */
export async function detectStampInkInBoxes(
  page: PreparedPage,
  boxes: ReadonlyArray<PixelBox>,
): Promise<boolean[]> {
  if (boxes.length === 0 || page.jpegBuffer.byteLength === 0) {
    return boxes.map(() => false);
  }

  if (typeof createImageBitmap !== "undefined") {
    const bitmap = await createImageBitmap(
      new Blob([new Uint8Array(page.jpegBuffer)], { type: "image/jpeg" }),
    );
    try {
      let ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null = null;
      if (typeof OffscreenCanvas !== "undefined") {
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
        ctx = canvas.getContext("2d");
      } else {
        const canvas = document.createElement("canvas");
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        ctx = canvas.getContext("2d");
      }
      if (!ctx) {
        throw new Error("2D context unavailable");
      }
      ctx.drawImage(bitmap, 0, 0);
      const imgData = ctx.getImageData(0, 0, bitmap.width, bitmap.height);
      return boxes.map(
        (box) => analyzeStampInkPixels(imgData.data, imgData.width, imgData.height, 4, box).hasStampInk,
      );
    } finally {
      bitmap.close();
    }
  }

  const pkg = "sharp";
  const sharpMod = await import(/* @vite-ignore */ pkg);
  const sharp = sharpMod.default ?? sharpMod;
  const { data, info } = await sharp(Buffer.from(page.jpegBuffer))
    .raw()
    .toBuffer({ resolveWithObject: true });

  return boxes.map(
    (box) => analyzeStampInkPixels(data, info.width, info.height, info.channels, box).hasStampInk,
  );
}

/**
 * Crops an in-memory JPEG data URL around a row box for pharmacist review UI (never persisted).
 */
export async function cropRowPreviewDataUrl(
  page: PreparedPage,
  box: PixelBox,
): Promise<string> {
  const padX = 18;
  const padY = 14;
  const left = Math.max(0, Math.floor(box.x0) - padX);
  const top = Math.max(0, Math.floor(box.y0) - padY);
  const right = Math.min(page.width, Math.ceil(box.x1) + padX);
  const bottom = Math.min(page.height, Math.ceil(box.y1) + padY);
  const cw = Math.max(1, right - left);
  const ch = Math.max(1, bottom - top);

  if (typeof createImageBitmap !== "undefined") {
    const bitmap = await createImageBitmap(
      new Blob([new Uint8Array(page.jpegBuffer)], { type: "image/jpeg" }),
    );
    try {
      let blob: Blob;
      if (typeof OffscreenCanvas !== "undefined") {
        const canvas = new OffscreenCanvas(cw, ch);
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("2D context unavailable");
        ctx.drawImage(bitmap, left, top, cw, ch, 0, 0, cw, ch);
        blob = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.88 });
      } else {
        const canvas = document.createElement("canvas");
        canvas.width = cw;
        canvas.height = ch;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("2D context unavailable");
        ctx.drawImage(bitmap, left, top, cw, ch, 0, 0, cw, ch);
        blob = await new Promise<Blob>((resolve, reject) => {
          canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob failed"))), "image/jpeg", 0.88);
        });
      }
      return `data:image/jpeg;base64,${bytesToBase64(new Uint8Array(await blob.arrayBuffer()))}`;
    } finally {
      bitmap.close();
    }
  }

  const pkg = "sharp";
  const sharpMod = await import(/* @vite-ignore */ pkg);
  const sharp = sharpMod.default ?? sharpMod;
  const buf = await sharp(Buffer.from(page.jpegBuffer))
    .extract({ left, top, width: cw, height: ch })
    .jpeg({ quality: 88 })
    .toBuffer();
  return `data:image/jpeg;base64,${buf.toString("base64")}`;
}
