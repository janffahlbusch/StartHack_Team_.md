import { describe, expect, it } from 'vitest';
import { DICTS } from '../i18n';
import { LANGS } from '../types';
import { readerNeedsConfirmation, scanBlocker, scanExclusion, scanTier } from './scanReview';

const read = (codes: string[], over: Partial<Parameters<typeof readerNeedsConfirmation>[0]> = {}) => ({
  confidence: 'medium', date: '2021-04-28', vaccine: 'covid_19', self_reported: false,
  issues: codes, issue_codes: codes.map((code) => ({ code })), ...over,
});

describe('reader rows the pharmacist must confirm', () => {
  it('counts a row whose only finding is the stamp as read', () => {
    expect(readerNeedsConfirmation(read(['stamp_missing']))).toBe(false);
    expect(readerNeedsConfirmation(read(['stamp_signature_only']))).toBe(false);
    expect(readerNeedsConfirmation(read([], { confidence: 'high' }))).toBe(false);
  });

  it('asks for confirmation when any other finding could change the vaccine or the date', () => {
    expect(readerNeedsConfirmation(read(['product_fuzzy']))).toBe(true);
    expect(readerNeedsConfirmation(read(['date_slash', 'stamp_missing']))).toBe(true);
    expect(readerNeedsConfirmation(read(['date_year_only', 'stamp_missing']))).toBe(true);
  });

  it('asks for confirmation of self-reported, low, undated or unclassified rows', () => {
    expect(readerNeedsConfirmation(read([], { self_reported: true }))).toBe(true);
    expect(readerNeedsConfirmation(read([], { confidence: 'low' }))).toBe(true);
    expect(readerNeedsConfirmation(read([], { date: null }))).toBe(true);
    expect(readerNeedsConfirmation(read([], { vaccine: 'unknown' }))).toBe(true);
  });

  it('treats any finding as needing confirmation when codes are missing', () => {
    expect(readerNeedsConfirmation(read([], { issues: ['no stamp or signature'], issue_codes: undefined }))).toBe(true);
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
