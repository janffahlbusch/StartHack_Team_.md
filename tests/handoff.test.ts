import { describe, expect, it } from "vitest";
import { evaluateVisit } from "../src/engine";
import { TARGETS, type CounterInput } from "../src/engine/types";
import {
  MAX_TOKEN_CHARS,
  createHandoff,
  decodeHandoff,
  diffOutputs,
  encodeHandoff,
  evaluateVisitWithHandoff,
  extractToken,
  importHandoff,
  type HistoryStep,
} from "../src/handoff";
import { B1_ENTRIES, RULEBOOK, entry, person } from "./engine/fixtures";

const HISTORY: HistoryStep[] = [
  { param: "birth_date", value: "1992-03-14", asked: "basics" },
  { param: "visit_reason", value: "walk_in", asked: "basics" },
  { param: "history_known", value: true, asked: "basics" },
  { param: "conditions.tbe_series_verified", value: true, asked: "engine" },
];

/** B1 Meier with every question answered for all targets: a finished run. */
function finished(over: Partial<CounterInput> = {}): CounterInput {
  const input = person({
    birth_date: "1992-03-14",
    entries: B1_ENTRIES.map((e, i) =>
      i === 0 ? { ...e, source: { kind: "booklet" as const, file: "B1_Meier_p2.jpg", page: 2, row: 1 } } : e,
    ),
    question: { vaccines: [...TARGETS] },
    conditions: { tbe_series_verified: true },
    ...over,
  });
  // Answer whatever the engine still asks with "no", so the test does not depend on rule details.
  for (let i = 0; i < 20; i++) {
    const q = evaluateVisit(input, RULEBOOK).next_question;
    if (!q) return input;
    const path = q.question.field.split(".");
    let target: any = input;
    for (const k of path.slice(0, -1)) target = target[k] ??= {};
    target[path.at(-1)!] = path.at(-1) === "risk_conditions" ? [] : false;
  }
  throw new Error("run did not finish");
}

describe("handoff QR", () => {
  it("attaches the QR to the output only when the run is finished", async () => {
    const open = await evaluateVisitWithHandoff(
      person({ question: { vaccines: ["tbe"] }, entries: B1_ENTRIES.slice(7), conditions: { tbe_series_verified: null } }),
      RULEBOOK,
      { history: HISTORY },
    );
    expect(open.next_question).not.toBeNull();
    expect(open.handoff).toBeNull();

    const done = await evaluateVisitWithHandoff(finished(), RULEBOOK, { history: HISTORY, baseUrl: "https://example.test/" });
    expect(done.next_question).toBeNull();
    expect(done.handoff?.qr_svg).toMatch(/^<svg/);
    expect(done.handoff?.qr_text).toBe(`https://example.test/#h=${done.handoff?.token}`);
    expect(done.handoff!.token.length).toBeLessThanOrEqual(MAX_TOKEN_CHARS);
  });

  it("refuses to build a handoff for an unfinished run", async () => {
    const input = person({ question: { vaccines: ["tbe"] }, entries: B1_ENTRIES.slice(7), conditions: { tbe_series_verified: null } });
    await expect(createHandoff(input, HISTORY, evaluateVisit(input, RULEBOOK))).rejects.toThrow("run_not_finished");
  });

  it("builds and round-trips a handoff when a follow-up question was answered unknown", async () => {
    const input = finished({ birth_date: "1959-08-02" });
    input.conditions.risk_conditions = null;
    const visit = evaluateVisit(input, RULEBOOK);
    expect(visit.results.some((r) => r.result === "follow_up_question" && r.question.field === "conditions.risk_conditions")).toBe(true);

    // Without recording the "unknown" answer in history, the question is still open.
    await expect(createHandoff(input, HISTORY, visit)).rejects.toThrow("run_not_finished");

    // Once the user explicitly answered "unknown" (value: null), the handoff succeeds and round-trips.
    const history: HistoryStep[] = [...HISTORY, { param: "conditions.risk_conditions", value: null, asked: "engine" }];
    const done = await evaluateVisitWithHandoff(input, RULEBOOK, { history, baseUrl: "https://example.test/" });
    expect(done.handoff?.qr_svg).toMatch(/^<svg/);

    const imported = await importHandoff(done.handoff!.qr_text, { rules_version: RULEBOOK.version });
    if (!imported.ok) throw new Error(imported.error);
    expect(imported.input.conditions.risk_conditions).toBeNull();
    expect(imported.history).toEqual(history);
    expect(diffOutputs(imported.previous.output.results, evaluateVisit(imported.input, RULEBOOK).results)).toEqual([]);
  });

  it("still refuses to build a handoff if another follow-up question remains unanswered", async () => {
    const input = finished({ birth_date: "1959-08-02" });
    input.conditions.risk_conditions = null;
    input.conditions.tbe_exposure = null;
    const visit = evaluateVisit(input, RULEBOOK);
    const history: HistoryStep[] = [...HISTORY, { param: "conditions.risk_conditions", value: null, asked: "engine" }];
    await expect(createHandoff(input, history, visit)).rejects.toThrow("run_not_finished");
  });

  it("round-trips input, history and output, and the next run gets the same result", async () => {
    const input = finished();
    const visit = evaluateVisit(input, RULEBOOK);
    const { qr_text } = await createHandoff(input, HISTORY, visit, "https://example.test/");
    const imported = await importHandoff(qr_text, { rules_version: RULEBOOK.version });
    if (!imported.ok) throw new Error(imported.error);
    expect(imported.warnings).toEqual([]);
    expect(imported.history).toEqual(HISTORY);
    expect(imported.input.birth_date).toBe("1992-03-14");
    expect(imported.input.entries).toHaveLength(B1_ENTRIES.length);
    expect(imported.previous.rules_version).toBe(RULEBOOK.version);

    const again = evaluateVisit(imported.input, RULEBOOK);
    expect(diffOutputs(imported.previous.output.results, again.results)).toEqual([]);
  });

  it("never carries the booklet file, page or row", async () => {
    const input = finished();
    const { token } = await createHandoff(input, HISTORY, evaluateVisit(input, RULEBOOK));
    const decoded = await decodeHandoff(token);
    if (!decoded.ok) throw new Error(decoded.error);
    const json = JSON.stringify(decoded.payload);
    expect(json).not.toContain("B1_Meier");
    expect(json).not.toContain('"booklet"');
    expect(decoded.payload.input.entries.every((e) => e.source.kind === "manual" && e.page_heading_raw === null)).toBe(true);
  });

  it("warns when the rules version or rulebook differs", async () => {
    const input = finished();
    const { token } = await createHandoff(input, HISTORY, evaluateVisit(input, RULEBOOK, { rulebook_sha256: "a".repeat(64) }));

    const newer = await importHandoff(token, { rules_version: "2099-01-01" });
    expect(newer.ok && newer.warnings).toEqual([{ code: "rules_version_changed", from: RULEBOOK.version, to: "2099-01-01" }]);

    const rehashed = await importHandoff(token, { rules_version: RULEBOOK.version, rulebook_sha256: "b".repeat(64) });
    expect(rehashed.ok && rehashed.warnings).toEqual([{ code: "rulebook_changed", version: RULEBOOK.version }]);

    const engine = await importHandoff(token, { rules_version: RULEBOOK.version, engine_version: "9.9.9" });
    expect(engine.ok && engine.warnings.map((w) => w.code)).toEqual(["engine_version_changed"]);

    const offline = await importHandoff(token, null);
    expect(offline.ok && offline.warnings).toEqual([{ code: "rules_version_unverified", from: RULEBOOK.version }]);
  });

  it("shows which vaccines change when the next run is in another canton", async () => {
    const input = finished();
    const { token } = await createHandoff(input, HISTORY, evaluateVisit(input, RULEBOOK));
    const imported = await importHandoff(token, { rules_version: RULEBOOK.version });
    if (!imported.ok) throw new Error(imported.error);
    const other = finished({ ...imported.input, pharmacy_canton: "VD" });
    const changes = diffOutputs(imported.previous.output.results, evaluateVisit(other, RULEBOOK).results);
    // Same federal recommendation, different pharmacy permission (pertussis: ZH allowed, VD follow-up only).
    const pertussis = changes.find((c) => c.vaccine === "pertussis");
    expect(pertussis?.before).toMatchObject({ permission: "allowed" });
    expect(pertussis?.after).toMatchObject({ permission: "follow_up_only", status: pertussis?.before?.status });
  });

  it("rejects tampered, foreign, oversized and invalid tokens without partial data", async () => {
    const input = finished();
    const { token } = await createHandoff(input, HISTORY, evaluateVisit(input, RULEBOOK));
    expect(await importHandoff(token.slice(0, -6) + "AAAAAA", null)).toMatchObject({ ok: false });
    expect(await importHandoff("https://example.test/", null)).toEqual({ ok: false, error: "malformed" });
    expect(await importHandoff("H9.abc", null)).toEqual({ ok: false, error: "unsupported_version" });
    expect(await importHandoff("H1." + "A".repeat(MAX_TOKEN_CHARS), null)).toEqual({ ok: false, error: "too_large" });

    const bad = await encodeHandoff({
      v: 1,
      created: "2026-12-05",
      rules_version: RULEBOOK.version,
      engine_version: "0.2.0",
      rulebook_sha256: null,
      input: { ...input, birth_date: "2999-01-01" },
      history: [],
      output: { results: [], same_visit: null },
    });
    expect(await importHandoff(bad, null)).toEqual({ ok: false, error: "invalid_input" });
  });

  it("stays small enough for a QR with a long record", async () => {
    const many = Array.from({ length: 30 }, (_, i) => entry("influenza", `20${10 + (i % 15)}-10-${String(1 + (i % 28)).padStart(2, "0")}`, { entry_id: `f${i}`, product_raw: "Fluarix Tetra" }));
    const input = finished({ entries: [...B1_ENTRIES, ...many] });
    const { token } = await createHandoff(input, HISTORY, evaluateVisit(input, RULEBOOK));
    expect(token.length).toBeLessThanOrEqual(MAX_TOKEN_CHARS);
  });

  it("reads tokens from bare strings and URLs", () => {
    expect(extractToken("H1.abc_-")).toBe("H1.abc_-");
    expect(extractToken("https://app.test/#h=H1.xyz")).toBe("H1.xyz");
    expect(extractToken("https://app.test/?h=H1.xyz&x=1")).toBe("H1.xyz");
    expect(extractToken("not a token")).toBeNull();
  });
});
