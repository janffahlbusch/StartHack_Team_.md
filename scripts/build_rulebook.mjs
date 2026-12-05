// Build the rulebook: one versioned JSON document with every rule parameter, the cantonal table and
// all sources. It is NOT stored in the repo: it is published to Supabase (scripts/rulebook_sql.mjs → SQL editor)
// and the app loads it from there. Tests build it in memory from the same files.
//
// Usage:  node scripts/build_rulebook.mjs        → writes build/rulebook.json (git-ignored)
//
// Inputs: rules/vaccines/*.json, rules/canton_conditions.json, rules/cantonal.json, rules/sources.json,
// and for the vaccine info block: rules/vaccine_info/*.json (hand-written texts, DE + FR),
// rules/vaccine_products.json and rules/vaccine_info_sources.json (both from scripts/build_vaccine_info.py).
// Fails if a rule cites a source id that does not exist, a canton lacks a row for a vaccine, or an info
// text key is missing in DE or FR.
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

/** "info.tbe.how" → { info: { tbe: { how } } }, the nested shape use-intl expects. */
function nest(flat, lang, errors) {
  const out = {};
  for (const [key, texts] of Object.entries(flat)) {
    const parts = key.split(".");
    let node = out;
    for (const part of parts.slice(0, -1)) {
      if (typeof node[part] === "string") { errors.push(`message key clash: ${key}`); break; }
      node = node[part] ??= {};
    }
    const leaf = parts.at(-1);
    if (node[leaf] !== undefined) errors.push(`message key clash: ${key}`);
    node[leaf] = texts[lang];
  }
  return out;
}

/** Info block per target: texts are message keys, every block cites sources, products come from Swissmedic. */
export function buildVaccineInfo(targets) {
  const dir = new URL("rules/vaccine_info/", ROOT);
  const files = readdirSync(dir).filter((f) => f.endsWith(".json")).sort().map((f) => load(`rules/vaccine_info/${f}`));
  const catalog = load("rules/vaccine_products.json");
  const errors = [];
  const flat = {};
  for (const f of files) {
    for (const [key, texts] of Object.entries(f.messages ?? {})) {
      if (flat[key] && JSON.stringify(flat[key]) !== JSON.stringify(texts)) errors.push(`message defined twice with different text: ${key}`);
      flat[key] = texts;
    }
  }
  const info = {};
  for (const f of files.filter((f) => f.target !== "_common")) {
    if (!targets.includes(f.target)) { errors.push(`vaccine_info for unknown target: ${f.target}`); continue; }
    const products = catalog.products[f.target] ?? [];
    const dated = products.filter((p) => p.first_authorised).sort((a, b) => a.first_authorised.localeCompare(b.first_authorised));
    const earliest = dated[0] ? { date: dated[0].first_authorised, source: dated[0].source } : null;
    const block = (b, params) => ({ key: b.key, ...(params ? { params } : {}), sources: b.sources });
    info[f.target] = {
      disease: block(f.disease),
      vaccine_type: [...new Set(products.map((p) => p.vaccine_type))].sort(),
      how_it_works: block(f.how_it_works),
      side_effects: {
        common: f.side_effects.common.map((key) => ({ key })),
        rare: f.side_effects.rare.map((key) => ({ key })),
        note: f.side_effects.note ? { key: f.side_effects.note } : null,
        sources: f.side_effects.sources,
      },
      history: { ...block(f.history, earliest ? { year: Number(earliest.date.slice(0, 4)) } : undefined), earliest_authorisation_ch: earliest },
      products,
      products_note: { key: "info.products_note", params: { date: catalog.as_of } },
      products_remark: f.products_remark ? block(f.products_remark) : null,
    };
  }
  for (const t of targets) if (!info[t]) errors.push(`no vaccine_info for ${t}`);
  const used = new Set();
  JSON.stringify(info, (k, v) => { if (k === "key" && typeof v === "string") used.add(v); return v; });
  for (const key of used) {
    if (!flat[key]) errors.push(`missing message: ${key}`);
    else for (const lang of ["de", "fr"]) if (!flat[key][lang]?.trim()) errors.push(`missing ${lang} text: ${key}`);
  }
  for (const key of Object.keys(flat)) if (!used.has(key)) errors.push(`unused message: ${key}`);
  const messages = { de: nest(flat, "de", errors), fr: nest(flat, "fr", errors) };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(catalog.as_of ?? "")) errors.push("products: no as_of date");
  return { info, messages, errors };
}

export function buildRulebook() {
  const dir = new URL("rules/vaccines/", ROOT);
  const vaccines = Object.fromEntries(
    readdirSync(dir).filter((f) => f.endsWith(".json")).sort().map((f) => [f.replace(/\.json$/, ""), load(`rules/vaccines/${f}`)]),
  );
  const cantonConditions = load("rules/canton_conditions.json");
  const cantonal = load("rules/cantonal.json");
  const sources = [...load("rules/sources.json"), ...load("rules/vaccine_info_sources.json")];
  const { info, messages, errors: infoErrors } = buildVaccineInfo(Object.keys(vaccines));

  const ids = new Set(sources.map((s) => s.id));
  const used = walkSources([vaccines, cantonConditions, info], new Set());
  JSON.stringify(info, (k, v) => { if (k === "sources" && Array.isArray(v)) v.forEach((id) => used.add(id)); return v; });
  const errors = [...infoErrors, ...[...used].filter((s) => !ids.has(s)).sort().map((s) => `unknown source id: ${s}`)];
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
    vaccine_info: info,
    messages,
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
