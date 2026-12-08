#!/usr/bin/env node
/**
 * Delete cron.job_run_details and net._http_response rows older than 14 days,
 * then VACUUM FULL those tables so billed DB size drops. Default is dry-run.
 *
 * Pass --apply to delete + vacuum.
 * Pass --schedule to install the daily 14-day retention cron (no VACUUM FULL).
 *
 * Run: node scripts/supabase/purge-cron-http-logs.mjs
 *      node scripts/supabase/purge-cron-http-logs.mjs --apply
 *      node scripts/supabase/purge-cron-http-logs.mjs --schedule
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPgClient } from "./dbConnect.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const APPLY = process.argv.includes("--apply");
const SCHEDULE = process.argv.includes("--schedule");
const RETAIN_DAYS = 14;
const DELETE_BATCH = 5000;
const RETENTION_JOB = "purge-old-cron-http-logs-daily";
const RETENTION_SCHEDULE = "15 3 * * *";

function loadEnv() {
  for (const line of readFileSync(join(ROOT, ".env"), "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!m) continue;
    const val = m[2].replace(/^["']|["']$/g, "").trim();
    if (val && !process.env[m[1]]) process.env[m[1]] = val;
  }
}

async function relationSize(db, regclass) {
  const { rows } = await db.query(`SELECT pg_size_pretty(pg_total_relation_size($1::regclass)) AS pretty,
          pg_total_relation_size($1::regclass)::bigint AS bytes`, [regclass]);
  return rows[0];
}

async function dbSize(db) {
  const { rows } = await db.query(`
    SELECT pg_size_pretty(pg_database_size(current_database())) AS pretty,
           pg_database_size(current_database())::bigint AS bytes
  `);
  return rows[0];
}

async function columnExists(db, schema, table, column) {
  const { rows } = await db.query(
    `SELECT 1 FROM information_schema.columns
     WHERE table_schema = $1 AND table_name = $2 AND column_name = $3`,
    [schema, table, column],
  );
  return rows.length > 0;
}

async function resolveTimeColumn(db, schema, table, preferred) {
  for (const name of preferred) {
    if (await columnExists(db, schema, table, name)) return name;
  }
  throw new Error(`No time column on ${schema}.${table} (tried ${preferred.join(", ")})`);
}

async function countSplit(db, qualified, timeCol) {
  const { rows } = await db.query(`
    SELECT COUNT(*)::bigint AS total,
           COUNT(*) FILTER (WHERE ${timeCol} < now() - ($1 || ' days')::interval)::bigint AS old_rows,
           COUNT(*) FILTER (WHERE ${timeCol} >= now() - ($1 || ' days')::interval)::bigint AS keep_rows
    FROM ${qualified}
  `, [String(RETAIN_DAYS)]);
  return rows[0];
}

async function deleteOldBatches(db, qualified, timeCol, label) {
  let deleted = 0;
  for (;;) {
    const { rowCount } = await db.query(
      `DELETE FROM ${qualified}
       WHERE ctid IN (
         SELECT ctid FROM ${qualified}
         WHERE ${timeCol} < now() - ($1 || ' days')::interval
         LIMIT ${DELETE_BATCH}
       )`,
      [String(RETAIN_DAYS)],
    );
    const n = Number(rowCount || 0);
    deleted += n;
    console.log(`  ${label}: deleted ${deleted} (batch ${n})`);
    if (n < DELETE_BATCH) break;
  }
  return deleted;
}

async function scheduleRetention(db) {
  const existing = await db.query(`SELECT jobid, jobname, schedule FROM cron.job WHERE jobname = $1`, [
    RETENTION_JOB,
  ]);
  if (existing.rows.length) {
    await db.query(`SELECT cron.unschedule($1)`, [RETENTION_JOB]);
    console.log(`unscheduled previous ${RETENTION_JOB}`);
  }
  await db.query(
    `SELECT cron.schedule(
      $1,
      $2,
      $3
    )`,
    [
      RETENTION_JOB,
      RETENTION_SCHEDULE,
      `DELETE FROM cron.job_run_details WHERE start_time < now() - interval '${RETAIN_DAYS} days';
DELETE FROM net._http_response WHERE created < now() - interval '${RETAIN_DAYS} days';`,
    ],
  );
  const after = await db.query(`SELECT jobid, jobname, schedule, command FROM cron.job WHERE jobname = $1`, [
    RETENTION_JOB,
  ]);
  console.log("scheduled:", after.rows[0] || "(missing)");
}

async function main() {
  loadEnv();
  const db = await connectPgClient();
  await db.query(`SET statement_timeout = '0'`);

  const cronTimeCol = await resolveTimeColumn(db, "cron", "job_run_details", ["start_time", "end_time"]);
  const netTimeCol = await resolveTimeColumn(db, "net", "_http_response", ["created", "created_at", "inserted_at"]);

  console.log(APPLY ? "MODE: apply (delete old logs + VACUUM FULL)" : "MODE: dry-run (no deletes)");
  console.log(`retain last ${RETAIN_DAYS} days`);
  console.log(`cron time column: ${cronTimeCol}`);
  console.log(`net time column: ${netTimeCol}`);

  const beforeDb = await dbSize(db);
  const beforeCron = await relationSize(db, "cron.job_run_details");
  const beforeNet = await relationSize(db, "net._http_response");
  const cronSplit = await countSplit(db, "cron.job_run_details", cronTimeCol);
  const netSplit = await countSplit(db, "net._http_response", netTimeCol);

  console.log("\n=== Before ===");
  console.log({
    database: beforeDb.pretty,
    cron_job_run_details: beforeCron.pretty,
    net_http_response: beforeNet.pretty,
    cron: cronSplit,
    net: netSplit,
  });

  let cronDeleted = 0;
  let netDeleted = 0;
  if (APPLY) {
    console.log("\n=== Deleting old rows ===");
    cronDeleted = await deleteOldBatches(db, "cron.job_run_details", cronTimeCol, "cron.job_run_details");
    netDeleted = await deleteOldBatches(db, "net._http_response", netTimeCol, "net._http_response");

    console.log("\n=== VACUUM FULL (reclaim disk) ===");
    await db.query(`VACUUM FULL cron.job_run_details`);
    console.log("  vacuumed cron.job_run_details");
    await db.query(`VACUUM FULL net._http_response`);
    console.log("  vacuumed net._http_response");
  }

  if (SCHEDULE) {
    console.log("\n=== Schedule daily retention ===");
    await scheduleRetention(db);
  }

  const afterDb = await dbSize(db);
  const afterCron = await relationSize(db, "cron.job_run_details");
  const afterNet = await relationSize(db, "net._http_response");
  const cronAfter = await countSplit(db, "cron.job_run_details", cronTimeCol);
  const netAfter = await countSplit(db, "net._http_response", netTimeCol);

  const report = {
    ok: true,
    mode: APPLY ? "apply" : "dry-run",
    retainDays: RETAIN_DAYS,
    cronDeleted,
    netDeleted,
    databaseBefore: beforeDb.pretty,
    databaseAfter: afterDb.pretty,
    cronBefore: beforeCron.pretty,
    cronAfter: afterCron.pretty,
    netBefore: beforeNet.pretty,
    netAfter: afterNet.pretty,
    cronRowsAfter: cronAfter,
    netRowsAfter: netAfter,
    scheduled: SCHEDULE ? RETENTION_JOB : false,
  };
  console.log("\n=== RESULT ===");
  console.log(JSON.stringify(report, null, 2));
  if (!APPLY) {
    console.log("\nRe-run with --apply to delete old logs and VACUUM FULL.");
  }
  if (!SCHEDULE) {
    console.log("Re-run with --schedule to install the daily 14-day retention job.");
  }

  await db.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
