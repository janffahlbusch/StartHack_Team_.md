import { describe, expect, it } from "vitest";
import { localMessages, t } from "../src/i18n";
import { RULEBOOK } from "./engine/fixtures";

type Tree = { [k: string]: string | Tree };
const flatten = (tree: Tree, prefix = ""): Record<string, string> =>
  Object.fromEntries(Object.entries(tree).flatMap(([k, v]) =>
    typeof v === "string" ? [[`${prefix}${k}`, v]] : Object.entries(flatten(v, `${prefix}${k}.`))));
const placeholders = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();

const sets = {
  "local (src/i18n)": { de: flatten(localMessages.de as Tree), fr: flatten(localMessages.fr as Tree) },
  "rulebook (rules/vaccine_info)": { de: flatten(RULEBOOK.messages!.de as Tree), fr: flatten(RULEBOOK.messages!.fr as Tree) },
};

describe.each(Object.entries(sets))("DE/FR messages: %s", (_, { de, fr }) => {
  it("have exactly the same keys", () => {
    expect(Object.keys(fr).sort()).toEqual(Object.keys(de).sort());
  });

  it("use the same placeholders per key", () => {
    for (const key of Object.keys(de)) expect(placeholders(fr[key]), key).toEqual(placeholders(de[key]));
  });
});

describe("translation with use-intl", () => {
  it("fills placeholders and joins list params", () => {
    expect(t("app.today", "de", { date: "2026-12-05" })).toBe("Stichtag: 2026-12-05");
    expect(t("app.today", "fr", { date: ["a", "b"] })).toContain("a, b");
  });

  it("reads vaccine info texts from the rulebook", () => {
    const text = t("info.tbe.history", "de", { year: 1979 }, RULEBOOK);
    expect(text).toContain("1979");
    expect(t("info.tbe.history", "fr", { year: 1979 }, RULEBOOK)).toContain("1979");
  });

  it("shows the key when a text is missing", () => {
    expect(t("info.does_not_exist", "de", {}, RULEBOOK)).toBe("info.does_not_exist");
  });
});
