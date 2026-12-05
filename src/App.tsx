import { useEffect, useState } from "react";
import { loadRulebook, type LoadResult } from "./engine";
import type { BookletPage1, Entry } from "./engine/types";
import type { ReadMeta, ReadResult } from "./reader";
import { BookletStep } from "./counter/BookletStep";
import { ReviewStep } from "./counter/ReviewStep";
import { VisitStep } from "./counter/VisitStep";
import { TODAY } from "./settings";
import "./counter/counter.css";

// Dev only: hand-confirmed transcriptions of the organizer's fictional booklets, to test the
// engine without OCR. Dropped from production builds.
const DEV_SAMPLES = import.meta.env.DEV ? import.meta.glob<{ page1: BookletPage1; entries: Entry[] }>("../tests/booklets/B*.json") : {};

// Patient data remains in React state; only the public rulebook is fetched from Supabase.
// "New person" remounts <Counter>, which drops photos, crops, entries, answers and results.
export default function App() {
  const [session, setSession] = useState(0);
  const [rulebook, setRulebook] = useState<LoadResult | null>(null);
  useEffect(() => {
    let active = true;
    loadRulebook().then((result) => { if (active) setRulebook(result); });
    return () => { active = false; };
  }, []);

  return (
    <main className="app">
      <header className="row between">
        <h1>Vaccine Navigator</h1>
        <button onClick={() => setSession(session + 1)}>New person</button>
      </header>
      <p className="muted">
        Evaluation date: {TODAY} ·{" "}
        {rulebook === null
          ? "Loading rulebook…"
          : rulebook.ok
            ? `Rulebook ${rulebook.rulebook.version}`
            : `Rulebook unavailable: ${rulebook.error}`}
      </p>
      <Counter key={session} rulebook={rulebook} />
    </main>
  );
}

function Counter({ rulebook }: { rulebook: LoadResult | null }) {
  const [stage, setStage] = useState<"booklet" | "review">("booklet");
  const [page1, setPage1] = useState<BookletPage1 | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [rowPreviews, setRowPreviews] = useState<Record<string, string>>({});
  const [meta, setMeta] = useState<ReadMeta | undefined>();
  const [birthDate, setBirthDate] = useState("");

  function onRead(result: ReadResult) {
    setPage1(result.page1);
    setBirthDate(result.page1?.birth_date ?? "");
    setEntries(result.entries);
    setRowPreviews(result.rowPreviews ?? {});
    setMeta(result.meta);
    setStage("review");
  }

  return (
    <>
      {stage === "booklet" ? (
        <>
          <BookletStep onRead={onRead} onSkip={() => setStage("review")} />
          {Object.keys(DEV_SAMPLES).length > 0 && (
            <p className="muted row">
              Dev: load confirmed transcription{" "}
              {Object.entries(DEV_SAMPLES).map(([path, load]) => (
                <button key={path} onClick={async () => {
                  const s = await load();
                  onRead({ page1: s.page1, entries: s.entries });
                }}>
                  {path.match(/B\d/)?.[0]}
                </button>
              ))}
            </p>
          )}
        </>
      ) : (
        <ReviewStep
          page1={page1}
          birthDate={birthDate}
          onBirthDate={setBirthDate}
          entries={entries}
          onEntries={setEntries}
          rowPreviews={rowPreviews}
          meta={meta}
        />
      )}
      {stage === "review" && rulebook?.ok && (
        <VisitStep
          rulebook={rulebook.rulebook}
          sha256={rulebook.sha256}
          birthDate={birthDate}
          onBirthDate={setBirthDate}
          entries={entries}
        />
      )}
      {stage === "review" && rulebook && !rulebook.ok && (
        <p className="error">No answers without a verified rulebook ({rulebook.error}).</p>
      )}
    </>
  );
}
