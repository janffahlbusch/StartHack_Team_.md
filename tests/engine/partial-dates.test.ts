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

  it("sends only the vaccine lines whose answer the imprecise dose changes to review", () => {
    // Last dose in 2006 at age 24 or 25: the next booster is 10 or 20 years later.
    const y = entry("dt", "2006", { date_precision: "year" });
    const entries = [entry("dt", "1989-05-01"), entry("dt", "1989-07-01"), y];
    const visit = evaluateVisit(person({ birth_date: "1981-01-23", entries, question: { vaccines: ["dt", "influenza"] } }));
    expect(visit.validation_errors).toEqual([]);
    const [dtResult, flu] = visit.results;
    expect(dtResult).toMatchObject({ result: "unknown", where_to_check: { key: "check.entries_change_answer" }, needs_review: [y.entry_id] });
    expect(flu.result).not.toBe("unknown");
  });

  it("answers when both ends of a year-only date give the same verdict (B10: 1975 DiTe)", () => {
    const y = entry("dt", "1975", { date_precision: "year" });
    const entries = [y, entry("dt", "1999-06-04"), entry("dtpa", "2024-03-12")];
    const [r] = evaluateVisit(person({ birth_date: "1959-08-08", entries, question: { vaccines: ["dt"] } })).results;
    expect(r).toMatchObject({ result: "answer", recommendation: { status: "up_to_date", next_dose: { date: "2044-03-12" } } });
    if (r.result !== "answer") return;
    const calc = r.recommendation.calculation;
    expect(calc[0]).toMatchObject({ key: "calc.imprecise_dates_bracketed", params: { dates: ["1975"] } });
    expect(calc.find((s) => s.key === "calc.dt.basic_required")?.params).toMatchObject({ first_dose: "1975", age_at_first_dose: "15–16", required: 3, received: 3 });
  });

  it("does not read a dose from the birth year as given before birth", () => {
    const dt = entry("dt", "1977", { date_precision: "year" });
    const [result] = evaluateVisit(person({ birth_date: "1977-04-02", entries: [dt], question: { vaccines: ["dt"] } })).results;
    // Bracketed from the birth date: a first dose at age 0 needs 5 doses either way.
    expect(result).toMatchObject({ result: "answer", recommendation: { status: "catch_up_needed", reason: { key: "dt.basic_incomplete", params: { received: 1, required: 5 } } } });
  });
});
