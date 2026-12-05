// Shared builders for engine tests. Booklet data is from the organizer's fictional samples only.
import { buildRulebook } from "../../scripts/build_rulebook.mjs";
import { evaluate as evaluateWith, evaluateVisit as evaluateVisitWith } from "../../src/engine";
import type { CounterInput, Entry, VaccineKey } from "../../src/engine/types";

/** The rulebook built from rules/ exactly as it would be published to Supabase. */
export const RULEBOOK = buildRulebook();
export const evaluate = (input: CounterInput) => evaluateWith(input, RULEBOOK);
export const evaluateVisit = (input: CounterInput) => evaluateVisitWith(input, RULEBOOK);

let n = 0;
export function entry(vaccine: VaccineKey, date: string | null, extra: Partial<Entry> = {}): Entry {
  n += 1;
  return {
    entry_id: extra.entry_id ?? `e${n}`,
    vaccine,
    product_raw: null,
    page_heading_raw: null,
    date_raw: date,
    date,
    date_precision: date ? "day" : null,
    dose_label: null,
    lot: null,
    has_stamp: true,
    self_reported: false,
    source: { kind: "manual" },
    confidence: "high",
    issues: [],
    confirmed_by_pharmacist: true,
    ...extra,
  };
}

/** A healthy adult with every gate answered "no". Override what the case needs. */
export type PersonOverrides = Partial<Omit<CounterInput, "conditions">> & { conditions?: Partial<CounterInput["conditions"]> };

export function person(over: PersonOverrides = {}): CounterInput {
  const { conditions, ...rest } = over;
  return {
    pharmacy_canton: "ZH",
    language: "de",
    today: "2026-12-05",
    birth_date: null,
    age: null,
    history_known: true,
    entries: [],
    question: { vaccines: [] },
    ...rest,
    conditions: {
      pregnant: false,
      immunodeficient: false,
      autoimmune: false,
      healthy_for_pharmacy: true,
      risk_conditions: [],
      indications: {},
      contraindication_or_allergy_noted: false,
      post_exposure: false,
      tbe_exposure: true,
      work_or_travel: false,
      covid_infection_date: "none",
      ...conditions,
    },
  };
}

/** B1 Meier (ZH), born 1992-03-14: DTP series, dT 2006, dTpa 2017, TBE 2015/2015/2016. */
export const B1_ENTRIES: Entry[] = [
  entry("dtpa_ipv", "1992-06-16", { entry_id: "B1-p2-r1" }),
  entry("dtpa_ipv", "1992-08-20", { entry_id: "B1-p2-r2" }),
  entry("dtpa_ipv", "1992-10-22", { entry_id: "B1-p2-r3" }),
  entry("dtpa_ipv", "1993-11-05", { entry_id: "B1-p2-r4" }),
  entry("dtpa_ipv", "1997-09-12", { entry_id: "B1-p2-r5" }),
  entry("dt", "2006-10-03", { entry_id: "B1-p2-r6" }),
  entry("dtpa", "2017-05-22", { entry_id: "B1-p2-r7" }),
  entry("tbe", "2015-04-03", { entry_id: "B1-p4-r1" }),
  entry("tbe", "2015-05-08", { entry_id: "B1-p4-r2" }),
  entry("tbe", "2016-01-19", { entry_id: "B1-p4-r3" }),
];
