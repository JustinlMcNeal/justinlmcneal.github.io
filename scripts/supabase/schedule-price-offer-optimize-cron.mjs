#!/usr/bin/env node
/**
 * Schedule (or replace) the plan 54 daily price, ad rate, Best Offer and site price optimizer cron:
 *   brain-price-offer-optimize-daily  '15 10,11 * * *'  brain-ebay-pulse {"mode":"price_offer_optimize"}
 *   (the mode runs only at 6:15 AM ET), timeout_milliseconds 300000
 * Keep in sync with supabase/SETUP_PRICE_OFFER_OPTIMIZE_CRON.sql.
 * Run ONLY in plan 54 phase 7 (after migration 20270239, both deploys and the live smoke):
 *   node scripts/supabase/schedule-price-offer-optimize-cron.mjs
 * Add --dry-run to print the SQL with secrets masked (nothing is scheduled).
 *
 * Reads SUPABASE_SERVICE_ROLE_KEY and CRON_SECRET from .env / .env.local / env; never prints them.
 * Uses linked project via `supabase db query --linked`.
 * Runbook: docs/ops/price-ads-offer-optimizer.md
 */
import { readFileSync, writeFileSync, unlinkSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const PROJECT_URL = "https://yxdzvzscufkvewecvagq.supabase.co";
const JOB_NAME = "brain-price-offer-optimize-daily";
const SCHEDULE = "15 10,11 * * *";
const BODY = '{"mode":"price_offer_optimize"}';
const TIMEOUT_MS = 300000;
const DRY_RUN = process.argv.includes("--dry-run");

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

function buildSql(serviceKey, cronSecret) {
  return `-- schedule-price-offer-optimize-cron.mjs
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT jobid FROM cron.job WHERE jobname = '${JOB_NAME}'
  LOOP
    PERFORM cron.unschedule(r.jobid);
  END LOOP;
END $$;

SELECT cron.schedule(
  '${JOB_NAME}',
  '${SCHEDULE}',
  $$SELECT net.http_post(
    url := '${PROJECT_URL}/functions/v1/brain-ebay-pulse',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ${esc(serviceKey)}',
      'Content-Type', 'application/json',
      'x-cron-secret', '${esc(cronSecret)}'
    ),
    body := '${BODY}'::jsonb,
    timeout_milliseconds := ${TIMEOUT_MS}
  )$$
);

SELECT jobid, jobname, schedule, active
FROM cron.job
WHERE jobname = '${JOB_NAME}';
`;
}

if (DRY_RUN) {
  console.log(buildSql("<SUPABASE_SERVICE_ROLE_KEY>", "<CRON_SECRET>"));
  process.exit(0);
}

const env = loadEnv();
const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
const cronSecret = env.CRON_SECRET || process.env.CRON_SECRET;

if (!serviceKey || !cronSecret) {
  console.error("Missing SUPABASE_SERVICE_ROLE_KEY or CRON_SECRET in .env");
  process.exit(1);
}

const tmp = join(ROOT, "scripts/supabase/.schedule-price-offer-optimize-cron.generated.sql");
writeFileSync(tmp, buildSql(serviceKey, cronSecret));

console.log(`Scheduling ${JOB_NAME} (${SCHEDULE})…`);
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
  console.error("schedule failed (exit " + result.status + "); output hidden because it may echo the cron command");
  process.exit(1);
}

console.log("Done. Verify: SELECT jobid, jobname, schedule, active FROM cron.job WHERE jobname = '" + JOB_NAME + "';");
