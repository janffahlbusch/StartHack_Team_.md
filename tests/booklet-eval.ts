import fs from "node:fs";
import path from "node:path";
import type { BookletPage1, Entry, VaccineKey } from "../src/engine/types";
import { readBooklet, type ReadBookletOptions, type ReadResult } from "../src/reader";

export interface GoldenBooklet {
  booklet: string;
  canton_of_pharmacy: string;
  page1: BookletPage1;
  entries: Entry[];
  needs_review: string[];
  expected: Record<string, { status: string; next_due?: string; note?: string }>;
}

export interface BookletEvalResult {
  booklet: string;
  expectedRows: number;
  predictedRows: number;
  matchedRows: number;
  vaccineExact: number;
  dateExact: number;
  strictExact: number;
  coreExpected: number;
  coreStrictExact: number;
  birthDateMatch: boolean;
  allergiesMatch: boolean;
  privacyOk: boolean;
  reviewTP: number;
  reviewFN: number;
  reviewFP: number;
  durationMs: number;
  perPageMs: number;
  photoCount: number;
  pageCount: number;
  backend: string;
  model?: string;
  misses: string[];
}

export interface OverallEvalSummary {
  results: BookletEvalResult[];
  totals: {
    expectedRows: number;
    predictedRows: number;
    strictExact: number;
    vaccineExact: number;
    dateExact: number;
    coreExpected: number;
    coreStrictExact: number;
    reviewTP: number;
    reviewFN: number;
    reviewFP: number;
    totalMs: number;
    avgPerPageMs: number;
    avgPerBookletMs: number;
    allPrivacyOk: boolean;
    birthDateMatches: number;
  };
}

const NON_CORE_VACCINES = new Set<VaccineKey>(["other", "unknown"]);

function bookletDirectory(rootDir: string): string {
  const pack = process.env.GSK_DATA_PACK || path.join(rootDir, "GSK_Data_Pack");
  return path.join(pack, "03_Vaccination_booklets");
}

export function hasDataPackBooklets(rootDir: string = process.cwd()): boolean {
  const dir = bookletDirectory(rootDir);
  if (!fs.existsSync(dir)) {
    return false;
  }
  return fs.readdirSync(dir).some((f) => /^B1_.*\.jpg$/i.test(f));
}

export function loadGoldenBooklet(bookletId: string, rootDir: string = process.cwd()): GoldenBooklet {
  const filePath = path.join(rootDir, "tests", "booklets", `${bookletId}.json`);
  return JSON.parse(fs.readFileSync(filePath, "utf8")) as GoldenBooklet;
}

export function loadBookletFiles(bookletId: string, rootDir: string = process.cwd()): File[] {
  const dir = bookletDirectory(rootDir);
  const names = fs
    .readdirSync(dir)
    .filter((f) => f.toUpperCase().startsWith(`${bookletId.toUpperCase()}_`) && f.toLowerCase().endsWith(".jpg"))
    .sort();

  return names.map((name) => {
    const bytes = fs.readFileSync(path.join(dir, name));
    return new File([bytes], name, { type: "image/jpeg" });
  });
}

export function isFlaggedForReview(entry: Entry): boolean {
  return (
    entry.confidence === "low" ||
    entry.issues.length > 0 ||
    !entry.has_stamp ||
    entry.self_reported ||
    entry.date === null ||
    entry.vaccine === "unknown"
  );
}

function matchScore(expected: Entry, actual: Entry): number {
  const expPage = expected.source.kind === "booklet" ? expected.source.page : -1;
  const actPage = actual.source.kind === "booklet" ? actual.source.page : -2;
  if (expPage !== actPage) {
    return -1;
  }

  let score = 0;
  if (expected.vaccine === actual.vaccine) score += 10;
  if (expected.date && actual.date === expected.date && expected.date_precision === actual.date_precision) {
    score += 10;
  } else if (expected.date && actual.date && expected.date.slice(0, 4) === actual.date.slice(0, 4)) {
    score += 3;
  }

  const expRow = expected.source.kind === "booklet" ? expected.source.row : 0;
  const actRow = actual.source.kind === "booklet" ? actual.source.row : 0;
  score += Math.max(0, 4 - Math.abs(expRow - actRow));
  return score;
}

export function pairEntries(
  expectedEntries: Entry[],
  actualEntries: Entry[],
): { pairs: Array<{ expected: Entry; actual: Entry | null }>; unmatchedActual: Entry[] } {
  const candidates: Array<{ ei: number; ai: number; score: number }> = [];
  for (let ei = 0; ei < expectedEntries.length; ei++) {
    for (let ai = 0; ai < actualEntries.length; ai++) {
      const score = matchScore(expectedEntries[ei], actualEntries[ai]);
      if (score >= 0) {
        candidates.push({ ei, ai, score });
      }
    }
  }
  candidates.sort((a, b) => b.score - a.score);

  const usedExp = new Set<number>();
  const usedAct = new Set<number>();
  const mapExpToAct = new Map<number, Entry>();

  for (const c of candidates) {
    if (!usedExp.has(c.ei) && !usedAct.has(c.ai)) {
      usedExp.add(c.ei);
      usedAct.add(c.ai);
      mapExpToAct.set(c.ei, actualEntries[c.ai]);
    }
  }

  const pairs = expectedEntries.map((expected, ei) => ({
    expected,
    actual: mapExpToAct.get(ei) ?? null,
  }));
  const unmatchedActual = actualEntries.filter((_, ai) => !usedAct.has(ai));
  return { pairs, unmatchedActual };
}

export function checkPrivacyInvariants(result: ReadResult): boolean {
  if (result.entries.some((e) => e.confirmed_by_pharmacist !== false)) {
    return false;
  }
  if (result.page1) {
    const allowed = new Set(["birth_date", "allergies_raw", "remarks_raw"]);
    const keys = Object.keys(result.page1);
    if (keys.some((k) => !allowed.has(k))) {
      return false;
    }
    if (result.page1.birth_date !== null && !/^\d{4}-\d{2}-\d{2}$/.test(result.page1.birth_date)) {
      return false;
    }
    const serialized = JSON.stringify(result.page1);
    if (/\b(strasse|str\.|rue|chemin|avenue|platz|via|vorname|nachname|pr[eé]nom|cognome|adresse|address|indirizzo)\b/i.test(serialized)) {
      return false;
    }
  }
  return true;
}

export function scoreBooklet(
  golden: GoldenBooklet,
  actual: ReadResult,
  photoCount: number,
  durationMs: number,
): BookletEvalResult {
  const { pairs, unmatchedActual } = pairEntries(golden.entries, actual.entries);
  const reviewSet = new Set(golden.needs_review);

  let matchedRows = 0;
  let vaccineExact = 0;
  let dateExact = 0;
  let strictExact = 0;
  let coreExpected = 0;
  let coreStrictExact = 0;
  let reviewTP = 0;
  let reviewFN = 0;
  let reviewFP = 0;
  const misses: string[] = [];

  for (const { expected, actual: act } of pairs) {
    const isCore = !NON_CORE_VACCINES.has(expected.vaccine);
    if (isCore) coreExpected++;

    const needsRev = reviewSet.has(expected.entry_id);
    if (!act) {
      misses.push(`${expected.entry_id}: MISSING (${expected.vaccine} ${expected.date_raw})`);
      if (needsRev) reviewFN++;
      continue;
    }

    matchedRows++;
    const vacOk = act.vaccine === expected.vaccine;
    const dateOk = act.date === expected.date && act.date_precision === expected.date_precision;
    if (vacOk) vaccineExact++;
    if (dateOk) dateExact++;
    if (vacOk && dateOk) {
      strictExact++;
      if (isCore) coreStrictExact++;
    } else {
      misses.push(
        `${expected.entry_id}: exp(${expected.vaccine}, ${expected.date}/${expected.date_precision}) vs got(${act.vaccine}, ${act.date}/${act.date_precision}, raw="${act.product_raw}" "${act.date_raw}")`,
      );
    }

    if (expected.self_reported !== act.self_reported) {
      misses.push(`${expected.entry_id}: SELF_REPORTED_MISMATCH (exp=${expected.self_reported} got=${act.self_reported}, prod="${act.product_raw}")`);
    }

    const flagged = isFlaggedForReview(act);
    if (needsRev && flagged) reviewTP++;
    if (needsRev && !flagged) {
      reviewFN++;
      misses.push(`${expected.entry_id}: MISSED_REVIEW_FLAG`);
    }
    // Flagging a row where OCR missed the vaccine or date is safe fail-closed behavior, not a false positive.
    if (!needsRev && vacOk && dateOk && flagged) reviewFP++;
  }

  for (const extra of unmatchedActual) {
    if (isFlaggedForReview(extra)) reviewFP++;
    misses.push(`EXTRA(${extra.entry_id}: ${extra.vaccine} ${extra.date_raw} "${extra.product_raw}")`);
  }

  const pageCount = photoCount * 2;
  const birthDateMatch = (actual.page1?.birth_date ?? null) === golden.page1.birth_date;
  const allergiesMatch =
    (actual.page1?.allergies_raw ?? null)?.toLowerCase() === (golden.page1.allergies_raw ?? null)?.toLowerCase();

  return {
    booklet: golden.booklet,
    expectedRows: golden.entries.length,
    predictedRows: actual.entries.length,
    matchedRows,
    vaccineExact,
    dateExact,
    strictExact,
    coreExpected,
    coreStrictExact,
    birthDateMatch,
    allergiesMatch,
    privacyOk: checkPrivacyInvariants(actual),
    reviewTP,
    reviewFN,
    reviewFP,
    durationMs,
    perPageMs: Math.round(durationMs / Math.max(1, pageCount)),
    photoCount,
    pageCount,
    backend: actual.meta?.backend ?? "unknown",
    model: actual.meta?.model,
    misses,
  };
}

export async function evaluateBooklets(
  bookletIds: string[],
  options?: ReadBookletOptions,
  rootDir: string = process.cwd(),
): Promise<OverallEvalSummary> {
  const results: BookletEvalResult[] = [];

  for (const id of bookletIds) {
    const golden = loadGoldenBooklet(id, rootDir);
    const files = loadBookletFiles(id, rootDir);
    const start = Date.now();
    const actual = await readBooklet(files, options);
    const durationMs = Date.now() - start;
    results.push(scoreBooklet(golden, actual, files.length, durationMs));
  }

  const totals = results.reduce(
    (acc, r) => {
      acc.expectedRows += r.expectedRows;
      acc.predictedRows += r.predictedRows;
      acc.strictExact += r.strictExact;
      acc.vaccineExact += r.vaccineExact;
      acc.dateExact += r.dateExact;
      acc.coreExpected += r.coreExpected;
      acc.coreStrictExact += r.coreStrictExact;
      acc.reviewTP += r.reviewTP;
      acc.reviewFN += r.reviewFN;
      acc.reviewFP += r.reviewFP;
      acc.totalMs += r.durationMs;
      acc.totalPages += r.pageCount;
      acc.allPrivacyOk = acc.allPrivacyOk && r.privacyOk;
      acc.birthDateMatches += r.birthDateMatch ? 1 : 0;
      return acc;
    },
    {
      expectedRows: 0,
      predictedRows: 0,
      strictExact: 0,
      vaccineExact: 0,
      dateExact: 0,
      coreExpected: 0,
      coreStrictExact: 0,
      reviewTP: 0,
      reviewFN: 0,
      reviewFP: 0,
      totalMs: 0,
      totalPages: 0,
      allPrivacyOk: true,
      birthDateMatches: 0,
    },
  );

  return {
    results,
    totals: {
      expectedRows: totals.expectedRows,
      predictedRows: totals.predictedRows,
      strictExact: totals.strictExact,
      vaccineExact: totals.vaccineExact,
      dateExact: totals.dateExact,
      coreExpected: totals.coreExpected,
      coreStrictExact: totals.coreStrictExact,
      reviewTP: totals.reviewTP,
      reviewFN: totals.reviewFN,
      reviewFP: totals.reviewFP,
      totalMs: totals.totalMs,
      avgPerPageMs: Math.round(totals.totalMs / Math.max(1, totals.totalPages)),
      avgPerBookletMs: Math.round(totals.totalMs / Math.max(1, results.length)),
      allPrivacyOk: totals.allPrivacyOk,
      birthDateMatches: totals.birthDateMatches,
    },
  };
}
