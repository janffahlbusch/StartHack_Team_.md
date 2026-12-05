# Rules inventory

> Reference list the engine was built from (rule ids such as `TBE-S3` are for review only; the code cites the source ids). Source ids are the ids in `rules/sources.json`; open items are in [ENGINE.md](ENGINE.md#open-items). Decisions D-2/D-3 (booklet sex, postcode) were dropped: FORMATS v0.3 extracts neither.

Every rule the engine will code, per vaccine, in the layers Gate → Recommendation → Schedule → Pharmacy permission → Insurance.
Each source id below links to an exact quote (German original) checked against the PDF text by script; T01 quotes are the workbook cells (English). `OPEN-n` = not answerable from the data pack, see `open-questions.md`.

Documents (04_Sources_metadata.xlsx):

- **D01** Schweizerischer Impfplan 2026 (BAG / EKIF), Stand Februar 2026. https://www.bag.admin.ch/dam/de/sd-web/Oj0BSN-w-Ggs/Schweizerischer%20Impfplan_2026_DE_Web_final%20(3).pdf
- **D02** Referenzdokument Prophylaktische Impfungen (KLV Art. 12a) (BAG), Version of 01.01.2027 (replaces version of 01.07.2026). https://www.bag.admin.ch/dam/de/sd-web/i47oc0NkmKhD/KLV_Art.%2012a_Referenzdokument%20Prophylaktische%20Impfungen%20vom%201.%20Januar%202027.pdf
- **D03** Kommentar zu den Änderungen der KLV vom 9. Juni 2026 per 1. Juli 2026 und 1. Januar 2027 (AS 2026 336) (BAG), Amendment of 09.06.2026, published 24.06.2026. https://www.bag.admin.ch/dam/it/sd-web/hB7uwEMylr2J/Kommentar%20zu%20den%20%C3%84nderungen%20der%20KLV%20per%201.7.2026%20und%201.1.2027.pdf
- **D04** Erlaubte Impfungen in der Apotheke nach Kantonen (pharmaSuisse), Stand 11.11.2026. https://pharmasuisse.org/system/files/media/documents/2026-11/261111_Erlaubte%20Impfungen%20in%20der%20Apotheke%20nach%20Kantonen.pdf
- **D05** Empfehlungen zur Impfung und Immunisierung gegen das Respiratorische Synzytial-Virus (RSV), Update 2026 (BAG Bulletin 2026, 1, 36–88) (BAG / EKIF), Published 29.09.2026. https://www.bag.admin.ch/de/bag-bulletin-2026-1-36
- **T01** Cantonal table: vaccinations allowed in pharmacies (8 vaccines × 26 cantons) (START Global, based on cantonal law and pharmaSuisse), Freeze date 02.12.2026. Cantonal sources listed per row in sheet 'Rules'

## All vaccines (gates, permission, insurance basics)

| Rule | Layer | Condition | Result | Sources | Status |
|---|---|---|---|---|---|
| ALL-G01 | GATE | Age < 16 (exact age from birth date to the day) | CONSULT_DOCTOR (UNDER_16) | KOMM_2.1_AGE16, NAT2027_R4 | CODE |
| ALL-G02 | GATE | Pregnant = YES or DONT_KNOW | CONSULT_DOCTOR (PREGNANT); UNKNOWN → NEED_CLARIFICATION Q_PREGNANT | NAT2027_R5, KOMM_2.1_PREGNANT, IMPFPLAN_5C_PREGNANCY | CODE |
| ALL-G03 | GATE | Immunodeficiency / immunosuppressive treatment = YES or DONT_KNOW | CONSULT_DOCTOR (IMMUNODEFICIENT); UNKNOWN → NEED_CLARIFICATION Q_IMMUNO | NAT2027_R5, KOMM_2.1_IMMUNO | CODE |
| ALL-G04 | GATE | history.source = NONE (no booklet, no documentation) | CONSULT_DOCTOR (UNKNOWN_STATUS_NO_RECORD) | NAT2027_R5, KOMM_2.1_UNKNOWN | CODE |
| ALL-G05 | GATE | Vaccination because of an exposure (contact with a case) | CONSULT_DOCTOR (POST_EXPOSURE). Tetanus after injury with complete basic immunisation is the only exception | NAT2027_R5, KOMM_2.1_POSTEXP | OPEN-9 |
| ALL-G06 | GATE | Canton general conditions exclude a fact that is YES (AR, SG, ZH: autoimmune disease; ZH, AR: live vaccines; several: pregnancy, immunodeficiency) | CONSULT_DOCTOR (CANTON_GENERAL_CONDITION) | CANTON_<CT>_GENERAL | CODE |
| ALL-G07 | GATE | Canton allows only healthy persons / persons 'without particular risk' AND the only indication is a risk group | CONSULT_DOCTOR (RISK_GROUP_CANTON_HEALTHY_ONLY) | CANTON_<CT>_GENERAL | OPEN-7 |
| ALL-C01 | GATE | Always | check_before: ANAPHYLAXIS_PREVIOUS_VACCINE, ACUTE_SEVERE_ILLNESS_POSTPONE (covered by the mandatory pre-vaccination questionnaire) | IMPFPLAN_5C_ANAPHYLAXIS, IMPFPLAN_5C_ACUTE | CODE |
| ALL-D01 | SCHED | Age thresholds | 'ab 65 Jahren' = from the 65th birthday; ages computed to the day | KLV_3_AGE_DEF | CODE |
| ALL-D02 | SCHED | Several vaccines in one visit (all 8 are non-live) | same visit allowed, no interval needed | IMPFPLAN_5A_COADMIN, IMPFPLAN_5A_INACTIVATED, RSV_BULL_TIMING | CODE |
| ALL-P01 | PERM | Canton row = Allowed and age ≥ row min. age | ALLOWED | CANTON_<CT>_<VAX>, KOMM_2.1_CANTONS | CODE |
| ALL-P02 | PERM | Canton row = Not in cantonal list | CONSULT_DOCTOR (NOT_IN_CANTONAL_LIST) | CANTON_<CT>_<VAX> | CODE |
| ALL-P03 | PERM | Canton row = Follow-up doses only and no earlier dose of this vaccine | CONSULT_DOCTOR (FIRST_DOSE_DOCTOR); with an earlier dose: ALLOWED | CANTON_<CT>_<VAX> | CODE |
| ALL-P04 | PERM | Age < canton row min. age (NE shingles: 65) | CONSULT_DOCTOR (BELOW_CANTON_MIN_AGE) | CANTON_<CT>_<VAX> | CODE |
| ALL-P05 | PERM | Row Status: 'Confirmed', '... + pharmaSuisse', 'cantonal text prevails' → CONFIRMED; 'pharmaSuisse only', 'pharmaSuisse; cantonal text is general' → SINGLE_SOURCE; 'older cantonal text' → OUTDATED_SOURCE | confidence + warning | CANTON_<CT>_<VAX> | CODE |
| ALL-P06 | PERM | GE: cantonal page says reimbursed vaccines need a prior prescription (pre-2027 rule) | warning GE_PRESCRIPTION_RULE_CONFLICT, not resolved | CANTON_GE_GENERAL, NAT2027_R5 | OPEN-8 |
| ALL-I01 | INS | Work or travel indication = YES | NOT_COVERED | KLV_2_WORK_TRAVEL | CODE |
| ALL-I02 | INS | Pharmacist billing | OKP only from 16; medical-order cases (ALL-G02…G05) are covered only with a doctor's order | KOMM_2.1_AGE16, NAT2027_R5 | CODE |

## flu

| Rule | Layer | Condition | Result | Sources | Status |
|---|---|---|---|---|---|
| FLU-R1 | REC | Age ≥ 65 | recommended yearly | IMPFPLAN_1.5C_FLU65 | CODE |
| FLU-R2 | REC | Age < 65 and a risk condition from the list, or nursing-home resident | recommended (RISK_GROUP) | IMPFPLAN_3.1E_FLU_RISK, IMPFPLAN_3.1E_FLU_RISKLIST | CODE |
| FLU-R3 | REC | Age < 65 and regular contact with risk persons or infants < 6 months, or health/care work, or poultry/wild birds | recommended (CONTACT_OR_WORK) | IMPFPLAN_3.1E_FLU_CONTACT, IMPFPLAN_3.1E_FLU_WORK | CODE |
| FLU-R4 | REC | Age < 65, none of the above | DO_NOT NOT_RECOMMENDED + flag MAY_BE_CONSIDERED_ON_REQUEST | IMPFPLAN_3.1E_FLU_CONSIDER | OPEN-1 |
| FLU-S1 | SCHED | Dose already given this season | DO_NOT COMPLETE (next season) | IMPFPLAN_3.1E_FLU_SCHEDULE | OPEN-2 |
| FLU-S2 | SCHED | Timing | preferably mid-October to start of the flu wave | IMPFPLAN_1.5C_FLU_TIMING | OPEN-3 |
| FLU-S3 | SCHED | Age ≥ 75, or 65–74 with a risk factor | product_type HIGH_DOSE_PREFERRED | IMPFPLAN_1.5C_FLU_HIGHDOSE | CODE |
| FLU-I1 | INS | Age ≥ 65, or a KLV 4.6 risk indication (chronic list, pregnancy, nursing home) | COVERED | KLV_4.6_FLU65, KLV_4.6_FLU_RISK | CODE |
| FLU-I2 | INS | Only contact/work indication (FLU-R3) or no indication | NOT_COVERED (KLV 4.6 has no contact indication; work excluded) | KLV_4.6_FLU_RISK, KLV_2_WORK_TRAVEL | CODE |

## covid

| Rule | Layer | Condition | Result | Sources | Status |
|---|---|---|---|---|---|
| COV-R1 | REC | Age ≥ 65 | recommended yearly in autumn/winter | IMPFPLAN_1.5E_COVID65 | CODE |
| COV-R2 | REC | Age 16–64 with a listed pre-existing condition or trisomy 21 | recommended (RISK_GROUP) | IMPFPLAN_3.1K_COVID_RISK | CODE |
| COV-R3 | REC | Age 16–64, no risk condition | DO_NOT NOT_RECOMMENDED | IMPFPLAN_1.5E_COVID65, IMPFPLAN_3.1K_COVID_RISK | CODE |
| COV-S1 | SCHED | Last COVID dose or confirmed infection < 6 months ago | DO_NOT NOT_DUE_YET, next_due = last + 6 months | IMPFPLAN_1.5E_COVID_INTERVAL | CODE |
| COV-S2 | SCHED | Request outside autumn/winter | season end not defined | IMPFPLAN_1.5E_COVID65 | OPEN-4 |
| COV-I1 | INS | Age ≥ 65, or 16+ with a KLV 4.16 indication | COVERED | KLV_4.16_COVID65, KLV_4.16_COVID_RISK | CODE |

## tbe

| Rule | Layer | Condition | Result | Sources | Status |
|---|---|---|---|---|---|
| TBE-R1 | REC | Lives in or stays temporarily in a risk area (all of CH except TI) | recommended | IMPFPLAN_3.1A_TBE_AREA, IMPFPLAN_3.1A_TBE_WHO | CODE |
| TBE-R2 | REC | No exposure risk | DO_NOT NOT_RECOMMENDED | IMPFPLAN_3.1A_TBE_NO_EXPOSURE | CODE |
| TBE-S1 | SCHED | 0 doses | DO_TODAY dose 1; dose 2 after 1 month, dose 3 after 6–12 months (interval per product) | IMPFPLAN_3.1A_TBE_SCHEDULE | CODE |
| TBE-S2 | SCHED | 1–2 doses | next dose of the series (from first dose: +1 month, +6 months) | IMPFPLAN_3.1A_TBE_SCHEDULE | OPEN-5 |
| TBE-S3 | SCHED | ≥ 3 doses | booster = last dose + 10 years; due → DO_TODAY, else DO_NOT NOT_DUE_YET | IMPFPLAN_3.1A_TBE_BOOSTER, KLV_4.11_TBE_SCHEDULE | CODE |
| TBE-I1 | INS | Indicated (risk area), age ≥ 3 | COVERED | KLV_4.11_TBE | CODE |
| TBE-I2 | INS | Occupational indication | NOT_COVERED | KLV_4.11_TBE_WORK | CODE |

## zoster

| Rule | Layer | Condition | Result | Sources | Status |
|---|---|---|---|---|---|
| ZOS-R1 | REC | Age ≥ 65 and immunocompetent | recommended: 2 doses | IMPFPLAN_1.5B_ZOSTER65 | CODE |
| ZOS-R2 | REC | Age < 65 (mentor worst case) | DO_NOT NOT_RECOMMENDED, before canton or insurance are looked at. Immunodeficiency 50+/18+ indication goes through ALL-G03 (doctor) | IMPFPLAN_1.5B_ZOSTER65, IMPFPLAN_3.1D_ZOSTER_IMMUNO | CODE |
| ZOS-R3 | REC | Earlier varicella or shingles | does not change the recommendation (no question) | IMPFPLAN_1.5B_ZOSTER_HISTORY | CODE |
| ZOS-S1 | SCHED | 0 doses | DO_TODAY dose 1; dose 2 earliest + 2 months | KLV_4.17_ZOSTER65 | CODE |
| ZOS-S2 | SCHED | 1 dose of the adjuvanted subunit vaccine | dose 2 at dose 1 + 2 months | KLV_4.17_ZOSTER65 | OPEN-10 |
| ZOS-S3 | SCHED | 2 doses | DO_NOT COMPLETE | KLV_4.17_ZOSTER65 | CODE |
| ZOS-S4 | SCHED | Earlier live zoster vaccine | dose 1 at least 2 months after it | IMPFPLAN_1.5B_ZOSTER_LIVE_GAP | CODE |
| ZOS-C1 | SCHED | Always | check_before ACTIVE_ZOSTER_MUST_BE_HEALED | IMPFPLAN_1.5B_ZOSTER_ACTIVE | CODE |
| ZOS-I1 | INS | Age ≥ 65, adjuvanted subunit vaccine | COVERED (product limitation shown) | KLV_4.17_ZOSTER65, KLV_4.17_ZOSTER_PRODUCT | CODE |

## dT

| Rule | Layer | Condition | Result | Sources | Status |
|---|---|---|---|---|---|
| DT-S1 | SCHED | Count tetanus doses (if d and T counts differ, tetanus counts) | dose count | IMPFPLAN_T4_TETANUS_COUNT | CODE |
| DT-S2 | SCHED | Basic immunisation complete: ≥ 5 doses if started < 1 year, ≥ 4 if started at 1–6, ≥ 3 if started later (Table 4 rows); adults: at least 3 | else catch-up | IMPFPLAN_T4_AGE_DOSES, IMPFPLAN_1.5A_DT65, IMPFPLAN_2.3_INTERRUPTED | CODE |
| DT-S3 | SCHED | Basic incomplete | CONSULT_DOCTOR (DT_BASIC_CATCH_UP): not restarted, Table 4 | IMPFPLAN_2.3_INTERRUPTED, KOMM_2.1_DT_CATCHUP, NAT2027_R5 | CODE |
| DT-S4 | SCHED | Last dose given at 16–24 | next = last + 10 years | IMPFPLAN_1.4A_DT_INTERVAL | CODE |
| DT-S5 | SCHED | Last dose given at 25–64 | next = last + 20 years (also when the person is now ≥ 65) | IMPFPLAN_1.4A_DT_INTERVAL, IMPFPLAN_1.5A_DT_BEFORE65 | CODE |
| DT-S6 | SCHED | Last dose given at ≥ 65 | next = last + 10 years | IMPFPLAN_1.5A_DT65 | CODE |
| DT-S7 | SCHED | Last dose given before 16 | next at age 25 (dTpa) | IMPFPLAN_1.4A_DTPA25 | CODE |
| DT-S8 | SCHED | Missed boosters in the past | one booster, no extra catch-up doses | IMPFPLAN_T4_NO_MISSED | CODE |
| DT-S9 | SCHED | Product | no plain dT vaccine: dTpa / dTpa-IPV / dT-IPV per substitute recommendation | IMPFPLAN_T1_FN13_NO_DT | CODE |
| DT-S10 | SCHED | Immunodeficiency | 10-year interval (only reached via doctor, ALL-G03) | IMPFPLAN_T1_FN13_IMMUNO | CODE |
| DT-P1 | PERM | Cantonal column is 'dTpa' (± polio); FR/VD: no dTpa-IPV combination | use the dtpa row; a dT booster is given as dTpa | CANTON_<CT>_DTPA | OPEN-6 |
| DT-I1 | INS | Booster per age bracket | COVERED | KLV_4.1_DT_16_24, KLV_4.1_DT_25_64, KLV_4.1_DT_65 | CODE |
| DT-I2 | INS | Catch-up / unknown status | COVERED only with medical order | KLV_4.1_DT_CATCHUP, NAT2027_R5 | CODE |

## pertussis

| Rule | Layer | Condition | Result | Sources | Status |
|---|---|---|---|---|---|
| PER-R1 | REC | Age 25 (25th birthday to day before 26th) | 1 dose dTpa, at least 2 years after last tetanus dose | IMPFPLAN_T1_FN14_PERT, IMPFPLAN_1.4A_DTPA25, IMPFPLAN_1.4A_PERT_UNVACC25 | CODE |
| PER-R2 | REC | Any age, regular contact with infants < 6 months, last pertussis dose ≥ 10 years ago (or none) | 1 dose dTpa, at least 4 weeks after last tetanus dose | IMPFPLAN_3.1G_PERT_INFANTS, IMPFPLAN_3.1G_PERT_10Y, IMPFPLAN_T4_INFANTS | CODE |
| PER-R3 | REC | Age 16–24 | DO_NOT NOT_DUE_YET, next_due = 25th birthday | IMPFPLAN_T1_FN14_PERT | CODE |
| PER-R4 | REC | Age ≥ 26, no infant contact | DO_NOT NOT_RECOMMENDED | IMPFPLAN_1.4A_PERT_26 | CODE |
| PER-I1 | INS | Age 25 | COVERED | KLV_4.2_PERT25 | CODE |
| PER-I2 | INS | Only to protect others (infant contact) | NOT_COVERED | KLV_4.2_PERT_INDIRECT | CODE |

## pcv

| Rule | Layer | Condition | Result | Sources | Status |
|---|---|---|---|---|---|
| PCV-R1 | REC | Age ≥ 65, no PCV dose | 1 dose (PCV20 or PCV21) | IMPFPLAN_1.5D_PCV65 | CODE |
| PCV-R2 | REC | Age ≥ 65, only PCV13 ≥ 1 year ago / only PCV15 ≥ 1 year ago | 1 dose of a higher-valent PCV; < 1 year → NOT_DUE_YET | IMPFPLAN_1.5D_PCV13, IMPFPLAN_1.5D_PCV15 | CODE |
| PCV-R3 | REC | Age ≥ 65, already PCV20/21 at ≥ 65 | DO_NOT COMPLETE | IMPFPLAN_1.5D_PCV_HIGHER | CODE |
| PCV-R4 | REC | Only PPV23, ≥ 12 months ago | 1 dose higher-valent PCV | IMPFPLAN_1.5D_PPV23 | CODE |
| PCV-R5 | REC | Age 18–64 with a listed risk factor | 1 dose (RISK_GROUP) | IMPFPLAN_3.1H_PCV_RISK | CODE |
| PCV-R6 | REC | Age 16–64, no risk factor | DO_NOT NOT_RECOMMENDED | IMPFPLAN_1.5D_PCV65 | CODE |
| PCV-I1 | INS | Age ≥ 65 once, or risk ≥ 18; conjugate vaccine only | COVERED; risk 16–17 → NOT_COVERED | KLV_4.8_PCV65, KLV_4.8_PCV_LIMITS | CODE |
| PCV-I2 | INS | Top-up after PCV13/15 given before 2023 | KLV top-up covers 2023–2025 doses only | KLV_4.8_PCV65 | OPEN-11 |

## meningococcal

| Rule | Layer | Condition | Result | Sources | Status |
|---|---|---|---|---|---|
| MEN-R1 | REC | Age 16–19 (until day before 20th birthday): ACWY 1 dose if none since 11; MenB 2 doses (0, 1 month) | catch-up recommended | IMPFPLAN_T1_FN7_MEN_CATCHUP | CODE |
| MEN-R2 | REC | Age ≥ 20, no medical risk or exposure | DO_NOT NOT_RECOMMENDED | IMPFPLAN_T1_FN7_MEN_CATCHUP | CODE |
| MEN-R3 | REC | Medical risk factor or exposure (asplenia, complement defects, lab work, recruits, travel …) | CONSULT_DOCTOR (RISK_INDICATION) | IMPFPLAN_3.1F_MEN_RISK, IMPFPLAN_3.1F_MENB_AGE | CODE |
| MEN-S1 | SCHED | MenB series started before 20, dose 2 falls after the 20th birthday | ? | IMPFPLAN_T1_FN7_MEN_CATCHUP | OPEN-12 |
| MEN-I1 | INS | Age 11–19 | COVERED (ACWY 1 dose, MenB 2 doses) | KLV_4.9_MENACWY_TEEN, KLV_4.10_MENB_TEEN | CODE |
| MEN-I2 | INS | Travel or work indication | NOT_COVERED | KLV_4.9_MEN_TRAVEL, KLV_2_WORK_TRAVEL | CODE |

## rsv

| Rule | Layer | Condition | Result | Sources | Status |
|---|---|---|---|---|---|
| RSV-R1 | REC | Age ≥ 75 | recommended, 1 dose | RSV_BULL_75, RSV_BULL_DOSE | CODE |
| RSV-R2 | REC | Age 65–74 with a high-risk condition (Table 3 right) | recommended (RISK_GROUP) | RSV_BULL_65_74 | CODE |
| RSV-R3 | REC | Age 18–64 with a very-high-risk condition (Table 3 left) | recommended (RISK_GROUP) | RSV_BULL_18_64 | CODE |
| RSV-R4 | REC | Otherwise | DO_NOT NOT_RECOMMENDED | RSV_BULL_75 | CODE |
| RSV-S1 | SCHED | Earlier RSV dose | DO_NOT COMPLETE (booster need not established) | RSV_BULL_DOSE | CODE |
| RSV-S2 | SCHED | Timing | ideally mid-October to mid-November, later possible | RSV_BULL_TIMING | CODE |
| RSV-I1 | INS | Any non-pregnant adult | NOT_COVERED | KLV_4.20_RSV, RSV_BULL_NOT_REIMBURSED | CODE |

**Totals:** 89 rules (18 common, flu 9, covid 6, tbe 7, zoster 9, dT 13, pertussis 6, pcv 8, meningococcal 6, rsv 7); OPEN items referenced: OPEN-1, OPEN-2, OPEN-3, OPEN-4, OPEN-5, OPEN-6, OPEN-7, OPEN-8, OPEN-9, OPEN-10, OPEN-11, OPEN-12.

## Known data quirks (T01, D04)

- **NE shingles min. age 65** (arrêté 05.09.2023); pharmaSuisse shows no limit. Cantonal text wins → ALL-P04. Same for **NE pneumococcal and meningococcal**: not on the cantonal list although pharmaSuisse shows them allowed.
- **Follow-up doses only:** GR (dTpa, pneumococcal, meningococcal), VD (shingles, dTpa) → ALL-P03.
- **FR and VD: no dTpa-IPV combination** (polio not allowed in pharmacies) → DT-P1 note.
- **Confidence:** 58 rows 'pharmaSuisse only' and 3 rows 'pharmaSuisse; cantonal text is general' (AR, TG, UR RSV) → SINGLE_SOURCE; 14 rows 'older cantonal text' (SG 6, GL 4, TI 4) → OUTDATED_SOURCE. AI, JU, NW, OW, SH, VD have no cantonal text at all.
- **GE** page states that a reimbursed vaccine needs a prior doctor's prescription (rule before the 2027 reform); conflicts with National_2027 → warning, OPEN-8.
- **Canton general conditions are free text.** Exclusions found: pregnancy (AG, AR, BL, SG, SO, TI, ZH), immunodeficiency (AR, SG, TI, ZH), autoimmune disease (AR, SG, ZH), live vaccines (AR, ZH), 'healthy' / 'without particular risk' (AG, BE, FR, GL, GR, LU, NE, SO, SZ, UR, VS, ZG). TI: 'vaccine and act paid by patient' (pre-2027 text).
- **D01 vs D05 on RSV:** the Impfplan (Feb 2026, p.2) still mentions RSV for high-risk adults from 60; the RSV bulletin (29.09.2026) says 65–74 high risk and 18–64 very high risk. D05 is newer and specific → used.
- **D01 vs D02 on PCV for 18–64 risk persons:** D01 says cost coverage 'in Abklärung'; D02 (legal, 01.01.2027) covers risk persons from 18 → D02 used for insurance.
- **Quotes with brand names** (Shingrix®, Zostavax®, Abrysvo®, Bexsero®) were avoided: every quote above is cut so it contains no brand name.

## Sources

| Source id | Doc | Section | Page | Quote (exact) |
|---|---|---|---|---|
| KOMM_2.1_AGE16 | D03 | 2.1 | 3 | Für die Kostenübernahme gilt das Mindestalter der Versicherten von 16 Jahren. |
| KOMM_2.1_IMMUNO | D03 | 2.1 | 3 | Versicherte mit Immunschwäche (z.B. angeborene Immundefekte oder bei Krankheiten wie Leukämie, Lymphom, oder HIV oder bei immunsuppressiven Therapien wie Chemotherapie). Hier muss unter anderem der optimale Impfzeitpunkt ärztlich festgelegt werden. |
| KOMM_2.1_UNKNOWN | D03 | 2.1 | 3 | Versicherte mit unbekanntem Impfstatus: wenn kein Impfausweis oder sonstige Dokumentation vorliegt, benötigt es eine medizinische Abklärung, eventuell Laboranalysen sowie deren Interpretation. |
| KOMM_2.1_PREGNANT | D03 | 2.1 | 4 | Schwangerschaft: Schwangere sind in der Schweiz engmaschig ärztlich betreut. Im Hinblick auf die Kohärenz der Versorgung sollen Impfungen bei Schwangeren ärztlich angeordnet werden. |
| KOMM_2.1_POSTEXP | D03 | 2.1 | 4 | Postexpositionelle Impfung: Diese ist nach Kontakt mit einer ansteckenden Person in gewissen Fällen empfohlen. Vorgängig sind eine medizinische Risikoabschätzung und gegebenenfalls weitere Massnahmen nötig. Ausnahme: Die Tetanus-Prophylaxe nach Verletzungen bei Personen mit vollständiger Grundimmunisierung kann ohne ärztliche Anordnung von Apothekerinnen und Apotheker zulasten OKP durchgeführt werden, zum Beispiel im Rahmen einer Wundversorgung in der Apotheke. |
| KOMM_2.1_DT_CATCHUP | D03 | 2.1 | 4 | Nachholimpfungen der Grundimmunisierung gegen Diphtherie, Tetanus und/oder Poliomyelitis erfordern eine strukturierte medizinische Beurteilung des individuellen Impfstatus und der bisherigen Krankengeschichte. |
| KOMM_2.1_CANTONS | D03 | 2.1 | 3 | erteilen die Kantone den Apothekerinnen und Apothekern die Bewilligung zum Impfen und bezeichnen, welche Impfungen dies im jeweiligen Kanton betrifft. |
| KLV_2_WORK_TRAVEL | D02 | 2 | 2 | Bei beruflichen und reisemedizinischen Indikationen erfolgt keine Kostenübernahme durch die OKP. |
| KLV_3_AGE_DEF | D02 | 3 | 3 | ab 65 Jahren ab dem 65. Geburtstag |
| IMPFPLAN_5A_COADMIN | D01 | 5a | 43 | Die gleichzeitige Verabreichung verschiedener Impfstoffe in einem bestimmten Alter ist aus immunologischer Sicht ohne signifikante Erhöhung der Nebenwirkungsrate möglich. |
| IMPFPLAN_5A_INACTIVATED | D01 | 5a | 43 | Bei inaktivierten Impfstoffen oder sequentieller Gabe von inaktivierten und Lebendimpfstoffen ist ein solcher Abstand nicht nötig, falls ein Intervall gewünscht ist, kann es beliebig gewählt werden. |
| IMPFPLAN_5C_ANAPHYLAXIS | D01 | 5c | 43 | Kontraindikationen für alle Impfungen: anaphylaktische Reaktion auf eine frühere Impfung oder einen Impfstoffbestandteil. |
| IMPFPLAN_5C_ACUTE | D01 | 5c | 43 | Bei einer schweren, akuten Erkrankung ist die Impfung zu verschieben. |
| IMPFPLAN_5C_PREGNANCY | D01 | 5c | 43 | Während der Schwangerschaft stellen inaktivierte Impfstoffe kein besonderes Risiko dar; eine Impfung sollte aber nur bei klarer Indikation erfolgen. |
| IMPFPLAN_1.5C_FLU65 | D01 | 1.5c | 15 | Die jährliche Impfung gegen saisonale Influenza wird Personen im Alter von ≥65 Jahre als ergänzende Impfung primär für den individuellen Schutz empfohlen. |
| IMPFPLAN_1.5C_FLU_TIMING | D01 | 1.5c | 15 | Die Impfung soll vorzugsweise zwischen Mitte Oktober und dem Beginn der Grippewelle erfolgen. |
| IMPFPLAN_1.5C_FLU_HIGHDOSE | D01 | 1.5c | 15 | Für alle ≥75-Jährigen und 65–74-Jährige mit zusätzlichem Risikofaktor (siehe Kapitel 3.1) ist der Hochdosisimpfstoff gegenüber einem Standardimpfstoff vorzuziehen. |
| IMPFPLAN_3.1E_FLU_RISK | D01 | 3.1e | 24 | Die saisonale Grippeimpfung wird empfohlen für Personen mit erhöhtem Komplikationsrisiko und/oder erhöhtem Übertragungsrisiko |
| IMPFPLAN_3.1E_FLU_RISKLIST | D01 | 3.1e | 25 | Schwangere Frauen und Frauen, die in den letzten 4 Wochen entbunden haben [38]; • Frühgeborene (Geburt vor der 32+0 SSW oder Geburtsgewicht <1500g) ab dem Alter von 6 Monaten für die ersten zwei Winter nach der Geburt; • Personen (ab dem Alter von 6 Monaten) mit einer oder mehreren der folgenden chronischen Erkrankungen: – Herzerkrankung, – Lungenerkrankung (insbesondere Asthma bronchiale), – Stoffwechselstörungen mit Auswirkung auf die Funktion von Herz, Lungen oder Nieren (wie zum Beispiel Diabetes oder morbide Adipositas [BMI ≥40]), – Neurologische (wie zum Beispiel M. Parkinson, zerebrovaskuläre Erkrankungen) oder muskuloskelettale Erkrankung mit Auswirkung auf die Funktion von Herz, Lungen oder Nieren, – Hepatopathie, – Niereninsuffizienz, – Asplenie oder Funktionsstörung der Milz (inklusive Hämoglobinopathien), – Immundefizienz (wie zum Beispiel HIV-Infektion, Krebs, immunsuppressiveTherapie); • Patientinnen und Patienten in Pflegeheimen und in Einrichtungen für Personen mit chronischen Erkrankungen. |
| IMPFPLAN_3.1E_FLU_CONTACT | D01 | 3.1e | 25 | Personen (ab dem Alter von 6 Monaten), welche in der Familie oder im Rahmen ihrer privaten oder beruflichen Tätigkeiten regelmässigen Kontakt haben mit • Personen der vorgenannten Kategorien, • Säuglingen unter 6 Monaten (diese haben ein erhöhtes Komplikationsrisiko und können aufgrund ihres jungen Alters nicht geimpft werden) |
| IMPFPLAN_3.1E_FLU_WORK | D01 | 3.1e | 25 | Die Grippeimpfung ist insbesondere empfohlen für alle Medizinal- und Pflegefachpersonen, alle im paramedizinischen Bereich tätigen Personen, Mitarbeitende von Kinderkrippen, Tagesstätten sowie Alters- und Pflegeheimen, inklusive Studierende sowie Praktikantinnen und Praktikanten. Die Grippeimpfung wird ebenfalls Personen mit regelmässigem oder beruflichem Kontakt zu Hausgeflügel oder Wildvögeln empfohlen |
| IMPFPLAN_3.1E_FLU_CONSIDER | D01 | 3.1e | 25 | Die Grippeimpfung kann auch für alle Personen in Betracht gezogen werden, die ihr Risiko für eine Grippe aus privaten und/oder beruflichen Gründen vermindern möchten. |
| IMPFPLAN_3.1E_FLU_SCHEDULE | D01 | 3.1e | 25 | Kinder ab 9 Jahren und Erwachsene: 1 Dosis. • Impfung jährlich wiederholen, vorzugsweise zwischen Mitte Oktober und dem Beginn der Grippewelle. |
| KLV_4.6_FLU65 | D02 | 4.6 | 6 | Personen ab 65 Jahren 1 Dosis jährlich zur Abdeckung der Grippesaison |
| KLV_4.6_FLU_RISK | D02 | 4.6 | 7 | Personen ab 6 Monaten aufgrund einer der folgenden Indikationen: |
| IMPFPLAN_1.5E_COVID65 | D01 | 1.5e | 16 | Die Impfung gegen Covid-19 wird jährlich im Herbst/Winter (idealerweise zwischen Mitte Oktober und Dezember) für alle Personen ab 65 Jahren als ergänzende Impfung empfohlen [28]. |
| IMPFPLAN_1.5E_COVID_INTERVAL | D01 | 1.5e | 16 | fung umfasst eine Dosis und erfolgt frühestens sechs Monate nach der letzten Impfung gegen Covid-19 oder bestätigten Infektion mit SARS-CoV-2. |
| IMPFPLAN_3.1K_COVID_RISK | D01 | 3.1k | 29 | Personen im Alter von ≥16 Jahren mit bestimmten Vorerkrankungen (siehe unten oder gemäss Liste in Impfempfehlung [28]) sowie • Personen im Alter von ≥16 Jahren mitTrisomie 21 |
| KLV_4.16_COVID65 | D02 | 4.16 | 17 | Personen ab 65 Jahren 1 Dosis im Herbst/Winter |
| KLV_4.16_COVID_RISK | D02 | 4.16 | 17 | Personen ab 16 Jahren aufgrund einer der folgenden Indikationen: 1 Dosis im Herbst/Winter (unabhängig von vorgängiger Anzahl Dosen / Erkrankungen) |
| IMPFPLAN_3.1A_TBE_AREA | D01 | 3.1a | 22 | Die ganze Schweiz, mit Ausnahme des Kantons Tessin, gilt als FSME-Risikogebiet |
| IMPFPLAN_3.1A_TBE_WHO | D01 | 3.1a | 22 | Die Impfung wird allen Erwachsenen und Kindern im Allgemeinen neu bereits ab 3 Jahren empfohlen (vor 2024 ab 6 Jahren), die in einem Risikogebiet wohnen oder sich dort zeitweise aufhalten |
| IMPFPLAN_3.1A_TBE_NO_EXPOSURE | D01 | 3.1a | 22 | Eine Impfung erübrigt sich für Personen, welche kein Expositionsrisiko haben. |
| IMPFPLAN_3.1A_TBE_SCHEDULE | D01 | 3.1a | 22 | 3 Dosen zu den Zeitpunkten 0, 1 und 6–12 Monate (Intervall zwischen 2. und 3. Dosis gemäss Zulassung für den verwendeten Impfstoff). |
| IMPFPLAN_3.1A_TBE_BOOSTER | D01 | 3.1a | 22 | Eine Auffrischimpfung wird alle 10 Jahre empfohlen. |
| KLV_4.11_TBE | D02 | 4.11 | 14 | Personen ab 3 Jahren (ab 1 Jahr bei erhöhtem Risiko einer Zeckenexposition im Einzelfall), die in einem FSME-Risikogebiet wohnen oder sich dort zeitweise aufhalten. Als FSME-Risikogebiet gilt die ganze Schweiz mit Ausnahme des Kantons Tessin. Die Impfung ist aber auch indiziert bei Personen aus dem Kanton Tessin, die sich zeitweise in einem Risikogebiet aufhalten. |
| KLV_4.11_TBE_SCHEDULE | D02 | 4.11 | 14 | 3 Dosen zur Grundimmunisierung, bei immundefizienten Personen ggf. eine 4. Dosis danach Auffrischimpfung alle 10 Jahre |
| KLV_4.11_TBE_WORK | D02 | 4.11 | 14 | Keine Kostenübernahme bei beruflicher Indikation. |
| IMPFPLAN_1.5B_ZOSTER65 | D01 | 1.5b | 15 | Immunkompetente Personen ab dem Alter von 65 Jahren profitieren von der Impfung gegen Herpes Zoster, da in dieser Altersgruppe die Häufigkeit und der Schweregrad von Herpes-Zoster-Erkrankungen sowie deren Komplikationen erhöht ist |
| IMPFPLAN_1.5B_ZOSTER_LIVE_GAP | D01 | 1.5b | 15 | Empfohlener Mindestabstand zwischen einer früheren Dosis des attenuierten Lebendimpfstoffes und der ersten Dosis des inaktivierten adjuvantierten SubunitImpfstoffs: 2 Monate. |
| IMPFPLAN_1.5B_ZOSTER_ACTIVE | D01 | 1.5b | 15 | Eine aktive Herpes Zoster-Episode sollte abgeheilt sein, bevor man mit der Impfung mit dem adjuvantierten Subunit-Impfstoff beginnt. |
| IMPFPLAN_1.5B_ZOSTER_HISTORY | D01 | 1.5b | 15 | Diese wird unabhängig davon empfohlen, ob die Person in der Vergangenheit Varizellen und/oder bereits einen Zoster hatte |
| IMPFPLAN_3.1D_ZOSTER_IMMUNO | D01 | 3.1d | 24 | Personen im Alter von ≥50 Jahren mit einer aktuellen oder zukünftigen (insbesondere zellulären) Immunschwäche |
| KLV_4.17_ZOSTER65 | D02 | 4.17 | 19 | Personen ab 65 Jahren 2 Dosen im Abstand von 2 Monaten |
| KLV_4.17_ZOSTER_PRODUCT | D02 | 4.17 | 19 | Kostenübernahme nur bei Verwendung des adjuvantierten Subunit-Impfstoffs |
| IMPFPLAN_1.4A_DTPA25 | D01 | 1.4a | 14 | Personen im Alter von 16–64 Jahren mit vollständiger Grundimmunisierung wird eine Auffrischimpfung gegen Diphtherie, Tetanus und Pertussis im Alter von 25 Jahren mit einem dTpa-Kombinationsimpfstoff empfohlen |
| IMPFPLAN_1.4A_DT_INTERVAL | D01 | 1.4a | 14 | Dabei bestimmt das Alter bei Verabreichung einer Auffrischimpfung das Intervall zur nächsten Impfung: wurde eine dT-Impfdosis im Alter von 16–24 Jahren verabreicht, so wird die nächste Auffrischimpfung 10 Jahre später empfohlen respektive 20 Jahre später, wenn die Impfung im Alter von 25–64 Jahre erfolgte. |
| IMPFPLAN_1.4A_PERT_UNVACC25 | D01 | 1.4a | 14 | Eine gegen Pertussis bisher ungeimpfte 25-jährige Person erhält ebenfalls eine dTpa-Impfdosis (Minimalinterval zur letzten Tetanus-Dosis: 2 Jahre oder kürzer bei Risikosituation, siehe Kapitel 3.1). |
| IMPFPLAN_1.4A_PERT_26 | D01 | 1.4a | 14 | Gegen Pertussis werden ab 26 Jahren regulär keine Auffrischimpfungen mehr empfohlen. |
| IMPFPLAN_1.5A_DT65 | D01 | 1.5a | 15 | mit vollständiger Grundimmunisierung gegen Diphtherie und Tetanus (mindestens 3 Impfdosen) wird eine Auffrischimpfung im Alter von 65 Jahren und anschliessend je eine Impfdosis alle 10 Jahre empfohlen [25]. |
| IMPFPLAN_1.5A_DT_BEFORE65 | D01 | 1.5a | 15 | Wenn eine Impfdosis vor dem Alter von 65 Jahren verabreicht wurde, gilt ein Intervall von 20 Jahren bis zur nächsten Auffrischimpfung. |
| IMPFPLAN_T1_FN13_IMMUNO | D01 | Tab. 1 Fn. 13 | 7 | Für Personen mit einer Immundefizienz sind dT-Auffrischimpfungen weiterhin alle 10 Jahre empfohlen. |
| IMPFPLAN_T1_FN13_NO_DT | D01 | Tab. 1 Fn. 13 | 7 | Ein dT-Impfstoff ist derzeit nicht verfügbar: dTpa /dTpa-IPV oder dT-IPV Impfstoff gemäss Ersatzempfehlung verwenden |
| IMPFPLAN_T1_FN14_PERT | D01 | Tab. 1 Fn. 14 | 7 | Pertussis-Auffrisch- oder Nachholimpfung mit 1 Dosis (-pa): für alle Personen im Alter von 25 Jahren sowie unabhängig vom Alter bei regelmässigem Kontakt mit Säuglingen < 6 Monate (z.B. werdende Väter, Betreuungspersonen), falls letzte Dosis ≥ 10 Jahre zurückliegt |
| IMPFPLAN_2.3_INTERRUPTED | D01 | 2.3 | 21 | Bei einer unterbrochenen Impfserie muss nicht wieder von vorne begonnen werden. |
| IMPFPLAN_T4_UNKNOWN | D01 | Tab. 4 Fn. 3 | 21 | Wenn frühere (d)T-IPV-Impfungen wahrscheinlich durchgeführt wurden (aber nicht dokumentiert sind), dann Verabreichung einer Dosis dT(pa)-IPV und Kontrolle der Tetanustoxin-Antikörper 4 Wochen nach der Impfung, um das weitere Vorgehen festzulegen (+ 0, 1 oder 2 Dosen). Alternative: als nicht geimpft betrachten (3 Dosen: 1× dT(pa)-IPV plus 2× dT-IPV zum Zeitpunkt 0, 2, 8 Monate). |
| IMPFPLAN_T4_TETANUS_COUNT | D01 | Tab. 4 Fn. 4 | 21 | Falls eine unterschiedliche Anzahl von Dosen gegen Tetanus und Diphtherie geimpft wurden, werden die Tetanusdosen für das weitere Impfvorgehen berücksichtigt. |
| IMPFPLAN_T4_INFANTS | D01 | Tab. 4 Fn. * | 21 | als dTpa (-IPV) bei regelmässigem Kontakt mit Säuglingen <6 Monate, wenn letzte Pertussisimpfung vor ≥10 Jahren. Ein Abstand von 4 Wochen nach der letzten Tetanus-Impfung soll eingehalten werden. |
| IMPFPLAN_T4_NO_MISSED | D01 | Tab. 4 Fn. ** | 21 | Die Nachholimpfung von in der Vergangenheit nicht erfolgten Auffrischimpfungen ist nicht erforderlich. |
| IMPFPLAN_3.1G_PERT_INFANTS | D01 | 3.1g | 26 | Impfung von regelmässigen Kontaktpersonen von Säuglingen <6 Monaten: Eine Pertussisimpfung mit einem dTpa-Impfstoff wird unabhängig vom Alter für alle Jugendlichen und Erwachsenen empfohlen, welche regelmässigen Kontakt (familiär/beruflich) mit Säuglingen unter 6 Monaten haben [20]. |
| IMPFPLAN_3.1G_PERT_10Y | D01 | 3.1g | 26 | Diese Personen sollen so bald als möglich gegen Pertussis geimpft werden, wenn sie in den letzten 10 Jahren nicht gegen diese Krankheit geimpft wurden oder eine PCR/Kultur-bestätigte Pertussis-Infektion durchgemacht haben. |
| KLV_4.1_DT_16_24 | D02 | 4.1 | 4 | Alter 16–24 Jahre: Auffrischimpfung 1 Dosis alle 10 Jahre (nach letzter Dosis) |
| KLV_4.1_DT_25_64 | D02 | 4.1 | 4 | Alter 25 Jahre: Auffrischimpfung 1 Dosis Alter 25–64 Jahre: Auffrischimpfung 1 Dosis alle 20 Jahre (nach letzter Dosis) |
| KLV_4.1_DT_65 | D02 | 4.1 | 4 | Personen ab 65 Jahren: Auffrischimpfung 1 Dosis alle 10 Jahre (nach letzter Dosis) |
| KLV_4.1_DT_CATCHUP | D02 | 4.1 | 4 | Nachholimpfungen für ungeimpfte, unvollständig oder verspätet geimpfte Personen oder bei unbekanntem Impfstatus Impfschema abhängig von Alter, Alter zum Zeitpunkt der ersten Impfung, Anzahl bereits erfolgter Impfungen und Intervall seit letzter Dosis |
| KLV_4.2_PERT25 | D02 | 4.2 | 5 | Alter 25 Jahre: Auffrischimpfung 1 Dosis |
| KLV_4.2_PERT_INDIRECT | D02 | 4.2 | 5 | Keine Kostenübernahme zum indirekten Schutz von anderen Personen (Familie, Beruf) |
| IMPFPLAN_1.5D_PCV65 | D01 | 1.5d | 16 | Bisher keine PCV-Impfdosis erhalten: 1 Dosis mit PCV20 oder PCV21 (gleichwertige Impfstoffoptionen) |
| IMPFPLAN_1.5D_PCV13 | D01 | 1.5d | 16 | Bisher nur mit PCV13 geimpft: 1 Dosis mit PCV21 oder PCV20, wenn die PCV13-Impfdosis ≥1 Jahr zurückliegt. |
| IMPFPLAN_1.5D_PCV15 | D01 | 1.5d | 16 | Bereits mit PCV15 geimpft: 1 Dosis mit PCV21, wenn die PCV15-Impfdosis ≥1 Jahr zurückliegt. |
| IMPFPLAN_1.5D_PCV_HIGHER | D01 | 1.5d | 16 | Bereits höher valenter PCV als PCV15 im Alter von ≥65 Jahren erhalten: aktuell keine weitere PCV-Impfdosis empfohlen. |
| IMPFPLAN_1.5D_PPV23 | D01 | 1.5d | 16 | Nur Polysaccharidimpfstoff (PPV23) bisher erhalten (vor ≥12 Monaten): 1 Dosis mit einem der höher valenten PCV. |
| IMPFPLAN_3.1H_PCV_RISK | D01 | 3.1h | 26 | Personen mit den im Folgenden definierten Risikofaktoren haben ein erhöhtes Risiko für eine IPE, ihnen wird die Impfung mit einem konjugierten Pneumokokkenimpfstoff (PCV) empfohlen: |
| KLV_4.8_PCV_LIMITS | D02 | 4.8 | 10 | Kostenübernahme der Impfung bei Personen mit einem erhöhten Risiko nur bei Kindern bis 5 Jahre sowie bei Personen ab 18 Jahren. • Kostenübernahme nur bei Verwenden eines Pneumokokken-Konjugatimpfstoffs (PCV). |
| KLV_4.8_PCV65 | D02 | 4.8 | 10 | Personen ab 65 Jahren Einmalig 1 Dosis eines möglichst hochvalenten konjugierten |
| IMPFPLAN_T1_FN7_MEN_CATCHUP | D01 | Tab. 1 Fn. 7 | 6 | Meningokokken-Nachholimpfung (gegen B und ACWY) bei Kleinkindern bis zum 5. Geburtstag und bei Jugendlichen bis zum 20. Geburtstag empfohlen. |
| IMPFPLAN_3.1F_MEN_RISK | D01 | 3.1f | 25 | Meningokokkenimpfungen gegen die Serogruppen A, C, W, Y und gegen die Serogruppe B werden ab dem Alter von 2 Monaten für Personen mit medizinischen Risikofaktoren einer invasiven Erkrankung (IME) oder mit einem erhöhten Expositionsrisiko empfohlen [39]. |
| IMPFPLAN_3.1F_MENB_AGE | D01 | 3.1f | 25 | Der Meningokokken-B-Impfstoff ist aktuell für das Alter 2 Monate bis 24 Jahre zugelassen. |
| KLV_4.9_MENACWY_TEEN | D02 | 4.9 | 12 | Jugendliche 11-19 Jahre 1 Dosis |
| KLV_4.10_MENB_TEEN | D02 | 4.10 | 13 | Jugendliche 11–19 Jahre 2 Dosen |
| KLV_4.9_MEN_TRAVEL | D02 | 4.9 | 12 | Keine Kostenübernahme bei reisemedizinischer Indikation. |
| RSV_BULL_DOSE | D05 | Erwachsene | 6 | Eine einzelne Dosis mit einem zugelassenen Impfstoff gegen RSV, präferentiell vor oder zu Beginn einer RSV-Welle. Gemäss aktuellem Wissenstand ist eine Dosis mindestens 3 Jahre wirksam. Ob und wann eine allfällige Auffrischimpfung erforderlich sein wird, wird anhand der in den nächsten Jahren hinzukommenden Daten evaluiert. |
| RSV_BULL_75 | D05 | Erwachsene | 6 | 1. Als ergänzende Impfung für alle Personen ab 75 Jahren. |
| RSV_BULL_65_74 | D05 | Erwachsene | 6 | 2. Als Risikogruppenimpfung für Personen zwischen 65 und 74 Jahren mit einem hohen Risiko für eine schwere RSV-Erkrankung. |
| RSV_BULL_18_64 | D05 | Erwachsene | 6 | 3. Als Risikogruppenimpfung für Patientinnen und Patienten im Alter von 18 bis 64 Jahren mit einem sehr hohen Risiko für eine schwere RSV-Erkrankung. |
| RSV_BULL_TIMING | D05 | Erwachsene | 7 | Die RSV-Impfung sollte idealerweise zwischen Mitte Oktober und Mitte November verabreicht werden. Sie kann auch früher oder später verabreicht werden, wenn immer möglich jedoch vor Beginn der saisonalen RSV-Epidemie ab Oktober. Die RSV-Impfung kann gleichzeitig mit, vor oder nach einer Grippe- und/oder Covid-19-Impfung erfolgen. |
| RSV_BULL_NOT_REIMBURSED | D05 | Vergütung | 11 | Per 2026 und bis auf weiteres nicht vergütet sind die RSV-Impfungen für nicht-schwangere Personen. |
| KLV_4.20_RSV | D02 | 4.20 | 21 | Keine Kostenübernahme der RSV-Impfung für erwachsene Personen - unabhängig vom Alter und von Risikofaktoren - ausser für schwangere Personen in der 32 0/7–36 0/7 Schwangerschaftswoche |
| NAT2027_R4 | T01 | National_2027 row 4 | – | Minimum age: 16 years for cost coverage. |
| NAT2027_R5 | T01 | National_2027 row 5 | – | Medical order needed for OKP cost coverage: Immunodeficiency; unknown vaccination status without vaccination record; pregnancy; live vaccines (especially first dose); post-exposure vaccinations (except tetanus prophylaxis after injury with complete basic immunisation); catch-up of basic immunisation against diphtheria, tetanus and/or polio; mpox. |
| CANTON_&lt;CT&gt;_&lt;VAX&gt; | T01 | Rules row (canton × vaccine) | – | Permission, min. age, prescription, note, status, source, URL, date of that row (208 rows, generated at build time) |
| CANTON_&lt;CT&gt;_GENERAL | T01 | Cantons row | – | 'General conditions' cell of that canton (26 rows, generated at build time) |

