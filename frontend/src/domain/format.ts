import { DICTS, fmt, formatDate } from '../i18n';
import { ENGINE_COPY } from '../i18n/engine';
import type { Lang } from '../types';
import { PARAM_BY_ID, type ParamId } from './params';
import { optionsFor, yearsBetween } from './parse';
import type { StoredDose, Values } from './payload';
import { CANTON_BY_CODE } from './vaccines';

/** Human-readable value of an answered parameter. */
export function formatValue(param: ParamId, value: unknown, lang: Lang, values: Values): string {
  const t = DICTS[lang];
  const def = PARAM_BY_ID[param];
  if (value === null || value === undefined) return t.unknown;
  switch (def.kind) {
    case 'date': {
      if (value === 'none') return ENGINE_COPY[lang].noInfection;
      const date = formatDate(value as string);
      if (param === 'birth_date' && values.consultation_date) {
        const age = yearsBetween(value as string, values.consultation_date as string);
        return `${date} · ${fmt(t.ui.yearsOld, { n: age })}`;
      }
      return date;
    }
    case 'canton':
      return CANTON_BY_CODE[value as string]?.name ?? String(value);
    case 'bool':
      return value ? t.yes : t.no;
    case 'enum':
      return optionsFor(def, lang).find((o) => o.value === value)?.label ?? String(value);
    case 'multi': {
      const options = optionsFor(def, lang);
      const groupLabels = t.options.risk_groups as Record<string, string>;
      const label = (v: string) => {
        // "RSV" alone reads as the level once the follow-up is answered: "RSV: very high risk".
        if (param === 'risk_groups' && v === 'rsv_risk' && typeof values.rsv_risk_level === 'string') {
          return groupLabels[`rsv_${values.rsv_risk_level}_risk`] ?? groupLabels.rsv_risk;
        }
        return options.find((o) => o.value === v)?.label ?? v;
      };
      const list = (value as string[]).map(label);
      return list.length ? list.join(', ') : t.none;
    }
    default:
      return String(value);
  }
}

export function formatDose(dose: StoredDose, lang: Lang): { name: string; detail: string } {
  const t = DICTS[lang];
  const parts = [dose.date ? formatDate(dose.date, dose.date_precision) : t.ui.dateUnknown, dose.product].filter(Boolean);
  return { name: t.vaccines[dose.vaccine].short, detail: parts.join(' · ') };
}
