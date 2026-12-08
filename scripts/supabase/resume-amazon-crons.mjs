#!/usr/bin/env node
/**
 * Resume Amazon order + finance pg_cron jobs after Professional / SP-API is back.
 * Uses direct Postgres (Windows-safe).
 *
 * Run: node scripts/supabase/resume-amazon-crons.mjs
 *
 * Remember: re-auth SP-API and set AMAZON_ENABLE_LIVE_PATCH=true
 * (see docs/ops/amazon-sp-api-pause.md).
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPgClient } from "./dbConnect.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");

function loadEnv() {
  const env = { ...process.env };
  for (const line of readFileSync(join(ROOT, ".env"), "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!m) continue;
    const val = m[2].replace(/^[\"']|[\"']$/g, "").trim();
    if (val && (!env[m[1]] || !String(env[m[1]]).trim())) env[m[1]] = val;
  }
  Object.assign(process.env, env);
  return env;
}

async function main() {
  const env = loadEnv();
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  const base = env.SUPABASE_URL || "https://yxdzvzscufkvewecvagq.supabase.co";
  if (!key) throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY in .env");

  const headersJson = JSON.stringify({
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
  });
  const hdr = headersJson.replace(/'/g, "''");

  const db = await connectPgClient();

  for (const name of ["amazon-sync-orders-every-4h", "amazon-sync-finances-daily"]) {
    try {
      await db.query(`SELECT cron.unschedule($1)`, [name]);
    } catch {
      // not scheduled yet
    }
  }

  await db.query(`
    SELECT cron.schedule(
      'amazon-sync-orders-every-4h',
      '0 */4 * * *',
      $$SELECT net.http_post(
        url := '${base}/functions/v1/amazon-sync-orders',
        headers := '${hdr}'::jsonb,
        body := '{"days_back": 3}'::jsonb
      )$$
    );
  `);
  await db.query(`
    SELECT cron.schedule(
      'amazon-sync-finances-daily',
      '0 7 * * *',
      $$SELECT net.http_post(
        url := '${base}/functions/v1/amazon-sync-finances',
        headers := '${hdr}'::jsonb,
        body := '{"days_back": 30}'::jsonb
      )$$
    );
  `);

  const { rows } = await db.query(
    `SELECT jobname, schedule FROM cron.job
     WHERE jobname LIKE '%amazon%' OR jobname LIKE '%ebay%' OR jobname LIKE '%analytics%'
     ORDER BY jobname`,
  );
  console.log(rows);
  await db.end();
  console.log("\nAmazon order + finance crons resumed");
  console.log("Next: re-auth SP-API and set AMAZON_ENABLE_LIVE_PATCH=true (docs/ops/amazon-sp-api-pause.md)");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
