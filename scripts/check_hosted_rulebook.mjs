// Release check: is the rulebook Supabase serves the one this checkout builds?
// The deployed frontend always loads the newest published rulebook, so a stale row silently
// demos older rules (e.g. no patient side-effect texts). Read-only, uses the public anon key.
//
// Usage:  npm run rules:check-hosted   (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY from the
//         environment or .env.local). Exits 1 when the versions differ.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { buildRulebook, rulebookText } from "./build_rulebook.mjs";

const envFile = new URL("../.env.local", import.meta.url);
const fileEnv = existsSync(envFile)
  ? Object.fromEntries(
      readFileSync(envFile, "utf8")
        .split(/\r?\n/)
        .map((line) => line.match(/^\s*(VITE_SUPABASE_\w+)\s*=\s*(.*?)\s*$/))
        .filter(Boolean)
        .map((m) => [m[1], m[2]]),
    )
  : {};
const url = process.env.VITE_SUPABASE_URL ?? fileEnv.VITE_SUPABASE_URL;
const key = process.env.VITE_SUPABASE_ANON_KEY ?? fileEnv.VITE_SUPABASE_ANON_KEY;
if (!url || !key) {
  console.error("VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are not set (environment or .env.local).");
  process.exit(2);
}

const local = buildRulebook();
const localSha = createHash("sha256").update(rulebookText(local), "utf8").digest("hex");

// Same query as loadRulebook() in src/engine/rulebook.ts.
const res = await fetch(
  `${url}/rest/v1/rulebooks?select=version,sha256,published_at&schema_version=eq.${local.schema_version}&order=published_at.desc&limit=1`,
  { headers: { apikey: key, Authorization: `Bearer ${key}` } },
);
// process.exitCode rather than process.exit() from here on: exiting while fetch's sockets close
// trips a libuv assertion on Windows.
const [hosted] = res.ok ? await res.json() : [];
if (!res.ok) {
  console.error(`Supabase answered HTTP ${res.status}.`);
  process.exitCode = 2;
} else {
  console.log(`local build: ${local.version} (sha256 ${localSha.slice(0, 12)})`);
  console.log(hosted ? `hosted:      ${hosted.version} (sha256 ${hosted.sha256.slice(0, 12)}, published ${hosted.published_at})` : "hosted:      none");
  if (hosted?.version === local.version && hosted.sha256 === localSha) {
    console.log("OK: the hosted rulebook matches this checkout.");
  } else {
    console.log("MISMATCH: publish with npm run rules:sql, or deploy the frontend that matches the hosted rulebook.");
    process.exitCode = 1;
  }
}
