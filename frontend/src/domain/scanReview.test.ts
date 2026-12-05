import { describe, expect, it } from 'vitest';
import { DICTS } from '../i18n';
import { LANGS } from '../types';
import { scanExclusion } from './scanReview';

const row = (over: Partial<Parameters<typeof scanExclusion>[0]>) =>
  scanExclusion({ scanned: true, editing: false, vaccineUnclear: false, needsReview: false, detailsToggled: false, ...over });

describe('scan review exclusion', () => {
  it('lets the pharmacist leave a flagged scanned row uncounted', () => {
    expect(row({ needsReview: true })).toBe('exclude');
  });

  it('offers exclusion for any scanned row whose details are open', () => {
    expect(row({ detailsToggled: true })).toBe('exclude');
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

  it('has distinct exclusion wording in every language', () => {
    for (const lang of LANGS) {
      const ui = DICTS[lang].ui;
      for (const key of ['scanExclude', 'scanExcluded', 'scanNotVaccination', 'scanRestoreEntry', 'scanToReview', 'scanYearOnly', 'scanKeepDeclared', 'scanKeptDeclared'] as const) {
        expect(ui[key], `${lang}.${key}`).toBeTruthy();
      }
      expect(ui.scanExclude, lang).not.toBe(ui.scanNotVaccination);
      expect(ui.scanExcluded, lang).not.toBe(ui.scanNotVaccination);
    }
  });

  it('tells the pharmacist what to choose for unstamped and self-reported entries', () => {
    for (const lang of LANGS) {
      const { scanIssue, scanExclude } = DICTS[lang].ui;
      for (const issue of ['signatureOnly', 'noStamp', 'selfReported'] as const) {
        expect(scanIssue[issue], `${lang}.${issue}`).toContain(scanExclude);
      }
    }
  });
});
