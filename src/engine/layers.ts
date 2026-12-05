// The three answers next to the recommendation. They never short-circuit each other (FORMATS v0.3):
// doctor needed (National_2027 + canton general conditions), pharmacy permission (cantonal table),
// insurance (KLV Art. 12a reference document valid from 2027-01-01).
import { Ctx, OpenItem } from "./context";
import type { Rec } from "./recommend";
import type { Coverage, Permission, Reason, Text, Verdict } from "./types";

// ---------------------------------------------------------------- doctor needed

/**
 * Gates are only checked when a dose would be given now (or the status is unknown without a record):
 * a person for whom nothing is due is not asked about pregnancy. The first gate that applies is enough.
 */
export function doctorGates(c: Ctx, rec: Rec): Reason[] {
  if (rec.status === "information_missing") {
    return [c.reason("doctor.unknown_status_no_record", "KOMM_2.1_UNKNOWN"), c.reason("doctor.national_2027", "NAT2027_R5")];
  }
  if (!rec.due) return [];
  const cc = c.rulebook.canton_conditions[c.input.pharmacy_canton];
  const gates: [() => boolean, string, string][] = [
    [() => c.age() < 16, "doctor.under_16", "KOMM_2.1_AGE16"],
    [() => c.fact("pregnant"), "doctor.pregnant", "KOMM_2.1_PREGNANT"],
    [() => c.fact("immunodeficient"), "doctor.immunodeficient", "KOMM_2.1_IMMUNO"],
    [() => !!rec.basic_catch_up, "doctor.dt_basic_catch_up", "KOMM_2.1_DT_CATCHUP"],
    [() => c.fact("post_exposure"), "doctor.post_exposure", "KOMM_2.1_POSTEXP"],
    [() => c.fact("contraindication"), "doctor.contraindication", "IMPFPLAN_5C_ANAPHYLAXIS"],
  ];
  if (cc?.excludes.includes("autoimmune")) gates.push([() => c.fact("autoimmune"), "doctor.canton_excludes_autoimmune", cc.source]);
  // OPEN-7: a canton that allows only healthy persons, and the only indication is a risk group.
  if (cc?.healthy_only) gates.push([() => {
    // Age eligibility does not establish health. Any recorded risk still requires review.
    const health = c.input.conditions;
    const knownRisk = Object.values(health.indications ?? {}).some(v => v === true)
      || (health.risk_conditions ?? []).some(r => !["infant_contact", "risk_person_contact", "health_worker"].includes(r));
    return knownRisk || rec.indication === "risk" || !c.fact("healthy_for_pharmacy");
  }, "doctor.canton_healthy_only", cc.source]);
  for (const [applies, key, source] of gates) {
    if (applies()) return [c.reason(key, source), c.reason("doctor.national_2027", "NAT2027_R5")];
  }
  return [];
}

// G02–G05 of the BAG commentary: covered only with a doctor's order. Under-16 is NOT
// in this set (ALL-I02): below 16 OKP pays nothing in the pharmacy, so the answer is "no".
const NATIONAL_ORDER = new Set([
  "doctor.unknown_status_no_record",
  "doctor.pregnant",
  "doctor.immunodeficient",
  "doctor.dt_basic_catch_up",
  "doctor.post_exposure",
]);

// ---------------------------------------------------------------- pharmacy permission

export function pharmacy(c: Ctx, rec: Rec, warnings: Reason[]): Verdict["pharmacy"] {
  const canton = c.input.pharmacy_canton;
  const key = c.vaccine().cantonal_key as string;
  const row = c.rulebook.cantonal.rules.find((r) => r.canton === canton && r.vaccine === key);
  const cc = c.rulebook.canton_conditions[canton];
  if (!row || !cc) throw new OpenItem("check.canton_unknown", null, { canton });

  const sources = [`CANTON_${canton}_${key.toUpperCase()}`, cc.source, "KOMM_2.1_CANTONS"];
  let permission: Permission = row.permission;
  let conditions_key: string | null = null;

  if (row.permission === "follow_up_only") {
    // GR / VD: first dose by a doctor, follow-up doses in the pharmacy.
    // A prior vaccine date does not prove that a doctor established the first-dose eligibility.
    permission = "follow_up_only";
    conditions_key = "pharmacy.first_dose_by_doctor";
  }
  if ((permission === "allowed" || permission === "follow_up_only") && row.min_age !== null && c.age() < row.min_age) {
    permission = "below_min_age";
    conditions_key = "pharmacy.below_min_age";
  }
  if (c.target === "dt") {
    // A dTpa row cannot establish permission, a minimum age, or absence for plain dT.
    permission = "not_confirmed";
    conditions_key = "pharmacy.dt_formulation_review";
    sources.push("IMPFPLAN_T1_FN13_NO_DT");
  }
  if (rec.due && row.vaccine === "dtpa" && row.permission !== "not_in_cantonal_list") {
    if (row.dtpa_ipv_permission === "excluded") {
      warnings.push(c.reason("warn.no_ipv_combination_in_canton", sources[0], { canton }));
    } else if (row.dtpa_ipv_permission === undefined) {
      warnings.push(c.reason("warn.ipv_formulation_review", sources[0], { canton }));
    }
  }

  const status = row.status ?? "";
  const confidence = /pharmaSuisse only|cantonal text is general/.test(status)
    ? "single_source"
    : /older cantonal text/.test(status)
      ? "outdated_source"
      : "confirmed";
  if (confidence !== "confirmed") warnings.push(c.reason(`warn.canton_${confidence}`, sources[0], { canton }));
  for (const w of cc.warnings) warnings.push(c.reason(w, cc.source, { canton }));

  return { canton, permission, min_age: c.target === "dt" ? null : row.min_age, conditions_key, confidence, sources };
}

// ---------------------------------------------------------------- insurance (OKP, from 2027-01-01)

interface Ins {
  covered: Coverage;
  reason: Text;
  sources: string[];
}

const yes = (key: string, ...sources: string[]): Ins => ({ covered: "yes", reason: { key }, sources });
const no = (key: string, ...sources: string[]): Ins => ({ covered: "no", reason: { key }, sources });
const unknown = (key: string, ...sources: string[]): Ins => ({ covered: "unknown", reason: { key }, sources });

function baseCoverage(c: Ctx, rec: Rec): Ins {
  const src = (name: string) => c.ins(name).source!;
  const age = c.age();
  if (rec.indication === "none") return no("ins.not_indicated");
  switch (c.target) {
    case "influenza":
      if (rec.indication === "age") return yes("ins.influenza_age", src("from_age"));
      if (rec.indication === "risk") return yes("ins.influenza_risk", src("risk"));
      return no("ins.influenza_contact_only", src("risk"));
    case "covid_19":
      return rec.indication === "age" ? yes("ins.covid_age", src("from_age")) : yes("ins.covid_risk", src("risk"));
    case "tbe":
      return yes("ins.tbe", src("from_age"), src("schedule"));
    case "herpes_zoster":
      if (age >= c.ins<number>("from_age").value) return yes("ins.zoster_age_product_limited", src("from_age"), src("product"));
      return unknown("ins.zoster_check_klv_4_17", src("from_age"));
    case "dt":
      if (rec.basic_catch_up) return { covered: "medical_order_needed", reason: { key: "ins.dt_catch_up" }, sources: [src("catch_up"), "NAT2027_R5"] };
      if (age >= 65) return yes("ins.dt_booster", src("65_plus"));
      if (age >= 25) return yes("ins.dt_booster", src("25_64"));
      return yes("ins.dt_booster", src("16_24"));
    case "pertussis":
      return rec.indication === "age" ? yes("ins.pertussis_25", src("at_25")) : no("ins.pertussis_indirect_protection", src("indirect"));
    case "pneumococcal": {
      if (rec.indication === "risk") {
        return age >= c.ins<number>("risk_from_age").value ? yes("ins.pcv_risk", src("risk_from_age")) : no("ins.pcv_risk_under_18", src("risk_from_age"));
      }
      // OPEN-11: top-up after PCV13/15 is only listed for doses given 2023-2025.
      const earlier = c.dosesOf(["pneumo_pcv13", "pneumo_pcv15"]);
      if (earlier.length) return unknown("ins.pcv_top_up_check", src("top_up_before_2023"));
      return yes("ins.pcv_age_once_conjugate", src("from_age"));
    }
    case "men_acwy":
    case "men_b": {
      const [from, to] = c.ins<number[]>("ages").value;
      return age >= from && age <= to ? yes("ins.men_teen", src("ages")) : no("ins.men_not_listed", src("ages"));
    }
    case "rsv":
      return no("ins.rsv_not_reimbursed", src("non_pregnant"), src("bulletin"));
  }
}

export function insurance(c: Ctx, rec: Rec, doctor: Reason[]): Verdict["insurance"] {
  const as_of = c.rulebook.insurance_as_of;
  if (c.today < as_of) {
    // Not billable through OKP yet. Still compute what the rules say from as_of, so the
    // pharmacist sees the coming answer instead of a bare "verify coverage".
    // The preview is optional: a rulebook without the 2027 parameters must not break today's answer
    // (from as_of on, a missing parameter still throws).
    let upcoming: Ins | undefined;
    try {
      upcoming = coverage(c.on(as_of), rec, doctor);
      for (const s of upcoming.sources) c.used.add(s);
    } catch {
      upcoming = undefined;
    }
    const now = { as_of, covered: "unknown" as const, reason: { key: "ins.rules_not_yet_effective", params: { as_of } }, sources: [] };
    return upcoming ? { ...now, upcoming } : now;
  }
  const ins = coverage(c, rec, doctor);
  for (const s of ins.sources) c.used.add(s);
  return { as_of, covered: ins.covered, reason: ins.reason, sources: ins.sources };
}

function coverage(c: Ctx, rec: Rec, doctor: Reason[]): Ins {
  let ins: Ins;
  if (c.age() < 16) {
    // OKP covers pharmacy vaccinations only from 16 (ALL-I02, KOMM_2.1_AGE16). A medical
    // order does not extend pharmacy billing below 16, so this is "no", never
    // "medical_order_needed". The vaccination itself happens at the doctor's (doctor.under_16).
    ins = no("ins.under_16", "KOMM_2.1_AGE16");
  } else if (rec.status === "information_missing") {
    ins = { covered: "medical_order_needed", reason: { key: "ins.medical_order_unknown_status" }, sources: ["NAT2027_R5"] };
  } else {
    ins = baseCoverage(c, rec);
    if (ins.covered === "yes") {
      const order = doctor.find((r) => NATIONAL_ORDER.has(r.key));
      if (order) ins = { covered: "medical_order_needed", reason: { key: "ins.medical_order", params: { because: order.key } }, sources: [...ins.sources, "NAT2027_R5"] };
      // Work or travel indication: only asked when a dose would be given now and would otherwise be paid.

    }
  }
  // An exclusion is independent of a prescription requirement, including unknown-history cases.
  if (rec.due && (ins.covered === "yes" || ins.covered === "medical_order_needed") && c.fact("work_or_travel")) {
    ins = no("ins.work_or_travel", "KLV_2_WORK_TRAVEL", ...ins.sources);
  }
  return ins;
}
