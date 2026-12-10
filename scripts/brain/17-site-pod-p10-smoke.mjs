import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
for (const f of [".env", ".env.local"]) { let txt=""; try { txt = readFileSync(join(ROOT, f), "utf8"); } catch { continue; }
  for (const line of txt.split(/\r?\n/)) { const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/); if (!m) continue;
    const val = m[2].replace(/^["']|["']$/g, "").trim(); if (val && (!process.env[m[1]] || !String(process.env[m[1]]).trim())) process.env[m[1]] = val; } }
const { connectPgClient } = await import("../supabase/dbConnect.mjs");

/** KK Brain site-pod phase 10 (GATED, owner go "GO YOU PICK" 2026-12-09 18:57 ET): live site smoke.
 * ONE fire sale on KK-0099 (preview -> confirm -> undo) and ONE site_only_backorder flag on KK-1013 (on -> off).
 * is_test true on every call. No marketplace call. Never prints tokens, keys, or emails.
 * Usage: node scripts/brain/17-site-pod-p10-smoke.mjs [--check-only] */
const { createClient } = await import("@supabase/supabase-js");
const env = process.env;
const CHECK_ONLY = process.argv.includes("--check-only");
const FIRE = "KK-0099", FLAG = "KK-1013";
const pg = await connectPgClient();
const out = { ok: false, check_only: CHECK_ONLY, steps: {} };
let anon = null, token = null;
async function callFn(body) {
  const r = await fetch(env.SUPABASE_URL + "/functions/v1/brain-ebay-pulse", { method: "POST",
    headers: { Authorization: "Bearer " + token, apikey: env.SUPABASE_ANON_KEY, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { status: r.status, data: await r.json().catch(() => ({})) };
}
const prodQ = "SELECT id, code, name, price, unit_cost, is_active, ebay_status, ebay_listing_id, ebay_do_not_list, site_only_backorder, (SELECT COALESCE(sum(stock),0) FROM public.product_variants v WHERE v.product_id=p.id AND v.is_active IS NOT FALSE) AS site_stock FROM public.products p WHERE code=$1";
const mktQ = "SELECT variant_id, internal_sku, ebay_listing_id, ebay_current_qty, ebay_available_qty, ebay_listing_status, amazon_listing_id, amazon_current_qty, amazon_listing_status FROM public.v_inventory_channel_sync_candidates WHERE product_id=$1 ORDER BY variant_id";
const promoQ = "SELECT id, code, is_active, value, type, scope_type, scope_data, start_date, end_date FROM public.promotions WHERE is_active AND scope_type='product' AND $1::uuid = ANY(scope_data)";
async function snap(code) { const p = (await pg.query(prodQ, [code])).rows[0]; if (!p) throw new Error("missing " + code); return { p, mkt: (await pg.query(mktQ, [p.id])).rows }; }
let promoId = null, flagOn = false;
try {
  const f0 = await snap(FIRE), b0 = await snap(FLAG);
  out.steps.before = { fire: f0, flag: b0, fire_active_promos: (await pg.query(promoQ, [f0.p.id])).rows };
  if (f0.p.ebay_do_not_list !== false || b0.p.ebay_do_not_list !== false) throw new Error("ebay_do_not_list not false");
  if (!(Number(f0.p.site_stock) > 0)) throw new Error("KK-0099 no site stock");
  if (out.steps.before.fire_active_promos.length) throw new Error("KK-0099 already has an active product promo");
  if (b0.p.site_only_backorder !== false) throw new Error("KK-1013 site_only_backorder not false");
  if (b0.mkt.some(r => r.ebay_listing_id || r.amazon_listing_id) || b0.p.ebay_listing_id) throw new Error("KK-1013 has a marketplace listing id");
  if (CHECK_ONLY) { out.ok = true; throw null; }
  const { rows: admins } = await pg.query("SELECT email FROM auth.users WHERE COALESCE((raw_app_meta_data->>'is_admin')::boolean,false)=true ORDER BY created_at LIMIT 1");
  if (!admins.length) throw new Error("no admin user");
  const svc = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data: link, error: lErr } = await svc.auth.admin.generateLink({ type: "magiclink", email: admins[0].email });
  if (lErr) throw lErr;
  anon = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data: sess, error: vErr } = await anon.auth.verifyOtp({ token_hash: link?.properties?.hashed_token, type: "magiclink" });
  if (vErr) throw vErr;
  token = sess.session.access_token;

  const pv = await callFn({ mode: "site_fire_sale_preview", product_code: FIRE, pct: 20, days: 14, is_test: true });
  out.steps.preview = { status: pv.status, ok: pv.data.ok, error: pv.data.error, check: pv.data.check, gate: pv.data.gate, active_fire_sales: pv.data.active_fire_sales, would_insert: pv.data.would_insert };
  if (pv.status !== 200 || !pv.data.check?.clears) throw new Error("preview did not clear: " + (pv.data.error || pv.data.check?.reason));
  const cf = await callFn({ mode: "site_fire_sale_confirm", product_code: FIRE, pct: 20, days: 14, is_test: true });
  out.steps.confirm = { status: cf.status, ...cf.data };
  if (cf.status !== 200 || !cf.data.promotion_id) throw new Error("confirm failed: " + (cf.data.error || cf.status));
  promoId = cf.data.promotion_id;
  out.steps.promo_after_confirm = (await pg.query("SELECT id, code, is_active, value, type, scope_type, scope_data, start_date, end_date FROM public.promotions WHERE id=$1", [promoId])).rows[0];
  const ud = await callFn({ mode: "site_fire_sale_undo", promotion_id: promoId, is_test: true });
  out.steps.undo = { status: ud.status, ...ud.data };
  if (ud.status !== 200) throw new Error("undo failed: " + (ud.data.error || ud.status));
  out.steps.promo_after_undo = (await pg.query("SELECT id, code, is_active, updated_at FROM public.promotions WHERE id=$1", [promoId])).rows[0];
  if (out.steps.promo_after_undo.is_active !== false) throw new Error("promo still active after undo");
  promoId = null;
  out.steps.fire_decisions = (await pg.query("SELECT id, status, is_test, dedupe_key FROM public.brain_decisions WHERE policy_flags->>'promotion_id'=$1", [out.steps.confirm.promotion_id])).rows;

  const on = await callFn({ mode: "site_backorder_flag", product_code: FLAG, on: true, is_test: true });
  out.steps.flag_on = { status: on.status, ...on.data };
  if (on.status !== 200) throw new Error("flag on failed: " + (on.data.error || on.status));
  flagOn = true;
  out.steps.flag_readback_on = (await pg.query("SELECT site_only_backorder FROM public.products WHERE code=$1", [FLAG])).rows[0];
  const off = await callFn({ mode: "site_backorder_flag", product_code: FLAG, on: false, is_test: true });
  out.steps.flag_off = { status: off.status, ...off.data };
  if (off.status !== 200) throw new Error("flag off failed: " + (off.data.error || off.status));
  out.steps.flag_readback_off = (await pg.query("SELECT site_only_backorder FROM public.products WHERE code=$1", [FLAG])).rows[0];
  if (out.steps.flag_readback_off.site_only_backorder !== false) throw new Error("flag not cleared");
  flagOn = false;
  out.steps.flag_decisions = (await pg.query("SELECT id, status, is_test, dedupe_key FROM public.brain_decisions WHERE sku=$1 AND policy_flags->>'site_act'='site_backorder_flag' ORDER BY dedupe_key DESC LIMIT 4", [FLAG])).rows;

  const f1 = await snap(FIRE), b1 = await snap(FLAG);
  out.steps.after = { fire_mkt: f1.mkt, flag_mkt: b1.mkt };
  const key = (rows) => JSON.stringify(rows.map(r => [r.variant_id, r.ebay_current_qty, r.ebay_available_qty, r.amazon_current_qty, r.ebay_listing_status, r.amazon_listing_status]));
  out.steps.marketplace_unchanged = { fire: key(f0.mkt) === key(f1.mkt), flag: key(b0.mkt) === key(b1.mkt) };
  out.ok = out.steps.marketplace_unchanged.fire && out.steps.marketplace_unchanged.flag && out.steps.flag_readback_on?.site_only_backorder === true;
} catch (e) { if (e !== null) out.error = String(e?.message || e); }
finally {
  try { if (token && promoId) { const u = await callFn({ mode: "site_fire_sale_undo", promotion_id: promoId, is_test: true }); out.cleanup_undo = { status: u.status, ...u.data }; } } catch (e) { out.cleanup_undo_error = String(e); }
  try { if (token && flagOn) { const u = await callFn({ mode: "site_backorder_flag", product_code: FLAG, on: false, is_test: true }); out.cleanup_flag = { status: u.status, ...u.data }; } } catch (e) { out.cleanup_flag_error = String(e); }
  try { if (anon && token) await anon.auth.signOut(); } catch {}
  await pg.end().catch(() => {});
}
console.log(JSON.stringify(out, (k, v) => (typeof v === "bigint" ? String(v) : v), 2));
process.exit(out.ok ? 0 : 1);
