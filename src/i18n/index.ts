// Translation through use-intl (the framework-independent core of next-intl). Messages are ICU strings in a
// nested tree: local UI texts from de.json / fr.json, plus the vaccine info texts that come with the
// rulebook from Supabase (rulebook.messages), so info texts can change without a redeploy.
import { createTranslator, type AbstractIntlMessages } from "use-intl/core";
import type { Rulebook } from "../engine/rulebook";
import de from "./de.json";
import fr from "./fr.json";

export type Language = "de" | "fr";
export type Params = Record<string, string | number | string[]>;

export const localMessages: Record<Language, AbstractIntlMessages> = { de, fr };

function merge(a: AbstractIntlMessages, b: AbstractIntlMessages | undefined): AbstractIntlMessages {
  if (!b) return a;
  const out: AbstractIntlMessages = { ...a };
  for (const [k, v] of Object.entries(b)) {
    const prev = out[k];
    out[k] = typeof v === "object" && typeof prev === "object" ? merge(prev, v) : v;
  }
  return out;
}

/** Local UI texts plus the rulebook's info texts for one language. */
export function messagesFor(language: Language, rulebook?: Pick<Rulebook, "messages"> | null): AbstractIntlMessages {
  return merge(localMessages[language], rulebook?.messages?.[language]);
}

// ICU has no list type: engine params such as a list of dates are joined for display.
const icuParams = (params: Params) =>
  Object.fromEntries(Object.entries(params).map(([k, v]) => [k, Array.isArray(v) ? v.join(", ") : v]));

/** A translate function for one language. A missing key shows the key itself, so gaps are visible. */
export function translator(language: Language, rulebook?: Pick<Rulebook, "messages"> | null) {
  const translate = createTranslator({
    locale: language,
    messages: messagesFor(language, rulebook),
    onError: () => {},
    getMessageFallback: ({ key, namespace }) => (namespace ? `${namespace}.${key}` : key),
  });
  return (key: string, params: Params = {}) => (translate as (k: string, p?: Record<string, string | number>) => string)(key, icuParams(params));
}

/** Translate one engine text ({ key, params }) or a plain key. */
export function t(key: string, language: Language, params: Params = {}, rulebook?: Pick<Rulebook, "messages"> | null): string {
  return translator(language, rulebook)(key, params);
}
