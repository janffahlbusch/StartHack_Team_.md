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
}
DATES = {"D01": "2026-02", "D02": "2027-01-01", "D03": "2026-06-24", "D04": "2026-11-11", "D05": "2026-09-29"}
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
    ("KLV_4.16_COVID_RISK", "D02", "4.16", 17, "Personen ab 16 Jahren aufgrund einer der", "Erkrankungen)"),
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


def page_text(doc: str, page: int, mode: str) -> str:
    flags = ["-raw"] if mode == "raw" else []
    raw = subprocess.run(
        ["pdftotext", "-enc", "UTF-8", *flags, "-f", str(page), "-l", str(page), str(DOCS / FILES[doc]), "-"],
        capture_output=True, check=True,
    ).stdout.decode("utf-8").replace("\r", "")
    # Join words split across lines ("mög-\nlich"), drop soft hyphens, collapse whitespace.
    text = re.sub(r"(\w)-\n(?=[a-zäöü])", r"\1", raw).replace("\u00ad", "")
    return re.sub(r"\s+", " ", text)


def find_quote(doc: str, page: int, start: str, end: str):
    """Try -raw first, then the default layout; prefer the extraction without words run together."""
    found = []
    for mode in ("raw", "default"):
        text = page_text(doc, page, mode)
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
        m = meta[doc]
        sources.append({
            "id": sid, "doc_id": doc, "document": m["title"], "publisher": m["publisher"],
            "version": m["version"], "date": DATES[doc], "file": FILES[doc], "section": section,
            "locator": {"pdf_page": page}, "quote": quote, "url": m["url"],
        })
    return sources, missing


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
