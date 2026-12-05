// Publish without any key: write build/publish_rulebook.sql to paste into the Supabase SQL editor
// (you are already logged in there). The database stays public read-only; only the dashboard can write.
//
// Usage:  npm run rules:sql   (runs all tests, builds the rulebook, writes the SQL, copies it to the clipboard on macOS)
//
// The SQL is safe to run more than once: the read grant is idempotent and an already published
// version is skipped. The rulebook text is stored byte for byte (dollar quoting), and its sha256 is
// checked inside the database before the insert, so a truncated paste fails instead of storing bad rules.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { buildRulebook, rulebookText } from "./build_rulebook.mjs";

const rulebook = buildRulebook();
const text = rulebookText(rulebook);
const sha256 = createHash("sha256").update(text, "utf8").digest("hex");

const tag = "$rulebook_" + sha256.slice(0, 8) + "$";
if (text.includes(tag)) throw new Error("dollar-quote tag occurs in the rulebook text");

const sql = `-- Vaccine Navigator: publish rulebook ${rulebook.version}
-- Paste into https://supabase.com/dashboard/project/gyilmoegqsalwvhyxmug/sql/new and click Run.
-- Safe to run again: the grant is idempotent and an existing version is skipped.

grant select on public.rulebooks to anon, authenticated;

do ${"$do$"}
declare
  v_content text := ${tag}${text}${tag};
begin
  if encode(sha256(convert_to(v_content, 'UTF8')), 'hex') <> '${sha256}' then
    raise exception 'rulebook text was changed or cut off while pasting (hash mismatch): nothing was published';
  end if;
  insert into public.rulebooks (version, schema_version, sha256, content, published_by, notes)
  values ('${rulebook.version}', ${rulebook.schema_version}, '${sha256}', v_content, 'sql editor', null)
  on conflict (version) do nothing;
end
${"$do$"};

select version, published_at, length(content) as bytes from public.rulebooks order by published_at desc limit 3;
`;

mkdirSync(new URL("../build/", import.meta.url), { recursive: true });
const out = new URL("../build/publish_rulebook.sql", import.meta.url);
writeFileSync(out, sql);
let copied = false;
try {
  execFileSync("pbcopy", { input: sql });
  copied = true;
} catch {
  // not macOS: open the file and copy it by hand
}
console.log(`wrote build/publish_rulebook.sql for ${rulebook.version} (${sql.length} bytes)${copied ? ", copied to the clipboard" : ""}`);
console.log("Paste it into https://supabase.com/dashboard/project/gyilmoegqsalwvhyxmug/sql/new and click Run.");
