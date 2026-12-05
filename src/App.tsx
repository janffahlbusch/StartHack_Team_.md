import { useEffect, useState } from "react";
import { loadRulebook, loadLocalRulebook, type LoadResult } from "./engine";
import { TODAY } from "./settings";

// Patient data remains in React state; only the public rulebook is fetched from Supabase.
export default function App() {
  const [session, setSession] = useState(0);
  const [rulebook, setRulebook] = useState<LoadResult | null>(null);
  useEffect(() => {
    let active = true;
    loadRulebook().then(async result => {
      // Local development without Supabase keys: fall back to the local rulebook build.
      // If the local build is missing too, keep the original error.
      if (!result.ok && import.meta.env.DEV) {
        const local = await loadLocalRulebook();
        if (local.ok) result = local;
      }
      if (active) setRulebook(result);
    });
    return () => { active = false; };
  }, [session]);

  return (
    <main key={session} style={{ fontFamily: "system-ui, sans-serif", maxWidth: 960, margin: "0 auto", padding: 16 }}>
      <header style={{ display: "flex", gap: 8, alignItems: "center", justifyContent: "space-between" }}>
        <h1 style={{ fontSize: 24 }}>Vaccine Navigator</h1>
        <button onClick={() => { setRulebook(null); setSession(session + 1); }}>New person</button>
      </header>
      <p>Evaluation date: {TODAY}</p>
      <p>
        {rulebook === null
          ? "Loading rulebook…"
          : rulebook.ok
            ? `Rulebook: ${rulebook.rulebook.version}${rulebook.published_at ? "" : " (local build)"}`
            : `Rulebook unavailable: ${rulebook.error}`}
      </p>
      <p>The counter screen is not implemented yet.</p>
    </main>
  );
}
