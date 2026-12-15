#!/usr/bin/env node
/**
 * KK Brain plan 58 phase 6: ONE live multi-buy proof (owner-approved t197u).
 * KK-0070 buy 2 save 10% from the phase 3 planner (dry run 2026-12-14: $19.99 -> $17.99, unit profit $4.89 > plan 54 floor,
 * sellable 11, sold_30d 0). Creates the eBay VOLUME_DISCOUNT via ebay-manage-listing, reads it back, logs brain_act_log
 * (ebay_bundle_discount, lever multi_buy, undo = end/update the promotion) and opens a plan 45 experiment (lever multi_buy).
 * Never prints secrets.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { connectPgClient } from "../supabase/dbConnect.mjs";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const CODE = "KK-0070";
const TIERS = [{ minQuantity: 2, percentOff: 10 }];
function loadEnv() {
  const env = { ...process.env };
  for (const name of [".env", ".env.local"]) {
    try { for (const line of readFileSync(join(ROOT, name), "utf8").split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/); if (!m) continue;
      const v = m[2].replace(/^["']|["']$/g, "").trim(); if (v && !String(env[m[1]] || "").trim()) env[m[1]] = v; } } catch {}
  }
  Object.assign(process.env, env); return env;
}
async function adminToken(env, c) {
  const admin = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
  const { rows } = await c.query("SELECT id, email FROM auth.users WHERE COALESCE((raw_app_meta_data->>'is_admin')::boolean,false)=true ORDER BY created_at LIMIT 1");
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email: rows[0].email }); if (error) throw error;
  const anon = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data: s, error: e2 } = await anon.auth.verifyOtp({ token_hash: data?.properties?.hashed_token, type: "magiclink" }); if (e2) throw e2;
  return { token: s.session.access_token, adminId: rows[0].id };
}
async function ebay(env, token, body) {
  const r = await fetch(env.SUPABASE_URL + "/functions/v1/ebay-manage-listing", { method: "POST",
    headers: { Authorization: "Bearer " + token, apikey: env.SUPABASE_ANON_KEY, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await r.json().catch(() => ({})); return { ok: r.ok && data.success !== false, status: r.status, data };
}
const env = loadEnv();
const c = await connectPgClient();
const { rows: [p] } = await c.query("SELECT id, code, ebay_listing_id, ebay_status, ebay_price_cents, ebay_volume_promo_id, ebay_do_not_list FROM products WHERE code=$1", [CODE]);
if (!p?.ebay_listing_id || p.ebay_status !== "active") throw new Error("not active on eBay");
if (p.ebay_do_not_list) throw new Error("do-not-list");
if (p.ebay_volume_promo_id) throw new Error("already has volume promo " + p.ebay_volume_promo_id);
{ const { rows: ga } = await c.query("SELECT status,undo_of,after_text,before_text,created_at FROM brain_act_log WHERE act_type='ebay_bundle_discount' AND status IN ('applied','undone')"); const M = await import("../../supabase/functions/_shared/brainQtyMultiBuyCore.ts"); if (M.coveredByGroupDiscount(M.groupDiscountCoverage(ga), p.id, p.ebay_listing_id)) throw new Error(CODE + " already covered by an eBay group/volume discount"); }
const { rows: openExp } = await c.query("SELECT id FROM brain_experiments WHERE sku=$1 AND status='active'", [CODE]);
if (openExp.length) throw new Error("open experiment on SKU");
const { token, adminId } = await adminToken(env, c);
const res = await ebay(env, token, { action: "create_volume_discount", listingId: p.ebay_listing_id, productCode: CODE, tiers: TIERS });
console.log("create", res.status, JSON.stringify(res.data).slice(0, 600));
if (!res.ok) { await c.end(); process.exit(2); }
const promoId = res.data?.promotionId;
const get = promoId ? await ebay(env, token, { action: "get_volume_discount", promotionId: promoId }) : null;
const live = { promotionId: promoId, status: get?.data?.promotion?.promotionStatus, rules: get?.data?.promotion?.discountRules, listingIds: get?.data?.promotion?.inventoryCriterion?.listingIds };
console.log("readback", JSON.stringify(live));
const reason = "Multi-buy buy 2 save 10% on KK-0070: 0 sold in 30 days, 11 sellable, per-unit $17.99 still clears the plan 54 floor (profit ~$4.89/unit). No competitor volume data. Plan 58 phase 6 live proof.";
const { rows: [act] } = await c.query(
  "INSERT INTO brain_act_log (act_type, product_id, sku, status, created_by, lever, before_text, after_text) VALUES ('ebay_bundle_discount',$1,$2,'applied',$3,'multi_buy',$4,$5) RETURNING id",
  [p.id, CODE, adminId, JSON.stringify({ promotion_id: null, percent: 0 }),
   JSON.stringify({ promotion_id: promoId, percent: 10, tier: 2, tiers: TIERS, plan: "brain/58", source: "multi_buy_auto", reason, undo: "end the promotion (or update_volume_discount to prior tiers)", live })]);
console.log("act_log", act.id);
try {
  const { rows: [ex] } = await c.query(
    "INSERT INTO brain_experiments (sku, platform, lever, hypothesis, change_text, change_fingerprint, before_patch, after_patch, status, act_log_id, started_at, window_days, window_ends_at, policy_flags, is_test) VALUES ($1,'ebay','multi_buy',$2,$3,$3,$4,$5,'active',$6,now(),21,now()+interval '21 days',$7,false) RETURNING id",
    [CODE, "Buy 2 save 10% lifts units/order without breaking the plan 54 floor", "multi_buy: none -> buy 2 save 10%",
     JSON.stringify({ multi_buy: null }), JSON.stringify({ tier: 2, pct: 10, promotion_id: promoId }), act.id,
     JSON.stringify({ plan: "brain/58", source: "multi_buy_auto", channel: "ebay", fingerprint: CODE + "|multi_buy|2|10" })]);
  console.log("experiment", ex.id);
} catch (e) { console.log("experiment_insert_failed", e.message); }
const { rows: [after] } = await c.query("SELECT ebay_volume_promo_id FROM products WHERE code=$1", [CODE]);
console.log("db_after", JSON.stringify(after));
await c.end();
