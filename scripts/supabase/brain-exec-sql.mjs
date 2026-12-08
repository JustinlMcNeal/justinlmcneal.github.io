#!/usr/bin/env node
/**
 * Generic Supabase Postgres runner & RLS/security verifier for KK Brain plans.
 * Reads .env / .env.local (never prints secrets) and connects via connectPgClient().
 *
 * Usage:
 *   node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20261219_brain_sku_scores.sql
 *   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-sku-score-selftest.sql --expect-error brain_sku_score_selftest_passed
 *   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-sku-score-check.sql --split
 *   node scripts/supabase/brain-exec-sql.mjs --query "select jobid, jobname, schedule, active from cron.job"
 *   node scripts/supabase/brain-exec-sql.mjs --audit-rls brain_sku_scores,brain_sku_score_history --views v_brain_sku_scores_heat
 */
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPgClient } from "./dbConnect.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");

function loadEnv() {
  for (const name of [".env", ".env.local"]) {
    try {
      for (const line of readFileSync(join(ROOT, name), "utf8").split(/\r?\n/)) {
        const t = line.trim();
        if (!t || t.startsWith("#")) continue;
        const m = t.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
        if (m && !process.env[m[1]]) {
          process.env[m[1]] = m[2].replace(/^["']|["']$/g, "").trim();
        }
      }
    } catch {
      // optional
    }
  }
}

function argVal(flag) {
  const i = process.argv.indexOf(flag);
  if (i === -1 || i + 1 >= process.argv.length) return null;
  return process.argv[i + 1];
}

function hasFlag(flag) {
  return process.argv.includes(flag);
}

/**
 * Split SQL on top-level semicolons while respecting -- line comments,
 * /* block comments * /, 'single-quoted' strings, "double-quoted" identifiers,
 * and $tag$dollar-quoted$tag$ blocks.
 */
function splitSqlStatements(sql) {
  const stmts = [];
  let cur = "";
  let i = 0;
  let inSingle = false;
  let inDouble = false;
  let inLineComment = false;
  let blockDepth = 0;
  let dollarTag = null;

  while (i < sql.length) {
    const ch = sql[i];
    const next = sql[i + 1];

    if (inLineComment) {
      cur += ch;
      if (ch === "\n") inLineComment = false;
      i += 1;
      continue;
    }

    if (blockDepth > 0) {
      if (ch === "/" && next === "*") {
        blockDepth += 1;
        cur += "/*";
        i += 2;
        continue;
      }
      if (ch === "*" && next === "/") {
        blockDepth -= 1;
        cur += "*/";
        i += 2;
        continue;
      }
      cur += ch;
      i += 1;
      continue;
    }

    if (dollarTag !== null) {
      if (sql.startsWith(dollarTag, i)) {
        cur += dollarTag;
        i += dollarTag.length;
        dollarTag = null;
        continue;
      }
      cur += ch;
      i += 1;
      continue;
    }

    if (inSingle) {
      cur += ch;
      if (ch === "'" && next === "'") {
        cur += "'";
        i += 2;
        continue;
      }
      if (ch === "'") inSingle = false;
      i += 1;
      continue;
    }

    if (inDouble) {
      cur += ch;
      if (ch === '"' && next === '"') {
        cur += '"';
        i += 2;
        continue;
      }
      if (ch === '"') inDouble = false;
      i += 1;
      continue;
    }

    if (ch === "-" && next === "-") {
      inLineComment = true;
      cur += "--";
      i += 2;
      continue;
    }
    if (ch === "/" && next === "*") {
      blockDepth = 1;
      cur += "/*";
      i += 2;
      continue;
    }
    if (ch === "'") {
      inSingle = true;
      cur += ch;
      i += 1;
      continue;
    }
    if (ch === '"') {
      inDouble = true;
      cur += ch;
      i += 1;
      continue;
    }
    if (ch === "$") {
      const m = sql.slice(i).match(/^\$([A-Za-z_][A-Za-z0-9_]*)?\$/);
      if (m) {
        dollarTag = m[0];
        cur += dollarTag;
        i += dollarTag.length;
        continue;
      }
    }

    if (ch === ";") {
      const trimmed = cur.replace(/^\s*(--[^\n]*\n\s*)*/g, "").trim();
      if (trimmed) stmts.push(cur.trim());
      cur = "";
      i += 1;
      continue;
    }

    cur += ch;
    i += 1;
  }

  const tail = cur.replace(/^\s*(--[^\n]*\n\s*)*/g, "").trim();
  if (tail) stmts.push(cur.trim());
  return stmts;
}

function assertIdent(name) {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
    throw new Error(`Invalid SQL identifier: ${name}`);
  }
  return name;
}

async function runAuditRls(client, tablesRaw, viewsRaw) {
  const tables = (tablesRaw || "").split(",").map((s) => s.trim()).filter(Boolean).map(assertIdent);
  const views = (viewsRaw || "").split(",").map((s) => s.trim()).filter(Boolean).map(assertIdent);
  const allRels = [...tables, ...views];
  if (allRels.length === 0) throw new Error("--audit-rls requires at least one table or --views");

  let failures = 0;
  const fail = (msg) => {
    failures += 1;
    console.error(`FAIL: ${msg}`);
  };
  const pass = (msg) => console.log(`OK:   ${msg}`);

  for (const t of tables) {
    const r = await client.query(
      `SELECT c.relkind, c.relrowsecurity, c.relforcerowsecurity
       FROM pg_class c
       JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND c.relname = $1`,
      [t],
    );
    if (r.rows.length === 0) {
      fail(`table public.${t} does not exist`);
      continue;
    }
    if (!r.rows[0].relrowsecurity) fail(`table public.${t} does NOT have RLS enabled`);
    else pass(`table public.${t} has RLS enabled`);

    const pol = await client.query(
      `SELECT policyname, cmd, roles::text AS roles, qual
       FROM pg_policies WHERE schemaname = 'public' AND tablename = $1 ORDER BY policyname`,
      [t],
    );
    if (pol.rows.length === 0) fail(`table public.${t} has 0 RLS policies`);
    else pass(`table public.${t} policies: ${pol.rows.map((p) => `${p.policyname}(${p.cmd})`).join(", ")}`);
  }

  for (const v of views) {
    const r = await client.query(
      `SELECT c.relkind, COALESCE(c.reloptions, ARRAY[]::text[]) AS reloptions
       FROM pg_class c
       JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND c.relname = $1`,
      [v],
    );
    if (r.rows.length === 0) {
      fail(`view public.${v} does not exist`);
      continue;
    }
    const opts = r.rows[0].reloptions || [];
    if (!opts.includes("security_invoker=true")) {
      fail(`view public.${v} missing security_invoker=true (reloptions=${JSON.stringify(opts)})`);
    } else {
      pass(`view public.${v} has security_invoker=true`);
    }
  }

  for (const rel of allRels) {
    const p = await client.query(
      `SELECT
         has_table_privilege('anon', 'public.' || $1, 'SELECT') AS anon_sel,
         has_table_privilege('anon', 'public.' || $1, 'INSERT') AS anon_ins,
         has_table_privilege('anon', 'public.' || $1, 'UPDATE') AS anon_upd,
         has_table_privilege('anon', 'public.' || $1, 'DELETE') AS anon_del,
         has_table_privilege('public', 'public.' || $1, 'SELECT') AS pub_sel,
         has_table_privilege('authenticated', 'public.' || $1, 'SELECT') AS auth_sel,
         has_table_privilege('authenticated', 'public.' || $1, 'INSERT') AS auth_ins,
         has_table_privilege('authenticated', 'public.' || $1, 'UPDATE') AS auth_upd,
         has_table_privilege('authenticated', 'public.' || $1, 'DELETE') AS auth_del`,
      [rel],
    );
    const row = p.rows[0];
    if (row.anon_sel || row.anon_ins || row.anon_upd || row.anon_del || row.pub_sel) {
      fail(`public.${rel} leaks privileges to anon/PUBLIC: ${JSON.stringify(row)}`);
    } else if (!row.auth_sel || row.auth_ins || row.auth_upd || row.auth_del) {
      fail(`public.${rel} unexpected authenticated grants (want SELECT only): ${JSON.stringify(row)}`);
    } else {
      pass(`public.${rel} grants: anon/PUBLIC denied, authenticated SELECT-only`);
    }
  }

  // Test non-admin authenticated query inside a rolled-back transaction.
  await client.query("BEGIN");
  try {
    await client.query("SET LOCAL ROLE authenticated");
    await client.query(
      `SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000000","role":"authenticated","app_metadata":{"is_admin":false}}', true)`,
    );
    for (const rel of allRels) {
      const r = await client.query(`SELECT count(*)::int AS n FROM public.${rel}`);
      const n = r.rows[0]?.n ?? -1;
      if (n !== 0) fail(`non-admin authenticated read ${n} rows from public.${rel} (expected 0)`);
      else pass(`non-admin authenticated SELECT on public.${rel} returned 0 rows`);
    }
  } finally {
    await client.query("ROLLBACK");
  }

  // Live HTTP PostgREST probe with SUPABASE_ANON_KEY.
  const sbUrl = process.env.SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY;
  if (sbUrl && anonKey) {
    for (const rel of allRels) {
      const resp = await fetch(`${sbUrl.replace(/\/$/, "")}/rest/v1/${rel}?select=*&limit=1`, {
        headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` },
      });
      if (resp.status === 401 || resp.status === 403) {
        pass(`REST anon probe public.${rel} -> HTTP ${resp.status} (denied)`);
      } else {
        const txt = await resp.text().catch(() => "");
        fail(`REST anon probe public.${rel} -> HTTP ${resp.status} (expected 401/403): ${txt.slice(0, 160)}`);
      }
    }
  } else {
    fail("SUPABASE_URL or SUPABASE_ANON_KEY missing; could not run REST anon probe");
  }

  if (failures > 0) {
    throw new Error(`RLS audit failed (${failures} failure(s))`);
  }
  console.log("RLS_AUDIT_PASSED");
}

loadEnv();

const fileArg = argVal("--file");
const queryArg = argVal("--query");
const expectError = argVal("--expect-error");
const splitMode = hasFlag("--split");
const auditRls = argVal("--audit-rls");
const viewsArg = argVal("--views");

if (!fileArg && !queryArg && !auditRls) {
  console.error("Usage: brain-exec-sql.mjs (--file <path> [--expect-error <msg> | --split] | --query <sql> | --audit-rls <tables> [--views <views>])");
  process.exit(2);
}

const client = await connectPgClient();
try {
  if (auditRls) {
    await runAuditRls(client, auditRls, viewsArg);
  } else if (queryArg) {
    const res = await client.query(queryArg);
    console.log(JSON.stringify(res.rows ?? [], null, 2));
  } else if (fileArg) {
    const abs = resolve(ROOT, fileArg);
    const sql = readFileSync(abs, "utf8");
    if (expectError) {
      let thrown = null;
      try {
        await client.query(sql);
      } catch (err) {
        thrown = err;
      }
      if (!thrown) {
        console.error(`FAIL: ${fileArg} completed without raising expected error "${expectError}"`);
        process.exit(1);
      }
      const msg = String(thrown.message || thrown);
      if (!msg.includes(expectError)) {
        console.error(`FAIL: ${fileArg} raised unexpected error: ${msg}`);
        process.exit(1);
      }
      console.log(`PASS: ${fileArg} rolled back with expected message: ${msg}`);
    } else if (splitMode) {
      const stmts = splitSqlStatements(sql);
      console.log(`Running ${stmts.length} statement(s) from ${fileArg}:`);
      for (let i = 0; i < stmts.length; i += 1) {
        const res = await client.query(stmts[i]);
        const head = stmts[i].split(/\r?\n/).find((l) => l.trim() && !l.trim().startsWith("--")) || stmts[i];
        console.log(`\n--- [${i + 1}/${stmts.length}] ${head.slice(0, 90)} ---`);
        console.log(JSON.stringify(res.rows ?? [], null, 2));
      }
    } else {
      const res = await client.query(sql);
      console.log(`APPLIED: ${fileArg} (rows=${res?.rows?.length ?? 0})`);
      if (res?.rows?.length) console.log(JSON.stringify(res.rows, null, 2));
    }
  }
} finally {
  await client.end();
}
