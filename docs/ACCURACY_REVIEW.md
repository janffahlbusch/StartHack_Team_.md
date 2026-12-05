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
| Counter timing | The scan dialog recovers after 55 seconds and retains entries reviewed before an attempted page add. | Time the complete counter visit on the jury device, including first model download, OCR, human confirmation and follow-up questions. |

For each rule, record the exact source passage and locator, source version/date, precise condition/action, independent reviewer and review date, decision (approved/blocked), and cases supporting or challenging it. Keep organizer data private. Resolve decision-changing ambiguities with an appropriately qualified reviewer before real-world use.

## Demo release checks

- The configured Supabase endpoint returned `2026-12-02+5213ad2071` with a matching integrity hash. It had no `vaccine_info` or structured dTpa-IPV permissions. The audited build, `2026-12-02+0315d35e60`, has patient information for all ten result lines and the three formulation-specific entries documented in the frozen workbook. Verify the approved hosted rulebook alongside the deployed frontend before the jury demo.
- A cold Chrome upload of all B1 photos reached review in 54.6 seconds and showed 16 editable rows. This measurement ends before manual verification, questions and the final answer. Repeat the complete workflow on the jury device before making a timing claim.
