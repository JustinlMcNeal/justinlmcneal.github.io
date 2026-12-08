#!/usr/bin/env node
/**
 * Pause Amazon pg_cron jobs only (orders / finances / listings / verify).
 * Does not touch eBay, sale-channel-sync, or analytics crons.
 *
 * Run: node scripts/supabase/pause-amazon-crons.mjs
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
  loadEnv();
  const db = await connectPgClient();

  const before = await db.query(
    `SELECT jobid, jobname, schedule FROM cron.job WHERE jobname ILIKE '%amazon%' ORDER BY jobname`,
  );
  console.log("=== Amazon cron jobs BEFORE pause ===");
  console.log(before.rows.length ? before.rows : "(none)");

  const names = before.rows.map((r) => String(r.jobname));
  // Known names if list empty but jobs exist under slightly different naming
  for (const name of ["amazon-sync-orders-every-4h", "amazon-sync-finances-daily"]) {
    if (!names.includes(name)) names.push(name);
  }

  for (const name of names) {
    try {
      await db.query(`SELECT cron.unschedule($1)`, [name]);
      console.log(`  unscheduled: ${name}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/could not find|does not exist|not found/i.test(msg)) {
        console.log(`  not scheduled: ${name}`);
      } else {
        console.warn(`  skip ${name}:`, msg);
      }
    }
  }

  const after = await db.query(
    `SELECT jobid, jobname, schedule FROM cron.job WHERE jobname ILIKE '%amazon%' ORDER BY jobname`,
  );
  console.log("\n=== Amazon cron jobs AFTER pause ===");
  console.log(after.rows.length ? after.rows : "(none)");

  const keep = await db.query(
    `SELECT jobname, schedule FROM cron.job
     WHERE jobname ILIKE '%ebay%'
        OR jobname ILIKE '%sale%channel%'
        OR jobname ILIKE '%analytics%'
     ORDER BY jobname`,
  );
  console.log("\nNon-Amazon reference (should remain):");
  console.log(keep.rows.length ? keep.rows : "(none)");

  await db.end();
  if (after.rows.length) {
    console.error("FAIL: Amazon cron jobs still present");
    process.exit(1);
  }
  console.log("\nOK — Amazon crons paused");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
