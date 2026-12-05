// Shared contract from FORMATS.md (v0.5). Change FORMATS.md and this file together.

export type VaccineKey =
  | "influenza"
  | "covid_19"
  | "tbe"
  | "herpes_zoster"
  | "herpes_zoster_live" // old live vaccine; the reader sets it from the product name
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
  | "risk_person_contact" // regular contact with persons from a flu risk group (Impfplan 3.1e)
  | "health_worker";

// What the pharmacist asks about: one line per recommendation in the case brief.
// "dt" is the diphtheria-tetanus booster, "pertussis" the pertussis component (dTpa).
export type Target =
  | "influenza"
  | "covid_19"
  | "tbe"
  | "herpes_zoster"
  | "dt"
  | "pertussis"
  | "pneumococcal"
  | "men_acwy"
  | "men_b"
  | "rsv";

export const TARGETS: Target[] = [
  "influenza", "covid_19", "tbe", "herpes_zoster", "dt", "pertussis", "pneumococcal", "men_acwy", "men_b", "rsv",
];

// Vaccine-specific indications. The lists differ per vaccine (e.g. BMI ≥ 40 for flu, ≥ 35 for COVID),
// so the pharmacist ticks each one against the source list shown on screen. Never derived by the tool.
export interface Indications {
  influenza_risk?: boolean | null; // Impfplan 3.1e list (incl. pregnancy, chronic disease)
  covid_risk?: boolean | null; // Impfplan 3.1k list (incl. trisomy 21)
  pneumo_risk?: boolean | null; // Impfplan 3.1h list
  rsv_high_risk?: boolean | null; // RSV bulletin, 65-74 "hohes Risiko"
  rsv_very_high_risk?: boolean | null; // RSV bulletin, 18-64 "sehr hohes Risiko"
  men_risk?: boolean | null; // Impfplan 3.1f: medical risk or exposure
}

export type Confidence = "high" | "medium" | "low";

// Stable codes for reader findings; `issues` keeps the English text for older consumers.
export type ReaderIssueCode =
  | "date_missing"
  | "date_unreadable"
  | "date_year_only"
  | "date_before_birth"
  | "date_year_unreadable"
  | "date_day_missing"
  | "date_out_of_range"
  | "date_slash"
  | "date_slash_short_year"
  | "date_short"
  | "product_missing"
  | "product_truncated"
  | "product_unrecognized"
  | "product_fuzzy"
  | "self_reported"
  | "stamp_signature_only"
  | "stamp_missing"
  | "handwritten_no_lot"
  | "marked_unclear";

export interface ReaderIssue {
  code: ReaderIssueCode;
  params?: { reason?: string }; // reason: reader's raw note, shown verbatim
}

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
  issue_codes?: ReaderIssue[]; // same order as `issues`; set by the booklet reader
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
  language: "en" | "de" | "fr"; // display only; en is the current UI, legacy inputs remain accepted
  today?: string; // ISO date, default TODAY from settings
  birth_date?: string | null; // preferred: exact age and age at each dose
  age: number | null; // fallback when the birth date is unknown
  conditions: {
    pregnant: boolean | null;
    immunodeficient: boolean | null;
    healthy_for_pharmacy?: boolean | null; // assessed against the canton's general health conditions
    autoimmune?: boolean | null; // only asked where the canton excludes it (AR, SG, ZH)
    risk_conditions: RiskCondition[] | null; // checklist ticked by the pharmacist
    indications?: Indications;
    contraindication_or_allergy_noted: boolean | null;
    post_exposure: boolean | null;
    tbe_series_verified?: boolean | null; // pharmacist verified the documented series against the product schedule
    tbe_exposure?: boolean | null; // lives in or visits a TBE risk area (all of CH except TI)
    work_or_travel?: boolean | null; // vaccination for work or travel: not paid by OKP
    covid_infection_date?: string | "none" | null; // last confirmed SARS-CoV-2 infection
  };
  history_known: boolean | null; // false = no booklet or other record at all
  entries: Entry[];
  question: { vaccines: Target[] };
}

export type Status = "up_to_date" | "booster_due" | "catch_up_needed" | "information_missing";

export type Permission =
  | "allowed"
  | "follow_up_only" // first dose by a doctor, follow-up doses in the pharmacy
  | "not_in_cantonal_list"
  | "below_min_age"
  | "not_confirmed";

export interface Text {
  key: string; // language-neutral message key
  params?: Record<string, string | number | string[]>;
}

export interface CalculationStep extends Text {
  source: string | null; // id in rules/sources.json
}

export type Coverage = "yes" | "no" | "medical_order_needed" | "unknown";

export interface Reason extends Text {
  source: string | null;
}

export interface Verdict {
  vaccine: Target;
  result: "answer";
  recommendation: {
    status: Status;
    reason: Text;
    next_dose: { date: string; earliest?: boolean } | null;
    calculation: CalculationStep[];
    sources: string[];
  };
  pharmacy: {
    canton: string;
    permission: Permission;
    min_age: number | null;
    conditions_key: string | null;
    confidence: "confirmed" | "single_source" | "outdated_source";
    sources: string[];
  };
  insurance: {
    as_of: string;
    covered: Coverage;
    reason: Text;
    sources: string[];
  };
  doctor_needed: { value: boolean; reasons: Reason[] };
  checks: Reason[]; // to check before vaccinating (e.g. active shingles healed)
  warnings: Reason[]; // open items, low-confidence sources, imprecise dates
  needs_review: string[]; // entry ids
  rules_version: string;
  info: VaccineInfo | null; // null only for rulebooks published before the info block existed
}

export interface FollowUpQuestion {
  vaccine: Target;
  result: "follow_up_question";
  question: Text & { field: string; source?: string | null };
  rules_version: string;
  info: VaccineInfo | null;
}

export interface Unknown {
  vaccine: Target;
  result: "unknown";
  where_to_check: Text & { url?: string | null; source?: string | null };
  needs_review: string[];
  rules_version: string;
  info: VaccineInfo | null;
}

export type VaccineResult = Verdict | FollowUpQuestion | Unknown;

export interface SameVisit {
  vaccines: Target[];
  same_visit: "allowed" | "interval_needed" | "unknown";
  reason: Text;
  sources: string[];
}

export type Rect = [number, number, number, number];

/** One rectangle on the cited page in PDF points, measured from the bottom left (native PDF space). */
export type PdfRect = [left: number, bottom: number, right: number, top: number];

/** PDF position, filled by scripts/build_evidence.py. Three coordinate flavors of the same
 * quote lines: `rects` (native PDF space, for pdf.js overlays), `*_pt` (PDF points, top-left),
 * and `*_rel` (0-1 of the page, so image highlights stay aligned at any render scale). */
export interface PdfLocator {
  pdf_page: number;
  rects?: PdfRect[]; // quote lines, bottom-left origin (frontend PdfPreview)
  page_size_pt?: [number, number];
  bbox_pt?: Rect; // union of rects_pt, PDF points, top-left origin
  rects_pt?: Rect[]; // one rect per text line of the quote
  bbox_rel?: Rect;
  rects_rel?: Rect[];
  snippet_src?: string; // /evidence/snippets/<id>.webp: zoomed paragraph, quote highlighted
  page_src?: string; // /evidence/pages/<doc>_pNNN.webp: full cited page
}

/** Row of the cantonal workbook (T01): the UI renders the row excerpt, no image. */
export interface TableLocator {
  file: string;
  sheet: string;
  row: number;
}

/** Web page (Infovac, L01): the quote is cut from the page text retrieved on `retrieved`. */
export interface WebLocator {
  url: string;
  retrieved: string; // ISO date
}


export interface Source {
  id: string;
  doc_id: string; // D01-D05, T01, L01 (04_Sources_metadata.xlsx); SMC_IBP = Swissmedic list of authorised vaccines
  document: string;
  publisher: string;
  version: string;
  date: string;
  file: string;
  section: string;
  locator: PdfLocator | TableLocator | WebLocator;
  quote: string; // exact copy, never paraphrased
  url: string | null;
  pdf_url?: string; // direct URL of the exact cited PDF, same-origin or CORS-enabled
  translations?: Partial<Record<"fr" | "it", string>>; // ids of the same passage in the official FR (D06) / IT (D07) plan
  lang?: "fr" | "it"; // set on a translated passage; German (D01) stays the reference
  translation_of?: string; // the German source id this passage translates
  underlying_source?: string; // cantonal rows: the cantonal text behind the table row
  underlying_date?: string;
  status?: string;
}

// ---------------------------------------------------------------- vaccine info (same for every person)

export type VaccinePlatform =
  | "inactivated_whole_virus"
  | "inactivated_split_or_subunit"
  | "mrna"
  | "subunit_adjuvanted"
  | "toxoid"
  | "toxoid_combination"
  | "polysaccharide"
  | "conjugate"
  | "protein"
  | "protein_adjuvanted"
  | "live_attenuated";

/** A text block: message key (rulebook.messages, DE + FR) plus the sources it is based on. */
export interface InfoBlock extends Text {
  sources: string[];
}

/** One Swissmedic-authorised product. Listed alphabetically, never rated or ranked. */
export interface Product {
  name: string; // exact Swissmedic designation
  holder: string; // marketing authorisation holder
  authorisation_number: number;
  first_authorised: string | null; // ISO date, first authorisation in CH
  atc: string;
  vaccine_type: VaccinePlatform;
  components?: "dT" | "dT-IPV" | "dTpa" | "dTpa-IPV";
  source: string; // SWISSMEDIC_<authorisation>_<dosage>
}

/** Background on the vaccine, attached to every result. Does not influence the verdict. */
export interface VaccineInfo {
  disease: InfoBlock; // what it protects against
  vaccine_type: VaccinePlatform[];
  how_it_works: InfoBlock;
  side_effects: {
    common: Text[];
    rare: Text[];
    note: Text | null;
    sources: string[];
  };
  history: InfoBlock & { earliest_authorisation_ch: { date: string; source: string } | null };
  products: Product[];
  products_note: Text; // "all authorised products, alphabetical, no rating"
  products_remark: InfoBlock | null; // e.g. dT: no plain dT vaccine available
}
