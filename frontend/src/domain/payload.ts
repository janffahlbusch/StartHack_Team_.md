import { isDoseConfirmed } from './scanReview';
import { TARGETS, type CounterInput, type Entry, type VaccineKey } from '../../../src/engine/types';
import { INDICATIONS, type ConsultationRequest, type Dose, type Lang, type VaccineCode } from '../types';
import type { ParamId } from './params';

export interface StoredDose extends Dose {
  id: string;
  origin: 'scan' | 'manual';
}

export type Values = Partial<Record<ParamId, unknown>>;

export interface PayloadInput {
  lang: Lang;
  values: Values;
  doses: StoredDose[];
}

const ENTRY_VACCINE: Record<VaccineCode, VaccineKey> = {
  influenza: 'influenza',
  covid19: 'covid_19',
  tbe: 'tbe',
  herpes_zoster: 'herpes_zoster',
  herpes_zoster_live: 'herpes_zoster_live',
  tetanus: 'tetanus',
  dt: 'dt',
  dt_ipv: 'dt_ipv',
  dtpa: 'dtpa',
  dtpa_ipv: 'dtpa_ipv',
  pneumococcal: 'unknown',
  pneumo_pcv13: 'pneumo_pcv13',
  pneumo_pcv15: 'pneumo_pcv15',
  pneumo_pcv20: 'pneumo_pcv20',
  pneumo_pcv21: 'pneumo_pcv21',
  pneumo_ppv23: 'pneumo_ppv23',
  unknown: 'unknown',
  meningococcal_acwy: 'men_acwy',
  meningococcal_b: 'men_b',
  rsv: 'rsv',
  other: 'other',
};

// The UI keeps imprecise dates padded ("2013-06-01" + month); the engine takes only the known parts.
function entryDate(dose: Dose): string | null {
  if (!dose.date) return null;
  if (dose.date_precision === 'day') return dose.date;
  if (dose.date_precision === 'month') return dose.date.slice(0, 7);
  if (dose.date_precision === 'year') return dose.date.slice(0, 4);
  return null;
}

export function entryReviewFields(dose: Dose) {
  const date = entryDate(dose);
  return {
    vaccine: ENTRY_VACCINE[dose.vaccine],
    date,
    date_precision: date ? (dose.date_precision as Entry['date_precision']) : null,
    confirmed_by_pharmacist: isDoseConfirmed(dose),
  };
}

function toEntries(doses: StoredDose[], historyKnown: boolean | null): Entry[] {
  return doses.map((dose) => {
    const reviewFields = entryReviewFields(dose);
    return {
      ...reviewFields,
      entry_id: dose.id,
      product_raw: dose.product,
      page_heading_raw: null,
      date_raw: dose.date,
      dose_label: null,
      lot: null,
      has_stamp: dose.reader?.has_stamp ?? false,
      self_reported: dose.reader?.self_reported ?? (historyKnown === false && dose.origin === 'manual'),
      source: dose.reader?.source ?? { kind: 'manual' },
      confidence: dose.confidence,
      issues: dose.reader?.issues ?? [],
      confirmed_by_pharmacist: dose.origin === 'manual' || reviewFields.confirmed_by_pharmacist,
    };
  });
}

export function buildPayload({ lang, values, doses }: PayloadInput): ConsultationRequest {
  const v = <T>(id: ParamId): T | null => (values[id] ?? null) as T | null;
  const historyKnown = v<boolean>('history_known');
  const indications: NonNullable<CounterInput['conditions']['indications']> = {};
  for (const k of INDICATIONS) {
    const value = v<boolean>(`conditions.indications.${k}`);
    if (value !== null) indications[k] = value;
  }

  return {
    input: {
      pharmacy_canton: v<string>('canton') ?? '',
      language: lang === 'it' ? 'en' : lang,
      today: v<string>('consultation_date') ?? '',
      birth_date: v('birth_date'),
      age: null,
      history_known: historyKnown,
      entries: toEntries(doses, historyKnown),
      question: { vaccines: [...TARGETS] },
      conditions: {
        pregnant: v('conditions.pregnant'),
        immunodeficient: v('conditions.immunodeficient'),
        autoimmune: v('conditions.autoimmune'),
        healthy_for_pharmacy: v('conditions.healthy_for_pharmacy'),
        risk_conditions: v('conditions.risk_conditions'),
        indications,
        contraindication_or_allergy_noted: v('conditions.contraindication_or_allergy_noted'),
        post_exposure: v('conditions.post_exposure'),
        tbe_exposure: v('conditions.tbe_exposure'),
        tbe_series_verified: v('conditions.tbe_series_verified'),
        work_or_travel: v('conditions.work_or_travel'),
        covid_infection_date: v('conditions.covid_infection_date'),
      },
    },
  };
}
