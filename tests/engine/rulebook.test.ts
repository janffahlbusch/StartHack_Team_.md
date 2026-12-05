import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { rulebookText } from "../../scripts/build_rulebook.mjs";
import { loadRulebook } from "../../src/engine/rulebook";
import { RULEBOOK } from "./fixtures";

const text = rulebookText(RULEBOOK);
const sha = (s: string) => createHash("sha256").update(s, "utf8").digest("hex");
const env = { url: "https://example.supabase.co", anonKey: "anon" };
const reply = (rows: unknown, status = 200) => (async () => new Response(JSON.stringify(rows), { status })) as unknown as typeof fetch;

describe("rulebook built from rules/", () => {
  it("every rule parameter cites a source that exists, or is marked OPEN", () => {
    const ids = new Set(RULEBOOK.sources.map((s) => s.id));
    const walk = (x: unknown, path: string): void => {
      if (!x || typeof x !== "object") return;
      if ("value" in (x as object)) {
        const p = x as { source: string | null; open?: string };
        if (p.source) expect(ids.has(p.source), path).toBe(true);
        else expect(p.open, `${path} has neither a source nor an OPEN note`).toBeTruthy();
        return;
      }
      for (const [k, v] of Object.entries(x)) walk(v, `${path}.${k}`);
    };
    for (const [k, v] of Object.entries(RULEBOOK.vaccines)) walk(v, k);
  });

  it("has a version that only depends on the content", () => {
    expect(RULEBOOK.version).toMatch(/^\d{4}-\d{2}-\d{2}\+[0-9a-f]{10}$/);
    expect(RULEBOOK.version.startsWith(`${RULEBOOK.frozen}+`)).toBe(true);
  });
});

describe("loadRulebook (Supabase only, no fallback)", () => {
  it("fails without Supabase configuration", async () => {
    expect(await loadRulebook({}, reply([]))).toEqual({ ok: false, error: "supabase_not_configured" });
  });

  it("uses a published rulebook whose hash matches", async () => {
    const r = await loadRulebook(env, reply([{ version: RULEBOOK.version, sha256: sha(text), content: text, published_at: "2026-12-05T10:00:00Z" }]));
    expect(r.ok && r.rulebook.version).toBe(RULEBOOK.version);
  });

  it("refuses a rulebook whose hash does not match", async () => {
    const r = await loadRulebook(env, reply([{ version: RULEBOOK.version, sha256: sha(text), content: text.replace("16", "15") }]));
    expect(r).toEqual({ ok: false, error: "hash_mismatch" });
  });

  it("refuses a wrong schema or version label", async () => {
    const bad = JSON.stringify({ ...RULEBOOK, schema_version: 99 });
    expect(await loadRulebook(env, reply([{ version: "x", sha256: sha(bad), content: bad }]))).toEqual({ ok: false, error: "invalid_rulebook" });
  });

  it("rejects content whose recomputed transport hash matches but whose version fingerprint is stale", async () => {
    const changed = structuredClone(RULEBOOK);
    changed.vaccines.tbe.booster_interval_years.value = 11;
    const body = rulebookText(changed);
    expect(await loadRulebook(env, reply([{ version: changed.version, sha256: sha(body), content: body }]))).toEqual({ ok: false, error: "version_hash_mismatch" });
  });

  it("reports unreachable, empty and HTTP errors", async () => {
    const down = (async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;
    expect(await loadRulebook(env, down)).toEqual({ ok: false, error: "unreachable" });
    expect(await loadRulebook(env, reply([]))).toEqual({ ok: false, error: "none_published" });
    expect(await loadRulebook(env, reply({}, 500))).toEqual({ ok: false, error: "http_500" });
  });
});
