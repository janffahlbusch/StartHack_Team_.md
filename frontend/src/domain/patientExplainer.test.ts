import { describe, expect, it } from 'vitest';
import { TARGETS, type VaccineResult, type Verdict } from '../../../src/engine/types';
import products from '../../../rules/vaccine_products.json';
import herpesRules from '../../../rules/vaccines/herpes_zoster.json';
import influenzaRules from '../../../rules/vaccines/influenza.json';
import pertussisRules from '../../../rules/vaccines/pertussis.json';
import pneumoRules from '../../../rules/vaccines/pneumococcal.json';
import rsvRules from '../../../rules/vaccines/rsv.json';
import { PATIENT_COPY, PATIENT_REASONS, SIDE_EFFECT_TRANSLATIONS } from '../i18n/patientExplainer';
import { LANGS } from '../types';
import { explain, patientReason, sideEffects } from './patientExplainer';

function verdict(vaccine: Verdict['vaccine'], status: Verdict['recommendation']['status'], reason: Verdict['recommendation']['reason']): Verdict {
  return {
    vaccine,
    result: 'answer',
    recommendation: { status, reason, next_dose: null, calculation: [], sources: ['RULE_A'] },
    pharmacy: { canton: 'ZH', permission: 'allowed', min_age: 16, conditions_key: null, confidence: 'confirmed', sources: [] },
    insurance: { as_of: '2027-01-01', covered: 'yes', reason: { key: 'ins.influenza_risk' }, sources: [] },
    doctor_needed: { value: false, reasons: [] },
    checks: [],
    warnings: [],
    needs_review: [],
    rules_version: 'test',
    info: null,
  };
}

const placeholders = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();

describe('side effects from rules/vaccine_info', () => {
  it.each(TARGETS)('%s: listed in all four languages, each with a web source', (target) => {
    for (const lang of LANGS) {
      const effects = sideEffects(target, lang)!;
      expect(effects.common.length, `${target} ${lang}`).toBeGreaterThan(0);
      for (const text of [...effects.common, ...effects.rare, effects.note ?? '']) expect(text).not.toMatch(/^info\./);
      expect(effects.sources.length).toBeGreaterThan(0);
      for (const source of effects.sources) expect(source.url).toMatch(/^https:\/\/www\.infovac\.ch\//);
    }
  });

  it('German and French give the same list; EN/IT are marked as translations', () => {
    for (const target of TARGETS) {
      const de = sideEffects(target, 'de')!;
      const fr = sideEffects(target, 'fr')!;
      expect([fr.common.length, fr.rare.length, !!fr.note]).toEqual([de.common.length, de.rare.length, !!de.note]);
      expect(de.translated || fr.translated).toBe(false);
      expect(sideEffects(target, 'it')!.translated).toBe(true);
    }
  });

  it('has an English and Italian translation for every side-effect text, not the German fallback', () => {
    for (const target of TARGETS) {
      const de = sideEffects(target, 'de')!;
      const en = sideEffects(target, 'en')!;
      expect(en.common.filter((text) => de.common.includes(text) && text !== 'Nausea')).toEqual([]);
    }
    expect(Object.values(SIDE_EFFECT_TRANSLATIONS).every((t) => t.en.trim() && t.it.trim())).toBe(true);
  });

  it('names no vaccine product or brand', () => {
    const brands = [...new Set(Object.values(products.products).flat().map((p) => p.name.split(/[\s,]/)[0].toLowerCase()))]
      .filter((word) => word.length > 3);
    const texts = [
      ...TARGETS.flatMap((target) => LANGS.flatMap((lang) => {
        const e = sideEffects(target, lang)!;
        return [...e.common, ...e.rare, e.note ?? ''];
      })),
      ...Object.values(PATIENT_REASONS).flatMap((t) => Object.values(t)),
    ].join(' ').toLowerCase();
    expect(brands.filter((brand) => texts.includes(brand))).toEqual([]);
  });
});

describe('patient reason sentences', () => {
  it('exist in all four languages with the same placeholders', () => {
    for (const [key, texts] of Object.entries(PATIENT_REASONS)) {
      for (const lang of LANGS) {
        expect(texts[lang]?.trim(), `${key} ${lang}`).toBeTruthy();
        expect(placeholders(texts[lang]), `${key} ${lang}`).toEqual(placeholders(texts.de));
      }
    }
    for (const lang of LANGS) expect(Object.keys(PATIENT_COPY[lang]).sort()).toEqual(Object.keys(PATIENT_COPY.de).sort());
  });

  it('quote the age thresholds of the rule files', () => {
    const ages: [string, number][] = [
      ['influenza.due_age', influenzaRules.recommended_from_age.value],
      ['herpes_zoster.start_series', herpesRules.recommended_from_age.value],
      ['pneumococcal.one_dose_age', pneumoRules.recommended_from_age.value],
      ['rsv.one_dose_age', rsvRules.recommended_from_age.value],
      ['pertussis.due_at_25', pertussisRules.recommended_at_age.value],
    ];
    for (const [key, age] of ages) for (const lang of LANGS) expect(PATIENT_REASONS[key][lang], `${key} ${lang}`).toContain(String(age));
  });

  it('formats dates the Swiss way and falls back to a neutral sentence', () => {
    expect(patientReason({ key: 'dt.booster_due', params: { due_since: '2025-03-01' } }, 'de', true)).toContain('01.03.2025');
    expect(patientReason({ key: 'unknown.key' }, 'fr', true)).toBe('Recommandé pour vous selon le plan de vaccination suisse.');
    expect(patientReason({ key: 'rsv.not_recommended' }, 'de', false)).toBe('Für Sie derzeit nicht routinemässig empfohlen.');
  });
});

describe('explain', () => {
  const values = {
    birth_date: '1970-02-01',
    consultation_date: '2026-12-05',
    'conditions.indications.influenza_risk': true,
    'conditions.indications.covid_risk': true,
  };

  it('names age and the matching risk group when the reason rests on risk', () => {
    const why = explain(verdict('influenza', 'catch_up_needed', { key: 'influenza.due_risk' }), values, 'de')!;
    expect(why.due).toBe(true);
    expect(why.text).toContain('erhöhtem Risiko');
    expect(why.facts).toEqual(['Alter 56', 'Risikogruppe Grippe']);
    expect(why.sources).toEqual(['RULE_A']);
  });

  it('does not list risk groups that the reason does not use', () => {
    const why = explain(verdict('influenza', 'catch_up_needed', { key: 'influenza.due_age' }), values, 'fr')!;
    expect(why.facts).toEqual(['56 ans']);
  });

  it('names the infant contact behind a pertussis recommendation', () => {
    const why = explain(
      verdict('pertussis', 'booster_due', { key: 'pertussis.infant_contact_due' }),
      { ...values, 'conditions.risk_conditions': ['infant_contact', 'health_worker'] },
      'en',
    )!;
    expect(why.facts).toEqual(['Age 56', 'Regular contact with infants under 6 months']);
  });

  it('describes the status instead of a recommendation when nothing is due', () => {
    const why = explain(verdict('tbe', 'up_to_date', { key: 'tbe.protected_until', params: { next: '2030-01-19' } }), values, 'it')!;
    expect(why.due).toBe(false);
    expect(why.text).toContain('19.01.2030');
  });

  it('waits for an engine answer', () => {
    const question: VaccineResult = { vaccine: 'tbe', result: 'follow_up_question', question: { key: 'ask.x', field: 'conditions.tbe_exposure' }, rules_version: 't', info: null };
    expect(explain(question, values, 'de')).toBeNull();
    expect(explain(undefined, values, 'de')).toBeNull();
  });
});
