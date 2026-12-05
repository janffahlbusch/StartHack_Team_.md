"""Convert the organizer cantonal table into rules/cantonal.json and cross-check it.

Usage: py -I scripts/xlsx_to_json.py
Reads GSK_Data_Pack/02_Cantonal_table.xlsx (sheets Rules, Cantons, National_2027).
Never edit rules/cantonal.json by hand: change this script and run it again.
The pharmaSuisse CSV is only a cross-check. Where it differs, the cantonal table wins.
"""
import csv
import json
import sys
from pathlib import Path

import openpyxl

ROOT = Path(__file__).resolve().parent.parent
WORKBOOK = ROOT / "GSK_Data_Pack" / "02_Cantonal_table.xlsx"
CSV_FILE = ROOT / "gsk_pharmacy_permissions_CH_2026-11-11.csv"
OUT = ROOT / "rules" / "cantonal.json"

# Table vaccine label -> vaccine key used in FORMATS.md.
VACCINES = {
    "Influenza": "influenza",
    "COVID-19": "covid_19",
    "TBE (FSME)": "tbe",
    "Herpes zoster (shingles)": "herpes_zoster",
    "Diphtheria-tetanus-pertussis booster (± polio)": "dtpa",
    "Pneumococcal": "pneumococcal",
    "Meningococcal": "meningococcal",
    "RSV": "rsv",
}
PERMISSIONS = {
    "Allowed": "allowed",
    "Not in cantonal list": "not_in_cantonal_list",
    "Follow-up doses only": "follow_up_only",
}
CSV_VACCINES = {"covid_19": "covid_19", "influenza": "influenza", "tbe": "tbe",
                "dtpa": "dtpa", "pneumococcal": "pneumococcal", "herpes_zoster": "herpes_zoster"}
CSV_PERMISSIONS = {"allowed": "allowed", "not_allowed": "not_in_cantonal_list",
                   "follow_up_only": "follow_up_only"}

# Exact notes in the frozen workbook that establish a formulation-specific rule.
DTPA_IPV_PERMISSIONS = {
    "dTpa-IPV listed": "listed",
    "Ordinance names tetanus vaccines; pharmaSuisse overview confirms dTpa allowed. "
    "Polio (IPV) not allowed in this canton: no dTpa-IPV combination": "excluded",
    "From pharmaSuisse overview only. Polio (IPV) not allowed in this canton: "
    "no dTpa-IPV combination": "excluded",
}


def text(value):
    if value is None:
        return None
    value = str(value).strip()
    return None if value in ("", "None") else value


def read_rules(wb):
    rules = []
    rows = wb["Rules"].iter_rows(min_row=2, values_only=True)
    for row_number, row in enumerate(rows, start=2):
        _key, canton, _name, label, permission, min_age, prescription, note, ps, status, source, url, source_date = row[:13]
        if not canton:
            continue
        vaccine = VACCINES[label]
        ipv_permission = DTPA_IPV_PERMISSIONS.get(text(note)) if vaccine == "dtpa" else None
        rules.append({
            "canton": canton,
            "vaccine": vaccine,
            "permission": PERMISSIONS[permission],
            **({"dtpa_ipv_permission": ipv_permission} if ipv_permission else {}),
            "min_age": int(min_age) if text(min_age) else None,
            "prescription": text(prescription),
            "note": text(note),
            "pharmasuisse_2026_11_11": PERMISSIONS.get(text(ps), text(ps)),
            "status": text(status),
            "source": text(source),
            "url": text(url),
            "source_date": text(source_date),
            "locator": {"file": WORKBOOK.name, "sheet": "Rules", "row": row_number},
        })
    return rules


def read_cantons(wb):
    cantons = {}
    rows = wb["Cantons"].iter_rows(min_row=2, values_only=True)
    for row_number, row in enumerate(rows, start=2):
        code, name, conditions, source, url, source_date, second_check, status = row[:8]
        if not code:
            continue
        cantons[code] = {
            "name": name,
            "general_conditions": text(conditions),
            "source": text(source),
            "url": text(url),
            "source_date": text(source_date),
            "second_check": text(second_check),
            "status": text(status),
            "locator": {"file": WORKBOOK.name, "sheet": "Cantons", "row": row_number},
        }
    return cantons


def read_national(wb):
    national = []
    rows = wb["National_2027"].iter_rows(min_row=2, values_only=True)
    for row_number, row in enumerate(rows, start=2):
        topic, rule, source = row[:3]
        if not topic:
            continue
        national.append({
            "topic": text(topic),
            "rule": text(rule),
            "source": text(source),
            "locator": {"file": WORKBOOK.name, "sheet": "National_2027", "row": row_number},
        })
    return national


def cross_check(rules):
    by_key = {(r["canton"], r["vaccine"]): r for r in rules}
    differences = []
    with CSV_FILE.open(encoding="utf-8-sig") as f:
        for row in csv.DictReader(f):
            rule = by_key[(row["canton"], CSV_VACCINES[row["vaccine"]])]
            csv_permission = CSV_PERMISSIONS[row["status"]]
            csv_age = int(row["minimum_age_years"]) if row["minimum_age_years"] else None
            if csv_permission != rule["permission"] or (rule["min_age"] and csv_age != rule["min_age"]):
                differences.append({
                    "canton": row["canton"],
                    "vaccine": rule["vaccine"],
                    "cantonal_table": {"permission": rule["permission"], "min_age": rule["min_age"]},
                    "pharmasuisse_csv": {"permission": csv_permission, "min_age": csv_age},
                    "used": "cantonal_table",
                })
    return differences


def main() -> int:
    wb = openpyxl.load_workbook(WORKBOOK, read_only=True)
    rules = read_rules(wb)
    data = {
        "source_file": WORKBOOK.name,
        "frozen": "2026-12-02",
        "precedence": "Cantonal text prevails over the pharmaSuisse overview (cantonal table README).",
        "vaccine_note": "'dtpa' is the table's 'Diphtheria-tetanus-pertussis booster (± polio)'. Plain dT is not listed.",
        "cantons": read_cantons(wb),
        "rules": rules,
        "national_2027": read_national(wb),
        "crosscheck_pharmasuisse_csv": cross_check(rules),
    }
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"wrote {len(rules)} rules, {len(data['cantons'])} cantons to {OUT.relative_to(ROOT)}")
    for d in data["crosscheck_pharmasuisse_csv"]:
        print(f"  differs from pharmaSuisse CSV: {d['canton']} {d['vaccine']} "
              f"table={d['cantonal_table']} csv={d['pharmasuisse_csv']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
