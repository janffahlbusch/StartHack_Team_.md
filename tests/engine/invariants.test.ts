// Properties that must hold for every input, checked on a few thousand generated counter cases.
import { describe, expect, it } from "vitest";
import { ageOn } from "../../src/engine/dates";
import { TARGETS, type CounterInput, type Entry, type RiskCondition, type VaccineKey } from "../../src/engine/types";
import { entry, evaluate, person, RULEBOOK } from "./fixtures";

// Simple seeded PRNG so failures are reproducible.
function rng(seed: number) {
  return () => ((seed = (seed * 1664525 + 1013904223) % 2 ** 32) / 2 ** 32);
}
const BRANDS = /shingrix|zostavax|boostrix|infanrix|revaxis|prevenar|vaxneuvance|capvaxive|pneumovax|fluarix|efluelda|vaxigrip|influvac|comirnaty|spikevax|encepur|fsme-immun|menveo|nimenrix|menquadfi|bexsero|trumenba|arexvy|abrysvo|mresvia/i;
const CANTONS = Object.keys(RULEBOOK.cantonal.cantons);
const KINDS: VaccineKey[] = ["influenza", "covid_19", "tbe", "herpes_zoster", "dt", "dtpa", "dtpa_ipv", "pneumo_pcv13", "pneumo_pcv20", "pneumo_ppv23", "men_acwy", "men_b", "rsv"];
const RISKS: RiskCondition[] = ["infant_contact", "health_worker", "nursing_home", "risk_person_contact"];

function randomInput(r: () => number): CounterInput {
  const pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)];
  const tri = () => pick([true, false, false, false, null]);
  const year = 1930 + Math.floor(r() * 80);
  const birth = `${year}-${String(1 + Math.floor(r() * 12)).padStart(2, "0")}-${String(1 + Math.floor(r() * 28)).padStart(2, "0")}`;
  const entries: Entry[] = [];
  const n = Math.floor(r() * 8);
  for (let i = 0; i < n; i++) {
    const y = Math.max(year, 1960) + Math.floor(r() * (2026 - Math.max(year, 1960)));
    const date = `${y}-${String(1 + Math.floor(r() * 12)).padStart(2, "0")}-${String(1 + Math.floor(r() * 28)).padStart(2, "0")}`;
    entries.push(entry(pick(KINDS), date > "2026-12-05" ? "2026-12-01" : date, { confirmed_by_pharmacist: r() > 0.1, date_precision: r() > 0.9 ? "year" : "day" }));
  }
  return person({
    pharmacy_canton: pick(CANTONS),
    birth_date: r() > 0.1 ? birth : null,
    age: ageOn(birth, "2026-12-05"),
    history_known: pick([true, true, true, false, null]),
    entries,
    question: { vaccines: TARGETS.filter(() => r() > 0.6) },
    conditions: {
      pregnant: tri(),
      immunodeficient: tri(),
      autoimmune: tri(),
      contraindication_or_allergy_noted: tri(),
      post_exposure: tri(),
      tbe_exposure: pick([true, true, false, null]),
      work_or_travel: tri(),
      risk_conditions: r() > 0.2 ? RISKS.filter(() => r() > 0.8) : null,
      indications: { influenza_risk: tri(), covid_risk: tri(), pneumo_risk: tri(), rsv_high_risk: tri(), rsv_very_high_risk: tri(), men_risk: tri() },
      covid_infection_date: pick(["none", null, "2026-08-01"]),
    },
  });
}

const sourceIds = new Set(RULEBOOK.sources.map((s) => s.id));
function referencedSources(x: unknown, out: string[] = []): string[] {
  if (Array.isArray(x)) x.forEach((v) => referencedSources(v, out));
  else if (x && typeof x === "object") {
    for (const [k, v] of Object.entries(x)) {
      if ((k === "source" && typeof v === "string") ) out.push(v);
      else if (k === "sources" && Array.isArray(v)) out.push(...(v as string[]));
      else referencedSources(v, out);
    }
  }
  return out;
}

describe("invariants over generated inputs", () => {
  const r = rng(42);
  const cases = Array.from({ length: 3000 }, () => randomInput(r));

  it("every cited source id exists in the rulebook", () => {
    for (const input of cases) {
      for (const id of referencedSources(evaluate(input))) expect(sourceIds.has(id), id).toBe(true);
    }
  });

  it("every answer cites at least one source for recommendation, pharmacy and insurance", () => {
    for (const input of cases) {
      for (const v of evaluate(input)) {
        if (v.result !== "answer") continue;
        expect(v.recommendation.sources.length, JSON.stringify(v)).toBeGreaterThan(0);
        expect(v.pharmacy.sources.length).toBeGreaterThan(0);
        if (v.insurance.reason.key !== "ins.rules_not_yet_effective" && (v.insurance.covered !== "no" || v.insurance.reason.key !== "ins.not_indicated")) expect(v.insurance.sources.length, v.insurance.reason.key).toBeGreaterThan(0);
      }
    }
  });

  it("German and French give the same result", () => {
    for (const input of cases) {
      expect(evaluate({ ...input, language: "fr" })).toEqual(evaluate({ ...input, language: "de" }));
    }
  });

  it("is deterministic", () => {
    for (const input of cases.slice(0, 300)) expect(evaluate(input)).toEqual(evaluate(input));
  });

  it("never names a brand outside the neutral product list of the info block", () => {
    // info.products lists every authorised product alphabetically on purpose (no rating); nothing else may name one.
    const withoutProducts = (r: ReturnType<typeof evaluate>[number]) => ({ ...r, info: r.info && { ...r.info, products: [] } });
    for (const input of cases) expect(JSON.stringify(evaluate(input).map(withoutProducts))).not.toMatch(BRANDS);
  });

  it("never says 'give it, no doctor' while a safety gate is unknown or yes", () => {
    for (const input of cases) {
      const c = input.conditions;
      const gateOpen = [c.pregnant, c.immunodeficient, c.post_exposure, c.contraindication_or_allergy_noted].some((x) => x !== false);
      for (const v of evaluate(input)) {
        if (v.result !== "answer") continue;
        const due = v.recommendation.status === "booster_due" || v.recommendation.status === "catch_up_needed";
        if (due && gateOpen) expect(v.doctor_needed.value, JSON.stringify({ c, v: v.vaccine })).toBe(true);
      }
    }
  });

  it("never recommends shingles below 50, nor below 65 without immunodeficiency", () => {
    for (const input of cases) {
      for (const v of evaluate({ ...input, question: { vaccines: ["herpes_zoster"] } })) {
        if (v.result !== "answer" || !input.birth_date) continue;
        const age = ageOn(input.birth_date, "2026-12-05");
        const due = v.recommendation.status === "booster_due" || v.recommendation.status === "catch_up_needed";
        if (age < 50) expect(due).toBe(false);
        if (due && age < 65) expect(input.conditions.immunodeficient).toBe(true);
      }
    }
  });

  it("an unknown fact never silently becomes false: questions point at a null field", () => {
    for (const input of cases) {
      for (const v of evaluate(input)) {
        if (v.result !== "follow_up_question") continue;
        const path = v.question.field.split(".");
        let cur: unknown = input;
        for (const p of path) cur = (cur as Record<string, unknown> | undefined)?.[p];
        if (path[path.length - 1] === "risk_conditions") expect(cur).toBeNull();
        else expect(cur === null || cur === undefined, v.question.field).toBe(true);
      }
    }
  });

  // Guards accidental algorithmic blowups; generous bound so a loaded CI box can't flake it.
  it("evaluates a full visit in under 250 ms", () => {
    const input = { ...cases[0], question: { vaccines: TARGETS } };
    const t = performance.now();
    evaluate(input);
    expect(performance.now() - t).toBeLessThan(250);
  });
});
