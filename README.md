# Vaccine Navigator (START Hack League Zurich 2026, GSK case)

A Swiss pharmacy-counter assistant: answers vaccination questions with sources, reads fictional vaccination booklets, and explains the result to the patient in plain language, in German and French.

Plan, decisions and the decision flow: [Miro board](https://miro.com/app/board/uXjVEG5K2kA=/). Shared data contract: [FORMATS.md](FORMATS.md). Case text: [CASE_BRIEF_ORIGINAL.txt](CASE_BRIEF_ORIGINAL.txt).

## Setup

1. Install Node.js 20 or newer.
2. `npm install`
3. Get the organizer data pack from the Drive link and put it at `GSK_Data_Pack/` in this folder. It is git-ignored and must never be committed.
4. `npm run dev` and open the printed link.
5. `npm test` runs all tests.

Optional: copy `.env.example` to `.env.local` to change "today" (default `2026-12-05`).

## Layout

| Path | Owner | What |
|---|---|---|
| `rules/cantonal.json` | generated | Cantonal table as JSON. Rebuild with `py -I scripts/xlsx_to_json.py`, never edit by hand |
| `rules/sources.json` | generated | Exact quotes from the official PDFs. Add quotes in `scripts/build_sources.py`, then `py -I scripts/build_sources.py` |
| `rules/vaccines/` | Jan | One JSON file per vaccine: schedule, intervals, step 3 of the decision flow |
| `src/engine/` | Jan | Rules engine: `CounterInput` → verdicts. Pure TypeScript, no AI, no network |
| `src/reader/` | Maxi | Booklet photo → unconfirmed entries |
| `src/` (UI), `src/i18n/` | Nils | Counter screen, confirmation screen, patient view, DE/FR texts |
| `tests/` | Maxi | Expected outputs for B1–B5, counter cases, DE = FR parity |

The scripts need Python 3 with `openpyxl`, and `pdftotext` (poppler) for the sources script.

## Rules for everyone

- **Fictional data only.** Only the organizer booklets B1–B5 and made-up counter cases.
- **Nothing is stored.** Patient data lives only in React state: no localStorage, sessionStorage, IndexedDB, cookies, server logs or analytics with patient data. "New person" clears everything.
- **Rules are code, not AI.** Age limits, intervals, cantonal permissions and insurance are explicit rules with a source id. AI may only read the booklet and the pharmacist confirms every entry.
- **Every user-facing text is a dictionary key** in both `de.json` and `fr.json`. The parity test fails otherwise.
- **No brand recommendations, no diagnosis.** "Doctor needed" is the furthest the tool goes.
- **Cantonal text wins** over the pharmaSuisse overview (see `crosscheck_pharmasuisse_csv` in `rules/cantonal.json`).
- One branch per person, merge into `main` via pull request. Keep `main` deployable.

## Deploy

Vercel, Vite preset (build `npm run build`, output `dist`). Turn on deployment protection so only the team and the jury can open it. The app is static: the server never receives patient data.
