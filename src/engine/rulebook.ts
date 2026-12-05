// The rulebook: one versioned JSON document with every rule parameter, the cantonal table and all sources.
// Built from rules/ by scripts/build_rulebook.mjs and published to Supabase (table public.rulebooks).
// The app loads it from there; there is no copy in the app. Without a verified rulebook the app gives
// no answers rather than answering on old rules.
// Only rule data travels over the network: patient data never leaves the browser.
import { validateRulebook } from "./validate-rulebook.mjs";
import type { Source, Target, VaccineInfo } from "./types";

export const SCHEMA_VERSION = 1;

/** A rule value with the id of the source passage it comes from. `open` marks an OPEN item. */
export interface Param<T = unknown> {
  value: T;
  source: string | null;
  open?: string;
}

export interface CantonalRow {
  canton: string;
  vaccine: string;
  permission: "allowed" | "not_in_cantonal_list" | "follow_up_only";
  dtpa_ipv_permission?: "listed" | "excluded"; // absent when unconfirmed or on an older rulebook
  min_age: number | null;
  prescription: string | null;
  note: string | null;
  status: string | null;
  url: string | null;
  source: string | null;
  source_date: string | null;
}

export interface CantonCondition {
  excludes: string[];
  healthy_only: boolean;
  warnings: string[];
  source: string;
}

export interface Rulebook {
  schema_version: number;
  engine_contract?: number; // absent in legacy schema-1 releases; explicitly supported as contract 1
  version: string;
  frozen: string;
  insurance_as_of: string;
  // Per-vaccine parameters (rules/vaccines/<target>.json). Read through `param()` in context.ts.
  vaccines: Record<string, Record<string, any>>;
  canton_conditions: Record<string, CantonCondition>;
  cantonal: { cantons: Record<string, { name: string; status: string | null; url: string | null }>; rules: CantonalRow[] };
  sources: Source[];
  // Optional: rulebooks published before the info block have neither. Built from rules/vaccine_info/.
  vaccine_info?: Record<Target, VaccineInfo>;
  messages?: Record<"de" | "fr", Messages>; // nested message tree for use-intl, e.g. messages.de.info.tbe.how
}

export interface Messages {
  [key: string]: string | Messages;
}

/** Structural compatibility and referential integrity, not clinical adjudication. */
export function isRulebook(x: unknown): x is Rulebook {
  try { return validateRulebook(x).length === 0; } catch { return false; }
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

// Must match the canonical serializer used when the version was built.
function stable(x: unknown): string {
  if (Array.isArray(x)) return `[${x.map(stable).join(",")}]`;
  if (x && typeof x === "object") {
    const obj = x as Record<string, unknown>;
    return `{${Object.keys(obj).sort().map(k => `${JSON.stringify(k)}:${stable(obj[k])}`).join(",")}}`;
  }
  return JSON.stringify(x);
}

export type LoadResult =
  | { ok: true; rulebook: Rulebook; published_at: string | null; sha256: string }
  | { ok: false; error: string };

/**
 * Dev-only fallback: load the rulebook built by `npm run rules:evidence` (build/rulebook.json,
 * served by the vite dev server). Never a production path and never a silent fallback: callers
 * try Supabase first and use this only when import.meta.env.DEV and Supabase failed.
 * published_at is null so the UI can mark the data as a local build.
 */
export async function loadLocalRulebook(fetchImpl: typeof fetch = fetch): Promise<LoadResult> {
  try {
    const res = await fetchImpl("/build/rulebook.json", { cache: "no-store" });
    if (!res.ok) return { ok: false, error: "local_rulebook_missing" };
    const content = await res.text();
    const parsed: unknown = JSON.parse(content);
    if (!isRulebook(parsed)) return { ok: false, error: "invalid_rulebook" };
    return { ok: true, rulebook: parsed, published_at: null, sha256: await sha256Hex(content) };
  } catch {
    return { ok: false, error: "local_rulebook_missing" };
  }
}

/**
 * Fetch the latest published rulebook from Supabase (table `rulebooks`, public read-only) and verify it:
 * sha256 of the stored text must match, the schema version must be the one this engine understands,
 * and the version label must match the content.
 */
export async function loadRulebook(
  env: { url?: string; anonKey?: string } = {
    url: import.meta.env.VITE_SUPABASE_URL,
    anonKey: import.meta.env.VITE_SUPABASE_ANON_KEY,
  },
  fetchImpl: typeof fetch = fetch,
): Promise<LoadResult> {
  if (!env.url || !env.anonKey) return { ok: false, error: "supabase_not_configured" };
  try {
    const res = await fetchImpl(
      `${env.url}/rest/v1/rulebooks?select=version,sha256,content,published_at&schema_version=eq.${SCHEMA_VERSION}&order=published_at.desc&limit=1`,
      { signal: AbortSignal.timeout(10000), cache: "no-store", headers: { apikey: env.anonKey, Authorization: `Bearer ${env.anonKey}` } },
    );
    if (!res.ok) return { ok: false, error: `http_${res.status}` };
    const rows = (await res.json()) as { version: string; sha256: string; content: string; published_at?: string }[];
    if (!Array.isArray(rows)) return { ok: false, error: "invalid_rulebook" };
    if (!rows.length) return { ok: false, error: "none_published" };
    const row = rows[0];
    if (!row || typeof row.content !== "string" || typeof row.sha256 !== "string") return { ok: false, error: "invalid_rulebook" };
    if ((await sha256Hex(row.content)) !== row.sha256) return { ok: false, error: "hash_mismatch" };
    const parsed: unknown = JSON.parse(row.content);
    if (!isRulebook(parsed) || parsed.version !== row.version) return { ok: false, error: "invalid_rulebook" };
    const { version, ...body } = parsed;
    if (!(await sha256Hex(stable(body))).startsWith(version.slice(-10))) return { ok: false, error: "version_hash_mismatch" };
    return { ok: true, rulebook: parsed, published_at: row.published_at ?? null, sha256: row.sha256 };
  } catch {
    return { ok: false, error: "unreachable" };
  }
}
