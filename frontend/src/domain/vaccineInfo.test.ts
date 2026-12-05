import { describe, expect, it } from 'vitest';
import { buildRulebook } from '../../../scripts/build_rulebook.mjs';
import { referenceDocuments } from './referenceDocuments';
import { vaccineInfoView, type InlineVaccineInfo } from './vaccineInfo';

describe('vaccine information payload', () => {
  it('formats the published message keys with their citation IDs and neutral product records', () => {
    const rulebook = buildRulebook();
    const tbe = rulebook.vaccine_info!.tbe;
    const de = vaccineInfoView(tbe, rulebook.messages, 'de');
    const fr = vaccineInfoView(tbe, rulebook.messages, 'fr');

    expect(de.disease.text).toContain('Frühsommer-Meningoenzephalitis');
    expect(fr.disease.text).toContain('méningo-encéphalite');
    expect(fr.sideEffects.common[0]).toContain('Rougeur');
    expect(fr.history.text).toContain(fr.history.swissAuthorisation?.date.slice(0, 4));
    expect(fr.history.firstYear).toBeUndefined();
    expect(fr.products.map(({ name }) => name)).toEqual(tbe.products.map(({ name }) => name));

    const sources = Object.fromEntries(rulebook.sources.map((source) => [source.id, source]));
    const [infovac] = referenceDocuments(fr.how.sources, sources);
    expect(infovac.passages[0]).toMatchObject({ locator: { url: expect.any(String), retrieved: expect.any(String) }, quote: expect.any(String) });
    expect(referenceDocuments([tbe.products[0].source], sources)[0].passages[0].locator).toMatchObject({ row: expect.any(Number) });
  });

  it('uses inline translations and keeps a first vaccine year distinct from a Swiss authorisation date', () => {
    const inline: InlineVaccineInfo = {
      disease: { de: 'Deutscher Überblick', fr: 'Résumé français' },
      vaccine_type: 'inactivated_whole_virus',
      how_it_works: { text: { de: 'Wirkung', fr: 'Fonctionnement' }, sources: ['how'] },
      side_effects: { common: ['Exemple courant'], rare: ['Exemple rare'], see_doctor: { fr: 'Texte fourni' }, sources: ['effects'] },
      history: { text: { fr: 'Historique fourni' }, first_vaccine_year: 1976, sources: ['history'] },
      products: ['Produit Z', 'Produit A'],
    };

    expect(vaccineInfoView(inline, undefined, 'fr')).toMatchObject({
      disease: { text: 'Résumé français' },
      platforms: ['inactivated_whole_virus'],
      how: { text: 'Fonctionnement', sources: ['how'] },
      sideEffects: { common: ['Exemple courant'], rare: ['Exemple rare'], seeDoctor: 'Texte fourni', sources: ['effects'] },
      history: { firstYear: 1976, swissAuthorisation: undefined, sources: ['history'] },
      products: [{ name: 'Produit A' }, { name: 'Produit Z' }],
    });
  });
});
