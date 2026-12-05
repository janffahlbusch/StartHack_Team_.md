// Golden cases: every expected value is derived by hand from the quoted rule (comment = rule / source id),
// not copied from the engine output. "Today" is 2026-12-05 unless stated.
import { describe, expect, it } from "vitest";
import type { CounterInput, Target, VaccineResult, Verdict } from "../../src/engine/types";
import { B1_ENTRIES, entry, evaluate, evaluateVisit, person } from "./fixtures";

function one(input: CounterInput, target: Target): VaccineResult {
  return evaluate({ ...input, question: { vaccines: [target] } })[0];
}
function answer(input: CounterInput, target: Target): Verdict {
  const r = one(input, target);
  if (r.result !== "answer") throw new Error(`${target}: expected an answer, got ${JSON.stringify(r)}`);
  return r;
}

const B1 = person({ birth_date: "1992-03-14", entries: B1_ENTRIES, conditions: { tbe_series_verified: true } }); // 34 years, ZH

describe("B1 Meier (ZH, 34)", () => {
  it("TBE: 3 doses, last 2016-01-19 + 10 years = 2026-01-19 → booster due (IMPFPLAN_3.1A_TBE_BOOSTER)", () => {
    const v = answer(B1, "tbe");
    expect(v.recommendation.status).toBe("booster_due");
    expect(v.recommendation.reason.params).toEqual({ due_since: "2026-01-19" });
    expect(v.recommendation.calculation.map((s) => s.key)).toEqual([
      "calc.age",
      "calc.count_doses",
      "calc.tbe.basic_series_complete",
      "calc.add_years",
      "calc.compare_today",
    ]);
    expect(v.recommendation.calculation[3]).toMatchObject({ params: { from: "2016-01-19", years: 10, result: "2026-01-19" }, source: "IMPFPLAN_3.1A_TBE_BOOSTER" });
    expect(v.pharmacy).toMatchObject({ permission: "allowed", min_age: 16, confidence: "confirmed" });
    expect(v.insurance.covered).toBe("yes"); // KLV 4.11 from 01.01.2027
    expect(v.doctor_needed.value).toBe(false);
  });

  it("dT: last dose dTpa 2017-05-22 at age 25 → + 20 years = 2037-05-22 (IMPFPLAN_1.4A_DT_INTERVAL)", () => {
    const v = answer(B1, "dt");
    expect(v.recommendation.status).toBe("up_to_date");
    expect(v.recommendation.next_dose).toEqual({ date: "2037-05-22" });
    expect(v.recommendation.calculation.find((s) => s.key === "calc.add_years")).toMatchObject({
      params: { from: "2017-05-22", years: 20, result: "2037-05-22" },
      source: "IMPFPLAN_1.4A_DT_INTERVAL",
    });
  });

  it("pertussis: 34 and no infant contact → no regular booster from 26 (IMPFPLAN_1.4A_PERT_26)", () => {
    expect(answer(B1, "pertussis").recommendation.reason.key).toBe("pertussis.not_recommended_from_26");
  });

  it("shingles: 34 → not recommended, from 65th birthday 2057-03-14 (mentor worst case)", () => {
    const v = answer(B1, "herpes_zoster");
    expect(v.recommendation.status).toBe("up_to_date");
    expect(v.recommendation.reason).toEqual({ key: "herpes_zoster.not_yet_recommended", params: { age_from: 65, from: "2057-03-14" } });
    expect(v.insurance.covered).toBe("no");
  });

  it("same record, other canton: Plain dT permission in ZH and GL needs formulation review", () => {
    expect(answer(B1, "dt").pharmacy.permission).toBe("not_confirmed");
    const gl = answer({ ...B1, pharmacy_canton: "GL" }, "dt");
    expect(gl.pharmacy.permission).toBe("not_confirmed");
    expect(gl.pharmacy.sources).toContain("CANTON_GL_DTPA");
    expect(gl.recommendation).toEqual(answer(B1, "dt").recommendation); // same federal recommendation
  });
});

describe("B5 Morand (VD, 19)", () => {
  const b5 = person({
    pharmacy_canton: "VD",
    birth_date: "2007-09-30",
    conditions: { indications: { men_risk: false } },
    entries: [
      entry("dtpa_ipv", "2007-11-30"),
      entry("dtpa_ipv", "2008-01-30"),
      entry("dtpa_ipv", "2008-03-30"),
      entry("dtpa_ipv", "2008-12-15"),
      entry("dtpa_ipv", "2011-10-12"),
      entry("dtpa", "2019-06-04"),
      entry("men_acwy", "2019-06-04"),
      entry("men_b", "2026-09-12"),
    ],
  });

  it("dT: last dose at 11 (< 16) → next booster at 25th birthday 2032-09-30 (IMPFPLAN_1.4A_DTPA25)", () => {
    const v = answer(b5, "dt");
    expect(v.recommendation.status).toBe("up_to_date");
    expect(v.recommendation.next_dose).toEqual({ date: "2032-09-30" });
  });

  it("MenACWY: dose at 11 counts (IMPFPLAN_1.3D_MEN_TEEN) → complete", () => {
    expect(answer(b5, "men_acwy").recommendation.status).toBe("up_to_date");
  });

  it("MenB: dose 1 on 2026-09-12 + 1 month → dose 2 due; VD does not list meningococcal", () => {
    const v = answer(b5, "men_b");
    expect(v.recommendation.status).toBe("catch_up_needed");
    expect(v.pharmacy.permission).toBe("not_in_cantonal_list");
    expect(v.pharmacy.confidence).toBe("single_source"); // VD: pharmaSuisse only
    expect(v.insurance.covered).toBe("yes"); // KLV 4.10 (11-19) from 01.01.2027
  });

  it("meningococcal risk not yet asked → the engine asks before answering", () => {
    expect(one({ ...b5, conditions: { ...b5.conditions, indications: {} } }, "men_b")).toMatchObject({
      result: "follow_up_question",
      question: { field: "conditions.indications.men_risk" },
    });
  });

  it("shingles at 19 → not recommended", () => {
    expect(answer(b5, "herpes_zoster").recommendation.reason.key).toBe("herpes_zoster.not_yet_recommended");
  });
});

describe("68-year-old in ZH, complete childhood dT, dT 2014, flu last season", () => {
  const p68 = person({
    birth_date: "1958-03-10",
    entries: [
      entry("dt", "1959-01-10"),
      entry("dt", "1959-03-10"),
      entry("dt", "1959-05-10"),
      entry("dt", "1960-03-10"),
      entry("dt", "1965-03-10"),
      entry("dt", "2014-05-20"),
      entry("influenza", "2025-10-28"),
    ],
  });

  it("flu: last dose 2025-10-28 is before this season (from 2026-09-01) → due (IMPFPLAN_1.5C_FLU65)", () => {
    const v = answer(p68, "influenza");
    expect(v.recommendation.status).toBe("booster_due");
    expect(v.insurance.covered).toBe("yes");
  });

  it("shingles: 68, no dose → start, dose 2 two months later (KLV_4.17_ZOSTER65)", () => {
    const v = answer(p68, "herpes_zoster");
    expect(v.recommendation.status).toBe("catch_up_needed");
    expect(v.recommendation.reason.params).toEqual({ dose2: "2027-02-05" });
    expect(v.checks.map((c) => c.key)).toContain("check.zoster_active_episode_healed");
  });

  it("pneumococcal: 68, no PCV → one dose (IMPFPLAN_1.5D_PCV65)", () => {
    expect(answer(p68, "pneumococcal").recommendation.status).toBe("catch_up_needed");
  });

  it("dT: last dose 2014 at 56 (before 65) → + 20 years = 2034-05-20 (IMPFPLAN_1.5A_DT_BEFORE65)", () => {
    const v = answer(p68, "dt");
    expect(v.recommendation.next_dose).toEqual({ date: "2034-05-20" });
    expect(v.recommendation.calculation.find((s) => s.key === "calc.add_years")?.source).toBe("IMPFPLAN_1.5A_DT_BEFORE65");
  });

  it("one fact changes: immunodeficient → doctor needed and medical order for insurance", () => {
    const v = answer({ ...p68, conditions: { ...p68.conditions, immunodeficient: true } }, "herpes_zoster");
    expect(v.doctor_needed.value).toBe(true);
    expect(v.doctor_needed.reasons[0].key).toBe("doctor.immunodeficient");
    expect(v.insurance.covered).toBe("medical_order_needed");
    expect(v.recommendation.status).toBe("catch_up_needed"); // the recommendation itself is unchanged
  });
});

describe("age limits", () => {
  it("shingles is never recommended to a healthy person aged 16-64", () => {
    for (let age = 16; age <= 64; age++) {
      const v = answer(person({ age, history_known: true }), "herpes_zoster");
      expect(v.recommendation.status, `age ${age}`).toBe("up_to_date");
      expect(v.recommendation.reason.key).toBe("herpes_zoster.not_yet_recommended");
    }
  });

  it("65th birthday counts from the day (KLV_3_AGE_DEF)", () => {
    const before = answer(person({ birth_date: "1961-12-06" }), "herpes_zoster");
    const on = answer(person({ birth_date: "1961-12-05" }), "herpes_zoster");
    expect(before.recommendation.status).toBe("up_to_date");
    expect(on.recommendation.status).toBe("catch_up_needed");
  });

  it("NE: shingles min. age 65 in the pharmacy (cantonal text over pharmaSuisse)", () => {
    expect(answer(person({ pharmacy_canton: "NE", age: 62 }), "herpes_zoster").pharmacy.permission).toBe("below_min_age");
    expect(answer(person({ pharmacy_canton: "NE", age: 66 }), "herpes_zoster").pharmacy.permission).toBe("allowed");
  });
});

describe("cantons", () => {
  it("GR, 70, no earlier PCV → follow-up doses only: first dose by a doctor", () => {
    const v = answer(person({ pharmacy_canton: "GR", age: 70 }), "pneumococcal");
    expect(v.recommendation.status).toBe("catch_up_needed");
    expect(v.pharmacy.permission).toBe("follow_up_only");
  });

  it("RSV in AG at 76: recommended, not on the AG list, not paid by OKP (KLV_4.20_RSV)", () => {
    const v = answer(person({ pharmacy_canton: "AG", age: 76 }), "rsv");
    expect(v.recommendation.status).toBe("catch_up_needed");
    expect(v.pharmacy.permission).toBe("not_in_cantonal_list");
    expect(v.insurance.covered).toBe("no");
  });

  it("ZH excludes autoimmune disease: doctor needed", () => {
    const v = answer(person({ age: 70, conditions: { autoimmune: true } }), "influenza");
    expect(v.doctor_needed.reasons[0]).toMatchObject({ key: "doctor.canton_excludes_autoimmune", source: "CANTON_ZH_GENERAL" });
  });

  it("autoimmune is not asked in a canton that does not exclude it (BS)", () => {
    expect(one(person({ pharmacy_canton: "BS", age: 70, conditions: { autoimmune: null } }), "influenza").result).toBe("answer");
    expect(one(person({ age: 70, conditions: { autoimmune: null } }), "influenza")).toMatchObject({
      result: "follow_up_question",
      question: { field: "conditions.autoimmune" },
    });
  });
});

describe("unknown facts are never read as no", () => {
  it("pregnancy unknown and a dose is due → ask", () => {
    const r = one(person({ age: 70, conditions: { pregnant: null } }), "influenza");
    expect(r).toMatchObject({ result: "follow_up_question", question: { key: "ask.pregnant", field: "conditions.pregnant" } });
  });

  it("pregnancy unknown but nothing is due (shingles at 30) → no question", () => {
    expect(one(person({ age: 30, conditions: { pregnant: null, immunodeficient: null } }), "herpes_zoster").result).toBe("answer");
  });

  it("pregnant → doctor, medical order", () => {
    const v = answer(person({ age: 30, conditions: { pregnant: true } }), "influenza");
    expect(v.doctor_needed.reasons[0].key).toBe("doctor.pregnant");
    expect(v.insurance.covered).toBe("medical_order_needed");
  });

  it("immunodeficiency unknown → never a plain 'give it' answer", () => {
    const r = one(person({ age: 70, conditions: { immunodeficient: null } }), "pneumococcal");
    expect(r.result).toBe("follow_up_question");
  });

  it("no record at all → information missing, doctor needed (National_2027)", () => {
    const v = answer(person({ age: 70, history_known: false }), "pneumococcal");
    expect(v.recommendation.status).toBe("information_missing");
    expect(v.doctor_needed.reasons.map((r) => r.source)).toEqual(["KOMM_2.1_UNKNOWN", "NAT2027_R5"]);
  });

  it("TBE exposure unknown → ask, with the risk-area source", () => {
    expect(one(person({ age: 40, conditions: { tbe_exposure: null } }), "tbe")).toMatchObject({
      result: "follow_up_question",
      question: { source: "IMPFPLAN_3.1A_TBE_AREA" },
    });
  });

  it("COVID: last dose > 6 months ago and infection unknown → ask for the infection date", () => {
    const r = one(person({ age: 70, entries: [entry("covid_19", "2025-11-01")], conditions: { covid_infection_date: null } }), "covid_19");
    expect(r).toMatchObject({ result: "follow_up_question", question: { field: "conditions.covid_infection_date" } });
  });

  it("COVID: dose 2026-10-01 → next earliest 2027-04-01 (IMPFPLAN_1.5E_COVID_INTERVAL), infection not asked", () => {
    const v = answer(person({ age: 70, entries: [entry("covid_19", "2026-10-01")], conditions: { covid_infection_date: null } }), "covid_19");
    expect(v.recommendation.next_dose).toEqual({ date: "2027-04-01", earliest: true });
  });
});

describe("booklet uncertainty → human review, not a guess", () => {
  it("year-only TBE date that changes the answer → unknown, entry to review", () => {
    const entries = [entry("tbe", "2015-04-03"), entry("tbe", "2015-05-08"), entry("tbe", "2016-01-01", { entry_id: "clip", date_precision: "year" })];
    const r = one(person({ birth_date: "1992-03-14", entries, conditions: { tbe_series_verified: true } }), "tbe");
    expect(r).toMatchObject({ result: "unknown", where_to_check: { key: "check.entries_change_answer" } });
    expect(r.result === "unknown" && r.needs_review).toContain("clip");
  });

  it("year-only last dose requires review even if both endpoints are due (the due date differs)", () => {
    const entries = [entry("tbe", "2005-04-03"), entry("tbe", "2005-05-08"), entry("tbe", "2006-01-01", { entry_id: "y", date_precision: "year" })];
    expect(one(person({ birth_date: "1992-03-14", entries, conditions: { tbe_series_verified: true } }), "tbe")).toMatchObject({ result: "unknown", needs_review: ["y"] });
  });

  it("unconfirmed row that changes the answer → unknown", () => {
    const entries = [entry("tbe", "2015-04-03"), entry("tbe", "2015-05-08"), entry("tbe", "2016-01-19", { entry_id: "u", confirmed_by_pharmacist: false })];
    expect(one(person({ age: 34, entries }), "tbe")).toMatchObject({ result: "unknown", needs_review: ["u"] });
  });

  it("dose date in the future → unknown", () => {
    expect(one(person({ age: 34, entries: [entry("tbe", "2027-01-01")] }), "tbe")).toMatchObject({ result: "unknown", where_to_check: { key: "check.entry_date_impossible" } });
  });
});

describe("I don't know (OPEN items)", () => {
  it("flu asked in June → unknown: season end not defined (OPEN-3)", () => {
    expect(one(person({ age: 70, today: "2027-06-15" }), "influenza")).toMatchObject({ result: "unknown", where_to_check: { key: "check.influenza_out_of_season" } });
  });

  it("meningococcal risk indication → unknown, check with a doctor", () => {
    expect(one(person({ age: 40, conditions: { indications: { men_risk: true } } }), "men_acwy")).toMatchObject({ result: "unknown" });
  });
});

describe("visit", () => {
  it("several vaccines: same visit allowed (non-live, IMPFPLAN_5A_INACTIVATED)", () => {
    const v = evaluateVisit({ ...person({ age: 70 }), question: { vaccines: ["influenza", "herpes_zoster"] } });
    expect(v.same_visit).toMatchObject({ same_visit: "allowed", sources: ["IMPFPLAN_5A_COADMIN", "IMPFPLAN_5A_INACTIVATED"] });
  });
});
