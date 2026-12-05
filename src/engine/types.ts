// Shared contract from FORMATS.md (v0.3). Change FORMATS.md and this file together.

export type VaccineKey =
  | "influenza"
  | "covid_19"
  | "tbe"
  | "herpes_zoster"
  | "tetanus"
  | "dt"
  | "dt_ipv"
  | "dtpa"
  | "dtpa_ipv"
  | "pneumo_pcv13"
  | "pneumo_pcv15"
  | "pneumo_pcv20"
  | "pneumo_pcv21"
  | "pneumo_ppv23"
  | "men_acwy"
  | "men_b"
  | "rsv"
  | "other"
  | "unknown";

export type RiskCondition =
  | "heart"
  | "lung"
  | "metabolic"
  | "kidney"
  | "liver"
  | "spleen"
  | "neuro_muscular"
  | "cancer_or_transplant"
  | "nursing_home"
  | "infant_contact"
  | "health_worker";

export type Confidence = "high" | "medium" | "low";

export interface Entry {
  entry_id: string;
  vaccine: VaccineKey;
  product_raw: string | null;
  page_heading_raw: string | null;
  date_raw: string | null;
  date: string | null; // ISO date, never guessed
  date_precision: "day" | "month" | "year" | null;
  dose_label: string | null;
  lot: string | null;
  has_stamp: boolean;
  self_reported: boolean; // "lt. Pat", "recopié"
  source: { kind: "booklet"; file: string; page: number; row: number } | { kind: "manual" };
  confidence: Confidence;
  issues: string[];
  confirmed_by_pharmacist: boolean;
}

// Booklet page 1: only what the rules need. Name and street are never extracted.
export interface BookletPage1 {
  birth_date: string | null;
  allergies_raw: string | null; // shown as-is, never interpreted
  remarks_raw: string | null;
}

export interface CounterInput {
  pharmacy_canton: string; // where the pharmacy is, not the patient's address
  language: "de" | "fr";
  age: number | null;
  conditions: {
    pregnant: boolean | null;
    immunodeficient: boolean | null;
    risk_conditions: RiskCondition[] | null; // checklist ticked by the pharmacist
    contraindication_or_allergy_noted: boolean | null;
    post_exposure: boolean | null;
  };
  history_known: boolean | null;
  entries: Entry[];
  question: { vaccines: VaccineKey[] };
}

export type Status = "up_to_date" | "booster_due" | "catch_up_needed" | "information_missing";

export type Permission = "allowed" | "follow_up_only" | "not_in_cantonal_list" | "not_confirmed";

export interface Text {
  key: string; // dictionary key, same in de.json and fr.json
  params?: Record<string, string | number | string[]>;
}

export interface CalculationStep extends Text {
  source: string | null; // id in rules/sources.json
}

export interface Verdict {
  vaccine: VaccineKey;
  result: "answer";
  recommendation: {
    status: Status;
    reason: Text;
    calculation: CalculationStep[];
    sources: string[];
  };
  pharmacy: {
    canton: string;
    permission: Permission;
    min_age: number | null;
    conditions_key: string | null;
    sources: string[];
  };
  insurance: {
    as_of: string;
    covered: "yes" | "no" | "medical_order_needed" | "unknown";
    sources: string[];
  };
  doctor_needed: { value: boolean; reasons: Text[] };
  needs_review: string[]; // entry ids
  rules_version: string;
}

export interface FollowUpQuestion {
  vaccine: VaccineKey;
  result: "follow_up_question";
  question: Text & { field: string };
}

export interface Unknown {
  vaccine: VaccineKey;
  result: "unknown";
  where_to_check: Text & { url?: string };
}

export type VaccineResult = Verdict | FollowUpQuestion | Unknown;

export interface SameVisit {
  vaccines: VaccineKey[];
  same_visit: "allowed" | "interval_needed" | "unknown";
  reason: Text;
  sources: string[];
}

export interface Source {
  id: string;
  document: string;
  publisher: string;
  version: string;
  date: string;
  file: string;
  locator: { pdf_page: number } | { file: string; sheet: string; row: number };
  quote: string;
  url: string | null;
}

export interface PatientExplainer {
  vaccine: VaccineKey;
  protects_against_key: string;
  why_recommended_key: string;
  side_effects_key: string;
  sources: string[];
}
