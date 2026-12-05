import { translator } from '../../../src/i18n';
import type { Rulebook } from '../../../src/engine/rulebook';
import type { InfoBlock, Text, VaccineInfo } from '../../../src/engine/types';
import type { Lang } from '../types';

type Localized = Partial<Record<Lang, string>>;
type InlineBlock = { text: Localized; sources: string[] };

/** Earlier API payloads carry the translations directly instead of message keys. */
export interface InlineVaccineInfo {
  disease: Localized;
  vaccine_type: string | string[];
  how_it_works: InlineBlock;
  side_effects: { common: string[]; rare: string[]; see_doctor?: Localized; sources: string[] };
  history: InlineBlock & { first_vaccine_year?: number };
  products: string[];
}

export type VaccineInfoPayload = VaccineInfo | InlineVaccineInfo;

export function vaccineInfoView(info: VaccineInfoPayload, messages: Rulebook['messages'], lang: Lang) {
  const engineLanguage = lang === 'fr' ? 'fr' : 'de';
  const diseaseText = info.disease;
  const languages = [lang, engineLanguage, 'de', 'fr'] as const;
  const contentLanguage = 'key' in diseaseText
    ? engineLanguage
    : languages.find((language) => diseaseText[language]) ?? engineLanguage;
  const translated = translator(engineLanguage, { messages });
  const select = (text: Localized) => text[contentLanguage] ?? text.de ?? text.fr;
  const format = (text: Text) => {
    const value = translated(text.key, text.params);
    return value === text.key ? undefined : value;
  };
  const block = (value: InfoBlock | InlineBlock) => ({
    text: 'key' in value ? format(value) : select(value.text),
    sources: value.sources,
  });

  const disease = 'key' in info.disease ? block(info.disease) : { text: select(info.disease), sources: [] };
  const sideEffects = info.side_effects;
  const history = info.history;
  const formatList = (items: (string | Text)[]) => items.flatMap((item) => {
    const value = typeof item === 'string' ? item : format(item);
    return value ? [value] : [];
  });

  return {
    disease,
    platforms: Array.isArray(info.vaccine_type) ? info.vaccine_type : [info.vaccine_type],
    how: block(info.how_it_works),
    sideEffects: {
      common: formatList(sideEffects.common),
      rare: formatList(sideEffects.rare),
      note: 'note' in sideEffects && sideEffects.note ? format(sideEffects.note) : undefined,
      seeDoctor: 'see_doctor' in sideEffects && sideEffects.see_doctor ? select(sideEffects.see_doctor) : undefined,
      sources: sideEffects.sources,
    },
    history: {
      ...block(history),
      firstYear: 'first_vaccine_year' in history ? history.first_vaccine_year : undefined,
      swissAuthorisation: 'earliest_authorisation_ch' in history ? history.earliest_authorisation_ch : undefined,
    },
    products: info.products.map((product) => typeof product === 'string' ? { name: product } : product)
      .sort((a, b) => a.name.localeCompare(b.name, 'de', { sensitivity: 'base' })),
    productsNote: 'products_note' in info ? format(info.products_note) : undefined,
    productsRemark: 'products_remark' in info && info.products_remark ? block(info.products_remark) : undefined,
    contentLanguage,
  };
}
