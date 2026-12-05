// Shared by the browser loader and build pipeline. Contains schema only, never rule values.
import shapes from './contracts/vaccine-shapes.json' with { type: 'json' };
import requiredSources from './contracts/engine-sources.json' with { type: 'json' };
export const ENGINE_CONTRACT = 1;
const CANTONS = 'AG AI AR BE BL BS FR GE GL GR JU LU NE NW OW SG SH SO SZ TG TI UR VD VS ZG ZH'.split(' ');
const KINDS = 'influenza covid_19 tbe herpes_zoster herpes_zoster_live tetanus dt dt_ipv dtpa dtpa_ipv pneumo_pcv13 pneumo_pcv15 pneumo_pcv20 pneumo_pcv21 pneumo_ppv23 men_acwy men_b rsv'.split(' ');
const obj = x => !!x && typeof x === 'object' && !Array.isArray(x);
const str = x => typeof x === 'string' && x.trim().length > 0;
const date = x => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x) && !Number.isNaN(Date.parse(x)) && new Date(x).toISOString().slice(0,10) === x;
function matches(x, schema) {
  if(schema === 'null') return x === null;
  if(schema === 'number') return Number.isInteger(x) && x >= 0 && x <= 1000;
  if(typeof schema === 'string') return typeof x === schema;
  if(Array.isArray(schema)) return Array.isArray(x) && x.length === schema.length && schema.every((s,i) => matches(x[i],s));
  return obj(x) && Object.entries(schema).every(([k,s]) => k === 'source' && 'value' in schema
    ? (x[k] === null || typeof x[k] === 'string') : matches(x[k],s));
}
export function validateRulebook(r) {
  const errors = [];
  if(!obj(r)) return ['rulebook'];
  if(r.schema_version !== 1 || (r.engine_contract !== undefined && r.engine_contract !== ENGINE_CONTRACT)) errors.push('compatibility');
  if(!date(r.frozen) || !date(r.insurance_as_of) || typeof r.version !== 'string' || !new RegExp('^'+r.frozen+'\\+[0-9a-f]{10}$').test(r.version)) errors.push('version/dates');
  const sources = Array.isArray(r.sources) ? r.sources : [];
  const ids = new Set();
  for(const s of sources) {
    if(!obj(s) || !['id','doc_id','document','publisher','version','date','file','section','quote'].every(k => str(s[k])) || ids.has(s.id)) { errors.push('source'); continue; }
    ids.add(s.id);
    const loc = s.locator;
    if(!obj(loc) || !(Number.isInteger(loc.pdf_page) && loc.pdf_page > 0 || str(loc.file) && str(loc.sheet) && Number.isInteger(loc.row) && loc.row > 0
      || typeof loc.url === 'string' && /^https?:\/\//.test(loc.url) && date(loc.retrieved))) errors.push('source locator');
    if(s.url !== null && !(typeof s.url === 'string' && /^https?:\/\//.test(s.url))) errors.push('source url');
  }
  for(const id of requiredSources) if(!ids.has(id)) errors.push(`engine source: ${id}`);
  function parameters(x, path) {
    if(!obj(x)) return;
    if('value' in x) {
      if(!(str(x.source) && ids.has(x.source)) && !(x.source === null && str(x.open))) errors.push(`citation: ${path}`);
      if(typeof x.value === 'number' && x.value === 0 && /doses|interval|every/.test(path)) errors.push(`zero: ${path}`);
      return;
    }
    for(const [k,v] of Object.entries(x)) parameters(v,`${path}.${k}`);
  }
  for(const [target, schema] of Object.entries(shapes)) {
    const v = r.vaccines?.[target];
    if(!matches(v,schema) || v?.target !== target) { errors.push(`vaccine: ${target}`); continue; }
    for(const k of ['entry_vaccines','tetanus_entry_vaccines','live_entry_vaccines']) if(v[k] && !v[k].every(x=>KINDS.includes(x))) errors.push(`vaccine keys: ${target}`);
    parameters(v,target);
    for(const [name,p] of Object.entries(v)) {
      if(!obj(p)) continue;
      if(/ages$/.test(name) && Array.isArray(p.value) && p.value[0]>p.value[1]) errors.push(`age order: ${target}.${name}`);
      if(name==='in_season_months' && !p.value.every(m=>m>=1 && m<=12)) errors.push(`season: ${target}`);
      if(name==='season_start_month_day' && !date(`2024-${p.value}`)) errors.push(`season date: ${target}`);
      if(name==='dose_offsets_months_from_first' && (p.value[0]!==0 || p.value.some((n,i,a)=>i>0 && n<=a[i-1]))) errors.push(`offsets: ${target}`);
      if(name==='basic_doses_by_age_at_first_dose' && (p.value.some((x,i,a)=>x.doses<1 || (i>0 && x.first_dose_before_age<=a[i-1].first_dose_before_age)) || p.value.at(-1).first_dose_before_age<=130)) errors.push('age schedule coverage');
    }
  }
  if(!obj(r.vaccines) || Object.keys(r.vaccines).length!==Object.keys(shapes).length) errors.push('targets');
  const rows = Array.isArray(r.cantonal?.rules) ? r.cantonal.rules : [];
  const pairs = new Set();
  for(const row of rows) {
    if(!obj(row)) { errors.push('cantonal row'); continue; }
    const key = `${row.canton}|${row.vaccine}`;
    if(pairs.has(key) || !CANTONS.includes(row.canton) || !['allowed','not_in_cantonal_list','follow_up_only'].includes(row.permission) || !(row.min_age === null || Number.isInteger(row.min_age) && row.min_age>=0 && row.min_age<=130)) errors.push(`cantonal row: ${key}`);
    if(row.dtpa_ipv_permission !== undefined && (row.vaccine !== 'dtpa' || !['listed','excluded'].includes(row.dtpa_ipv_permission))) errors.push(`cantonal dTpa-IPV permission: ${key}`);
    pairs.add(key);
    if(!ids.has(`CANTON_${row.canton}_${String(row.vaccine).toUpperCase()}`)) errors.push(`cantonal citation: ${key}`);
    for(const k of ['note','status','url','source','source_date','prescription']) if(row[k] !== null && typeof row[k] !== 'string') errors.push(`cantonal ${k}`);
  }
  for(const c of CANTONS) {
    const cc=r.canton_conditions?.[c];
    if(!obj(r.cantonal?.cantons?.[c]) || !str(r.cantonal.cantons[c].name)) errors.push(`canton: ${c}`);
    if(!obj(cc) || typeof cc.healthy_only!=='boolean' || !Array.isArray(cc.excludes) || !cc.excludes.every(x=>typeof x==='string') || !Array.isArray(cc.warnings) || !cc.warnings.every(str) || !ids.has(cc.source)) errors.push(`canton conditions: ${c}`);
    for(const v of Object.values(r.vaccines ?? {})) if(!pairs.has(`${c}|${v?.cantonal_key}`)) errors.push(`missing row: ${c}`);
  }
  if(r.vaccine_info !== undefined) errors.push(...vaccineInfoErrors(r, ids));
  return errors;
}

// Vaccine info is optional (older rulebooks have none). When present it must cover every target,
// cite existing sources, have every text key in DE and FR, and list products neutrally.
const INFO_TYPES = 'inactivated_whole_virus inactivated_split_or_subunit mrna subunit_adjuvanted toxoid toxoid_combination polysaccharide conjugate protein protein_adjuvanted live_attenuated'.split(' ');
const FORBIDDEN_PRODUCT_KEYS = ['recommended','preferred','rank','ranking','rating','score','efficacy','price','best','sponsored'];
function vaccineInfoErrors(r, ids) {
  const errors = [];
  if(!obj(r.vaccine_info)) return ['vaccine_info'];
  const lookup = (lang, key) => key.split('.').reduce((n,k) => obj(n) ? n[k] : undefined, r.messages?.[lang]);
  const text = (t, path) => {
    if(!obj(t) || !str(t.key)) { errors.push(`info text: ${path}`); return; }
    for(const lang of ['de','fr']) if(!str(lookup(lang, t.key))) errors.push(`info message ${lang}: ${t.key}`);
  };
  const cited = (list, path) => { if(!Array.isArray(list) || !list.length || !list.every(id => ids.has(id))) errors.push(`info sources: ${path}`); };
  for(const target of Object.keys(shapes)) {
    const v = r.vaccine_info[target];
    if(!obj(v)) { errors.push(`info: ${target}`); continue; }
    for(const k of ['disease','how_it_works','history']) { text(v[k], `${target}.${k}`); cited(v[k]?.sources, `${target}.${k}`); }
    const se = v.side_effects;
    if(!obj(se) || !Array.isArray(se.common) || !Array.isArray(se.rare)) { errors.push(`info side effects: ${target}`); continue; }
    [...se.common, ...se.rare].forEach((t,i) => text(t, `${target}.side_effects.${i}`));
    if(se.note !== null) text(se.note, `${target}.side_effects.note`);
    cited(se.sources, `${target}.side_effects`);
    if(!Array.isArray(v.vaccine_type) || !v.vaccine_type.every(t => INFO_TYPES.includes(t))) errors.push(`info vaccine_type: ${target}`);
    text(v.products_note, `${target}.products_note`);
    if(v.products_remark !== null) { text(v.products_remark, `${target}.products_remark`); cited(v.products_remark?.sources, `${target}.products_remark`); }
    if(!Array.isArray(v.products) || !v.products.length) { errors.push(`info products: ${target}`); continue; }
    const names = v.products.map(p => p?.name);
    const sorted = [...names].sort((a,b) => a.localeCompare(b, 'de', { sensitivity: 'base' }));
    if(names.some((n,i) => n !== sorted[i])) errors.push(`info products not alphabetical: ${target}`);
    for(const p of v.products) {
      if(!obj(p) || !str(p.name) || !str(p.holder) || !str(p.atc) || !INFO_TYPES.includes(p.vaccine_type) || !ids.has(p.source)) errors.push(`info product: ${target}`);
      if(obj(p) && Object.keys(p).some(k => FORBIDDEN_PRODUCT_KEYS.includes(k))) errors.push(`info product rating field: ${target}`);
    }
  }
  return errors;
}
