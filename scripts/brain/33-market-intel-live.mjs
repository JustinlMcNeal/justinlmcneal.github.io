#!/usr/bin/env node
/**
 * brain/33-market-intel phase 5 live paste proof. Admin JWT minted via generateLink + verifyOtp, signed out in finally.
 * Ingests one own_sales row with is_test=true, checks tables and views, then voids it. Never prints tokens, keys, or emails.
 * No eBay HTTP, no scraping, no marketplace writes.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { connectPgClient } from "../supabase/dbConnect.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const env = { ...process.env };
for (const n of [".env", ".env.local"]) {
  try {
    for (const line of readFileSync(join(ROOT, n), "utf8").split(/\r?\n/)) {
      const m = line.trim().match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
      if (m && !env[m[1]]) env[m[1]] = m[2].replace(/^["']|["']$/g, "").trim();
      if (m && !process.env[m[1]]) process.env[m[1]] = env[m[1]];
    }
  } catch { /* optional */ }
}
const out = { steps: {} };
let anon = null;
let pg = null;
let fail = false;
try {
  pg = await connectPgClient();
  const { rows: admins } = await pg.query("SELECT email FROM auth.users WHERE COALESCE((raw_app_meta_data->>'is_admin')::boolean,false)=true ORDER BY created_at LIMIT 1");
  if (!admins.length) throw new Error("no admin user");
  const svc = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data: link, error: lErr } = await svc.auth.admin.generateLink({ type: "magiclink", email: admins[0].email });
  if (lErr) throw new Error("generateLink failed");
  anon = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data: sess, error: vErr } = await anon.auth.verifyOtp({ token_hash: link?.properties?.hashed_token, type: "magiclink" });
  if (vErr || !sess?.session) throw new Error("verifyOtp failed");
  const jwt = sess.session.access_token;
  const url = env.SUPABASE_URL.replace(/\/$/, "") + "/functions/v1/brain-ebay-pulse";
  const call = async (body) => {
    const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + jwt, apikey: env.SUPABASE_ANON_KEY }, body: JSON.stringify(body) });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  const paste = "Title,SKU,Price,Sold\nKK phase5 proof test row,KK-TEST-33P5,12.99,1";
  const pre = await call({ mode: "comps_ingest", source: "own_sales", label: "plan33 phase5 live proof", is_test: true, paste, dry_run: true });
  out.steps.dry_run = { status: pre.status, ok: pre.body?.ok, row_count: pre.body?.row_count, written: pre.body?.written };
  const ing = await call({ mode: "comps_ingest", source: "own_sales", label: "plan33 phase5 live proof", is_test: true, paste });
  const importId = ing.body?.import_id;
  out.steps.ingest = { status: ing.status, ok: ing.body?.ok, import_id: importId, row_count: ing.body?.row_count, written: ing.body?.written, proposed: (ing.body?.proposed || []).length, error: ing.body?.error };
  if (!importId) throw new Error("ingest failed: " + (ing.body?.error || ing.status));
  const q = async (sql, p = []) => (await pg.query(sql, p)).rows;
  out.steps.tables = (await q("SELECT (SELECT count(*)::int FROM brain_market_imports WHERE id=$1 AND is_test) AS test_imports, (SELECT count(*)::int FROM brain_market_comps WHERE import_id=$1) AS comps, (SELECT count(*)::int FROM brain_decisions WHERE dedupe_key LIKE '%KK-TEST-33P5%') AS decisions", [importId]))[0];
  out.steps.views = (await q("SELECT (SELECT count(*)::int FROM v_brain_market_comps_live WHERE import_id=$1) AS live_has_test_row, (SELECT count(*)::int FROM v_brain_market_comps_live) AS comps_live, (SELECT count(*)::int FROM v_brain_market_price_position) AS price_position, (SELECT count(*)::int FROM v_brain_market_title_gaps) AS title_gaps, (SELECT count(*)::int FROM v_brain_market_own_demand) AS own_demand", [importId]))[0];
  const vd = await call({ mode: "comps_void", import_id: importId, reason: "plan33 phase5 proof cleanup" });
  out.steps.void = { status: vd.status, ok: vd.body?.ok, imports_voided: vd.body?.imports_voided, comps_voided: vd.body?.comps_voided };
  out.steps.after_void = (await q("SELECT (SELECT count(*)::int FROM brain_market_imports WHERE id=$1 AND voided_at IS NOT NULL) AS import_voided, (SELECT count(*)::int FROM brain_market_comps WHERE import_id=$1 AND voided_at IS NULL) AS comps_unvoided", [importId]))[0];
  fail = !(out.steps.ingest.ok && out.steps.tables.comps === 1 && out.steps.views.live_has_test_row === 0 && out.steps.void.ok && out.steps.after_void.import_voided === 1 && out.steps.after_void.comps_unvoided === 0);
} catch (e) {
  out.error = String(e?.message || e);
  fail = true;
} finally {
  try { if (anon) await anon.auth.signOut(); out.steps.signed_out = true; } catch { out.steps.signed_out = false; }
  try { if (pg) await pg.end(); } catch { /* ignore */ }
}
console.log(JSON.stringify(out, null, 1));
console.log(fail ? "LIVE_PROOF_FAILED" : "LIVE_PROOF_PASSED");
process.exit(fail ? 1 : 0);

