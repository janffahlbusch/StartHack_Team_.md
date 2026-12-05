import { SAMPLE_BOOKLET } from '../api/bookletReader';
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
    scanned: SAMPLE_BOOKLET,
  },
  {
    id: 'pregnant',
    canton: 'AG',
    date: '2027-01-15',
    steps: [
      ['birth_date', '1995-06-22'],
      ['visit_reason', 'patient_request'],
      ['history_known', true],
      ['entries', { vaccine: 'dtpa', product: 'Boostrix', date: '2015-09-10', date_precision: 'day', confidence: 'high' }],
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
