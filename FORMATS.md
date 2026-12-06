# Entry and verdict formats (draft v0.5)

The shared contract between the booklet reader (Person 2), the rules engine (Person 1) and the frontend (Person 3). Agree on this first, then work in parallel. Field names are English. Every text shown to users is a message key with parameters, so DE and FR give the same result. Translation uses `use-intl` (ICU messages).

"Today" is a setting, default `2026-12-05` (README). Insurance (OKP) rules from the KLV are dated `2027-01-01` and are reported separately.

v0.2 changes after the GPT and Gemini reviews: separate answers for recommendation, pharmacy permission and insurance; pharmacy canton separate from the patient's address; finer vaccine types; stamp and self-reported flags; calculation steps as dictionary keys; structured "I don't know"; patient explainer fields; B1 example age corrected (34).

v0.3 changes after the second Gemini review: pneumococcal split by vaccine type; no postcode extracted; risk conditions as a fixed checklist; the pharmacist confirms all rows at once; the 4 answers never short-circuit each other; series in progress; full doctor-needed list.

v0.4 changes with the rules engine (see [docs/ENGINE.md](docs/ENGINE.md)):
- **Question targets** are the case lines, not booklet kinds: `influenza`, `covid_19`, `tbe`, `herpes_zoster`, `dt` (diphtheria-tetanus booster), `pertussis` (dTpa component), `pneumococcal`, `men_acwy`, `men_b`, `rsv`.
- **Counter input** gains `birth_date` (preferred over `age`: exact birthdays and age at each dose), `today`, and in `conditions`: `autoimmune` (asked only in AR, SG, ZH), `tbe_exposure`, `work_or_travel`, `covid_infection_date` (`"none"`, a date, or `null`) and `indications` (one yes/no per vaccine-specific risk list: `influenza_risk`, `covid_risk`, `pneumo_risk`, `rsv_high_risk`, `rsv_very_high_risk`, `men_risk`). The lists differ per vaccine (e.g. BMI ≥ 40 for flu, ≥ 35 for COVID), so the pharmacist ticks each against the source list. `risk_conditions` keeps `nursing_home`, `infant_contact`, `health_worker` and new `risk_person_contact`.
- **Entry kinds** gain `herpes_zoster_live` (old live vaccine). Childhood DTPa combinations are entered as `dtpa_ipv` (they count as tetanus and pertussis doses).
- **Verdict** gains `recommendation.next_dose`, `pharmacy.confidence` (`confirmed`, `single_source`, `outdated_source`), `insurance.reason`, `checks`, `warnings`, and `rules_version` on every result. `pharmacy.permission` gains `below_min_age`. Doctor reasons carry their source id. `unknown` results carry `needs_review`.
- **Source ids** are the verified ids from the rules inventory (e.g. `IMPFPLAN_3.1A_TBE_BOOSTER`, `KLV_4.11_TBE`), plus one source per cantonal row (`CANTON_ZH_TBE`), per canton (`CANTON_ZH_GENERAL`) and per National_2027 row (`NAT2027_R5`). Sources carry `doc_id` (D01–D05, T01) and `section`. The ids in the examples below (`src-…`) are from v0.3.

v0.5 accuracy safeguards:
- `conditions.healthy_for_pharmacy` is a pharmacist assessment of the canton's healthy-person conditions (`true`, `false`, or `null`); it is independent of why the vaccine is recommended.
- `conditions.tbe_series_verified` records whether the pharmacist has checked the documented TBE series against the actual product schedule (`true`, `false`, or `null`). It is not inferred from dose count or entry confirmation.
- Unclassified, unconfirmed, partially dated and possible duplicate rows require review. Malformed inputs return `unknown` and field paths in the visit's `validation_errors`.
- The visit result includes `engine_version`, `rules_version`, `evaluated_on`, and optional `rulebook_sha256`. The caller supplies the SHA from `loadRulebook`; it is `null` otherwise.
- Before the insurance rulebook effective date, coverage is the answer under the 2027 rules (`insurance.as_of`), with the cited warning `warn.insurance_rules_from`. The combination of work/travel and other indications remains a clinical-policy review item.
- `same_visit` is `unknown` while individual results, pharmacy permissions or doctor checks are unresolved.

## 1. Entry: one vaccination line

Produced by the booklet reader or by manual entry. The rules engine only accepts entries the pharmacist has confirmed.

```json
{
  "entry_id": "B1-p4-r1",
  "vaccine": "tbe",
  "product_raw": "FSME-Immun 0,5 ml",
  "page_heading_raw": "Frühsommer-Meningoenzephalitis (FSME)",
  "date_raw": "3.4.15",
  "date": "2015-04-03",
  "date_precision": "day",
  "dose_label": null,
  "lot": "VR2Q41",
  "has_stamp": true,
  "self_reported": false,
  "source": { "kind": "booklet", "file": "B1_Meier_p3-4.jpg", "page": 4, "row": 1 },
  "confidence": "medium",
  "issues": ["short date format, read as D.M.YY"],
  "confirmed_by_pharmacist": false
}
```

| Field | Values | Notes |
|---|---|---|
| `vaccine` | `influenza`, `covid_19`, `tbe`, `herpes_zoster`, `tetanus`, `dt`, `dt_ipv`, `dtpa`, `dtpa_ipv`, `pneumo_pcv13`, `pneumo_pcv15`, `pneumo_pcv20`, `pneumo_pcv21`, `pneumo_ppv23`, `men_acwy`, `men_b`, `rsv`, `other`, `unknown` | Classified from the product text, **not** the page heading: B2's flu page contains a COVID entry (Spikevax), and "Andere Impfungen" pages mix vaccines |
| `page_heading_raw` | text | A hint only |
| `date` / `date_precision` | ISO date or `null` / `day`, `month`, `year` | `1977` → `year`. Never guess the missing parts |
| `has_stamp` | bool | No stamp or signature → shown to the pharmacist |
| `self_reported` | bool | "lt. Pat" (laut Patient), "selon le patient", "dichiarato" → shown to the pharmacist. "recopié" (copied from an earlier record) counts as documented |
| `confidence` | `high`, `medium`, `low` | `low` or any `issues` → confirmation screen |

### Booklet page 1

Only what the rules need. Name and street are not extracted.

```json
{
  "birth_date": "1992-03-14",
  "allergies_raw": null,
  "remarks_raw": null
}
```

`allergies_raw` / `remarks_raw` are shown to the pharmacist as-is and never interpreted (B3 has "Penicillin?").

## 2. Counter input

```json
{
  "pharmacy_canton": "ZH",
  "language": "de",
  "age": 34,
  "conditions": {
    "pregnant": false,
    "immunodeficient": false,
    "risk_conditions": ["lung"],
    "contraindication_or_allergy_noted": null,
    "post_exposure": false
  },
  "history_known": true,
  "entries": ["B1-p2-r1", "B1-p4-r1"],
  "question": { "vaccines": ["tbe", "dtpa"] }
}
```

- `pharmacy_canton` is where the pharmacy is. It decides the permission and is **not** taken from the booklet.
- `risk_conditions` is a checklist the pharmacist ticks, never a diagnosis: `heart`, `lung`, `metabolic` (e.g. diabetes, BMI 40+), `kidney`, `liver`, `spleen`, `neuro_muscular`, `cancer_or_transplant`, `nursing_home`, `infant_contact` (regular contact with babies under 6 months), `health_worker`. Each group maps to the vaccines it affects (Miro risk-groups card). `null` means not asked yet.
- Booklet entries: the pharmacist confirms all rows at once with one click. Unclear rows (low confidence, issues, no stamp, self-reported) are highlighted and must be checked or corrected first.
- Unknown facts are `null`, never `false`. When a `null` changes the answer, the engine returns a follow-up question instead of a verdict.
- The structured form is the main input. Free-text parsing is optional and comes later.

## 3. Verdict: one per vaccine

Three separate answers, each with its own sources.

```json
{
  "vaccine": "tbe",
  "result": "answer",
  "recommendation": {
    "status": "booster_due",
    "reason": { "key": "tbe.booster_due", "params": { "due_since": "2026-01-19" } },
    "calculation": [
      { "key": "calc.tbe.basic_series_complete", "params": { "doses": ["2015-04-03", "2015-05-08", "2016-01-19"] }, "source": "src-impfplan-tbe" },
      { "key": "calc.add_years", "params": { "from": "2016-01-19", "years": 10, "result": "2026-01-19" }, "source": "src-impfplan-tbe" },
      { "key": "calc.compare_today", "params": { "date": "2026-01-19", "today": "2026-12-05" }, "source": null }
    ],
    "sources": ["src-impfplan-tbe"]
  },
  "pharmacy": {
    "canton": "ZH",
    "permission": "allowed",
    "min_age": 16,
    "conditions_key": "canton.zh.general",
    "sources": ["src-ct-zh-tbe"]
  },
  "insurance": {
    "as_of": "2027-01-01",
    "covered": "yes",
    "sources": ["src-klv-tbe"]
  },
  "doctor_needed": { "value": false, "reasons": [] },
  "needs_review": [],
  "rules_version": "2026-12-02"
}
```

| Field | Values |
|---|---|
| `result` | `answer`, `follow_up_question`, `unknown` |
| `recommendation.status` | **Only the 4 brief statuses:** `up_to_date`, `booster_due`, `catch_up_needed`, `information_missing`. `up_to_date` also covers "not recommended for this person (yet)", and the `reason` says which (e.g. `zoster.not_yet_recommended`, from age 65). `information_missing` is used only when there is no record at all. One unclear entry goes to `needs_review` instead. A series in progress whose next dose is not yet due is `up_to_date` with the next dose date (e.g. shingles dose 2 due 2026-12-15) |
| `pharmacy.permission` | `allowed`, `follow_up_only`, `not_in_cantonal_list`, `not_confirmed` (e.g. dT where only dTpa is listed) |
| `insurance.covered` | `yes`, `no`, `medical_order_needed`, `unknown`. Example: RSV for non-pregnant adults is not reimbursed |
| `doctor_needed` | From National_2027: pregnancy, immunodeficiency, unknown status without a record, live vaccines, post-exposure (except tetanus after an injury with complete basic immunisation), catch-up of basic immunisation against diphtheria, tetanus or polio, mpox. Also when the canton's general conditions are not met (e.g. "healthy persons only") |
| `needs_review` | Entry IDs to confirm. Kept separate from `status` |
| `calculation` | Required for at least two vaccines (start with TBE and dT/dTpa). Dictionary keys with parameters, so DE and FR match |

When `result` is `unknown`:

```json
{ "result": "unknown", "where_to_check": { "key": "check.cantonal_text", "url": "https://..." } }
```

When `result` is `follow_up_question`:

```json
{ "result": "follow_up_question", "question": { "key": "ask.pregnant", "field": "conditions.pregnant" } }
```

### Same visit: several vaccines together

Returned once per visit when the question names more than one vaccine (deck slide 10: "Allowed together?").
In the full counter dashboard, the summary covers the named doses that are due today and appears when at least two are due.

```json
{
  "vaccines": ["influenza", "herpes_zoster"],
  "same_visit": "allowed",
  "reason": { "key": "coadmin.inactivated_any_interval" },
  "sources": ["src-impfplan-coadmin"]
}
```

`same_visit` is `allowed`, `interval_needed` (two live vaccines: same day or at least 4 weeks apart) or `unknown`. The case vaccines are non-live, but the engine returns `unknown` until individual results and pharmacy/doctor checks are resolved. Source: Impfplan 2026, chapter 5a, PDF page 43: "Die gleichzeitige Verabreichung verschiedener Impfstoffe in einem bestimmten Alter ist aus immunologischer Sicht ohne signifikante Erhöhung der Nebenwirkungsrate möglich." and "Bei inaktivierten Impfstoffen oder sequentieller Gabe von inaktivierten und Lebendimpfstoffen ist ein solcher Abstand nicht nötig". The page is set in two columns, so check the exact wording of the herpes zoster sentence in the PDF before quoting it.

## 4. Source

```json
{
  "id": "src-impfplan-tbe",
  "document": "Schweizerischer Impfplan 2026",
  "publisher": "BAG / EKIF",
  "version": "Stand Februar 2026",
  "date": "2026-02",
  "file": "BAG_Schweizerischer_Impfplan_2026_DE.pdf",
  "locator": { "pdf_page": 22 },
  "quote": "Eine Auffrischimpfung wird alle 10 Jahre empfohlen.",
  "url": "https://www.bag.admin.ch/de/schweizerischer-impfplan"
}
```

- `locator` is `pdf_page` for PDFs, `{ "sheet": "Rules", "row": 101 }` for the cantonal table (or the Swissmedic list), or `{ "url", "retrieved" }` for a web page (Infovac).
- Quotes are copied exactly, never paraphrased.
- PDF citations can optionally include `locator.rects`, an array of `[left, bottom, right, top]` rectangles in PDF user-space points from the bottom-left origin of the cited page. Use one rectangle per line or highlighted block. `pdf_page` is a one-based file page, independent of the printed number. For a passage spanning pages, emit one citation per page.
- `pdf_url` can optionally point to the exact PDF edition that matches the citation. Use a same-origin URL or an HTTPS endpoint that allows the app's origin via CORS. `url` can still point to the publisher's landing page. Exact coordinates apply to the intended PDF edition only.

## 5. Vaccine info: attached to every result

Every `VaccineResult` (`answer`, `follow_up_question` and `unknown`) carries `info`: background on the vaccine that is the same for every person. It never influences the verdict (a test checks that the results are identical without it). There is one view for everyone: pharmacist and patient see the same info.

```json
"info": {
  "disease":      { "key": "info.tbe.disease", "sources": ["INFOVAC_TBE_DISEASE", "INFOVAC_TBE_NO_TREATMENT"] },
  "vaccine_type": ["inactivated_whole_virus"],
  "how_it_works": { "key": "info.tbe.how", "sources": ["INFOVAC_TBE_VACCINE"] },
  "side_effects": {
    "common": [{ "key": "info.tbe.side.local" }, { "key": "info.side.headache" }],
    "rare":   [{ "key": "info.tbe.side.allergy" }],
    "note":   null,
    "sources": ["INFOVAC_TBE_SIDE", "INFOVAC_TBE_SIDE_RARE"]
  },
  "history": {
    "key": "info.tbe.history", "params": { "year": 1979 },
    "sources": ["INFOVAC_TBE_NO_TREATMENT", "INFOVAC_TBE_AGE_2024"],
    "earliest_authorisation_ch": { "date": "1979-08-06", "source": "SWISSMEDIC_450_2" }
  },
  "products": [
    { "name": "Encepur N, Injektionssuspension", "holder": "Bavarian Nordic Berna GmbH", "authorisation_number": 627,
      "first_authorised": "1999-11-08", "atc": "J07BA01", "vaccine_type": "inactivated_whole_virus", "source": "SWISSMEDIC_627_1" }
  ],
  "products_note":   { "key": "info.products_note", "params": { "date": "2026-11-30" } },
  "products_remark": null
}
```

| Field | Notes |
|---|---|
| `disease` | What the vaccine protects against |
| `how_it_works` | How the vaccine works, in plain language |
| `side_effects` | `common` and `rare` lists of texts, optional `note` (e.g. "usually gone within a few days") |
| `history` | Why the vaccine was developed and how it changed. `earliest_authorisation_ch` is the earliest first authorisation among the products listed today (Swissmedic), not the first vaccine ever |
| `products` | Every Swissmedic-authorised product for this target, taken mechanically by ATC code. Sorted alphabetically; same fields for every product; no rating, ranking, preference or efficacy per product (the validator rejects such fields) |
| `products_remark` | Optional sourced remark, e.g. dT: no plain dT vaccine is available |
| `vaccine_type` | `inactivated_whole_virus`, `inactivated_split_or_subunit`, `mrna`, `subunit_adjuvanted`, `toxoid`, `toxoid_combination`, `polysaccharide`, `conjugate`, `protein`, `protein_adjuvanted`, `live_attenuated` |

- Texts are message keys. Their DE and FR texts travel with the rulebook in `rulebook.messages.de|fr` (nested, ICU format) and are translated with `use-intl` together with the local UI texts (`src/i18n`), so info texts can change through Supabase without a redeploy.
- Plain language, no diagnosis. Brand names appear only in `products` and in source quotes, never in a text.
- Every block cites sources: Infovac disease pages (`INFOVAC_*`, L01 in the organizer's source list, exact quotes) and the Swissmedic list of authorised vaccines (`SWISSMEDIC_<authorisation>_<dosage>`, one source per row). Web sources have `locator: { "url", "retrieved" }`.
- Where it comes from: `rules/vaccine_info/<target>.json` (hand-written keys and DE/FR texts), `rules/vaccine_products.json` and `rules/vaccine_info_sources.json` (generated by `scripts/build_vaccine_info.py`). A rulebook without `vaccine_info` is still valid; then `info` is `null`.

## 6. Handoff QR: carry a finished run into the next run

`src/handoff` (pure TypeScript next to the engine, no server, nothing stored). The caller drops the QR when a new session starts.

- `evaluateVisitWithHandoff(input, rulebook, { history, rulebook_sha256?, baseUrl? })` returns the normal `VisitResult` plus `handoff: { token, qr_text, qr_svg } | null`. `handoff` is `null` while any result is a `follow_up_question` or the input is invalid.
- `importHandoff(scanned, current | null)` accepts a bare token or a URL with `#h=<token>`. It returns `{ input, history, previous, warnings }` or `{ ok: false, error }` (`malformed`, `unsupported_version`, `too_large`, `invalid_input`). The next run always recalculates; `diffOutputs(previous.output.results, newResults)` lists the vaccines whose decisive fields changed.
- The app passes its own URL as `baseUrl`, so the QR holds `https://<app>/#h=<token>` and any phone camera offers to open it. On load the app reads `#h=` (or `?h=`), removes it from the address bar with `history.replaceState` and shows the recalculated results. The token stays after `#`, which browsers never send to the server.
- Warnings: `rules_version_changed` (`from`, `to`), `rulebook_changed` (same version label, different SHA), `engine_version_changed`, `rules_version_unverified` (current rulebook not loaded, pass `null`).

Token: `H2.` + base64url(deflate-raw(wire JSON)), at most 2000 characters (QR error correction M). The wire JSON is a positional array (entries, history and output as arrays, enum values as indexes, rulebook SHA cut to 16 hex characters) so a typical run fits a version-24 QR; decoding restores the payload below:

```json
{
  "v": 1, "created": "2026-12-05", "rules_version": "2026-12-02", "engine_version": "0.2.0", "rulebook_sha256": "…",
  "input": { "…": "CounterInput, sanitized" },
  "history": [{ "param": "birth_date", "value": "1992-03-14", "asked": "basics" }],
  "output": { "results": [{ "vaccine": "tbe", "result": "answer", "status": "up_to_date", "permission": "allowed", "covered": "yes", "doctor_needed": false, "detail": "tbe.up_to_date" }], "same_visit": "unknown" }
}
```

Privacy: the token holds the birth date, answers and vaccination dates, but never a name, the booklet image, file names or page/row references (`source` becomes `{ "kind": "manual" }`, `page_heading_raw` becomes `null`). It is not signed, so an edited QR only changes the input, which is recalculated and validated with `inputErrors`. Browsers do not send the `#h=` fragment to the server.

## Open points

- The B1 TBE reading above is a draft by Claude. Person 2 checks it against the photo, especially `3.4.15` and the handwritten 19.1.16 entry with no label or lot.
- Mentor questions: does a dTpa permission cover dT? Is a hosted open vision model acceptable for fictional images, given that slide 11 says "nothing leaves the device"?
- Script the cantonal table (xlsx) into JSON rather than copying it by hand.

## Checked in the PDFs (2026-12-05)

- **dT interval** (Impfplan p.15, 1.5a): "Wenn eine Impfdosis vor dem Alter von 65 Jahren verabreicht wurde, gilt ein Intervall von 20 Jahren bis zur nächsten Auffrischimpfung." There is no cap at 65.
- **Incomplete dT series** (Impfplan p.21, 2.3 and Table 4): "Bei einer unterbrochenen Impfserie muss nicht wieder von vorne begonnen werden." Table 4 gives the dose plan by age, doses received and interval. Unknown status: 1× dT-IPV, then serology.
- **No dT vaccine available** (Impfplan p.21): "mangels eines dT-Impfstoffs auf dT-IPV bzw. dTpa (-IPV)-Impfstoffe ausweichen". In practice the booster is often dTpa, which the cantonal table does list.
- **Same visit** (Impfplan p.43, 5a): the herpes zoster sentence really says "mit anderen inaktivierten Lebendimpfstoffen" (likely a typo in the source). Quote it exactly, but base the rule on the general sentence.
- **Insurance** (KLV reference document 2027, ch. 2): no cover for occupational or travel indications, and the vaccine must be on the Spezialitätenliste. RSV (4.20, p.21): "Keine Kostenübernahme der RSV-Impfung für erwachsene Personen unabhängig vom Alter und von Risikofaktoren ausser für schwangere Personen in der 32 0/7–36 0/7 Schwangerschaftswoche". Pregnancy itself means a doctor is needed (National_2027).
- **Insurance follow-up question:** "Is this for work or travel?" A yes means not covered by OKP.
