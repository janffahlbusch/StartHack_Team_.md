// Cases from the updated organizer data pack (B7-B11, R1-R2; README: "today" is 2026-12-05).
// Entries are transcribed from the fictional booklets and anonymised real cards; only what the rule needs.
import { describe, expect, it } from "vitest";
import type { VaccineResult, Verdict } from "../../src/engine/types";
import { entry, evaluate, person, RULEBOOK } from "./fixtures";

function one(input: Parameters<typeof evaluate>[0], target: string): VaccineResult {
  return evaluate({ ...input, question: { vaccines: [target as never] } })[0];
}
const answer = (r: VaccineResult): Verdict => {
  expect(r.result).toBe("answer");
  return r as Verdict;
};
const steps = (v: Verdict) => v.recommendation.calculation.map((s) => s.key);

describe("declared, undocumented doses (B7 Bernasconi, TI: '1966 Tetano (dichiarato)')", () => {
  const entries = [
    entry("tetanus", "1966", { date_precision: "year", self_reported: true, entry_id: "declared" }),
    entry("dt", "1995-05-03"),
    entry("dt_ipv", "2014-04-14"),
  ];
  const input = person({ pharmacy_canton: "TI", birth_date: "1948-09-14", entries });

  it("does not count the declared dose: 2 of 3 documented, doctor per Impfplan Tab. 4", () => {
    const v = answer(one(input, "dt"));
    expect(v.recommendation).toMatchObject({ status: "catch_up_needed", reason: { key: "dt.undocumented_doses", params: { received: 2, required: 3 } } });
    expect(v.recommendation.sources).toContain("IMPFPLAN_T4_UNKNOWN");
    expect(v.recommendation.calculation).toContainEqual({ key: "calc.self_reported_not_counted", params: { doses: ["1966"] }, source: "IMPFPLAN_T4_UNKNOWN" });
    expect(v.doctor_needed.value).toBe(true);
  });

  it("other lines answer only if counting a declared dose or not gives the same verdict", () => {
    const flu = entry("influenza", "2026-10-20", { self_reported: true, entry_id: "flu" });
    expect(one(person({ birth_date: "1948-09-14", entries: [flu] }), "influenza")).toMatchObject({
      result: "unknown", where_to_check: { key: "check.self_reported_dose", source: "KOMM_2.1_UNKNOWN" }, needs_review: ["flu"],
    });
    const covid = entry("covid_19", "2020-01-10", { self_reported: true });
    const documented = entry("covid_19", "2025-11-08");
    expect(answer(one(person({ birth_date: "1948-09-14", entries: [covid, documented] }), "covid_19")).recommendation.status).toBe("booster_due");
  });
});

describe("childhood doses are read but not counted for adult recommendations (R1 Bruegger, R2 Aebischer)", () => {
  const infantPcv = ["1996-04-02", "1996-06-04", "1997-02-03"].map((d) => entry("pneumo_pcv13", d));

  it("R1 with a pneumococcal risk: infant Prevenar 13 does not replace the adult PCV dose", () => {
    const v = answer(one(person({ birth_date: "1996-02-01", entries: infantPcv, conditions: { indications: { pneumo_risk: true } } }), "pneumococcal"));
    expect(v.recommendation).toMatchObject({ status: "catch_up_needed", reason: { key: "pneumococcal.one_dose_risk" } });
    expect(v.recommendation.calculation).toContainEqual({
      key: "calc.childhood_doses_not_counted", params: { doses: ["1996-04-02", "1996-06-04", "1997-02-03"], age: 5 }, source: "IMPFPLAN_T1_FN6_PCV_CHILD",
    });
  });

  it("R1 MenACWY/MenB in early childhood: listed as not counted; not recommended at 30", () => {
    const v = answer(one(person({ birth_date: "1996-02-01", entries: [entry("men_acwy", "1997-03-01"), entry("men_b", "1997-03-01")], conditions: { indications: { men_risk: false } } }), "men_acwy"));
    expect(v.recommendation.reason.key).toBe("men_acwy.not_recommended_from_20");
  });

  it("R2: childhood DTPa doses count towards the primary series; adult booster at 25 → next 20 years later, overdue", () => {
    const childhood = ["1975-06-02", "1975-08-04", "1975-10-06", "1976-06-08", "1981-05-11"].map((d) => entry("dtpa_ipv", d));
    const entries = [...childhood, entry("dt", "1991-04-15"), entry("dtpa", "2000-09-18")];
    const v = answer(one(person({ birth_date: "1975-03-30", entries }), "dt"));
    expect(v.recommendation).toMatchObject({ status: "booster_due", reason: { key: "dt.booster_due", params: { due_since: "2020-09-18" } } });
    expect(steps(v)).toContain("calc.childhood_doses_counted");
  });
});

describe("B11 Gysin (BS, 82)", () => {
  const base = { pharmacy_canton: "BS", birth_date: "1944-01-25" };

  it("Pneumovax 23 (2010) then Prevenar 13 (2016): one higher-valent PCV is due", () => {
    const entries = [entry("pneumo_ppv23", "2010-11-18"), entry("pneumo_pcv13", "2016-10-15")];
    const v = answer(one(person({ ...base, entries }), "pneumococcal"));
    expect(v.recommendation).toMatchObject({ status: "booster_due", reason: { key: "pneumococcal.higher_valent_due", params: { after: "pneumo_pcv13" } } });
    expect(v.recommendation.sources).toContain("IMPFPLAN_1.5D_PCV13");
  });

  it("Arexvy 2024: the single RSV dose is done", () => {
    const v = answer(one(person({ ...base, entries: [entry("rsv", "2024-10-12")] }), "rsv"));
    expect(v.recommendation).toMatchObject({ status: "up_to_date", reason: { key: "rsv.single_dose_done" } });
  });
});

describe("insurance before 1 January 2027", () => {
  it("answers with the KLV rule from 2027, its source and a cited 'applies from' warning", () => {
    const v = answer(one(person({ birth_date: "1948-09-14", entries: [entry("influenza", "2025-10-28")] }), "influenza"));
    expect(v.insurance).toMatchObject({ as_of: "2027-01-01", covered: "yes" });
    expect(v.insurance.sources.length).toBeGreaterThan(0);
    expect(v.warnings).toContainEqual({ key: "warn.insurance_rules_from", params: { as_of: "2027-01-01" }, source: "KLV_0_VERSION_2027" });
  });
});

describe("official French and Italian versions of the vaccination plan", () => {
  const byId = new Map(RULEBOOK.sources.map((s) => [s.id, s]));

  it("every Impfplan quote links to an existing FR (D06) and IT (D07) passage", () => {
    const plan = RULEBOOK.sources.filter((s) => s.doc_id === "D01");
    expect(plan.length).toBeGreaterThan(50);
    for (const s of plan) {
      expect(s.translations, s.id).toBeDefined();
      expect(byId.get(s.translations!.fr!)).toMatchObject({ doc_id: "D06", lang: "fr", translation_of: s.id, section: s.section });
      expect(byId.get(s.translations!.it!)).toMatchObject({ doc_id: "D07", lang: "it", translation_of: s.id, section: s.section });
    }
  });

  it("FR and IT passages carry their own page and document version", () => {
    const fr = byId.get("IMPFPLAN_3.1A_TBE_AREA__FR")!;
    expect(fr).toMatchObject({ document: expect.stringContaining("Plan de vaccination"), version: "Février 2026", locator: { pdf_page: 22 } });
    expect(fr.quote).toContain("Tessin");
    expect(byId.get("IMPFPLAN_1.5D_PCV13__IT")).toMatchObject({ locator: { pdf_page: 15 } });
  });
});
