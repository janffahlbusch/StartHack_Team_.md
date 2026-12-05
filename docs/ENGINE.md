# Rules engine and rulebook pipeline

The engine answers, per vaccine line: is it recommended and due (with the calculation), may this pharmacy give it, does basic insurance pay, and is a doctor needed. Every part cites an exact source passage. It runs in the browser as a pure TypeScript function, with no network, no AI and no stored data.

```
rules/vaccines/*.json ─┐  (hand-written parameters, each with a source id)
rules/canton_conditions.json ─┤  (hand-written reading of each canton's general conditions)
rules/cantonal.json ──┤  (generated from 02_Cantonal_table.xlsx)
rules/sources.json ───┘  (generated: exact PDF quotes + one source per cantonal row)
        │  npm run rules:build  (fails on an unknown source id or a missing cantonal row)
        ▼
build/rulebook.json  (one versioned file, e.g. 2026-12-02+5213ad2071; git-ignored, never committed)
        │  npm run rules:sql  (runs all tests, writes build/publish_rulebook.sql → paste into the SQL editor)
        ▼
Supabase public.rulebooks  (read-only for the app, rule data only)
        │  loadRulebook(): newest row → check sha256, structural contract and version fingerprint → else no answers
        ▼
Browser: evaluateVisit(counterInput, rulebook)  →  verdicts (keys, params, source ids)
```

Patient answers stay in React state. Only the rulebook is downloaded, and nothing is uploaded. There is no rulebook copy in the app: if Supabase is unreachable or the rulebook fails verification, the app shows "rulebook unavailable" and gives no answers. Tests build the rulebook in memory from `rules/` (`tests/engine/fixtures.ts`), exactly as it would be published.

## Change a rule

1. Edit the parameter in `rules/vaccines/<target>.json` (value plus source id). For a new quote, add it to `QUOTES` in `scripts/build_sources.py`: the script cuts the quote from the PDF text, so it is exact.
2. `npm run rules:build` (regenerates sources, writes `build/rulebook.json`). The version changes with the content hash.
3. `npm test`. The golden cases and invariants must pass.
4. `npm run rules:sql`, then paste the SQL (already on the clipboard) into the Supabase SQL editor and click Run. No key is needed: you are logged into the dashboard. The SQL checks the hash inside the database, so a cut-off paste publishes nothing. The rulebook is pinned for a visit; reload or use New person to fetch the latest version. Old versions stay in the table for traceability.

Logic changes (not just numbers) are code changes in `src/engine/` and need a redeploy. Increment `ENGINE_VERSION` for every logic change. Visit results record the engine version, rulebook version, evaluation date and, when supplied by the loader, the full SHA-256. The schema validator supports legacy schema-1 releases and rejects an explicit incompatible `engine_contract`; this is a structural check, not an automatic tested-pair, activation or revocation system. Independently test the exact engine/rulebook pair before release. An already-open visit is not notified of an urgent revocation.

## Supabase setup (once)

Project `gyilmoegqsalwvhyxmug`:
1. Run `supabase/migrations/20261205090000_rulebooks.sql` in the SQL editor. It creates the table, turns on RLS with public read, and grants no write access for `anon`/`authenticated`. The database is public to read; only someone logged into the dashboard can add a version. No secret key is used anywhere.
2. Put `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (the publishable key) in `.env.local` and in Vercel. Without them the app gives no answers.
3. Publish the first version with `npm run rules:sql` and paste it into the SQL editor.

Note: the anon key is public, so anyone with the URL can read the rulebook. It contains quotes from public BAG documents and the organizer's cantonal table. Check that this is acceptable under the hackathon data rules before publishing.

## How it stays accurate

| Mechanism | Where |
|---|---|
| **Unknown never becomes "no".** A rule that reads a `null` fact throws `Need`. The engine evaluates both answers: if the verdicts are identical it answers, otherwise it asks exactly that question (`follow_up_question`). So a 30-year-old asking about shingles is never asked about pregnancy, but anyone who would get a dose today is. | `src/engine/index.ts` `solve()` |
| **Uncertain booklet data requires review.** Unconfirmed, undated or unclassified relevant rows return `unknown`; duplicate same-day rows require review. Invalid or impossible dates return `unknown`. A confirmed year- or month-only date ("1975") is evaluated at the first and last day it can stand for (clamped to birth and today); the line answers only if every combination gives the same verdict, and the calculation shows the date as written and an age as a range. Otherwise `unknown`. | `evaluateTarget()`, `evaluateBracketed()` |
| **Declared is not documented.** A row the person only declared ("lt. Pat", "dichiarato") is never counted as a dose. dT/dTpa apply Impfplan Tab. 4 fn. 3 (`IMPFPLAN_T4_UNKNOWN`: doctor, one dose plus antibody check). Other lines answer only if counting it or not gives the same verdict, else `unknown` (`check.self_reported_dose`). | `evaluateTarget()`, `dt` |
| **"I don't know" with where to check.** Cases the documents do not settle (OPEN items below) return `unknown` with the source to read, never a default. | `OpenItem` |
| **The calculation is the computation.** The same code that computes a date writes the "Show calculation" step, with its source. | `recommend.ts` |
| **Structure and citations are checked.** Build and loader check required fields, source IDs, canton rows, basic bounds, content hash and version fingerprint. This cannot establish clinical correctness or that a quote supports its rule. | `validate-rulebook.mjs` |
| **Answers never short-circuit each other.** Recommendation, doctor, pharmacy and insurance are computed separately. | `layers.ts` |
| **Language-free output.** The same input in DE and FR gives identical JSON (tested on 3000 generated cases). | `tests/engine/invariants.test.ts` |
| **Invariants on 3000 generated cases.** All cited sources exist; no brand names; deterministic; never "due, no doctor" while a safety gate is unknown or yes; never shingles below 50, or below 65 without immunodeficiency. | same |

## Decisions taken in the code (review with the team)

- **Plain dT:** the dT line returns `not_confirmed` in every canton until the actual formulation and cantonal permission are verified (OPEN-6).
- **Childhood doses (README: R1/R2 "read but not counted for adult recommendations"):** pneumococcal doses before age 5 (infant schedule, `IMPFPLAN_T1_FN6_PCV_CHILD`) and MenACWY/MenB doses before 11 (`IMPFPLAN_1.3D_MEN_TEEN`) are listed in the calculation as not counted. Childhood tetanus doses DO count towards dT basic immunisation (Table 4 counts by age at first dose) and childhood TBE doses count towards the TBE series; the calculation says so. Confirm the dT/TBE reading with a mentor.
- **dT basic immunisation** counts documented tetanus doses: 5 if the first dose was before age 1, 4 if at 1–6, otherwise 3. Fewer → catch-up, which needs a doctor. A booklet with only one adult booster therefore goes to the doctor. This is conservative; confirm with a mentor.
- **No record at all** (`history_known: false`): `information_missing`, doctor needed and medical order (National_2027), only for lines where the vaccine would be recommended.
- **Healthy-only cantons:** known relevant health risks trigger doctor review even when age supplies the recommendation. Otherwise the pharmacist must assess `conditions.healthy_for_pharmacy` against the canton’s conditions (OPEN-7).
- **Confirmed booklet without an entry** for a vaccine counts as "never vaccinated" (team decision D-1).
- **TBE series:** incomplete records require product/schedule review. For a documented three-dose series, the pharmacist must verify the product-specific schedule (`conditions.tbe_series_verified`) before the engine counts it complete. This verification has not yet been independently performed for B1.
- **Follow-up-only cantons:** a previous date alone does not prove a doctor established the necessary first-dose eligibility; the permission remains `follow_up_only`.
- **Insurance effective date:** before `insurance_as_of` the engine answers what basic insurance pays from that date (KLV reference document of 1.1.2027) with its sources, and adds the cited warning `warn.insurance_rules_from` (`KLV_0_VERSION_2027`). The UI shows "rules effective 01.01.2027" beside it. A work/travel exclusion is checked independently of a doctor order once those rules apply; mixed indications need review.
- **Doctor gates** are checked only when a dose is due now; the first one that applies is shown.

## Open items

Until a mentor answers, each item behaves as stated (never a guess).

| ID | Question | Engine now |
|---|---|---|
| OPEN-1 | Healthy < 65 without indication asks for flu | `up_to_date`, reason "may be considered on request", insurance no |
| OPEN-2 | Which doses count as "this flu season"? | Dose on or after 1 September; warning shown |
| OPEN-3 | Flu outside the season (April–August) | `unknown` |
| OPEN-4 | COVID outside autumn/winter (April–September) | `unknown` |
| OPEN-5 | TBE series interrupted for years | `unknown`: review product and schedule |
| OPEN-6 | Does a dTpa permission cover a dT booster? | `not_confirmed` until formulation and permission are verified |
| OPEN-7 | "Healthy persons only" cantons and risk-group indications | Assess health independently; doctor review for known risks |
| OPEN-8 | GE page: reimbursed vaccines need a prescription (pre-2027) | Warning, permission unchanged |
| OPEN-9 | Tetanus after injury (pharmacy exception) | All post-exposure → doctor |
| OPEN-10 | Shingles dose 2 more than 6 months after dose 1 | `unknown`: review timing |
| OPEN-11 | PCV top-up after PCV13/15 given before 2023: covered? | Insurance `unknown` |
| OPEN-12 | MenB series that crosses the 20th birthday | `unknown` |

## Official French and Italian passages

Every Impfplan quote (D01) has the same passage in the official BAG French (D06) and Italian (D07) plans: source ids `<ID>__FR` / `<ID>__IT`, linked from `translations` on the German source, with their own page, version and evidence image. The pages differ from D01 (the IT plan is one page earlier around 1.5d), so each passage has its own markers in `TRANSLATIONS` in `scripts/build_sources.py`. Rules always cite the German source; the source reader shows the FR/IT passage in those languages with the German reference quote beside it. KLV, commentary and RSV bulletin exist only in German in the pack.

Full rule list with quotes: [rules-inventory.md](rules-inventory.md).
