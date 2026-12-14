#!/usr/bin/env node
/**
 * brain/52-listing-create-after-receive phase 7 live proof.
 * Never prints tokens, keys or emails. Writes only: settings_update (listing_create_auto flag + cap),
 * pulse runs of listing_create_after_receive (guarded), one dry_run listing_create_auto hold probe.
 */
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { connectPgClient } from "../supabase/dbConnect.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const env = { ...process.env };
for (const f of [".env", ".env.local"]) {
  let txt = ""; try { txt = readFileSync(join(ROOT, f), "utf8"); } catch { continue; }
  for (const line of txt.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!m) continue;
    const val = m[2].replace(/^["']|["']$/g, "").trim();
    if (val && (!env[m[1]] || !String(env[m[1]]).trim())) env[m[1]] = val;
  }
}
Object.assign(process.env, env);
const pg = await connectPgClient();
const Q = async (s, p = []) => (await pg.query(s, p)).rows;
const out = { ok: false, steps: {} };
const START = new Date().toISOString();
out.start = START;
let anon = null, token = null;

async function cron(fn, body) {
  const r = await fetch(env.SUPABASE_URL + "/functions/v1/" + fn, { method: "POST", headers: { "Content-Type": "application/json", "x-cron-secret": env.CRON_SECRET }, body: JSON.stringify(body) });
  const t = await r.text(); let d = null; try { d = JSON.parse(t); } catch {}
  return { status: r.status, data: d ?? t.slice(0, 300) };
}
async function admin(body) {
  const r = await fetch(env.SUPABASE_URL + "/functions/v1/brain-safe-act", { method: "POST", headers: { Authorization: "Bearer " + token, apikey: env.SUPABASE_ANON_KEY, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { status: r.status, data: await r.json().catch(() => ({})) };
}
const settings = async () => (await Q("SELECT acts_enabled, away_mode, act_type_enabled->'listing_create_auto' AS lca, daily_caps->'listing_create_auto' AS cap, act_type_enabled->'listing_create' AS lc, daily_caps->'listing_create' AS lc_cap FROM brain_settings WHERE id=1"))[0];
const snap = async () => ({
  queue: await Q("SELECT status, count(*)::int n FROM brain_listing_create_queue GROUP BY 1 ORDER BY 1"),
  queue_pre_go_live: (await Q("SELECT count(*)::int n FROM brain_listing_create_queue q JOIN parcel_imports pi ON pi.id = q.import_id, brain_listing_create_config c WHERE pi.inventory_received_at < c.go_live_at"))[0].n,
  ebay_status: await Q("SELECT ebay_status, count(*)::int n FROM products WHERE is_active GROUP BY 1 ORDER BY 1"),
  kk0034: (await Q("SELECT code, ebay_status, ebay_do_not_list FROM products WHERE code='KK-0034'"))[0],
  act_rows_since: (await Q("SELECT count(*)::int n FROM brain_act_log WHERE created_at >= $1 AND act_type LIKE 'listing_create%'", [START]))[0].n,
  listing_create_bells_since: (await Q("SELECT count(*)::int n FROM brain_notifications WHERE created_at >= $1 AND theme='listing_create'", [START]))[0].n,
  health_bells_since: (await Q("SELECT count(*)::int n FROM brain_notifications WHERE created_at >= $1 AND dedupe_key LIKE 'listing-create-after-receive-fail:%'", [START]))[0].n,
});
const brief = (r) => { const d = r.data && typeof r.data === "object" ? r.data : {}; const { rows, results, items, ...rest } = d; return { status: r.status, ...rest, results: Array.isArray(results) ? results.length : undefined, rows: Array.isArray(rows) ? rows.length : undefined, items: Array.isArray(items) ? items.length : undefined }; };

try {
  const go = (await Q("SELECT go_live_at FROM brain_listing_create_config"))[0]?.go_live_at;
  out.go_live_at = go;
  out.steps.settings_before = await settings();
  out.steps.before = await snap();
  out.steps.candidates_post_go_live = (await Q("SELECT count(DISTINCT sl.product_id)::int n FROM stock_ledger sl JOIN parcel_imports pi ON pi.id::text = sl.reference_id::text, brain_listing_create_config c WHERE sl.reason='parcel_receive' AND pi.inventory_received_at >= c.go_live_at"))[0].n;
  out.steps.parcels_received_post_go_live = (await Q("SELECT count(*)::int n FROM parcel_imports pi, brain_listing_create_config c WHERE pi.inventory_received_at >= c.go_live_at"))[0].n;
  out.steps.draft_products = await Q("SELECT code, ebay_do_not_list FROM products WHERE ebay_status='draft'");

  // 1) settings_update: flag on, cap 10
  const svc = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
  const { rows: admins } = await pg.query("SELECT email FROM auth.users WHERE COALESCE((raw_app_meta_data->>'is_admin')::boolean,false)=true ORDER BY created_at LIMIT 1");
  if (!admins.length) throw new Error("no admin user");
  const { data: link, error: lErr } = await svc.auth.admin.generateLink({ type: "magiclink", email: admins[0].email });
  if (lErr) throw lErr;
  anon = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data: sess, error: vErr } = await anon.auth.verifyOtp({ token_hash: link?.properties?.hashed_token, type: "magiclink" });
  if (vErr) throw vErr;
  token = sess.session.access_token;
  const su = await admin({ mode: "settings_update", act_type_enabled: { listing_create_auto: true }, daily_caps: { listing_create_auto: 10 }, is_test: true });
  out.steps.settings_update = { status: su.status, ok: su.data.ok, error: su.data.error ?? null, decision_id: su.data.decision_id ?? null };
  out.steps.settings_after_update = await settings();

  // 2) dry run, live run 1, live run 2
  out.steps.dry_run = brief(await cron("brain-ebay-pulse", { mode: "listing_create_after_receive", dry_run: true }));
  out.steps.after_dry = await snap();
  out.steps.run1 = brief(await cron("brain-ebay-pulse", { mode: "listing_create_after_receive" }));
  out.steps.after_run1 = await snap();
  out.steps.run2 = brief(await cron("brain-ebay-pulse", { mode: "listing_create_after_receive" }));
  out.steps.after_run2 = await snap();

  // 3) hold/no-backfill probe on a pre-existing IP-risk product (dry_run: no write, no eBay)
  const lab = (await Q("SELECT id, code FROM products WHERE code='KK-1031'"))[0];
  if (lab) {
    const hp = await cron("brain-safe-act", { mode: "listing_create_auto", product_id: lab.id, dry_run: true });
    const d = hp.data || {};
    out.steps.ip_probe = { code: lab.code, status: hp.status, ok: d.ok, outcome: d.outcome, reason: d.reason, detail: d.detail, queue: d.queue, hold_bell: d.hold_bell, steps: d.steps, facts: { ladder: d.facts?.ladder, received_at: d.facts?.received_at } };
  }
  out.steps.final = await snap();
} catch (e) {
  out.error = String(e?.message || e);
} finally {
  out.steps.settings_final = await settings().catch(() => null);
  try { if (anon) await anon.auth.signOut(); out.steps.signed_out = true; } catch { out.steps.signed_out = false; }
  await pg.end();
  console.log(JSON.stringify(out, null, 2));
}
