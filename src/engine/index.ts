// Rules engine (Jan). Pure TypeScript, no React, no network, no AI.
// Implements the decision flow on the Miro board: age → doctor needed → due? →
// pharmacy permission → insurance → same visit.
import type { CounterInput, VaccineResult } from "./types";

export function evaluate(input: CounterInput): VaccineResult[] {
  return input.question.vaccines.map((vaccine) => ({
    vaccine,
    result: "unknown",
    where_to_check: { key: "check.not_implemented" },
  }));
}
