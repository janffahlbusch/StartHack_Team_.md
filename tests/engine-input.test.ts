import { describe, expect, it } from "vitest";
import { inputErrors } from "../src/engine/input-validation";

// The reader writes imprecise booklet dates with only the known parts (FORMATS.md); the engine
// must accept them and route the line to review, not reject the whole visit.
const entry = (date: string | null, date_precision: string | null) => ({
  entry_id: "e1", vaccine: "dt", date, date_precision, confirmed_by_pharmacist: true, has_stamp: true,
  self_reported: false, confidence: "high", issues: [], source: { kind: "manual" },
});
const input = (e: object) => ({
  pharmacy_canton: "ZH", language: "en", age: 45, history_known: true, question: { vaccines: ["dt"] },
  conditions: { pregnant: null, immunodeficient: null, risk_conditions: null, contraindication_or_allergy_noted: null, post_exposure: null },
  entries: [e],
});

describe("entry dates", () => {
  it.each([["1996", "year"], ["2013-06", "month"], ["2006-09-14", "day"], [null, null]])("accepts %s (%s)", (d, p) => {
    expect(inputErrors(input(entry(d, p)), "2026-12-05")).toEqual([]);
  });
  it.each([["1996", "day"], ["2013-06", "year"], ["2013-13", "month"], ["96", "year"]])("rejects %s (%s)", (d, p) => {
    expect(inputErrors(input(entry(d, p)), "2026-12-05")).toEqual(["entries.0.date"]);
  });
});
