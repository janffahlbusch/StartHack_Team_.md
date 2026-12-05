// English display labels for engine message keys. The engine returns language-neutral keys;
// keys without a label are shown humanized, so gaps stay visible instead of hidden.
import type { Text } from "../engine/types";

const LABELS: Record<string, string> = {
  "status.up_to_date": "Up to date",
  "status.booster_due": "Booster due",
  "status.catch_up_needed": "Catch-up needed",
  "status.information_missing": "Information missing",
  "status.no_record": "No vaccination record",

  "permission.allowed": "Allowed in pharmacy",
  "permission.follow_up_only": "Follow-up doses only (first dose by a doctor)",
  "permission.not_in_cantonal_list": "Not in cantonal list",
  "permission.below_min_age": "Below cantonal minimum age",
  "permission.not_confirmed": "Not confirmed by sources",

  "coverage.yes": "Covered (OKP)",
  "coverage.no": "Not covered",
  "coverage.medical_order_needed": "Covered with medical order",
  "coverage.unknown": "Coverage unknown",

  "ask.pregnant": "Is the person pregnant?",
  "ask.immunodeficient": "Is the person immunodeficient (disease or therapy)?",
  "ask.healthy_for_pharmacy": "Does the person meet the canton's general health conditions for pharmacy vaccination?",
  "ask.autoimmune": "Does the person have an autoimmune disease?",
  "ask.contraindication": "Any contraindication or allergy noted (e.g. anaphylaxis to a vaccine component)?",
  "ask.post_exposure": "Is this a post-exposure vaccination?",
  "ask.tbe_series_verified": "Have you verified the documented TBE series against the product schedule?",
  "ask.tbe_exposure": "Does the person live in or visit a TBE risk area (all of CH except TI)?",
  "ask.work_or_travel": "Is the vaccination for work or travel?",
  "ask.history_known": "Is there any vaccination record (booklet or other)?",
  "ask.birth_date": "What is the date of birth?",
  "ask.covid_infection": "Date of the last confirmed SARS-CoV-2 infection?",
  "ask.ind.influenza_risk": "Does the person belong to an influenza risk group (Impfplan 3.1e)?",
  "ask.ind.covid_risk": "Does the person belong to a COVID-19 risk group (Impfplan 3.1k)?",
  "ask.ind.pneumo_risk": "Does the person have a pneumococcal risk condition (Impfplan 3.1h)?",
  "ask.ind.rsv_high_risk": "Is the person at high RSV risk (RSV bulletin, age 65–74)?",
  "ask.ind.rsv_very_high_risk": "Is the person at very high RSV risk (RSV bulletin, age 18–64)?",
  "ask.ind.men_risk": "Medical risk or exposure for meningococcal disease (Impfplan 3.1f)?",
};

export const RISK_LABELS: Record<string, string> = {
  heart: "Heart disease",
  lung: "Lung disease",
  metabolic: "Metabolic disease (e.g. diabetes)",
  kidney: "Kidney disease",
  liver: "Liver disease",
  spleen: "Asplenia / spleen dysfunction",
  neuro_muscular: "Neurological or neuromuscular disease",
  cancer_or_transplant: "Cancer or transplant",
  nursing_home: "Lives in a nursing home",
  infant_contact: "Regular contact with infants under 6 months",
  risk_person_contact: "Regular contact with persons at flu risk",
  health_worker: "Health worker",
};

export const TARGET_LABELS: Record<string, string> = {
  influenza: "Influenza",
  covid_19: "COVID-19",
  tbe: "TBE (FSME)",
  herpes_zoster: "Herpes zoster",
  dt: "Diphtheria-tetanus",
  pertussis: "Pertussis",
  pneumococcal: "Pneumococcal",
  men_acwy: "Meningococcal ACWY",
  men_b: "Meningococcal B",
  rsv: "RSV",
};

for (const [k, name] of Object.entries(RISK_LABELS)) LABELS[`ask.risk.${k}`] = `Risk checklist: ${name}?`;

function humanize(key: string): string {
  const tail = key.split(".").slice(1).join(" ").replace(/_/g, " ");
  return tail ? tail.charAt(0).toUpperCase() + tail.slice(1) : key;
}

export function label(key: string): string {
  return LABELS[key] ?? humanize(key);
}

export function text(t: Text): string {
  const params = Object.entries(t.params ?? {});
  if (!params.length) return label(t.key);
  const shown = params.map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : v}`).join("; ");
  return `${label(t.key)} (${shown})`;
}
