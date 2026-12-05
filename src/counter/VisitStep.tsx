import { useMemo, useState } from "react";
import { evaluateVisit, findSource, type Rulebook } from "../engine";
import { TARGETS, type CounterInput, type Entry, type RiskCondition, type Source, type Target, type VaccineResult } from "../engine/types";
import { label, RISK_LABELS, TARGET_LABELS, text } from "./labels";

// Step 3: visit facts, follow-up questions and the answer per vaccine. Unknown stays unknown:
// every fact starts as null and the engine asks only for the ones that change the result.

type Conditions = CounterInput["conditions"];
type Tri = boolean | null | undefined;

const EMPTY_CONDITIONS: Conditions = {
  pregnant: null,
  immunodeficient: null,
  healthy_for_pharmacy: null,
  autoimmune: null,
  risk_conditions: null,
  indications: {},
  contraindication_or_allergy_noted: null,
  post_exposure: null,
  tbe_series_verified: null,
  tbe_exposure: null,
  work_or_travel: null,
  covid_infection_date: null,
};

const FACTS: Array<[keyof Conditions, string]> = [
  ["pregnant", "ask.pregnant"],
  ["immunodeficient", "ask.immunodeficient"],
  ["healthy_for_pharmacy", "ask.healthy_for_pharmacy"],
  ["autoimmune", "ask.autoimmune"],
  ["contraindication_or_allergy_noted", "ask.contraindication"],
  ["post_exposure", "ask.post_exposure"],
  ["tbe_exposure", "ask.tbe_exposure"],
  ["tbe_series_verified", "ask.tbe_series_verified"],
  ["work_or_travel", "ask.work_or_travel"],
];

const INDICATIONS: Array<[string, string]> = [
  ["influenza_risk", "ask.ind.influenza_risk"],
  ["covid_risk", "ask.ind.covid_risk"],
  ["pneumo_risk", "ask.ind.pneumo_risk"],
  ["rsv_high_risk", "ask.ind.rsv_high_risk"],
  ["rsv_very_high_risk", "ask.ind.rsv_very_high_risk"],
  ["men_risk", "ask.ind.men_risk"],
];

function TriState({ value, onChange }: { value: Tri; onChange: (v: boolean | null) => void }) {
  const v = value ?? null;
  return (
    <span className="tri">
      {([[true, "Yes"], [false, "No"], [null, "Unknown"]] as const).map(([opt, name]) => (
        <button key={name} className={v === opt ? "on" : ""} onClick={() => onChange(opt)}>{name}</button>
      ))}
    </span>
  );
}

interface Props {
  rulebook: Rulebook;
  sha256: string;
  birthDate: string;
  onBirthDate: (d: string) => void;
  entries: Entry[];
}

export function VisitStep({ rulebook, sha256, birthDate, onBirthDate, entries }: Props) {
  const cantons = useMemo(
    () => Object.entries(rulebook.cantonal.cantons).sort(([a], [b]) => a.localeCompare(b)),
    [rulebook],
  );
  const [canton, setCanton] = useState("");
  const [compareCanton, setCompareCanton] = useState("");
  const [conditions, setConditions] = useState<Conditions>(EMPTY_CONDITIONS);
  const [historyKnown, setHistoryKnown] = useState<boolean | null>(entries.length ? true : null);
  const [targets, setTargets] = useState<Target[]>(TARGETS);

  const input = (pharmacy_canton: string): CounterInput => ({
    pharmacy_canton,
    language: "en",
    birth_date: birthDate || null,
    age: null,
    conditions,
    history_known: historyKnown,
    entries,
    question: { vaccines: targets },
  });
  const visit = canton ? evaluateVisit(input(canton), rulebook, { rulebook_sha256: sha256 }) : null;
  const compare = canton && compareCanton ? evaluateVisit(input(compareCanton), rulebook, { rulebook_sha256: sha256 }) : null;

  const setCondition = (k: keyof Conditions, v: unknown) => setConditions((c) => ({ ...c, [k]: v }));
  const setIndication = (k: string, v: boolean | null) =>
    setConditions((c) => ({ ...c, indications: { ...c.indications, [k]: v } }));

  // Answer a follow-up question by its field path from the engine.
  function answer(field: string, value: boolean | null) {
    if (field === "history_known") return setHistoryKnown(value);
    if (field.startsWith("conditions.indications.")) return setIndication(field.split(".")[2], value);
    if (field.startsWith("conditions.")) return setCondition(field.split(".")[1] as keyof Conditions, value);
  }

  const q = visit?.next_question?.question;
  const unanswered = visit?.results.filter((r) => r.result === "follow_up_question").length ?? 0;

  return (
    <>
      <section className="card">
        <h2>3 · Visit</h2>
        <div className="row">
          <label>
            Pharmacy canton{" "}
            <select value={canton} onChange={(e) => setCanton(e.target.value)}>
              <option value="">Choose…</option>
              {cantons.map(([code, c]) => <option key={code} value={code}>{code} · {c.name}</option>)}
            </select>
          </label>
          <label>
            Compare with{" "}
            <select value={compareCanton} onChange={(e) => setCompareCanton(e.target.value)}>
              <option value="">—</option>
              {cantons.filter(([code]) => code !== canton).map(([code, c]) => <option key={code} value={code}>{code} · {c.name}</option>)}
            </select>
          </label>
          <label>
            Date of birth <input type="date" value={birthDate} onChange={(e) => onBirthDate(e.target.value)} />
          </label>
        </div>
        <div className="row wrap">
          {TARGETS.map((t) => (
            <label key={t} className="chip">
              <input
                type="checkbox"
                checked={targets.includes(t)}
                onChange={(e) => setTargets(e.target.checked ? TARGETS.filter((x) => x === t || targets.includes(x)) : targets.filter((x) => x !== t))}
              />{" "}
              {TARGET_LABELS[t]}
            </label>
          ))}
        </div>
      </section>

      {visit && q && (
        <section className="card question">
          <h3>Question ({unanswered} line{unanswered === 1 ? "" : "s"} waiting)</h3>
          <p>{label(q.key)}</p>
          {q.field === "birth_date" ? (
            <input type="date" value={birthDate} onChange={(e) => onBirthDate(e.target.value)} />
          ) : q.field === "conditions.covid_infection_date" ? (
            <span className="row">
              <input type="date" onChange={(e) => setCondition("covid_infection_date", e.target.value || null)} />
              <button onClick={() => setCondition("covid_infection_date", "none")}>No known infection</button>
            </span>
          ) : q.field === "conditions.risk_conditions" ? (
            <RiskChecklist value={conditions.risk_conditions} onChange={(v) => setCondition("risk_conditions", v)} />
          ) : (
            <TriState value={null} onChange={(v) => answer(q.field, v)} />
          )}
          {q.source && <SourceRef id={q.source} rulebook={rulebook} />}
        </section>
      )}

      {visit && visit.validation_errors.length > 0 && (
        <p className="error">Input problem in: {visit.validation_errors.join(", ")}</p>
      )}

      {visit && (
        <section className="card">
          <h2>Result · {canton}{compareCanton ? ` vs ${compareCanton}` : ""}</h2>
          <p className="muted">
            Rules {visit.rules_version} · engine {visit.engine_version} · evaluated on {visit.evaluated_on}
          </p>
          {visit.results.map((r) => (
            <ResultCard
              key={r.vaccine}
              result={r}
              compare={compare?.results.find((c) => c.vaccine === r.vaccine)}
              canton={canton}
              compareCanton={compareCanton}
              rulebook={rulebook}
            />
          ))}
          {visit.same_visit && (
            <p>
              <b>Same visit:</b> {visit.same_visit.same_visit} · {text(visit.same_visit.reason)}
            </p>
          )}
        </section>
      )}

      <details className="card">
        <summary>All facts ({historyKnown === null ? "record unknown" : historyKnown ? "record present" : "no record"})</summary>
        <div className="facts">
          <div className="fact">
            <span>{label("ask.history_known")}</span>
            <TriState value={historyKnown} onChange={setHistoryKnown} />
          </div>
          {FACTS.map(([k, key]) => (
            <div className="fact" key={k}>
              <span>{label(key)}</span>
              <TriState value={conditions[k] as Tri} onChange={(v) => setCondition(k, v)} />
            </div>
          ))}
          {INDICATIONS.map(([k, key]) => (
            <div className="fact" key={k}>
              <span>{label(key)}</span>
              <TriState value={(conditions.indications as Record<string, Tri>)?.[k]} onChange={(v) => setIndication(k, v)} />
            </div>
          ))}
          <div className="fact">
            <span>Risk checklist</span>
            <RiskChecklist value={conditions.risk_conditions} onChange={(v) => setCondition("risk_conditions", v)} />
          </div>
        </div>
      </details>
    </>
  );
}

// Checklist is all or nothing: null means not asked yet; an array means every unticked item is "no".
function RiskChecklist({ value, onChange }: { value: RiskCondition[] | null; onChange: (v: RiskCondition[] | null) => void }) {
  const [draft, setDraft] = useState<RiskCondition[]>(value ?? []);
  return (
    <div>
      <div className="row wrap">
        {Object.entries(RISK_LABELS).map(([k, name]) => (
          <label key={k} className="chip">
            <input
              type="checkbox"
              checked={draft.includes(k as RiskCondition)}
              onChange={(e) => setDraft(e.target.checked ? [...draft, k as RiskCondition] : draft.filter((x) => x !== k))}
            />{" "}
            {name}
          </label>
        ))}
      </div>
      <div className="row">
        <button className="primary" onClick={() => onChange(draft)}>Checklist done</button>
        <button onClick={() => { setDraft([]); onChange(null); }}>Reset to unknown</button>
        <span className="muted">{value === null ? "Not asked yet" : `${value.length} ticked`}</span>
      </div>
    </div>
  );
}

function Permission({ r, canton }: { r: VaccineResult | undefined; canton: string }) {
  if (!r) return null;
  if (r.result !== "answer") return <span className="muted">{canton}: {r.result === "unknown" ? "needs review" : "question pending"}</span>;
  const p = r.pharmacy;
  return (
    <span className={`perm perm-${p.permission}`}>
      {canton}: {label(`permission.${p.permission}`)}
      {p.min_age !== null ? ` · from age ${p.min_age}` : ""}
      {p.conditions_key ? ` · ${label(p.conditions_key)}` : ""}
    </span>
  );
}

function ResultCard({ result: r, compare, canton, compareCanton, rulebook }: {
  result: VaccineResult;
  compare?: VaccineResult;
  canton: string;
  compareCanton: string;
  rulebook: Rulebook;
}) {
  const title = TARGET_LABELS[r.vaccine];
  if (r.result === "follow_up_question") {
    return <div className="result pending"><b>{title}</b> · waiting for: {label(r.question.key)}</div>;
  }
  if (r.result === "unknown") {
    return (
      <div className="result unknown">
        <b>{title}</b> · Human review needed: {text(r.where_to_check)}
        {r.needs_review.length > 0 && <div className="muted">Lines: {r.needs_review.join(", ")}</div>}
        {r.where_to_check.source && <SourceRef id={r.where_to_check.source} rulebook={rulebook} />}
      </div>
    );
  }
  const rec = r.recommendation;
  const allSources = [...new Set([...rec.sources, ...r.pharmacy.sources, ...r.insurance.sources])];
  return (
    <div className={`result status-${rec.status}`}>
      <div className="row">
        <b>{title}</b>
        <span className="badge">{label(`status.${rec.status}`)}</span>
        {rec.next_dose && <span>next dose {rec.next_dose.earliest ? "from " : ""}{rec.next_dose.date}</span>}
        {r.doctor_needed.value && <span className="badge doctor">Doctor needed</span>}
      </div>
      <div className="muted">{text(rec.reason)}</div>
      <div className="row wrap">
        <Permission r={r} canton={canton} />
        {compareCanton && <Permission r={compare} canton={compareCanton} />}
        <span>{label(`coverage.${r.insurance.covered}`)} (from {r.insurance.as_of}) · {text(r.insurance.reason)}</span>
      </div>
      {r.doctor_needed.reasons.map((x) => <div key={x.key} className="warn">Doctor: {text(x)}</div>)}
      {r.warnings.map((x) => <div key={x.key} className="warn">⚠ {text(x)}</div>)}
      <details>
        <summary>Calculation, checks and {allSources.length} sources</summary>
        <ol>{rec.calculation.map((s, i) => <li key={i}>{text(s)}{s.source ? ` [${s.source}]` : ""}</li>)}</ol>
        {r.checks.length > 0 && <ul>{r.checks.map((c) => <li key={c.key}>Check: {text(c)}</li>)}</ul>}
        {allSources.map((id) => <SourceRef key={id} id={id} rulebook={rulebook} />)}
      </details>
    </div>
  );
}

function SourceRef({ id, rulebook }: { id: string; rulebook: Rulebook }) {
  const s: Source | undefined = findSource(id, rulebook);
  if (!s) return <div className="source muted">[{id}] source not found</div>;
  const where = "pdf_page" in s.locator ? `p. ${s.locator.pdf_page}` : `${s.locator.sheet} row ${s.locator.row}`;
  return (
    <details className="source">
      <summary>[{id}] {s.document} · {s.section} · {where}</summary>
      <blockquote>{s.quote}</blockquote>
      {s.url && <a href={s.url} target="_blank" rel="noreferrer">{s.url}</a>}
    </details>
  );
}
