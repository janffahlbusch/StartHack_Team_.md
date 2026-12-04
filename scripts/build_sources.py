"""Build rules/sources.json: exact quotes copied from the official PDFs.

Usage: py -I scripts/build_sources.py
Needs pdftotext (poppler) on PATH and the GSK_Data_Pack folder next to this repo's files.
Every quote is searched in the PDF text; the script fails if a quote is not found.
"""
import json
import re
import subprocess
import sys
from pathlib import Path

import openpyxl

ROOT = Path(__file__).resolve().parent.parent
PACK = ROOT / "GSK_Data_Pack"
DOCS = PACK / "01_Official_documents"

DOCUMENTS = {
    "impfplan": {
        "document": "Schweizerischer Impfplan 2026",
        "publisher": "BAG / EKIF",
        "version": "Stand Februar 2026",
        "date": "2026-02",
        "file": "BAG_Schweizerischer_Impfplan_2026_DE.pdf",
        "metadata_id": "D01",
    },
    "klv": {
        "document": "Referenzdokument Prophylaktische Impfungen (Art. 12a KLV)",
        "publisher": "BAG",
        "version": "Version vom 1. Januar 2027",
        "date": "2027-01-01",
        "file": "BAG_KLV_Art12a_Referenzdokument_Impfungen_2027-01-01.pdf",
        "metadata_id": "D02",
    },
    "rsv": {
        "document": "Empfehlungen zur Impfung und Immunisierung gegen RSV, Update 2026 (BAG-Bulletin)",
        "publisher": "BAG / EKIF",
        "version": "Publiziert 29.09.2026",
        "date": "2026-09-29",
        "file": "BAG_Bulletin_2026_RSV_Impfempfehlung.pdf",
        "metadata_id": "D05",
    },
}

# (id, document key, pdf page, start of the quote, end of the quote)
QUOTES = [
    ("src-impfplan-tbe-area", "impfplan", 22, "Die ganze Schweiz, mit Ausnahme", "FSME-Risikogebiet"),
    ("src-impfplan-tbe-who", "impfplan", 22, "Die Impfung wird allen Erwachsenen", "zeitweise aufhalten"),
    ("src-impfplan-tbe-schedule", "impfplan", 22, "3 Dosen zu den Zeitpunkten 0, 1 und 6", "verwendeten Impfstoff)."),
    ("src-impfplan-tbe-booster", "impfplan", 22, "Eine Auffrischimpfung wird alle 10 Jahre", "empfohlen."),
    ("src-impfplan-dt-adult", "impfplan", 14, "Personen im Alter von 16", "empfohlen"),
    ("src-impfplan-dt-45-65", "impfplan", 14, "Weitere Auffrischimpfungen gegen Diphtherie und Tetanus", "erfolgen"),
    ("src-impfplan-dt-interval", "impfplan", 14, "Dabei bestimmt das Alter bei Verabreichung", "Jahre erfolgte."),
    ("src-impfplan-dt-65", "impfplan", 15, "Wenn eine Impfdosis vor dem Alter von 65 Jahren", "Auffrischimpfung."),
    ("src-impfplan-dt-65-interval", "impfplan", 15, "wird eine Auffrischimpfung im Alter von 65 Jahren", "empfohlen"),
    ("src-impfplan-dt-catchup", "impfplan", 21, "Bei einer unterbrochenen Impfserie", "begonnen werden."),
    ("src-impfplan-dt-substitute", "impfplan", 21, "mangels eines dT-Impfstoffs", "beschrieben"),
    ("src-impfplan-zoster-65", "impfplan", 15, "2 Dosen des adjuvantierten Subunit", "2 Monate."),
    ("src-impfplan-flu-65", "impfplan", 15, "Die jährliche Impfung gegen saisonale Influenza", "empfohlen."),
    ("src-impfplan-pneumo-65", "impfplan", 15, "Seit 2024 wird allen Personen im Alter von", "empfohlen"),
    ("src-impfplan-covid-65", "impfplan", 16, "Die Impfung umfasst eine Dosis", "SARS-CoV-2."),
    ("src-impfplan-coadmin", "impfplan", 43, "Die gleichzeitige Verabreichung verschiedener Impfstoffe", "möglich."),
    ("src-impfplan-coadmin-inactivated", "impfplan", 43, "Bei inaktivierten Impfstoffen oder sequentieller", "nicht nötig"),
    ("src-klv-rsv", "klv", 21, "Keine Kostenübernahme der RSV-Impfung", "Schwangerschaftswoche"),
    ("src-klv-travel-work", "klv", 2, "Bei beruflichen und reisemedizinischen Indikationen", "OKP."),
    ("src-rsv-adults", "rsv", 6, "1. Als ergänzende Impfung für alle Personen ab 75 Jahren", "Erkrankung."),
]


def page_text(pdf: Path, page: int) -> str:
    raw = subprocess.run(
        ["pdftotext", "-enc", "UTF-8", "-raw", "-f", str(page), "-l", str(page), str(pdf), "-"],
        capture_output=True, check=True,
    ).stdout.decode("utf-8").replace("\r", "")
    # Join words split across lines ("mög-\nlich"), then collapse whitespace.
    text = re.sub(r"(\w)-\n(?=[a-zäöü])", r"\1", raw)
    return re.sub(r"\s+", " ", text)


def metadata_urls() -> dict:
    wb = openpyxl.load_workbook(PACK / "04_Sources_metadata.xlsx", read_only=True)
    return {row[0]: row[9] for row in wb["Sources"].iter_rows(min_row=2, values_only=True) if row[0]}


def main() -> int:
    urls = metadata_urls()
    sources, missing = [], []
    for sid, doc_key, page, start, end in QUOTES:
        doc = DOCUMENTS[doc_key]
        text = page_text(DOCS / doc["file"], page)
        i = text.find(start)
        j = text.find(end, i + len(start)) if i >= 0 else -1
        if i < 0 or j < 0:
            missing.append(f"{sid}: not found on page {page}")
            continue
        sources.append({
            "id": sid,
            "document": doc["document"],
            "publisher": doc["publisher"],
            "version": doc["version"],
            "date": doc["date"],
            "file": doc["file"],
            "locator": {"pdf_page": page},
            "quote": text[i:j + len(end)],
            "url": urls.get(doc["metadata_id"]),
        })
    if missing:
        print("\n".join(missing), file=sys.stderr)
        return 1
    out = ROOT / "rules" / "sources.json"
    out.write_text(json.dumps(sources, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"wrote {len(sources)} sources to {out.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
