import { describe, expect, it } from 'vitest';
import { PARAM_BY_ID } from './params';
import { maskDate, optionsFor, parseDate, yearsBetween } from './parse';

const TODAY = '2027-01-15';

describe('parseDate', () => {
  it.each([
    ['14.03.1958', '1958-03-14'],
    ['14/3/58', '1958-03-14'],
    ['14031958', '1958-03-14'],
    ['1958-03-14', '1958-03-14'],
    ['2.5.13', '2013-05-02'],
  ])('reads %s', (text, iso) => {
    expect(parseDate(text, TODAY)).toEqual({ iso, precision: 'day' });
  });

  it('rejects impossible dates', () => {
    expect(parseDate('31.02.2020', TODAY)).toBeNull();
    expect(parseDate('hello', TODAY)).toBeNull();
  });

  it('reads partial dates only when allowed', () => {
    expect(parseDate('2016', TODAY)).toBeNull();
    expect(parseDate('2016', TODAY, true)).toEqual({ iso: '2016-01-01', precision: 'year' });
    expect(parseDate('11.2023', TODAY, true)).toEqual({ iso: '2023-11-01', precision: 'month' });
  });

  it('masks digits into dd.mm.yyyy', () => {
    expect(maskDate('1403')).toBe('14.03');
    expect(maskDate('14031958')).toBe('14.03.1958');
    expect(maskDate('1958-03-14')).toBe('1958-03-14');
  });

  it('counts completed years', () => {
    expect(yearsBetween('1958-03-14', '2027-01-15')).toBe(68);
    expect(yearsBetween('1958-03-14', '2027-03-14')).toBe(69);
  });
});

describe('options', () => {
  it('offers "unknown" only where the backend takes null', () => {
    expect(optionsFor(PARAM_BY_ID['conditions.tbe_exposure'], 'en').map((o) => o.value)).toEqual([true, false, null]);
    expect(optionsFor(PARAM_BY_ID.history_known, 'en').map((o) => o.value)).toEqual([true, false]);
  });

  it('labels every option in every language', () => {
    for (const lang of ['de', 'fr', 'it', 'en'] as const) {
      for (const id of ['visit_reason', 'risk_screen', 'risk_groups'] as const) {
        for (const o of optionsFor(PARAM_BY_ID[id], lang)) expect(o.label).not.toBe(o.key);
      }
    }
  });
});
