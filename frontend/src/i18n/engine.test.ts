import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LANGS } from '../types';
import { ENGINE_MESSAGES, formatRuleText } from './engine';

// Every message key the rules engine can emit, collected from its source so a new key
// cannot reach the UI untranslated.
const engineDir = new URL('../../../src/engine/', import.meta.url);
const engineSource = readdirSync(engineDir)
  .filter((file) => file.endsWith('.ts') && !file.endsWith('.d.ts'))
  .map((file) => readFileSync(new URL(file, engineDir), 'utf8'))
  .join('\n');

const PREFIXES = 'calc|check|doctor|ins|pharmacy|warn|status|coadmin|influenza|covid_19|tbe|herpes_zoster|dt|pertussis|pneumococcal|men_acwy|men_b|rsv';
const literalKeys = [...engineSource.matchAll(new RegExp(`["'\`]((?:${PREFIXES})\\.[a-z0-9_.]+)["'\`]`, 'g'))].map((m) => m[1]);
// A literal that is only ever used as the start of a template key.
const KEY_PREFIXES = new Set(['herpes_zoster.immunodeficient']);

// Keys built from template literals, expanded by hand from the engine logic.
const TEMPLATE_KEYS: Record<string, string[]> = {
  'influenza.due_${indication}': ['influenza.due_age', 'influenza.due_risk', 'influenza.due_contact'],
  'covid_19.due_${indication}': ['covid_19.due_age', 'covid_19.due_risk'],
  '${reasonPrefix}.complete': ['herpes_zoster.complete', 'herpes_zoster.immunodeficient.complete'],
  '${reasonPrefix}.dose2_due': ['herpes_zoster.dose2_due', 'herpes_zoster.immunodeficient.dose2_due'],
  '${reasonPrefix}.dose2_on': ['herpes_zoster.dose2_on', 'herpes_zoster.immunodeficient.dose2_on'],
  '${reasonPrefix}.start_series': ['herpes_zoster.start_series', 'herpes_zoster.immunodeficient.start_series'],
  'pneumococcal.one_dose_${indication}': ['pneumococcal.one_dose_age', 'pneumococcal.one_dose_risk'],
  'rsv.one_dose_${indication}': ['rsv.one_dose_age', 'rsv.one_dose_risk'],
  '${c.target}.not_recommended_from_20': ['men_acwy.not_recommended_from_20', 'men_b.not_recommended_from_20'],
  '${c.target}.complete': ['men_acwy.complete', 'men_b.complete'],
  'warn.canton_${confidence}': ['warn.canton_single_source', 'warn.canton_outdated_source'],
  // Follow-up questions are worded in the question card, not here.
  'ask.${fact.replace(":", ".")}': [],
};
const templates = [...engineSource.matchAll(/`([^`]*)`/g)]
  .map((m) => m[1])
  .filter((t) => t.includes('${') && new RegExp(`^(?:(?:${PREFIXES}|ask)[._]|\\$\\{)`).test(t) && /^(?:\$\{[^}]+\}|[a-z0-9_.])+$/.test(t));

// Canton-specific warnings come from the rulebook data.
const cantonConditions = JSON.parse(readFileSync(new URL('../../../rules/canton_conditions.json', import.meta.url), 'utf8')) as { cantons: Record<string, { warnings: string[] }> };
const cantonWarnings = Object.values(cantonConditions.cantons).flatMap((c) => c.warnings);

const emitted = [...new Set([
  ...literalKeys.filter((key) => !KEY_PREFIXES.has(key)),
  ...Object.values(TEMPLATE_KEYS).flat(),
  ...cantonWarnings,
])].sort();

const placeholders = (s: string) => [...new Set(s.match(/\{\w+\}/g) ?? [])].sort();

describe('engine message translations', () => {
  it('finds the engine keys', () => {
    expect(emitted.length).toBeGreaterThan(100);
  });

  it('knows how every template key expands', () => {
    expect([...new Set(templates)].sort()).toEqual(Object.keys(TEMPLATE_KEYS).sort());
  });

  it.each(LANGS)('translates every emitted key in %s', (lang) => {
    expect(emitted.filter((key) => !ENGINE_MESSAGES[key]?.[lang]?.trim())).toEqual([]);
  });

  it('uses the same placeholders in every language', () => {
    for (const [key, message] of Object.entries(ENGINE_MESSAGES)) {
      for (const lang of LANGS) expect(placeholders(message[lang]), `${key} (${lang})`).toEqual(placeholders(message.en));
    }
  });

  it('formats Italian text and the date a recommendation starts', () => {
    expect(formatRuleText({ key: 'tbe.booster_due', params: { due_since: '2026-03-01' } }, 'it', '')).toBe('Richiamo TBE da fare dal 01.03.2026.');
    expect(formatRuleText({ key: 'pertussis.at_25', params: { from: '2030-05-02' } }, 'de', ''))
      .toBe('Eine Pertussis-Auffrischung ist im Alter von 25 Jahren empfohlen. Empfohlen ab 02.05.2030.');
  });
});
