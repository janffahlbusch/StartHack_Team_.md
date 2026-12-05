// Imprecise booklet dates (FORMATS.md: "1977" year, "2013-06" month) must route the affected line to
// review, not invalidate the whole visit. Seen in the organizer's fictional B2, B3 and B4.
import { describe, expect, it } from "vitest";
import { inputErrors } from "../../src/engine/input-validation";
import { entry, evaluateVisit, person } from "./fixtures";

describe("imprecise booklet dates", () => {
  it.each([["1996", "year"], ["2013-06", "month"]] as const)("accepts %s with %s precision", (date, date_precision) => {
    const input = person({ entries: [entry("dt", date, { date_precision })] });
    expect(inputErrors(input, "2026-12-05")).toEqual([]);
  });

  it.each([["1996", "day"], ["2013-06", "year"], ["2013-13", "month"], ["96", "year"]] as const)("rejects %s with %s precision", (date, date_precision) => {
    const input = person({ entries: [entry("dt", date, { date_precision })] });
    expect(inputErrors(input, "2026-12-05")).toEqual(["entries.0.date"]);
  });

  it("sends only the vaccine lines that use the imprecise dose to review", () => {
    const dt = entry("dt", "1996", { date_precision: "year" });
    const visit = evaluateVisit(person({ birth_date: "1981-01-23", entries: [dt], question: { vaccines: ["dt", "influenza"] } }));
    expect(visit.validation_errors).toEqual([]);
    const [dtResult, flu] = visit.results;
    expect(dtResult).toMatchObject({ result: "unknown", where_to_check: { key: "check.entries_change_answer" }, needs_review: [dt.entry_id] });
    expect(flu.result).not.toBe("unknown");
  });

  it("does not read a dose from the birth year as given before birth", () => {
    const dt = entry("dt", "1977", { date_precision: "year" });
    const [result] = evaluateVisit(person({ birth_date: "1977-04-02", entries: [dt], question: { vaccines: ["dt"] } })).results;
    expect(result).toMatchObject({ result: "unknown", where_to_check: { key: "check.entries_change_answer" } });
  });
});
