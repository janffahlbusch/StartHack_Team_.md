import { describe, expect, it } from "vitest";
import type { VisitResult } from "../src/engine";
import type { Rulebook } from "../src/engine/rulebook";
import type { Target, VaccineResult, Verdict } from "../src/engine/types";
import {
  defaultPatientLanguage,
  formatSwissDate,
  PATIENT_COPY,
  VACCINE_EXPLAINERS,
  type PatientLanguage,
} from "../src/patient/explainers";
import { buildPatientOnePagerData } from "../src/patient/model";
import { generatePatientOnePagerPdf } from "../src/patient/pdf";

const FORBIDDEN_BRANDS = [
  "shingrix",
  "prevenar",
  "capvaxive",
  "vaxneuvance",
  "pneumovax",
  "comirnaty",
  "spikevax",
  "efluelda",
  "vaxigrip",
  "fluarix",
  "influvac",
  "boostrix",
  "repevax",
  "revaxis",
  "fsme-immun",
  "encepur",
  "arexvy",
  "abrysvo",
  "bexsero",
  "menveo",
  "nimenrix",
];

const MOCK_RULEBOOK = {
  schema_version: 1,
  version: "2026-12-02-test",
  frozen: "2026-12-02",
  insurance_as_of: "2027-01-01",
  vaccines: {},
  canton_conditions: {},
  cantonal: {
    cantons: {
      ZH: { name: "Zürich", status: null, url: null },
      BE: { name: "Bern", status: null, url: null },
      NE: { name: "Neuchâtel", status: null, url: null },
      VD: { name: "Vaud", status: null, url: null },
    },
    rules: [],
  },
  sources: [],
} as unknown as Rulebook;

function verdict(
  vaccine: Target,
  overrides: {
    status?: Verdict["recommendation"]["status"];
    reasonKey?: string;
    reasonParams?: Record<string, string | number | string[]>;
    nextDose?: Verdict["recommendation"]["next_dose"];
    canton?: string;
    permission?: Verdict["pharmacy"]["permission"];
    covered?: Verdict["insurance"]["covered"];
    insReasonKey?: string;
    doctor?: boolean;
    doctorReason?: string;
    checks?: string[];
    warnings?: string[];
  } = {},
): Verdict {
  return {
    vaccine,
    result: "answer",
    recommendation: {
      status: overrides.status ?? "booster_due",
      reason: { key: overrides.reasonKey ?? `${vaccine}.due_age`, params: overrides.reasonParams },
      next_dose: "nextDose" in overrides ? (overrides.nextDose ?? null) : { date: "2026-12-05" },
      calculation: [],
      sources: [],
    },
    pharmacy: {
      canton: overrides.canton ?? "ZH",
      permission: overrides.permission ?? "allowed",
      min_age: 16,
      conditions_key: null,
      confidence: "confirmed",
      sources: [],
    },
    insurance: {
      as_of: "2027-01-01",
      covered: overrides.covered ?? "yes",
      reason: { key: overrides.insReasonKey ?? "ins.influenza_age" },
      sources: [],
    },
    doctor_needed: {
      value: Boolean(overrides.doctor),
      reasons: overrides.doctor
        ? [{ key: overrides.doctorReason ?? "doctor.canton_healthy_only", source: null }]
        : [],
    },
    checks: (overrides.checks ?? []).map((key) => ({ key, source: null })),
    warnings: (overrides.warnings ?? []).map((key) => ({ key, source: null })),
    needs_review: [],
    info: null,
    rules_version: "2026-12-02-test",
  };
}

function makeVisit(results: VaccineResult[], evaluatedOn = "2027-01-15", sameVisitAllowed = true): VisitResult {
  const targets = results.map((r) => r.vaccine);
  return {
    results,
    next_question: null,
    same_visit:
      targets.length >= 2
        ? {
            vaccines: targets,
            same_visit: sameVisitAllowed ? "allowed" : "unknown",
            reason: { key: sameVisitAllowed ? "coadmin.inactivated_any_interval" : "coadmin.resolve_individual_checks" },
            sources: [],
          }
        : null,
    rules_version: "2026-12-02-test",
    engine_version: "1.0.0",
    evaluated_on: evaluatedOn,
    validation_errors: [],
    rulebook_sha256: null,
  };
}

describe("Patient one-pager explainers & neutrality", () => {
  it("contains zero brand names in DE, FR, or EN patient copy", () => {
    const serialized = JSON.stringify({ VACCINE_EXPLAINERS, PATIENT_COPY }).toLowerCase();
    for (const brand of FORBIDDEN_BRANDS) {
      expect(serialized, `brand "${brand}" must not appear`).not.toContain(brand);
    }
  });

  it("picks the right default language for Swiss cantons and formats Swiss dates", () => {
    expect(defaultPatientLanguage("NE")).toBe("fr");
    expect(defaultPatientLanguage("VD")).toBe("fr");
    expect(defaultPatientLanguage("ZH")).toBe("de");
    expect(defaultPatientLanguage("BE")).toBe("de");
    expect(formatSwissDate("2026-12-15")).toBe("15.12.2026");
  });
});

describe("Patient one-pager model & strict 1-page A4 PDF generation", () => {
  it("builds a spacious 1-page German PDF for a 72-year-old with 2 recommended vaccines", () => {
    const visit = makeVisit([
      verdict("influenza", { status: "booster_due", reasonKey: "influenza.due_age", canton: "ZH", covered: "yes" }),
      verdict("herpes_zoster", {
        status: "catch_up_needed",
        reasonKey: "herpes_zoster.start_series",
        reasonParams: { dose2: "2027-03-15" },
        canton: "ZH",
        covered: "yes",
        checks: ["check.zoster_active_episode_healed"],
      }),
      verdict("dt", {
        status: "up_to_date",
        reasonKey: "dt.protected_until",
        reasonParams: { next: "2032-05-10" },
        nextDose: { date: "2032-05-10" },
        canton: "ZH",
      }),
      verdict("rsv", {
        status: "up_to_date",
        reasonKey: "rsv.not_recommended",
        reasonParams: { from: "2029-06-01" },
        nextDose: null,
        canton: "ZH",
      }),
    ]);

    const data = buildPatientOnePagerData({
      visit,
      canton: "ZH",
      rulebook: MOCK_RULEBOOK,
      birthDate: "1954-06-01",
      language: "de",
    });

    expect(data.meta.age).toBe(72);
    expect(data.recommended).toHaveLength(2);
    expect(data.upcoming).toHaveLength(1);
    expect(data.upcoming[0].dateFormatted).toBe("10.05.2032");
    expect(data.sameVisitNote?.kind).toBe("allowed");

    const pdf = generatePatientOnePagerPdf(data);
    expect(pdf.pageCount).toBe(1);
    expect(["spacious", "balanced"]).toContain(pdf.tier);
    const bytes = new Uint8Array(pdf.toArrayBuffer());
    expect(bytes.byteLength).toBeGreaterThan(2000);
    // Valid PDF header "%PDF-"
    expect(String.fromCharCode(...bytes.slice(0, 5))).toBe("%PDF-");
  });

  it("fits a 78-year-old senior (B3-like, 5 recommended vaccines incl. RSV self-pay) on strictly 1 A4 page", () => {
    const visit = makeVisit([
      verdict("tbe", {
        status: "booster_due",
        reasonKey: "tbe.booster_due",
        reasonParams: { due_since: "2018-05-20" },
        canton: "BE",
        covered: "yes",
      }),
      verdict("influenza", { status: "booster_due", reasonKey: "influenza.due_age", canton: "BE", covered: "yes" }),
      verdict("covid_19", { status: "booster_due", reasonKey: "covid_19.due_age", canton: "BE", covered: "yes" }),
      verdict("pneumococcal", {
        status: "catch_up_needed",
        reasonKey: "pneumococcal.higher_valent_due",
        canton: "BE",
        covered: "yes",
      }),
      verdict("rsv", {
        status: "catch_up_needed",
        reasonKey: "rsv.one_dose_age",
        canton: "BE",
        permission: "not_in_cantonal_list",
        covered: "no",
        insReasonKey: "ins.rsv_not_reimbursed",
        warnings: ["warn.rsv_timing"],
      }),
      verdict("dt", {
        status: "up_to_date",
        reasonKey: "dt.protected_until",
        reasonParams: { next: "2030-03-16" },
        nextDose: { date: "2030-03-16" },
        canton: "BE",
      }),
      verdict("herpes_zoster", {
        status: "up_to_date",
        reasonKey: "herpes_zoster.complete",
        nextDose: null,
        canton: "BE",
      }),
      verdict("pertussis", {
        status: "up_to_date",
        reasonKey: "pertussis.not_recommended_from_26",
        nextDose: null,
        canton: "BE",
      }),
    ], "2027-01-15", false);

    const data = buildPatientOnePagerData({
      visit,
      canton: "BE",
      rulebook: MOCK_RULEBOOK,
      birthDate: "1948-06-11",
      language: "de",
    });

    expect(data.recommended).toHaveLength(5);
    expect(data.recommended.find((c) => c.vaccine === "rsv")?.costKind).toBe("self_pay");
    expect(data.sameVisitNote?.kind).toBe("check"); // strictly respects engine same_visit="unknown"

    const pdf = generatePatientOnePagerPdf(data);
    expect(pdf.pageCount).toBe(1);
  });

  it("handles French senior handout with upcoming 2nd dose (B2-like, NE) and pre-2027 insurance notice", () => {
    const visit = makeVisit(
      [
        verdict("influenza", {
          status: "booster_due",
          reasonKey: "influenza.due_age",
          canton: "NE",
          covered: "unknown",
          insReasonKey: "ins.rules_not_yet_effective",
        }),
        verdict("pneumococcal", {
          status: "catch_up_needed",
          reasonKey: "pneumococcal.one_dose_age",
          canton: "NE",
          permission: "follow_up_only",
          covered: "unknown",
          insReasonKey: "ins.rules_not_yet_effective",
        }),
        verdict("herpes_zoster", {
          status: "up_to_date",
          reasonKey: "herpes_zoster.dose2_on",
          reasonParams: { date: "2026-12-15" },
          nextDose: { date: "2026-12-15", earliest: true },
          canton: "NE",
        }),
      ],
      "2026-12-05",
      false,
    );

    const data = buildPatientOnePagerData({
      visit,
      canton: "NE",
      rulebook: MOCK_RULEBOOK,
      birthDate: "1959-08-02",
      language: "fr",
    });

    expect(data.fileName).toBe("Apercu-vaccinal-NE-2026-12-05.pdf");
    expect(data.recommended[0].costKind).toBe("check");
    expect(data.recommended[1].whereKind).toBe("follow_up");
    expect(data.upcoming[0].dateFormatted).toBe("15.12.2026");

    const pdf = generatePatientOnePagerPdf(data);
    expect(pdf.pageCount).toBe(1);
  });

  it("stays strictly 1 A4 page even under an extreme 8-recommended-vaccine stress test in DE, FR, EN", () => {
    const many: Target[] = [
      "influenza",
      "covid_19",
      "tbe",
      "herpes_zoster",
      "dt",
      "pertussis",
      "pneumococcal",
      "rsv",
    ];
    const visit = makeVisit(
      many.map((v) =>
        verdict(v, {
          status: "catch_up_needed",
          reasonKey: v === "tbe" ? "tbe.start_series" : v === "rsv" ? "rsv.one_dose_age" : `${v}.due_age`,
          canton: "VD",
          permission: v === "rsv" ? "not_in_cantonal_list" : "follow_up_only",
          covered: v === "rsv" ? "no" : "yes",
        }),
      ),
      "2027-02-01",
      false,
    );

    for (const language of ["de", "fr", "en"] as PatientLanguage[]) {
      const data = buildPatientOnePagerData({
        visit,
        canton: "VD",
        rulebook: MOCK_RULEBOOK,
        birthDate: "1945-01-10",
        language,
      });
      const pdf = generatePatientOnePagerPdf(data);
      expect(pdf.pageCount, `1 page in ${language}`).toBe(1);
    }
  });
});
