import type { Preset } from '../store';

/** Prepared cases for the live demo. Each stops where the engine starts asking. */
export const PRESETS: Preset[] = [
  {
    id: 'senior',
    canton: 'ZH',
    date: '2027-01-15',
    steps: [
      ['birth_date', '1958-03-14'],
      ['visit_reason', 'routine'],
      ['history_known', true],
      ['risk_screen', []],
      ['risk_groups', ['influenza_risk', 'covid_risk']],
    ],
    scanned: [
      { vaccine: 'tbe', product: 'Encepur N', date: '2008-04-11', date_precision: 'day', confidence: 'high', confirmed: true },
      { vaccine: 'tbe', product: 'Encepur N', date: '2008-05-16', date_precision: 'day', confidence: 'high', confirmed: true },
      { vaccine: 'tbe', product: 'Encepur N', date: '2009-03-20', date_precision: 'day', confidence: 'high', confirmed: true },
      { vaccine: 'dtpa', product: 'Boostrix', date: '2013-05-02', date_precision: 'day', confidence: 'high', confirmed: true },
      { vaccine: 'pneumo_pcv13', product: 'Prevenar 13', date: '2016-01-01', date_precision: 'year', confidence: 'low', confirmed: false },
      { vaccine: 'covid19', product: 'Comirnaty', date: '2023-11-01', date_precision: 'month', confidence: 'medium', confirmed: true },
      { vaccine: 'influenza', product: 'Fluarix Tetra', date: '2025-10-28', date_precision: 'day', confidence: 'high', confirmed: true },
    ],
  },
  {
    id: 'pregnant',
    canton: 'AG',
    date: '2027-01-15',
    steps: [
      ['birth_date', '1995-06-22'],
      ['visit_reason', 'patient_request'],
      ['history_known', true],
      ['entries', { vaccine: 'dtpa', product: 'dTpa', date: '2015-09-10', date_precision: 'day', confidence: 'high', confirmed: true }],
      ['risk_screen', ['pregnant']],
      ['risk_groups', []],
    ],
  },
  {
    id: 'student',
    canton: 'GE',
    date: '2027-01-15',
    steps: [
      ['birth_date', '2007-09-03'],
      ['visit_reason', 'injury'],
      ['history_known', false],
      ['risk_screen', []],
      ['risk_groups', []],
    ],
  },
];
