"""Build the generated inputs for the vaccine info block (how it works, side effects, history, products).

Usage: python3 -I scripts/build_vaccine_info.py [--fetch]

Writes:
  rules/vaccine_info_sources.json  exact quotes from the Infovac disease pages + one source per Swissmedic row
  rules/vaccine_products.json      products per target, taken mechanically from the Swissmedic list by ATC code

Inputs live in sources_extra/ (git-ignored, public files). --fetch downloads them again:
  sources_extra/infovac/<slug>.html     Infovac (L01 in 04_Sources_metadata.xlsx), German disease pages
  sources_extra/IBP_HAM_<date>.xlsx      Swissmedic list of authorised vaccines and other immunologicals

Quotes are cut from the page text between a start and an end marker, so they are exact by construction;
the script fails if a marker is not found. Never edit the generated files by hand.

Neutrality: products are every Swissmedic-authorised product with the target's ATC code(s), sorted by
name. The only manual step is EXCLUDE (products with the same ATC code that are not for this use), each
with a reason. No rating, ranking or efficacy per product is ever written.
"""
import html
import json
import re
import sys
import urllib.request
from datetime import date, datetime
from pathlib import Path

import openpyxl

ROOT = Path(__file__).resolve().parent.parent
EXTRA = ROOT / "sources_extra"
INFOVAC_DIR = EXTRA / "infovac"
INFOVAC_BASE = "https://www.infovac.ch/de/impfunge/nach-krankheiten-geordnet/"
SWISSMEDIC_PAGE = "https://www.swissmedic.ch/de/therapeutic-products-lists-data/listen-und-verzeichnisse/verzeichnisse-impfstoffe-blutprodukte-und-andere-immunologische-humanarzneimittel.html"
SWISSMEDIC_XLSX_URL = "https://www.swissmedic.ch/dam/jcr:675c21c0-388a-402f-8244-1d4332ca3111/IBP_HAM_30112026.dcd3ca3556db8d37762517588dfa2534.xlsx"
SWISSMEDIC_XLSX = EXTRA / "IBP_HAM_30112026.xlsx"
RETRIEVED = "2026-12-05"

SLUGS = {
    "tbe": "zeckenencephalitis-fsme",
    "flu": "grippe",
    "covid": "coronavirus-covid-19",
    "zoster": "guertelrose-herpes-zoster",
    "diph": "diphtherie",
    "tet": "tetanus",
    "pert": "keuchhusten-pertussis",
    "pneumo": "pneumokokken",
    "men": "meningokokken",
    "rsv": "respiratorisches-synzytial-virus-rsv",
}

# (id, page, section, start of the quote, end of the quote)
QUOTES = [
    # --- TBE
    ("INFOVAC_TBE_DISEASE", "tbe", "Zeckenenzephalitis (FSME)", "Bei 5 bis 15% der erkrankten Personen", "(Meningoenzephalomyelitis)."),
    ("INFOVAC_TBE_NO_TREATMENT", "tbe", "Zeckenenzephalitis (FSME)", "gibt es keine spezifische Behandlung für die FSME.", "gegen diese Infektion."),
    ("INFOVAC_TBE_VACCINE", "tbe", "Impfung gegen Zeckenenzephalitis (FSME)", "Die Impfstoffe gegen Zecken-Meningoenzephalitis enthalten", "Aluminiumsalz unterstützt."),
    ("INFOVAC_TBE_SIDE", "tbe", "Bekannte Nebenwirkungen der FSME-Impfstoffe", "Die Impfung wird im Allgemeinen gut vertragen.", "Fieber wird selten beobachtet."),
    ("INFOVAC_TBE_SIDE_RARE", "tbe", "Bekannte Nebenwirkungen der FSME-Impfstoffe", "Schwerere allergische (anaphylaktische) Reaktionen", "1 auf Million Dosen)."),
    ("INFOVAC_TBE_AGE_2024", "tbe", "Impfempfehlungen gegen Zeckenenzephalitis (FSME)", "Das Bundesamt für Gesundheit (BAG) hat im Jahr 2024", "beobachtet wurden."),
    # --- Influenza
    ("INFOVAC_FLU_DISEASE", "flu", "Grippe", "In der Schweiz führt die Grippe jährlich", "mehreren Hundert Todesfällen."),
    ("INFOVAC_FLU_VACCINE", "flu", "Grippeimpfung", "Grippeimpfstoffe enthalten die Oberflächenproteine", "keine Aluminiumsalze."),
    ("INFOVAC_FLU_YEARLY", "flu", "Grippeimpfung", "Um wirksam zu bleiben, muss die Impfung jedes Jahr", "nicht verändern."),
    ("INFOVAC_FLU_INACTIVATED", "flu", "Bekannte Nebenwirkungen des Grippeimpfstoffs", "Alle gegenwärtig in der Schweiz verwendeten Grippeimpfstoffe sind inaktiviert.", "Grippe verursachen können"),
    ("INFOVAC_FLU_HISTORY", "flu", "Bekannte Nebenwirkungen des Grippeimpfstoffs", "Ihre Auswirkungen sind bekannt:", "Impfdosen verabreicht worden."),
    ("INFOVAC_FLU_SIDE", "flu", "Bekannte Nebenwirkungen des Grippeimpfstoffs", "Die häufigste Nebenwirkung ist eine leichte lokale Reaktion", "grippeähnliche Symptome auf."),
    ("INFOVAC_FLU_SIDE_RARE", "flu", "Bekannte Nebenwirkungen des Grippeimpfstoffs", "Schwere allergische Reaktionen wie Angioödem", "ebenfalls sehr selten."),
    # --- COVID-19
    ("INFOVAC_COVID_DISEASE", "covid", "COVID-19", "COVID-19 ist eine Krankheit, die durch das Coronavirus SARS-CoV-2 verursacht wird.", "verursacht wird."),
    ("INFOVAC_COVID_PNEUMONIA", "covid", "COVID-19", "Ebenfalls möglich sind Komplikationen", "Lungenentzündung."),
    ("INFOVAC_COVID_GOAL", "covid", "Impfempfehlungen gegen COVID-19", "Ziel der Impfung ist es,", "zu reduzieren oder zu verhindern."),
    ("INFOVAC_COVID_VACCINE", "covid", "Impfstoffe gegen COVID-19", "sie sind Boten-RNA-Impfstoffe", "(Liposomen), wirken."),
    ("INFOVAC_COVID_VARIANT", "covid", "Wirksamkeit des Impfstoffs gegen COVID-19", "Die Wirksamkeit der Impfung bezüglich Hospitalisation ist demnach", "jener der Infektion übereinstimmt."),
    ("INFOVAC_COVID_SIDE", "covid", "Nebenwirkungen der Impfstoffe gegen COVID-19", "In den Tagen nach der Impfung können gewisse Nebenwirkungen", "Fiebergefühl oder Fieber."),
    ("INFOVAC_COVID_SIDE_RARE", "covid", "Nebenwirkungen der Impfstoffe gegen COVID-19", "Nach der Auffrischimpfung wurden Fälle von Nesselfieber gemeldet.", "(für den Impfstoff von Pfizer/BioNTech)."),
    # --- Herpes zoster
    ("INFOVAC_ZOSTER_DISEASE", "zoster", "Gürtelrose (Herpes zoster)", "ist die Folge der Reaktivierung des Varizella-Zoster-Virus (VZV).", "an einer Gürtelrose leidet."),
    ("INFOVAC_ZOSTER_AGE", "zoster", "Gürtelrose (Herpes zoster)", "Die Reaktivierung des Virus tritt häufiger bei älteren Personen", "ebenfalls zu."),
    ("INFOVAC_ZOSTER_COMPLICATIONS", "zoster", "Gürtelrose (Herpes zoster)", "Ausserdem können noch Wochen oder Monate nach einer Gürtelrose", "(postherpetische Neuralgie)."),
    ("INFOVAC_ZOSTER_HOW", "zoster", "Impfstoff gegen Gürtelrose", "Schutz gegen Gürtelrose muss die durch die Windpocken induzierte Immunität", "reaktiviert werden."),
    ("INFOVAC_ZOSTER_VACCINE", "zoster", "Impfstoff gegen Gürtelrose", "der aus einer Untereinheit des Virus (Glykoprotein gE)", "in der Schweiz verfügbar ist."),
    ("INFOVAC_ZOSTER_LIVE_GONE", "zoster", "Impfstoff gegen Gürtelrose", "der frühere Lebendimpfstoff", "nicht mehr verfügbar"),
    ("INFOVAC_ZOSTER_SIDE", "zoster", "Bekannte Nebenwirkungen des Gürtelrose-Impfstoffs", "Die Reaktogenität ist jedoch höher", "Fieber (17%)."),
    # --- Diphtheria and tetanus
    ("INFOVAC_DIPH_DISEASE", "diph", "Diphtherie", "Die Krankheit beginnt mit einer einfachen Angina", "trotz Behandlung tödlich."),
    ("INFOVAC_DIPH_VACCINE", "diph", "Impfung gegen Diphtherie", "Der Diphtherie-Impfstoff enthält inaktiviertes Diphtherietoxin (Toxoid).", "Aluminiumsalz verstärkt."),
    ("INFOVAC_DIPH_BOOSTERS", "diph", "Impfung gegen Diphtherie", "Der Schutz hält nicht sehr lange an.", "Auffrischimpfungen erforderlich."),
    ("INFOVAC_DIPH_HISTORY", "diph", "Diphtherie", "Dank der Impfung sind die Fälle von Diphtherie", "selten geworden."),
    ("INFOVAC_DIPH_SIDE", "diph", "Bekannte Nebenwirkungen der Diphtherie-Impfung", "Die Impfung führt bei etwa 5 bis 15% der Geimpften", "folgenlos wieder ab."),
    ("INFOVAC_DIPH_SIDE_RARE", "diph", "Bekannte Nebenwirkungen der Diphtherie-Impfung", "Sehr selten kommt es bei Personen mit entsprechender Veranlagung", "1 auf 1 Million Impfungen)."),
    ("INFOVAC_TET_DISEASE", "tet", "Tetanus", "kommen überall vor, insbesondere in der Erde", "Starrkrampf-Erkrankung führen."),
    ("INFOVAC_TET_VACCINE", "tet", "Impfung gegen Tetanus", "Der Tetanus-Impfstoff enthält das inaktivierte Toxin", "Aluminiumsalz unterstützt."),
    ("INFOVAC_TET_COMBINED", "tet", "Impfung gegen Tetanus", "Der Impfstoff gegen Tetanus ist nur in Kombination", "Keuchhusten erhältlich."),
    ("INFOVAC_TET_HISTORY", "tet", "Tetanus", "In der Schweiz zählt man nur noch 0 bis 2 Fälle jährlich", "nicht geimpften Kindern."),
    # --- Pertussis
    ("INFOVAC_PERT_DISEASE", "pert", "Keuchhusten (Pertussis)", "ist eine durch das Bakterium Bordetella pertussis verursachte Infektionskrankheit.", "Nahrung einher."),
    ("INFOVAC_PERT_INFANTS", "pert", "Keuchhusten (Pertussis)", "Vor allem bei Neugeborenen oder Säuglingen", "Atempausen entstehen."),
    ("INFOVAC_PERT_VACCINE", "pert", "Impfung gegen Keuchhusten", "Der Impfstoff gegen Keuchhusten enthält einige (2–3) Oberflächenproteine", "Aluminiumsalz verstärkt."),
    ("INFOVAC_PERT_COMBINED", "pert", "Impfung gegen Keuchhusten", "In der Schweiz ist kein Impfstoff erhältlich, der nur vor Keuchhusten schützt.", "nur vor Keuchhusten schützt."),
    ("INFOVAC_PERT_ADULT_COMBINED", "pert", "Bekannte Nebenwirkungen des Keuchhusten-Impfstoffs", "Für Jugendliche und Erwachsene ist der Impfstoff gegen Keuchhusten", "eventuell Kinderlähmung kombiniert."),
    ("INFOVAC_PERT_FAMILY", "pert", "Keuchhusten (Pertussis)", "Ein Baby, das seine zwei Impfdosen noch nicht erhalten hat", "angesteckt werden."),
    ("INFOVAC_PERT_NOT_LIFELONG", "pert", "Schutzgrad der Impfung gegen Keuchhusten", "Weder die Impfung noch die natürliche Infektion", "bis ins Erwachsenenalter empfohlen."),
    ("INFOVAC_PERT_HISTORY", "pert", "Keuchhusten (Pertussis)", "Obwohl die Fälle von Keuchhusten in der Schweiz", "weiterhin hoch."),
    ("INFOVAC_PERT_SIDE", "pert", "Bekannte Nebenwirkungen des Keuchhusten-Impfstoffs", "Die Impfung führt bei etwa 5 bis 15% der Geimpften zu vorübergehenden Reaktionen", "vor allem bei älteren Kindern und bei Erwachsenen."),
    ("INFOVAC_PERT_SIDE_RARE", "pert", "Bekannte Nebenwirkungen des Keuchhusten-Impfstoffs", "Sehr selten kommt es bei Personen mit entsprechender Veranlagung", "1 von 1 Million Menschen auf)."),
    # --- Pneumococcal
    ("INFOVAC_PNEUMO_TYPES", "pneumo", "Pneumokokken", "über die bereits gefährlicheren Lungenentzündungen", "Blutvergiftung."),
    ("INFOVAC_PNEUMO_DISEASE", "pneumo", "Pneumokokken", "Die Pneumokokkenerkrankungen sind auch gefährlich für Personen mit chronischen Krankheiten", "usw.)."),
    ("INFOVAC_PNEUMO_VACCINE", "pneumo", "Pneumokokken-Impfstoff", "Der Pneumokokken-Impfstoff enthält ein Polysaccharid", "Aluminiumsalz unterstützt."),
    ("INFOVAC_PNEUMO_SEROTYPES", "pneumo", "Pneumokokken-Impfstoff", "Diese PCV Dosis wird zur Erweiterung der Serotypenabdeckung", "Auffrischimpfung empfohlen."),
    ("INFOVAC_PNEUMO_HISTORY", "pneumo", "Pneumokokken", "Seit das Meningitis-Risiko bei Säuglingen", "Kindern unter 5 Jahren."),
    ("INFOVAC_PNEUMO_SIDE", "pneumo", "Bekannte Nebenwirkungen des Pneumokokken-Impfstoffs", "Er ist generell gut verträglich.", "Schwellung, Schmerzen und Rötung beschrieben."),
    ("INFOVAC_PNEUMO_SIDE_RARE", "pneumo", "Bekannte Nebenwirkungen des Pneumokokken-Impfstoffs", "Schwere Nebenwirkungen nach der Pneumokokken-Impfung", "1 auf 1 Million)."),
    # --- Meningococcal
    ("INFOVAC_MEN_DISEASE", "men", "Meningokokken", "Es gibt fünf hauptsächlich für Infektionen verantwortliche Gruppen", "Versagen mehrerer Organe kommen."),
    ("INFOVAC_MEN_VACCINE", "men", "Impfungen gegen Meningokokken", "Die Impfstoffe gegen Meningokokken sind inaktivierte Impfstoffe", "Meningokokenstämme."),
    ("INFOVAC_MEN_HISTORY", "men", "Meningokokken", "Ihre Häufigkeit war in der Schweiz zwischen 2001 und 2020", "deutlich rückläufig."),
    ("INFOVAC_MEN_B_SHARE", "men", "Meningokokken", "Zwischen 2011 und 2020 waren 40% dieser Fälle", "auf Meningokokken B"),
    ("INFOVAC_MEN_SINCE_2024", "men", "Impfungen gegen Meningokokken", "Seit Januar 2024 gilt folgende Impfempfehlung", "gegen Meningokokken:"),
    ("INFOVAC_MEN_ACWY_CONJ", "men", "Bekannte Nebenwirkungen des Meningokokken-Impfstoffs", "Konjugat-Impfstoffe (Vierfachimpfstoffe", "A,C,W,Y)"),
    ("INFOVAC_MEN_ACWY_SIDE", "men", "Bekannte Nebenwirkungen des Meningokokken-Impfstoffs", "Jugendliche klagen häufig über Muskel- oder Kopfschmerzen", "nach der Meningokokkenimpfung."),
    ("INFOVAC_MEN_ACWY_LOCAL", "men", "Bekannte Nebenwirkungen des Meningokokken-Impfstoffs", "lokale Reaktionen an der Einstichstelle wie Schwellung, Schmerzen und Rötung", "(bei 1 bis 4 von 10 Kindern)"),
    ("INFOVAC_MEN_SIDE_RARE", "men", "Bekannte Nebenwirkungen des Meningokokken-Impfstoffs", "Es wurden auch andere Probleme nach den Impfungen gemeldet.", "1 auf eine Million Impfungen)."),
    ("INFOVAC_MEN_B_SIDE", "men", "Bekannte Nebenwirkungen des Meningokokken-Impfstoffs", "Auch bei Jugendlichen und Erwachsenen kann es nach der Impfung", "Einstichstelle kommen."),
    # --- RSV
    ("INFOVAC_RSV_WINTER", "rsv", "Respiratorisches Synzytial-Virus (RSV)", "Das Respiratorische Synzytial-Virus (RSV) verursacht", "im Winterhalbjahr."),
    ("INFOVAC_RSV_DISEASE", "rsv", "Respiratorisches Synzytial-Virus (RSV)", "Bei älteren Menschen sind die Symptome der RSV-Infektion unspezifisch", "Erkrankungen der unteren Atemwege."),
    ("INFOVAC_RSV_PROTEIN", "rsv", "Impfungen gegen RSV", "enthält das Oberflächenprotein der beiden RSV-Subtypen A und B", "ohne Zusatz von Adjuvantien."),
    ("INFOVAC_RSV_ADJUVANT", "rsv", "Impfungen gegen RSV", "enthält das Protein des Subtyps RSV-A2 sowie das Adjuvans AS01E.", "sowie das Adjuvans AS01E."),
    ("INFOVAC_RSV_MRNA", "rsv", "Impfungen gegen RSV", "enthält die Einzelstrang-mRNA", "eingehüllt in Lipid-Nanopartikel."),
    ("INFOVAC_RSV_PRODUCTS", "rsv", "Impfungen gegen RSV", "Aktuell sind in der Schweiz drei Impfstoffe gegen RSV zugelassen", "Krankenversicherung vergütet."),
    ("INFOVAC_RSV_SIDE_MATERNAL", "rsv", "Bekannte Nebenwirkungen der mütterlichen Impfung gegen RSV", "Die überwiegende Mehrheit der lokalen und systemischen Reaktionen", "wieder ab."),
    ("INFOVAC_RSV_SIDE_A", "rsv", "Bekannte unerwünschte Wirkungen der RSV-Impfstoffe", "Die am häufigsten gemeldeten unerwünschten Wirkungen (>10%)", "Gliederschmerzen (10%)."),
    ("INFOVAC_RSV_SIDE_B", "rsv", "Bekannte unerwünschte Wirkungen der RSV-Impfstoffe", "waren Schmerzen (61%) und Müdigkeit (34%)", "Gelenkschmerzen (18%)."),
    ("INFOVAC_RSV_SIDE_C", "rsv", "Bekannte unerwünschte Wirkungen der RSV-Impfstoffe", "waren Schmerzen an der Einstichstelle (56%)", "Gelenkschmerzen (22%)."),
]

# Products: every Swissmedic row with one of these ATC codes. Extra rows are added by authorisation number
# when Swissmedic lists them under a broader code (Abrysvo is listed as J07BX, not J07BX05).
PRODUCT_RULES = {
    "influenza": {"atc": ["J07BB02"]},
    "covid_19": {"atc": ["J07BN01"]},
    "tbe": {"atc": ["J07BA01"]},
    "herpes_zoster": {"atc": ["J07BK03"]},
    "dt": {"atc": ["J07AM51", "J07CA01", "J07AJ52", "J07CA02"]},
    "pertussis": {"atc": ["J07AJ52", "J07CA02"]},
    "pneumococcal": {"atc": ["J07AL01", "J07AL02"]},
    "men_acwy": {"atc": ["J07AH08"]},
    "men_b": {"atc": ["J07AH09"]},
    "rsv": {"atc": ["J07BX05"], "authorisations": [69691]},
}

# Same ATC code, different use. Each exclusion names its reason; nothing else is filtered.
EXCLUDE = {
    66161: "pandemic influenza vaccine (H5N1), not a seasonal vaccine",
    66156: "pandemic influenza vaccine (H5N1), not a seasonal vaccine",
    69948: "zoonotic influenza vaccine (H5N1), not a seasonal vaccine",
    69941: "zoonotic influenza vaccine (H5N1), not a seasonal vaccine",
    638: "infant formulation (DTPa-IPV, full antigen dose), not a booster for adolescents or adults",
    612: "infant formulation (DTPa-IPV, full antigen dose), not a booster for adolescents or adults",
}

# Vaccine type per ATC code; RSV products differ within one code, so they are set per authorisation.
TYPE_BY_ATC = {
    "J07BB02": "inactivated_split_or_subunit",
    "J07BN01": "mrna",
    "J07BA01": "inactivated_whole_virus",
    "J07BK03": "subunit_adjuvanted",
    "J07AM51": "toxoid",
    "J07CA01": "toxoid_combination",
    "J07AJ52": "toxoid_combination",
    "J07CA02": "toxoid_combination",
    "J07AL01": "polysaccharide",
    "J07AL02": "conjugate",
    "J07AH08": "conjugate",
    "J07AH09": "protein",
}
TYPE_BY_AUTH = {69691: "protein", 69310: "protein_adjuvanted", 69995: "mrna"}  # quotes INFOVAC_RSV_*
COMPONENTS_BY_ATC = {"J07AM51": "dT", "J07CA01": "dT-IPV", "J07AJ52": "dTpa", "J07CA02": "dTpa-IPV"}

GERMAN_MONTHS = {m: i for i, m in enumerate(
    "Januar Februar März April Mai Juni Juli August September Oktober November Dezember".split(), 1)}


def fetch(url: str, dest: Path) -> None:
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (vaccine-navigator source build)"})
    with urllib.request.urlopen(req, timeout=60) as r:
        dest.write_bytes(r.read())


def page_text(raw: str) -> str:
    """Main content of an Infovac page as plain text, whitespace collapsed (same rule as the PDF quotes)."""
    m = re.search(r"(?s)<main.*?</main>", raw)
    t = m.group(0) if m else raw
    t = re.sub(r"(?s)<(script|style|nav|footer).*?</\1>", "", t)
    t = re.sub(r"<br ?/?>|</(p|li|tr|h\d|div|td)>", "\n", t)
    t = html.unescape(re.sub(r"<[^>]+>", " ", t))
    return re.sub(r"\s+", " ", t.replace("\xa0", " ")).strip()


def updated(text: str, slug: str) -> str:
    m = re.search(r"Zuletzt aktualisiert: (\d{1,2})\. (\w+) (\d{4})", text)
    if not m:
        sys.exit(f"no 'Zuletzt aktualisiert' on {slug}")
    return date(int(m.group(3)), GERMAN_MONTHS[m.group(2)], int(m.group(1))).isoformat()


def cut(text: str, start: str, end: str, qid: str) -> str:
    i = text.find(start)
    if i < 0:
        sys.exit(f"{qid}: start marker not found: {start!r}")
    j = text.find(end, i + max(0, len(start) - len(end)))
    if j < 0:
        sys.exit(f"{qid}: end marker not found: {end!r}")
    return text[i:j + len(end)]


def infovac_sources() -> list[dict]:
    pages = {}
    for key, slug in SLUGS.items():
        path = INFOVAC_DIR / f"{slug}.html"
        if not path.exists():
            sys.exit(f"missing {path} (run with --fetch)")
        text = page_text(path.read_text(encoding="utf-8", errors="replace"))
        pages[key] = (slug, text, updated(text, slug))
    out = []
    for qid, key, section, start, end in QUOTES:
        slug, text, page_date = pages[key]
        out.append({
            "id": qid,
            "doc_id": "L01",
            "document": "Infovac: Impfstoffe nach Krankheiten geordnet",
            "publisher": "Infovac (Centre de Vaccinologie, Universität Genf)",
            "version": f"Zuletzt aktualisiert {page_date}",
            "date": page_date,
            "file": f"infovac/{slug}.html",
            "section": section,
            "locator": {"url": INFOVAC_BASE + slug, "retrieved": RETRIEVED},
            "quote": cut(text, start, end, qid),
            "url": INFOVAC_BASE + slug,
        })
    return out


def swissmedic_rows():
    wb = openpyxl.load_workbook(SWISSMEDIC_XLSX, read_only=True)
    ws = wb["IBP"]
    stand = None
    for i, r in enumerate(ws.iter_rows(values_only=True), 1):
        if stand is None and isinstance(r[3], str) and "Stand / État au:" in r[3]:
            d, m, y = re.search(r"(\d{2})\.(\d{2})\.(\d{4})", r[3]).groups()
            stand = f"{y}-{m}-{d}"
        if i < 10 or not isinstance(r[0], int) or not isinstance(r[8], str):
            continue
        yield i, stand, r


def products() -> tuple[dict, list[dict], list[dict]]:
    if not SWISSMEDIC_XLSX.exists():
        sys.exit(f"missing {SWISSMEDIC_XLSX} (run with --fetch)")
    by_target = {t: [] for t in PRODUCT_RULES}
    sources, excluded, as_of = [], [], None
    for row, stand, r in swissmedic_rows():
        as_of = stand
        auth, dosage, name, holder, first, atc = r[0], r[1], r[2].strip(), r[3].strip(), r[5], r[8].strip()
        targets = [t for t, rule in PRODUCT_RULES.items() if atc in rule["atc"] or auth in rule.get("authorisations", [])]
        if not targets:
            continue
        if auth in EXCLUDE:
            excluded.append({"name": name, "authorisation_number": auth, "atc": atc, "reason": EXCLUDE[auth]})
            continue
        first_iso = first.date().isoformat() if isinstance(first, datetime) else None
        sid = f"SWISSMEDIC_{auth}_{dosage}"
        sources.append({
            "id": sid,
            "doc_id": "SMC_IBP",
            "document": "Zugelassene Impfstoffe, Blutprodukte und andere immunologische Humanarzneimittel",
            "publisher": "Swissmedic",
            "version": f"Stand {stand}",
            "date": stand,
            "file": SWISSMEDIC_XLSX.name,
            "section": "IBP",
            "locator": {"file": SWISSMEDIC_XLSX.name, "sheet": "IBP", "row": row},
            "quote": f"{auth} | {name} | {holder} | {first.strftime('%d.%m.%Y') if first_iso else ''} | {atc}",
            "url": SWISSMEDIC_PAGE,
        })
        product = {
            "name": name,
            "holder": holder,
            "authorisation_number": auth,
            "first_authorised": first_iso,
            "atc": atc,
            "vaccine_type": TYPE_BY_AUTH.get(auth) or TYPE_BY_ATC[atc],
            "source": sid,
        }
        if atc in COMPONENTS_BY_ATC:
            product["components"] = COMPONENTS_BY_ATC[atc]
        for t in targets:
            if t == "pertussis" and atc not in PRODUCT_RULES["pertussis"]["atc"]:
                continue
            by_target[t].append(product)
    for t, items in by_target.items():
        if not items:
            sys.exit(f"no Swissmedic product for {t}")
        items.sort(key=lambda p: (p["name"].casefold(), p["authorisation_number"]))
    if not as_of:
        sys.exit("no 'Stand' date in the Swissmedic list")
    return by_target, sources, excluded, as_of


def main() -> None:
    if "--fetch" in sys.argv:
        INFOVAC_DIR.mkdir(parents=True, exist_ok=True)
        for slug in SLUGS.values():
            fetch(INFOVAC_BASE + slug, INFOVAC_DIR / f"{slug}.html")
        fetch(SWISSMEDIC_XLSX_URL, SWISSMEDIC_XLSX)
    web = infovac_sources()
    by_target, sm_sources, excluded, as_of = products()
    sources = web + sm_sources
    ids = [s["id"] for s in sources]
    if len(ids) != len(set(ids)):
        sys.exit("duplicate source id")
    (ROOT / "rules" / "vaccine_info_sources.json").write_text(json.dumps(sources, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    (ROOT / "rules" / "vaccine_products.json").write_text(json.dumps({
        "as_of": as_of,
        "generated_from": {"file": SWISSMEDIC_XLSX.name, "url": SWISSMEDIC_PAGE, "retrieved": RETRIEVED},
        "rules": {"atc_by_target": PRODUCT_RULES, "excluded": excluded},
        "products": by_target,
    }, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"wrote {len(web)} Infovac quotes, {len(sm_sources)} Swissmedic rows, "
          f"{sum(len(v) for v in by_target.values())} product entries ({len(excluded)} excluded)")


if __name__ == "__main__":
    main()
