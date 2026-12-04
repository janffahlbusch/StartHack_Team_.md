import { describe, expect, it } from "vitest";
import cantonal from "../rules/cantonal.json";
import sources from "../rules/sources.json";

describe("cantonal.json", () => {
  it("has 26 cantons x 8 vaccines", () => {
    expect(Object.keys(cantonal.cantons)).toHaveLength(26);
    expect(cantonal.rules).toHaveLength(208);
  });

  it("keeps the cantonal text where pharmaSuisse differs (NE)", () => {
    const ne = (vaccine: string) => cantonal.rules.find((r) => r.canton === "NE" && r.vaccine === vaccine)!;
    expect(ne("pneumococcal").permission).toBe("not_in_cantonal_list");
    expect(ne("herpes_zoster").min_age).toBe(65);
  });
});

describe("sources.json", () => {
  it("has unique ids and a quote, page and document for every source", () => {
    const ids = sources.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of sources) {
      expect(s.quote.length, s.id).toBeGreaterThan(10);
      expect(s.locator.pdf_page, s.id).toBeGreaterThan(0);
      expect(s.document, s.id).toBeTruthy();
    }
  });
});
