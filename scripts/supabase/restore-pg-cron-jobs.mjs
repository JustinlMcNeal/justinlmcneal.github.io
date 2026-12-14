#!/usr/bin/env node
/**
 * Restore pg_cron jobs after emergency-recover-db.sql unscheduled all jobs.
 * Skips Amazon crons (SP-API paused — see docs/ops/amazon-sp-api-pause.md).
 * Uses eased schedules for chatty jobs to avoid pool exhaustion.
 * Run: node scripts/supabase/restore-pg-cron-jobs.mjs
 */
import { readFileSync, writeFileSync, unlinkSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const PROJECT_URL = "https://yxdzvzscufkvewecvagq.supabase.co";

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

function escSqlLiteral(s) {
  return String(s).replace(/'/g, "''");
}

function authHeader(serviceKey) {
  return JSON.stringify({
    Authorization: `Bearer ${serviceKey}`,
    "Content-Type": "application/json",
  });
}

function authHeaderWithCronSecret(serviceKey, cronSecret) {
  return `jsonb_build_object(
      'Authorization', 'Bearer ${escSqlLiteral(serviceKey)}',
      'Content-Type', 'application/json',
      'x-cron-secret', '${escSqlLiteral(cronSecret)}'
    )`;
}

function httpPostJob(name, schedule, url, headersExpr, body = "'{}'::jsonb", timeoutMs = null) {
  const timeout = timeoutMs ? `,\n    timeout_milliseconds := ${timeoutMs}` : "";
  return `
SELECT cron.schedule(
  '${name}',
  '${schedule}',
  $$SELECT net.http_post(
    url := '${url}',
    headers := ${headersExpr},
    body := ${body}${timeout}
  )$$
);`;
}

const env = loadEnv();
const serviceKey =
  env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
const cronSecret = env.CRON_SECRET || process.env.CRON_SECRET;

if (!serviceKey) {
  console.error("Missing SUPABASE_SERVICE_ROLE_KEY in .env");
  process.exit(1);
}

const h = `'${escSqlLiteral(authHeader(serviceKey))}'::jsonb`;
const hObj = `'${escSqlLiteral(JSON.stringify({
  Authorization: `Bearer ${serviceKey}`,
  "Content-Type": "application/json",
}))}'::jsonb`;

const jobs = [
  httpPostJob(
    "process-scheduled-social-posts",
    "*/5 * * * *", // eased from every minute — reduces pool pressure
    `${PROJECT_URL}/functions/v1/process-scheduled-posts`,
    hObj,
  ),
  httpPostJob(
    "autopilot-fill-daily",
    "0 2 * * *",
    `${PROJECT_URL}/functions/v1/autopilot-fill`,
    hObj,
  ),
  httpPostJob(
    "refresh-social-tokens-daily",
    "0 3 * * *",
    `${PROJECT_URL}/functions/v1/refresh-tokens`,
    hObj,
  ),
  // Plan 47: order reconcile (cron 96), timeout 120000.
  httpPostJob(
    "ebay-sync-orders-every-2h",
    "0 */2 * * *",
    `${PROJECT_URL}/functions/v1/ebay-sync-orders`,
    hObj,
    `'{"days_back": 3}'::jsonb`,
    120000,
  ),
  // Amazon crons intentionally omitted while SP-API is paused.
  // Re-enable with: node scripts/supabase/resume-amazon-crons.mjs
  // Plan 47: finance catch-up (cron 97) at 06:20 UTC, 90 days, off the order cron minute.
  httpPostJob(
    "ebay-sync-finances-daily",
    "20 6 * * *",
    `${PROJECT_URL}/functions/v1/ebay-sync-finances`,
    hObj,
    `'{"days_back":90,"trigger":"catchup"}'::jsonb`,
    120000,
  ),
  httpPostJob(
    "analytics-aggregate-daily",
    "20 8 * * *",
    `${PROJECT_URL}/functions/v1/analytics-aggregate`,
    hObj,
    `'{"days": 30, "refresh": true}'::jsonb`,
  ),
  httpPostJob(
    "sync-instagram-insights",
    "0 */6 * * *",
    `${PROJECT_URL}/functions/v1/instagram-insights`,
    hObj,
    `'{"syncAll": false}'::jsonb`,
  ),
  httpPostJob(
    "sms-coupon-reminder",
    "30 * * * *",
    `${PROJECT_URL}/functions/v1/sms-coupon-reminder`,
    hObj,
  ),
  httpPostJob(
    "sms-abandoned-cart-check",
    "*/10 * * * *", // eased from */5
    `${PROJECT_URL}/functions/v1/sms-abandoned-cart`,
    hObj,
  ),
  httpPostJob(
    "sms-welcome-series",
    "45 * * * *",
    `${PROJECT_URL}/functions/v1/sms-welcome-series`,
    hObj,
  ),
];

if (cronSecret) {
  const cronH = authHeaderWithCronSecret(serviceKey, cronSecret);
  jobs.push(
    httpPostJob(
      "marketplace-observations-refresh-every-6h",
      "0 */6 * * *",
      `${PROJECT_URL}/functions/v1/marketplace-refresh-observations-cron`,
      cronH,
      `'{"days_back": 14}'::jsonb`,
    ),
    httpPostJob(
      "inventory-returns-restock-digest-daily",
      "0 14 * * *",
      `${PROJECT_URL}/functions/v1/inventory-returns-restock-digest`,
      cronH,
      `'{"mode":"send","run_type":"daily"}'::jsonb`,
    ),
    httpPostJob(
      "inventory-returns-restock-digest-weekly",
      "0 14 * * 1",
      `${PROJECT_URL}/functions/v1/inventory-returns-restock-digest`,
      cronH,
      `'{"mode":"send","run_type":"weekly"}'::jsonb`,
    ),
    // Plan 48 — drain sale-triggered cross-channel qty pushes every 2m (was 10m, Phase 061B).
    // preview:false = live when SALE_CHANNEL_SYNC_ENABLED + channel live gates are on.
    httpPostJob(
      "process-sale-channel-sync-queue-every-2m",
      "*/2 * * * *",
      `${PROJECT_URL}/functions/v1/process-sale-channel-sync-queue`,
      cronH,
      `'{"limit": 25, "preview": false, "workerId": "pg_cron_sale_sync"}'::jsonb`,
      120000,
    ),
  );
} else {
  console.warn("CRON_SECRET not in .env — skipping digest + marketplace observation + sale sync crons.");
}

// Plan 48 — sale channel qty drift scan (SQL function, no Edge call).
jobs.push(`
SELECT cron.schedule(
  'sale-channel-sync-drift-every-15m',
  '*/15 * * * *',
  $$SELECT public.enqueue_sale_sync_drift_jobs(50)$$
);`);
// Snapshot every 30m (not 15m) — heavy SQL; avoid pool starvation.
jobs.push(`
SELECT cron.schedule(
  'inventory-issue-snapshots-every-30m',
  '*/30 * * * *',
  $$SELECT public.refresh_inventory_issue_snapshots()$$
);`);
jobs.push(`
SELECT cron.schedule(
  'purge-old-cron-http-logs-daily',
  '15 3 * * *',
  $$DELETE FROM cron.job_run_details WHERE start_time < now() - interval '14 days';
    DELETE FROM net._http_response WHERE created < now() - interval '14 days';$$
);`);

const sql = `-- Restore pg_cron jobs (generated by restore-pg-cron-jobs.mjs)
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

-- Drop chatty / paused jobs if a prior migration re-created them
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT jobid FROM cron.job
    WHERE jobname IN (
      'inventory-issue-snapshots-every-15m',
      'process-sale-channel-sync-queue-every-10m',
      'amazon-sync-orders-every-4h',
      'amazon-sync-finances-daily'
    )
  LOOP
    PERFORM cron.unschedule(r.jobid);
  END LOOP;
END $$;

${jobs.join("\n")}

SELECT jobid, jobname, schedule, active FROM cron.job ORDER BY jobname;
`;

const tmp = join(ROOT, "scripts/supabase/.restore-pg-cron-jobs.generated.sql");
writeFileSync(tmp, sql);

console.log(`Scheduling ${jobs.length} cron jobs…`);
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
  console.error(result.stdout || result.stderr || "restore failed");
  process.exit(1);
}

console.log(result.stdout?.trim() || "Done.");
console.log(`\nRestored ${jobs.length} pg_cron jobs.`);
