import { useState } from "react";
import { t, type Language } from "./i18n";
import { TODAY } from "./settings";

// Placeholder shell for Nils. Patient data lives only in React state:
// never write it to localStorage, sessionStorage, IndexedDB, cookies or logs.
export default function App() {
  const [language, setLanguage] = useState<Language>("de");
  const [session, setSession] = useState(0);

  return (
    <main key={session} style={{ fontFamily: "system-ui, sans-serif", maxWidth: 960, margin: "0 auto", padding: 16 }}>
      <header style={{ display: "flex", gap: 8, alignItems: "center", justifyContent: "space-between" }}>
        <h1 style={{ fontSize: 24 }}>{t("app.title", language)}</h1>
        <div style={{ display: "flex", gap: 8 }}>
          <button onClick={() => setLanguage(language === "de" ? "fr" : "de")}>
            {language === "de" ? "FR" : "DE"}
          </button>
          <button onClick={() => setSession(session + 1)}>{t("app.new_patient", language)}</button>
        </div>
      </header>
      <p>{t("app.today", language, { date: TODAY })}</p>
      <p>{t("app.placeholder", language)}</p>
    </main>
  );
}
