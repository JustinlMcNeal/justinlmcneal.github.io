#!/usr/bin/env node
/**
 * KK Brain SKU score phase 4 — schedule (or replace) the 02:00 AM ET pg_cron job
 * brain-sku-score-nightly that calls brain-ebay-pulse {"mode":"score"} (light class) to refresh
 * public.brain_sku_scores 5h before the 7 AM Pulse.
 *
 * SQL lives in scripts/supabase/brain-sku-score-cron.sql (template, no secrets).
 * CRON_SECRET is read from .env / .env.local (or the environment) and substituted at run time.
 *
 *   node scripts/supabase/schedule-brain-sku-score-cron.mjs --print   # show SQL, secret redacted, apply nothing
 *   node scripts/supabase/schedule-brain-sku-score-cron.mjs           # apply via supabase db query --linked
 *
 * Apply only in gated Phase 13, after brain-ebay-pulse (mode:"score") is deployed and Phase 12
 * live proof is in EVIDENCE.md. See docs/plans/brain/06-sku-score/README.md.
 */
import { readFileSync, writeFileSync, unlinkSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const TEMPLATE = join(ROOT, "scripts/supabase/brain-sku-score-cron.sql");
const PLACEHOLDER = "__CRON_SECRET__";

function loadEnv() {
  const env = {};
  for (const name of [".env", ".env.local"]) {
    try {
      for (const line of readFileSync(join(ROOT, name), "utf8").split("\n")) {
        const t = line.trim();
        if (!t || t.startsWith("#")) continue;
        const i = t.indexOf("=");
        if (i > 0) env[t.slice(0, i).trim()] ||= t.slice(i + 1).trim();
      }
    } catch {
      // optional
    }
  }
  return env;
}

function esc(s) {
  return String(s).replace(/'/g, "''");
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

const sql = template.replaceAll(PLACEHOLDER, esc(cronSecret));
const tmp = join(ROOT, "scripts/supabase/.schedule-brain-sku-score-cron.generated.sql");
writeFileSync(tmp, sql);

console.log("Scheduling brain-sku-score-nightly…");
const result = spawnSync(
  "npx",
  ["supabase@2.106.0", "db", "query", "--linked", "-f", tmp],
  { cwd: ROOT, encoding: "utf8", shell: process.platform === "win32" },
);

try {
  unlinkSync(tmp);
} catch {
  // ignore
}

if (result.status !== 0) {
  console.error(result.stdout || result.stderr || "schedule failed");
  process.exit(1);
}

console.log(result.stdout?.trim() || "Done.");

