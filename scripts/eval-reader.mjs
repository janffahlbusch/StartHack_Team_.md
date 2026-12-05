#!/usr/bin/env node
/**
 * 12-booklet OCR + end-to-end clinical evaluation harness (B1-B5, B7-B11, R1-R2).
 *
 * Usage:
 *   node scripts/eval-reader.mjs [--models v5-latin-mobile,v6-medium,v6-small] [--gallery <path>] [--json <path>]
 *
 * Measures:
 *   - Strict (vaccine + date), vaccine, and date accuracy across all 184 rows
 *   - Clinical safety KPIs: silentWrongDates, silentWrongVaccines (wrong & not low-confidence)
 *   - Review recall (TP/FN) & false positives (FP on clean, accurately read rows)
 *   - End-to-end rules engine verdicts (exact match / safe unknown / silent clinical error)
 *   - Speed (ms/booklet) and privacy/DOB invariants
 */

import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createServer } from "vite";

const ALL_BOOKLETS = ["B1", "B2", "B3", "B4", "B5", "B7", "B8", "B9", "B10", "B11", "R1", "R2"];
const ALL_TARGETS = [
  "influenza",
  "covid_19",
  "tbe",
  "herpes_zoster",
  "dt",
  "pertussis",
  "pneumococcal",
  "men_acwy",
  "men_b",
  "rsv",
];
const TODAY = "2026-12-05";

function parseArgs(argv) {
  const opts = {
    models: ["v5-latin-mobile"],
    booklets: ALL_BOOKLETS,
    gallery: null,
    json: null,
  };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--models" && argv[i + 1]) {
      opts.models = argv[++i].split(",").map((s) => s.trim()).filter(Boolean);
    } else if (argv[i] === "--booklets" && argv[i + 1]) {
      opts.booklets = argv[++i].split(",").map((s) => s.trim()).filter(Boolean);
    } else if (argv[i] === "--gallery" && argv[i + 1]) {
      opts.gallery = argv[++i];
    } else if (argv[i] === "--json" && argv[i + 1]) {
      opts.json = argv[++i];
    }
  }
  return opts;
}

function makeCounterInput(golden, birthDate, entries) {
  return {
    pharmacy_canton: golden.canton_of_pharmacy,
    language: "de",
    today: TODAY,
    birth_date: birthDate,
    age: null,
    history_known: true,
    entries,
    question: { vaccines: ALL_TARGETS },
    conditions: {
      pregnant: false,
      immunodeficient: false,
      autoimmune: false,
      healthy_for_pharmacy: true,
      risk_conditions: [],
      indications: {},
      contraindication_or_allergy_noted: false,
      post_exposure: false,
      tbe_exposure: true,
      work_or_travel: false,
      covid_infection_date: "none",
      had_shingles_recently: false,
      zoster_live_recently: false,
      infant_contact: false,
      healthcare_or_care_worker: false,
      high_risk_exposure: false,
    },
  };
}

function verdictSignature(r) {
  if (r.result !== "answer") return `unknown:${r.where_to_check?.key ?? ""}`;
  return `answer:${r.recommendation.status}:${r.recommendation.next_due ?? ""}:${r.doctor_needed.value}`;
}

function escapeHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildMissGalleryHtml(modelName, missCards, summaryRow) {
  const cards = missCards
    .map((m) => {
      const tagClass =
        m.category === "silent_wrong_date"
          ? "bg-red"
          : m.category === "missing_dot"
            ? "bg-amber"
            : m.category === "product_miss"
              ? "bg-blue"
              : "bg-slate";
      const img = m.preview
        ? `<img src="${m.preview}" alt="${escapeHtml(m.entryId)}" />`
        : `<div class="no-img">No row crop (row missing in OCR)</div>`;
      return `<article class="card">
        <div class="head">
          <span class="id">${escapeHtml(m.entryId)}</span>
          <span class="tag ${tagClass}">${escapeHtml(m.category)}</span>
          <span class="conf">conf: ${escapeHtml(m.confidence ?? "missing")}</span>
        </div>
        <div class="crop">${img}</div>
        <div class="grid">
          <div><label>Expected</label><b>${escapeHtml(m.expectedVaccine)}</b> · <code>${escapeHtml(m.expectedDateRaw ?? m.expectedDate)}</code> (${escapeHtml(m.expectedProduct)})</div>
          <div><label>OCR Got</label><b>${escapeHtml(m.actualVaccine ?? "MISSING")}</b> · <code>${escapeHtml(m.actualDate ?? "null")}</code> (raw: <code>${escapeHtml(m.actualDateRaw ?? "null")}</code> / <code>${escapeHtml(m.actualProductRaw ?? "null")}</code>)</div>
        </div>
      </article>`;
    })
    .join("\n");

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>OCR Miss Gallery — ${escapeHtml(modelName)}</title>
<style>
  :root { color-scheme: dark; }
  body { margin: 0; padding: 20px; background: #0d1117; color: #e6edf3; font: 13px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
  h1 { margin: 0 0 6px; font-size: 18px; }
  .meta { color: #8b949e; margin-bottom: 16px; }
  .wrap { display: grid; grid-template-columns: repeat(auto-fill, minmax(360px, 1fr)); gap: 12px; }
  .card { background: #161b22; border: 1px solid #30363d; border-radius: 10px; padding: 10px 12px; }
  .head { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; }
  .id { font-weight: 700; font-family: ui-monospace, monospace; color: #79c0ff; }
  .conf { margin-left: auto; color: #8b949e; font-size: 11px; }
  .tag { padding: 1px 7px; border-radius: 99px; font-size: 11px; font-weight: 600; }
  .bg-red { background: #da3633; color: #fff; }
  .bg-amber { background: #9e6a03; color: #fff; }
  .bg-blue { background: #1f6feb; color: #fff; }
  .bg-slate { background: #30363d; color: #c9d1d9; }
  .crop { background: #010409; border: 1px solid #21262d; border-radius: 6px; padding: 6px; margin-bottom: 8px; min-height: 44px; display: flex; align-items: center; }
  .crop img { max-width: 100%; max-height: 84px; object-fit: contain; border-radius: 4px; }
  .no-img { color: #8b949e; font-style: italic; font-size: 12px; }
  .grid { display: flex; flex-direction: column; gap: 4px; font-size: 12px; }
  label { display: inline-block; width: 64px; color: #8b949e; font-weight: 600; }
  code { background: #0d1117; padding: 1px 4px; border-radius: 4px; font-family: ui-monospace, monospace; }
</style>
</head>
<body>
  <h1>OCR Miss Gallery — ${escapeHtml(modelName)} (${missCards.length} misses / ${summaryRow.expectedRows} rows)</h1>
  <div class="meta">Strict: ${summaryRow.strictExact}/${summaryRow.expectedRows} (${summaryRow.strictPct}%) · Vaccine: ${summaryRow.vaccineExact}/${summaryRow.expectedRows} · Date: ${summaryRow.dateExact}/${summaryRow.expectedRows} · Silent wrong dates: ${summaryRow.silentWrongDates} · E2E wrong clinical answers: ${summaryRow.e2eWrongAnswers} · Avg: ${(summaryRow.avgMs / 1000).toFixed(2)}s/bklt</div>
  <div class="wrap">${cards}</div>
</body>
</html>`;
}

function classifyMiss(expected, actual) {
  if (!actual) return "missing_row";
  const vacOk = actual.vaccine === expected.vaccine;
  const dateOk = actual.date === expected.date && actual.date_precision === expected.date_precision;
  if (!dateOk && actual.date !== null && actual.confidence !== "low") return "silent_wrong_date";
  if (!vacOk && dateOk) return "product_miss";
  if (!dateOk) {
    const raw = (actual.date_raw ?? "").replace(/\s+/g, "");
    const expDigits = (expected.date_raw ?? "").replace(/\D/g, "");
    const gotDigits = raw.replace(/\D/g, "");
    if (gotDigits.length >= 5 && expDigits.length >= 5 && Math.abs(gotDigits.length - expDigits.length) <= 1) {
      return "missing_dot";
    }
    return "rough_date";
  }
  return "other";
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const server = await createServer({ logLevel: "error", server: { middlewareMode: true } });

  try {
    const evalMod = await server.ssrLoadModule("/tests/booklet-eval.ts");
    const readerMod = await server.ssrLoadModule("/src/reader/index.ts");
    const engineMod = await server.ssrLoadModule("/src/engine/index.ts");
    const { buildRulebook } = await import(pathToFileURL(path.resolve("scripts/build_rulebook.mjs")).href);
    const rulebook = buildRulebook();

    const modelSummaries = [];

    for (const model of opts.models) {
      const perBooklet = [];
      const missCards = [];
      const totals = {
        model,
        expectedRows: 0,
        strictExact: 0,
        vaccineExact: 0,
        dateExact: 0,
        silentWrongDates: 0,
        silentWrongVaccines: 0,
        reviewTP: 0,
        reviewFN: 0,
        reviewFP: 0,
        dobMatches: 0,
        privacyOk: 0,
        totalMs: 0,
        e2eTargets: 0,
        e2eExact: 0,
        e2eSafeUnknown: 0,
        e2eWrongAnswers: 0,
        e2eWrongDetails: [],
      };

      for (const id of opts.booklets) {
        const golden = evalMod.loadGoldenBooklet(id);
        const files = evalMod.loadBookletFiles(id);
        const t0 = Date.now();
        const actual = await readerMod.readBooklet(files, {
          backend: "paddle",
          paddleModel: model,
          includeRowPreviews: Boolean(opts.gallery && modelSummaries.length === 0),
        });
        const durationMs = Date.now() - t0;

        const scored = evalMod.scoreBooklet(golden, actual, files.length, durationMs);
        const { pairs } = evalMod.pairEntries(golden.entries, actual.entries);

        let silentWrongDates = 0;
        let silentWrongVaccines = 0;
        for (const { expected, actual: act } of pairs) {
          const vacOk = act && act.vaccine === expected.vaccine;
          const dateOk = act && act.date === expected.date && act.date_precision === expected.date_precision;
          if (act && !dateOk && act.date !== null && act.confidence !== "low") {
            silentWrongDates++;
          }
          if (act && !vacOk && act.vaccine !== "unknown" && act.confidence !== "low") {
            silentWrongVaccines++;
          }
          if (!vacOk || !dateOk) {
            missCards.push({
              booklet: id,
              entryId: expected.entry_id,
              category: classifyMiss(expected, act),
              expectedVaccine: expected.vaccine,
              expectedDate: expected.date,
              expectedDateRaw: expected.date_raw,
              expectedProduct: expected.product_raw,
              actualVaccine: act?.vaccine ?? null,
              actualDate: act?.date ?? null,
              actualDateRaw: act?.date_raw ?? null,
              actualProductRaw: act?.product_raw ?? null,
              confidence: act?.confidence ?? null,
              preview: (act && actual.rowPreviews?.[act.entry_id]) ?? null,
            });
          }
        }

        // End-to-end clinical verdict evaluation:
        // Golden baseline (all golden entries confirmed) vs Reader output (only high-confidence auto-confirmed, matching frontend/src/domain/payload.ts)
        const goldenResults = engineMod.evaluate(
          makeCounterInput(golden, golden.page1.birth_date, golden.entries),
          rulebook,
        );
        const readerEntriesForEngine = actual.entries.map((e) => ({
          ...e,
          confirmed_by_pharmacist: e.confidence === "high" && e.issues.length === 0 && !e.self_reported && e.has_stamp,
        }));
        const readerResults = engineMod.evaluate(
          makeCounterInput(golden, actual.page1?.birth_date ?? null, readerEntriesForEngine),
          rulebook,
        );

        let e2eExact = 0;
        let e2eSafeUnknown = 0;
        let e2eWrong = 0;
        for (let i = 0; i < ALL_TARGETS.length; i++) {
          const g = goldenResults[i];
          const r = readerResults[i];
          const gSig = verdictSignature(g);
          const rSig = verdictSignature(r);
          if (gSig === rSig) {
            e2eExact++;
          } else if (r.result === "unknown") {
            e2eSafeUnknown++;
          } else {
            e2eWrong++;
            totals.e2eWrongDetails.push(`${id}.${ALL_TARGETS[i]}: exp(${gSig}) vs got(${rSig})`);
          }
        }

        totals.expectedRows += scored.expectedRows;
        totals.strictExact += scored.strictExact;
        totals.vaccineExact += scored.vaccineExact;
        totals.dateExact += scored.dateExact;
        totals.silentWrongDates += silentWrongDates;
        totals.silentWrongVaccines += silentWrongVaccines;
        totals.reviewTP += scored.reviewTP;
        totals.reviewFN += scored.reviewFN;
        totals.reviewFP += scored.reviewFP;
        totals.dobMatches += scored.birthDateMatch ? 1 : 0;
        totals.privacyOk += scored.privacyOk ? 1 : 0;
        totals.totalMs += durationMs;
        totals.e2eTargets += ALL_TARGETS.length;
        totals.e2eExact += e2eExact;
        totals.e2eSafeUnknown += e2eSafeUnknown;
        totals.e2eWrongAnswers += e2eWrong;

        perBooklet.push({
          booklet: id,
          strict: `${scored.strictExact}/${scored.expectedRows}`,
          vac: `${scored.vaccineExact}/${scored.expectedRows}`,
          date: `${scored.dateExact}/${scored.expectedRows}`,
          silentWrongDates,
          silentWrongVaccines,
          rev: `${scored.reviewTP}/${scored.reviewTP + scored.reviewFN} (FP=${scored.reviewFP})`,
          dob: scored.birthDateMatch,
          e2e: `${e2eExact}/${ALL_TARGETS.length} (unk=${e2eSafeUnknown}, wrong=${e2eWrong})`,
          ms: durationMs,
        });
      }

      const avgMs = Math.round(totals.totalMs / opts.booklets.length);
      const summaryRow = {
        ...totals,
        avgMs,
        strictPct: ((totals.strictExact / totals.expectedRows) * 100).toFixed(1),
        vacPct: ((totals.vaccineExact / totals.expectedRows) * 100).toFixed(1),
        datePct: ((totals.dateExact / totals.expectedRows) * 100).toFixed(1),
        perBooklet,
      };
      modelSummaries.push(summaryRow);

      console.log(`\n==================== MODEL: ${model} ====================`);
      for (const b of perBooklet) {
        console.log(
          `  ${b.booklet.padEnd(3)} | strict=${b.strict.padEnd(5)} vac=${b.vac.padEnd(5)} date=${b.date.padEnd(5)} | silentD=${b.silentWrongDates} silentV=${b.silentWrongVaccines} | rev=${b.rev.padEnd(13)} | dob=${b.dob ? "✓" : "✗"} | e2e=${b.e2e} | ${b.ms}ms`,
        );
      }
      console.log(
        `  TOTAL: strict=${totals.strictExact}/${totals.expectedRows} (${summaryRow.strictPct}%) vac=${totals.vaccineExact}/${totals.expectedRows} (${summaryRow.vacPct}%) date=${totals.dateExact}/${totals.expectedRows} (${summaryRow.datePct}%) | silentWrongDate=${totals.silentWrongDates} silentWrongVac=${totals.silentWrongVaccines} | rev=${totals.reviewTP}/${totals.reviewTP + totals.reviewFN} (FP=${totals.reviewFP}) | DOB=${totals.dobMatches}/${opts.booklets.length} | E2E exact=${totals.e2eExact}/${totals.e2eTargets} safeUnk=${totals.e2eSafeUnknown} WRONG=${totals.e2eWrongAnswers} | avg=${avgMs}ms/bklt`,
      );
      if (totals.e2eWrongDetails.length) {
        console.log("  E2E WRONG ANSWERS:");
        for (const d of totals.e2eWrongDetails) console.log("    - " + d);
      }

      if (opts.gallery && modelSummaries.length === 1) {
        fs.mkdirSync(path.dirname(opts.gallery), { recursive: true });
        fs.writeFileSync(opts.gallery, buildMissGalleryHtml(model, missCards, summaryRow), "utf8");
        console.log(`  Wrote miss gallery: ${opts.gallery}`);
      }
    }

    if (opts.json) {
      fs.mkdirSync(path.dirname(opts.json), { recursive: true });
      fs.writeFileSync(opts.json, JSON.stringify(modelSummaries, null, 2) + "\n", "utf8");
      console.log(`\nWrote JSON report: ${opts.json}`);
    }
  } finally {
    await server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
