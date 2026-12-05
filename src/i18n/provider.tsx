// React side of use-intl: wrap the app once, then call useTranslations() in components.
import type { ReactNode } from "react";
import { IntlProvider } from "use-intl/react";
import type { Rulebook } from "../engine/rulebook";
import { messagesFor, type Language } from "./index";

export function I18nProvider({ language, rulebook, children }: { language: Language; rulebook?: Pick<Rulebook, "messages"> | null; children: ReactNode }) {
  return (
    <IntlProvider
      locale={language}
      messages={messagesFor(language, rulebook)}
      onError={() => {}}
      getMessageFallback={({ key, namespace }) => (namespace ? `${namespace}.${key}` : key)}
    >
      {children}
    </IntlProvider>
  );
}
