# Accuracy and evidence review queue

This is the review queue for the hackathon prototype. The engine uses the frozen challenge documents. The on-device booklet reader has an automated accuracy and timing check against all five supplied fictional booklets. Those results cover the supplied scans and the software behaviors exercised by the tests.

| Area | Current safeguard | Evidence / unresolved decision |
|---|---|---|
| TBE dose schedules | Uncertain or incomplete series require review; three-dose completion requires pharmacist verification of the product-specific schedule. | `IMPFPLAN_3.1A_TBE_SCHEDULE`. Independently verify B1's transcription and schedule before attesting. Accelerated and interrupted schedules need an expert-reviewed model. |
| dT and dTpa | Plain dT permission is `not_confirmed` where only dTpa is listed. | `IMPFPLAN_T1_FN13_NO_DT`; relevant `CANTON_*_DTPA`. Confirm actual formulation and cantonal permission. |
| Healthy-only cantons | A known health risk triggers doctor review; otherwise an explicit canton-specific health assessment is needed. | `CANTON_*_GENERAL`. Interpretation and each canton's current legal text require independent review. |
| Follow-up-only permissions | A prior entry alone cannot establish that the first-dose doctor condition is met. | `CANTON_*` rows. Define evidence of eligible first dose/series. |
| Zoster and MenB | Too-close documented series requires review; delayed second zoster dose requires review. | `KLV_4.17_ZOSTER65`, `IMPFPLAN_1.3D_MENB_SCHEDULE`. Confirm product/special schedules and indications. |
| Insurance | Future-dated 2027 coverage is withheld for the 2026 demo; work/travel exclusion is evaluated separately from doctor orders. | KLV reference 2027. Confirm mixed work/travel and personal indications, special products and older rules. |
| Unknown / partial / duplicated records | Unknown, unconfirmed, imprecise and duplicate rows stop the relevant answer. | Add per-vaccine history-completeness and reader candidate classifications; an empty record is currently treated as no documented dose. |
| Influenza / COVID season | Outside configured season the result is unknown; the flu season start remains an assumption with warning. | OPEN-2 to OPEN-4 require clinical adjudication. |
| Source support | Structural checks and verbatim quote extraction detect missing citations and altered text. | A reviewer must check that each passage supports its exact rule, subgroup, version and canton. OPEN parameters may still drive definitive results; review all rules, especially decisions marked with warnings. |
| Release safety | The rulebook is pinned per visit, and output records engine/rulebook/date. Loader checks hashes and compatibility shape. | A signed tested-pair manifest, activation/revocation and urgent invalidation are not implemented. Verify the exact pair before release. |
| Evaluation | Regression tests cover specific known failures and malformed inputs. The review compared all 208 cantonal rows and eight federal workbook summaries with the generated data. | Independently adjudicate B1–B5 and hidden fictional counter cases, all 26 cantons, boundary dates, dose timing, permissions, insurance, and false definitive answers. Report accuracy alongside abstention. |
| Counter timing | The scan dialog recovers after 55 seconds and retains entries reviewed before an attempted page add. Reader models preload when the app opens and stay cached; cross-origin isolation enables multithreaded OCR. | Time the complete counter visit on the jury device, including first model download, OCR, human confirmation and follow-up questions. |

For each rule, record the exact source passage and locator, source version/date, precise condition/action, independent reviewer and review date, decision (approved/blocked), and cases supporting or challenging it. Keep organizer data private. Resolve decision-changing ambiguities with an appropriately qualified reviewer before real-world use.

## Demo release checks

- Supabase now serves `2026-12-02+0315d35e60`, published 2026-12-05 15:07 UTC. It matches the audited build, including `vaccine_info` and the structured dTpa-IPV permissions, and an isolated Chrome page loads it with a valid integrity hash. The previous row, `5213ad2071`, is kept. `main`'s validator accepts the new rulebook, because the added fields are optional. After any rule change, run `npm run rules:sql`, publish the SQL, then run `npm run rules:check-hosted`, which exits non-zero until the hosted and local versions match.
- Booklet upload to review, all B1 photos, headless Chrome on the development laptop (12 threads, Intel Gen-9 GPU). Before this change: 54.6 s cold. After it, with models preloaded at app start and kept in Cache Storage plus multithreaded WASM under COOP/COEP:
  - 31.8 s for a fresh browser profile that scans 10 s after load. Most of this is the first ~100 MB model download.
  - 16.3 s after a reload, with models served from Cache Storage.
  - 12.1 s for a second scan on the same page.

  Pre-open the app on the jury device before the demo, so the downloads finish before the first patient. The measurement ends at review. Manual verification, questions and the final answer still need to be timed on the jury device. Safari ignores `credentialless` and runs single-threaded, which is slower but still works.
