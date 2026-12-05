# Vaccine Navigator (START Hack League Zurich 2026, GSK case)

A Swiss pharmacy-counter assistant: answers vaccination questions with sources, reads fictional vaccination booklets, and explains the result to the patient in plain language, in German and French.

Plan, decisions and the decision flow: [Miro board](https://miro.com/app/board/uXjVEG5K2kA=/). Shared data contract: [FORMATS.md](FORMATS.md). Case text: [CASE_BRIEF_ORIGINAL.txt](CASE_BRIEF_ORIGINAL.txt).

## Start here

Everyone first: do the setup below, read [FORMATS.md](FORMATS.md) and the three flowcharts on Miro, then tick your name on the sign-off card.

**Jan (rules and sources).** You own `src/engine/`, `rules/` and both scripts.
1. Write the per-vaccine rule files in `rules/vaccines/` (all 8), starting with FSME and dT/dTpa.
2. Make `evaluate()` in `src/engine/index.ts` follow the decision flow: age → doctor needed → due? → pharmacy permission → insurance → same visit.
3. Every rule step cites a source id. Add missing quotes in `scripts/build_sources.py` and rerun it. Never edit `rules/*.json` that a script generates.
4. First goal: B1 end to end for FSME and dT/dTpa, with "Show calculation" and sources.
5. Checkpoint: if FSME and dT are not done by the first-slice time, say so and Maxi or Nils take COVID and RSV using your template.

**Maxi (booklet reader and tests).** You own `src/reader/` and `tests/`.
1. Pick the reading method (on-device first, see Miro card 2) behind `readBooklet()`.
2. Write the expected outputs for B1–B5 in `tests/booklets/` and about 10 counter cases in `tests/counter/`.
3. First goal: B1 photos → entries with confidence, unclear rows flagged for review.

**Nils (frontend and language).** You own the UI in `src/` and `src/i18n/`.
1. Counter screen: input form, answer at a glance (status · may give · insurance), details one click away.
2. Confirmation screen for booklet entries. There is one view for pharmacist and patient: the verdict plus the vaccine info (`info` on every result, FORMATS §5).
3. Every text as a key in both `de.json` and `fr.json`, translated with `use-intl` (`src/i18n`; wrap the app in `I18nProvider` with the loaded rulebook so the info texts from Supabase are included). First goal: show a verdict from the engine in DE and FR.

## Setup

1. Install Node.js 22.13 or newer.
2. `npm install`
3. Get the organizer data pack from the Drive link and put it at `GSK_Data_Pack/` in this folder. It is git-ignored and must never be committed.
4. Copy `.env.example` to `.env.local` and set the Supabase URL and public read-only key for the published rulebook. Optionally set the consultation date (default `2026-12-05`).
5. `npm run dev` and open the printed link.
6. `npm test` runs the engine and frontend tests.
7. Local test without Supabase: `npm run rules:evidence` builds the local rulebook; in `npm run dev` the app and the dev pages fall back to it (dev only, production keeps requiring Supabase). Verdicts with citation chips: `npm run dev:pages` → `/playground.html`; all sources at `/evidence.html`.

## Layout

| Path | Owner | What |
|---|---|---|
| `rules/cantonal.json` | generated | Cantonal table as JSON. Rebuild with `py -I scripts/xlsx_to_json.py`, never edit by hand |
| `rules/sources.json` | generated | Exact quotes from the official PDFs. Add quotes in `scripts/build_sources.py`, then `py -I scripts/build_sources.py` |
| `public/evidence/` | generated | Citation images: exact quote positions and WebP renders (snippet + cited page). Rebuild with `npm run rules:evidence`, never edit by hand. Renders come only from the official BAG/pharmaSuisse documents (public); booklet images never enter this folder |
| `src/evidence/` | Jan | Citation UI: chip → zoomed snippet popover → full-page reader with the quote highlighted. Test page: `npm run dev:pages` → `/evidence.html` |
| `rules/vaccines/` | Jan | One JSON file per vaccine line: every age limit, interval and dose count with its source id |
| `rules/vaccine_info/` | Jan | Vaccine info per target: what it protects against, how it works, side effects, history. Message keys with DE + FR texts, each block with source ids |
| `rules/vaccine_products.json`, `rules/vaccine_info_sources.json` | generated | Products per target from the Swissmedic list (by ATC code, alphabetical, no rating) and exact Infovac quotes. `python3 -I scripts/build_vaccine_info.py --fetch` (downloads into the git-ignored `sources_extra/`), never edit by hand |
| `rules/canton_conditions.json` | Jan | Hand-written reading of each canton's general conditions (exclusions, "healthy only") |
| `build/rulebook.json` | generated, not committed | Everything above in one versioned file. `npm run rules:build`; `npm run rules:sql` writes the SQL to paste into the Supabase SQL editor, where the app loads it from; `npm run rules:check-hosted` confirms the hosted version matches |
| `src/engine/` | Jan | Rules engine: `CounterInput` → verdicts. Pure TypeScript, no AI, no network. See [docs/ENGINE.md](docs/ENGINE.md) |
| `supabase/migrations/` | Jan | Table `rulebooks` (rule data only, public read). The vaccine info and its DE/FR texts are part of the same rulebook document, so no extra table. Table `question_reasons` holds the "Why this question?" text: one row per question field (`birth_date`, `conditions.tbe_exposure`, …) and language, public read; edit the rows to change the copy without a deploy |
| `src/reader/` | Maxi | Booklet photo → unconfirmed entries |
| `src/` (UI), `src/i18n/` | Nils | Counter screen, confirmation screen, DE/FR texts (`use-intl`) |
| `tests/` | Maxi | Expected outputs for B1–B5, counter cases, DE = FR parity |

The scripts need Python 3 with `openpyxl`, and `pdftotext` (poppler) for the sources script. They find the data pack at `$GSK_DATA_PACK`, `./GSK_Data_Pack` or `~/GSK_Data_Pack`.

## Rules for everyone

- **Fictional data only.** Only the organizer booklets B1–B5 and made-up counter cases.
- **Nothing is stored.** Patient data lives only in React state: no localStorage, sessionStorage, IndexedDB, cookies, server logs or analytics with patient data. "New person" clears everything.
- **Rules are code, not AI.** Age limits, intervals, cantonal permissions and insurance are explicit rules with a source id. AI may only read the booklet and the pharmacist confirms every entry.
- **Every user-facing text is a message key** in both DE and FR: UI texts in `de.json` / `fr.json`, vaccine info texts in `rules/vaccine_info/`. The parity tests fail otherwise.
- **No brand recommendations, no diagnosis.** "Doctor needed" is the furthest the tool goes. Products are only listed in `info.products`: all authorised ones, alphabetical, never rated.
- **Cantonal text wins** over the pharmaSuisse overview (see `crosscheck_pharmasuisse_csv` in `rules/cantonal.json`).
- One branch per person, merge into `main` via pull request. Keep `main` deployable.

## Deploy

Vercel, Vite preset (build `npm run build`, output `dist`). Turn on deployment protection so only the team and the jury can open it. The app is static: the server never receives patient data.
