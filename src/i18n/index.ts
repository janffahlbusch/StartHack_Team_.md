import de from "./de.json";
import fr from "./fr.json";

export type Language = "de" | "fr";

export const dictionaries: Record<Language, Record<string, string>> = { de, fr };

// Look up a dictionary key and fill {placeholders}. A missing key shows the key itself,
// so gaps are visible on screen and caught by the parity test.
export function t(key: string, language: Language, params: Record<string, string | number> = {}): string {
  const template = dictionaries[language][key] ?? key;
  return template.replace(/\{(\w+)\}/g, (_, name: string) => String(params[name] ?? `{${name}}`));
}
