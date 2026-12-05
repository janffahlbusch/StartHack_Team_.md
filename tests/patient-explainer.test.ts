// Every reason the engine gives for a due vaccine has a plain-language patient sentence,
// so the patient explainer never falls back to the generic line for a real recommendation.
import { describe, expect, it } from "vitest";
import { TARGETS, type CounterInput } from "../src/engine/types";
import { PATIENT_REASONS } from "../frontend/src/i18n/patientExplainer";
import { entry, evaluate, person } from "./engine/fixtures";

const cases: [string, CounterInput][] = [
  ["70, no record", person({ birth_date: "1956-03-01", entries: [] })],
  ["70, earlier PPV23", person({ birth_date: "1956-03-01", entries: [entry("pneumo_ppv23", "2020-05-01")] })],
  ["76, no RSV dose", person({ birth_date: "1950-03-01" })],
  ["25, dT 2016", person({ birth_date: "2001-06-01", entries: [entry("dt", "2016-01-10"), entry("dt", "2005-01-10"), entry("dt", "2002-01-10"), entry("dt", "2001-09-10")] })],
  ["40, risk groups", person({ birth_date: "1986-03-01", conditions: { indications: { influenza_risk: true, covid_risk: true, pneumo_risk: true } } })],
  ["40, infant contact", person({ birth_date: "1986-03-01", conditions: { risk_conditions: ["infant_contact"] } })],
  ["40, contact with people at risk", person({ birth_date: "1986-03-01", conditions: { risk_conditions: ["risk_person_contact"] } })],
  ["17, no meningococcal dose", person({ birth_date: "2009-03-01" })],
  ["66, shingles dose 1", person({ birth_date: "1960-03-01", entries: [entry("herpes_zoster", "2026-01-10")] })],
  ["45, TBE booster due", person({ birth_date: "1981-03-01", entries: [entry("tbe", "2010-03-01"), entry("tbe", "2010-04-01"), entry("tbe", "2011-03-01")] })],
];

describe("patient explainer covers the engine's due reasons", () => {
  const due = cases.flatMap(([name, input]) => evaluate({ ...input, question: { vaccines: [...TARGETS] } })
    .filter((r) => r.result === "answer" && (r.recommendation.status === "booster_due" || r.recommendation.status === "catch_up_needed"))
    .map((r) => [name, r.result === "answer" ? r.recommendation.reason.key : ""] as const));

  it("produces a broad set of due reasons", () => {
    expect(new Set(due.map(([, key]) => key)).size).toBeGreaterThanOrEqual(10);
  });

  it.each(due)("%s: %s has a patient sentence", (_, key) => {
    expect(PATIENT_REASONS[key], key).toBeDefined();
  });
});
