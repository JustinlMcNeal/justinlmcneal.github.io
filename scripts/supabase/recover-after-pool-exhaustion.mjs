#!/usr/bin/env node
/**
 * Post-outage recovery: wait for REST, unschedule ALL crons, apply emergency
 * lite view + Phase 10AA/10AB, then restore essential crons WITHOUT Amazon.
 *
 *   node scripts/supabase/recover-after-pool-exhaustion.mjs
 */
import { readFileSync, writeFileSync, unlinkSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { connectPgClient } from "./dbConnect.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const PROJECT_URL = "https://yxdzvzscufkvewecvagq.supabase.co";

function loadEnv() {
  const env = { ...process.env };
  for (const name of [".env", ".env.local"]) {
    try {
      for (const line of readFileSync(join(ROOT, name), "utf8").split(/\r?\n/)) {
        const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
        if (!m) continue;
        const val = m[2].replace(/^["']|["']$/g, "").trim();
        if (val && !env[m[1]]) env[m[1]] = val;
      }
    } catch {
      // optional
    }
  }
  Object.assign(process.env, env);
  return env;
}

function esc(s) {
  return String(s).replace(/'/g, "''");
}

async function probeRest(key) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(`${PROJECT_URL}/rest/v1/site_settings?select=key&limit=1`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      signal: controller.signal,
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

function runLinkedFile(filePath) {
  return spawnSync(
    "npx",
    ["supabase@2.106.0", "db", "query", "--linked", "-f", filePath],
    { cwd: ROOT, encoding: "utf8", shell: process.platform === "win32" },
  );
}

async function main() {
  const env = loadEnv();
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY");

  console.log("Waiting for REST…");
  for (let i = 1; i <= 60; i++) {
    if (await probeRest(key)) {
      console.log(`REST OK (attempt ${i})`);
      break;
    }
    console.log(`Attempt ${i}/60 — down, retry in 8s`);
    if (i === 60) {
      console.error("Still down. Restart DB in Dashboard, then re-run.");
      process.exit(1);
    }
    await new Promise((r) => setTimeout(r, 8000));
  }

  console.log("\nConnecting + unscheduling ALL cron jobs…");
  const db = await connectPgClient();
  try {
    const before = await db.query(`SELECT jobid, jobname, schedule FROM cron.job ORDER BY jobid`);
    console.log(`cron before: ${before.rows.length}`);
    for (const j of before.rows) console.log(`  ${j.jobid} ${j.jobname} ${j.schedule}`);

    await db.query(`
      DO $$
      DECLARE r record;
      BEGIN
        FOR r IN SELECT jobid FROM cron.job LOOP
          PERFORM cron.unschedule(r.jobid);
        END LOOP;
      END $$;
    `);
    const after = await db.query(`SELECT count(*)::int AS n FROM cron.job`);
    console.log(`cron after: ${after.rows[0].n}`);
  } finally {
    await db.end();
  }

  console.log("\nApplying emergency lite view…");
  let r = runLinkedFile(join(ROOT, "scripts/supabase/emergency-recover-db.sql"));
  if (r.status !== 0) {
    console.warn("emergency SQL warning:", r.stdout || r.stderr);
  } else {
    console.log(r.stdout?.trim() || "emergency OK");
  }

  for (const rel of [
    "supabase/migrations/20261020_inventory_phase10aa_issues_snapshot.sql",
    "supabase/migrations/20261021_inventory_phase10ab_missing_sku_product_code.sql",
  ]) {
    console.log(`\nApplying ${rel}…`);
    r = runLinkedFile(join(ROOT, rel));
    if (r.status !== 0) console.warn("warn:", r.stdout || r.stderr);
    else console.log("OK");
  }

  // Phase 10AA may re-schedule */15 snapshot — drop it; we use */30 below.
  try {
    const db2 = await connectPgClient();
    try {
      await db2.query(
        `SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'inventory-issue-snapshots-every-15m'`,
      );
      console.log("Dropped inventory-issue-snapshots-every-15m (if present)");
    } finally {
      await db2.end();
    }
  } catch (e) {
    console.warn("Could not drop 15m snapshot cron:", e instanceof Error ? e.message : e);
  }

  const cronSecret = env.CRON_SECRET;
  const hObj = `'${esc(JSON.stringify({
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
  }))}'::jsonb`;

  const jobs = [];
  const add = (name, schedule, path, body = "'{}'::jsonb", headers = hObj, timeoutMs = null) => {
    const timeout = timeoutMs ? `,\n    timeout_milliseconds := ${timeoutMs}` : "";
    jobs.push(`
SELECT cron.schedule(
  '${name}',
  '${schedule}',
  $$SELECT net.http_post(
    url := '${PROJECT_URL}${path}',
    headers := ${headers},
    body := ${body}${timeout}
  )$$
);`);
  };

  // Essential storefront/ops — NO Amazon (paused SP-API)
  // Plan 47: order cron 96 + finance catch-up 97 (20 6, 90 days, catchup), both timeout 120000.
  add("ebay-sync-orders-every-2h", "0 */2 * * *", "/functions/v1/ebay-sync-orders", `'{"days_back": 3}'::jsonb`, hObj, 120000);
  add("ebay-sync-finances-daily", "20 6 * * *", "/functions/v1/ebay-sync-finances", `'{"days_back":90,"trigger":"catchup"}'::jsonb`, hObj, 120000);
  add("analytics-aggregate-daily", "20 8 * * *", "/functions/v1/analytics-aggregate", `'{"days": 30, "refresh": true}'::jsonb`);
  add("process-scheduled-social-posts", "*/5 * * * *", "/functions/v1/process-scheduled-posts"); // was every 1m — eased
  add("autopilot-fill-daily", "0 2 * * *", "/functions/v1/autopilot-fill");
  add("refresh-social-tokens-daily", "0 3 * * *", "/functions/v1/refresh-tokens");
  add("sms-coupon-reminder", "30 * * * *", "/functions/v1/sms-coupon-reminder");
  add("sms-abandoned-cart-check", "*/10 * * * *", "/functions/v1/sms-abandoned-cart"); // was */5
  add("sms-welcome-series", "45 * * * *", "/functions/v1/sms-welcome-series");

  if (cronSecret) {
    const cronH = `jsonb_build_object(
      'Authorization', 'Bearer ${esc(key)}',
      'Content-Type', 'application/json',
      'x-cron-secret', '${esc(cronSecret)}'
    )`;
    // Plan 48 — sale channel qty sync worker every 2m (was 10m) + drift scan every 15m.
    add(
      "process-sale-channel-sync-queue-every-2m",
      "*/2 * * * *",
      "/functions/v1/process-sale-channel-sync-queue",
      `'{"limit": 25, "preview": false, "workerId": "pg_cron_sale_sync"}'::jsonb`,
      cronH,
      120000,
    );
    jobs.push(`
SELECT cron.schedule(
  'sale-channel-sync-drift-every-15m',
  '*/15 * * * *',
  $$SELECT public.enqueue_sale_sync_drift_jobs(50)$$
);`);
    add(
      "inventory-returns-restock-digest-daily",
      "0 14 * * *",
      "/functions/v1/inventory-returns-restock-digest",
      `'{"mode":"send","run_type":"daily"}'::jsonb`,
      cronH,
    );
    // Snapshots every 30m (was 15m) to reduce pool pressure
    jobs.push(`
SELECT cron.schedule(
  'inventory-issue-snapshots-every-30m',
  '*/30 * * * *',
  $$SELECT public.refresh_inventory_issue_snapshots()$$
);`);
  }

  const sqlPath = join(ROOT, "scripts/supabase/.tmp-restore-essential-crons.sql");
  writeFileSync(
    sqlPath,
    `CREATE EXTENSION IF NOT EXISTS pg_cron;\nCREATE EXTENSION IF NOT EXISTS pg_net;\n${jobs.join("\n")}\nSELECT jobid, jobname, schedule FROM cron.job ORDER BY jobname;\n`,
  );
  console.log(`\nRestoring ${jobs.length} essential crons (Amazon skipped)…`);
  r = runLinkedFile(sqlPath);
  try {
    unlinkSync(sqlPath);
  } catch {
    // ignore
  }
  if (r.status !== 0) {
    console.error("cron restore failed:", r.stdout || r.stderr);
    process.exit(1);
  }
  console.log(r.stdout?.trim() || "crons OK");

  console.log("\nVerifying storefront REST…");
  const ok = await probeRest(key);
  console.log(ok ? "PASS — site_settings reachable" : "FAIL — REST still broken");
  process.exit(ok ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
