import type { Rulebook, VisitResult } from '../../src/engine';
import type { CounterInput, Entry, ReaderIssue, Source, Target } from '../../src/engine/types';

/* ------------------------------------------------------------------ */
/* Request: frontend -> rule engine                                    */
/* ------------------------------------------------------------------ */

export const LANGS = ['de', 'fr', 'it', 'en'] as const;
export type Lang = (typeof LANGS)[number];

export const AUDIENCES = ['pharmacist', 'patient'] as const;
/** Who the wording speaks to: the pharmacist at the counter, or the patient themselves. */
export type Audience = (typeof AUDIENCES)[number];

export const VACCINE_CODES = [
  'influenza',
  'covid19',
  'tbe',
  'herpes_zoster',
  'herpes_zoster_live',
  'tetanus',
  'dt',
  'dt_ipv',
  'dtpa',
  'dtpa_ipv',
  'pneumococcal', // product not identified
  'pneumo_pcv13',
  'pneumo_pcv15',
  'pneumo_pcv20',
  'pneumo_pcv21',
  'pneumo_ppv23',
  'unknown',
  'meningococcal_acwy',
  'meningococcal_b',
  'rsv',
  'other',
] as const;
export type VaccineCode = (typeof VACCINE_CODES)[number];

/** A dose as the frontend keeps it while the pharmacist works. */
export interface Dose {
  vaccine: VaccineCode;
  product: string | null;
  date: string | null;
  date_precision: 'day' | 'month' | 'year' | 'unknown';
  /** How sure the booklet reader was. Not a confirmation: see `confirmed`. */
  confidence: 'high' | 'medium' | 'low';
  /**
   * The pharmacist confirmed this row (Mark as checked) or entered it. Rows whose reader findings are
   * only a missing stamp, or whose findings were corrected, count without it (`isDoseConfirmed`).
   */
  confirmed: boolean;
  /** Booklet reader evidence, kept in memory only. */
  reader?: {
    issues: string[];
    /** Same findings as stable codes, for localized display. Absent on older data. */
    issue_codes?: ReaderIssue[];
    has_stamp: boolean;
    self_reported: boolean;
    source: Entry['source'];
    preview?: string; // zoomed crop of the booklet line (data URL)
    correctedDate?: boolean;
    correctedProduct?: boolean;
    correctedVaccine?: boolean;
  };
}

/** Indication flags the backend takes in `conditions.indications`. */
export const INDICATIONS = [
  'influenza_risk',
  'covid_risk',
  'pneumo_risk',
  'rsv_high_risk',
  'rsv_very_high_risk',
  'men_risk',
] as const;
export type Indication = (typeof INDICATIONS)[number];

export interface ConsultationRequest {
  input: CounterInput;
}

export interface RequiredInput {
  field: string;
  blocking: boolean;
  affects: Target[];
  sources: Source[];
}

export interface EngineResponse extends VisitResult {
  required_inputs: RequiredInput[];
  infoMessages?: Rulebook['messages'];
  sources: Record<string, Source>;
}
