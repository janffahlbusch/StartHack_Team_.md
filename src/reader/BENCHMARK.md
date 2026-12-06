# Booklet Reader Benchmark & Architecture Decision

Pitch slides with charts: [`benchmark-comparison.html`](benchmark-comparison.html). Open it in a browser and use **PNG** per slide (1920×1080) in light or dark mode.

## Pitch Benchmark (2026-12-05)

### Setup

- **Dataset**: 12 booklets in `GSK_Data_Pack/03_Vaccination_booklets/` with golden files in `tests/booklets/`: 10 fictional organizer booklets (B1–B5, B7–B11, 139 rows) and 2 anonymized real cards (R1, R2, 45 rows), 184 rows in total.
- **On-device reader**: production `readBooklet(..., { backend: "paddle", paddleModel: "v5-latin-mobile" })`, 2-stage PaddleOCR in ONNX, run in Node on a laptop CPU through `scripts/eval-reader.mjs`. Timings are warm, with models cached after the first load.
- **Cloud models**: `scripts/benchmark-nebius.ts`, run via `scripts/run-nebius-bench.mjs`. Every model gets the same zero-leak prompt, page preprocessing (`maxDim: 1280`, blank-page skipping, 3 pages in parallel), `normalizeExtractions()` and scoring as the on-device reader.
- **Which cloud models**: the cost-efficient tier a pharmacy chain would actually deploy (GPT-6 Luna, Claude Haiku 5.5, Gemini 3.8 Flash) plus mid-size open models on Nebius. Flagship models are left out of the comparison because they are not a realistic deployment for this task (see the appendix).
- **Privacy guard**: only B1–B5 and B7–B11 were uploaded. `benchmark-nebius.ts` now refuses any other booklet ID (`Refusing to upload non-fictional booklets to a cloud API`). R1 and R2 never left the laptop.

### On-device reader, all 12 booklets

| Booklet | Strict | Vaccine | Date | Silent wrong dates | Review caught (FP) | DOB | Rules engine: exact / check / wrong | Time |
|---|---:|---:|---:|---:|---|---|---|---:|
| B1 | 15/16 | 16/16 | 15/16 | 0 | 0/0 (0) | ✓ | 9 / 1 / 0 | 8.2 s |
| B2 | 7/7 | 7/7 | 7/7 | 0 | 1/1 (0) | ✓ | 8 / 2 / 0 | 5.9 s |
| B3 | 17/17 | 17/17 | 17/17 | 0 | 4/4 (0) | ✓ | 7 / 3 / 0 | 7.5 s |
| B4 | 14/15 | 15/15 | 14/15 | 0 | 8/8 (0) | ✓ | 10 / 0 / 0 | 6.6 s |
| B5 | 13/13 | 13/13 | 13/13 | 0 | 0/0 (0) | ✓ | 10 / 0 / 0 | 6.1 s |
| B7 | 12/12 | 12/12 | 12/12 | 0 | 1/1 (0) | ✓ | 8 / 2 / 0 | 5.5 s |
| B8 | 11/11 | 11/11 | 11/11 | 0 | 0/0 (1) | ✓ | 9 / 1 / 0 | 5.0 s |
| B9 | 17/17 | 17/17 | 17/17 | 0 | 2/2 (0) | ✓ | 9 / 1 / 0 | 7.2 s |
| B10 | 4/10 | 9/10 | 5/10 | 0 | 1/1 (0) | ✓ | 0 / 10 / 0 | 5.1 s |
| B11 | 21/21 | 21/21 | 21/21 | 0 | 1/1 (2) | ✓ | 7 / 3 / 0 | 7.7 s |
| R1 (real, local only) | 21/22 | 22/22 | 21/22 | 0 | 0/0 (0) | ✓ | 8 / 2 / 0 | 10.0 s |
| R2 (real, local only) | 22/23 | 22/23 | 23/23 | 0 | 0/0 (0) | ✓ | 0 / 10 / 0 | 9.4 s |
| **Total, 12 booklets** | **174/184 (94.6%)** | **182/184 (98.9%)** | **176/184 (95.7%)** | **0** | **18/18 (FP=3)** | **12/12** | **85 / 35 / 0 of 120** | **7.0 s** |
| **Fictional slice, B1–B5 + B7–B11** | **131/139 (94.2%)** | **138/139 (99.3%)** | **132/139 (95.0%)** | **0** | **18/18 (FP=3)** | **10/10** | **77 / 23 / 0 of 100** | **6.5 s** |

"Check" means the rules engine returned `unknown` and pointed the pharmacist to the row. That is the safe outcome for an entry nobody has confirmed. B10 and R2 consist mostly of self-reported or unstamped rows, so every verdict there is "check". This run includes the low-confidence row recovery from PR #60. Before it, R2-p1-r7 (a legible Prevenar 13 row crossed by a fold) was read at confidence 0.29, under the 0.30 cutoff, and vanished without a flag; the totals were 173/184 strict and 181/184 vaccine. Now that row is recovered, and every one of the 10 remaining misses is flagged `confidence: "low"`. Timings are warm; the very first run downloads the models (~70 s once).

### On-device vs. cloud, 10 fictional booklets (139 rows)

| Model | Where the photo goes | Strict | Vaccine | Date | Wrong dates (silent) | Silent wrong vaccines | Review TP / FN / FP | DOB* | s / booklet | Tokens / booklet | Cost / 1k booklets** |
|---|---|---:|---:|---:|---:|---:|---|---:|---:|---:|---:|
| **Clara (on-device)** | **Stays in browser, 0 bytes** | **131 (94.2%)** | **138 (99.3%)** | **132 (95.0%)** | **0 (0)** | **0** | **18 / 0 / 3** | **10/10** | **6.5** | **0** | **$0** |
| Gemini 3.8 Flash (`gemini-flash-latest`, resolved to `gemini-3.8-flash`) | Google cloud | 134 (96.4%) | 137 (98.6%) | 134 (96.4%) | 0 (0) | 0 | 18 / 0 / 1 | 8/10 | 8.3 | 10,201 | ~$13 |
| Claude Haiku 5.5 (`claude-haiku-5-5`) | Anthropic cloud | 129 (92.8%) | 136 (97.8%) | 130 (93.5%) | 1 (1) | 0 | 18 / 0 / 11 | 8/10 | 9.5 | 15,341 | ~$3.24 |
| Nemotron 3.5 Super VL (Nebius) | Nebius cloud (EU) | 126 (90.6%) | 132 (95.0%) | 128 (92.1%) | 3 (3) | 1 | 17 / 1 / 4 | 9/10 | 3.3 | 9,707 | ~$3.92 |
| GPT-6 Luna (`gpt-6-luna`) | OpenAI cloud | 124 (89.2%) | 133 (95.7%) | 126 (90.6%) | 4 (2) | 0 | 18 / 0 / 2 | 7/10 | 8.3 | 10,922 | ~$2.02 |
| Qwen 3.8 27B (Nebius) | Nebius cloud (EU) | 123 (88.5%) | 130 (93.5%) | 130 (93.5%) | 6 (4) | 1 | 18 / 0 / 12 | 8/10 | 2.4 | 9,621 | ~$8.68 |
| Gemma 3 27B (Nebius) | Nebius cloud (EU) | 106 (76.3%) | 119 (85.6%) | 108 (77.7%) | 12 (8) | 2 | 17 / 1 / 15 | 7/10 | 41.2 | 6,775 | ~$1.04 |

\* B8 and B10 print the birth date in a table-page header. The shared cloud prompt reads it only from a dedicated personal-data page, so cloud DOB is capped at 8/10 by the prompt, not by the model.
\*\* Measured tokens × list price per 1M tokens: Nebius prices from `/v1/models`; OpenAI, Anthropic and Google from list prices as of Dec 2026 (estimates; `gemini-flash-latest` resolved to `gemini-3.8-flash`, priced at $0.75 / $3.75).

The run also included **Meta Muse Spark** (`meta-models/muse-spark-open`, Nebius). It returned invalid JSON (`functionおおお…`) on 8 of 42 pages, scored 97/139 and averaged 64.6 s/booklet, so it is left out of the comparison.

**Silent wrong date**: a wrong date that the pharmacist is never asked to check. For cloud models that means `isFlaggedForReview()` is false. For the on-device reader the rule is stricter: any wrong date not marked `confidence: "low"` counts as silent.

### Key takeaways

1. **No silent wrong dates, on 184 rows including the real cards.** 5 of the 6 cloud models wrote at least one wrong date without a warning:
   - Claude Haiku 5.5 read handwritten `19/1/16` (B1, TBE) as **19.11.2016**.
   - GPT-6 Luna read `21.10.25` (B3, influenza) as **24.10.2025**.
   - Gemma 3 27B invented a full date, **07.06.2013**, from the smudged `?.06.2013` on B4 and also misread the B4 date of birth as 1981-04-23.

   Clara either reads a date exactly or leaves it empty and asks the pharmacist.
2. **Accuracy is in the cloud range.** At 94.2% strict on the fictional slice, our reader beats 5 of the 6 cost-efficient cloud models. Gemini 3.8 Flash is the exception at 96.4%, 3 rows ahead and also without silent wrong dates.
3. **Against Gemini 3.8 Flash the difference is privacy and cost, not accuracy.** Every cloud model needs the booklet photo, with a patient's name and date of birth, uploaded to a third-party cloud. Under the Swiss FADP/nDSG that means a processor contract and a cross-border transfer check (US for OpenAI, Anthropic and Google). Clara uploads 0 bytes and costs $0 per booklet instead of about $2–13 per 1,000. It downloads its open OCR models (~100 MB) once and caches them in the browser, so scans need no network after that. The app itself has no service worker yet, so the page still needs internet to load.
4. **It is as fast as most cloud APIs.** 6.5 s/booklet on a laptop CPU, compared with 8.3–9.5 s for GPT-6 Luna, Gemini 3.8 Flash and Claude Haiku. Qwen and Nemotron on Nebius are faster at 2.4–3.3 s but make 3–4 silent date errors.
5. **120/120 safe clinical verdicts, end to end.** Reader output fed into the rules engine gave 85 verdicts identical to the golden answer, 35 "check with the pharmacist" and 0 wrong, out of 120 (12 booklets × 10 vaccines). Every row the reader was unsure about turned into "check" rather than a wrong answer.

### Reproduce

```bash
# On-device, all 12 booklets (needs GSK_Data_Pack locally; onnxruntime-node installed with --no-save)
GSK_DATA_PACK=/path/to/GSK_Data_Pack node scripts/eval-reader.mjs --models v5-latin-mobile --json out/ondevice.json

# Cloud, fictional booklets only (the default booklet list; other IDs are refused)
NEBIUS_API_KEY=... OPENAI_API_KEY=... ANTHROPIC_API_KEY=... GEMINI_API_KEY=... \
GSK_DATA_PACK=/path/to/GSK_Data_Pack node scripts/run-nebius-bench.mjs \
  --models=nvidia/Nemotron-3.5-Super-VL,Qwen/Qwen3.8-27B,google/gemma-3-27b-it,openai:gpt-6-luna,anthropic:claude-haiku-5-5,gemini:gemini-flash-latest \
  --json=out/cloud.json
```

A model name without a prefix goes to Nebius. `openai:`, `anthropic:` and `gemini:` send the same prompt to those vendors' APIs. Keys are read from the environment or `.env.local`, which is never committed.

### Appendix: flagship models (not used in the pitch)

For reference only, from the same run on the same 10 fictional booklets:

| Model | Strict | Wrong dates (silent) | Review TP / FN / FP | s / booklet | Cost / 1k booklets |
|---|---:|---:|---|---:|---:|
| Kimi K3.1 Pro (Nebius) | 135/139 (97.1%) | 2 (1) | 18 / 0 / 10 | 6.2 | ~$34 |
| GPT-6.2 Sol | 134/139 (96.4%) | 1 (1) | 18 / 0 / 3 | 11.1 | ~$32 |
| Claude Opus 5.5 | 133/139 (95.7%) | 1 (1) | 18 / 0 / 6 | 12.0 | ~$96 |
| Gemini Pro | 133/139 (95.7%) | 2 (2) | 18 / 0 / 0 | 9.9 | ~$38 |

Every flagship still made at least one silent wrong date. GPT-6.2 Sol and Gemini Pro made the same `19/1/16` → 19.11.2016 error as Claude Haiku, Claude Opus 5.5 read `4.11.2002` as 9.11.2002, and Gemini Pro read a 2025 COVID-19 dose as 2023.

---

## Historical Research (B1–B5, earlier pipeline)

The sections below document the earlier 5-booklet research that led to the 2-stage PaddleOCR design. Their numbers come from older pipeline versions and are superseded by the pitch benchmark above.

### Test Setup & Privacy Constraints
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

### Method Comparison (B1 & B1–B5)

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

#### Per-Booklet Breakdown — Historical Ollama Research (`glm-ocr`, pruned)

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

#### Per-Booklet Breakdown — Production Primary 2-Stage In-Browser (`paddle`: `v5-latin-mobile` + 3-pass `v6-medium` / `v5-en-mobile` crops w/ ink framing + fuzzy lexicon + stamp ink fallback)

| Booklet | Strict Rows | Vaccine Exact | Date Exact | Core-8 Strict | Page 1 DOB | Review TP/Exp (FP) | Warm Time |
|---|---:|---:|---:|---:|---|---|---|
| **B1 (ZH, 6 pages)** | 14/16 (87.5%) | 16/16 (100%) | 14/16 | 10/12 | `1992-03-14` ✓ | 2/2 (**FP=0**) | 10.60 s |
| **B2 (NE FR, 4 pages)** | **7/7 (100%)** | 7/7 (100%) | 7/7 (100%) | 7/7 (100%) | `1959-08-02` ✓ | 1/1 (**FP=0**) | 6.47 s |
| **B3 (BE, 6 pages)** | 16/17 (94.1%) | 17/17 (100%) | 16/17 | 16/17 | `1948-06-11` ✓ | 4/4 (FP=1) | 11.23 s |
| **B4 (VS, 4 pages)** | 13/15 (86.7%) | **15/15 (100%)** | 13/15 | 9/11 | **`1981-01-23` ✓** | 8/8 (**FP=0**) | 7.55 s |
| **B5 (VD FR, 4 pages)** | **13/13 (100%)** | 13/13 (100%) | 13/13 (100%) | 8/8 (100%) | `2007-09-30` ✓ | 0/0 (**FP=0**) | 8.72 s |
| **Total (B1–B5)** | **63/68 (92.6%)** | **68/68 (100%)** | **63/68 (92.6%)** | **50/55 (90.9%)** | **5/5 (100%)** | **15/15 (100%, FP=1)** | **8.91 s/booklet** |

##### Stage 2 Targeted Crop Probe (on the 36 failed Stage-1 cells across B1–B5)

| Stage 2 Candidate (Recognition-Only on Padded Crops) | Model Size | Added Time / Booklet | Dates Fixed / Wrong | Vaccines Fixed / Wrong | Selected? |
|---|---:|---:|---:|---:|---|
| **`v6-medium-rec` (`PP-OCRv6_medium_rec.ort`)** | 73.2 MB | +0.22 s | **16** / 0 *(w/ conf ≥ 0.88 + conflict guard)* | **4** / 0 | **Yes (Pass 2a)** |
| **`v5-en-mobile-rec` (`en_PP-OCRv5_mobile_rec_infer.ort`)** | 7.6 MB | +0.17 s | 10 / 0 | **3** / 0 *(adds `MMR`, `FSME-Immun`)* | **Yes (Pass 2b on remaining)** |
| `v5-server-rec` (`PP-OCRv5_server_rec_infer.onnx`) | 80.3 MB | +2.04 s | 13 / 0 | 3 / 0 | No (heavier/slower) |
| `Xenova/trocr-small-handwritten` (`q8`) | ~65–90 MB | +1.20 s | 0 / 0 *(IAM English prose hallucination)* | 0 / 0 | No |

---

### Hardware Findings (GTX 1650 4 GB VRAM)
1. **3B–4B VLMs spill off 4 GB VRAM**: `qwen2.5vl:3b` (`3.5 GB`) split `56% CPU / 44% GPU` and exceeded `150 s` on B1.
2. **`qwen3-vl:2b-instruct` ViT bottleneck**: Ollama's Qwen3-VL image encoder pads every image to a fixed `1709` tokens (`13.4 s` prompt eval per call regardless of `560px`–`1024px` resize), making 5–6 page booklets take `>110 s`. Default `qwen3-vl:2b` also uses the `-thinking` template and spends output budget inside `thinking`.
3. **Why `glm-ocr` (0.9B) wins**: Fits **100% in VRAM (`1.9 GB` active / `2.7 GB` on disk)** on GTX 1650 AND scales visual tokens linearly with pixel area. Adding fast pixel-level blank-row trimming (`768px` table pages, `832px` Page 1) and blank-page skipping cuts visual tokens on sparse pages by 40–62% while preserving full character legibility, running every booklet in **11–21 s warm (25–51 s cold)** — safely under the 60 s requirement.

---

### Architecture Decision & Fallback
- **Production Primary (`readBooklet` `"auto"` and `"paddle"` — 100% In-Browser 2-Stage `ppu-paddle-ocr@6.8.0`)**:
  - `v5-latin-mobile` Stage 1 + 3-pass `v6-medium` / `v5-en-mobile` targeted Stage-2 crops (padded → tight → generalizable ink-bounding-box framing via `computeInkFramedBox`) + cautious Swissmedic fuzzy lexicon + stamp-column ink presence fallback.
  - **Zero external LLM, zero API key, zero localhost daemon, zero bytes leave the browser** — runs 100% client-side on static Vercel in **`8.91 s/booklet`** (`1.86 s/page`).
  - Achieves **`92.6%` strict (`63/68`)**, **`100.0%` vaccine match (`68/68`)**, **`90.9%` core-8 (`50/55`)**, **`100%` Page 1 DOB (`5/5` including `B4` `1981-01-23`)**, **`100%` unclear-row recall (`15/15`)**, and **`FP=1`** (`B1`/`B2`/`B4`/`B5` all `FP=0`, `B3` `FP=1`) with **`0` silent wrong dates** (`dateWrong = 0`). Fuzzy product matches (`D Je Per Polo`, `Dite Per Polo`, `D e Pollo`) stay capped at `confidence: "medium"` with `"fuzzy-matched product from OCR — please verify"`.
  - The remaining `5/68` heavily fused cursive/faded date cells (`3.415`, `19/16`, `2.71990o`, `10881`, `25.86`) stay `date: null` and return zoomed `rowPreviews` (when `includeRowPreviews: true`) so the pharmacist verifies them visually in seconds rather than relying on guesses.
- **Emergency In-Browser Fallback (`"tesseract"`)**: **`tesseract.js@7.0.0` (`deu+fra`)**, triggered automatically by `"auto"` only if `PP-OCRv5` fails to initialize in the browser (`~6.3 s/booklet`, `16.2%` strict, `100%` review recall).
- **Removed research backends (`maxi/reader-v2`)**: `ollama` (`glm-ocr`, `qwen*-vl`) and `webgpu` (`@huggingface/transformers`) were removed from `src/reader/` so production carries no Ollama/CORS dependency or multi-hundred-MB Transformers bundle while preserving lower latency and higher strict accuracy.

---

### Cloud VLM Comparison, B1–B5 (superseded by the 10-booklet run above)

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

#### Key Takeaways (Cloud VLMs vs. 2-Stage On-Device `paddle`)
1. **Frontier cloud VLM (`Kimi-K3.1-Pro`) hits `100%` row accuracy — at the cost of patient data egress**: `Kimi-K3.1-Pro` achieved `68/68` strict rows, `55/55` core-8, `5/5` Page 1 DOB, `B3` allergies (`"Penicillin?"`), `0` silent wrong dates, and respected uncertainty on `B4-p4-r5` (`"Dukor.. 2x"`, `"?.06.2013"`) in `4.79 s/booklet`.
2. **Mid-tier cloud VLMs do NOT beat our specialized on-device reader on safety**:
   - `Qwen/Qwen3.8-27B` scored **lower strictly** (`61/68 = 89.7%`, `91.2%` vaccines) than our 100% browser `paddle` (`63/68 = 92.6%`, `100%` vaccines), misread cursive `"DiTe Per Polio"` as `"Orte Per Polio"`, and silently misclassified `"Boostrix® Polio dTpa+PV"` as `dtpa` instead of `dtpa_ipv` (`unflagged=1`).
   - `google/gemma-3-27b-it` dropped to `55/68 (80.9%)`, silently misread `B4` Page 1 DOB as `1981-04-23`, produced `5` unflagged wrong dates plus `2` unflagged wrong vaccines, and **hallucinated a full clinical date and vaccine** on `B4-p4-r5` (`"Dukoral. 2x"` → `other`, `"7.06.2013"` → `2013-06-07/day`, `flagged=false`).
3. **Every cloud VLM missed the `B1-p4-r3` handwritten/slash review cue (`reviewFN >= 1`)**: `Qwen3.8-27B`, `Nemotron-3.5-Super-VL`, and `gemma-3-27b-it` silently normalized handwritten `"19/1/16"` into `"19.11.16"` (`2016-11-19/day`, unflagged), and even `Kimi-K3.1-Pro` cleared the review flag (`FN=1`) on `B1-p4-r3`. By contrast, our on-device `paddle` pipeline preserved **`15/15` (100% review recall, `FN=0`, `FP=1`)** and **`0` silent wrong dates**.
4. **Why we ship 2-stage `paddle` alone**: With ink-content tight framing lifting Page 1 DOB to **`5/5 (100%)`**, our zero-egress in-browser reader matches frontier VLMs on **Page 1 DOB (`5/5`)** and **vaccine accuracy (`68/68 = 100%`)**, beats every tested model on **review recall (`15/15`, `FN=0`)**, guarantees **`0` silent wrong dates**, and never sends a single byte of patient data off-device.

