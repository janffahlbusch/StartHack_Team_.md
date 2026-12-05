// Transforms a deterministic VisitResult from the rules engine into a structured,
// brand-free, plain-language PatientOnePagerData model for both on-screen preview and 1-page A4 PDF.
import type { VisitResult } from "../engine";
import { ageOn, isISODate } from "../engine/dates";
import type { Rulebook } from "../engine/rulebook";
import type { Target, VaccineResult, Verdict } from "../engine/types";
import {
  formatDoctorReason,
  formatPatientNote,
  formatRecommendationReason,
  formatSwissDate,
  PATIENT_COPY,
  VACCINE_EXPLAINERS,
  type PatientCopy,
  type PatientLanguage,
} from "./explainers";

export type WhereKind = "pharmacy" | "follow_up" | "doctor" | "clarify";
export type CostKind = "covered" | "prescription" | "self_pay" | "check";

export interface PatientVaccineCard {
  vaccine: Target;
  title: string;
  shortName: string;
  status: "booster_due" | "catch_up_needed";
  statusBadge: string;
  protectsAgainst: string;
  whyRecommended: string;
  whereToGet: string;
  whereKind: WhereKind;
  costText: string;
  costKind: CostKind;
  sideEffects: string;
  importantNote: string | null;
}

export interface PatientUpcomingItem {
  vaccine: Target;
  name: string;
  dateIso: string;
  dateFormatted: string;
  earliest: boolean;
  summary: string;
}

export interface PatientOtherItem {
  vaccine: Target;
  name: string;
  kind: "up_to_date" | "not_needed" | "clarify";
  badge: string;
  summary: string;
}

export interface PatientOnePagerData {
  language: PatientLanguage;
  copy: PatientCopy;
  meta: {
    evaluatedOnIso: string;
    evaluatedOnFormatted: string;
    canton: string;
    cantonName: string;
    age: number | null;
    rulesVersion: string;
  };
  recommended: PatientVaccineCard[];
  sameVisitNote: {
    kind: "allowed" | "interval" | "check";
    text: string;
  } | null;
  upcoming: PatientUpcomingItem[];
  other: PatientOtherItem[];
  fileName: string;
}

export interface BuildOnePagerInput {
  visit: VisitResult;
  canton: string;
  /** Canton display name; falls back to the rulebook entry, then the code. */
  cantonName?: string;
  rulebook?: Rulebook;
  birthDate?: string | null;
  language: PatientLanguage;
}

function resolveWhere(v: Verdict, copy: PatientCopy, lang: PatientLanguage): { text: string; kind: WhereKind } {
  if (v.doctor_needed.value) {
    const primary = v.doctor_needed.reasons.find((r) => r.key !== "doctor.national_2027") ?? v.doctor_needed.reasons[0];
    const reason = primary ? formatDoctorReason(primary.key, lang) : formatDoctorReason("", lang);
    return { text: copy.whereDoctor(reason), kind: "doctor" };
  }
  const p = v.pharmacy;
  switch (p.permission) {
    case "allowed":
      return { text: copy.wherePharmacy(p.canton), kind: "pharmacy" };
    case "follow_up_only":
      return { text: copy.whereFollowUp(p.canton), kind: "follow_up" };
    case "not_in_cantonal_list":
      return { text: copy.whereDoctorCantonList(p.canton), kind: "doctor" };
    case "below_min_age":
      return { text: copy.whereDoctorMinAge(p.min_age ?? 16, p.canton), kind: "doctor" };
    case "not_confirmed":
      return { text: copy.whereClarifyDt, kind: "clarify" };
  }
}

function resolveCost(v: Verdict, copy: PatientCopy): { text: string; kind: CostKind } {
  const asOf = formatSwissDate(v.insurance.as_of);
  // Before the OKP rules apply, the engine's computed result for that date is used; the texts say "from {asOf}".
  const ins = v.insurance.upcoming ?? v.insurance;
  if (ins.reason.key === "ins.rules_not_yet_effective") {
    return { text: copy.costNotYetEffective(asOf), kind: "check" };
  }
  switch (ins.covered) {
    case "yes":
      return { text: copy.costCovered(asOf), kind: "covered" };
    case "medical_order_needed":
      return { text: copy.costPrescription(asOf), kind: "prescription" };
    case "no":
      return { text: copy.costSelfPay, kind: "self_pay" };
    case "unknown":
      return { text: copy.costCheck, kind: "check" };
  }
}

function resolveImportantNote(v: Verdict, lang: PatientLanguage): string | null {
  for (const item of [...v.checks, ...v.warnings]) {
    const note = formatPatientNote(item.key, lang);
    if (note) return note;
  }
  return null;
}

function isNotRecommendedReason(key: string): boolean {
  return (
    key.includes("not_recommended") ||
    key.includes("not_yet_recommended") ||
    key === "tbe.no_exposure" ||
    key === "tbe.too_young" ||
    key === "pertussis.at_25"
  );
}

function buildRecommendedCard(v: Verdict, copy: PatientCopy, lang: PatientLanguage): PatientVaccineCard {
  const explainer = VACCINE_EXPLAINERS[lang][v.vaccine];
  const where = resolveWhere(v, copy, lang);
  const cost = resolveCost(v, copy);
  const status = v.recommendation.status as "booster_due" | "catch_up_needed";
  return {
    vaccine: v.vaccine,
    title: explainer.name,
    shortName: explainer.shortName,
    status,
    statusBadge: status === "booster_due" ? copy.badgeBooster : copy.badgeRecommended,
    protectsAgainst: explainer.protectsAgainst,
    whyRecommended: formatRecommendationReason(v.recommendation.reason, lang),
    whereToGet: where.text,
    whereKind: where.kind,
    costText: cost.text,
    costKind: cost.kind,
    sideEffects: explainer.commonSideEffects,
    importantNote: resolveImportantNote(v, lang),
  };
}

function classifyOther(
  r: VaccineResult,
  copy: PatientCopy,
  lang: PatientLanguage,
): { upcoming?: PatientUpcomingItem; other?: PatientOtherItem } {
  const explainer = VACCINE_EXPLAINERS[lang][r.vaccine];
  if (r.result === "follow_up_question") {
    return {
      other: {
        vaccine: r.vaccine,
        name: explainer.shortName,
        kind: "clarify",
        badge: copy.badgeClarify,
        summary: copy.otherClarifyQuestion,
      },
    };
  }
  if (r.result === "unknown") {
    return {
      other: {
        vaccine: r.vaccine,
        name: explainer.shortName,
        kind: "clarify",
        badge: copy.badgeClarify,
        summary: copy.otherClarifyReview,
      },
    };
  }
  if (r.recommendation.status === "information_missing") {
    return {
      other: {
        vaccine: r.vaccine,
        name: explainer.shortName,
        kind: "clarify",
        badge: copy.badgeClarify,
        summary: copy.otherClarifyNoRecord,
      },
    };
  }
  // status === "up_to_date"
  if (r.recommendation.next_dose) {
    return {
      upcoming: {
        vaccine: r.vaccine,
        name: explainer.shortName,
        dateIso: r.recommendation.next_dose.date,
        dateFormatted: formatSwissDate(r.recommendation.next_dose.date),
        earliest: Boolean(r.recommendation.next_dose.earliest),
        summary: formatRecommendationReason(r.recommendation.reason, lang),
      },
    };
  }
  const notNeeded = isNotRecommendedReason(r.recommendation.reason.key);
  return {
    other: {
      vaccine: r.vaccine,
      name: explainer.shortName,
      kind: notNeeded ? "not_needed" : "up_to_date",
      badge: notNeeded ? copy.badgeNotNeeded : copy.badgeUpToDate,
      summary: formatRecommendationReason(r.recommendation.reason, lang),
    },
  };
}

export function buildPatientOnePagerData({
  visit,
  canton,
  cantonName: cantonNameInput,
  rulebook,
  birthDate,
  language,
}: BuildOnePagerInput): PatientOnePagerData {
  const copy = PATIENT_COPY[language];
  const cantonName = cantonNameInput ?? rulebook?.cantonal.cantons[canton]?.name ?? canton;
  const age =
    birthDate && isISODate(birthDate) && isISODate(visit.evaluated_on) && birthDate <= visit.evaluated_on
      ? ageOn(birthDate, visit.evaluated_on)
      : null;

  const recommended: PatientVaccineCard[] = [];
  const upcoming: PatientUpcomingItem[] = [];
  const other: PatientOtherItem[] = [];

  for (const r of visit.results) {
    if (
      r.result === "answer" &&
      (r.recommendation.status === "booster_due" || r.recommendation.status === "catch_up_needed")
    ) {
      recommended.push(buildRecommendedCard(r, copy, language));
    } else {
      const classified = classifyOther(r, copy, language);
      if (classified.upcoming) upcoming.push(classified.upcoming);
      if (classified.other) other.push(classified.other);
    }
  }

  // Show imminent upcoming doses (e.g., shingles 2nd dose in 10 days) before far-future boosters (e.g., 2030).
  upcoming.sort((a, b) => a.dateIso.localeCompare(b.dateIso));

  // Same-visit note is most helpful when >= 2 vaccines are recommended now.
  // Strictly mirrors the rules engine's same_visit verdict without overriding "unknown".
  let sameVisitNote: PatientOnePagerData["sameVisitNote"] = null;
  if (recommended.length >= 2 && visit.same_visit) {
    if (visit.same_visit.same_visit === "allowed") {
      sameVisitNote = { kind: "allowed", text: copy.sameVisitAllowed };
    } else if (visit.same_visit.same_visit === "interval_needed") {
      sameVisitNote = { kind: "interval", text: copy.sameVisitInterval };
    } else {
      sameVisitNote = { kind: "check", text: copy.sameVisitCheck };
    }
  }

  const safeCanton = canton.replace(/[^A-Z]/gi, "") || "CH";
  const fileName = `${copy.pdfFilePrefix}-${safeCanton}-${visit.evaluated_on}.pdf`;

  return {
    language,
    copy,
    meta: {
      evaluatedOnIso: visit.evaluated_on,
      evaluatedOnFormatted: formatSwissDate(visit.evaluated_on),
      canton,
      cantonName,
      age,
      rulesVersion: visit.rules_version,
    },
    recommended,
    sameVisitNote,
    upcoming,
    other,
    fileName,
  };
}
