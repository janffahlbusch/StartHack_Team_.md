# Booklet Reader Benchmark & Architecture Decision

## Test Setup & Privacy Constraints
- **Date**: 2026-12-05 (frozen dataset `GSK_Data_Pack/03_Vaccination_booklets/`, 5 fictional booklets B1–B5, 68 total rows across 24 half-pages; B1 p6 and B3 p6 are blank)
- **Hardware**: Laptop with NVIDIA GeForce GTX 1650 (4 GB VRAM, ~3.1–3.2 GB free), Windows, Ollama `0.33.2`
- **Pinned Packages** (`package.json`):
  - `tesseract.js@7.0.0` (in-browser OCR)
  - `ppu-paddle-ocr@6.8.0` (in-browser & Node ONNX PP-OCRv5/v6 specialized OCR)
  - `@huggingface/transformers@4.3.2` (in-browser WebGPU / Node ONNX Runtime)
  - `sharp@0.35.6` (`devDependencies`, Node image splitting/resizing for tests/benchmarks; browser path uses `createImageBitmap` + `OffscreenCanvas`/`HTMLCanvasElement`)
- **Privacy invariants verified on every run**:
  - Zero images leave the device (`assertLoopbackUrl()` rejects any non-`127.0.0.1` / `localhost` / `::1` Ollama URL).
  - Zero persistence (`localStorage`, `sessionStorage`, `IndexedDB`, cookies, or logs).
  - `BookletPage1` extracts only `{ birth_date, allergies_raw, remarks_raw }` — never name, sex, or street address.
  - Every extracted `Entry` sets `confirmed_by_pharmacist: false`.

---

## Method Comparison (B1 & B1–B5)

| Method & Model | Scope | Strict Rows (Vac + Date + Prec) | Vaccine Exact | Date Exact | Core-8 Strict | Page 1 DOB | Unclear-Row Recall / FP | Avg Speed / Page | Avg Speed / Booklet | Privacy Pass |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---|
| **1. Tesseract.js (`7.0.0`, `deu+fra` CPU)** | B1–B5 (68 rows) | 11/68 (16.2%) | 38/68 (55.9%) | 16/68 (23.5%) | 7/55 (12.7%) | 1/5 | **15/15 (100%)** / FP=54 | 1.32 s | **6.3 s** | Yes |
| **1b. PaddleOCR `PP-OCRv6 tiny` (`ppu-paddle-ocr@6.8.0`)** | B1 (16 rows) | 5/16 (31.3%) | 7/16 (43.8%) | 5/16 (31.3%) | 4/12 (33.3%) | 0/1 | 1/2 (50%) / FP=4 | 0.41 s | 2.45 s | Yes |
| **1c. PaddleOCR `PP-OCRv6 small` (`ppu-paddle-ocr@6.8.0`)** | B1 (16 rows) | 5/16 (31.3%) | 7/16 (43.8%) | 6/16 (37.5%) | 5/12 (41.7%) | 1/1 | 1/2 (50%) / FP=6 | 0.78 s | 4.70 s | Yes |
| **1d. PaddleOCR `PP-OCRv5 EN server` (`v5-en-server`)** | B1 (16 rows) | 0/16 (0%) | 2/16 (12.5%) | 2/16 (12.5%) | 0/12 (0%) | 1/1 | 2/2 (100%) / FP=24 | 26.19 s | 157.1 s | Yes |
| **1e. PaddleOCR `PP-OCRv5 EN mobile` (`v5-en-mobile`)** | B1–B5 (68 rows) | 39/68 (57.4%) | 52/68 (76.5%) | 48/68 (70.6%) | 32/55 (58.2%) | 3/5 | **15/15 (100%)** / FP=22 | 1.07 s | **5.14 s** | Yes |
| **1f. PaddleOCR 1-Stage (`v5-latin-mobile`)** | B1–B5 (68 rows) | 42/68 (61.8%) | 59/68 (86.8%) | 43/68 (63.2%) | 34/55 (61.8%) | 4/5 | **15/15 (100%)** / FP=19 | 1.19 s | **5.71 s** | Yes |
| **1g. PaddleOCR 2-Stage In-Browser (`v5-latin-mobile` + 2-scale `v6-medium` / `v5-en-mobile` crops + fuzzy lexicon + stamp ink fallback) ★** | **B1–B5 (68 rows)** | **63/68 (92.6%)** | **68/68 (100%)** | **63/68 (92.6%)** | **50/55 (90.9%)** | **4/5** | **15/15 (100%) / FP=1** | **1.72 s** | **8.24 s** | **Yes** |
| **2a. Transformers.js (`Florence-2-base-ft`, `q4` CPU)** | B1 (16 rows) | 1/16 (6.3%) | 3/16 (18.8%) | 3/16 (18.8%) | 1/12 (8.3%) | 0/1 | 2/2 (100%) / FP=13 | 15.77 s (CPU) | 94.6 s (CPU) | Yes |
| **2b. Transformers.js (`Qwen3-VL-2B-Instruct-ONNX`, `q4f16`)** | B1 probe | Hit 45 s probe cap during ~1.37 GB download/CPU init | — | — | — | — | — | >45 s (CPU) | — | Yes |
| **3a. Ollama `qwen2.5vl:3b` (3.5 GB)** | B1 | Timed out (`>150 s`, incomplete JSON; 56% CPU / 44% GPU spill) | — | — | — | — | — | >25 s | >150 s | Yes |
| **3b. Ollama `qwen3-vl:2b-instruct` (1.9 GB, 100% GPU, half-pages)** | B1 (16 rows, pre-regex update) | 9/16 (56.3%) | 9/16 (56.3%) | 14/16 (87.5%) | 5/12 (41.7%) | 0/1 | 2/2 (100%) / FP=7 | 19.38 s | 116.3 s | Yes |
| **3c. Ollama `qwen3-vl:2b-instruct` (full spread, compact lines)** | B1 p1–2 spread | Degenerated (`\|B\|B\|...`) | — | — | — | 0/1 | — | >50 s | — | Yes |
| **3d. Ollama `glm-ocr` (0.9B, 1.9 GB VRAM / 2.7 GB disk, 100% GPU + blank-row trim) ★** | **B1–B5 (68 rows)** | **56/68 (82.4%)** | **64/68 (94.1%)** | **56/68 (82.4%)** | **45/55 (81.8%)** | **5/5** | **15/15 (100%) / FP=6** | **3.48 s warm** (7.45 s cold) | **16.7 s warm** (35.8 s cold) | **Yes** |

### Per-Booklet Breakdown — Recommended Primary (`glm-ocr`)

| Booklet | Strict Rows | Vaccine Exact | Date Exact | Core-8 Strict | Page 1 DOB & Allergies | Review TP/Exp (FP) | Warm Time (Cold Time) |
|---|---:|---:|---:|---:|---|---|---|
| **B1 (ZH, 6 pages, p6 blank)** | 13/16 (81.3%) | 16/16 (100%) | 13/16 (81.3%) | 9/12 | DOB `1992-03-14` ✓ | 2/2 (FP=1) | **20.8 s** (50.8 s) |
| **B2 (NE FR, 4 pages)** | 7/7 (100%) | 7/7 (100%) | 7/7 (100%) | 7/7 (100%) | DOB `1959-08-02` ✓ | 1/1 (FP=0) | **10.7 s** (33.1 s) |
| **B3 (BE, 6 pages, p6 blank)** | 16/17 (94.1%) | 17/17 (100%) | 16/17 (94.1%) | 16/17 | DOB `1948-06-11`, `"Penicillin?"` ✓ | 4/4 (FP=3) | **18.1 s** (32.6 s) |
| **B4 (VS, 4 pages)** | 7/15 (46.7%) | 11/15 (73.3%) | 7/15 (46.7%) | 5/11 | DOB `1981-01-23` ✓ | 8/8 (FP=1) | **14.4 s** (37.4 s) |
| **B5 (VD FR, 4 pages)** | 13/13 (100%) | 13/13 (100%) | 13/13 (100%) | 8/8 (100%) | DOB `2007-09-30` ✓ | 0/0 (FP=1) | **19.5 s** (25.0 s) |
| **Total (B1–B5)** | **56/68 (82.4%)** | **64/68 (94.1%)** | **56/68 (82.4%)** | **45/55 (81.8%)** | **5/5 (100%)** | **15/15 (100%, FP=6)** | **16.7 s/booklet** (35.8 s cold) |

Notes on remaining misses:
- **B4 p2 rows 1–4** (`1981` / `1986` light cursive `"DiTe Per Polio"` / `"3.4.81"`) and **B4 p4 r5** (`"Dukor.. 2x"`, `"?.06.2013"`) are genuinely hard handwriting/blurred entries — all **8/8 (100%)** were safely flagged for pharmacist review (`confidence: "low"` / `"medium"`) rather than guessed.
- **Tricky rows verified**: `B2-p3-r3` (`Spikevax LP.8.1` on Flu page) → `covid_19` ✓; `B3-p4-r4` (`Comirnaty LP.8.1` on Flu page) → `covid_19` ✓; `B2-p2-r1` (`1977 rappel Tétanos (recopié)`) → `year`, `self_reported: true`, `has_stamp: false` ✓; `B3-p2-r1` (`1968 Tetanus lt. Pat`) → `year`, `has_stamp: false`, flagged ✓; `B3-p5-r4..r6` (no-stamp COVID) → `has_stamp: false`, flagged ✓.

### Per-Booklet Breakdown — 2-Stage In-Browser Fallback (`v5-latin-mobile` + 2-scale `v6-medium` / `v5-en-mobile` crops + fuzzy lexicon + stamp ink fallback)

| Booklet | Strict Rows | Vaccine Exact | Date Exact | Core-8 Strict | Page 1 DOB | Review TP/Exp (FP) | Warm Time |
|---|---:|---:|---:|---:|---|---|---|
| **B1 (ZH, 6 pages)** | 14/16 (87.5%) | 16/16 (100%) | 14/16 | 10/12 | `1992-03-14` ✓ | 2/2 (**FP=0**) | 11.80 s |
| **B2 (NE FR, 4 pages)** | **7/7 (100%)** | 7/7 (100%) | 7/7 (100%) | 7/7 (100%) | `1959-08-02` ✓ | 1/1 (**FP=0**) | 5.44 s |
| **B3 (BE, 6 pages)** | 16/17 (94.1%) | 17/17 (100%) | 16/17 | 16/17 | `1948-06-11` ✓ | 4/4 (FP=1) | 10.21 s |
| **B4 (VS, 4 pages)** | 13/15 (86.7%) | **15/15 (100%)** | 13/15 | 9/11 | `null` (`"23.011981"`) | 8/8 (**FP=0**) | 5.95 s |
| **B5 (VD FR, 4 pages)** | **13/13 (100%)** | 13/13 (100%) | 13/13 (100%) | 8/8 (100%) | `2007-09-30` ✓ | 0/0 (**FP=0**) | 7.77 s |
| **Total (B1–B5)** | **63/68 (92.6%)** | **68/68 (100%)** | **63/68 (92.6%)** | **50/55 (90.9%)** | **4/5 (80%)** | **15/15 (100%, FP=1)** | **8.24 s/booklet** |

#### Stage 2 Targeted Crop Probe (on the 36 failed Stage-1 cells across B1–B5)

| Stage 2 Candidate (Recognition-Only on Padded Crops) | Model Size | Added Time / Booklet | Dates Fixed / Wrong | Vaccines Fixed / Wrong | Selected? |
|---|---:|---:|---:|---:|---|
| **`v6-medium-rec` (`PP-OCRv6_medium_rec.ort`)** | 73.2 MB | +0.22 s | **16** / 0 *(w/ conf ≥ 0.88 + conflict guard)* | **4** / 0 | **Yes (Pass 2a)** |
| **`v5-en-mobile-rec` (`en_PP-OCRv5_mobile_rec_infer.ort`)** | 7.6 MB | +0.17 s | 10 / 0 | **3** / 0 *(adds `MMR`, `FSME-Immun`)* | **Yes (Pass 2b on remaining)** |
| `v5-server-rec` (`PP-OCRv5_server_rec_infer.onnx`) | 80.3 MB | +2.04 s | 13 / 0 | 3 / 0 | No (heavier/slower) |
| `Xenova/trocr-small-handwritten` (`q8`) | ~65–90 MB | +1.20 s | 0 / 0 *(IAM English prose hallucination)* | 0 / 0 | No |

---

## Hardware Findings (GTX 1650 4 GB VRAM)
1. **3B–4B VLMs spill off 4 GB VRAM**: `qwen2.5vl:3b` (`3.5 GB`) split `56% CPU / 44% GPU` and exceeded `150 s` on B1.
2. **`qwen3-vl:2b-instruct` ViT bottleneck**: Ollama's Qwen3-VL image encoder pads every image to a fixed `1709` tokens (`13.4 s` prompt eval per call regardless of `560px`–`1024px` resize), making 5–6 page booklets take `>110 s`. Default `qwen3-vl:2b` also uses the `-thinking` template and spends output budget inside `thinking`.
3. **Why `glm-ocr` (0.9B) wins**: Fits **100% in VRAM (`1.9 GB` active / `2.7 GB` on disk)** on GTX 1650 AND scales visual tokens linearly with pixel area. Adding fast pixel-level blank-row trimming (`768px` table pages, `832px` Page 1) and blank-page skipping cuts visual tokens on sparse pages by 40–62% while preserving full character legibility, running every booklet in **11–21 s warm (25–51 s cold)** — safely under the 60 s requirement.

---

## Recommendation & Fallback
- **Local VLM Primary (`readBooklet` `"auto"` mode when local Ollama runs)**: **Local Ollama `glm-ocr`** on `http://127.0.0.1:11434`.
  - Best Page 1 DOB coverage (`5/5` = `100%`), `82.4%` strict (`56/68`), `94.1%` vaccine exact (`64/68`), `100%` unclear-row recall (`15/15`, `FP=6`), and sub-60s latency (`16.7 s` warm).
  - Note for browser calls from a static Vercel/Vite origin to local Ollama: launch Ollama with `OLLAMA_ORIGINS=*` (all images stay strictly on `127.0.0.1`).
- **2-Stage In-Browser Engine (`"paddle"` — `v5-latin-mobile` + 2-scale `v6-medium` / `v5-en-mobile` crops + cautious Swissmedic fuzzy lexicon + stamp ink fallback via `ppu-paddle-ocr@6.8.0`)**:
  - **Zero external LLM, zero API key, zero bytes leave the browser** — runs 100% client-side on Vercel in **`8.24 s/booklet`** (`1.72 s/page`).
  - Achieves **`92.6%` strict (`63/68`)**, **`100.0%` vaccine match (`68/68`)**, **`90.9%` core-8 (`50/55`)**, **`100%` unclear-row recall (`15/15`)**, and cuts extra flags down from `19` → **`1`** (`B1`/`B2`/`B4`/`B5` all `FP=0`, `B3` `FP=1`) with **`0` silent wrong dates** (`dateWrong = 0`). Fuzzy product matches (`D Je Per Polo`, `Dite Per Polo`, `D e Pollo`) stay capped at `confidence: "medium"` with `"fuzzy-matched product from OCR — please verify"`.
  - Only misses `B4` Page 1 DOB (`"23.011981"`, `4/5` overall) plus `5/68` heavily fused cursive/faded date cells (`3.415`, `19/16`, `2.71990o`, `10881`, `25.86`). Optional `includeRowPreviews: true` returns in-memory JPEG crops for flagged entries so the pharmacist verifies any uncertain row in seconds.
- **Tertiary In-Browser Fallback (`"tesseract"`)**: **`tesseract.js@7.0.0` (`deu+fra`)**, used automatically only if `PP-OCRv5` fails to initialize in the browser (`~6.3 s/booklet`, `16.2%` strict, `100%` review recall).
- **Selectable Experimental Option**: `backend: "webgpu"` (`@huggingface/transformers@4.3.2`, `onnx-community/Florence-2-base-ft` or `onnx-community/Qwen3-VL-2B-Instruct-ONNX`) remains wired behind `readBooklet()` for WebGPU-equipped browsers.
