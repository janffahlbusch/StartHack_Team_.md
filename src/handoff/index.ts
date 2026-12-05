// Handoff QR: carry a finished run into the next run (another pharmacy, another canton, a later visit).
//
// Stateless by design: nothing is stored anywhere. The QR itself is the only carrier, and the caller
// drops it when a new session starts. The token holds the counter input (confirmed entries and
// answers), the question history and a compact fingerprint of the output, never the booklet image,
// file names or page/row references. On import the result is always recalculated with the current
// rulebook; the embedded output is only used to show what changed.
//
// The QR is produced together with the output (evaluateVisitWithHandoff), but only once the run is
// finished: while the engine still has follow-up questions or the input is invalid, `handoff` is null.
import QRCode from "qrcode";
import { evaluateVisit, type Rulebook, type VisitResult } from "../engine";
import { inputErrors } from "../engine/input-validation";
import { ENGINE_VERSION } from "../engine/version";
import { TODAY } from "../settings";
import type { CounterInput, Coverage, Permission, SameVisit, Status, Target, VaccineResult } from "../engine/types";

export const HANDOFF_VERSION = 1;
const PREFIX = "H1.";
/** QR version 40 at error correction M holds 2331 bytes; keep room for a URL prefix. */
export const MAX_TOKEN_CHARS = 2000;
/** Guard against decompression bombs: a real payload is a few KB. */
const MAX_JSON_BYTES = 64 * 1024;

/** One answered question, in the order it was answered. `asked` is who asked it (null = volunteered). */
export interface HistoryStep {
  param: string;
  value: unknown;
  asked: "basics" | "engine" | null;
}

/** The part of a vaccine result that decides what the pharmacist does. */
export interface OutputFingerprint {
  vaccine: Target;
  result: VaccineResult["result"];
  status: Status | null;
  permission: Permission | null;
  covered: Coverage | null;
  doctor_needed: boolean | null;
  /** Follow-up field or where-to-check key, so unknown/question results compare too. */
  detail: string | null;
}

export interface HandoffPayload {
  v: typeof HANDOFF_VERSION;
  created: string; // consultation date of the run that produced it
  rules_version: string;
  engine_version: string;
  rulebook_sha256: string | null;
  input: CounterInput;
  history: HistoryStep[];
  output: { results: OutputFingerprint[]; same_visit: SameVisit["same_visit"] | null };
}

export interface Handoff {
  token: string;
  /** What the QR encodes: `${baseUrl}#h=<token>` when a base URL is given, otherwise the token. */
  qr_text: string;
  qr_svg: string;
}

export type HandoffWarning =
  | { code: "rules_version_changed"; from: string; to: string }
  | { code: "rulebook_changed"; version: string } // same label, different content hash
  | { code: "engine_version_changed"; from: string; to: string }
  | { code: "rules_version_unverified"; from: string }; // current rulebook could not be loaded

export type ImportResult =
  | {
      ok: true;
      input: CounterInput;
      history: HistoryStep[];
      previous: Pick<HandoffPayload, "created" | "rules_version" | "engine_version" | "rulebook_sha256" | "output">;
      warnings: HandoffWarning[];
    }
  | { ok: false; error: "malformed" | "unsupported_version" | "too_large" | "invalid_input" };

export interface VaccineChange {
  vaccine: Target;
  before: OutputFingerprint | null;
  after: OutputFingerprint | null;
}

/* ------------------------------------------------------------------ */
/* Output with QR                                                      */
/* ------------------------------------------------------------------ */

/** True when nothing is left to ask and the input was valid: the moment the QR is offered. */
export function isRunFinished(visit: VisitResult): boolean {
  return visit.validation_errors.length === 0 && !visit.results.some((r) => r.result === "follow_up_question");
}

/**
 * Evaluate a visit and attach the handoff QR to the output once the run is finished.
 * `history` is the question path the caller recorded; the engine does not keep one.
 */
export async function evaluateVisitWithHandoff(
  input: CounterInput,
  rulebook: Rulebook,
  options: { history: HistoryStep[]; rulebook_sha256?: string; baseUrl?: string },
): Promise<VisitResult & { handoff: Handoff | null }> {
  const visit = evaluateVisit(input, rulebook, options.rulebook_sha256 ? { rulebook_sha256: options.rulebook_sha256 } : undefined);
  const handoff = isRunFinished(visit) ? await createHandoff(input, options.history, visit, options.baseUrl) : null;
  return { ...visit, handoff };
}

/** Build the token and QR for a finished run. Throws if the run is not finished or does not fit a QR. */
export async function createHandoff(input: CounterInput, history: HistoryStep[], visit: VisitResult, baseUrl?: string): Promise<Handoff> {
  if (!isRunFinished(visit)) throw new Error("run_not_finished");
  const payload: HandoffPayload = {
    v: HANDOFF_VERSION,
    created: visit.evaluated_on,
    rules_version: visit.rules_version,
    engine_version: visit.engine_version,
    rulebook_sha256: visit.rulebook_sha256,
    input: sanitizeInput(input),
    history: history.map(({ param, value, asked }) => ({ param, value: value ?? null, asked: asked ?? null })),
    output: { results: visit.results.map(fingerprint), same_visit: visit.same_visit?.same_visit ?? null },
  };
  const token = await encodeHandoff(payload);
  const qr_text = baseUrl ? `${baseUrl}#h=${token}` : token;
  const qr_svg = await QRCode.toString(qr_text, { type: "svg", errorCorrectionLevel: "M", margin: 2 });
  return { token, qr_text, qr_svg };
}

/* ------------------------------------------------------------------ */
/* Import                                                              */
/* ------------------------------------------------------------------ */

/**
 * Read a scanned QR (a bare token or a URL with `#h=`) and compare its rules version with the
 * current rulebook. `current` is null when the rulebook could not be loaded. The caller restores
 * `input` and `history`, re-runs the engine and can show `diffOutputs(previous.output, newResults)`.
 */
export async function importHandoff(
  scanned: string,
  current: { rules_version: string; rulebook_sha256?: string | null; engine_version?: string } | null,
): Promise<ImportResult> {
  const decoded = await decodeHandoff(scanned);
  if (!decoded.ok) return decoded;
  const p = decoded.payload;
  const warnings: HandoffWarning[] = [];
  if (!current) warnings.push({ code: "rules_version_unverified", from: p.rules_version });
  else {
    if (current.rules_version !== p.rules_version) {
      warnings.push({ code: "rules_version_changed", from: p.rules_version, to: current.rules_version });
    } else if (current.rulebook_sha256 && p.rulebook_sha256 && current.rulebook_sha256 !== p.rulebook_sha256) {
      warnings.push({ code: "rulebook_changed", version: p.rules_version });
    }
    const engine = current.engine_version ?? ENGINE_VERSION;
    if (engine !== p.engine_version) warnings.push({ code: "engine_version_changed", from: p.engine_version, to: engine });
  }
  const { created, rules_version, engine_version, rulebook_sha256, output } = p;
  return {
    ok: true,
    input: p.input,
    history: p.history,
    previous: { created, rules_version, engine_version, rulebook_sha256, output },
    warnings,
  };
}

/** Vaccines whose decisive fields differ between the previous run and the recalculated one. */
export function diffOutputs(previous: OutputFingerprint[], current: VaccineResult[]): VaccineChange[] {
  const now = new Map(current.map((r) => [r.vaccine, fingerprint(r)]));
  const before = new Map(previous.map((f) => [f.vaccine, f]));
  const changes: VaccineChange[] = [];
  for (const vaccine of new Set<Target>([...before.keys(), ...now.keys()])) {
    const a = before.get(vaccine) ?? null;
    const b = now.get(vaccine) ?? null;
    if (JSON.stringify(a) !== JSON.stringify(b)) changes.push({ vaccine, before: a, after: b });
  }
  return changes;
}

/* ------------------------------------------------------------------ */
/* Codec                                                               */
/* ------------------------------------------------------------------ */

export async function encodeHandoff(payload: HandoffPayload): Promise<string> {
  const bytes = await pipe(new TextEncoder().encode(JSON.stringify(payload)), new CompressionStream("deflate-raw"));
  const token = PREFIX + toBase64Url(bytes);
  if (token.length > MAX_TOKEN_CHARS) throw new Error("too_large");
  return token;
}

export async function decodeHandoff(
  scanned: string,
): Promise<{ ok: true; payload: HandoffPayload } | { ok: false; error: "malformed" | "unsupported_version" | "too_large" | "invalid_input" }> {
  const token = extractToken(scanned);
  if (!token) return { ok: false, error: "malformed" };
  if (token.length > MAX_TOKEN_CHARS) return { ok: false, error: "too_large" };
  if (!token.startsWith(PREFIX)) return { ok: false, error: /^H\d+\./.test(token) ? "unsupported_version" : "malformed" };
  let payload: unknown;
  try {
    const json = await pipe(fromBase64Url(token.slice(PREFIX.length)), new DecompressionStream("deflate-raw"), MAX_JSON_BYTES);
    payload = JSON.parse(new TextDecoder().decode(json));
  } catch (err) {
    return { ok: false, error: err instanceof Error && err.message === "too_large" ? "too_large" : "malformed" };
  }
  if (!isObj(payload)) return { ok: false, error: "malformed" };
  if (payload.v !== HANDOFF_VERSION) return { ok: false, error: "unsupported_version" };
  if (!isPayloadShape(payload)) return { ok: false, error: "malformed" };
  const input = sanitizeInput(payload.input);
  if (inputErrors(input, input.today ?? TODAY).length) return { ok: false, error: "invalid_input" };
  return { ok: true, payload: { ...payload, input } };
}

/** Accepts the bare token, `…#h=<token>` or `…?h=<token>`. */
export function extractToken(scanned: string): string | null {
  const s = scanned.trim();
  const m = s.match(/[#?&]h=([A-Za-z0-9._-]+)/);
  if (m) return m[1];
  return /^[A-Za-z0-9._-]+$/.test(s) ? s : null;
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

/**
 * Keep the facts, drop where they were read from. Booklet file/page/row become a manual source,
 * so no image reference ever leaves the device; unknown keys are dropped.
 */
function sanitizeInput(input: CounterInput): CounterInput {
  const c = input.conditions;
  return {
    pharmacy_canton: input.pharmacy_canton,
    language: input.language,
    today: input.today,
    birth_date: input.birth_date ?? null,
    age: input.age ?? null,
    conditions: {
      pregnant: c?.pregnant ?? null,
      immunodeficient: c?.immunodeficient ?? null,
      healthy_for_pharmacy: c?.healthy_for_pharmacy ?? null,
      autoimmune: c?.autoimmune ?? null,
      risk_conditions: c?.risk_conditions ?? null,
      indications: c?.indications ?? {},
      contraindication_or_allergy_noted: c?.contraindication_or_allergy_noted ?? null,
      post_exposure: c?.post_exposure ?? null,
      tbe_series_verified: c?.tbe_series_verified ?? null,
      tbe_exposure: c?.tbe_exposure ?? null,
      work_or_travel: c?.work_or_travel ?? null,
      covid_infection_date: c?.covid_infection_date ?? null,
    },
    history_known: input.history_known ?? null,
    entries: (Array.isArray(input.entries) ? input.entries : []).map((e) => ({
      entry_id: e.entry_id,
      vaccine: e.vaccine,
      product_raw: e.product_raw ?? null,
      page_heading_raw: null,
      date_raw: e.date_raw ?? null,
      date: e.date ?? null,
      date_precision: e.date_precision ?? null,
      dose_label: e.dose_label ?? null,
      lot: e.lot ?? null,
      has_stamp: e.has_stamp,
      self_reported: e.self_reported,
      source: { kind: "manual" },
      confidence: e.confidence,
      issues: Array.isArray(e.issues) ? e.issues : [],
      confirmed_by_pharmacist: e.confirmed_by_pharmacist,
    })),
    question: { vaccines: Array.isArray(input.question?.vaccines) ? [...input.question.vaccines] : [] },
  };
}

function fingerprint(r: VaccineResult): OutputFingerprint {
  if (r.result === "answer") {
    return {
      vaccine: r.vaccine,
      result: r.result,
      status: r.recommendation.status,
      permission: r.pharmacy.permission,
      covered: r.insurance.covered,
      doctor_needed: r.doctor_needed.value,
      detail: r.recommendation.reason.key,
    };
  }
  const detail = r.result === "follow_up_question" ? r.question.field : r.where_to_check.key;
  return { vaccine: r.vaccine, result: r.result, status: null, permission: null, covered: null, doctor_needed: null, detail };
}

const isObj = (x: unknown): x is Record<string, any> => !!x && typeof x === "object" && !Array.isArray(x);

function isPayloadShape(p: Record<string, any>): p is HandoffPayload {
  return (
    typeof p.created === "string" &&
    typeof p.rules_version === "string" &&
    typeof p.engine_version === "string" &&
    (p.rulebook_sha256 === null || typeof p.rulebook_sha256 === "string") &&
    isObj(p.input) &&
    Array.isArray(p.history) &&
    p.history.every((h: unknown) => isObj(h) && typeof h.param === "string" && "value" in h && [null, "basics", "engine"].includes(h.asked)) &&
    isObj(p.output) &&
    Array.isArray(p.output.results) &&
    p.output.results.every((f: unknown) => isObj(f) && typeof f.vaccine === "string" && typeof f.result === "string")
  );
}

async function pipe(bytes: Uint8Array, transform: CompressionStream | DecompressionStream, limit = Infinity): Promise<Uint8Array> {
  const reader = new Blob([bytes as BlobPart]).stream().pipeThrough(transform).getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel();
      throw new Error("too_large");
    }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

function toBase64Url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(s: string): Uint8Array {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (s.length % 4)) % 4);
  const bin = atob(b64);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
