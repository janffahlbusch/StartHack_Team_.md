import { describe, expect, it } from "vitest";
import { dictionaries } from "../src/i18n";

describe("DE/FR dictionaries", () => {
  it("have exactly the same keys", () => {
    expect(Object.keys(dictionaries.fr).sort()).toEqual(Object.keys(dictionaries.de).sort());
  });

  it("use the same placeholders per key", () => {
    const placeholders = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();
    for (const key of Object.keys(dictionaries.de)) {
      expect(placeholders(dictionaries.fr[key]), key).toEqual(placeholders(dictionaries.de[key]));
    }
  });
});
