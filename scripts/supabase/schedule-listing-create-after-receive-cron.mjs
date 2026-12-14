#!/usr/bin/env node
/**
 * Schedule (or replace) the plan 52 listing create after receive worker cron:
 *   listing-create-after-receive-every-10m  (*\/10 * * * *, brain-ebay-pulse mode listing_create_after_receive,
 *   120000 ms timeout)
 * Keep in sync with supabase/SETUP_LISTING_CREATE_AFTER_RECEIVE_CRON.sql.
 * Runbook: docs/ops/listing-create-after-receive.md
 * Run (phase 6, after the migration and both deploys): node scripts/supabase/schedule-listing-create-after-receive-cron.mjs
 *
 * Reads SUPABASE_SERVICE_ROLE_KEY and CRON_SECRET from .env / .env.local / env; never prints them.
 * Uses the linked project via "supabase db query --linked".
 */
import { readFileSync, writeFileSync, unlinkSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const PROJECT_URL = "https://yxdzvzscufkvewecvagq.supabase.co";
const JOB_NAME = "listing-create-after-receive-every-10m";
const SCHEDULE = "*/10 * * * *";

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

const env = loadEnv();
const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
const cronSecret = env.CRON_SECRET || process.env.CRON_SECRET;

if (!serviceKey || !cronSecret) {
  console.error("Missing SUPABASE_SERVICE_ROLE_KEY or CRON_SECRET in .env");
  process.exit(1);
}

const sql = [
  "-- schedule-listing-create-after-receive-cron.mjs",
  "CREATE EXTENSION IF NOT EXISTS pg_cron;",
  "CREATE EXTENSION IF NOT EXISTS pg_net;",
  "",
  "DO $$",
  "DECLARE r record;",
  "BEGIN",
  "  FOR r IN SELECT jobid FROM cron.job WHERE jobname = '" + JOB_NAME + "'",
  "  LOOP",
  "    PERFORM cron.unschedule(r.jobid);",
  "  END LOOP;",
  "END $$;",
  "",
  "SELECT cron.schedule(",
  "  '" + JOB_NAME + "',",
  "  '" + SCHEDULE + "',",
  "  $$SELECT net.http_post(",
  "    url := '" + PROJECT_URL + "/functions/v1/brain-ebay-pulse',",
  "    headers := jsonb_build_object(",
  "      'Authorization', 'Bearer " + esc(serviceKey) + "',",
  "      'Content-Type', 'application/json',",
  "      'x-cron-secret', '" + esc(cronSecret) + "'",
  "    ),",
  "    body := '{\"mode\": \"listing_create_after_receive\"}'::jsonb,",
  "    timeout_milliseconds := 120000",
  "  )$$",
  ");",
  "",
  "SELECT jobid, jobname, schedule, active FROM cron.job WHERE jobname = '" + JOB_NAME + "';",
  "",
].join("\n");

const tmp = join(ROOT, "scripts/supabase/.schedule-listing-create-after-receive-cron.generated.sql");
writeFileSync(tmp, sql);

console.log("Scheduling " + JOB_NAME + " (" + SCHEDULE + ")...");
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
