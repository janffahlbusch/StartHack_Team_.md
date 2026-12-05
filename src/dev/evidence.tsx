// Citation evidence test page: dev-only (npm run dev → /evidence.html). Not in the production build.
// Shows every source as a chip → zoomed snippet popover → full-page reader, plus a live B1 verdict
// whose source ids are rendered as chips inline. Rulebook: local build (public/dev/rulebook.json),
// Supabase only as fallback. Fictional data only; nothing is stored.
import { StrictMode, useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { evaluateVisit, findSource, loadRulebook, type Rulebook } from "../engine";
import { isRulebook } from "../engine/rulebook";
import type { CounterInput, Source, VaccineResult, Verdict } from "../engine/types";
import { EvidenceReader, SourceChip, shortDocName } from "../evidence";

const box: React.CSSProperties = { border: "1px solid #e0e4ea", borderRadius: 10, padding: 14, marginBottom: 14, background: "#fff" };

const B1: CounterInput = {
  pharmacy_canton: "ZH", language: "en", today: "2026-12-05",
  birth_date: "1992-03-14", age: null, history_known: true,
  conditions: {
    pregnant: false, immunodeficient: false, autoimmune: false, healthy_for_pharmacy: true, risk_conditions: [], indications: {},
    contraindication_or_allergy_noted: false, post_exposure: false, tbe_series_verified: true, tbe_exposure: true, work_or_travel: false, covid_infection_date: "none",
  },
  entries: [
    { entry_id: "B1-p2-r7", vaccine: "dtpa", product_raw: null, page_heading_raw: null, date_raw: "22.5.17", date: "2017-05-22", date_precision: "day", dose_label: null, lot: null, has_stamp: true, self_reported: false, source: { kind: "booklet", file: "B1.jpg", page: 2, row: 7 }, confidence: "high", issues: [], confirmed_by_pharmacist: true },
    { entry_id: "B1-p4-r1", vaccine: "tbe", product_raw: "FSME-Immun 0,5 ml", page_heading_raw: "FSME", date_raw: "3.4.15", date: "2015-04-03", date_precision: "day", dose_label: null, lot: "VR2Q41", has_stamp: true, self_reported: false, source: { kind: "booklet", file: "B1.jpg", page: 4, row: 1 }, confidence: "medium", issues: ["short date"], confirmed_by_pharmacist: true },
    { entry_id: "B1-p4-r2", vaccine: "tbe", product_raw: null, page_heading_raw: "FSME", date_raw: "8.5.15", date: "2015-05-08", date_precision: "day", dose_label: null, lot: null, has_stamp: true, self_reported: false, source: { kind: "booklet", file: "B1.jpg", page: 4, row: 2 }, confidence: "high", issues: [], confirmed_by_pharmacist: true },
    { entry_id: "B1-p4-r3", vaccine: "tbe", product_raw: null, page_heading_raw: "FSME", date_raw: "19.1.16", date: "2016-01-19", date_precision: "day", dose_label: null, lot: null, has_stamp: true, self_reported: false, source: { kind: "booklet", file: "B1.jpg", page: 4, row: 3 }, confidence: "high", issues: [], confirmed_by_pharmacist: true },
  ],
  question: { vaccines: ["tbe"] },
};

const DOC_ORDER = ["D01", "D02", "D03", "D05", "T01"];
const STATUS_COLOR: Record<string, string> = { up_to_date: "#c8e6c9", booster_due: "#ffe0b2", catch_up_needed: "#ffcdd2", information_missing: "#eeeeee" };

function EvidencePage() {
  const [rulebook, setRulebook] = useState<Rulebook | null>(null);
  const [origin, setOrigin] = useState("loading…");
  const [query, setQuery] = useState("");
  const [readerSrc, setReaderSrc] = useState<Source | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch("/dev/rulebook.json", { cache: "no-store" });
        if (res.ok) {
          const json: unknown = await res.json();
          if (active && isRulebook(json)) { setRulebook(json); setOrigin("local build (public/dev/rulebook.json)"); return; }
        }
      } catch { /* fall through to Supabase */ }
      const loaded = await loadRulebook();
      if (!active) return;
      if (loaded.ok) { setRulebook(loaded.rulebook); setOrigin(`Supabase (${loaded.published_at})`); }
      else setOrigin(`unavailable: ${loaded.error} — run "npm run rules:evidence" for a local rulebook`);
    })();
    return () => { active = false; };
  }, []);

  const sources = rulebook?.sources ?? [];
  const visit = useMemo(() => (rulebook ? evaluateVisit(B1, rulebook) : null), [rulebook]);
  const located = sources.filter((s) => "pdf_page" in s.locator && s.locator.snippet_src).length;

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = q
      ? sources.filter((s) => [s.id, s.document, s.section, s.quote].join(" ").toLowerCase().includes(q))
      : sources;
    return DOC_ORDER
      .map((doc) => [doc, filtered.filter((s) => s.doc_id === doc)] as const)
      .filter(([, list]) => list.length > 0);
  }, [sources, query]);

  return (
    <div style={{ fontFamily: "system-ui, sans-serif", fontSize: 14, maxWidth: 1100, margin: "0 auto", padding: 16, background: "#f6f7f9", minHeight: "100vh" }}>
      <h2 style={{ margin: "4px 0 10px" }}>Citation evidence <small style={{ color: "#888", fontWeight: 400 }}>dev only · chip → zoom → reader</small></h2>
      <div style={{ ...box, background: rulebook ? "#e8f5e9" : "#fff7d6" }}>
        Rulebook: {rulebook ? <><b>{rulebook.version}</b> · {origin}</> : origin}
        {rulebook && <> · {sources.length} sources · <b>{located}</b> with exact PDF position (snippet + page)</>}
      </div>

      {visit && (
        <div style={box}>
          <h3 style={{ marginTop: 0 }}>Live verdict — B1 Meier, 34, TBE, pharmacy ZH</h3>
          {visit.results.map((r) => <VerdictCard key={r.vaccine} r={r} rulebook={rulebook!} sources={sources} />)}
        </div>
      )}

      <div style={box}>
        <div style={{ display: "flex", alignItems: "baseline", gap: 12, marginBottom: 8 }}>
          <h3 style={{ margin: 0 }}>All sources</h3>
          <input placeholder="Filter by id, document, section or quote…" value={query} onChange={(e) => setQuery(e.target.value)}
            style={{ flex: 1, maxWidth: 420, padding: "5px 9px", border: "1px solid #d5dce8", borderRadius: 6 }} />
        </div>
        {groups.map(([doc, list]) => (
          <div key={doc} style={{ marginBottom: 12 }}>
            <div style={{ fontWeight: 600, marginBottom: 6 }}>{shortDocName(list[0])} <small style={{ color: "#888", fontWeight: 400 }}>{list[0].document} · {list.length} sources</small></div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {list.map((s) => <SourceChip key={s.id} source={s} all={sources} />)}
            </div>
          </div>
        ))}
      </div>

      <div style={{ color: "#889", fontSize: 12 }}>
        Images: /evidence/snippets/&lt;id&gt;.webp (quoted paragraph, highlighted) and /evidence/pages/&lt;doc&gt;_pNNN.webp (cited page).
        Highlights use normalized page coordinates — they stay aligned at any zoom. Cantonal sources (📊) show the workbook row instead.
      </div>
      {readerSrc && <EvidenceReader source={readerSrc} all={sources} onClose={() => setReaderSrc(null)} />}
    </div>
  );
}

function VerdictCard({ r, rulebook, sources }: { r: VaccineResult; rulebook: Rulebook; sources: Source[] }) {
  const chips = (ids: (string | null | undefined)[]) =>
    [...new Set(ids.filter((x): x is string => Boolean(x)))].map((id) => {
      const s = findSource(id, rulebook);
      return s ? <SourceChip key={id} source={s} all={sources} /> : <span key={id} style={{ color: "red", fontSize: 12 }}>[{id}?]</span>;
    });

  if (r.result === "follow_up_question") {
    return <div style={{ ...box, background: "#fff7d6" }}><b>{r.vaccine}</b>: follow-up <code>{r.question.key}</code> ({r.question.field}) {r.question.source && chips([r.question.source])}</div>;
  }
  if (r.result === "unknown") {
    return <div style={{ ...box, background: "#eef1ff" }}><b>{r.vaccine}</b>: unknown — <code>{r.where_to_check.key}</code> {r.where_to_check.source && chips([r.where_to_check.source])}</div>;
  }

  const v = r as Verdict;
  const rec = v.recommendation;
  return (
    <div style={{ ...box, borderLeft: `6px solid ${v.doctor_needed.value ? "#d32f2f" : "#2e7d32"}` }}>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <b style={{ fontSize: 16 }}>{v.vaccine}</b>
        <span style={{ background: STATUS_COLOR[rec.status], padding: "2px 8px", borderRadius: 4, fontSize: 12 }}>{rec.status}</span>
        <span style={{ background: "#e3f2fd", padding: "2px 8px", borderRadius: 4, fontSize: 12 }}>Apotheke {v.pharmacy.canton}: {v.pharmacy.permission}</span>
        <span style={{ background: "#f3e5f5", padding: "2px 8px", borderRadius: 4, fontSize: 12 }}>KLV: {v.insurance.covered}</span>
      </div>
      <div style={{ marginTop: 6 }}>
        Verdict: <code>{rec.reason.key}</code> {rec.reason.params ? JSON.stringify(rec.reason.params) : ""} · Doses: {B1.entries.filter((e) => e.vaccine === "tbe").map((e) => e.date).join(", ")}
        {rec.next_dose && <> · due <b>{rec.next_dose.date}</b></>}
      </div>
      <div style={{ marginTop: 6, display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>Reason + doses: {chips(rec.sources)}</div>
      <div style={{ marginTop: 4, display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>Allowed ({v.pharmacy.canton}): {chips(v.pharmacy.sources)}</div>
      <div style={{ marginTop: 4, display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>Insurance: {chips(v.insurance.sources)}</div>
      <details style={{ marginTop: 8 }}>
        <summary>Calculation ({rec.calculation.length} steps) — every step cites its source</summary>
        <ol style={{ marginBottom: 0 }}>
          {rec.calculation.map((s, i) => (
            <li key={i} style={{ marginBottom: 4 }}><code>{s.key}</code> {JSON.stringify(s.params)} {s.source && chips([s.source])}</li>
          ))}
        </ol>
      </details>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<StrictMode><EvidencePage /></StrictMode>);
