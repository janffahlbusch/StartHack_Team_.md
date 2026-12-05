// Recommendation layer (Impfplan 2026, RSV bulletin): is the vaccine recommended for this person,
// and is a dose due today? One function per vaccine line. Every number comes from the rulebook
// (rules/vaccines/<target>.json) with its source id; every date step is written to the calculation.
import { Ctx, Need, OpenItem, type Dose } from "./context";
import { addDays, addMonths, addYears, birthday, month, year, type ISODate } from "./dates";
import type { Reason, RiskCondition, Status, Target, Text, VaccineKey } from "./types";

export type Indication = "age" | "risk" | "contact" | "exposure" | "none";

export interface Rec {
  status: Status;
  reason: Text;
  next_dose: { date: ISODate; earliest?: boolean } | null;
  indication: Indication;
  due: boolean; // a dose should be given now
  basic_catch_up?: boolean; // dT basic immunisation incomplete → doctor (National_2027)
  checks: Reason[];
  warnings: Reason[];
}

type Recommender = (c: Ctx) => Rec;

// ---------------------------------------------------------------- helpers

function ageStep(c: Ctx): number {
  const age = c.age();
  if (c.input.birth_date) c.step("calc.age", { birth_date: c.input.birth_date, today: c.today, age }, "KLV_3_AGE_DEF");
  else c.step("calc.age_given", { age }, null);
  return age;
}

function countStep(c: Ctx, doses: Dose[], source: string | null = null): void {
  c.step("calc.count_doses", { count: doses.length, doses: doses.map((d) => d.date) }, source);
}

/** Doses given from `fromAge` on. Earlier (childhood) doses are read but not counted, and the step says so. */
function fromAgeOn(c: Ctx, doses: Dose[], fromAge: number, source: string | null): Dose[] {
  // With only an age given, a dose that cannot have been before `fromAge` needs no birth date.
  const surelyLater = (d: Dose) => !c.input.birth_date && c.input.age != null && c.input.age - (year(c.today) - year(d.date)) - 1 >= fromAge;
  const early = doses.filter((d) => !surelyLater(d) && c.ageAt(d.date) < fromAge);
  if (early.length) c.step("calc.childhood_doses_not_counted", { doses: early.map((d) => d.date), age: fromAge }, source);
  return doses.filter((d) => !early.includes(d));
}

/** Declared, undocumented doses: read, listed, not counted (Impfplan Tab. 4 for dT). */
function selfReportedStep(c: Ctx, kinds: VaccineKey[]): Dose[] {
  const declared = c.selfReportedOf(kinds);
  if (declared.length) c.step("calc.self_reported_not_counted", { doses: declared.map((d) => d.date) }, c.src("self_reported_doses"));
  return declared;
}

function compareToday(c: Ctx, date: ISODate): boolean {
  const due = c.today >= date;
  c.step("calc.compare_today", { date, today: c.today, result: due ? "due" : "not_yet_due" }, null);
  return due;
}

function plusYears(c: Ctx, from: ISODate, param: string, target?: Target): ISODate {
  const years = c.p<number>(param, target);
  const result = addYears(from, years);
  c.step("calc.add_years", { from, years, result }, c.src(param, target));
  return result;
}

function plusMonths(c: Ctx, from: ISODate, months: number, source: string | null): ISODate {
  const result = addMonths(from, months);
  c.step("calc.add_months", { from, months, result }, source);
  return result;
}

function notRecommended(c: Ctx, key: string, sourceParam: string, next?: ISODate, params: Text["params"] = {}): Rec {
  c.p(sourceParam, c.target); // records the source
  return {
    status: "up_to_date",
    reason: { key, params: next ? { ...params, from: next } : params },
    next_dose: null,
    indication: "none",
    due: false,
    checks: [],
    warnings: [],
  };
}

function rec(partial: Partial<Rec> & Pick<Rec, "status" | "reason" | "indication">): Rec {
  return {
    next_dose: null,
    due: partial.status === "booster_due" || partial.status === "catch_up_needed",
    checks: [],
    warnings: [],
    ...partial,
  };
}

const dueStatus = (prior: number): Status => (prior > 0 ? "booster_due" : "catch_up_needed");

function seasonCheck(c: Ctx, openKey: string): void {
  const months = c.p<number[]>("in_season_months");
  if (!months.includes(month(c.today))) throw new OpenItem(openKey, c.src("in_season_months"), { today: c.today });
}

// ---------------------------------------------------------------- influenza

const influenza: Recommender = (c) => {
  const age = ageStep(c);
  let indication: Indication;
  if (age >= c.p("recommended_from_age")) indication = "age";
  else if (c.fact("ind:influenza_risk") || c.fact("pregnant") || c.anyRisk(c.p<RiskCondition[]>("nursing_home"))) {
    c.p("risk_group_intro");
    indication = "risk";
  } else if (c.anyRisk(c.p<RiskCondition[]>("contact_indications"))) {
    c.p("work_indication");
    indication = "contact";
  } else return notRecommended(c, "influenza.not_recommended_may_consider", "may_consider");

  seasonCheck(c, "check.influenza_out_of_season");
  const startYear = month(c.today) >= 9 ? year(c.today) : year(c.today) - 1;
  const seasonStart = `${startYear}-${c.p<string>("season_start_month_day")}`;
  const nextSeason = `${startYear + 1}-${c.p<string>("season_start_month_day")}`;
  const warnings = [c.reason("warn.flu_season_definition", null, { season_start: seasonStart })];
  const doses = c.dosesOf(c.vaccine().entry_vaccines as VaccineKey[]);
  countStep(c, doses);
  const thisSeason = doses.filter((d) => d.date >= seasonStart);
  c.step("calc.flu_season", { season_start: seasonStart, doses_this_season: thisSeason.map((d) => d.date) }, c.src("doses_per_season"));
  if (thisSeason.length >= c.p<number>("doses_per_season")) {
    return rec({
      status: "up_to_date",
      reason: { key: "influenza.done_this_season", params: { date: thisSeason[thisSeason.length - 1].date } },
      next_dose: { date: nextSeason, earliest: true },
      indication,
      warnings,
    });
  }
  c.p("in_season_months");
  return rec({ status: dueStatus(doses.length), reason: { key: `influenza.due_${indication}` }, next_dose: { date: c.today }, indication, warnings });
};

// ---------------------------------------------------------------- COVID-19

const covid_19: Recommender = (c) => {
  const age = ageStep(c);
  let indication: Indication;
  if (age >= c.p("recommended_from_age")) indication = "age";
  else if (age >= 16 && (c.fact("ind:covid_risk") || c.fact("pregnant"))) indication = "risk";
  else return notRecommended(c, "covid_19.not_recommended", "recommended_from_age");

  seasonCheck(c, "check.covid_out_of_season");
  const doses = c.dosesOf(c.vaccine().entry_vaccines as VaccineKey[]);
  countStep(c, doses);
  const interval = c.p<number>("min_interval_months");
  const lastDose = doses.length ? doses[doses.length - 1].date : null;
  // A dose in the last 6 months settles it; only otherwise does a recent infection matter.
  if (lastDose && addMonths(lastDose, interval) > c.today) {
    const next = plusMonths(c, lastDose, interval, c.src("min_interval_months"));
    compareToday(c, next);
    return rec({ status: "up_to_date", reason: { key: "covid_19.interval_not_reached", params: { last: lastDose, next } }, next_dose: { date: next, earliest: true }, indication });
  }
  const inf = c.input.conditions.covid_infection_date;
  if (inf === null || inf === undefined) throw new Need("covid_infection"); // a date cannot be guessed
  if (inf !== "none" && addMonths(inf, interval) > c.today) {
    const next = plusMonths(c, inf, interval, c.src("min_interval_months"));
    compareToday(c, next);
    return rec({ status: "up_to_date", reason: { key: "covid_19.after_infection", params: { infection: inf, next } }, next_dose: { date: next, earliest: true }, indication });
  }
  return rec({ status: dueStatus(doses.length), reason: { key: `covid_19.due_${indication}` }, next_dose: { date: c.today }, indication });
};

// ---------------------------------------------------------------- TBE

const tbe: Recommender = (c) => {
  if (!c.fact("tbe_exposure")) return notRecommended(c, "tbe.no_exposure", "no_exposure");
  c.p("risk_area");
  const age = ageStep(c);
  if (age < c.p("recommended_from_age")) {
    return notRecommended(c, "tbe.too_young", "recommended_from_age", birthday(c.birthDate(), c.p("recommended_from_age")));
  }
  const doses = c.dosesOf(c.vaccine().entry_vaccines as VaccineKey[]);
  countStep(c, doses, c.src("basic_doses"));
  const basic = c.p<number>("basic_doses");
  if (doses.length === 0) {
    return rec({ status: "catch_up_needed", reason: { key: "tbe.start_series" }, next_dose: { date: c.today }, indication: "exposure" });
  }
  if (doses.length < basic) {
    // The second-to-third interval depends on product authorization and the engine does not
    // model the product or accelerated schedule. Do not compute a date from dose 1 alone.
    throw new OpenItem("check.tbe_product_schedule", c.src("dose_offsets_months_from_first"));
  }
  // Counts and nominal calendar spacing alone cannot establish a valid product-specific series.
  if (!c.fact("tbe_series_verified")) throw new OpenItem("check.tbe_product_schedule", c.src("dose_offsets_months_from_first"));
  const last = doses[doses.length - 1].date;
  c.step("calc.tbe.basic_series_complete", { doses: doses.map((d) => d.date) }, c.src("basic_doses"));
  const next = plusYears(c, last, "booster_interval_years");
  const due = compareToday(c, next);
  return rec({
    status: due ? "booster_due" : "up_to_date",
    reason: { key: due ? "tbe.booster_due" : "tbe.protected_until", params: due ? { due_since: next } : { next } },
    next_dose: { date: due ? c.today : next },
    indication: "exposure",
  });
};

// ---------------------------------------------------------------- herpes zoster

const herpes_zoster: Recommender = (c) => {
  const age = ageStep(c);
  const from = c.p<number>("recommended_from_age");
  let indication: Indication = "age";
  let reasonPrefix = "herpes_zoster";
  if (age < from) {
    // Mentor's worst case: never recommend shingles to a young person. Only the immunodeficiency
    // indication (≥ 50) is an exception, and it always goes to a doctor (doctor gate).
    if (age >= c.p<number>("immunodeficient_from_age") && c.fact("immunodeficient")) {
      indication = "risk";
      reasonPrefix = "herpes_zoster.immunodeficient";
    } else {
      const next = c.input.birth_date ? birthday(c.input.birth_date, from) : undefined;
      return notRecommended(c, "herpes_zoster.not_yet_recommended", "recommended_from_age", next, { age_from: from });
    }
  }
  const checks = [c.reason("check.zoster_active_episode_healed", c.src("check_active_episode"))];
  const doses = c.dosesOf(c.vaccine().entry_vaccines as VaccineKey[]);
  const live = c.dosesOf(c.vaccine().live_entry_vaccines as VaccineKey[]);
  countStep(c, doses, c.src("doses"));
  const needed = c.p<number>("doses");
  const interval = c.p<number>("dose_interval_months");
  if (doses.length >= needed) {
    if (doses[1].date < addMonths(doses[0].date, interval)) {
      throw new OpenItem("check.zoster_schedule", c.src("dose_interval_months"));
    }
    return rec({ status: "up_to_date", reason: { key: `${reasonPrefix}.complete` }, indication, checks });
  }
  if (doses.length === 1) {
    const next = plusMonths(c, doses[0].date, interval, c.src("dose_interval_months"));
    const due = compareToday(c, next);
    const warnings: Reason[] = [];
    if (addMonths(doses[0].date, 6) < c.today) throw new OpenItem("check.zoster_late_second_dose", c.src("dose_interval_months")); // OPEN-10
    return rec({
      status: due ? "catch_up_needed" : "up_to_date",
      reason: { key: due ? `${reasonPrefix}.dose2_due` : `${reasonPrefix}.dose2_on`, params: { date: next } },
      next_dose: { date: due ? c.today : next, earliest: !due },
      indication,
      checks,
      warnings,
    });
  }
  if (live.length) {
    const earliest = plusMonths(c, live[live.length - 1].date, c.p<number>("gap_after_live_months"), c.src("gap_after_live_months"));
    if (!compareToday(c, earliest)) {
      return rec({ status: "up_to_date", reason: { key: "herpes_zoster.wait_after_live", params: { date: earliest } }, next_dose: { date: earliest, earliest: true }, indication, checks });
    }
  }
  const dose2 = plusMonths(c, c.today, interval, c.src("dose_interval_months"));
  return rec({
    status: "catch_up_needed",
    reason: { key: `${reasonPrefix}.start_series`, params: { dose2 } },
    next_dose: { date: c.today },
    indication,
    checks,
  });
};

// ---------------------------------------------------------------- diphtheria-tetanus booster

const dt: Recommender = (c) => {
  ageStep(c);
  const kinds = c.vaccine().entry_vaccines as VaccineKey[];
  const doses = c.dosesOf(kinds);
  countStep(c, doses, c.src("count_tetanus_doses"));
  const declared = selfReportedStep(c, kinds);
  const warnings = [c.reason("warn.no_plain_dt_vaccine", c.src("no_plain_dt_vaccine"))];
  if (doses.length === 0) {
    c.p("interrupted_series");
    c.p("catch_up_needs_doctor");
    const key = declared.length ? "dt.undocumented_doses" : "dt.no_documented_dose";
    return rec({ status: "catch_up_needed", reason: { key, params: { received: 0, required: 3 } }, indication: "age", basic_catch_up: true, warnings });
  }
  const firstAge = c.ageAt(doses[0].date);
  const table = c.p<{ first_dose_before_age: number; doses: number }[]>("basic_doses_by_age_at_first_dose");
  const required = table.find((r) => firstAge < r.first_dose_before_age)!.doses;
  c.step("calc.dt.basic_required", { first_dose: doses[0].date, age_at_first_dose: firstAge, required, received: doses.length }, c.src("basic_doses_by_age_at_first_dose"));
  // Childhood doses (Infanrix and the like) are part of the basic immunisation: Table 4 counts them by age at the first dose.
  const childhood = doses.filter((d) => c.ageAt(d.date) < 16);
  if (childhood.length) c.step("calc.childhood_doses_counted", { doses: childhood.map((d) => d.date), age: 16 }, c.src("basic_doses_by_age_at_first_dose"));
  if (doses.length < required) {
    c.p("interrupted_series");
    c.p("catch_up_needs_doctor");
    return rec({
      status: "catch_up_needed",
      reason: { key: declared.length ? "dt.undocumented_doses" : "dt.basic_incomplete", params: { received: doses.length, required } },
      indication: "age",
      basic_catch_up: true,
      warnings,
    });
  }
  const last = doses[doses.length - 1].date;
  const ageAtLast = c.ageAt(last);
  c.step("calc.age_at_dose", { date: last, age: ageAtLast }, null);
  let next: ISODate;
  if (ageAtLast < 16) {
    const at = c.p<number>("booster_at_age_after_childhood");
    next = birthday(c.birthDate(), at);
    c.step("calc.dt.booster_at_age", { age: at, result: next }, c.src("booster_at_age_after_childhood"));
  } else if (c.fact("immunodeficient")) next = plusYears(c, last, "interval_years_immunodeficient");
  else if (ageAtLast <= 24) next = plusYears(c, last, "interval_years_dose_16_24");
  else if (ageAtLast <= 64) next = plusYears(c, last, c.age() >= 65 ? "interval_years_dose_before_65_for_65plus" : "interval_years_dose_25_64");
  else next = plusYears(c, last, "interval_years_dose_65_plus");
  const due = compareToday(c, next);
  if (due && next < c.today) c.p("no_missed_boosters");
  return rec({
    status: due ? "booster_due" : "up_to_date",
    reason: { key: due ? "dt.booster_due" : "dt.protected_until", params: due ? { due_since: next } : { next } },
    next_dose: { date: due ? c.today : next },
    indication: "age",
    warnings: due ? warnings : [],
  });
};

// ---------------------------------------------------------------- pertussis (dTpa)

const pertussis: Recommender = (c) => {
  const age = ageStep(c);
  const at = c.p<number>("recommended_at_age");
  const infantContact = () => c.anyRisk(c.p<RiskCondition[]>("infant_contact_indication"));
  const pertKinds = c.vaccine().entry_vaccines as VaccineKey[];
  const tetKinds = c.vaccine().tetanus_entry_vaccines as VaccineKey[];
  selfReportedStep(c, tetKinds);

  const infantPath = (): Rec => {
    const pert = c.dosesOf(pertKinds);
    countStep(c, pert);
    if (pert.length) {
      const until = plusYears(c, pert[pert.length - 1].date, "infant_contact_every_years");
      if (!compareToday(c, until)) {
        return rec({ status: "up_to_date", reason: { key: "pertussis.infant_contact_protected", params: { next: until } }, next_dose: { date: until }, indication: "contact" });
      }
    }
    return afterTetanus(c, tetKinds, "min_weeks_after_last_tetanus_infant_contact", pert.length, "pertussis.infant_contact_due", "contact");
  };

  if (age < at) {
    if (infantContact()) return infantPath();
    const next = c.input.birth_date ? birthday(c.input.birth_date, at) : undefined;
    return notRecommended(c, "pertussis.at_25", "recommended_at_age", next);
  }
  if (age < c.p<number>("no_regular_booster_from_age")) {
    const pert = c.dosesOf(pertKinds);
    countStep(c, pert);
    const at25 = pert.filter((d) => c.ageAt(d.date) >= at);
    if (at25.length) {
      return rec({ status: "up_to_date", reason: { key: "pertussis.done_at_25", params: { date: at25[0].date } }, indication: "age" });
    }
    return afterTetanus(c, tetKinds, "min_years_after_last_tetanus_at_25", pert.length, "pertussis.due_at_25", "age");
  }
  if (infantContact()) return infantPath();
  return notRecommended(c, "pertussis.not_recommended_from_26", "no_regular_booster_from_age");
};

function afterTetanus(c: Ctx, tetKinds: VaccineKey[], param: string, prior: number, key: string, indication: Indication): Rec {
  const tet = c.dosesOf(tetKinds);
  const warnings = [c.reason("warn.one_injection_dtpa", c.src("recommended_at_age"))];
  if (tet.length) {
    const last = tet[tet.length - 1].date;
    const earliest = param.includes("weeks")
      ? (() => {
          const weeks = c.p<number>(param);
          const r = addDays(last, weeks * 7);
          c.step("calc.add_weeks", { from: last, weeks, result: r }, c.src(param));
          return r;
        })()
      : plusYears(c, last, param);
    if (!compareToday(c, earliest)) {
      return rec({ status: "up_to_date", reason: { key: "pertussis.wait_after_tetanus", params: { date: earliest } }, next_dose: { date: earliest, earliest: true }, indication, warnings });
    }
  }
  return rec({ status: dueStatus(prior), reason: { key }, next_dose: { date: c.today }, indication, warnings });
}

// ---------------------------------------------------------------- pneumococcal

const pneumococcal: Recommender = (c) => {
  const age = ageStep(c);
  const from = c.p<number>("recommended_from_age");
  let indication: Indication;
  if (age >= from) indication = "age";
  else if (c.fact("ind:pneumo_risk")) {
    c.p("risk_group");
    indication = "risk";
  } else {
    const next = c.input.birth_date ? birthday(c.input.birth_date, from) : undefined;
    return notRecommended(c, "pneumococcal.not_recommended", "recommended_from_age", next);
  }
  // Infant PCV doses (Prevenar 13 at 2, 4, 12 months) do not replace the dose recommended to adults.
  const all = c.dosesOf(c.vaccine().entry_vaccines as VaccineKey[]);
  const doses = all.length ? fromAgeOn(c, all, c.p<number>("childhood_until_age"), c.src("childhood_until_age")) : all;
  countStep(c, doses);
  const higher = c.p<VaccineKey[]>("complete_after");
  const higherDoses = doses.filter((d) => higher.includes(d.vaccine));
  if (higherDoses.length) {
    if (indication === "age" && higherDoses.every((d) => c.ageAt(d.date) < from)) {
      throw new OpenItem("check.pcv_higher_valent_before_65", c.src("complete_after"));
    }
    return rec({ status: "up_to_date", reason: { key: "pneumococcal.complete", params: { date: higherDoses[higherDoses.length - 1].date } }, indication });
  }
  if (!doses.length) return rec({ status: "catch_up_needed", reason: { key: `pneumococcal.one_dose_${indication}` }, next_dose: { date: c.today }, indication });
  const last = doses[doses.length - 1];
  const waits: Partial<Record<VaccineKey, [string, "years" | "months"]>> = {
    pneumo_pcv13: ["wait_after_pcv13_years", "years"],
    pneumo_pcv15: ["wait_after_pcv15_years", "years"],
    pneumo_ppv23: ["wait_after_ppv23_months", "months"],
  };
  const [param, unit] = waits[last.vaccine]!;
  const earliest = unit === "years" ? plusYears(c, last.date, param) : plusMonths(c, last.date, c.p<number>(param), c.src(param));
  const due = compareToday(c, earliest);
  return rec({
    status: due ? "booster_due" : "up_to_date",
    reason: { key: due ? "pneumococcal.higher_valent_due" : "pneumococcal.wait", params: { after: last.vaccine, date: earliest } },
    next_dose: { date: due ? c.today : earliest, earliest: !due },
    indication,
  });
};

// ---------------------------------------------------------------- meningococcal

function meningococcal(c: Ctx): Rec {
  const age = ageStep(c);
  const until = c.p<number>("catch_up_until_age");
  if (c.fact("ind:men_risk")) throw new OpenItem("check.men_risk_indication", c.src("risk_group"));
  if (age >= until) return notRecommended(c, `${c.target}.not_recommended_from_20`, "catch_up_until_age");
  const birth = c.birthDate();
  const end = birthday(birth, until);
  const countsFrom = c.p<number>("counts_from_age");
  const doses = fromAgeOn(c, c.dosesOf(c.vaccine().entry_vaccines as VaccineKey[]), countsFrom, c.src("counts_from_age"));
  countStep(c, doses, c.src("counts_from_age"));
  const needed = c.p<number>("doses");
  if (c.target === "men_b" && doses.length >= 2 && doses[1].date < addMonths(doses[0].date, c.p<number>("min_interval_months"))) {
    throw new OpenItem("check.menb_minimum_interval", c.src("min_interval_months"));
  }
  if (doses.length >= needed) return rec({ status: "up_to_date", reason: { key: `${c.target}.complete` }, indication: "age" });
  if (c.target === "men_b") {
    const next = doses.length ? plusMonths(c, doses[0].date, c.p<number>("min_interval_months"), c.src("min_interval_months")) : c.today;
    const last = doses.length ? next : addMonths(c.today, c.p<number>("min_interval_months"));
    if (last >= end) throw new OpenItem("check.menb_series_crosses_20", c.src("series_crossing_20"), { birthday_20: end });
    const due = compareToday(c, next);
    return rec({
      status: due ? "catch_up_needed" : "up_to_date",
      reason: { key: due ? "men_b.catch_up" : "men_b.dose2_on", params: { until: end, date: next } },
      next_dose: { date: due ? c.today : next, earliest: !due },
      indication: "age",
    });
  }
  return rec({ status: "catch_up_needed", reason: { key: "men_acwy.catch_up", params: { until: end } }, next_dose: { date: c.today }, indication: "age" });
}

// ---------------------------------------------------------------- RSV

const rsv: Recommender = (c) => {
  const age = ageStep(c);
  const [hiFrom, hiTo] = c.p<number[]>("high_risk_ages");
  const [vhFrom, vhTo] = c.p<number[]>("very_high_risk_ages");
  let indication: Indication;
  if (age >= c.p<number>("recommended_from_age")) indication = "age";
  else if (age >= hiFrom && age <= hiTo && c.fact("ind:rsv_high_risk")) indication = "risk";
  else if (age >= vhFrom && age <= vhTo && c.fact("ind:rsv_very_high_risk")) indication = "risk";
  else {
    const next = c.input.birth_date ? birthday(c.input.birth_date, c.p<number>("recommended_from_age")) : undefined;
    return notRecommended(c, "rsv.not_recommended", "recommended_from_age", next);
  }
  const doses = c.dosesOf(c.vaccine().entry_vaccines as VaccineKey[]);
  countStep(c, doses, c.src("doses"));
  if (doses.length >= c.p<number>("doses")) {
    return rec({ status: "up_to_date", reason: { key: "rsv.single_dose_done", params: { date: doses[0].date } }, indication });
  }
  const m = month(c.today);
  const warnings = m === 10 || m === 11 ? [] : [c.reason("warn.rsv_timing", c.src("timing"))];
  return rec({ status: "catch_up_needed", reason: { key: `rsv.one_dose_${indication}` }, next_dose: { date: c.today }, indication, warnings });
};

export const RECOMMENDERS: Record<Target, Recommender> = {
  influenza,
  covid_19,
  tbe,
  herpes_zoster,
  dt,
  pertussis,
  pneumococcal,
  men_acwy: meningococcal,
  men_b: meningococcal,
  rsv,
};
