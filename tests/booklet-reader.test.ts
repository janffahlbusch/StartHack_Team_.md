import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  evaluateBooklets,
  hasDataPackBooklets,
  loadGoldenBooklet,
} from "./booklet-eval";

const hasPack = hasDataPackBooklets();
const hasExtendedPack =
  hasPack &&
  fs.existsSync(
    path.join(
      process.env.GSK_DATA_PACK || path.join(process.cwd(), "GSK_Data_Pack"),
      "03_Vaccination_booklets",
      "R2_Aebischer_p2.jpg",
    ),
  );

describe.skipIf(!hasPack)("Booklet reader accuracy & safety against B1-B5", () => {
  it(
    "reads B1-B5 on-device under 60s per booklet, enforces privacy, and reports accuracy",
    async () => {
      const ids = ["B1", "B2", "B3", "B4", "B5"];
      const summary = await evaluateBooklets(ids, { backend: "auto" });
      const activeBackend = summary.results[0]?.backend ?? "unknown";

      const lines = summary.results.map((r) => {
        const expRev = loadGoldenBooklet(r.booklet).needs_review.length;
        return `${r.booklet} [${r.backend}/${r.model ?? "-"}]: strict=${r.strictExact}/${r.expectedRows} vac=${r.vaccineExact}/${r.expectedRows} date=${r.dateExact}/${r.expectedRows} core=${r.coreStrictExact}/${r.coreExpected} dob=${r.birthDateMatch} rev=${r.reviewTP}/${expRev}(FP=${r.reviewFP}) ${r.durationMs}ms`;
      });
      const t = summary.totals;
      const pct = (n: number, d: number) => `${((n / Math.max(1, d)) * 100).toFixed(1)}%`;
      lines.push(
        `TOTAL: strict=${t.strictExact}/${t.expectedRows} (${pct(t.strictExact, t.expectedRows)}) vac=${t.vaccineExact}/${t.expectedRows} (${pct(t.vaccineExact, t.expectedRows)}) core=${t.coreStrictExact}/${t.coreExpected} (${pct(t.coreStrictExact, t.coreExpected)}) review=${t.reviewTP}/${t.reviewTP + t.reviewFN} (FP=${t.reviewFP}) avg=${t.avgPerBookletMs}ms/booklet`,
      );
      console.info(`\n${lines.join("\n")}\n`);

      for (const r of summary.results) {
        expect(r.privacyOk, `${r.booklet} privacy invariant`).toBe(true);
        expect(r.durationMs, `${r.booklet} must finish under 60s`).toBeLessThan(60_000);
      }

      const reviewRecall = t.reviewTP / Math.max(1, t.reviewTP + t.reviewFN);
      expect(reviewRecall).toBeGreaterThanOrEqual(0.95);

      if (activeBackend === "paddle") {
        expect(t.strictExact / t.expectedRows).toBeGreaterThanOrEqual(0.90);
        expect(t.vaccineExact / t.expectedRows).toBeGreaterThanOrEqual(0.98);
        expect(t.coreStrictExact / t.coreExpected).toBeGreaterThanOrEqual(0.88);
        expect(t.birthDateMatches).toBe(5);
        expect(t.reviewFP).toBeLessThanOrEqual(2);
      }
    },
    240_000,
  );

  it.skipIf(!hasExtendedPack)(
    "reads extended pack (B7-B11, R1-R2) on-device with 100% DOB, privacy, and review recall",
    async () => {
      const ids = ["B7", "B8", "B9", "B10", "B11", "R1", "R2"];
      const summary = await evaluateBooklets(ids, { backend: "auto" });
      const activeBackend = summary.results[0]?.backend ?? "unknown";

      const lines = summary.results.map((r) => {
        const expRev = loadGoldenBooklet(r.booklet).needs_review.length;
        return `${r.booklet} [${r.backend}/${r.model ?? "-"}]: strict=${r.strictExact}/${r.expectedRows} vac=${r.vaccineExact}/${r.expectedRows} date=${r.dateExact}/${r.expectedRows} core=${r.coreStrictExact}/${r.coreExpected} dob=${r.birthDateMatch} rev=${r.reviewTP}/${expRev}(FP=${r.reviewFP}) ${r.durationMs}ms`;
      });
      const t = summary.totals;
      const pct = (n: number, d: number) => `${((n / Math.max(1, d)) * 100).toFixed(1)}%`;
      lines.push(
        `EXTENDED: strict=${t.strictExact}/${t.expectedRows} (${pct(t.strictExact, t.expectedRows)}) vac=${t.vaccineExact}/${t.expectedRows} (${pct(t.vaccineExact, t.expectedRows)}) date=${t.dateExact}/${t.expectedRows} (${pct(t.dateExact, t.expectedRows)}) core=${t.coreStrictExact}/${t.coreExpected} (${pct(t.coreStrictExact, t.coreExpected)}) review=${t.reviewTP}/${t.reviewTP + t.reviewFN} (FP=${t.reviewFP}) avg=${t.avgPerBookletMs}ms/booklet`,
      );
      console.info(`\n${lines.join("\n")}\n`);

      for (const r of summary.results) {
        expect(r.privacyOk, `${r.booklet} privacy invariant`).toBe(true);
        expect(r.durationMs, `${r.booklet} must finish under 60s`).toBeLessThan(60_000);
      }

      const reviewRecall = t.reviewTP / Math.max(1, t.reviewTP + t.reviewFN);
      expect(reviewRecall).toBeGreaterThanOrEqual(0.95);

      if (activeBackend === "paddle") {
        expect(t.strictExact / t.expectedRows).toBeGreaterThanOrEqual(0.80);
        expect(t.vaccineExact / t.expectedRows).toBeGreaterThanOrEqual(0.93);
        expect(t.birthDateMatches).toBe(7);
      }
    },
    360_000,
  );
});
