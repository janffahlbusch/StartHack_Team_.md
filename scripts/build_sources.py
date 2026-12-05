"""Build rules/sources.json: exact quotes from the official PDFs plus one source per cantonal-table row.

Usage: python3 -I scripts/build_sources.py
Needs pdftotext (poppler) and openpyxl. The organizer data pack is looked up in this order:
$GSK_DATA_PACK, ./GSK_Data_Pack, ~/GSK_Data_Pack.

PDF quotes are cut from the page text between a start and an end marker, so they are exact by
construction; the script fails if a marker is not found. Cantonal sources (CANTON_<CT>_<VAX>,
CANTON_<CT>_GENERAL, NAT2027_R<n>) are generated from rules/cantonal.json (run xlsx_to_json.py first).
Never edit rules/sources.json by hand.
"""
import json
import os
import re
import subprocess
import sys
from pathlib import Path

import openpyxl

ROOT = Path(__file__).resolve().parent.parent


def find_pack() -> Path:
    for p in (os.environ.get("GSK_DATA_PACK"), ROOT / "GSK_Data_Pack", Path.home() / "GSK_Data_Pack"):
        if p and Path(p, "01_Official_documents").is_dir():
            return Path(p)
    sys.exit("GSK_Data_Pack not found (set GSK_DATA_PACK)")


PACK = find_pack()
DOCS = PACK / "01_Official_documents"

# Document ids as in 04_Sources_metadata.xlsx. Title, publisher, version and URL are read from it.
FILES = {
    "D01": "BAG_Schweizerischer_Impfplan_2026_DE.pdf",
    "D02": "BAG_KLV_Art12a_Referenzdokument_Impfungen_2027-01-01.pdf",
    "D03": "BAG_Kommentar_KLV_Aenderungen_2026-07-01_2027-01-01.pdf",
    "D04": "pharmaSuisse_Erlaubte_Impfungen_Apotheke_Kantone_2026-11-11.pdf",
    "D05": "BAG_Bulletin_2026_RSV_Impfempfehlung.pdf",
    "D06": "BAG_Plan_de_vaccination_2026_FR.pdf",
    "D07": "BAG_Calendario_vaccinale_svizzero_2026_IT.pdf",
}
DATES = {"D01": "2026-02", "D02": "2027-01-01", "D03": "2026-06-24", "D04": "2026-11-11", "D05": "2026-09-29",
         "D06": "2026-02", "D07": "2026-02"}
# Official BAG translations of D01. German stays the reference: a translated passage is shown
# next to the German quote, never instead of it as the basis of a rule.
TRANSLATION_DOCS = {"fr": "D06", "it": "D07"}
# 04_Sources_metadata.xlsx lists the BAG landing page for D07; this is the PDF on it (same SHA-256 as the pack file).
URL_OVERRIDES = {"D07": "https://www.bag.admin.ch/dam/it/sd-web/Oj0BSN-w-Ggs/Calendario%20vaccinale%20svizzero_2026_IT_Web_final%20(3).pdf"}
VACCINE_LABELS = {
    "influenza": "Influenza", "covid_19": "COVID-19", "tbe": "TBE (FSME)", "herpes_zoster": "Herpes zoster (shingles)",
    "dtpa": "Diphtheria-tetanus-pertussis booster (± polio)", "pneumococcal": "Pneumococcal",
    "meningococcal": "Meningococcal", "rsv": "RSV",
}

# (id, document, section, pdf page, start of the quote, end of the quote)
QUOTES = [
    # --- Gates / national (D03 commentary, D01 general)
    ("KOMM_2.1_AGE16", "D03", "2.1", 3, "Für die Kostenübernahme gilt das Mindestalter", "von 16 Jahren."),
    ("KOMM_2.1_IMMUNO", "D03", "2.1", 3, "Versicherte mit Immunschwäche", "ärztlich festgelegt werden."),
    ("KOMM_2.1_UNKNOWN", "D03", "2.1", 3, "Versicherte mit unbekanntem Impfstatus", "Interpretation."),
    ("KOMM_2.1_PREGNANT", "D03", "2.1", 4, "Schwangerschaft: Schwangere sind", "ärztlich angeordnet werden."),
    ("KOMM_2.1_POSTEXP", "D03", "2.1", 4, "Postexpositionelle Impfung:", "in der Apotheke."),
    ("KOMM_2.1_DT_CATCHUP", "D03", "2.1", 4, "Nachholimpfungen der Grundimmunisierung gegen Diphtherie", "Krankengeschichte."),
    ("KOMM_2.1_CANTONS", "D03", "2.1", 3, "erteilen die Kantone den Apothekerinnen", "im jeweiligen Kanton betrifft."),
    ("KLV_2_WORK_TRAVEL", "D02", "2", 2, "Bei beruflichen und reisemedizinischen Indikationen", "OKP."),
    ("KLV_3_AGE_DEF", "D02", "3", 3, "ab 65 Jahren ab dem", "65. Geburtstag"),
    ("KLV_0_VERSION_2027", "D02", "Titel", 1, "Die Version vom 1. Januar 2027 ersetzt", "Version vom 1. Juli 2026."),
    ("IMPFPLAN_5A_COADMIN", "D01", "5a", 43, "Die gleichzeitige Verabreichung verschiedener Impfstoffe", "möglich."),
    ("IMPFPLAN_5A_INACTIVATED", "D01", "5a", 43, "Bei inaktivierten Impfstoffen oder sequentieller", "beliebig gewählt werden."),
    ("IMPFPLAN_5C_ANAPHYLAXIS", "D01", "5c", 43, "Kontraindikationen für alle Impfungen:", "Impfstoffbestandteil."),
    ("IMPFPLAN_5C_ACUTE", "D01", "5c", 43, "Bei einer schweren, akuten Erkrankung", "verschieben."),
    ("IMPFPLAN_5C_PREGNANCY", "D01", "5c", 43, "Während der Schwangerschaft stellen inaktivierte", "Indikation erfolgen."),
    # --- Influenza
    ("IMPFPLAN_1.5C_FLU65", "D01", "1.5c", 15, "Die jährliche Impfung gegen saisonale Influenza", "empfohlen."),
    ("IMPFPLAN_1.5C_FLU_TIMING", "D01", "1.5c", 15, "Die Impfung soll vorzugsweise zwischen Mitte Oktober", "erfolgen."),
    ("IMPFPLAN_1.5C_FLU_HIGHDOSE", "D01", "1.5c", 15, "Für alle ≥75-Jährigen und 65–74-Jährige", "vorzuziehen."),
    ("IMPFPLAN_3.1E_FLU_RISK", "D01", "3.1e", 24, "Die saisonale Grippeimpfung wird empfohlen für Personen mit erhöhtem Komplikationsrisiko", "Übertragungsrisiko"),
    ("IMPFPLAN_3.1E_FLU_RISKLIST", "D01", "3.1e", 25, "Schwangere Frauen und Frauen, die in den letzten 4 Wochen", "chronischen Erkrankungen."),
    ("IMPFPLAN_3.1E_FLU_CONTACT", "D01", "3.1e", 25, "Personen (ab dem Alter von 6 Monaten), welche", "nicht geimpft werden)"),
    ("IMPFPLAN_3.1E_FLU_WORK", "D01", "3.1e", 25, "Die Grippeimpfung ist insbesondere empfohlen", "Wildvögeln empfohlen"),
    ("IMPFPLAN_3.1E_FLU_CONSIDER", "D01", "3.1e", 25, "Die Grippeimpfung kann auch für alle Personen", "vermindern möchten."),
    ("IMPFPLAN_3.1E_FLU_SCHEDULE", "D01", "3.1e", 25, "Kinder ab 9 Jahren und Erwachsene: 1 Dosis.", "Beginn der Grippewelle."),
    ("KLV_4.6_FLU65", "D02", "4.6", 6, "Personen ab 65 Jahren", "Grippesaison"),
    ("KLV_4.6_FLU_RISK", "D02", "4.6", 7, "Personen ab 6 Monaten aufgrund einer der folgenden", "Indikationen:"),
    # --- COVID-19
    ("IMPFPLAN_1.5E_COVID65", "D01", "1.5e", 16, "Die Impfung gegen Covid-19 wird jährlich", "empfohlen [28]."),
    ("IMPFPLAN_1.5E_COVID_INTERVAL", "D01", "1.5e", 16, "fung umfasst eine Dosis", "SARS-CoV-2."),
    ("IMPFPLAN_3.1K_COVID_RISK", "D01", "3.1k", 29, "Personen im Alter von ≥16 Jahren mit bestimmten", "Trisomie 21"),
    ("KLV_4.16_COVID65", "D02", "4.16", 17, "Personen ab 65 Jahren", "im Herbst/Winter"),
    ("KLV_4.16_COVID_RISK", "D02", "4.16", 17, "Personen ab 16 Jahren aufgrund einer der", "folgenden Indikationen:"),
    # --- TBE
    ("IMPFPLAN_3.1A_TBE_AREA", "D01", "3.1a", 22, "Die ganze Schweiz, mit Ausnahme", "FSME-Risikogebiet"),
    ("IMPFPLAN_3.1A_TBE_WHO", "D01", "3.1a", 22, "Die Impfung wird allen Erwachsenen", "zeitweise aufhalten"),
    ("IMPFPLAN_3.1A_TBE_NO_EXPOSURE", "D01", "3.1a", 22, "Eine Impfung erübrigt sich", "kein Expositionsrisiko haben."),
    ("IMPFPLAN_3.1A_TBE_SCHEDULE", "D01", "3.1a", 22, "3 Dosen zu den Zeitpunkten 0, 1 und 6", "verwendeten Impfstoff)."),
    ("IMPFPLAN_3.1A_TBE_BOOSTER", "D01", "3.1a", 22, "Eine Auffrischimpfung wird alle 10 Jahre", "empfohlen."),
    ("KLV_4.11_TBE", "D02", "4.11", 14, "Personen ab 3 Jahren", "in einem Risikogebiet aufhalten."),
    ("KLV_4.11_TBE_SCHEDULE", "D02", "4.11", 14, "3 Dosen zur Grundimmunisierung", "alle 10 Jahre"),
    ("KLV_4.11_TBE_WORK", "D02", "4.11", 14, "Keine Kostenübernahme bei beruflicher", "Indikation."),
    # --- Herpes zoster
    ("IMPFPLAN_1.5B_ZOSTER65", "D01", "1.5b", 15, "Immunkompetente Personen ab dem Alter von 65 Jahren profitieren", "erhöht ist"),
    ("IMPFPLAN_1.5B_ZOSTER_LIVE_GAP", "D01", "1.5b", 15, "Empfohlener Mindestabstand zwischen einer früheren Dosis", "Monate."),
    ("IMPFPLAN_1.5B_ZOSTER_ACTIVE", "D01", "1.5b", 15, "Eine aktive Herpes Zoster-Episode", "beginnt."),
    ("IMPFPLAN_1.5B_ZOSTER_HISTORY", "D01", "1.5b", 15, "Diese wird unabhängig davon empfohlen", "bereits einen Zoster hatte"),
    ("IMPFPLAN_3.1D_ZOSTER_IMMUNO", "D01", "3.1d", 24, "Personen im Alter von ≥50 Jahren mit einer aktuellen", "Immunschwäche"),
    ("KLV_4.17_ZOSTER65", "D02", "4.17", 19, "Personen ab 65 Jahren", "2 Dosen im Abstand von 2 Monaten"),
    ("KLV_4.17_ZOSTER_PRODUCT", "D02", "4.17", 19, "Kostenübernahme nur bei Verwendung", "Subunit-Impfstoffs"),
    # --- dT and pertussis
    ("IMPFPLAN_1.4A_DTPA25", "D01", "1.4a", 14, "Personen im Alter von 16", "empfohlen"),
    ("IMPFPLAN_1.4A_DT_INTERVAL", "D01", "1.4a", 14, "Dabei bestimmt das Alter bei Verabreichung", "Jahre erfolgte."),
    ("IMPFPLAN_1.4A_PERT_UNVACC25", "D01", "1.4a", 14, "Eine gegen Pertussis bisher ungeimpfte", "siehe Kapitel 3.1)."),
    ("IMPFPLAN_1.4A_PERT_26", "D01", "1.4a", 14, "Gegen Pertussis werden ab 26 Jahren", "mehr empfohlen."),
    ("IMPFPLAN_1.5A_DT65", "D01", "1.5a", 15, "mit vollständiger Grundimmunisierung gegen Diphtherie und Tetanus", "empfohlen [25]."),
    ("IMPFPLAN_1.5A_DT_BEFORE65", "D01", "1.5a", 15, "Wenn eine Impfdosis vor dem Alter von 65 Jahren", "Auffrischimpfung."),
    ("IMPFPLAN_T1_FN13_IMMUNO", "D01", "Tab. 1 Fn. 13", 7, "Für Personen mit einer Immundefizienz sind dT", "alle 10 Jahre empfohlen."),
    ("IMPFPLAN_T1_FN13_NO_DT", "D01", "Tab. 1 Fn. 13", 7, "Ein dT-Impfstoff ist derzeit nicht verfügbar:", "verwenden"),
    ("IMPFPLAN_T1_FN14_PERT", "D01", "Tab. 1 Fn. 14", 7, "Pertussis-Auffrisch- oder Nachholimpfung", "Jahre zurückliegt"),
    ("IMPFPLAN_2.3_INTERRUPTED", "D01", "2.3", 21, "Bei einer unterbrochenen Impfserie", "begonnen werden."),
    ("IMPFPLAN_T4_UNKNOWN", "D01", "Tab. 4 Fn. 3", 21, "Wenn frühere (d)T-IPV-Impfungen", "0, 2, 8 Monate)."),
    ("IMPFPLAN_T4_TETANUS_COUNT", "D01", "Tab. 4 Fn. 4", 21, "Falls eine unterschiedliche Anzahl", "berücksichtigt."),
    ("IMPFPLAN_T4_INFANTS", "D01", "Tab. 4 Fn. *", 21, "als dTpa (-IPV) bei regelmässigem Kontakt", "eingehalten werden."),
    ("IMPFPLAN_T4_NO_MISSED", "D01", "Tab. 4 Fn. **", 21, "Die Nachholimpfung von in der Vergangenheit", "nicht erforderlich."),
    # Basic-immunisation dose count depends on the age at first dose (Table 4 rows: <1 y → 5, 1–6 y → 4, >6 y → 3).
    ("IMPFPLAN_T4_AGE_DOSES", "D01", "Tab. 4 Fn. 2", 21, "Die Basisimpfung gegen Poliomyelitis bedarf", "je nach Alter bei der Impfung."),
    ("IMPFPLAN_3.1G_PERT_INFANTS", "D01", "3.1g", 26, "Impfung von regelmässigen Kontaktpersonen", "haben [20]."),
    ("IMPFPLAN_3.1G_PERT_10Y", "D01", "3.1g", 26, "Diese Personen sollen so bald als möglich", "durchgemacht haben."),
    ("KLV_4.1_DT_16_24", "D02", "4.1", 4, "Alter 16", "(nach letzter Dosis)"),
    ("KLV_4.1_DT_25_64", "D02", "4.1", 4, "Alter 25 Jahre: Auffrischimpfung", "alle 20 Jahre (nach letzter Dosis)"),
    ("KLV_4.1_DT_65", "D02", "4.1", 4, "Personen ab 65 Jahren: Auffrischimpfung", "(nach letzter Dosis)"),
    ("KLV_4.1_DT_CATCHUP", "D02", "4.1", 4, "Nachholimpfungen für ungeimpfte, unvollständig", "seit letzter Dosis"),
    ("KLV_4.2_PERT25", "D02", "4.2", 5, "Alter 25 Jahre: Auffrischimpfung", "1 Dosis"),
    ("KLV_4.2_PERT_INDIRECT", "D02", "4.2", 5, "Keine Kostenübernahme zum indirekten Schutz", "(Familie, Beruf)"),
    # --- Pneumococcal
    ("IMPFPLAN_1.5D_PCV65", "D01", "1.5d", 16, "Bisher keine PCV-Impfdosis erhalten:", "Impfstoffoptionen)"),
    ("IMPFPLAN_1.5D_PCV13", "D01", "1.5d", 16, "Bisher nur mit PCV13 geimpft:", "zurückliegt."),
    ("IMPFPLAN_1.5D_PCV15", "D01", "1.5d", 16, "Bereits mit PCV15 geimpft:", "zurückliegt."),
    ("IMPFPLAN_1.5D_PCV_HIGHER", "D01", "1.5d", 16, "Bereits höher valenter PCV als PCV15", "dosis empfohlen."),
    ("IMPFPLAN_1.5D_PPV23", "D01", "1.5d", 16, "Nur Polysaccharidimpfstoff (PPV23)", "PCV."),
    ("IMPFPLAN_3.1H_PCV_RISK", "D01", "3.1h", 26, "Personen mit den im Folgenden definierten Risikofaktoren", "empfohlen:"),
    ("KLV_4.8_PCV_LIMITS", "D02", "4.8", 10, "Kostenübernahme der Impfung bei Personen mit einem erhöhten Risiko", "(PCV)."),
    ("KLV_4.8_PCV65", "D02", "4.8", 10, "Personen ab 65 Jahren", "hochvalenten konjugierten"),
    # --- Meningococcal
    # Childhood PCV doses belong to the infant schedule (catch-up until the 5th birthday), not to the adult dose.
    ("IMPFPLAN_T1_FN6_PCV_CHILD", "D01", "Tab. 1 Fn. 6", 6, "Nachholimpfungen von Kindern gegen Hib und Pneumokokken", "Geburtstag empfohlen."),
    ("IMPFPLAN_T1_FN7_MEN_CATCHUP", "D01", "Tab. 1 Fn. 7", 6, "Meningokokken-Nachholimpfung (gegen B und ACWY)", "empfohlen."),
    ("IMPFPLAN_3.1F_MEN_RISK", "D01", "3.1f", 25, "Meningokokkenimpfungen gegen die Serogruppen A, C, W, Y und gegen die Serogruppe B werden", "empfohlen [39]."),
    ("IMPFPLAN_3.1F_MENB_AGE", "D01", "3.1f", 25, "Der Meningokokken-B-Impfstoff ist aktuell", "zugelassen."),
    ("IMPFPLAN_1.3D_MEN_TEEN", "D01", "1.3d", 14, "Unabhängig davon, ob als Kleinkind", "empfohlen [13]."),
    ("IMPFPLAN_1.3D_MENACWY_SCHEDULE", "D01", "1.3d", 14, "Impfschema für die ergänzende Impfung gegen Meningokokken der Serogruppen A,C,W,Y mit MCV-ACWY", "1 Impfdosis"),
    ("IMPFPLAN_1.3D_MENB_SCHEDULE", "D01", "1.3d", 14, "2 Dosen 4CMenB", "nachgeholt werden [13]."),
    ("KLV_4.9_MENACWY_TEEN", "D02", "4.9", 12, "Jugendliche 11-19 Jahre", "1 Dosis"),
    ("KLV_4.10_MENB_TEEN", "D02", "4.10", 13, "Jugendliche 11–19 Jahre", "2 Dosen"),
    ("KLV_4.9_MEN_TRAVEL", "D02", "4.9", 12, "Keine Kostenübernahme bei reisemedizinischer", "Indikation."),
    # --- RSV
    ("RSV_BULL_DOSE", "D05", "Erwachsene", 6, "Eine einzelne Dosis mit einem zugelassenen Impfstoff", "evaluiert."),
    ("RSV_BULL_75", "D05", "Erwachsene", 6, "1. Als ergänzende Impfung", "ab 75 Jahren."),
    ("RSV_BULL_65_74", "D05", "Erwachsene", 6, "2. Als Risikogruppenimpfung", "RSV-Erkrankung."),
    ("RSV_BULL_18_64", "D05", "Erwachsene", 6, "3. Als Risikogruppenimpfung", "RSV-Erkrankung."),
    ("RSV_BULL_TIMING", "D05", "Erwachsene", 7, "Die RSV-Impfung sollte idealerweise", "Covid-19-Impfung erfolgen."),
    ("RSV_BULL_NOT_REIMBURSED", "D05", "Vergütung", 11, "Per 2026 und bis auf weiteres nicht vergütet", "Personen."),
    ("KLV_4.20_RSV", "D02", "4.20", 21, "Keine Kostenübernahme der RSV-Impfung", "Schwangerschaftswoche"),
]


# Official FR (D06) and IT (D07) versions of each D01 quote: id -> {lang: (pdf page, start, end)}.
# Pages differ from D01 (the IT plan runs one page earlier around chapter 1.5d).
TRANSLATIONS = {
    "IMPFPLAN_5A_COADMIN": {"fr": (43, "administration simultanée des vaccins recommandés", "effets indésirables)."),
                            "it": (43, "somministrazione simultanea dei vaccini raccomandati", "effetti indesiderati).")},
    "IMPFPLAN_5A_INACTIVATED": {"fr": (43, "Dans le cas des vaccins inactivés", "choisi arbitrairement."),
                                "it": (43, "Nel caso di vaccini inattivati", "scelto liberamente.")},
    "IMPFPLAN_5C_ANAPHYLAXIS": {"fr": (43, "Contre-indication valable pour tous les vaccins", "composant vaccinal."),
                                "it": (43, "Controindicazione valevole per tutti i vaccini", "componente vaccinale.")},
    "IMPFPLAN_5C_ACUTE": {"fr": (43, "Il est recommandé de différer les vaccinations", "maladie aiguë sévère."),
                          "it": (43, "Si raccomanda di differire le vaccinazioni", "acuta grave in corso.")},
    "IMPFPLAN_5C_PREGNANCY": {"fr": (43, "Durant la grossesse, les vaccins inactivés", "indication précise."),
                              "it": (43, "Durante la gravidanza, i vaccini inattivati", "indicazione precisa.")},
    "IMPFPLAN_1.5C_FLU65": {"fr": (15, "La vaccination annuelle contre la grippe saisonnière", "protection individuelle."),
                            "it": (15, "La vaccinazione annuale contro l’influenza stagionale", "protezione individuale.")},
    "IMPFPLAN_1.5C_FLU_TIMING": {"fr": (15, "La vaccination doit être effectuée de préférence", "vague de grippe."),
                                 "it": (15, "La vaccinazione deve essere effettuata di preferenza", "ondata di influenza.")},
    "IMPFPLAN_1.5C_FLU_HIGHDOSE": {"fr": (15, "Pour toutes les personnes âgées de ≥75 ans", "(cf. chap. 3.1)."),
                                   "it": (15, "In tutte le persone ≥75 anni", "vaccino standard.")},
    "IMPFPLAN_3.1E_FLU_RISK": {"fr": (24, "La vaccination contre la grippe saisonnière est recommandée pour", "population générale [36, 37]."),
                               "it": (24, "La vaccinazione contro l’influenza stagionale è raccomandata alle persone", "popolazione generale [36, 37].")},
    "IMPFPLAN_3.1E_FLU_RISKLIST": {"fr": (25, "les femmes enceintes ou ayant accouché", "établissement pour malades chroniques."),
                                   "it": (25, "donne incinte o che hanno partorito", "istituti per malati cronici.")},
    "IMPFPLAN_3.1E_FLU_CONTACT": {"fr": (25, "Personnes (dès 6 mois) qui, au sein", "jeune âge)"),
                                  "it": (25, "Persone (a partire dai 6 mesi di età) regolarmente", "tenera età)")},
    "IMPFPLAN_3.1E_FLU_WORK": {"fr": (25, "La vaccination contre la grippe saisonnière est recommandée en particulier", "oiseaux sauvages"),
                               "it": (25, "La vaccinazione è raccomandata in particolare a tutto il personale", "uccelli selvatici.")},
    "IMPFPLAN_3.1E_FLU_CONSIDER": {"fr": (25, "La vaccination contre la grippe saisonnière peut également être envisagée", "professionnelles."),
                                   "it": (25, "La vaccinazione contro l’influenza stagionale può essere presa in considerazione", "professionali.")},
    "IMPFPLAN_3.1E_FLU_SCHEDULE": {"fr": (25, "Enfants dès 9 ans et adultes", "vague de grippe."),
                                   "it": (25, "Bambini dai 9 anni e adulti", "ondata influenzale.")},
    "IMPFPLAN_1.5E_COVID65": {"fr": (16, "La vaccination contre le COVID-19 est recommandée en automne", "vaccination complémentaire [28]."),
                              "it": (16, "La vaccinazione anti-COVID-19 è raccomandata come vaccinazione complementare", "a partire dai 65 anni [23].")},
    "IMPFPLAN_1.5E_COVID_INTERVAL": {"fr": (16, "La vaccination consiste en une dose", "infection confirmée au SARS-CoV-2."),
                                     "it": (16, "La vaccinazione consiste in una singola dose", "SARS-CoV-2 confermata.")},
    "IMPFPLAN_3.1K_COVID_RISK": {"fr": (29, "les personnes âgées de ≥16 ans présentant certaines", "atteintes de trisomie 21"),
                                 "it": (29, "persone di età ≥16 anni affette da determinate", "con trisomia 21")},
    "IMPFPLAN_3.1A_TBE_AREA": {"fr": (22, "À l’exception du Tessin", "zone à risque"),
                               "it": (22, "Tutta la Svizzera, ad eccezione del Canton Ticino", "zona a rischio di FSME")},
    "IMPFPLAN_3.1A_TBE_WHO": {"fr": (22, "La vaccination est désormais recommandée pour tous les adultes", "temporairement dans une zone à risque"),
                              "it": (22, "Dal 2024 la vaccinazione è raccomandata", "temporaneamente in una zona a rischio")},
    "IMPFPLAN_3.1A_TBE_NO_EXPOSURE": {"fr": (22, "Une vaccination n’est pas nécessaire", "risque d’exposition."),
                                      "it": (22, "La vaccinazione non è necessaria per le persone", "non sono esposte.")},
    "IMPFPLAN_3.1A_TBE_SCHEDULE": {"fr": (22, "3 doses aux temps 0, 1, 6", "vaccin utilisé)."),
                                   "it": (22, "3 dosi ai tempi 0, 1, 6", "vaccino utilizzato)")},
    "IMPFPLAN_3.1A_TBE_BOOSTER": {"fr": (22, "Une dose de rappel est recommandée", "10 ans."),
                                  "it": (22, "Una dose di richiamo è raccomandata", "10 anni.")},
    "IMPFPLAN_1.5B_ZOSTER65": {"fr": (15, "Les personnes immunocompétentes âgées de 65 ans et plus bénéficient", "dans cette tranche d’âge"),
                               "it": (15, "Le persone immunocompetenti dai 65 anni possono", "in questa fascia di età")},
    "IMPFPLAN_1.5B_ZOSTER_LIVE_GAP": {"fr": (15, "Un intervalle minimum de 2 mois est recommandé", "adjuvanté inactivé."),
                                      "it": (15, "Intervallo minimo raccomandato tra una dose precedente", "inattivato: 2 mesi.")},
    "IMPFPLAN_1.5B_ZOSTER_ACTIVE": {"fr": (15, "Il faut attendre qu’un zona aigu soit guéri", "sous-unitaire adjuvanté."),
                                    "it": (15, "Bisognerebbe attendere la guarigione", "vaccino a subunità adiuvato.")},
    "IMPFPLAN_1.5B_ZOSTER_HISTORY": {"fr": (15, "Il est recommandé indépendamment du fait", "un zona par le passé"),
                                     "it": (15, "La vaccinazione è raccomandata indipendentemente dal fatto", "l’herpes zoster")},
    "IMPFPLAN_3.1D_ZOSTER_IMMUNO": {"fr": (24, "Les personnes de ≥50 ans avec une immunodéficience", "(notamment cellulaire)"),
                                    "it": (24, "persone di età ≥50 anni con un’immunodeficienza", "attuale o futura")},
    "IMPFPLAN_1.4A_DTPA25": {"fr": (14, "Pour les personnes de 16", "recommandé à 25 ans [20]."),
                             "it": (14, "Per le persone tra i 16 e i 64 anni completamente", "vaccino combinato dTpa [20].")},
    "IMPFPLAN_1.4A_DT_INTERVAL": {"fr": (14, "L’âge auquel un rappel a été administré", "20 ans plus tard."),
                                  "it": (14, "L’età al momento della somministrazione di un richiamo", "nel periodo 25–64 anni.")},
    "IMPFPLAN_1.4A_PERT_UNVACC25": {"fr": (14, "Une personne de 25 ans jusqu’alors non vaccinée", "cf. chap. 3.1)."),
                                    "it": (14, "Una persona di 25 anni non ancora vaccinata", "v. cap. 3.1).")},
    "IMPFPLAN_1.4A_PERT_26": {"fr": (14, "À partir de l’âge de 26 ans", "contre la coqueluche."),
                              "it": (14, "A partire dai 26 anni di età", "non è più raccomandato.")},
    "IMPFPLAN_1.5A_DT65": {"fr": (15, "qui ont reçu une vaccination de base complète contre la diphtérie", "tous les 10 ans [25]."),
                           "it": (15, "completamente vaccinate contro la difterite e il tetano", "ogni 10 anni [25].")},
    "IMPFPLAN_1.5A_DT_BEFORE65": {"fr": (15, "Si une dose a été administrée avant cet âge", "rappel suivant."),
                                  "it": (15, "Se è stata somministrata una dose vaccinale prima dei 65 anni", "richiamo successivo.")},
    "IMPFPLAN_T1_FN13_IMMUNO": {"fr": (7, "Il est recommandé de maintenir un intervalle de 10 ans", "immunodéficientes."),
                                "it": (7, "È raccomandato di mantenere un intervallo di 10 anni", "con immunodeficienza.")},
    "IMPFPLAN_T1_FN13_NO_DT": {"fr": (7, "Il n’y a pas de vaccin dT actuellement disponible", "vaccination de remplacement"),
                               "it": (7, "Un vaccino dT non è attualmente disponibile", "raccomandazioni di sostituzione")},
    "IMPFPLAN_T1_FN14_PERT": {"fr": (7, "Vaccination de rappel ou de rattrapage contre la coqueluche", "remonte à ≥10 ans"),
                              "it": (7, "Vaccinazione di richiamo o di recupero contro la pertosse", "oltre ≥10 anni prima")},
    "IMPFPLAN_2.3_INTERRUPTED": {"fr": (21, "Elle ne nécessite pas de reprendre", "depuis le début."),
                                 "it": (21, "In caso di schemi vaccinali interrotti", "ricominciare da zero.")},
    "IMPFPLAN_T4_UNKNOWN": {"fr": (21, "des vaccinations (d)T-IPV antérieures sont probables", "aux temps 0, 2, 8 mois."),
                            "it": (21, "Se la vaccinazione (d)T-IPV anteriore", "0, 2, 8 mesi.")},
    "IMPFPLAN_T4_TETANUS_COUNT": {"fr": (21, "En cas de différence entre le nombre de doses", "suite de la vaccination."),
                                  "it": (21, "Nel caso di una differenza tra le dosi", "vaccinazioni seguenti.")},
    "IMPFPLAN_T4_INFANTS": {"fr": (21, "1× comme dTpa (-IPV) si contacts réguliers", "dernier vaccin T."),
                            "it": (21, "dTpa (-IPV) se contatto regolare", "dopo l’ultimo vaccino T.")},
    "IMPFPLAN_T4_NO_MISSED": {"fr": (21, "Le rattrapage des vaccinations de rappel", "n’est pas nécessaire."),
                              "it": (21, "Non è necessario il recupero", "nel passato.")},
    "IMPFPLAN_T4_AGE_DOSES": {"fr": (21, "La vaccination de base contre la poliomyélite nécessite", "moment de la vaccination."),
                              "it": (21, "La vaccinazione di base contro la poliomielite necessita", "età di vaccinazione.")},
    "IMPFPLAN_3.1G_PERT_INFANTS": {"fr": (26, "Vaccination pour les personnes en contact régulier avec des nourrissons", "nourrissons de <6 mois [20]."),
                                   "it": (26, "Vaccinazione per le persone in contatto regolare con lattanti", "lattanti <6 mesi [20].")},
    "IMPFPLAN_3.1G_PERT_10Y": {"fr": (26, "Ces personnes (adolescents ou adultes) devraient être vaccinées", "10 années précédentes."),
                               "it": (26, "Queste persone (adolescenti o adulti) dovrebbero", "10 anni precedenti.")},
    "IMPFPLAN_1.5D_PCV65": {"fr": (16, "Aucune dose de vaccin PCV administrée", "(options équivalentes)"),
                            "it": (15, "Nessuna dose di vaccino PCV ricevuta", "(come opzioni vaccinali equivalenti)")},
    "IMPFPLAN_1.5D_PCV13": {"fr": (16, "Déjà vaccinée uniquement avec le PCV13", "remonte à ≥1 an."),
                            "it": (15, "Finora vaccinate solo con PCV13", "da ≥1 anno.")},
    "IMPFPLAN_1.5D_PCV15": {"fr": (16, "Déjà vaccinée avec le PCV15", "remonte à ≥1 an."),
                            "it": (15, "Già vaccinate con PCV15", "da ≥1 anno.")},
    "IMPFPLAN_1.5D_PCV_HIGHER": {"fr": (16, "Déjà vaccinée avec un PCV de valence plus élevée", "vaccin PCV recommandée."),
                                 "it": (15, "Già vaccinate con PCV di valenza superiore", "ulteriore dose di vaccino PCV.")},
    "IMPFPLAN_1.5D_PPV23": {"fr": (16, "Jusqu’à présent uniquement vaccinée avec un vaccin polysaccharidique", "PCV de valence supérieure."),
                            "it": (15, "Persone vaccinate unicamente con il vaccino polisaccaridico", "PCV a valenza superiore")},
    "IMPFPLAN_3.1H_PCV_RISK": {"fr": (26, "Les personnes présentant les facteurs de risque cliniques", "contre les pneumocoques (PCV)"),
                               "it": (26, "Le persone che presentano i fattori di rischio elencati", "coniugato (PCV)")},
    "IMPFPLAN_T1_FN6_PCV_CHILD": {"fr": (6, "Chez les enfants, le rattrapage de la vaccination contre Hib", "5e anniversaire."),
                                  "it": (6, "Per i bambini il recupero della vaccinazione contro Hib", "5° compleanno.")},
    "IMPFPLAN_T1_FN7_MEN_CATCHUP": {"fr": (6, "Le rattrapage de la vaccination contre les méningocoques", "chez les adolescents."),
                                    "it": (6, "Recupero della vaccinazione contro i meningococchi", "negli adolescenti.")},
    "IMPFPLAN_3.1F_MEN_RISK": {"fr": (25, "La vaccination contre les infections à méningocoques des sérogroupes", "risque accru d’exposition [39]."),
                               "it": (25, "Le vaccinazioni contro le infezioni da meningococchi", "rischio di esposizione [39].")},
    "IMPFPLAN_3.1F_MENB_AGE": {"fr": (25, "Ce vaccin est actuellement autorisé pour les", "2 mois à 24 ans."),
                               "it": (25, "ll vaccino contro i meningococchi B", "24 anni")},
    "IMPFPLAN_1.3D_MEN_TEEN": {"fr": (14, "La vaccination contre les méningocoques des sérogroupes A, C, W et Y, est recommandée", "15 ans [13]."),
                               "it": (14, "La vaccinazione contro i meningococchi dei sierogruppi", "da piccoli [13].")},
    "IMPFPLAN_1.3D_MENACWY_SCHEDULE": {"fr": (14, "Schéma de vaccination recommandé pour la vaccination complémentaire contre les méningocoques des sérogroupes", "1 dose MCV-ACWY"),
                                       "it": (14, "Schema di vaccinazione complementare contro i meningococchi dei sierogruppi ACWY", "1 dose")},
    "IMPFPLAN_1.3D_MENB_SCHEDULE": {"fr": (14, "2 doses 4CMenB", "recommandés pour ce groupe d’âge"),
                                    "it": (14, "2 dosi, intervallo minimo di 1 mese.", "fino al 20° compleanno [13].")},
}


def page_text(doc: str, page: int, mode: str) -> str:
    flags = ["-raw"] if mode == "raw" else []
    raw = subprocess.run(
        ["pdftotext", "-enc", "UTF-8", *flags, "-f", str(page), "-l", str(page), str(DOCS / FILES[doc]), "-"],
        capture_output=True, check=True,
    ).stdout.decode("utf-8").replace("\r", "")
    # Join words split across lines ("mög-\nlich"), drop soft hyphens, collapse whitespace.
    text = re.sub(r"(\w)-\n(?=[a-zäöüàâçéèêëîïôûùÿœ])", r"\1", raw).replace("\u00ad", "")
    return canonical(re.sub(r"\s+", " ", text))


def canonical(text: str) -> str:
    """Spacing around ≥, – and / differs between pdftotext versions ("≥ 65" or "≥65"). Fix one form
    so markers match and quotes are identical whichever poppler builds them."""
    text = re.sub(r"([≥≤<>]) (?=\d)", r"\1", text)
    text = re.sub(r"(\d) ?– ?(?=\d)", r"\1–", text)
    return re.sub(r"(\w) ?/ ?(?=\w)", r"\1/", text)


def find_quote(doc: str, page: int, start: str, end: str):
    """Try -raw first, then the default layout; prefer the extraction without words run together."""
    found = []
    for mode in ("raw", "default"):
        text = page_text(doc, page, mode)
        start, end = canonical(start), canonical(end)
        i = text.find(start)
        j = text.find(end, i + len(start)) if i >= 0 else -1
        if i >= 0 and j >= 0:
            quote = text[i:j + len(end)]
            squashed = max(len(w) for w in quote.split()) >= 34
            found.append((squashed, len(quote), quote))
    return sorted(found)[0][2] if found else None


def metadata():
    wb = openpyxl.load_workbook(PACK / "04_Sources_metadata.xlsx", read_only=True)
    rows = wb["Sources"].iter_rows(min_row=2, values_only=True)
    return {r[0]: {"title": r[3], "publisher": r[4], "version": r[7], "url": r[9]} for r in rows if r[0]}


def pdf_sources(meta):
    sources, missing = [], []
    for sid, doc, section, page, start, end in QUOTES:
        quote = find_quote(doc, page, start, end)
        if quote is None:
            missing.append(f"{sid}: not found on page {page}")
            continue
        source = pdf_source(meta, sid, doc, section, page, quote)
        for lang, (t_page, t_start, t_end) in TRANSLATIONS.get(sid, {}).items():
            t_doc = TRANSLATION_DOCS[lang]
            t_quote = find_quote(t_doc, t_page, t_start, t_end)
            if t_quote is None:
                missing.append(f"{sid} ({lang}): not found on {t_doc} page {t_page}")
                continue
            t_id = f"{sid}__{lang.upper()}"
            source.setdefault("translations", {})[lang] = t_id
            sources.append({**pdf_source(meta, t_id, t_doc, section, t_page, t_quote), "lang": lang, "translation_of": sid})
        sources.append(source)
    missing += [f"{sid}: translation for an unknown quote" for sid in TRANSLATIONS if sid not in {q[0] for q in QUOTES}]
    return sources, missing


def pdf_source(meta, sid, doc, section, page, quote):
    m = meta[doc]
    return {
        "id": sid, "doc_id": doc, "document": m["title"], "publisher": m["publisher"],
        "version": m["version"], "date": DATES[doc], "file": FILES[doc], "section": section,
        "locator": {"pdf_page": page}, "quote": quote, "url": URL_OVERRIDES.get(doc, m["url"]),
    }


def cantonal_sources(meta):
    cantonal = json.loads((ROOT / "rules" / "cantonal.json").read_text(encoding="utf-8"))
    t01 = meta["T01"]
    base = {"doc_id": "T01", "document": t01["title"], "publisher": t01["publisher"], "version": t01["version"],
            "date": "2026-12-02", "file": cantonal["source_file"]}
    out = []
    for row in cantonal["national_2027"]:
        n = row["locator"]["row"]
        out.append({**base, "id": f"NAT2027_R{n}", "section": f"National_2027: {row['topic']}",
                    "locator": row["locator"], "quote": f"{row['topic']}: {row['rule']}", "url": None,
                    "underlying_source": row["source"]})
    for code, c in cantonal["cantons"].items():
        out.append({**base, "id": f"CANTON_{code}_GENERAL", "section": f"Cantons: {code} general conditions",
                    "locator": c["locator"], "quote": c["general_conditions"], "url": c["url"],
                    "underlying_source": c["source"], "underlying_date": c["source_date"], "status": c["status"]})
    for r in cantonal["rules"]:
        parts = [f"{r['canton']} · {VACCINE_LABELS[r['vaccine']]}: permission {r['permission']}",
                 f"min. age {r['min_age']}" if r["min_age"] else None,
                 f"prescription: {r['prescription']}" if r["prescription"] else None,
                 f"note: {r['note']}" if r["note"] else None]
        out.append({**base, "id": f"CANTON_{r['canton']}_{r['vaccine'].upper()}",
                    "section": f"Rules: {r['canton']} {r['vaccine']}", "locator": r["locator"],
                    "quote": "; ".join(p for p in parts if p), "url": r["url"],
                    "underlying_source": r["source"], "underlying_date": r["source_date"], "status": r["status"]})
    return out


def main() -> int:
    meta = metadata()
    sources, missing = pdf_sources(meta)
    if missing:
        print("\n".join(missing), file=sys.stderr)
        return 1
    sources += cantonal_sources(meta)
    ids = [s["id"] for s in sources]
    dupes = {i for i in ids if ids.count(i) > 1}
    if dupes:
        print(f"duplicate ids: {sorted(dupes)}", file=sys.stderr)
        return 1
    out = ROOT / "rules" / "sources.json"
    out.write_text(json.dumps(sources, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"wrote {len(sources)} sources ({len(QUOTES)} PDF quotes) to {out.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
