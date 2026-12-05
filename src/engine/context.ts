// Evaluation context: tri-state facts, doses and rule parameters for one vaccine line.
// A fact that is unknown (null / undefined) is never treated as false: reading it throws `Need`,
// and the engine either proves the answer does not depend on it or asks a follow-up question.
import { ageOn, type ISODate } from "./dates";
import type { Param, Rulebook } from "./rulebook";
import type { CalculationStep, CounterInput, Indications, Reason, RiskCondition, Target, Text, VaccineKey } from "./types";

export type FactKey =
  | "pregnant"
  | "immunodeficient"
  | "healthy_for_pharmacy"
  | "autoimmune"
  | "contraindication"
  | "post_exposure"
  | "tbe_series_verified"
  | "tbe_exposure"
  | "work_or_travel"
  | "history_known"
  | `risk:${RiskCondition}`
  | `ind:${keyof Indications}`
  | "birth_date"
  | "covid_infection";

/** Facts with a yes/no answer: the engine can try both answers and skip the question if both agree. */
export function isBranchable(f: FactKey): boolean {
  return f !== "birth_date" && f !== "covid_infection";
}

/** Thrown when a rule needs a fact that is still unknown. */
export class Need extends Error {
  constructor(public fact: FactKey) {
    super(`need ${fact}`);
  }
}

/** Thrown when the rules or sources do not answer the question: the engine says "I don't know". */
export class OpenItem extends Error {
  constructor(public key: string, public source: string | null, public params: Text["params"] = {}) {
    super(`open ${key}`);
  }
}

/** Thrown when there is no vaccination record at all (history_known = false). */
export class NoRecord extends Error {}

export interface Dose {
  entry_id: string;
  vaccine: VaccineKey;
  date: ISODate;
  self_reported?: boolean; // "lt. Pat", "dichiarato": named in the booklet but not documented
}

export class Ctx {
  readonly calculation: CalculationStep[] = [];
  readonly used = new Set<string>();

  constructor(
    readonly input: CounterInput,
    readonly rulebook: Rulebook,
    readonly target: Target,
    readonly today: ISODate,
    private readonly doses: Dose[],
    private readonly overrides: ReadonlyMap<FactKey, boolean> = new Map(),
  ) {}

  with(fact: FactKey, value: boolean): Ctx {
    const o = new Map(this.overrides);
    o.set(fact, value);
    return new Ctx(this.input, this.rulebook, this.target, this.today, this.doses, o);
  }

  /** Rule parameter of this vaccine line, e.g. p("booster_interval_years"). Records its source. */
  p<T = number>(name: string, target: Target = this.target): T {
    const param = this.rulebook.vaccines[target]?.[name] as Param<T> | undefined;
    if (!param || !("value" in param)) throw new Error(`rule parameter missing: ${target}.${name}`);
    if (param.source) this.used.add(param.source);
    return param.value;
  }

  /** Source id of a rule parameter (for calculation steps and reasons). */
  src(name: string, target: Target = this.target): string | null {
    const param = this.rulebook.vaccines[target]?.[name] as Param | undefined;
    return param?.source ?? null;
  }

  ins<T = unknown>(name: string): Param<T> {
    const param = this.rulebook.vaccines[this.target]?.insurance?.[name] as Param<T> | undefined;
    if (!param) throw new Error(`insurance parameter missing: ${this.target}.${name}`);
    return param;
  }

  vaccine(): Record<string, unknown> {
    return this.rulebook.vaccines[this.target];
  }

  fact(f: FactKey): boolean {
    if (this.overrides.has(f)) return this.overrides.get(f)!;
    const c = this.input.conditions;
    let v: boolean | null | undefined;
    if (f === "pregnant") v = c.pregnant;
    else if (f === "immunodeficient") v = c.immunodeficient;
    else if (f === "healthy_for_pharmacy") v = c.healthy_for_pharmacy;
    else if (f === "autoimmune") v = c.autoimmune;
    else if (f === "contraindication") v = c.contraindication_or_allergy_noted;
    else if (f === "post_exposure") v = c.post_exposure;
    else if (f === "tbe_series_verified") v = c.tbe_series_verified;
    else if (f === "tbe_exposure") v = c.tbe_exposure;
    else if (f === "work_or_travel") v = c.work_or_travel;
    else if (f === "history_known") v = this.input.history_known;
    else if (f.startsWith("risk:")) v = c.risk_conditions === null ? null : c.risk_conditions.includes(f.slice(5) as RiskCondition);
    else if (f.startsWith("ind:")) v = c.indications?.[f.slice(4) as keyof Indications];
    if (v === null || v === undefined) throw new Need(f);
    return v;
  }

  anyRisk(list: RiskCondition[]): boolean {
    // Ask about each item; stops at the first yes.
    for (const r of list) if (this.fact(`risk:${r}`)) return true;
    return false;
  }

  birthDate(): ISODate {
    const b = this.input.birth_date;
    if (!b) throw new Need("birth_date");
    return b;
  }

  age(): number {
    if (this.input.birth_date) return ageOn(this.input.birth_date, this.today);
    if (this.input.age !== null && this.input.age !== undefined) return this.input.age;
    throw new Need("birth_date");
  }

  ageAt(date: ISODate): number {
    return ageOn(this.birthDate(), date);
  }

  /** Documented doses of the given vaccine kinds, oldest first. Throws when there is no record at all. */
  dosesOf(kinds: readonly VaccineKey[]): Dose[] {
    return this.allDosesOf(kinds).filter((d) => !d.self_reported);
  }

  /** Doses only declared by the person ("lt. Pat"), never counted as documented doses. */
  selfReportedOf(kinds: readonly VaccineKey[]): Dose[] {
    return this.allDosesOf(kinds).filter((d) => d.self_reported);
  }

  private allDosesOf(kinds: readonly VaccineKey[]): Dose[] {
    if (!this.fact("history_known")) throw new NoRecord();
    return this.doses.filter((d) => kinds.includes(d.vaccine)).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  }

  step(key: string, params: Text["params"], source: string | null): void {
    this.calculation.push({ key, params, source });
    if (source) this.used.add(source);
  }

  reason(key: string, source: string | null, params?: Text["params"]): Reason {
    if (source) this.used.add(source);
    return params ? { key, params, source } : { key, source };
  }
}
