#!/usr/bin/env node
/**
 * KK Brain eBay visibility triage phase 5 — schedule (or replace) the 02:15 AM ET pg_cron job
 * brain-visibility-probe-nightly that calls brain-ebay-pulse {"mode":"visibility","probe":true}.
 * SQL template: scripts/supabase/brain-visibility-probe-cron.sql (no secrets).
 * Applies through scripts/supabase/brain-exec-sql.mjs (never supabase db push). Never prints the secret.
 *
 *   node scripts/supabase/schedule-brain-visibility-probe-cron.mjs --print   # SQL with secret redacted
 *   node scripts/supabase/schedule-brain-visibility-probe-cron.mjs           # apply
 */
import { readFileSync, writeFileSync, unlinkSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const TEMPLATE = join(ROOT, "scripts/supabase/brain-visibility-probe-cron.sql");
const PLACEHOLDER = "__CRON_SECRET__";

function loadEnv() {
  const env = {};
  for (const name of [".env", ".env.local"]) {
    try {
      for (const line of readFileSync(join(ROOT, name), "utf8").split(/\r?\n/)) {
        const t = line.trim();
        if (!t || t.startsWith("#")) continue;
        const i = t.indexOf("=");
        if (i > 0) env[t.slice(0, i).trim()] ||= t.slice(i + 1).trim().replace(/^["']|["']$/g, "");
      }
    } catch {
      // optional
    }
  }
  return env;
}

const template = readFileSync(TEMPLATE, "utf8");
if (!template.includes(PLACEHOLDER)) {
  console.error(`Template is missing ${PLACEHOLDER}; refusing to run.`);
  process.exit(1);
}
if (process.argv.includes("--print")) {
  console.log(template.replaceAll(PLACEHOLDER, "<CRON_SECRET redacted>"));
  process.exit(0);
}
const env = loadEnv();
const cronSecret = env.CRON_SECRET || process.env.CRON_SECRET;
if (!cronSecret) {
  console.error("Missing CRON_SECRET in .env / .env.local / environment");
  process.exit(1);
}
if (cronSecret.includes("$$")) {
  console.error("CRON_SECRET contains $$, which would break the cron command quoting");
  process.exit(1);
}
const sql = template.replaceAll(PLACEHOLDER, String(cronSecret).replace(/'/g, "''"));
const tmp = join(ROOT, "scripts/supabase/.schedule-brain-visibility-probe-cron.generated.sql");
writeFileSync(tmp, sql);
console.log("Scheduling brain-visibility-probe-nightly…");
const result = spawnSync(process.execPath, [join(ROOT, "scripts/supabase/brain-exec-sql.mjs"), "--file", tmp], { cwd: ROOT, encoding: "utf8" });
try { unlinkSync(tmp); } catch { /* ignore */ }
const out = String(result.stdout || "") + String(result.stderr || "");
console.log(out.split(cronSecret).join("<redacted>").trim());
process.exit(result.status ?? 1);
