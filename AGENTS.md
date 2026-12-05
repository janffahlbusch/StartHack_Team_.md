# START Hack League Zurich — GSK project handoff

Source of truth: read CASE_BRIEF_ORIGINAL.txt first for the original Hack League case wording. CASE_BRIEF.md is only a checklist. The original case text may live in the private team repo (janffahlbusch/StartHack_Team_.md); do not publish it anywhere public.

Project state: plan and decision flow on the Miro board (https://miro.com/app/board/uXjVEG5K2kA=/), data contract in FORMATS.md, setup and team rules in README.md. Stack: Vite + React + TypeScript, static app on Vercel, no server-side patient data.

1. Read CASE_BRIEF.md, GSK_Data_Pack/00_README.pdf and GSK_Data_Pack/05_GSK_PRESENTATION.pptx before planning. The official case page is linked in CASE_BRIEF.md.
2. Treat GSK_Data_Pack as the unchanged organizer input: official reference PDFs, spreadsheet files and fictional booklet images. Do not overwrite or publish these files.
3. The extra gsk_pharmacy_permissions_CH_2026-11-11.csv is a verified transcription of the public pharmaSuisse table (26 cantons x 6 columns). It is a pharmacy-permission lookup, not a recommendation engine. The PDF labels dTpa only; dT without pertussis needs separate evidence. Preserve follow-up-only and needs-review behavior; cantonal rules take precedence. Compare the organizer workbook before using either as the project baseline.
4. Suggested differentiator: same confirmed fictional record across two cantons; same federal recommendation, different pharmacy permission, each with a source. Show a clipped label or unreadable date triggering human review rather than a guess.
5. Implementation has started (team of three: Jan rules engine, Maxi booklet reader and tests, Nils frontend and language; see README "Start here"). Work on your own branch and merge into main via pull request. Do not upload the data pack or publish anything outside the private repo. Use organizer fictional samples only.
