import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
for (const f of [".env", ".env.local"]) { let txt=""; try { txt = readFileSync(join(ROOT, f), "utf8"); } catch { continue; }
  for (const line of txt.split(/\r?\n/)) { const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/); if (!m) continue;
    const val = m[2].replace(/^["']|["']$/g, "").trim(); if (val && (!process.env[m[1]] || !String(process.env[m[1]]).trim())) process.env[m[1]] = val; } }
const { connectPgClient } = await import("../supabase/dbConnect.mjs");

/** KK Brain pricing-ads-acts phase 12 (GATED, owner go 2026-12-09): price_preview ONLY for KK-0001 ebay_price 1999 -> 2099.
 * DB-only. Never calls price_confirm / price_undo / price_auto. Never prints tokens, keys, or emails. */
const { createClient } = await import("@supabase/supabase-js");
const env = process.env;
const PRODUCT = "1d76d383-c172-4879-a29c-fecb267c9998";
const pg = await connectPgClient();
const out = { ok: false, steps: {} };
let anon = null, token = null;
async function callFn(body) {
  const r = await fetch(env.SUPABASE_URL + "/functions/v1/brain-safe-act", { method: "POST",
    headers: { Authorization: "Bearer " + token, apikey: env.SUPABASE_ANON_KEY, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { status: r.status, data: await r.json().catch(() => ({})) };
}
try {
  const prod = (await pg.query("SELECT code, ebay_offer_id, ebay_listing_id, ebay_price_cents, ebay_ad_rate_pct, ebay_do_not_list FROM public.products WHERE id=$1", [PRODUCT])).rows[0];
  out.steps.product_before = prod;
  if (prod.ebay_do_not_list !== false) throw new Error("do-not-list not clear");
  if (Number(prod.ebay_price_cents) !== 1999) throw new Error("stored price is not 1999");
  out.steps.variants = (await pg.query("SELECT variant_id, internal_sku, ebay_cache_sku, ebay_offer_id, ebay_listing_id, ebay_listing_status FROM public.v_inventory_channel_sync_candidates WHERE product_id=$1", [PRODUCT])).rows;
  const { rows: admins } = await pg.query("SELECT email FROM auth.users WHERE COALESCE((raw_app_meta_data->>'is_admin')::boolean,false)=true ORDER BY created_at LIMIT 1");
  if (!admins.length) throw new Error("no admin user");
  const svc = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data: link, error: lErr } = await svc.auth.admin.generateLink({ type: "magiclink", email: admins[0].email });
  if (lErr) throw lErr;
  anon = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data: sess, error: vErr } = await anon.auth.verifyOtp({ token_hash: link?.properties?.hashed_token, type: "magiclink" });
  if (vErr) throw vErr;
  token = sess.session.access_token;
  const pv = await callFn({ mode: "price_preview", product_id: PRODUCT, lever: "ebay_price", price_cents: 2099, is_test: true });
  const d = pv.data || {};
  out.steps.preview = { status: pv.status, ok: d.ok, error: d.error, reason: d.reason, sku: d.sku, lever: d.lever, canonical_lever: d.canonical_lever, window_days: d.window_days, proposal: d.proposal, notification_id: d.notification_id, decision_id: d.decision_id, dedupe_key: d.dedupe_key, bell_created: d.bell_created, marketplace_calls: d.marketplace_calls, is_test: d.is_test };
  out.steps.product_after = (await pg.query("SELECT ebay_price_cents FROM public.products WHERE id=$1", [PRODUCT])).rows[0];
  out.steps.price_bells = (await pg.query("SELECT id, sku, dedupe_key, acted_at, dismissed_at FROM public.brain_notifications WHERE theme='price_draft' ORDER BY created_at DESC LIMIT 3")).rows;
  out.ok = d.ok === true && !!d.notification_id;
} catch (e) { out.error = String(e?.message || e); }
finally { try { if (anon && token) await anon.auth.signOut(); } catch {} await pg.end().catch(() => {}); }
console.log(JSON.stringify(out, null, 2));
process.exit(out.ok ? 0 : 1);