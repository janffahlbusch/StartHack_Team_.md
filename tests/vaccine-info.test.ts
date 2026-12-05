// Vaccine info block: attached to every result, sourced, DE + FR, products neutral and alphabetical.
import { describe, expect, it } from "vitest";
import products from "../rules/vaccine_products.json";
import { validateRulebook } from "../src/engine/validate-rulebook.mjs";
import { TARGETS, type Target, type VaccineResult } from "../src/engine/types";
import { evaluate, RULEBOOK } from "./engine/fixtures";
import { evaluate as evaluateWith } from "../src/engine";
import { t } from "../src/i18n";

const base = {
  pharmacy_canton: "ZH",
  language: "de" as const,
  age: 70,
  conditions: { pregnant: false, immunodeficient: false, risk_conditions: [], contraindication_or_allergy_noted: false, post_exposure: false },
  history_known: true,
  entries: [],
};
const run = (vaccines: Target[], extra: object = {}): VaccineResult[] => evaluate({ ...base, ...extra, question: { vaccines } } as never);
const BRANDS = /shingrix|zostavax|boostrix|infanrix|revaxis|adacel|prevenar|vaxneuvance|capvaxive|pneumovax|fluarix|flucelvax|efluelda|vaxigrip|influvac|comirnaty|spikevax|mnexspike|encepur|fsme-immun|menveo|nimenrix|menquadfi|bexsero|trumenba|arexvy|abrysvo|mresvia/i;

describe("vaccine info in the engine output", () => {
  it("is attached to every target and every result kind", () => {
    const results = run(TARGETS);
    expect(results).toHaveLength(TARGETS.length);
    for (const r of results) {
      expect(r.info, r.vaccine).toEqual(RULEBOOK.vaccine_info![r.vaccine]);
    }
    const unknown = run(["tbe"], { pharmacy_canton: "XX" });
    expect(unknown[0].result).toBe("unknown");
    expect(unknown[0].info).not.toBeNull();
  });

  it("does not change the verdict, and a rulebook without info still works (info = null)", () => {
    const { vaccine_info: _, messages: __, ...old } = RULEBOOK;
    expect(validateRulebook(old)).toEqual([]);
    const input = { ...base, question: { vaccines: TARGETS } } as never;
    const withInfo = evaluate(input);
    const without = evaluateWith(input, old as typeof RULEBOOK);
    for (const r of without) expect(r.info).toBeNull();
    expect(withInfo.map((r) => ({ ...r, info: null }))).toEqual(without);
  });
});

describe("vaccine info content", () => {
  const ids = new Set(RULEBOOK.sources.map((s) => s.id));

  it("cites existing sources for every block and product", () => {
    for (const target of TARGETS) {
      const info = RULEBOOK.vaccine_info![target];
      for (const block of [info.disease, info.how_it_works, info.history, info.side_effects]) {
        expect(block.sources.length, target).toBeGreaterThan(0);
        for (const id of block.sources) expect(ids.has(id), `${target}: ${id}`).toBe(true);
      }
      for (const p of info.products) expect(ids.has(p.source), p.name).toBe(true);
    }
  });

  it("has every text in DE and FR, and no brand name in any text", () => {
    for (const target of TARGETS) {
      const info = RULEBOOK.vaccine_info![target];
      const texts = [info.disease, info.how_it_works, info.history, ...info.side_effects.common, ...info.side_effects.rare, info.side_effects.note, info.products_note, info.products_remark]
        .filter((x) => x !== null);
      for (const text of texts) {
        for (const lang of ["de", "fr"] as const) {
          const s = t(text!.key, lang, text!.params ?? {}, RULEBOOK);
          expect(s, `${lang} ${text!.key}`).not.toBe(text!.key);
          expect(s, `${lang} ${text!.key}`).not.toMatch(BRANDS);
          expect(s, `${lang} ${text!.key}`).not.toMatch(/\{\w+\}/);
        }
      }
    }
  });

  it("lists products alphabetically, with no rating fields, the same way for every holder", () => {
    for (const target of TARGETS) {
      const list = RULEBOOK.vaccine_info![target].products;
      const names = list.map((p) => p.name);
      expect(names, target).toEqual([...names].sort((a, b) => a.localeCompare(b, "de", { sensitivity: "base" })));
      for (const p of list) expect(Object.keys(p).sort(), p.name).toEqual(
        ["atc", "authorisation_number", "first_authorised", "holder", "name", "source", "vaccine_type", ...("components" in p ? ["components"] : [])].sort());
    }
  });

  it("takes products only from the Swissmedic list by ATC code, with every exclusion explained", () => {
    for (const e of products.rules.excluded) expect(e.reason.length, e.name).toBeGreaterThan(10);
    expect(RULEBOOK.vaccine_info!.rsv.products.map((p) => p.vaccine_type).sort()).toEqual(["mrna", "protein", "protein_adjuvanted"]);
    expect(RULEBOOK.vaccine_info!.pertussis.products.every((p) => p.components?.startsWith("dTpa"))).toBe(true);
    expect(RULEBOOK.vaccine_info!.dt.products_remark?.sources).toContain("IMPFPLAN_T1_FN13_NO_DT");
  });

  it("rejects a rulebook that rates or reorders products", () => {
    const rated = structuredClone(RULEBOOK);
    (rated.vaccine_info!.tbe.products[0] as unknown as Record<string, unknown>).recommended = true;
    expect(validateRulebook(rated)).toContain("info product rating field: tbe");
    const reordered = structuredClone(RULEBOOK);
    reordered.vaccine_info!.tbe.products.reverse();
    expect(validateRulebook(reordered)).toContain("info products not alphabetical: tbe");
    const missingFr = structuredClone(RULEBOOK);
    delete (missingFr.messages!.fr.info as Record<string, Record<string, unknown>>).tbe.how;
    expect(validateRulebook(missingFr)).toContain("info message fr: info.tbe.how");
  });

  it("derives the history year from the earliest Swissmedic authorisation", () => {
    const h = RULEBOOK.vaccine_info!.tbe.history;
    expect(h.params?.year).toBe(Number(h.earliest_authorisation_ch!.date.slice(0, 4)));
    expect(ids.has(h.earliest_authorisation_ch!.source)).toBe(true);
  });
});
