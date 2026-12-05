"""Convert data/02_Cantonal_table.xlsx into frontend/src/data/cantonal.json.

Standard library only. Usage (from the repo root):
    python3 -I frontend/scripts/convert_cantonal_table.py data/02_Cantonal_table.xlsx frontend/src/data/cantonal.json
"""
import json
import re
import sys
import zipfile
import xml.etree.ElementTree as ET

NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
REL = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"

GROUPS = {
    "Influenza": "influenza",
    "COVID-19": "covid19",
    "TBE (FSME)": "tbe",
    "Herpes zoster (shingles)": "herpes_zoster",
    "Diphtheria-tetanus-pertussis booster (± polio)": "dtp",
    "Pneumococcal": "pneumococcal",
    "Meningococcal": "meningococcal",
    "RSV": "rsv",
}
STATUS = {
    "Allowed": "allowed",
    "Not in cantonal list": "not_in_cantonal_list",
    "Follow-up doses only": "follow_up_only",
}


def read_sheets(path):
    z = zipfile.ZipFile(path)
    strings = []
    if "xl/sharedStrings.xml" in z.namelist():
        root = ET.fromstring(z.read("xl/sharedStrings.xml"))
        for si in root.findall(NS + "si"):
            strings.append("".join(t.text or "" for t in si.iter(NS + "t")))
    rels = ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))
    targets = {r.attrib["Id"]: r.attrib["Target"] for r in rels}
    sheets = {}
    for s in ET.fromstring(z.read("xl/workbook.xml")).iter(NS + "sheet"):
        target = targets[s.attrib[REL + "id"]].lstrip("/")
        if not target.startswith("xl/"):
            target = "xl/" + target
        rows = []
        for row in ET.fromstring(z.read(target)).iter(NS + "row"):
            cells = {}
            for c in row.findall(NS + "c"):
                col = re.match(r"[A-Z]+", c.attrib["r"]).group(0)
                v = c.find(NS + "v")
                kind = c.attrib.get("t")
                if kind == "s" and v is not None:
                    val = strings[int(v.text)]
                elif kind == "inlineStr":
                    val = "".join(t.text or "" for t in c.iter(NS + "t"))
                else:
                    val = v.text if v is not None else None
                if val not in (None, ""):
                    cells[col] = val.strip()
            rows.append(cells)
        sheets[s.attrib["name"]] = rows
    return sheets


def table(rows):
    header = rows[0]
    return [{header[c]: r[c] for c in header if c in r} for r in rows[1:] if r]


def main(src, dst):
    sheets = read_sheets(src)
    cantons = {}
    for r in table(sheets["Cantons"]):
        cantons[r["Canton"]] = {
            "code": r["Canton"],
            "name": r["Canton name"],
            "general_conditions": r.get("General conditions"),
            "source": r.get("Source"),
            "source_url": r.get("Source URL"),
            "source_date": r.get("Source date"),
            "status": r.get("Status"),
            "rules": {},
        }
    unknown = set()
    for r in table(sheets["Rules"]):
        group = GROUPS.get(r["Vaccine"])
        status = STATUS.get(r["Pharmacist may vaccinate"])
        if group is None or status is None:
            unknown.add((r["Vaccine"], r["Pharmacist may vaccinate"]))
            continue
        age = r.get("Min. age")
        cantons[r["Canton"]]["rules"][group] = {
            "status": status,
            "min_age": int(float(age)) if age and re.fullmatch(r"[\d.]+", age) else None,
            "min_age_text": age if age and not re.fullmatch(r"[\d.]+", age) else None,
            "prescription": r.get("Prescription needed"),
            "note": r.get("Vaccine-specific note"),
            "source": r.get("Source"),
            "source_url": r.get("Source URL"),
            "source_date": r.get("Source date"),
        }
    if unknown:
        sys.exit(f"Unmapped values: {sorted(unknown)}")
    national = [
        {"topic": r["Topic"], "rule": r["Rule from 01.01.2027"], "source": r.get("Source")}
        for r in table(sheets["National_2027"])
    ]
    out = {
        "frozen_on": "2026-12-02",
        "cantons": [cantons[k] for k in sorted(cantons)],
        "national_2027": national,
    }
    with open(dst, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print(f"{len(out['cantons'])} cantons, "
          f"{sum(len(c['rules']) for c in out['cantons'])} rules -> {dst}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
