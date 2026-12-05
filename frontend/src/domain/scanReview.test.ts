import { describe, expect, it } from 'vitest';
import { DICTS } from '../i18n';
import { LANGS } from '../types';
import type { Dose } from '../types';
import { correctionBaseline, doseNeedsConfirmation, isDateCorrection, isDoseConfirmed, scanBlocker, scanExclusion, scanTier } from './scanReview';

type Reader = NonNullable<Dose['reader']>;
const scanned = (codes: string[], reader: Partial<Reader> = {}, over: Partial<Dose> = {}): Dose => ({
  vaccine: 'covid19', product: 'Comirnaty', date: '2021-04-28', date_precision: 'day', confidence: 'medium', confirmed: false,
  reader: {
    issues: codes, issue_codes: codes.map((code) => ({ code })) as Reader['issue_codes'], has_stamp: true, self_reported: false,
    source: { kind: 'booklet', file: 'B3.jpg', page: 3, row: 1 }, ...reader,
  },
  ...over,
});

describe('rows the pharmacist must confirm', () => {
  it('counts a row whose only finding is the stamp as read', () => {
    expect(doseNeedsConfirmation(scanned(['stamp_missing']))).toBe(false);
    expect(doseNeedsConfirmation(scanned(['stamp_signature_only']))).toBe(false);
    expect(doseNeedsConfirmation(scanned([], {}, { confidence: 'high' }))).toBe(false);
  });

  it('asks for confirmation when any other finding could change the vaccine or the date', () => {
    expect(doseNeedsConfirmation(scanned(['product_fuzzy']))).toBe(true);
    expect(doseNeedsConfirmation(scanned(['date_slash', 'stamp_missing']))).toBe(true);
    expect(doseNeedsConfirmation(scanned(['date_year_only', 'stamp_missing']))).toBe(true);
    expect(doseNeedsConfirmation(scanned(['marked_unclear']))).toBe(true);
  });

  it('asks for confirmation of self-reported, undated or unclassified rows', () => {
    expect(doseNeedsConfirmation(scanned([], { self_reported: true }))).toBe(true);
    expect(doseNeedsConfirmation(scanned([], {}, { date: null }))).toBe(true);
    expect(doseNeedsConfirmation(scanned([], {}, { vaccine: 'unknown' }))).toBe(true);
  });

  it('clears only the findings of the field the pharmacist corrected', () => {
    // Missing date on an unstamped row: entering the date resolves it, the stamp stays a note.
    expect(doseNeedsConfirmation(scanned(['date_missing', 'stamp_missing'], { correctedDate: true }))).toBe(false);
    expect(doseNeedsConfirmation(scanned(['product_unrecognized'], { correctedVaccine: true }))).toBe(false);
    // Each correction leaves the other field's findings open.
    expect(doseNeedsConfirmation(scanned(['date_slash', 'product_fuzzy'], { correctedDate: true }))).toBe(true);
    expect(doseNeedsConfirmation(scanned(['date_slash', 'product_fuzzy'], { correctedVaccine: true }))).toBe(true);
  });

  it('never clears self-reported, handwritten or unclear rows by editing fields', () => {
    const all = { correctedDate: true, correctedVaccine: true };
    expect(doseNeedsConfirmation(scanned([], { ...all, self_reported: true }))).toBe(true);
    expect(doseNeedsConfirmation(scanned(['handwritten_no_lot'], all))).toBe(true);
    expect(doseNeedsConfirmation(scanned(['marked_unclear'], all))).toBe(true);
  });

  it('treats an unspecified pneumococcal product like an unknown vaccine', () => {
    expect(doseNeedsConfirmation(scanned([], { correctedVaccine: true }, { vaccine: 'pneumococcal' }))).toBe(true);
  });

  it('treats any finding as needing confirmation when codes are missing', () => {
    expect(doseNeedsConfirmation(scanned([], { issues: ['no stamp or signature'], issue_codes: undefined }))).toBe(true);
    expect(doseNeedsConfirmation(scanned([], { issues: [], issue_codes: undefined, correctedDate: true }, { confidence: 'low' }))).toBe(true);
  });

  it('uses the confidence for rows without reader evidence, so a demo row can be checked', () => {
    expect(doseNeedsConfirmation({ ...scanned([]), reader: undefined, confidence: 'low' })).toBe(true);
    expect(doseNeedsConfirmation({ ...scanned([]), reader: undefined, confidence: 'medium' })).toBe(false);
  });

  it('sends a row as confirmed once the pharmacist checks it', () => {
    expect(isDoseConfirmed(scanned(['product_fuzzy']))).toBe(false);
    expect(isDoseConfirmed(scanned(['product_fuzzy'], {}, { confirmed: true }))).toBe(true);
    expect(isDoseConfirmed(scanned(['stamp_missing']))).toBe(true);
  });

  it('never sends a row without a date or vaccine type as confirmed', () => {
    expect(isDoseConfirmed(scanned([], {}, { confirmed: true, date: null }))).toBe(false);
    expect(isDoseConfirmed(scanned([], {}, { confirmed: true, vaccine: 'unknown' }))).toBe(false);
    expect(isDoseConfirmed(scanned([], {}, { confirmed: true, vaccine: 'pneumococcal' }))).toBe(false);
  });

  it('counts only a new exact date as a correction of the reading', () => {
    const exact = scanned(['date_slash'], {}, { date: '2015-04-03', date_precision: 'day' });
    expect(isDateCorrection({ iso: '2015-04-03', precision: 'day' }, correctionBaseline(exact))).toBe(false);
    expect(isDateCorrection({ iso: '2015-03-04', precision: 'day' }, correctionBaseline(exact))).toBe(true);
    expect(isDateCorrection({ iso: '2015-04-01', precision: 'month' }, correctionBaseline(exact))).toBe(false);
  });

  it('accepts the 1st as a correction of a month- or year-only reading', () => {
    const yearOnly = scanned(['date_year_only'], {}, { date: '2016-01-01', date_precision: 'year' });
    expect(correctionBaseline(yearOnly)).toBeNull();
    expect(isDateCorrection({ iso: '2016-01-01', precision: 'day' }, correctionBaseline(yearOnly))).toBe(true);
  });

  it('keeps an earlier correction when a saved scan is reopened', () => {
    const corrected = scanned(['date_slash'], { correctedDate: true }, { date: '2021-05-15', date_precision: 'day' });
    expect(correctionBaseline(corrected)).toBeNull();
    expect(isDateCorrection({ iso: '2021-05-15', precision: 'day' }, correctionBaseline(corrected))).toBe(true);
  });
});

const TODAY = '2026-12-05';
const entry = (over: Partial<Parameters<typeof scanBlocker>[0]>) =>
  ({ vaccine: 'dt', date: '1990-07-02', confirmed_by_pharmacist: true, ...over });

describe('scan review blockers', () => {
  it('lets a complete, confirmed entry through', () => {
    expect(scanBlocker(entry({}), TODAY, '1959-08-02')).toBeNull();
  });

  it('blocks what the engine cannot use', () => {
    expect(scanBlocker(entry({ vaccine: 'unknown' }), TODAY)).toBe('vaccine');
    expect(scanBlocker(entry({ date: null }), TODAY)).toBe('date');
    expect(scanBlocker(entry({ date: '2027-01-01' }), TODAY)).toBe('date');
    expect(scanBlocker(entry({ confirmed_by_pharmacist: false }), TODAY)).toBe('confirm');
  });

  it('names a date before the date of birth', () => {
    expect(scanBlocker(entry({ date: '1984-05-14' }), TODAY, '2026-12-03')).toBe('beforeBirth');
  });

  it('accepts a confirmed year-only date, compared by the known part only', () => {
    expect(scanBlocker(entry({ date: '1968' }), TODAY, '1948-06-11')).toBeNull();
    expect(scanBlocker(entry({ date: '1959' }), TODAY, '1959-08-02')).toBeNull();
  });
});

describe('scan review tiers', () => {
  it('is red when the engine is blocked, whatever else applies', () => {
    expect(scanTier({ blocker: 'date', optionalIssues: 0, checked: true })).toBe('block');
  });

  it('is orange for optional notes such as a missing stamp, until checked', () => {
    expect(scanTier({ blocker: null, optionalIssues: 1, checked: false })).toBe('check');
    expect(scanTier({ blocker: null, optionalIssues: 1, checked: true })).toBe('clear');
  });

  it('asks nothing of a clean row', () => {
    expect(scanTier({ blocker: null, optionalIssues: 0, checked: false })).toBe('clear');
  });
});

const row = (over: Partial<Parameters<typeof scanExclusion>[0]>) =>
  scanExclusion({ scanned: true, editing: false, vaccineUnclear: false, needsReview: false, ...over });

describe('scan review exclusion', () => {
  it('lets the pharmacist leave a flagged scanned row uncounted', () => {
    expect(row({ needsReview: true })).toBe('exclude');
  });

  it('asks for no decision on rows read cleanly', () => {
    expect(row({})).toBeNull();
  });

  it('calls an unclear vaccine "not a vaccination", also when editing', () => {
    expect(row({ vaccineUnclear: true, needsReview: true })).toBe('notVaccination');
    expect(row({ vaccineUnclear: true, editing: true })).toBe('notVaccination');
  });

  it('keeps Delete as the only removal when editing saved entries', () => {
    expect(row({ editing: true, needsReview: true })).toBeNull();
  });

  it('never offers exclusion for rows typed by hand', () => {
    expect(row({ scanned: false, needsReview: true, vaccineUnclear: true })).toBeNull();
  });

  it('has distinct review wording in every language', () => {
    for (const lang of LANGS) {
      const ui = DICTS[lang].ui;
      for (const key of ['scanExclude', 'scanExcluded', 'scanNotVaccination', 'scanRestoreEntry', 'scanToReview', 'scanToReviewTargets', 'scanOptional', 'scanDeclared', 'scanYearOnly', 'scanMonthOnly'] as const) {
        expect(ui[key], `${lang}.${key}`).toBeTruthy();
      }
      expect(ui.scanExclude, lang).not.toBe(ui.scanNotVaccination);
      expect(ui.scanExcluded, lang).not.toBe(ui.scanNotVaccination);
    }
  });

  it('offers "Don’t count" as the optional way out for unstamped entries', () => {
    for (const lang of LANGS) {
      const { scanIssue, scanExclude } = DICTS[lang].ui;
      for (const issue of ['signatureOnly', 'noStamp'] as const) {
        expect(scanIssue[issue], `${lang}.${issue}`).toContain(scanExclude);
      }
    }
  });
});
