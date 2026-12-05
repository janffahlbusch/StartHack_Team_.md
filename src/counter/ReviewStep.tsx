import type { BookletPage1, Entry, VaccineKey } from "../engine/types";
import { VACCINE_KEYS } from "../engine/input-validation";
import type { ReadMeta } from "../reader";

// Step 2: the pharmacist checks every line against the booklet. Nothing reaches the rules
// engine as a fact until it is confirmed here; flagged lines show the zoomed crop.

export function isFlagged(e: Entry): boolean {
  return e.confidence !== "high" || e.issues.length > 0 || !e.has_stamp || e.self_reported || e.date === null || e.vaccine === "unknown";
}

// Same shapes the engine validates (FORMATS.md: "1977" year, "2013-06" month).
export function dateMatchesPrecision(e: Pick<Entry, "date" | "date_precision">): boolean {
  if (e.date === null) return e.date_precision === null;
  if (e.date_precision === "day") return /^\d{4}-\d{2}-\d{2}$/.test(e.date) && !Number.isNaN(Date.parse(e.date));
  if (e.date_precision === "month") return /^\d{4}-(0[1-9]|1[0-2])$/.test(e.date);
  if (e.date_precision === "year") return /^\d{4}$/.test(e.date);
  return false;
}

function precisionOf(date: string): Entry["date_precision"] {
  if (/^\d{4}-\d{2}-\d{2}$/.test(date)) return "day";
  if (/^\d{4}-\d{2}$/.test(date)) return "month";
  if (/^\d{4}$/.test(date)) return "year";
  return null;
}

let manualCounter = 0;
export function manualEntry(): Entry {
  manualCounter += 1;
  return {
    entry_id: `manual-${manualCounter}`,
    vaccine: "unknown",
    product_raw: null,
    page_heading_raw: null,
    date_raw: null,
    date: null,
    date_precision: null,
    dose_label: null,
    lot: null,
    has_stamp: false,
    self_reported: false,
    source: { kind: "manual" },
    confidence: "high",
    issues: [],
    confirmed_by_pharmacist: false,
  };
}

interface Props {
  page1: BookletPage1 | null;
  birthDate: string;
  onBirthDate: (d: string) => void;
  entries: Entry[];
  onEntries: (entries: Entry[]) => void;
  rowPreviews: Record<string, string>;
  meta?: ReadMeta;
}

export function ReviewStep({ page1, birthDate, onBirthDate, entries, onEntries, rowPreviews, meta }: Props) {
  const update = (id: string, patch: Partial<Entry>) =>
    onEntries(entries.map((e) => (e.entry_id === id ? { ...e, ...patch } : e)));
  const confirmed = entries.filter((e) => e.confirmed_by_pharmacist).length;
  const clearOnes = entries.filter((e) => !isFlagged(e) && !e.confirmed_by_pharmacist);

  return (
    <section className="card">
      <h2>2 · Check what was read</h2>
      {meta && (
        <p className="muted">
          Read with {meta.backend}
          {meta.model ? ` (${meta.model})` : ""} in {(meta.durationMs / 1000).toFixed(1)} s
          {meta.fallbackReason ? ` · fallback: ${meta.fallbackReason}` : ""}
        </p>
      )}

      <div className="row">
        <label>
          Date of birth{" "}
          <input type="date" value={birthDate} onChange={(e) => onBirthDate(e.target.value)} />
        </label>
        {!birthDate && <span className="warn">Not read from the booklet: please enter it.</span>}
        {page1?.birth_date && page1.birth_date !== birthDate && (
          <span className="muted">Booklet says {page1.birth_date}</span>
        )}
      </div>
      {(page1?.allergies_raw || page1?.remarks_raw) && (
        <div className="note">
          {page1.allergies_raw && <p><b>Allergies (as written):</b> {page1.allergies_raw}</p>}
          {page1.remarks_raw && <p><b>Remarks (as written):</b> {page1.remarks_raw}</p>}
          <p className="muted">Shown as written, never interpreted. Set "contraindication or allergy" below if it applies.</p>
        </div>
      )}

      <div className="row">
        <span>
          {confirmed} / {entries.length} confirmed
        </span>
        <button disabled={!clearOnes.length} onClick={() => onEntries(entries.map((e) => (isFlagged(e) ? e : { ...e, confirmed_by_pharmacist: true })))}>
          Confirm {clearOnes.length} clear line{clearOnes.length === 1 ? "" : "s"}
        </button>
        <button onClick={() => onEntries([...entries, manualEntry()])}>Add line</button>
      </div>

      <table className="entries">
        <thead>
          <tr>
            <th>Source</th>
            <th>As written</th>
            <th>Vaccine</th>
            <th>Date</th>
            <th>Stamp</th>
            <th>Confirmed</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {entries.map((e) => {
            const flagged = isFlagged(e);
            const dateOk = dateMatchesPrecision(e);
            return (
              <tr key={e.entry_id} className={e.confirmed_by_pharmacist ? "ok" : flagged ? "flagged" : ""}>
                <td className="nowrap">
                  {e.source.kind === "booklet" ? `p${e.source.page} r${e.source.row}` : "manual"}
                </td>
                <td>
                  <div>{e.product_raw ?? "—"}</div>
                  <div className="muted">{e.date_raw ?? ""}{e.self_reported ? " · self-reported" : ""}</div>
                  {rowPreviews[e.entry_id] && <img className="crop" src={rowPreviews[e.entry_id]} alt="Zoomed booklet line" />}
                  {e.issues.map((i) => (
                    <div key={i} className="issue">⚠ {i}</div>
                  ))}
                </td>
                <td>
                  <select
                    value={e.vaccine}
                    onChange={(ev) => update(e.entry_id, { vaccine: ev.target.value as VaccineKey, confirmed_by_pharmacist: false })}
                  >
                    {VACCINE_KEYS.map((k) => (
                      <option key={k} value={k}>{k}</option>
                    ))}
                  </select>
                </td>
                <td>
                  <input
                    className={dateOk ? "" : "invalid"}
                    placeholder="YYYY-MM-DD"
                    size={11}
                    value={e.date ?? ""}
                    onChange={(ev) => {
                      const date = ev.target.value.trim() || null;
                      update(e.entry_id, { date, date_precision: date ? precisionOf(date) : null, confirmed_by_pharmacist: false });
                    }}
                  />
                  {e.date_precision && e.date_precision !== "day" && <div className="muted">{e.date_precision} only</div>}
                </td>
                <td>
                  <input type="checkbox" checked={e.has_stamp} onChange={(ev) => update(e.entry_id, { has_stamp: ev.target.checked })} />
                </td>
                <td>
                  <input
                    type="checkbox"
                    checked={e.confirmed_by_pharmacist}
                    disabled={!dateOk}
                    title={dateOk ? "" : "Fix the date first"}
                    onChange={(ev) => update(e.entry_id, { confirmed_by_pharmacist: ev.target.checked })}
                  />
                </td>
                <td>
                  <button className="link" onClick={() => onEntries(entries.filter((x) => x.entry_id !== e.entry_id))}>Remove</button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {entries.length === 0 && <p className="muted">No lines. Add them manually or continue without a record.</p>}
    </section>
  );
}
