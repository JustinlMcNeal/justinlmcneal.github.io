#!/usr/bin/env node
/**
 * KK Brain learning loop phase 4 — schedule (or replace) the 3:00 AM ET pg_cron job
 * `brain-experiment-eval-daily` that calls brain-ebay-pulse {"mode":"evaluate","auto_revert":false}.
 * Job class: light.
 *
 * SQL lives in scripts/supabase/brain-experiment-eval-cron.sql (template, no secrets).
 * CRON_SECRET is read from .env / .env.local (or the environment) and substituted at run time.
 *
 *   node scripts/supabase/schedule-brain-experiment-eval-cron.mjs --print   # show SQL, secret redacted, apply nothing
 *   node scripts/supabase/schedule-brain-experiment-eval-cron.mjs           # apply via scripts/supabase/brain-exec-sql.mjs
 *
 * Apply only in gated Phase 12, after brain-ebay-pulse (mode:"evaluate") is deployed and the
 * Phase 11 live smoke passes. See docs/plans/brain/07-learning-loop/README.md.
 */
import { readFileSync, writeFileSync, unlinkSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const TEMPLATE = join(ROOT, "scripts/supabase/brain-experiment-eval-cron.sql");
const PLACEHOLDER = "__CRON_SECRET__";
const JOB = "brain-experiment-eval-daily";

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

function esc(s) {
  return String(s).replace(/'/g, "''");
}

const template = readFileSync(TEMPLATE, "utf8");
for (const must of [PLACEHOLDER, "timeout_milliseconds := 60000", '"auto_revert":false', "= 3$$"]) {
  if (!template.includes(must)) {
    console.error(`Template is missing ${must}; refusing to run.`);
    process.exit(1);
  }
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
const tmp = join(ROOT, "scripts/supabase/.schedule-brain-experiment-eval-cron.generated.sql");
writeFileSync(tmp, sql);

console.log(`Scheduling ${JOB}…`);
const result = spawnSync(
  process.execPath,
  [join(ROOT, "scripts/supabase/brain-exec-sql.mjs"), "--file", tmp],
  { cwd: ROOT, encoding: "utf8" },
);

try {
  unlinkSync(tmp);
} catch {
  // ignore
}

if (result.status !== 0) {
  console.error((result.stderr || result.stdout || "schedule failed").replaceAll(cronSecret, "<redacted>"));
  process.exit(1);
}

console.log((result.stdout?.trim() || "Done.").replaceAll(cronSecret, "<redacted>"));
