import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { VaccineKey } from "../src/engine/types";
import { readBooklet } from "../src/reader";
import {
  buildRecoveredBandRow,
  findOfficialCardTableCrop,
  findOrphanLowConfRowBands,
  normalizeDateRawText,
  parseOcrBoxesToPage,
} from "../src/reader/backends/layout-parser";
import { isSafeStage2DateCandidate, isSafeStage2ProductCandidate, mergeStage2ProductText } from "../src/reader/backends/paddle";
import { classifyVaccine, vaccineEarliestYear } from "../src/reader/catalog";
import { parseSwissDate } from "../src/reader/dates";
import { normalizeExtractions } from "../src/reader/normalize";
import { analyzeStampInkPixels, computeInkFramedBox, cropRowPreviewDataUrl } from "../src/reader/preprocess";
import type { GoldenBooklet } from "./booklet-eval";

const VALID_VACCINES = new Set<VaccineKey>([
  "influenza",
  "covid_19",
  "tbe",
  "herpes_zoster",
  "herpes_zoster_live",
  "tetanus",
  "dt",
  "dt_ipv",
  "dtpa",
  "dtpa_ipv",
  "pneumo_pcv13",
  "pneumo_pcv15",
  "pneumo_pcv20",
  "pneumo_pcv21",
  "pneumo_ppv23",
  "men_acwy",
  "men_b",
  "rsv",
  "other",
  "unknown",
]);

describe("Golden booklet ground-truth files (B1-B5, B7-B11, R1-R2)", () => {
  const ids = ["B1", "B2", "B3", "B4", "B5", "B7", "B8", "B9", "B10", "B11", "R1", "R2"];

  for (const id of ids) {
    it(`${id}.json adheres to FORMATS.md v0.3 and excludes personal names/addresses`, () => {
      const filePath = path.join(process.cwd(), "tests", "booklets", `${id}.json`);
      const data = JSON.parse(fs.readFileSync(filePath, "utf8")) as GoldenBooklet;

      expect(data.booklet).toBe(id);
      expect(Object.keys(data.page1).sort()).toEqual(["allergies_raw", "birth_date", "remarks_raw"]);
      expect(data.page1.birth_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);

      const withoutFilenames = JSON.stringify({
        ...data,
        entries: data.entries.map((e) => ({ ...e, source: { ...e.source, file: "" } })),
      });
      expect(withoutFilenames).not.toMatch(
        /\b(Laura|Pierre-Alain|Margrit|Daniel|Léa|Bernasconi|Dufour|Wicki|Rueegg|Rüegg|Gysin|Bruegger|Brügger|Aebischer|Hardstrasse|Scheibenstrasse|Furkastrasse|Montelly|Wehntaler|Seefeldstrasse)\b/i,
      );

      const entryIds = new Set<string>();
      for (const entry of data.entries) {
        expect(entry.confirmed_by_pharmacist).toBe(true);
        expect(VALID_VACCINES.has(entry.vaccine)).toBe(true);
        expect(entryIds.has(entry.entry_id)).toBe(false);
        entryIds.add(entry.entry_id);

        if (entry.date_precision === "day") expect(entry.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        if (entry.date_precision === "month") expect(entry.date).toMatch(/^\d{4}-\d{2}$/);
        if (entry.date_precision === "year") expect(entry.date).toMatch(/^\d{4}$/);
      }

      for (const reviewId of data.needs_review) {
        expect(entryIds.has(reviewId)).toBe(true);
      }
    });
  }
});

describe("classifyVaccine (product text only, never heading)", () => {
  it("classifies Swiss brand names and abbreviations accurately", () => {
    expect(classifyVaccine("FSME-Immun 0,5 ml").vaccine).toBe("tbe");
    expect(classifyVaccine("FSME Immun").vaccine).toBe("tbe");
    expect(classifyVaccine("Encepur N FSME").vaccine).toBe("tbe");
    expect(classifyVaccine("Boostrix dTpa").vaccine).toBe("dtpa");
    expect(classifyVaccine("Boostrix Polio dTpa-IPV").vaccine).toBe("dtpa_ipv");
    expect(classifyVaccine("Infanrix hexa DTPa-IPV-Hib-HBV").vaccine).toBe("dtpa_ipv");
    expect(classifyVaccine("DiTePer + Polio").vaccine).toBe("dtpa_ipv");
    expect(classifyVaccine("BiTePer + Potio").vaccine).toBe("dtpa_ipv");
    expect(classifyVaccine("BTPa-ePV").vaccine).toBe("dtpa_ipv");
    expect(classifyVaccine("dTPa-dPV").vaccine).toBe("dtpa_ipv");
    expect(classifyVaccine("DiTe Polio").vaccine).toBe("dt_ipv");
    expect(classifyVaccine("Revaxis dT-IPV").vaccine).toBe("dt_ipv");
    expect(classifyVaccine("Td-pur Diphtérie-Tétanos").vaccine).toBe("dt");
    expect(classifyVaccine("Td").vaccine).toBe("dt");
    expect(classifyVaccine("rappel Tétanos (recopié)").vaccine).toBe("tetanus");
    expect(classifyVaccine("Tetanus lt. Pat").vaccine).toBe("tetanus");
    expect(classifyVaccine("Spikevax LP.8.1 lot 3008471").vaccine).toBe("covid_19");
    expect(classifyVaccine("Comirnaty LP.8.1 COVID").vaccine).toBe("covid_19");
    expect(classifyVaccine("Comimaty Ch. FE2083").vaccine).toBe("covid_19");
    expect(classifyVaccine("comirmaty Ch. FF0680").vaccine).toBe("covid_19");
    expect(classifyVaccine("biTePen + Potio").vaccine).toBe("dtpa_ipv");
    expect(classifyVaccine("Efluelda Grippe Hochdosis").vaccine).toBe("influenza");
    expect(classifyVaccine("Vaxigrip Tetra Grippe 2024/25").vaccine).toBe("influenza");
    expect(classifyVaccine("Shingrix Zona (Herpès zoster)").vaccine).toBe("herpes_zoster");
    expect(classifyVaccine("Zostavax").vaccine).toBe("herpes_zoster_live");
    expect(classifyVaccine("Pneumovax 23 Pneumokokken PPV23").vaccine).toBe("pneumo_ppv23");
    expect(classifyVaccine("Menveo Méningocoques ACWY").vaccine).toBe("men_acwy");
    expect(classifyVaccine("Menveo MenA,C,W,Y").vaccine).toBe("men_acwy");
    expect(classifyVaccine("Bexsero Méningocoques B").vaccine).toBe("men_b");
    expect(classifyVaccine("Twinrix 720/20 Hepatitis A+B").vaccine).toBe("other");
    expect(classifyVaccine("Tainis*720/20").vaccine).toBe("other");
    expect(classifyVaccine("ProQuad Measles-Mumps-Rubella-Varicella").vaccine).toBe("other");
    expect(classifyVaccine("Priorix-Tetra MMRV/RORV").vaccine).toBe("other");
    expect(classifyVaccine("Menjugate (Men C)").vaccine).toBe("other");
    expect(classifyVaccine("Encepur N Kinder FSME/MEVE").vaccine).toBe("tbe");
    expect(classifyVaccine("InfanrixTM Hexa DTPe-HepB-Ipy").vaccine).toBe("dtpa_ipv");
    expect(classifyVaccine("Infanrix DTPa-IPy").vaccine).toBe("dtpa_ipv");
    expect(classifyVaccine("Prevenar 20e").vaccine).toBe("pneumo_pcv20");
    expect(classifyVaccine("IBoostrix*").vaccine).toBe("dtpa");
    expect(classifyVaccine("Ta-pur")).toMatchObject({ vaccine: "dt", fuzzy: false });
    expect(classifyVaccine("Comirnaty xBB..s").vaccine).toBe("covid_19");
    const tetanoIt = classifyVaccine("Tetano (dichiarato)");
    expect(tetanoIt.vaccine).toBe("tetanus");
    expect(tetanoIt.fuzzy).toBe(false);
  });

  it("cautiously fuzzy-matches OCR typos on long brands and explicit DTP-polio labels", () => {
    const b4r2 = classifyVaccine("D Je Per Polo");
    expect(b4r2.vaccine).toBe("dtpa_ipv");
    expect(b4r2.matched).toBe(true);
    expect(b4r2.fuzzy).toBe(true);
    expect(b4r2.unclearReason).toBeNull();

    const b4r3 = classifyVaccine("Dite Per Polo");
    expect(b4r3.vaccine).toBe("dtpa_ipv");
    expect(b4r3.fuzzy).toBe(true);

    const b4r4 = classifyVaccine("D e Pollo");
    expect(b4r4.vaccine).toBe("dt_ipv");
    expect(b4r4.fuzzy).toBe(true);

    const shingrix = classifyVaccine("Shingrx");
    expect(shingrix.vaccine).toBe("herpes_zoster");
    expect(shingrix.fuzzy).toBe(true);

    const spikevax = classifyVaccine("Spikvax");
    expect(spikevax.vaccine).toBe("covid_19");
    expect(spikevax.fuzzy).toBe(true);
  });

  it("flags blurred/truncated or unknown products without guessing and enforces fuzzy exclusions", () => {
    const truncated = classifyVaccine("Dukor.. 2x");
    expect(truncated.vaccine).toBe("unknown");
    expect(truncated.matched).toBe(false);
    expect(truncated.unclearReason).toBeTruthy();

    expect(classifyVaccine("Dukor 2x").vaccine).toBe("unknown");
    expect(classifyVaccine("Boostrx Polo").vaccine).toBe("unknown");
    expect(classifyVaccine("Prevenar").vaccine).toBe("unknown");
    expect(classifyVaccine("T").vaccine).toBe("unknown");
    expect(classifyVaccine("nee").vaccine).toBe("unknown");
    expect(classifyVaccine(null).vaccine).toBe("unknown");

    const dt = classifyVaccine("dT");
    expect(dt.vaccine).toBe("dt");
    expect(dt.fuzzy).toBeFalsy();

    const dtpa = classifyVaccine("dTpa");
    expect(dtpa.vaccine).toBe("dtpa");
    expect(dtpa.fuzzy).toBeFalsy();

    const boostrixPolio = classifyVaccine("Boostrix Polio");
    expect(boostrixPolio.vaccine).toBe("dtpa_ipv");
    expect(boostrixPolio.fuzzy).toBeFalsy();

    const boostrix = classifyVaccine("Boostrix");
    expect(boostrix.vaccine).toBe("dtpa");
    expect(boostrix.fuzzy).toBeFalsy();
  });
});

describe("parseSwissDate (never guesses missing parts)", () => {
  it("parses exact, short, slash, month-only, and year-only Swiss dates", () => {
    const d1 = parseSwissDate("3.4.15");
    expect(d1.date).toBe("2015-04-03");
    expect(d1.date_precision).toBe("day");
    expect(d1.confidenceCap).toBe("high");
    expect(d1.issues).toEqual([]);
    expect(d1.issueCodes).toEqual([]);

    const d2 = parseSwissDate("19/1/16");
    expect(d2.date).toBe("2016-01-19");
    expect(d2.date_precision).toBe("day");
    expect(d2.confidenceCap).toBe("high");
    expect(d2.issues).toEqual([]);

    const d2Amb = parseSwissDate("3/5/16");
    expect(d2Amb.date).toBe("2016-05-03");
    expect(d2Amb.date_precision).toBe("day");
    expect(d2Amb.confidenceCap).toBe("medium");
    expect(d2Amb.issueCodes).toEqual([{ code: "date_slash_short_year" }]);

    const d3 = parseSwissDate("1977");
    expect(d3.date).toBe("1977");
    expect(d3.date_precision).toBe("year");
    expect(d3.confidenceCap).toBe("medium");

    const d4 = parseSwissDate("?.06.2013");
    expect(d4.date).toBe("2013-06");
    expect(d4.date_precision).toBe("month");
    expect(d4.confidenceCap).toBe("low");

    // Unambiguous missing-dot Swiss dates parse at high confidence
    expect(parseSwissDate("10.012023")).toMatchObject({ date: "2023-01-10", date_precision: "day", confidenceCap: "high" });
    expect(parseSwissDate("2.71990")).toMatchObject({ date: "1990-07-02", date_precision: "day", confidenceCap: "high" });
    expect(parseSwissDate("1103.2019")).toMatchObject({ date: "2019-03-11", date_precision: "day", confidenceCap: "high" });
    expect(parseSwissDate("411.2002")).toMatchObject({ date: "2002-11-04", date_precision: "day", confidenceCap: "high" });
    expect(parseSwissDate("16.0515")).toMatchObject({ date: "2015-05-16", date_precision: "day", confidenceCap: "high" });
    expect(parseSwissDate("271025")).toMatchObject({ date: "2025-10-27", date_precision: "day", confidenceCap: "high" });
    expect(parseSwissDate("3.415")).toMatchObject({ date: "2015-04-03", date_precision: "day", confidenceCap: "high" });
    expect(parseSwissDate("14.699", { birthYear: 1959 })).toMatchObject({ date: "1999-06-14", date_precision: "day", confidenceCap: "high" });

    // Ambiguous missing-dot / merged-digit strings MUST fail closed to null/low (never guess)
    expect(parseSwissDate("181.2010")).toMatchObject({ date: null, confidenceCap: "low" });
    expect(parseSwissDate("112.2002")).toMatchObject({ date: null, confidenceCap: "low" });
    expect(parseSwissDate("3.115")).toMatchObject({ date: null, confidenceCap: "low" });
    expect(normalizeDateRawText("02 Jn 1996")).toBe("02 Jn 1996");
    expect(parseSwissDate(normalizeDateRawText("02 Jn 1996"))).toMatchObject({ date: null, confidenceCap: "low" });

    const d5 = parseSwissDate("15.10.2026");
    expect(d5.date).toBe("2026-10-15");
    expect(d5.date_precision).toBe("day");
    expect(d5.confidenceCap).toBe("high");
    expect(d5.issues).toEqual([]);
    expect(d5.issueCodes).toEqual([]);
  });

  it("returns null date for unreadable or invalid dates", () => {
    const bad = parseSwissDate("31.02.2020");
    expect(bad.date).toBeNull();
    expect(bad.date_precision).toBeNull();
    expect(bad.confidenceCap).toBe("low");

    const future = parseSwissDate("20.12.2026");
    expect(future.date).toBeNull();

    // Never guess dropped digits separated by internal gaps
    expect(parseSwissDate("04.03. 0 2").date).toBeNull();
    expect(parseSwissDate("30.1 .07").date).toBeNull();
  });

  it("parses written DE/FR/IT month dates and full 4-digit space-separated stamped dates", () => {
    expect(parseSwissDate("12. MRZ. 2024")).toMatchObject({ date: "2024-03-12", date_precision: "day", confidenceCap: "high" });
    expect(parseSwissDate("02. JUNI 1996")).toMatchObject({ date: "1996-06-02", date_precision: "day", confidenceCap: "high" });
    expect(parseSwissDate("0 3. FEB. 1997")).toMatchObject({ date: "1997-02-03", date_precision: "day", confidenceCap: "high" });
    expect(parseSwissDate("11. NOV. 1996")).toMatchObject({ date: "1996-11-11", date_precision: "day", confidenceCap: "high" });
    expect(parseSwissDate("22. APR. 2021")).toMatchObject({ date: "2021-04-22", date_precision: "day", confidenceCap: "high" });
    expect(parseSwissDate("7. Mai 76", { birthYear: 1975 })).toMatchObject({ date: "1976-05-07", date_precision: "day", confidenceCap: "high" });
    expect(parseSwissDate("15 févr. 2022")).toMatchObject({ date: "2022-02-15", date_precision: "day", confidenceCap: "high" });
    expect(parseSwissDate("10 mag 2023")).toMatchObject({ date: "2023-05-10", date_precision: "day", confidenceCap: "high" });
    expect(parseSwissDate("01 02 1996")).toMatchObject({ date: "1996-02-01", date_precision: "day", confidenceCap: "high" });
    expect(normalizeDateRawText("14.04 2014")).toBe("14.04.2014");
    expect(normalizeDateRawText("10.03.2o 2s")).toBe("10.03.2o 2s");
  });
});

describe("parseOcrBoxesToPage (line-level & date safety)", () => {
  it("filters multi-word headers, does not truncate 2010.25 to year 2010, and isolates col-3 stamps", () => {
    const page = parseOcrBoxesToPage(
      [
        { text: "Datum", x0: 60, y0: 250, x1: 120, y1: 270 },
        { text: "Impfstoff / Handelsname / Ch.-B.", x0: 220, y0: 245, x1: 440, y1: 270 },
        { text: "Stempel und Unterschrift", x0: 520, y0: 245, x1: 690, y1: 268 },
        { text: "2010.25", x0: 75, y0: 475, x1: 175, y1: 505 },
        { text: "Comirnaty LP.8.1", x0: 235, y0: 468, x1: 420, y1: 498 },
        { text: "Apotheke am Viktoriaplatz", x0: 530, y0: 455, x1: 785, y1: 495 },
      ],
      1000,
      1400,
      "right",
    );

    expect(page.rows).toHaveLength(1);
    expect(page.rows[0].date_raw).toBe("2010.25");
    expect(page.rows[0].product_raw).toBe("Comirnaty LP.8.1");
    expect(page.rows[0].has_stamp).toBe(true);
    expect(page.rows[0].row_box).toEqual({ x0: 75, y0: 455, x1: 785, y1: 505 });
    expect(page.rows[0].date_box).toEqual({ x0: 75, y0: 475, x1: 175, y1: 505 });
  });

  it("synthesizes a fallback col-1 date_box when detector misses the date cell and extracts page1 birth_date_box", () => {
    const tablePage = parseOcrBoxesToPage(
      [
        { text: "Datum", x0: 60, y0: 250, x1: 120, y1: 270 },
        { text: "Impfstoff", x0: 220, y0: 250, x1: 350, y1: 270 },
        { text: "Boostrix", x0: 235, y0: 470, x1: 360, y1: 500 },
      ],
      1000,
      1400,
      "right",
    );
    expect(tablePage.rows).toHaveLength(1);
    expect(tablePage.rows[0].date_raw).toBeNull();
    expect(tablePage.rows[0].date_box).toEqual({ x0: 40, y0: 470, x1: 205, y1: 500 });

    const page1 = parseOcrBoxesToPage(
      [
        { text: "Persönliche Angaben", x0: 160, y0: 200, x1: 400, y1: 230 },
        { text: "Geburtsdatum", x0: 165, y0: 485, x1: 280, y1: 510 },
        { text: "23.011981", x0: 380, y0: 485, x1: 506, y1: 520 },
      ],
      1000,
      1400,
      "left",
    );
    expect(page1.is_page1).toBe(true);
    expect(page1.page1?.birth_date_box).toEqual({ x0: 380, y0: 485, x1: 506, y1: 520 });
  });

  it("extracts Italian (TI) booklet Page 1 fields, table headers, stamps, lotto, richiamo, and self-reported entries", () => {
    const page1It = parseOcrBoxesToPage(
      [
        { text: "Certificato di vaccinazione", x0: 150, y0: 90, x1: 520, y1: 120 },
        { text: "Dati personali", x0: 150, y0: 200, x1: 360, y1: 230 },
        { text: "Data di nascita", x0: 150, y0: 485, x1: 290, y1: 510 },
        { text: "14.03.1992", x0: 380, y0: 485, x1: 510, y1: 515 },
        { text: "Allergie", x0: 150, y0: 660, x1: 260, y1: 685 },
        { text: "Penicillina", x0: 170, y0: 710, x1: 310, y1: 735 },
        { text: "Osservazioni", x0: 150, y0: 840, x1: 310, y1: 865 },
        { text: "Test TI", x0: 170, y0: 890, x1: 260, y1: 915 },
        { text: "per via orale", x0: 270, y0: 890, x1: 420, y1: 915 },
      ],
      1000,
      1400,
      "left",
    );

    expect(page1It.is_page1).toBe(true);
    expect(page1It.page1?.birth_date_raw).toBe("14.03.1992");
    expect(page1It.page1?.allergies_raw).toBe("Penicillina");
    expect(page1It.page1?.remarks_raw).toBe("Test TI per via orale");

    const tableIt = parseOcrBoxesToPage(
      [
        { text: "Data", x0: 55, y0: 250, x1: 110, y1: 270 },
        { text: "Vaccino / Nome commerciale / Lotto", x0: 215, y0: 245, x1: 480, y1: 270 },
        { text: "Timbro e firma", x0: 530, y0: 245, x1: 710, y1: 268 },
        { text: "12.05.2024", x0: 65, y0: 470, x1: 170, y1: 498 },
        { text: "Boostrix", x0: 230, y0: 465, x1: 340, y1: 492 },
        { text: "Lotto: A21B001", x0: 230, y0: 496, x1: 370, y1: 518 },
        { text: "Richiamo", x0: 70, y0: 500, x1: 155, y1: 520 },
        { text: "Farmacia Centrale Lugano", x0: 545, y0: 465, x1: 780, y1: 505 },
        { text: "1998", x0: 70, y0: 590, x1: 125, y1: 615 },
        { text: "Tetanus secondo il paziente", x0: 230, y0: 588, x1: 470, y1: 616 },
      ],
      1000,
      1400,
      "right",
    );

    expect(tableIt.is_page1).toBe(false);
    expect(tableIt.rows).toHaveLength(2);
    expect(tableIt.rows[0].has_stamp).toBe(true);
    expect(tableIt.rows[0].stamp_box).toBeTruthy();
    expect(tableIt.rows[0].lot).toBe("A21B001");

    const normalized = normalizeExtractions([
      {
        page: {
          fileName: "B9_TI_p1-2.jpg",
          pageNumber: 1,
          side: "left",
          width: 1000,
          height: 1400,
          jpegBuffer: new Uint8Array(),
          base64: "",
        },
        raw: page1It,
      },
      {
        page: {
          fileName: "B9_TI_p1-2.jpg",
          pageNumber: 2,
          side: "right",
          width: 1000,
          height: 1400,
          jpegBuffer: new Uint8Array(),
          base64: "",
        },
        raw: tableIt,
      },
    ]);

    expect(normalized.page1).toEqual({
      birth_date: "1992-03-14",
      allergies_raw: "Penicillina",
      remarks_raw: "Test TI per via orale",
    });
    expect(normalized.entries[0].vaccine).toBe("dtpa");
    expect(normalized.entries[0].dose_label).toBe("Richiamo");
    expect(normalized.entries[0].lot).toBe("A21B001");
    expect(normalized.entries[0].has_stamp).toBe(true);
    expect(normalized.entries[1].self_reported).toBe(true);
    expect(normalized.entries[1].confidence).toBe("low");
  });

  it("parses Official Swiss Vaccination Card (BAG 311.230) with reversed columns, same-page DOB, X-grid filtering, and stacked multi-dates", () => {
    const cardBoxes = [
      { text: "Name: Muster", x0: 190, y0: 85, x1: 350, y1: 112 },
      { text: "Vorname: Max", x0: 390, y0: 85, x1: 520, y1: 112 },
      { text: "Geburtsdatum: 30.03.75", x0: 590, y0: 85, x1: 770, y1: 112 },
      { text: "Basisimpfungen", x0: 200, y0: 150, x1: 380, y1: 175 },
      { text: "Impfstoff", x0: 200, y0: 210, x1: 270, y1: 228 },
      { text: "Datum", x0: 320, y0: 230, x1: 365, y1: 248 },
      { text: "Stempel/Unterschrift", x0: 635, y0: 228, x1: 750, y1: 246 },
      { text: "BEXSERO", x0: 205, y0: 262, x1: 295, y1: 280 },
      { text: "Lot: ABX842AD", x0: 205, y0: 281, x1: 290, y1: 296 },
      { text: "16.10.75", x0: 320, y0: 260, x1: 410, y1: 282 },
      { text: "4.1.76", x0: 320, y0: 282, x1: 396, y1: 302 },
      { text: "X", x0: 445, y0: 272, x1: 465, y1: 290 },
      { text: "Dr. med. H. Baumann", x0: 645, y0: 262, x1: 760, y1: 280 },
      { text: "3098 Köniz", x0: 660, y0: 282, x1: 735, y1: 298 },
      { text: "Boostrix", x0: 205, y0: 326, x1: 290, y1: 344 },
      { text: "12. MRZ. 2024 X X", x0: 320, y0: 326, x1: 490, y1: 348 },
      { text: "Dr. med. P. Moser", x0: 645, y0: 326, x1: 760, y1: 344 },
      { text: "3008 Bern", x0: 660, y0: 346, x1: 735, y1: 360 },
      { text: "Wichtige Angaben:", x0: 200, y0: 1050, x1: 360, y1: 1072 },
      { text: "Datum der Varizellendiagnose:", x0: 200, y0: 1200, x1: 400, y1: 1222 },
    ];

    expect(findOfficialCardTableCrop(cardBoxes, 1000, 1400, "single")).not.toBeNull();
    expect(findOfficialCardTableCrop(cardBoxes, 1000, 1400, "left")).toBeNull();

    const parsed = parseOcrBoxesToPage(cardBoxes, 1000, 1400, "single");
    expect(parsed.page1?.birth_date_raw).toBe("30.03.75");
    expect(parsed.rows).toHaveLength(3);
    expect(parsed.rows[0].date_raw).toBe("16.10.75");
    expect(parsed.rows[1].date_raw).toBe("4.1.76");
    expect(parsed.rows[2].date_raw).toBe("12. MRZ. 2024");
    expect(parsed.rows[2].date_box!.x1).toBeLessThan(480);

    const normalized = normalizeExtractions([
      {
        page: {
          fileName: "R2_Test_p1.jpg",
          pageNumber: 1,
          side: "single",
          width: 1000,
          height: 1400,
          jpegBuffer: new Uint8Array(),
          base64: "",
        },
        raw: parsed,
      },
    ]);

    expect(normalized.page1?.birth_date).toBe("1975-03-30");
    expect(normalized.entries).toHaveLength(3);
    expect(normalized.entries[0]).toMatchObject({
      entry_id: "R2-p1-r1",
      vaccine: "men_b",
      date: "1975-10-16",
      has_stamp: true,
      confirmed_by_pharmacist: false,
    });
    expect(normalized.entries[1]).toMatchObject({
      entry_id: "R2-p1-r2",
      vaccine: "men_b",
      date: "1976-01-04",
      has_stamp: true,
    });
    expect(normalized.entries[2]).toMatchObject({
      entry_id: "R2-p1-r3",
      vaccine: "dtpa",
      date: "2024-03-12",
      has_stamp: true,
    });
  });
});

describe("analyzeStampInkPixels (stamp-column ink fallback)", () => {
  const W = 120;
  const H = 80;

  function makeWarmPaperBuffer(): Uint8Array {
    const buf = new Uint8Array(W * H * 3);
    for (let i = 0; i < W * H; i++) {
      buf[i * 3] = 240;
      buf[i * 3 + 1] = 234;
      buf[i * 3 + 2] = 216;
    }
    return buf;
  }

  it("rejects blank warm paper, dark lighting shadows, and compact neutral pen signatures", () => {
    const box = { x0: 0, y0: 0, x1: W, y1: H };

    // Blank warm paper
    const blank = makeWarmPaperBuffer();
    expect(analyzeStampInkPixels(blank, W, H, 3, box).hasStampInk).toBe(false);

    // Horizontal dark shadow gradient across paper (grey luminance drop, zero chroma shift)
    const shadow = makeWarmPaperBuffer();
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const drop = Math.round((x / W) * 90);
        const idx = (y * W + x) * 3;
        shadow[idx] -= drop;
        shadow[idx + 1] -= drop;
        shadow[idx + 2] -= drop;
      }
    }
    expect(analyzeStampInkPixels(shadow, W, H, 3, box).hasStampInk).toBe(false);

    // Compact neutral-dark pen signature in center
    const sig = makeWarmPaperBuffer();
    for (let y = 32; y < 48; y++) {
      for (let x = 42; x < 78; x++) {
        if ((x + y) % 5 === 0) {
          const idx = (y * W + x) * 3;
          sig[idx] = 50;
          sig[idx + 1] = 50;
          sig[idx + 2] = 52;
        }
      }
    }
    expect(analyzeStampInkPixels(sig, W, H, 3, box).hasStampInk).toBe(false);
  });

  it("detects wide colored rubber stamps across the stamp box", () => {
    const box = { x0: 0, y0: 0, x1: W, y1: H };
    const stamp = makeWarmPaperBuffer();

    // Rectangular 3px stamp border + three dashed colored ink text bands (~20% coverage, keeps 75th pct paper clean)
    for (let y = 8; y < 72; y++) {
      for (let x = 8; x < 112; x++) {
        const isBorder = x < 11 || x >= 109 || y < 11 || y >= 69;
        const isTextBand =
          ((y >= 20 && y < 26) || (y >= 36 && y < 42) || (y >= 52 && y < 58)) &&
          x >= 18 &&
          x < 102 &&
          x % 6 >= 2;
        if (isBorder || isTextBand) {
          const idx = (y * W + x) * 3;
          stamp[idx] = 105;
          stamp[idx + 1] = 85;
          stamp[idx + 2] = 165;
        }
      }
    }

    const res = analyzeStampInkPixels(stamp, W, H, 3, box);
    expect(res.hasStampInk).toBe(true);
    expect(res.chromaRatio).toBeGreaterThanOrEqual(0.08);
    expect(res.spanX).toBeGreaterThanOrEqual(0.5);
    expect(res.spanY).toBeGreaterThanOrEqual(0.45);
  });

  it("tightens ink bounding boxes around foreground glyphs without leaving the search box", () => {
    const W = 180;
    const H = 90;
    const img = new Uint8Array(W * H * 3);
    for (let i = 0; i < img.length; i += 3) {
      img[i] = 246;
      img[i + 1] = 240;
      img[i + 2] = 225;
    }

    const searchBox = { x: 20, y: 15, width: 140, height: 60 };
    for (let y = 33; y < 55; y++) {
      for (let x = 40; x < 140; x++) {
        if ((x - 40) % 10 < 4) {
          const idx = (y * W + x) * 3;
          img[idx] = 45;
          img[idx + 1] = 45;
          img[idx + 2] = 55;
        }
      }
    }

    const framed = computeInkFramedBox(img, W, H, 3, searchBox);
    expect(framed.height).toBeLessThan(42);
    expect(framed.y).toBeLessThanOrEqual(33);
    expect(framed.y + framed.height).toBeGreaterThanOrEqual(55);
    expect(framed.x).toBeGreaterThanOrEqual(searchBox.x);
    expect(framed.x + framed.width).toBeLessThanOrEqual(searchBox.x + searchBox.width);

    // Clamps strictly to searchBox even when dark pixels touch all edges
    const edgeBox = { x: 10, y: 10, width: 100, height: 40 };
    for (let y = 10; y < 50; y++) {
      for (let x = 10; x < 110; x++) {
        const idx = (y * W + x) * 3;
        img[idx] = 35;
        img[idx + 1] = 35;
        img[idx + 2] = 35;
      }
    }
    const clamped = computeInkFramedBox(img, W, H, 3, edgeBox);
    expect(clamped.x).toBeGreaterThanOrEqual(edgeBox.x);
    expect(clamped.y).toBeGreaterThanOrEqual(edgeBox.y);
    expect(clamped.x + clamped.width).toBeLessThanOrEqual(edgeBox.x + edgeBox.width);
    expect(clamped.y + clamped.height).toBeLessThanOrEqual(edgeBox.y + edgeBox.height);

    // Blank patch returns searchBox unchanged
    const blank = new Uint8Array(W * H * 3).fill(244);
    expect(computeInkFramedBox(blank, W, H, 3, searchBox)).toEqual(searchBox);
  });
});

describe("Stage 2 candidate safety guards & row crop previews", () => {
  it("never overrides ? placeholders, 4-digit year prefixes with 2-digit truncation, conflicting years, or .. products", () => {
    // Preserve ? day uncertainty at month precision even if Stage 2 prints a digit
    const qRes = isSafeStage2DateCandidate("?.0g 2o13", "7.06.2013", 0.96);
    expect(qRes.accepted).toBe(true);
    expect(qRes.dateRaw).toBe("?.06.2013");

    // Reject 2-digit truncation over 4-digit year prefix (including OCR 'o'/'s' in year)
    expect(isSafeStage2DateCandidate("03.11.202", "03.11.20", 0.96).accepted).toBe(false);
    expect(isSafeStage2DateCandidate("10.03.2o 2s", "10.03.20", 0.96).accepted).toBe(false);
    expect(isSafeStage2DateCandidate("03.11.202", "03.11.2025", 0.98)).toEqual({
      accepted: true,
      dateRaw: "03.11.2025",
    });

    // Reject silently dropping a digit from a 3+ digit day+month prefix before a 4-digit year
    expect(isSafeStage2DateCandidate("411.2002", "4.1.2002", 0.96).accepted).toBe(false);
    expect(isSafeStage2DateCandidate("411.2002", "4.11.2002", 0.96)).toEqual({
      accepted: true,
      dateRaw: "4.11.2002",
    });

    // Reject conflicting 2-digit year and low confidence
    expect(isSafeStage2DateCandidate("86.81", "8.6.87", 0.90).accepted).toBe(false);
    expect(isSafeStage2DateCandidate("20.8.a2", "20.8.92", 0.83).accepted).toBe(false);

    // Reject overriding truncated product labels
    expect(isSafeStage2ProductCandidate("Dukor.. 2x", "Dukoral 2x", 0.95)).toBe(false);
    expect(isSafeStage2ProductCandidate("nee", "Encepur", 0.99)).toBe(true);
    // Fuzzy Stage-1 matches are only replaced by exact non-fuzzy Stage-2 matches
    expect(isSafeStage2ProductCandidate("D Je Per Polo", "Dite Per Polo", 0.95)).toBe(false);
    expect(isSafeStage2ProductCandidate("D Je Per Polo", "DiTe Per Polio", 0.95)).toBe(true);
  });

  it("crops in-memory JPEG data URL row previews around row_box", async () => {
    const sharpMod = await import("sharp");
    const sharp = sharpMod.default;
    const sampleJpeg = await sharp({
      create: { width: 200, height: 120, channels: 3, background: { r: 245, g: 240, b: 220 } },
    })
      .jpeg()
      .toBuffer();

    const dataUrl = await cropRowPreviewDataUrl(
      {
        fileName: "B1_Meier_p3-4.jpg",
        pageNumber: 4,
        side: "right",
        width: 200,
        height: 120,
        jpegBuffer: new Uint8Array(sampleJpeg),
        base64: sampleJpeg.toString("base64"),
      },
      { x0: 20, y0: 30, x1: 160, y1: 70 },
    );

    expect(dataUrl.startsWith("data:image/jpeg;base64,")).toBe(true);
  });
});

describe("normalizeExtractions & privacy guardrails", () => {
  it("always sets confirmed_by_pharmacist=false, flags self-reported/no-stamp, and uses product over heading", () => {
    const { page1, entries } = normalizeExtractions([
      {
        page: {
          fileName: "B3_Zbinden_p1-2.jpg",
          pageNumber: 1,
          side: "left",
          width: 900,
          height: 1200,
          jpegBuffer: new Uint8Array(),
          base64: "",
        },
        raw: {
          is_page1: true,
          page1: { birth_date_raw: "11.06.1948", allergies_raw: "Penicillin?", remarks_raw: null },
          page_heading_raw: null,
          rows: [],
        },
      },
      {
        page: {
          fileName: "B2_Rochat_p3-4.jpg",
          pageNumber: 3,
          side: "left",
          width: 900,
          height: 1200,
          jpegBuffer: new Uint8Array(),
          base64: "",
        },
        raw: {
          is_page1: false,
          page_heading_raw: "Grippe saisonnière (influenza)",
          rows: [
            {
              row: 3,
              date_raw: "03.11.2025",
              product_raw: "Spikevax LP.8.1 lot 3008471",
              has_stamp: true,
            },
          ],
        },
      },
      {
        page: {
          fileName: "B3_Zbinden_p1-2.jpg",
          pageNumber: 2,
          side: "right",
          width: 900,
          height: 1200,
          jpegBuffer: new Uint8Array(),
          base64: "",
        },
        raw: {
          is_page1: false,
          page_heading_raw: "Diphtherie · Tetanus",
          rows: [
            {
              row: 1,
              date_raw: "1968",
              product_raw: "Tetanus lt. Pat",
              has_stamp: false,
              has_signature: false,
            },
          ],
        },
      },
    ]);

    expect(page1).toEqual({ birth_date: "1948-06-11", allergies_raw: "Penicillin?", remarks_raw: null });
    expect(entries).toHaveLength(2);
    expect(entries[0].vaccine).toBe("covid_19"); // Spikevax overrides Flu heading!
    expect(entries[0].lot).toBe("3008471");
    expect(entries[0].confirmed_by_pharmacist).toBe(false);

    expect(entries[1].vaccine).toBe("tetanus");
    expect(entries[1].date).toBe("1968");
    expect(entries[1].date_precision).toBe("year");
    expect(entries[1].self_reported).toBe(true);
    expect(entries[1].has_stamp).toBe(false);
    expect(entries[1].confidence).toBe("low");
    expect(entries[1].confirmed_by_pharmacist).toBe(false);
  });

  it("treats recopié/copié/übertragen as normal documented entries, while flagging lt. Pat / laut Patient / dichiarato as self_reported", () => {
    const { entries } = normalizeExtractions([
      {
        page: {
          fileName: "B2_Rochat_p1-2.jpg",
          pageNumber: 2,
          side: "right",
          width: 900,
          height: 1200,
          jpegBuffer: new Uint8Array(),
          base64: "",
        },
        raw: {
          is_page1: false,
          page_heading_raw: null,
          rows: [
            { row: 1, date_raw: "1977", product_raw: "rappel Tétanos (recopié)", has_stamp: true },
            { row: 2, date_raw: "12.05.1990", product_raw: "Td copié", has_stamp: true },
            { row: 3, date_raw: "14.06.1995", product_raw: "Td übertragen", has_stamp: true },
            { row: 4, date_raw: "1968", product_raw: "Tetanus lt. Pat", has_stamp: false },
            { row: 5, date_raw: "1972", product_raw: "Tetanus laut Patient", has_stamp: false },
            { row: 6, date_raw: "1966", product_raw: "Tetano (dichiarato)", has_stamp: false },
            { row: 7, date_raw: "1970", product_raw: "Tétanos selon le patient", has_stamp: false },
            { row: 8, date_raw: "1968", product_raw: "Tetanus et. Pat", has_stamp: false },
          ],
        },
      },
    ]);

    expect(entries[0]).toMatchObject({ self_reported: false, date: "1977", date_precision: "year", confidence: "medium" });
    expect(entries[0].issue_codes).toEqual([{ code: "date_year_only" }]);
    expect(entries[1]).toMatchObject({ self_reported: false, confidence: "high", issues: [] });
    expect(entries[2]).toMatchObject({ self_reported: false, confidence: "high", issues: [] });

    for (const idx of [3, 4, 5, 6, 7]) {
      expect(entries[idx].self_reported).toBe(true);
      expect(entries[idx].confidence).toBe("low");
      expect(entries[idx].issue_codes).toContainEqual({ code: "self_reported" });
    }
  });

  it("caps confidence at medium and adds a verification issue when a product matches fuzzily", () => {
    const { entries } = normalizeExtractions([
      {
        page: {
          fileName: "B4_Widmer_p1-2.jpg",
          pageNumber: 2,
          side: "right",
          width: 900,
          height: 1200,
          jpegBuffer: new Uint8Array(),
          base64: "",
        },
        raw: {
          is_page1: false,
          page_heading_raw: null,
          rows: [
            {
              row: 2,
              date_raw: "15.05.1981",
              product_raw: "D Je Per Polo",
              has_stamp: true,
              has_signature: true,
            },
          ],
        },
      },
    ]);

    expect(entries).toHaveLength(1);
    expect(entries[0].vaccine).toBe("dtpa_ipv");
    expect(entries[0].confidence).toBe("medium");
    expect(entries[0].issues).toContain("fuzzy-matched product from OCR — please verify");
    expect(entries[0].issue_codes).toContainEqual({ code: "product_fuzzy" });
    expect(entries[0].confirmed_by_pharmacist).toBe(false);
  });

  it("gives every issue a stable code, in the same order as the English text", () => {
    const page = {
      fileName: "B3_Rossi_p1-2.jpg",
      pageNumber: 2,
      side: "right" as const,
      width: 900,
      height: 1200,
      jpegBuffer: new Uint8Array(),
      base64: "",
    };
    const { entries } = normalizeExtractions([
      {
        page,
        raw: {
          is_page1: false,
          page_heading_raw: null,
          rows: [
            { row: 1, date_raw: "?.06.2013", product_raw: "Boos…", has_stamp: false, has_signature: true },
            { row: 2, date_raw: "12.03.2019", product_raw: "Boostrix", has_stamp: true, is_unclear: true, unclear_reason: "Etikett abgeschnitten" },
            { row: 3, date_raw: "", product_raw: "Boostrix", has_stamp: true, is_unclear: true, unclear_reason: "Missing date" },
            { row: 4, date_raw: "", product_raw: "Boostrix", has_stamp: true, is_unclear: true },
          ],
        },
      },
    ]);

    // Unclear day and clipped label: no guess, low confidence, and coded issues for review.
    expect(entries[0].date).toBe("2013-06");
    expect(entries[0].vaccine).toBe("unknown");
    expect(entries[0].confidence).toBe("low");
    expect(entries[0].issue_codes).toEqual([
      { code: "date_day_missing" },
      { code: "product_truncated" },
      { code: "stamp_signature_only" },
    ]);
    expect(entries[0].issues).toEqual([
      "unreadable or missing day in date",
      "blurred or truncated product text",
      "no official stamp (signature only)",
    ]);

    // The reader's own note is kept verbatim as a parameter.
    expect(entries[1].confidence).toBe("low");
    expect(entries[1].issue_codes).toEqual([{ code: "marked_unclear", params: { reason: "Etikett abgeschnitten" } }]);
    expect(entries[1].issues).toEqual(["Etikett abgeschnitten"]);

    // A note that repeats a known issue is not listed twice.
    expect(entries[2].issue_codes).toEqual([{ code: "date_missing" }]);
    expect(entries[2].confidence).toBe("low");

    expect(entries[3].date).toBeNull();
    expect(entries[3].issue_codes).toEqual([{ code: "date_missing" }, { code: "marked_unclear" }]);
    expect(entries[3].issues).toEqual(["missing date", "marked unclear by reader"]);
  });

  it("preserves Stage-1 self-reported disclaimers on Stage-2 product updates, classifies clipped DTPa-lP, and flags impossible modern-vaccine years", () => {
    expect(mergeStage2ProductText("Tetan (dichiarato", "Tetano")).toBe("Tetano (dichiarato)");
    expect(mergeStage2ProductText("Tetanus et. Pat", "Tetanus")).toBe("Tetanus et. Pat");
    expect(mergeStage2ProductText("Tetano (dichiarato)", "Tetano (dichiarato)")).toBe("Tetano (dichiarato)");
    expect(mergeStage2ProductText("Boostrx", "Boostrix")).toBe("Boostrix");

    expect(classifyVaccine("DTPa-lP InfanrixTM")).toMatchObject({ vaccine: "dtpa_ipv", matched: true, fuzzy: false });
    expect(classifyVaccine("DTPa")).toMatchObject({ vaccine: "dtpa", matched: true, fuzzy: false });

    expect(vaccineEarliestYear("covid_19")).toBe(2020);
    expect(vaccineEarliestYear("herpes_zoster")).toBe(2017);
    expect(vaccineEarliestYear("rsv")).toBe(2023);
    expect(vaccineEarliestYear("tetanus")).toBeNull();

    const page = {
      fileName: "B8_Dufour_p2.jpg",
      pageNumber: 2,
      side: "single" as const,
      width: 928,
      height: 1497,
      jpegBuffer: new Uint8Array(),
      base64: "",
    };
    const { entries } = normalizeExtractions([
      {
        page,
        raw: {
          is_page1: false,
          page_heading_raw: null,
          rows: [
            { row: 1, date_raw: "10.03.2002", product_raw: "Shingrix*", has_stamp: true },
            { row: 2, date_raw: "10.03.2025", product_raw: "Shingrix*", has_stamp: true },
            { row: 3, date_raw: "01.05.2015", product_raw: "Comirnaty", has_stamp: true },
          ],
        },
      },
    ]);
    expect(entries[0].confidence).toBe("low");
    expect(entries[0].issue_codes).toEqual([{ code: "date_out_of_range" }]);
    expect(entries[1].confidence).toBe("high");
    expect(entries[1].issue_codes).toEqual([]);
    expect(entries[2].confidence).toBe("low");
    expect(entries[2].issue_codes).toEqual([{ code: "date_out_of_range" }]);
  });

  it("recovers or flags orphan low-confidence row bands between detected rows without creating speck false positives", () => {
    const existingRows = [
      {
        row: 1,
        date_raw: "09.04.2021",
        product_raw: "Infanrix hexa",
        has_stamp: true,
        product_box: { x0: 210, y0: 660, x1: 370, y1: 695 },
        date_box: { x0: 390, y0: 662, x1: 495, y1: 692 },
        stamp_box: { x0: 760, y0: 655, x1: 930, y1: 700 },
        row_box: { x0: 210, y0: 655, x1: 930, y1: 700 },
      },
      {
        row: 2,
        date_raw: "09.04.2021",
        product_raw: "Priorix-Tetra",
        has_stamp: true,
        product_box: { x0: 210, y0: 790, x1: 370, y1: 825 },
        date_box: { x0: 390, y0: 792, x1: 495, y1: 822 },
        stamp_box: { x0: 760, y0: 785, x1: 930, y1: 830 },
        row_box: { x0: 210, y0: 785, x1: 930, y1: 830 },
      },
    ];
    const tableCrop = { x0: 190, y0: 340, x1: 960, y1: 1220 };

    // Stray 1-char specks and stamp-column-only smudges between rows must be ignored.
    expect(
      findOrphanLowConfRowBands(
        [
          { text: "I", x0: 350, y0: 730, x1: 370, y1: 760 },
          { text: "Dr med", x0: 760, y0: 730, x1: 860, y1: 758 },
          { text: "Bern", x0: 870, y0: 732, x1: 940, y1: 758 },
        ],
        existingRows,
        1200,
        1600,
        tableCrop,
      ),
    ).toEqual([]);

    // A creased row detected below minimumConfidence between row 1 and row 2 is captured as an orphan band.
    const bands = findOrphanLowConfRowBands(
      [
        { text: "Pre ear", x0: 245, y0: 730, x1: 365, y1: 758 },
        { text: "a oi", x0: 395, y0: 734, x1: 485, y1: 762 },
        { text: "Dr", x0: 780, y0: 735, x1: 850, y1: 758 },
      ],
      existingRows,
      1200,
      1600,
      tableCrop,
    );
    expect(bands).toHaveLength(1);

    // Low-confidence (< 0.75) zoomed-band Stage-1 reads must NOT pass unverified; they keep tight cell
    // boxes for Stage 2 while remaining flagged unreadable until verified.
    const unverifiedZoom = buildRecoveredBandRow(
      bands[0],
      [
        { text: "Prevenar 13", x0: 240, y0: 731, x1: 365, y1: 759, confidence: 0.42 },
        { text: "01.02.1999", x0: 392, y0: 733, x1: 492, y1: 761, confidence: 0.38 },
      ],
      existingRows,
      1200,
      1600,
      true,
    );
    expect(unverifiedZoom.product_raw).toBeNull();
    expect(unverifiedZoom.date_raw).toBeNull();
    expect(unverifiedZoom.is_unclear).toBe(true);
    expect(unverifiedZoom.product_box).toEqual({ x0: 240, y0: 731, x1: 365, y1: 759 });
    expect(unverifiedZoom.date_box).toEqual({ x0: 392, y0: 733, x1: 492, y1: 761 });

    // Recovery path: high-confidence (>= 0.75) zoomed band re-run isolates only the missing row.
    const recovered = buildRecoveredBandRow(
      bands[0],
      [
        { text: "Infanrix hexa", x0: 210, y0: 660, x1: 370, y1: 695, confidence: 0.94 },
        { text: "Prevenar 13", x0: 240, y0: 731, x1: 365, y1: 759, confidence: 0.88 },
        { text: "09.04.2021", x0: 392, y0: 733, x1: 492, y1: 761, confidence: 0.91 },
        { text: "Priorix-Tetra", x0: 210, y0: 790, x1: 370, y1: 825, confidence: 0.89 },
      ],
      existingRows,
      1200,
      1600,
      true,
    );
    expect(recovered.product_raw).toBe("Prevenar 13");
    expect(recovered.date_raw).toBe("09.04.2021");
    expect(recovered.is_unclear).toBe(false);

    // Safety-net path: when zoomed recovery yields nothing, emit an explicit low-confidence unreadable row.
    const placeholder = buildRecoveredBandRow(bands[0], [], existingRows, 1200, 1600, true);
    expect(placeholder.product_raw).toBeNull();
    expect(placeholder.date_raw).toBeNull();
    expect(placeholder.is_unclear).toBe(true);
    expect(placeholder.unclear_reason).toBe("row present but unreadable");
    expect(placeholder.date_box).toBeTruthy();
    expect(placeholder.product_box).toBeTruthy();

    const page = {
      fileName: "B99_Fictional_p1.jpg",
      pageNumber: 1,
      side: "single" as const,
      width: 1200,
      height: 1600,
      jpegBuffer: new Uint8Array(),
      base64: "",
    };
    const normalized = normalizeExtractions([
      {
        page,
        raw: {
          is_page1: false,
          page_heading_raw: "Basisimpfungen",
          rows: [placeholder],
        },
      },
    ]);
    expect(normalized.entries).toHaveLength(1);
    expect(normalized.entries[0].vaccine).toBe("unknown");
    expect(normalized.entries[0].date).toBeNull();
    expect(normalized.entries[0].confidence).toBe("low");
    expect(normalized.entries[0].issues).toContain("row present but unreadable");
  });

  it("returns empty result on empty image list", async () => {
    expect(await readBooklet([])).toEqual({ page1: null, entries: [] });
  });
});
