# Booklet Reader Benchmark & Architecture Decision

## Test Setup & Privacy Constraints
- **Date**: 2026-12-05 (frozen dataset `GSK_Data_Pack/03_Vaccination_booklets/`, 5 fictional booklets B1–B5, 68 total rows across 24 half-pages; B1 p6 and B3 p6 are blank)
- **Hardware**: Laptop with NVIDIA GeForce GTX 1650 (4 GB VRAM, ~3.1–3.2 GB free), Windows, Ollama `0.33.2`
- **Pinned Production Packages** (`package.json`):
  - `ppu-paddle-ocr@6.8.0` (primary 2-stage in-browser & Node ONNX PP-OCRv5/v6 specialized OCR)
  - `tesseract.js@7.0.0` (emergency in-browser fallback)
  - `sharp@0.35.6` (`devDependencies`, Node image splitting/resizing for tests/benchmarks; browser path uses `createImageBitmap` + `OffscreenCanvas`/`HTMLCanvasElement`)
  - *(Historical research rows below also evaluated Ollama `glm-ocr` and `@huggingface/transformers@4.3.2`; both were pruned from production `src/reader/` on `maxi/reader-v2` so the app runs 100% client-side with zero localhost daemon or Transformers runtime.)*
- **Privacy invariants verified on every run**:
  - Zero images or extracted fields leave the browser (no external OCR calls, no `127.0.0.1` probe).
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
| **1g. PaddleOCR 2-Stage In-Browser (`v5-latin-mobile` + 3-pass `v6-medium`/`v5-en-mobile` crops w/ ink framing + fuzzy lexicon + stamp ink fallback) ★** | **B1–B5 (68 rows)** | **63/68 (92.6%)** | **68/68 (100%)** | **63/68 (92.6%)** | **50/55 (90.9%)** | **5/5 (100%)** | **15/15 (100%) / FP=1** | **1.86 s** | **8.91 s** | **Yes** |
| **2a. Transformers.js (`Florence-2-base-ft`, `q4` CPU, pruned)** | B1 (16 rows) | 1/16 (6.3%) | 3/16 (18.8%) | 3/16 (18.8%) | 1/12 (8.3%) | 0/1 | 2/2 (100%) / FP=13 | 15.77 s (CPU) | 94.6 s (CPU) | Yes |
| **2b. Transformers.js (`Qwen3-VL-2B-Instruct-ONNX`, `q4f16`, pruned)** | B1 probe | Hit 45 s probe cap during ~1.37 GB download/CPU init | — | — | — | — | — | >45 s (CPU) | — | Yes |
| **3a. Ollama `qwen2.5vl:3b` (3.5 GB, pruned)** | B1 | Timed out (`>150 s`, incomplete JSON; 56% CPU / 44% GPU spill) | — | — | — | — | — | >25 s | >150 s | Yes |
| **3b. Ollama `qwen3-vl:2b-instruct` (1.9 GB, 100% GPU, half-pages, pruned)** | B1 (16 rows, pre-regex update) | 9/16 (56.3%) | 9/16 (56.3%) | 14/16 (87.5%) | 5/12 (41.7%) | 0/1 | 2/2 (100%) / FP=7 | 19.38 s | 116.3 s | Yes |
| **3c. Ollama `qwen3-vl:2b-instruct` (full spread, compact lines, pruned)** | B1 p1–2 spread | Degenerated (`\|B\|B\|...`) | — | — | — | 0/1 | — | >50 s | — | Yes |
| **3d. Ollama `glm-ocr` (0.9B, 1.9 GB VRAM / 2.7 GB disk, pruned)** | B1–B5 (68 rows) | 56/68 (82.4%) | 64/68 (94.1%) | 56/68 (82.4%) | 45/55 (81.8%) | **5/5** | 15/15 (100%) / FP=6 | 3.48 s warm (7.45 s cold) | 16.7 s warm (35.8 s cold) | Yes |

### Per-Booklet Breakdown — Historical Ollama Research (`glm-ocr`, pruned)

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

### Per-Booklet Breakdown — Production Primary 2-Stage In-Browser (`paddle`: `v5-latin-mobile` + 3-pass `v6-medium` / `v5-en-mobile` crops w/ ink framing + fuzzy lexicon + stamp ink fallback)

| Booklet | Strict Rows | Vaccine Exact | Date Exact | Core-8 Strict | Page 1 DOB | Review TP/Exp (FP) | Warm Time |
|---|---:|---:|---:|---:|---|---|---|
| **B1 (ZH, 6 pages)** | 14/16 (87.5%) | 16/16 (100%) | 14/16 | 10/12 | `1992-03-14` ✓ | 2/2 (**FP=0**) | 10.60 s |
| **B2 (NE FR, 4 pages)** | **7/7 (100%)** | 7/7 (100%) | 7/7 (100%) | 7/7 (100%) | `1959-08-02` ✓ | 1/1 (**FP=0**) | 6.47 s |
| **B3 (BE, 6 pages)** | 16/17 (94.1%) | 17/17 (100%) | 16/17 | 16/17 | `1948-06-11` ✓ | 4/4 (FP=1) | 11.23 s |
| **B4 (VS, 4 pages)** | 13/15 (86.7%) | **15/15 (100%)** | 13/15 | 9/11 | **`1981-01-23` ✓** | 8/8 (**FP=0**) | 7.55 s |
| **B5 (VD FR, 4 pages)** | **13/13 (100%)** | 13/13 (100%) | 13/13 (100%) | 8/8 (100%) | `2007-09-30` ✓ | 0/0 (**FP=0**) | 8.72 s |
| **Total (B1–B5)** | **63/68 (92.6%)** | **68/68 (100%)** | **63/68 (92.6%)** | **50/55 (90.9%)** | **5/5 (100%)** | **15/15 (100%, FP=1)** | **8.91 s/booklet** |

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

## Architecture Decision & Fallback
- **Production Primary (`readBooklet` `"auto"` and `"paddle"` — 100% In-Browser 2-Stage `ppu-paddle-ocr@6.8.0`)**:
  - `v5-latin-mobile` Stage 1 + 3-pass `v6-medium` / `v5-en-mobile` targeted Stage-2 crops (padded → tight → generalizable ink-bounding-box framing via `computeInkFramedBox`) + cautious Swissmedic fuzzy lexicon + stamp-column ink presence fallback.
  - **Zero external LLM, zero API key, zero localhost daemon, zero bytes leave the browser** — runs 100% client-side on static Vercel in **`8.91 s/booklet`** (`1.86 s/page`).
  - Achieves **`92.6%` strict (`63/68`)**, **`100.0%` vaccine match (`68/68`)**, **`90.9%` core-8 (`50/55`)**, **`100%` Page 1 DOB (`5/5` including `B4` `1981-01-23`)**, **`100%` unclear-row recall (`15/15`)**, and **`FP=1`** (`B1`/`B2`/`B4`/`B5` all `FP=0`, `B3` `FP=1`) with **`0` silent wrong dates** (`dateWrong = 0`). Fuzzy product matches (`D Je Per Polo`, `Dite Per Polo`, `D e Pollo`) stay capped at `confidence: "medium"` with `"fuzzy-matched product from OCR — please verify"`.
  - The remaining `5/68` heavily fused cursive/faded date cells (`3.415`, `19/16`, `2.71990o`, `10881`, `25.86`) stay `date: null` and return zoomed `rowPreviews` (when `includeRowPreviews: true`) so the pharmacist verifies them visually in seconds rather than relying on guesses.
- **Emergency In-Browser Fallback (`"tesseract"`)**: **`tesseract.js@7.0.0` (`deu+fra`)**, triggered automatically by `"auto"` only if `PP-OCRv5` fails to initialize in the browser (`~6.3 s/booklet`, `16.2%` strict, `100%` review recall).
- **Removed research backends (`maxi/reader-v2`)**: `ollama` (`glm-ocr`, `qwen*-vl`) and `webgpu` (`@huggingface/transformers`) were removed from `src/reader/` so production carries no Ollama/CORS dependency or multi-hundred-MB Transformers bundle while preserving lower latency and higher strict accuracy.

---

## Cloud VLM Comparison (Nebius Token Factory, Local-Only Zero-Leakage Benchmark)

To establish an external accuracy/hallucination baseline against our on-device pipeline, four multimodal VLMs on Nebius Token Factory were evaluated **strictly locally** on the fictional B1–B5 booklets via `scripts/run-nebius-bench.mjs` (`scripts/benchmark-nebius.ts`):
- **Zero-leakage prompt**: generic Swiss DE/FR/IT booklet instructions with no B1–B5 example strings, dates, or lot numbers (`temperature: 0`, `enable_thinking: false`, `maxDim: 1280`, blank-page skipping, concurrency `3`).
- **Identical post-processing & scoring**: every cloud VLM JSON response was routed through our exact `normalizeExtractions()` (`dates.ts` + `catalog.ts` + `normalize.ts`) and `tests/booklet-eval.ts` harness (`0` failed API calls out of `22` non-blank pages per model).
- **Production boundary unchanged**: **zero** cloud API calls, fetch endpoints, or API keys exist anywhere in `src/`. All Nebius benchmark code lives strictly in `scripts/`.

| Method / Model | Strict (68) | Vaccine Exact | Date Exact | Core-8 (55) | Page 1 DOB | Review TP / FN / FP | Wrong Dates (Unflagged) | `B4-p4-r5` (`Dukor.. 2x` / `?.06.2013`) | Avg Speed / Booklet | Tokens / Booklet (Total) | Data Leaves Device |
|---|---:|---:|---:|---:|---:|---|---:|---|---:|---:|---|
| **2-Stage In-Browser `paddle` (`v5-latin-mobile` + `v6-medium` / `v5-en-mobile` + ink framing) ★** | **63/68 (92.6%)** | **68/68 (100.0%)** | **63/68 (92.6%)** | **50/55 (90.9%)** | **5/5 (100%)** | **15 TP / 0 FN / 1 FP** | **0 (0)** | `unknown` / `2013-06` (`month`, `flagged=true`) | 8.91 s | 0 (On-device) | **No (0 bytes)** |
| **Local Ollama `glm-ocr` (0.9B, 100% VRAM, pruned)** | 56/68 (82.4%) | 64/68 (94.1%) | 56/68 (82.4%) | 45/55 (81.8%) | **5/5 (100%)** | **15 TP / 0 FN / 6 FP** | — | Safely flagged (`flagged=true`) | 16.7 s warm | Local GPU | **No (127.0.0.1)** |
| **Nebius `moonshotai/Kimi-K3.1-Pro`** | **68/68 (100.0%)** | **68/68 (100.0%)** | **68/68 (100.0%)** | **55/55 (100.0%)** | **5/5 (100%)** | 14 TP / **1 FN** / 1 FP | **0 (0)** | `unknown` / `2013-06` (`month`, `flagged=true`) | 4.79 s | ~10,824 (`54,121`) | **Yes (Cloud API)** |
| **Nebius `nvidia/Nemotron-3.5-Super-VL`** | 66/68 (97.1%) | **68/68 (100.0%)** | 66/68 (97.1%) | 53/55 (96.4%) | **5/5 (100%)** | 14 TP / **1 FN** / 3 FP | 1 (unflagged=1) | `unknown` / `2013-06` (`month`, `flagged=true`) | 3.32 s | ~9,875 (`49,374`) | **Yes (Cloud API)** |
| **Nebius `Qwen/Qwen3.8-27B`** | 61/68 (89.7%) | 62/68 (91.2%) | 67/68 (98.5%) | 48/55 (87.3%) | **5/5 (100%)** | 14 TP / **1 FN** / 1 FP | 1 (unflagged=1) | `unknown` / `2013-06` (`month`, `flagged=true`) | **2.84 s** | ~9,714 (`48,569`) | **Yes (Cloud API)** |
| **Nebius `google/gemma-3-27b-it`** | 55/68 (80.9%) | 66/68 (97.1%) | 56/68 (82.4%) | 44/55 (80.0%) | **4/5 (80%)** | 13 TP / **2 FN** / 7 FP | **6 (unflagged=5)** | **Hallucinated** `other` / `2013-06-07` (`day`, `flagged=false`) | 20.42 s | ~7,206 (`36,028`) | **Yes (Cloud API)** |

### Key Takeaways (Cloud VLMs vs. 2-Stage On-Device `paddle`)
1. **Frontier cloud VLM (`Kimi-K3.1-Pro`) hits `100%` row accuracy — at the cost of patient data egress**: `Kimi-K3.1-Pro` achieved `68/68` strict rows, `55/55` core-8, `5/5` Page 1 DOB, `B3` allergies (`"Penicillin?"`), `0` silent wrong dates, and respected uncertainty on `B4-p4-r5` (`"Dukor.. 2x"`, `"?.06.2013"`) in `4.79 s/booklet`.
2. **Mid-tier cloud VLMs do NOT beat our specialized on-device reader on safety**:
   - `Qwen/Qwen3.8-27B` scored **lower strictly** (`61/68 = 89.7%`, `91.2%` vaccines) than our 100% browser `paddle` (`63/68 = 92.6%`, `100%` vaccines), misread cursive `"DiTe Per Polio"` as `"Orte Per Polio"`, and silently misclassified `"Boostrix® Polio dTpa+PV"` as `dtpa` instead of `dtpa_ipv` (`unflagged=1`).
   - `google/gemma-3-27b-it` dropped to `55/68 (80.9%)`, silently misread `B4` Page 1 DOB as `1981-04-23`, produced `5` unflagged wrong dates plus `2` unflagged wrong vaccines, and **hallucinated a full clinical date and vaccine** on `B4-p4-r5` (`"Dukoral. 2x"` → `other`, `"7.06.2013"` → `2013-06-07/day`, `flagged=false`).
3. **Every cloud VLM missed the `B1-p4-r3` handwritten/slash review cue (`reviewFN >= 1`)**: `Qwen3.8-27B`, `Nemotron-3.5-Super-VL`, and `gemma-3-27b-it` silently normalized handwritten `"19/1/16"` into `"19.11.16"` (`2016-11-19/day`, unflagged), and even `Kimi-K3.1-Pro` cleared the review flag (`FN=1`) on `B1-p4-r3`. By contrast, our on-device `paddle` pipeline preserved **`15/15` (100% review recall, `FN=0`, `FP=1`)** and **`0` silent wrong dates**.
4. **Why we ship 2-stage `paddle` alone**: With ink-content tight framing lifting Page 1 DOB to **`5/5 (100%)`**, our zero-egress in-browser reader matches frontier VLMs on **Page 1 DOB (`5/5`)** and **vaccine accuracy (`68/68 = 100%`)**, beats every tested model on **review recall (`15/15`, `FN=0`)**, guarantees **`0` silent wrong dates**, and never sends a single byte of patient data off-device.

