// Build the rulebook: one versioned JSON document with every rule parameter, the cantonal table and
// all sources. It is NOT stored in the repo: it is published to Supabase (scripts/rulebook_sql.mjs → SQL editor)
// and the app loads it from there. Tests build it in memory from the same files.
//
// Usage:  node scripts/build_rulebook.mjs        → writes build/rulebook.json (git-ignored)
//
// Inputs: rules/vaccines/*.json, rules/canton_conditions.json, rules/cantonal.json, rules/sources.json.
// Fails if a rule cites a source id that does not exist or a canton lacks a row for a vaccine.
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { validateRulebook } from "../src/engine/validate-rulebook.mjs";

const ROOT = new URL("../", import.meta.url);
export const SCHEMA_VERSION = 1;

const load = (rel) => JSON.parse(readFileSync(new URL(rel, ROOT), "utf8"));

function walkSources(node, found) {
  if (Array.isArray(node)) node.forEach((v) => walkSources(v, found));
  else if (node && typeof node === "object") {
    if (typeof node.source === "string") found.add(node.source);
    Object.values(node).forEach((v) => walkSources(v, found));
  }
  return found;
}

/** Stable JSON (sorted keys) so the version hash only changes when the content changes. */
function stable(x) {
  if (Array.isArray(x)) return `[${x.map(stable).join(",")}]`;
  if (x && typeof x === "object") {
    return `{${Object.keys(x).sort().map((k) => `${JSON.stringify(k)}:${stable(x[k])}`).join(",")}}`;
  }
  return JSON.stringify(x);
}

export function buildRulebook() {
  const dir = new URL("rules/vaccines/", ROOT);
  const vaccines = Object.fromEntries(
    readdirSync(dir).filter((f) => f.endsWith(".json")).sort().map((f) => [f.replace(/\.json$/, ""), load(`rules/vaccines/${f}`)]),
  );
  const cantonConditions = load("rules/canton_conditions.json");
  const cantonal = load("rules/cantonal.json");
  const sources = load("rules/sources.json");

  const ids = new Set(sources.map((s) => s.id));
  const used = walkSources([vaccines, cantonConditions], new Set());
  const errors = [...used].filter((s) => !ids.has(s)).sort().map((s) => `unknown source id: ${s}`);
  const rows = new Set(cantonal.rules.map((r) => `${r.canton}|${r.vaccine}`));
  for (const v of Object.values(vaccines)) {
    for (const c of Object.keys(cantonal.cantons)) if (!rows.has(`${c}|${v.cantonal_key}`)) errors.push(`no cantonal row for ${c} ${v.cantonal_key}`);
  }
  if (errors.length) throw new Error(errors.join("\n"));

  const content = {
    schema_version: SCHEMA_VERSION,
    frozen: cantonal.frozen,
    insurance_as_of: "2027-01-01",
    vaccines,
    canton_conditions: cantonConditions.cantons,
    cantonal: { cantons: cantonal.cantons, rules: cantonal.rules },
    sources,
  };
  const digest = createHash("sha256").update(stable(content), "utf8").digest("hex");
  const result = { ...content, version: `${cantonal.frozen}+${digest.slice(0, 10)}` };
  const validation = validateRulebook(result);
  if (validation.length) throw new Error(validation.join("\n"));
  return result;
}

export function rulebookText(rulebook = buildRulebook()) {
  return JSON.stringify(rulebook) + "\n";
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const rulebook = buildRulebook();
  const text = rulebookText(rulebook);
  mkdirSync(new URL("build/", ROOT), { recursive: true });
  writeFileSync(new URL("build/rulebook.json", ROOT), text);
  const sha = createHash("sha256").update(text, "utf8").digest("hex");
  console.log(`wrote build/rulebook.json version ${rulebook.version} sha256 ${sha} (${text.length} bytes)`);
}
