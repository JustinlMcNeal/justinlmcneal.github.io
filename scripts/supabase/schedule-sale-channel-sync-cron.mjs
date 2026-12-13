#!/usr/bin/env node
/**
 * Schedule (or replace) the sale-channel sync crons (plan 48):
 *   process-sale-channel-sync-queue-every-2m (worker, 120000 ms timeout)
 *   sale-channel-sync-drift-every-15m (drift scan SQL function)
 * and unschedule the old process-sale-channel-sync-queue-every-10m job.
 * Keep in sync with supabase/SETUP_SALE_CHANNEL_SYNC_CRON.sql, restore-pg-cron-jobs.mjs,
 * recover-after-pool-exhaustion.mjs. Runbook: docs/ops/sale-channel-qty-sync.md
 * Run: node scripts/supabase/schedule-sale-channel-sync-cron.mjs
 *
 * Uses linked project via `supabase db query --linked`.
 */
import { readFileSync, writeFileSync, unlinkSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const PROJECT_URL = "https://yxdzvzscufkvewecvagq.supabase.co";
const JOB_NAME = "process-sale-channel-sync-queue-every-2m";
const DRIFT_JOB_NAME = "sale-channel-sync-drift-every-15m";
const OLD_JOB_NAME = "process-sale-channel-sync-queue-every-10m";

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

const sql = `-- schedule-sale-channel-sync-cron.mjs
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT jobid FROM cron.job
    WHERE jobname IN ('${OLD_JOB_NAME}', '${JOB_NAME}', '${DRIFT_JOB_NAME}')
  LOOP
    PERFORM cron.unschedule(r.jobid);
  END LOOP;
END $$;

SELECT cron.schedule(
  '${JOB_NAME}',
  '*/2 * * * *',
  $$SELECT net.http_post(
    url := '${PROJECT_URL}/functions/v1/process-sale-channel-sync-queue',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ${esc(serviceKey)}',
      'Content-Type', 'application/json',
      'x-cron-secret', '${esc(cronSecret)}'
    ),
    body := '{"limit": 25, "preview": false, "workerId": "pg_cron_sale_sync"}'::jsonb,
    timeout_milliseconds := 120000
  )$$
);

SELECT cron.schedule(
  '${DRIFT_JOB_NAME}',
  '*/15 * * * *',
  $$SELECT public.enqueue_sale_sync_drift_jobs(50)$$
);

SELECT jobid, jobname, schedule, active
FROM cron.job
WHERE jobname IN ('${JOB_NAME}', '${DRIFT_JOB_NAME}', '${OLD_JOB_NAME}')
ORDER BY jobname;
`;

const tmp = join(ROOT, "scripts/supabase/.schedule-sale-channel-sync-cron.generated.sql");
writeFileSync(tmp, sql);

console.log(`Scheduling ${JOB_NAME} + ${DRIFT_JOB_NAME} (unscheduling ${OLD_JOB_NAME})…`);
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
