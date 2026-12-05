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
  dt: 'dt',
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
};

function toEntries(doses: StoredDose[], historyKnown: boolean | null): Entry[] {
  return doses.map((dose) => ({
    entry_id: dose.id,
    vaccine: ENTRY_VACCINE[dose.vaccine],
    product_raw: dose.product,
    page_heading_raw: null,
    date_raw: dose.date,
    date: dose.date_precision === 'day' ? dose.date : null,
    date_precision: dose.date_precision === 'unknown' ? null : dose.date_precision,
    dose_label: null,
    lot: null,
    has_stamp: false,
    self_reported: historyKnown === false && dose.origin === 'manual',
    // The review UI records the pharmacist's transcription. Image provenance will
    // come from the booklet reader when it supplies the original file/page/row.
    source: { kind: 'manual' },
    confidence: dose.confidence,
    issues: [],
    confirmed_by_pharmacist: dose.origin === 'manual' || dose.confidence !== 'low',
  }));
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
