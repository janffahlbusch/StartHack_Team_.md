// Engine playground: a dev-only page to test the rules engine by hand (npm run dev → /playground.html).
// Not part of the app and not in the production build (vite builds index.html only).
// Fictional data only. Nothing is stored: state lives in React and is lost on reload.
import { StrictMode, useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { evaluateVisit, findSource, loadRulebook, type LoadResult, type Rulebook } from "../engine";
import { TARGETS, type CounterInput, type Entry, type RiskCondition, type VaccineKey, type VaccineResult } from "../engine/types";

type Tri = boolean | null;
const ENTRY_KINDS: VaccineKey[] = [
  "influenza", "covid_19", "tbe", "herpes_zoster", "herpes_zoster_live", "tetanus", "dt", "dt_ipv", "dtpa", "dtpa_ipv",
  "pneumo_pcv13", "pneumo_pcv15", "pneumo_pcv20", "pneumo_pcv21", "pneumo_ppv23", "men_acwy", "men_b", "rsv", "unknown",
];
const RISKS: RiskCondition[] = ["infant_contact", "risk_person_contact", "health_worker", "nursing_home"];
const INDICATIONS = ["influenza_risk", "covid_risk", "pneumo_risk", "rsv_high_risk", "rsv_very_high_risk", "men_risk"] as const;
const GATES = ["pregnant", "immunodeficient", "autoimmune", "healthy_for_pharmacy", "contraindication_or_allergy_noted", "post_exposure", "tbe_series_verified", "tbe_exposure", "work_or_travel"] as const;

let seq = 0;
const row = (vaccine: VaccineKey, date: string | null, extra: Partial<Entry> = {}): Entry => ({
  entry_id: extra.entry_id ?? `r${++seq}`, vaccine, product_raw: null, page_heading_raw: null, date_raw: date, date,
  date_precision: date ? "day" : null, dose_label: null, lot: null, has_stamp: true, self_reported: false,
  source: { kind: "manual" }, confidence: "high", issues: [], confirmed_by_pharmacist: true, ...extra,
});

function blank(): CounterInput {
  return {
    pharmacy_canton: "ZH", language: "en", today: "2026-12-05", birth_date: null, age: null, history_known: null, entries: [],
    question: { vaccines: [] },
    conditions: {
      pregnant: null, immunodeficient: null, autoimmune: null, risk_conditions: null, indications: {},
      contraindication_or_allergy_noted: null, post_exposure: null, tbe_exposure: null, work_or_travel: null, covid_infection_date: null,
    },
  };
}

const PRESETS: Record<string, () => CounterInput> = {
  "Empty (everything unknown)": blank,
  "B1 Meier, 34 (booklet, ZH)": () => ({
    ...blank(), birth_date: "1992-03-14", history_known: true, question: { vaccines: ["tbe", "dt", "pertussis", "herpes_zoster"] },
    entries: [
      row("dtpa_ipv", "1992-06-16", { entry_id: "B1-p2-r1" }), row("dtpa_ipv", "1992-08-20", { entry_id: "B1-p2-r2" }),
      row("dtpa_ipv", "1992-10-22", { entry_id: "B1-p2-r3" }), row("dtpa_ipv", "1993-11-05", { entry_id: "B1-p2-r4" }),
      row("dtpa_ipv", "1997-09-12", { entry_id: "B1-p2-r5" }), row("dt", "2006-10-03", { entry_id: "B1-p2-r6" }),
      row("dtpa", "2017-05-22", { entry_id: "B1-p2-r7" }), row("tbe", "2015-04-03", { entry_id: "B1-p4-r1" }),
      row("tbe", "2015-05-08", { entry_id: "B1-p4-r2" }), row("tbe", "2016-01-19", { entry_id: "B1-p4-r3" }),
    ],
  }),
  "B5 Morand, 19 (booklet, VD)": () => ({
    ...blank(), pharmacy_canton: "VD", birth_date: "2007-09-30", history_known: true, question: { vaccines: ["dt", "men_acwy", "men_b", "herpes_zoster"] },
    entries: [
      row("dtpa_ipv", "2007-11-30"), row("dtpa_ipv", "2008-01-30"), row("dtpa_ipv", "2008-03-30"), row("dtpa_ipv", "2008-12-15"),
      row("dtpa_ipv", "2011-10-12"), row("dtpa", "2019-06-04"), row("men_acwy", "2019-06-04"), row("men_b", "2026-09-12"),
    ],
  }),
  "Healthy 68, no booklet entries asked yet": () => ({
    ...blank(), birth_date: "1958-03-10", history_known: true, question: { vaccines: ["influenza", "herpes_zoster", "pneumococcal", "covid_19", "rsv"] },
  }),
};

// ---------------------------------------------------------------- small inputs

function TriSelect({ value, onChange }: { value: Tri | undefined; onChange: (v: Tri) => void }) {
  const v = value === true ? "yes" : value === false ? "no" : "unknown";
  return (
    <select value={v} onChange={(e) => onChange(e.target.value === "yes" ? true : e.target.value === "no" ? false : null)}
      style={{ background: v === "unknown" ? "#fff7d6" : v === "yes" ? "#ffe3e3" : "#e8f5e9" }}>
      <option value="unknown">? unknown</option>
      <option value="yes">yes</option>
      <option value="no">no</option>
    </select>
  );
}

const box: React.CSSProperties = { border: "1px solid #ddd", borderRadius: 8, padding: 12, marginBottom: 12, background: "#fff" };
const label: React.CSSProperties = { display: "grid", gridTemplateColumns: "190px 1fr", alignItems: "center", gap: 8, marginBottom: 4 };

// ---------------------------------------------------------------- page

function Playground() {
  const [load, setLoad] = useState<LoadResult | null>(null);
  const [input, setInput] = useState<CounterInput>(PRESETS["B1 Meier, 34 (booklet, ZH)"]);
  const [preset, setPreset] = useState("B1 Meier, 34 (booklet, ZH)");
  const [showJson, setShowJson] = useState(false);
  const [visit, setVisit] = useState(0);
  useEffect(() => {
    let active = true;
    loadRulebook().then(result => { if (active) setLoad(result); });
    return () => { active = false; };
  }, [visit]);

  const rulebook = load?.ok ? load.rulebook : null;
  const result = useMemo(() => {
    if (!rulebook) return null;
    try {
      return evaluateVisit(input, rulebook, { rulebook_sha256: load!.ok ? load!.sha256 : "" });
    } catch (e) {
      return { error: String(e) };
    }
  }, [input, rulebook, load]);

  const setC = (k: string, v: unknown) => setInput((i) => ({ ...i, conditions: { ...i.conditions, [k]: v } }));
  const setEntry = (idx: number, patch: Partial<Entry>) =>
    setInput((i) => ({ ...i, entries: i.entries.map((e, j) => (j === idx ? { ...e, ...patch } : e)) }));

  /** Apply an answer to a follow-up question directly to the input. */
  function answer(field: string, key: string, value: boolean | string) {
    setInput((i) => {
      const next = structuredClone(i) as CounterInput;
      if (field === "conditions.risk_conditions") {
        const item = key.replace("ask.risk.", "") as RiskCondition;
        const list = new Set(next.conditions.risk_conditions ?? []);
        if (value === true) list.add(item);
        else list.delete(item);
        next.conditions.risk_conditions = [...list];
        return next;
      }
      const path = field.split(".");
      let cur = next as unknown as Record<string, unknown>;
      for (const p of path.slice(0, -1)) cur = (cur[p] ??= {}) as Record<string, unknown>;
      cur[path[path.length - 1]] = value;
      return next;
    });
  }

  const cantons = rulebook ? Object.keys(rulebook.cantonal.cantons) : ["ZH"];

  return (
    <div style={{ fontFamily: "system-ui, sans-serif", fontSize: 14, display: "grid", gridTemplateColumns: "minmax(420px, 1fr) 1.3fr", gap: 16, padding: 16, background: "#f6f7f9", minHeight: "100vh" }}>
      <div>
        <h2 style={{ margin: "0 0 8px" }}>Engine playground <small style={{ color: "#888", fontWeight: 400 }}>dev only · fictional data</small></h2>
        <div style={{ ...box, background: load?.ok ? "#e8f5e9" : "#fff7d6" }}>
          Rulebook: {load === null ? "loading…" : load.ok ? <><b>{load.rulebook.version}</b> from Supabase ({load.published_at})</> : <b>unavailable: {load.error}</b>}
          <div><button onClick={() => { setLoad(null); setPreset("Empty (everything unknown)"); setInput(blank()); setVisit(v => v + 1); }}>New person and refresh rules</button></div>
        </div>

        <div style={box}>
          <label style={label}>Preset
            <select value={preset} onChange={(e) => { setPreset(e.target.value); setInput(PRESETS[e.target.value]()); }}>
              {Object.keys(PRESETS).map((p) => <option key={p}>{p}</option>)}
            </select>
          </label>
          <label style={label}>Pharmacy canton
            <select value={input.pharmacy_canton} onChange={(e) => setInput({ ...input, pharmacy_canton: e.target.value })}>
              {cantons.map((c) => <option key={c}>{c}</option>)}
            </select>
          </label>
          <label style={label}>Today <input type="date" value={input.today} onChange={(e) => setInput({ ...input, today: e.target.value })} /></label>
          <label style={label}>Birth date <input type="date" value={input.birth_date ?? ""} onChange={(e) => setInput({ ...input, birth_date: e.target.value || null })} /></label>
          <label style={label}>Age (only if no birth date) <input type="number" value={input.age ?? ""} onChange={(e) => setInput({ ...input, age: e.target.value === "" ? null : Number(e.target.value) })} /></label>
        </div>

        <div style={box}>
          <b>Vaccines asked</b>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 6 }}>
            {TARGETS.map((t) => (
              <label key={t}>
                <input type="checkbox" checked={input.question.vaccines.includes(t)}
                  onChange={(e) => setInput({ ...input, question: { vaccines: e.target.checked ? [...input.question.vaccines, t] : input.question.vaccines.filter((x) => x !== t) } })} /> {t}
              </label>
            ))}
          </div>
        </div>

        <div style={box}>
          <b>Health and situation</b> <small style={{ color: "#888" }}>(? = not asked yet)</small>
          {GATES.map((g) => (
            <label key={g} style={label}>{g === 'healthy_for_pharmacy' ? 'Healthy under cantonal conditions?' : g === 'tbe_series_verified' ? 'TBE series verified against product schedule?' : g}<TriSelect value={input.conditions[g]} onChange={(v) => setC(g, v)} /></label>
          ))}
          {INDICATIONS.map((k) => (
            <label key={k} style={label}>indication: {k}
              <TriSelect value={input.conditions.indications?.[k]} onChange={(v) => setC("indications", { ...input.conditions.indications, [k]: v })} />
            </label>
          ))}
          <label style={label}>COVID infection
            <span>
              <select value={input.conditions.covid_infection_date === "none" ? "none" : input.conditions.covid_infection_date ? "date" : "unknown"}
                onChange={(e) => setC("covid_infection_date", e.target.value === "none" ? "none" : e.target.value === "date" ? input.today : null)}>
                <option value="unknown">? unknown</option><option value="none">none</option><option value="date">on date…</option>
              </select>{" "}
              {input.conditions.covid_infection_date && input.conditions.covid_infection_date !== "none" && (
                <input type="date" value={input.conditions.covid_infection_date} onChange={(e) => setC("covid_infection_date", e.target.value)} />
              )}
            </span>
          </label>
          <label style={label}>Risk checklist
            <span>
              <label><input type="checkbox" checked={input.conditions.risk_conditions === null} onChange={(e) => setC("risk_conditions", e.target.checked ? null : [])} /> not asked</label>
              {input.conditions.risk_conditions !== null && RISKS.map((r) => (
                <label key={r} style={{ marginLeft: 10 }}>
                  <input type="checkbox" checked={input.conditions.risk_conditions!.includes(r)}
                    onChange={(e) => setC("risk_conditions", e.target.checked ? [...input.conditions.risk_conditions!, r] : input.conditions.risk_conditions!.filter((x) => x !== r))} /> {r}
                </label>
              ))}
            </span>
          </label>
        </div>

        <div style={box}>
          <label style={label}><b>Vaccination record exists</b><TriSelect value={input.history_known} onChange={(v) => setInput({ ...input, history_known: v })} /></label>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead><tr style={{ textAlign: "left", color: "#666" }}><th>id</th><th>vaccine</th><th>date</th><th>precision</th><th>confirmed</th><th /></tr></thead>
            <tbody>
              {input.entries.map((e, i) => (
                <tr key={e.entry_id} style={{ background: e.confirmed_by_pharmacist ? undefined : "#fff7d6" }}>
                  <td style={{ fontSize: 11, color: "#888" }}>{e.entry_id}</td>
                  <td><select value={e.vaccine} onChange={(ev) => setEntry(i, { vaccine: ev.target.value as VaccineKey })}>{ENTRY_KINDS.map((k) => <option key={k}>{k}</option>)}</select></td>
                  <td><input type="date" value={e.date ?? ""} onChange={(ev) => setEntry(i, { date: ev.target.value || null })} /></td>
                  <td><select value={e.date_precision ?? "day"} onChange={(ev) => setEntry(i, { date_precision: ev.target.value as Entry["date_precision"] })}><option>day</option><option>month</option><option>year</option></select></td>
                  <td><input type="checkbox" checked={e.confirmed_by_pharmacist} onChange={(ev) => setEntry(i, { confirmed_by_pharmacist: ev.target.checked })} /></td>
                  <td><button onClick={() => setInput({ ...input, entries: input.entries.filter((_, j) => j !== i) })}>✕</button></td>
                </tr>
              ))}
            </tbody>
          </table>
          <button style={{ marginTop: 6 }} onClick={() => setInput({ ...input, entries: [...input.entries, row("tbe", input.today ?? null)] })}>+ add row</button>
        </div>
      </div>

      <div>
        {!rulebook && <div style={box}>Waiting for the rulebook…</div>}
        {result && "error" in result && <div style={{ ...box, background: "#ffe3e3" }}>Engine error: {result.error}</div>}
        {result && !("error" in result) && (
          <>
            {result.validation_errors.length > 0 && <div style={{ ...box, background: "#ffe3e3" }}>Correct these fields: {result.validation_errors.join(", ")}</div>}
            <small>Engine {result.engine_version}; rulebook {result.rules_version}; evaluated {result.evaluated_on}</small>
            {result.next_question && <div style={{ ...box, background: "#fff7d6" }}>Next question to ask: <b>{result.next_question.question.key}</b></div>}
            {result.results.map((r) => <ResultCard key={r.vaccine} r={r} rulebook={rulebook!} onAnswer={answer} />)}
            {result.same_visit && <div style={box}>Same visit: <b>{result.same_visit.same_visit}</b> <Sources ids={result.same_visit.sources} rulebook={rulebook!} /></div>}
            <label><input type="checkbox" checked={showJson} onChange={(e) => setShowJson(e.target.checked)} /> show raw JSON (input and output)</label>
            {showJson && <pre style={{ ...box, fontSize: 11, overflow: "auto" }}>{JSON.stringify({ input, output: result }, null, 2)}</pre>}
          </>
        )}
      </div>
    </div>
  );
}

const STATUS_COLOR: Record<string, string> = { up_to_date: "#e8f5e9", booster_due: "#fff3e0", catch_up_needed: "#fff3e0", information_missing: "#ffe3e3" };

const REVIEW_TEXT: Record<string, string> = {
  "check.invalid_input": "Check the input fields shown below.",
  "check.entries_change_answer": "Confirm the vaccine and exact date of these rows before calculating.",
  "check.entry_date_impossible": "Check dates that are in the future or before birth.",
  "check.duplicate_doses": "Check whether these are duplicate entries or separate administrations.",
  "check.tbe_product_schedule": "Check the vaccine product and schedule with the source before calculating.",
  "check.tbe_interrupted_series": "Check how to continue the interrupted TBE series.",
  "check.zoster_schedule": "Check the interval and vaccine schedule before counting the series.",
  "check.zoster_late_second_dose": "Check the delayed second dose against the vaccination guidance.",
  "check.menb_minimum_interval": "Check whether these doses satisfy the minimum interval.",
};

function ResultCard({ r, rulebook, onAnswer }: { r: VaccineResult; rulebook: Rulebook; onAnswer: (field: string, key: string, v: boolean | string) => void }) {
  if (r.result === "follow_up_question") {
    const q = r.question;
    const isDate = q.field.endsWith("birth_date") || q.field.endsWith("covid_infection_date");
    return (
      <div style={{ ...box, background: "#fff7d6" }}>
        <b>{r.vaccine}</b>: question {q.key === "ask.healthy_for_pharmacy" ? "Is this person eligible under the canton’s healthy-person conditions?" : q.key === "ask.tbe_series_verified" ? "Did you verify the TBE series against the product schedule?" : <code>{q.key}</code>} <small>(field {q.field})</small>
        <div style={{ marginTop: 6 }}>
          {isDate ? (
            <>
              <input type="date" id={`d-${r.vaccine}`} />{" "}
              <button onClick={() => { const v = (document.getElementById(`d-${r.vaccine}`) as HTMLInputElement).value; if (v) onAnswer(q.field, q.key, v); }}>set</button>
              {q.field.endsWith("covid_infection_date") && <button onClick={() => onAnswer(q.field, q.key, "none")}>no infection</button>}
            </>
          ) : (
            <>
              <button onClick={() => onAnswer(q.field, q.key, true)}>yes</button> <button onClick={() => onAnswer(q.field, q.key, false)}>no</button>
            </>
          )}
        </div>
        {q.source && <Sources ids={[q.source]} rulebook={rulebook} />}
      </div>
    );
  }
  if (r.result === "unknown") {
    return (
      <div style={{ ...box, background: "#eef1ff" }}>
        <b>{r.vaccine}</b>: <b>I don't know</b>. {REVIEW_TEXT[r.where_to_check.key] ?? <code>{r.where_to_check.key}</code>} {JSON.stringify(r.where_to_check.params)}
        {r.needs_review.length > 0 && <div>Rows to review: {r.needs_review.join(", ")}</div>}
        {r.where_to_check.source && <Sources ids={[r.where_to_check.source]} rulebook={rulebook} />}
      </div>
    );
  }
  const rec = r.recommendation;
  return (
    <div style={{ ...box, borderLeft: `6px solid ${r.doctor_needed.value ? "#d32f2f" : "#2e7d32"}` }}>
      <div style={{ display: "flex", justifyContent: "space-between" }}>
        <b style={{ fontSize: 16 }}>{r.vaccine}</b>
        <span style={{ background: STATUS_COLOR[rec.status], padding: "2px 8px", borderRadius: 4 }}>{rec.status}</span>
      </div>
      <div>Reason: <code>{rec.reason.key}</code> {rec.reason.params && Object.keys(rec.reason.params).length > 0 && JSON.stringify(rec.reason.params)}</div>
      {rec.next_dose && <div>Next dose: <b>{rec.next_dose.date}</b>{rec.next_dose.earliest ? " (earliest)" : ""}</div>}
      <div>Pharmacy ({r.pharmacy.canton}): <b>{r.pharmacy.permission}</b>{r.pharmacy.min_age ? `, from ${r.pharmacy.min_age}` : ""}{r.pharmacy.conditions_key ? `, ${r.pharmacy.conditions_key}` : ""} · confidence {r.pharmacy.confidence}</div>
      <div>Insurance (from {r.insurance.as_of}): <b>{r.insurance.covered}</b> <code>{r.insurance.reason.key}</code></div>
      <div>Doctor needed: <b style={{ color: r.doctor_needed.value ? "#d32f2f" : undefined }}>{r.doctor_needed.value ? "yes" : "no"}</b> {r.doctor_needed.reasons.map((d) => d.key).join(", ")}</div>
      {r.warnings.length > 0 && <div style={{ color: "#a15c00" }}>Warnings: {r.warnings.map((w) => w.key + (w.params ? " " + JSON.stringify(w.params) : "")).join(" · ")}</div>}
      {r.checks.length > 0 && <div style={{ color: "#555" }}>Check before: {r.checks.map((c) => c.key).join(", ")}</div>}
      {r.needs_review.length > 0 && <div>Rows to review: {r.needs_review.join(", ")}</div>}
      <details style={{ marginTop: 6 }}>
        <summary>Show calculation ({rec.calculation.length} steps)</summary>
        <ol>
          {rec.calculation.map((s, i) => (
            <li key={i}><code>{s.key}</code> {JSON.stringify(s.params)} {s.source && <Sources ids={[s.source]} rulebook={rulebook} inline />}</li>
          ))}
        </ol>
      </details>
      <details>
        <summary>Sources</summary>
        <b>Recommendation</b> <Sources ids={rec.sources} rulebook={rulebook} />
        <b>Pharmacy</b> <Sources ids={r.pharmacy.sources} rulebook={rulebook} />
        <b>Insurance</b> <Sources ids={r.insurance.sources} rulebook={rulebook} />
        {r.doctor_needed.reasons.length > 0 && <><b>Doctor</b> <Sources ids={r.doctor_needed.reasons.map((d) => d.source!).filter(Boolean)} rulebook={rulebook} /></>}
      </details>
    </div>
  );
}

function Sources({ ids, rulebook, inline }: { ids: string[]; rulebook: Rulebook; inline?: boolean }) {
  const list = [...new Set(ids)].map((id) => ({ id, s: findSource(id, rulebook) }));
  if (inline) return <>{list.map(({ id, s }) => <span key={id} title={s ? `${s.document} (${s.version}), ${s.section}: "${s.quote}"` : "missing!"} style={{ color: s ? "#1565c0" : "red", cursor: "help" }}>[{id}]</span>)}</>;
  return (
    <ul style={{ margin: "4px 0 8px", paddingLeft: 18 }}>
      {list.map(({ id, s }) => (
        <li key={id} style={{ marginBottom: 4 }}>
          {s ? (
            <>
              <code>{id}</code>: <i>"{s.quote}"</i>
              <div style={{ color: "#666", fontSize: 12 }}>
                {s.document}, {s.version}, {s.section}
                {"pdf_page" in s.locator ? `, p. ${s.locator.pdf_page}` : "sheet" in s.locator ? `, ${s.locator.sheet} row ${s.locator.row}` : `, retrieved ${s.locator.retrieved}`}
                {s.url && <> · <a href={s.url} target="_blank" rel="noreferrer">link</a></>}
              </div>
            </>
          ) : <span style={{ color: "red" }}>{id}: missing source!</span>}
        </li>
      ))}
    </ul>
  );
}

createRoot(document.getElementById("root")!).render(<StrictMode><Playground /></StrictMode>);
