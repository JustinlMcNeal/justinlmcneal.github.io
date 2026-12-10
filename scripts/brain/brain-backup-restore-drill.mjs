#!/usr/bin/env node
/**
 * KK Brain backup + transactional restore drill
 * (brain/09-trust-and-seatbelts phase 5; run live in gated phase 11).
 *
 * What it proves: every live public.brain_* base table can be dumped to disk
 * and restored row-for-row from that dump, verified by row count + SHA-256,
 * WITHOUT ever replacing production data. The restore runs inside one
 * transaction that is ALWAYS rolled back.
 *
 * Usage:
 *   node scripts/brain/brain-backup-restore-drill.mjs --dry-spec   # offline: prints FK order + backup dir, zero DB connection
 *   node scripts/brain/brain-backup-restore-drill.mjs              # live drill (gated phase 11 only)
 *   node scripts/brain/brain-backup-restore-drill.mjs --json       # live drill, JSON summary only
 *
 * Live flow:
 *   1. Discover existing public.brain_* base tables + FK edges (pg_catalog).
 *   2. Dump each table to ~/.kk-brain-backups/<stamp>/<table>.json (OUTSIDE git)
 *      with row count + SHA-256 of a canonical row text; write manifest.json.
 *   3. BEGIN -> ALTER TABLE ... DISABLE TRIGGER USER (all tables)
 *      -> child-first DELETE -> parent-first re-INSERT from the dump file
 *      -> ALTER TABLE ... ENABLE TRIGGER USER -> count + SHA-256 verify.
 *   4. ROLLBACK unconditionally (finally), then re-count live tables and
 *      confirm they still match the pre-drill counts.
 *
 * Secrets: reads .env / .env.local through process.env for connectPgClient();
 * never prints a password or connection string. Dumps never go in the repo.
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const BACKUP_ROOT = join(homedir(), ".kk-brain-backups");

/**
 * Known brain tables, parent-first (FK order from supabase/migrations/*brain*.sql).
 * Live runs recompute this from pg_constraint and only use tables that exist.
 *   brain_decision_events.decision_id   -> brain_decisions
 *   brain_metric_snapshots.decision_id  -> brain_decisions
 *   brain_experiments.decision_id       -> brain_decisions
 *   brain_experiments.act_log_id        -> brain_act_log
 *   brain_experiments.baseline/after_snapshot_id -> brain_metric_snapshots
 */
const SPEC_PARENT_FIRST = [
  "brain_notifications",
  "brain_act_log",
  "brain_decisions",
  "brain_settings",
  "brain_sku_scores",
  "brain_sku_score_history",
  "brain_decision_events",
  "brain_metric_snapshots",
  "brain_experiments",
];

const argv = process.argv.slice(2);
const hasFlag = (f) => argv.includes(f);
const JSON_ONLY = hasFlag("--json");
const log = (...a) => {
  if (!JSON_ONLY) console.log(...a);
};

function assertOutsideRepo(dir) {
  const a = resolve(dir).toLowerCase() + sep;
  const r = ROOT.toLowerCase() + sep;
  if (a.startsWith(r)) throw new Error("backup dir must be outside the git repo");
}

function drySpec() {
  assertOutsideRepo(BACKUP_ROOT);
  const out = {
    ok: true,
    mode: "dry-spec",
    db_connection: false,
    backup_dir: BACKUP_ROOT,
    backup_dir_outside_repo: true,
    tables_parent_first: SPEC_PARENT_FIRST,
    delete_order_child_first: [...SPEC_PARENT_FIRST].reverse(),
    steps: [
      "discover public.brain_* base tables + FK edges (live, recomputed)",
      "dump each table to <backup_dir>/<stamp>/<table>.json with row count + sha256",
      "BEGIN",
      "ALTER TABLE ... DISABLE TRIGGER USER (every table)",
      "DELETE child-first",
      "INSERT parent-first from dump (jsonb_populate_recordset)",
      "ALTER TABLE ... ENABLE TRIGGER USER",
      "verify row count + sha256 per table",
      "ROLLBACK (unconditional, in finally)",
      "post-rollback live count check vs pre-drill counts",
    ],
  };
  console.log(JSON.stringify(out, null, 2));
}

function loadEnv() {
  for (const name of [".env", ".env.local"]) {
    let text;
    try {
      text = readFileSync(join(ROOT, name), "utf8");
    } catch {
      continue;
    }
    for (const line of text.split(/\r?\n/)) {
      const t = line.trim();
      if (!t || t.startsWith("#")) continue;
      const m = t.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "").trim();
    }
  }
}

const qi = (name) => '"' + String(name).replace(/"/g, '""') + '"';
const sha256 = (s) => createHash("sha256").update(s, "utf8").digest("hex");

/** Canonical per-table digest computed inside Postgres (same SQL pre + post restore). */
async function tableDigest(client, table) {
  const { rows } = await client.query(
    "SELECT count(*)::bigint AS n, " +
      "encode(sha256(convert_to(COALESCE(string_agg(to_jsonb(t)::text, E'\\n' ORDER BY to_jsonb(t)::text), ''), 'UTF8')), 'hex') AS h " +
      "FROM public." + qi(table) + " t",
  );
  return { rows: Number(rows[0].n), sha256: rows[0].h };
}

async function discover(client) {
  const { rows: tbls } = await client.query(
    "SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace " +
      "WHERE n.nspname = 'public' AND c.relkind IN ('r','p') AND c.relname LIKE 'brain\\_%' ORDER BY c.relname",
  );
  const names = tbls.map((r) => r.relname);
  const set = new Set(names);
  const { rows: fks } = await client.query(
    "SELECT ch.relname AS child, pa.relname AS parent FROM pg_constraint k " +
      "JOIN pg_class ch ON ch.oid = k.conrelid JOIN pg_namespace cn ON cn.oid = ch.relnamespace " +
      "JOIN pg_class pa ON pa.oid = k.confrelid JOIN pg_namespace pn ON pn.oid = pa.relnamespace " +
      "WHERE k.contype = 'f' AND cn.nspname = 'public' AND pn.nspname = 'public' " +
      "AND ch.relname LIKE 'brain\\_%' AND pa.relname LIKE 'brain\\_%'",
  );
  // Topological sort (parents first); self-references ignored.
  const deps = new Map(names.map((n) => [n, new Set()]));
  for (const { child, parent } of fks) {
    if (child !== parent && set.has(child) && set.has(parent)) deps.get(child).add(parent);
  }
  const order = [];
  const done = new Set();
  const visiting = new Set();
  const visit = (n) => {
    if (done.has(n)) return;
    if (visiting.has(n)) throw new Error("FK cycle detected at " + n);
    visiting.add(n);
    for (const p of [...deps.get(n)].sort()) visit(p);
    visiting.delete(n);
    done.add(n);
    order.push(n);
  };
  for (const n of [...names].sort()) visit(n);
  return { order, fks };
}

async function insertColumns(client, table) {
  const { rows } = await client.query(
    "SELECT a.attname FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid " +
      "JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relname = $1 " +
      "AND a.attnum > 0 AND NOT a.attisdropped AND a.attgenerated = '' ORDER BY a.attnum",
    [table],
  );
  return rows.map((r) => r.attname);
}

async function liveDrill() {
  loadEnv();
  assertOutsideRepo(BACKUP_ROOT);
  const { connectPgClient } = await import("../supabase/dbConnect.mjs");
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const dir = join(BACKUP_ROOT, stamp);
  mkdirSync(dir, { recursive: true });

  const client = await connectPgClient();
  const summary = { ok: false, mode: "live", backup_dir: dir, tables: [], rolled_back: false, post_rollback_ok: false };
  let inTx = false;
  let pre = null;
  try {
    const { order } = await discover(client);
    if (order.length === 0) throw new Error("no public.brain_* tables found");
    summary.order_parent_first = order;

    // 1) Dump + baseline digests (outside any transaction).
    pre = {};
    for (const t of order) {
      // Dump as Postgres jsonb TEXT (cast ::text), not a parsed JS value. node-postgres
      // parses jsonb into JS objects, and JSON.stringify then drops trailing zeros from
      // jsonb numbers (e.g. 26.20 -> 26.2). jsonb keeps numeric scale, so that made the
      // brain_decisions digest differ after re-insert (brain/20 phase 10). ::text keeps
      // the exact stored bytes; nothing is normalized or excluded from the comparison.
      const { rows } = await client.query("SELECT COALESCE(jsonb_agg(to_jsonb(x)), '[]'::jsonb)::text AS j FROM public." + qi(t) + " x");
      const body = rows[0].j; // already Postgres jsonb text
      const file = join(dir, t + ".json");
      writeFileSync(file, body, "utf8");
      const d = await tableDigest(client, t);
      pre[t] = { ...d, file_sha256: sha256(body), file };
      log("dumped " + t + ": " + d.rows + " rows");
    }
    writeFileSync(join(dir, "manifest.json"), JSON.stringify({ stamp, order, tables: pre }, null, 2), "utf8");

    // 2) Transactional restore drill (always rolled back below).
    await client.query("BEGIN");
    inTx = true;
    await client.query("SET LOCAL statement_timeout = '120s'");
    for (const t of order) await client.query("ALTER TABLE public." + qi(t) + " DISABLE TRIGGER USER");
    for (const t of [...order].reverse()) await client.query("DELETE FROM public." + qi(t));
    for (const t of order) {
      const body = readFileSync(pre[t].file, "utf8");
      if (sha256(body) !== pre[t].file_sha256) throw new Error("dump file hash changed for " + t);
      const cols = (await insertColumns(client, t)).map(qi).join(", ");
      await client.query(
        "INSERT INTO public." + qi(t) + " (" + cols + ") SELECT " + cols +
          " FROM jsonb_populate_recordset(NULL::public." + qi(t) + ", $1::jsonb)",
        [body],
      );
    }
    for (const t of order) await client.query("ALTER TABLE public." + qi(t) + " ENABLE TRIGGER USER");
    let allMatch = true;
    for (const t of order) {
      const d = await tableDigest(client, t);
      const shaOk = d.sha256 === pre[t].sha256;
      const match = d.rows === pre[t].rows && shaOk;
      if (!match) allMatch = false;
      summary.tables.push({ table: t, rows: pre[t].rows, restored_rows: d.rows, sha256_match: shaOk, match });
      log((match ? "OK    " : "DRIFT ") + t + ": " + pre[t].rows + " -> " + d.rows + " rows, sha256 " + (shaOk ? "match" : "MISMATCH"));
    }
    summary.restore_verified = allMatch;
  } catch (e) {
    summary.error = String(e?.message || e);
  } finally {
    if (inTx) {
      try {
        await client.query("ROLLBACK");
        summary.rolled_back = true;
      } catch (e) {
        summary.rollback_error = String(e?.message || e);
      }
    }
  }

  try {
    if (pre) {
      let liveOk = true;
      for (const t of Object.keys(pre)) {
        const d = await tableDigest(client, t);
        // Concurrent writers may add rows; a drop means the rollback did not hold.
        if (d.rows < pre[t].rows) liveOk = false;
      }
      summary.post_rollback_ok = liveOk && summary.rolled_back;
    }
  } finally {
    await client.end();
  }
  summary.ok = Boolean(summary.restore_verified && summary.rolled_back && summary.post_rollback_ok);
  console.log(JSON.stringify(summary, null, JSON_ONLY ? 0 : 2));
  if (!summary.ok) process.exitCode = 1;
}

if (hasFlag("--dry-spec")) {
  drySpec();
} else {
  liveDrill().catch((e) => {
    console.error("brain-backup-restore-drill failed: " + String(e?.message || e));
    process.exitCode = 1;
  });
}
