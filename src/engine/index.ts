// Rules engine (Jan). Pure TypeScript, no React, no network, no AI. Deterministic: same input and
// rulebook → same output. Language never changes a result: the output is keys, params and source ids.
//
// How it stays accurate when data is missing or uncertain:
// 1. Unknown facts (null) are never read as "no". When a rule needs one, the engine evaluates both
//    answers; if they give the same verdict it answers, otherwise it asks exactly that question.
// 2. Uncertain booklet data requires confirmation before evaluation. A confirmed year- or month-only
//    date is evaluated at both ends of its range; the line answers only if every combination agrees.
// 3. When the documents do not cover a case (OPEN items), the result is "unknown" with where to check.
import { Ctx, isBranchable, Need, NoRecord, OpenItem, type Dose, type FactKey } from "./context";
import { dateRange, type ISODate } from "./dates";
import { doctorGates, insurance, pharmacy } from "./layers";
import { RECOMMENDERS, type Rec } from "./recommend";
import type { Rulebook } from "./rulebook";
import { inputErrors, requestedTargets } from "./input-validation";
import { ENGINE_VERSION } from "./version";
import { TODAY } from "../settings";
import type {
  CounterInput,
  Entry,
  FollowUpQuestion,
  SameVisit,
  Source,
  Target,
  Unknown,
  VaccineInfo,
  VaccineKey,
  VaccineResult,
  Verdict,
} from "./types";

export { loadRulebook, loadLocalRulebook } from "./rulebook";
export type { LoadResult, Rulebook } from "./rulebook";

const MAX_BRANCH_DEPTH = 8;

export interface VisitResult {
  results: VaccineResult[];
  next_question: FollowUpQuestion | null; // the first question to ask, if any
  same_visit: SameVisit | null;
  rules_version: string;
  engine_version: string;
  evaluated_on: string;
  validation_errors: string[];
  rulebook_sha256: string | null;
}

export function evaluate(input: CounterInput, rulebook: Rulebook): VaccineResult[] {
  return evaluateVisit(input, rulebook).results;
}

export function evaluateVisit(input: CounterInput, rulebook: Rulebook, provenance?: { rulebook_sha256: string }): VisitResult {
  const today = input?.today ?? TODAY;
  const errors = inputErrors(input, today);
  const targets = requestedTargets(input);
  const results = targets.map((t) => errors.length
    ? unknownResult(rulebook, t, { key: "check.invalid_input", params: { fields: errors } }, null, [])
    : evaluateTarget(input, rulebook, t, today));
  const next_question = (results.find((r) => r.result === "follow_up_question") as FollowUpQuestion | undefined) ?? null;
  return { results, next_question, same_visit: assessSameVisit(results), rules_version: rulebook.version, engine_version: ENGINE_VERSION, evaluated_on: today, validation_errors: errors, rulebook_sha256: provenance?.rulebook_sha256 ?? null };
}

export function findSource(id: string, rulebook: Rulebook): Source | undefined {
  return rulebook.sources.find((s) => s.id === id);
}

/** Background info for a target. Read only from the rulebook; never used to decide anything. */
export function infoFor(rulebook: Rulebook, target: Target): VaccineInfo | null {
  return rulebook.vaccine_info?.[target] ?? null;
}

// ---------------------------------------------------------------- one vaccine line

function kindsFor(rulebook: Rulebook, target: Target): VaccineKey[] {
  const v = rulebook.vaccines[target];
  return [...(v?.entry_vaccines ?? []), ...(v?.tetanus_entry_vaccines ?? []), ...(v?.live_entry_vaccines ?? [])];
}

type ReviewEntry = Pick<Entry, "vaccine" | "date" | "date_precision" | "confirmed_by_pharmacist">;

function entryReviewFlags(entry: ReviewEntry, today: ISODate, birthDate: CounterInput['birth_date']) {
  const { date } = entry;
  // Compare only the known parts, so a partial date is not read as before a birth date in the same period.
  return {
    unconfirmed: !entry.confirmed_by_pharmacist,
    imprecise: !date || entry.date_precision !== "day",
    impossible: !!date && (date > today.slice(0, date.length) || (!!birthDate && date < birthDate.slice(0, date.length))),
  };
}

/** Statuses that this entry alone can leave unresolved during the booklet review. */
export function entryReviewImpact(
  entry: ReviewEntry,
  targets: readonly Target[],
  today: ISODate,
  birthDate: CounterInput['birth_date'],
  rulebook: Rulebook | null,
) {
  if (entry.vaccine === "unknown") return { reason: "vaccine" as const, targets };

  const { unconfirmed, imprecise, impossible } = entryReviewFlags(entry, today, birthDate);
  if (!rulebook || (!unconfirmed && !imprecise && !impossible)) return null;
  const affected = targets.filter((target) => kindsFor(rulebook, target).includes(entry.vaccine));
  if (!affected.length) return null;

  return { reason: imprecise || impossible ? "date" as const : "confirmation" as const, targets: affected };
}

function evaluateTarget(input: CounterInput, rulebook: Rulebook, target: Target, today: ISODate): VaccineResult {
  const kinds = kindsFor(rulebook, target);
  const relevant = input.entries.filter((e) => kinds.includes(e.vaccine));
  const unclassified = input.entries.filter((e) => e.vaccine === "unknown").map((e) => e.entry_id);
  const assessed = relevant.map((entry) => ({ entry, ...entryReviewFlags(entry, today, input.birth_date) }));
  const unconfirmed = assessed.filter((item) => item.unconfirmed).map((item) => item.entry);
  const imprecise = assessed.filter((item) => item.imprecise).map((item) => item.entry);
  const impossible = assessed.filter((item) => item.impossible).map((item) => item.entry);
  const review = [...new Set([...unconfirmed, ...imprecise, ...impossible].map((e) => e.entry_id).concat(unclassified))];

  if (impossible.length) {
    return unknownResult(rulebook, target, { key: "check.entry_date_impossible", params: { entries: impossible.map((e) => e.entry_id) } }, null, review);
  }

  // A confirmed year- or month-only date is bracketed below. Unconfirmed rows, rows without a
  // date and too many imprecise rows still need the pharmacist first.
  const bracketed = imprecise.filter((e) => e.date && e.confirmed_by_pharmacist);
  const blocking = review.filter((id) => !bracketed.some((e) => e.entry_id === id) || bracketed.length > MAX_BRACKETED);
  if (blocking.length) return unknownResult(rulebook, target, { key: "check.entries_change_answer", params: { entries: review } }, null, review);
  const duplicates = relevant.filter((e, i) => relevant.some((other, j) => j !== i && other.date === e.date));
  if (duplicates.length) {
    const ids = duplicates.map(e => e.entry_id);
    return unknownResult(rulebook, target, { key: "check.duplicate_doses", params: { entries: ids } }, null, ids);
  }
  const doses: Dose[] = relevant.map(e => ({ entry_id: e.entry_id, vaccine: e.vaccine, date: e.date!, self_reported: e.self_reported }));
  const ids = relevant.map(e => e.entry_id);
  const run = (ds: Dose[]) => evaluateBracketed(input, rulebook, target, today, ds, bracketed, ids);

  // A declared dose is not a documented dose. Lines with a cited rule for it (dT: Impfplan Tab. 4)
  // apply that rule; every other line answers only if counting it or not gives the same verdict.
  const declared = doses.filter((d) => d.self_reported);
  let result: VaccineResult | null;
  if (declared.length && !rulebook.vaccines[target]?.self_reported_doses) {
    const without = run(doses);
    const counted = run(doses.map((d) => ({ ...d, self_reported: false })));
    result = without && counted && coreOf(without) === coreOf(counted) ? without : null;
    if (!result) {
      const declaredIds = declared.map((d) => d.entry_id);
      return unknownResult(rulebook, target, { key: "check.self_reported_dose", params: { entries: declaredIds } }, "KOMM_2.1_UNKNOWN", declaredIds);
    }
  } else result = run(doses);
  if (!result) return unknownResult(rulebook, target, { key: "check.entries_change_answer", params: { entries: review } }, null, review);
  return result.result === "unknown" ? { ...result, needs_review: ids } : result;
}

const MAX_BRACKETED = 4;

/** The verdict without its calculation steps: what must agree before a bracketed answer is given. */
function coreOf(r: VaccineResult): string {
  return JSON.stringify(r.result === "answer" ? { ...r, recommendation: { ...r.recommendation, calculation: [] } } : r);
}

/**
 * Evaluate with every imprecise date at the first and at the last day it can stand for (clamped to
 * the birth date and today). The answer is given only when all combinations agree; otherwise null.
 * The calculation shows the date as written ("1975") and an age as a range ("15–16").
 */
function evaluateBracketed(
  input: CounterInput,
  rulebook: Rulebook,
  target: Target,
  today: ISODate,
  doses: Dose[],
  imprecise: Entry[],
  ids: string[],
): VaccineResult | null {
  if (!imprecise.length) return solve(input, rulebook, target, today, doses, new Map(), 0);
  const ranges = imprecise.map((e) => {
    let [lo, hi] = dateRange(e.date!, e.date_precision);
    if (input.birth_date && lo < input.birth_date) lo = input.birth_date;
    if (hi > today) hi = today;
    return { id: e.entry_id, raw: e.date!, lo, hi };
  });
  const asWritten = new Map(ranges.flatMap((r) => [[r.lo, r.raw], [r.hi, r.raw]] as const));
  const results: VaccineResult[] = [];
  for (let combo = 0; combo < 1 << ranges.length; combo++) {
    const pick = new Map(ranges.map((r, i) => [r.id, combo & (1 << i) ? r.hi : r.lo]));
    results.push(solve(input, rulebook, target, today, doses.map((d) => (pick.has(d.entry_id) ? { ...d, date: pick.get(d.entry_id)! } : d)), new Map(), 0));
  }
  const first = results[0];
  if (results.some((r) => coreOf(r) !== coreOf(first))) return null;
  if (first.result !== "answer") return first;
  // Informational steps can depend on the exact day (a dose just before or after a birthday). Show the
  // most detailed variant; each step is merged over every combination that has it.
  const all = results.map((r) => (r as Verdict).recommendation.calculation);
  const longest = all.reduce((a, b) => (b.length > a.length ? b : a));
  const nth = (c: typeof longest, key: string, n: number) => c.filter((step) => step.key === key)[n];
  const merge = (values: unknown[]): unknown => {
    if (values.every((v) => JSON.stringify(v) === JSON.stringify(values[0]))) return typeof values[0] === "string" && asWritten.has(values[0]) ? asWritten.get(values[0]) : values[0];
    if (values.every((v) => typeof v === "string" && asWritten.has(v)) && new Set(values.map((v) => asWritten.get(v as string))).size === 1) return asWritten.get(values[0] as string);
    if (values.every(Array.isArray) && values.every((v) => (v as unknown[]).length === (values[0] as unknown[]).length)) return (values[0] as unknown[]).map((_, i) => merge(values.map((v) => (v as unknown[])[i])));
    if (values.every((v) => typeof v === "number")) return `${Math.min(...(values as number[]))}–${Math.max(...(values as number[]))}`;
    return values[0];
  };
  const calculation = longest.map((step, i) => {
    const n = longest.slice(0, i).filter((s) => s.key === step.key).length;
    const same = all.map((c) => nth(c, step.key, n)).filter((s) => s !== undefined);
    return { ...step, params: Object.fromEntries(Object.keys(step.params ?? {}).map((k) => [k, merge(same.map((s) => s.params?.[k]))])) as typeof step.params };
  });
  const note = { key: "calc.imprecise_dates_bracketed", params: { dates: ranges.map((r) => r.raw), entries: ids.filter((id) => ranges.some((r) => r.id === id)) }, source: null };
  return { ...first, recommendation: { ...first.recommendation, calculation: [note, ...calculation] } };
}

function solve(
  input: CounterInput,
  rulebook: Rulebook,
  target: Target,
  today: ISODate,
  doses: Dose[],
  overrides: Map<FactKey, boolean>,
  depth: number,
): VaccineResult {
  try {
    return buildVerdict(new Ctx(input, rulebook, target, today, doses, overrides));
  } catch (e) {
    if (e instanceof Need) {
      if (!isBranchable(e.fact) || depth >= MAX_BRANCH_DEPTH) return followUp(input, rulebook, target, e.fact);
      const yes = solve(input, rulebook, target, today, doses, new Map(overrides).set(e.fact, true), depth + 1);
      const no = solve(input, rulebook, target, today, doses, new Map(overrides).set(e.fact, false), depth + 1);
      if (yes.result !== "follow_up_question" && JSON.stringify(yes) === JSON.stringify(no)) return yes;
      return followUp(input, rulebook, target, e.fact);
    }
    if (e instanceof OpenItem) return unknownResult(rulebook, target, { key: e.key, params: e.params }, e.source, []);
    throw e;
  }
}

function buildVerdict(c: Ctx): Verdict {
  let rec: Rec;
  try {
    rec = RECOMMENDERS[c.target](c);
  } catch (e) {
    if (!(e instanceof NoRecord)) throw e;
    rec = {
      status: "information_missing",
      reason: { key: "status.no_record" },
      next_dose: null,
      indication: "age",
      due: false,
      checks: [],
      warnings: [],
    };
    c.used.add("KOMM_2.1_UNKNOWN");
  }
  const recSources = [...c.used];
  const doctorReasons = doctorGates(c, rec);
  const warnings = [...rec.warnings];
  const pharm = pharmacy(c, rec, warnings);
  const ins = insurance(c, rec, doctorReasons);
  if (c.today < ins.as_of) warnings.push(c.reason("warn.insurance_rules_from", "KLV_0_VERSION_2027", { as_of: ins.as_of }));
  const checks = rec.due ? [...rec.checks, c.reason("check.pre_vaccination_questionnaire", "IMPFPLAN_5C_ACUTE")] : rec.checks;
  return {
    vaccine: c.target,
    result: "answer",
    recommendation: {
      status: rec.status,
      reason: rec.reason,
      next_dose: rec.next_dose,
      calculation: c.calculation,
      sources: recSources,
    },
    pharmacy: pharm,
    insurance: ins,
    doctor_needed: { value: doctorReasons.length > 0, reasons: doctorReasons },
    checks,
    warnings,
    needs_review: [],
    rules_version: c.rulebook.version,
    info: infoFor(c.rulebook, c.target),
  };
}

// ---------------------------------------------------------------- questions and "I don't know"

const FACT_FIELDS: Record<string, [string, string | null]> = {
  pregnant: ["conditions.pregnant", "KOMM_2.1_PREGNANT"],
  immunodeficient: ["conditions.immunodeficient", "KOMM_2.1_IMMUNO"],
  healthy_for_pharmacy: ["conditions.healthy_for_pharmacy", null],
  autoimmune: ["conditions.autoimmune", null],
  contraindication: ["conditions.contraindication_or_allergy_noted", "IMPFPLAN_5C_ANAPHYLAXIS"],
  post_exposure: ["conditions.post_exposure", "KOMM_2.1_POSTEXP"],
  tbe_series_verified: ["conditions.tbe_series_verified", "IMPFPLAN_3.1A_TBE_SCHEDULE"],
  tbe_exposure: ["conditions.tbe_exposure", "IMPFPLAN_3.1A_TBE_AREA"],
  work_or_travel: ["conditions.work_or_travel", "KLV_2_WORK_TRAVEL"],
  history_known: ["history_known", "KOMM_2.1_UNKNOWN"],
  birth_date: ["birth_date", "KLV_3_AGE_DEF"],
  covid_infection: ["conditions.covid_infection_date", "IMPFPLAN_1.5E_COVID_INTERVAL"],
  "ind:influenza_risk": ["conditions.indications.influenza_risk", "IMPFPLAN_3.1E_FLU_RISKLIST"],
  "ind:covid_risk": ["conditions.indications.covid_risk", "IMPFPLAN_3.1K_COVID_RISK"],
  "ind:pneumo_risk": ["conditions.indications.pneumo_risk", "IMPFPLAN_3.1H_PCV_RISK"],
  "ind:rsv_high_risk": ["conditions.indications.rsv_high_risk", "RSV_BULL_65_74"],
  "ind:rsv_very_high_risk": ["conditions.indications.rsv_very_high_risk", "RSV_BULL_18_64"],
  "ind:men_risk": ["conditions.indications.men_risk", "IMPFPLAN_3.1F_MEN_RISK"],
};

function followUp(input: CounterInput, rulebook: Rulebook, target: Target, fact: FactKey): FollowUpQuestion {
  let [field, source] = FACT_FIELDS[fact] ?? ["conditions.risk_conditions", null];
  if (fact === "autoimmune" || fact === "healthy_for_pharmacy") source = `CANTON_${input.pharmacy_canton}_GENERAL`;
  if (fact.startsWith("risk:")) source = fact === "risk:infant_contact" ? "IMPFPLAN_3.1G_PERT_INFANTS" : "IMPFPLAN_3.1E_FLU_CONTACT";
  return {
    vaccine: target,
    result: "follow_up_question",
    question: { key: `ask.${fact.replace(":", ".")}`, field, source },
    rules_version: rulebook.version,
    info: infoFor(rulebook, target),
  };
}

function unknownResult(rulebook: Rulebook, target: Target, text: { key: string; params?: Unknown["where_to_check"]["params"] }, source: string | null, review: string[]): Unknown {
  const url = source ? findSource(source, rulebook)?.url ?? null : null;
  return {
    vaccine: target,
    result: "unknown",
    where_to_check: { key: text.key, params: text.params ?? {}, source, url },
    needs_review: review,
    rules_version: rulebook.version,
    info: infoFor(rulebook, target),
  };
}

// ---------------------------------------------------------------- same visit

export function assessSameVisit(results: VaccineResult[]): SameVisit | null {
  if (results.length < 2) return null;
  const targets = results.map(r => r.vaccine);
  if (results.some(r => r.result !== "answer" || r.doctor_needed.value || r.pharmacy.permission !== "allowed" || r.needs_review.length)) {
    return { vaccines: targets, same_visit: "unknown", reason: { key: "coadmin.resolve_individual_checks" }, sources: ["IMPFPLAN_5A_COADMIN"] };
  }
  // All case vaccines are non-live: no interval needed (Impfplan 5a).
  return {
    vaccines: targets,
    same_visit: "allowed",
    reason: { key: "coadmin.inactivated_any_interval" },
    sources: ["IMPFPLAN_5A_COADMIN", "IMPFPLAN_5A_INACTIVATED"],
  };
}
