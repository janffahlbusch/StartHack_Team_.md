# Clara - Clarity by design

A rule-based vaccination navigator for Swiss pharmacies and patients, built for the START Hack League Zurich 2026 (GSK case). Private and traceable by design.

- **Reads paper vaccination booklets** from a photo directly in the browser (0 bytes uploaded, 0 silent wrong dates) and flags unclear entries for the pharmacist.
- **Shows which vaccines are due**, whether the pharmacy may give them in this canton or a doctor is needed, and whether basic insurance (OKP) covers them.
- **Explains every answer** with its exact official source passage, the calculation behind it, and says clearly when information is missing.
- **Gives patients a neutral, plain-language summary** in four languages (DE, FR, IT, EN).
- **Hands everything over by QR code or PDF** between home and the pharmacy, with zero patient data stored.

## Links and deliverables

| Resource | Location |
|---|---|
| **Live web app** | [https://starthackteammd.vercel.app/](https://starthackteammd.vercel.app/) |
| **Demo video** | [https://www.youtube.com/watch?v=cwY61N1KYpM](https://www.youtube.com/watch?v=cwY61N1KYpM) |
| **Pitch deck (PDF)** | [docs/Clara_Pitch_Deck.pdf](docs/Clara_Pitch_Deck.pdf) |
| **2-page benchmark report (PDF)** | [docs/Clara_Booklet_Reader_Benchmark_Report.pdf](docs/Clara_Booklet_Reader_Benchmark_Report.pdf) |
| **Full benchmark log and interactive charts** | [src/reader/BENCHMARK.md](src/reader/BENCHMARK.md) · [src/reader/benchmark-comparison.html](src/reader/benchmark-comparison.html) |
| **Rules engine and data contract** | [docs/ENGINE.md](docs/ENGINE.md) · [FORMATS.md](FORMATS.md) · [docs/rules-inventory.md](docs/rules-inventory.md) |

## Highlights

- **On-device 2-stage booklet reader (`src/reader/`):** Runs 100% client-side in ONNX (`PP-OCRv5` latin mobile + targeted `PP-OCRv6` medium / `v5-en` crops) with fixed confidence thresholds. On the 10 fictional organizer booklets (139 rows), Clara hits **94.2% exact row accuracy** (beating 5 of 6 cost-efficient cloud models), **99.3% vaccine accuracy**, **0 silent wrong dates**, and **$0 / 0 bytes uploaded** at **6.5 s/booklet** on a laptop CPU. Across all 12 data-pack booklets (184 rows), Clara reaches **94.6% exact row accuracy** and **0 wrong recommendations across 120 end-to-end test cases** (85 exact, 35 safe pharmacist checks, 0 wrong).
- **Explicit, traceable Swiss rulebook (`rules/`, `src/engine/`):** Pure TypeScript decision engine with zero LLM guessing, covering all **8 required vaccine groups** (10 vaccine rule lines), **26 cantons**, **208 permission rules**, **559 cited official passages**, and **252 automated tests**. Every citation opens the exact quoted passage and highlighted official PDF page. Versioned rulebooks are built to be maintained centrally and open for others to build on under MIT.
- **Four-language counter and patient UI (`frontend/`):** German, French, Italian, and English UI and plain-language patient explainer, with consultation handover via live camera QR scan or printable PDF.

## Repository layout

| Path | What it contains |
|---|---|
| `frontend/` | Vite + React + TypeScript counter UI, confirmation flow, QR/PDF handover, citation reader, and 4-language i18n (`frontend/src/i18n/{de,fr,it,en}.ts`). See [frontend/README.md](frontend/README.md) |
| `src/engine/` | Deterministic rules engine (`CounterInput` -> verdicts, calculations, citations). Pure TypeScript, no AI, no network. See [docs/ENGINE.md](docs/ENGINE.md) |
| `src/reader/` | 100% in-browser 2-stage booklet OCR reader (`readBooklet()`), Swissmedic lexicon, normalization, and benchmark docs ([BENCHMARK.md](src/reader/BENCHMARK.md)) |
| `src/evidence/` | Citation UI: chip -> zoomed snippet popover -> full-page source reader with highlighted quotes |
| `rules/` | Versioned vaccine rule JSONs (`rules/vaccines/`), vaccine info texts (`rules/vaccine_info/`), cantonal rules (`rules/cantonal.json`), and official source quotes (`rules/sources.json`) |
| `public/evidence/` | Generated official citation snippets and page renders from public BAG / pharmaSuisse PDFs (booklet images never enter this folder) |
| `supabase/migrations/` | Public read-only tables for versioned rulebooks and question explanation copy (no patient data) |
| `docs/` | Pitch deck PDF, 2-page benchmark report PDF, engine architecture, accuracy review, and full rules inventory |
| `scripts/` | Rulebook/evidence builders (`build_sources.py`, `build_evidence.py`, `build_rulebook.mjs`) and local reader / cloud-baseline evaluation harnesses (`eval-reader.mjs`, `run-nebius-bench.mjs`) |
| `tests/` | Golden booklet benchmarks, counter test cases, rules engine tests, and language parity tests |

## Design principles and privacy invariants

- **Zero patient data uploaded or stored:** Booklet OCR and rule evaluation run 100% in the browser. Consultation state lives only in React memory (no `localStorage`, `sessionStorage`, `IndexedDB`, cookies, or server logs with patient data).
- **Rules are code, not AI:** Age thresholds, intervals, cantonal permissions, doctor-needed checks, and OKP insurance coverage are explicit, versioned, cited rules. Every extracted booklet entry requires pharmacist confirmation.
- **No brand recommendations, no diagnosis:** "Doctor needed" is the furthest the tool goes. Authorized Swissmedic products are listed alphabetically for reference only. The pharmacist always decides.
- **Cantonal rules take precedence:** Cantonal texts win over the pharmaSuisse summary overview whenever they differ.
- **Fictional organizer data only:** The local `GSK_Data_Pack/` folder is git-ignored and never committed. External cloud benchmark scripts allowlist only the 10 fictional organizer booklets (`B1-B5`, `B7-B11`) and refuse non-fictional IDs in code.

## Local setup

1. Install Node.js 22.13 or newer.
2. Install dependencies:
   ```bash
   npm install
   ```
3. Copy `.env.example` to `.env.local` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (public read-only key for the hosted rulebook). Optionally set `VITE_TODAY` (default `2026-12-05`).
4. Start the app:
   ```bash
   npm run dev
   ```
5. Run tests and typecheck:
   ```bash
   npm test
   npm run typecheck
   ```
6. Optional rulebook rebuilds (requires Python 3 with `openpyxl`, `pdftotext`, and the local git-ignored `GSK_Data_Pack/` folder):
   ```bash
   npm run rules:evidence   # builds local rulebook + citation evidence
   npm run rules:build      # full rebuild from official sources
   npm run rules:check-hosted
   ```

## Deploy

Static frontend on Vercel (`npm run build`, output `dist`), live at [https://starthackteammd.vercel.app/](https://starthackteammd.vercel.app/). Only public versioned rulebooks are fetched from Supabase; the server never receives patient data.
