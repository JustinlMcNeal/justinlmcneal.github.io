#!/usr/bin/env node
/**
 * KK Brain bundles engine phase 11 (GATED, owner go 2026-12-09 ~8:25 AM ET): preview only.
 * 1) read-only get_volume_discount baseline on Beanies + Charms (service role, no write); the live promotion id
 *    comes from the newest ebay_bundle_discount act row per group (end-and-recreate changes ids)
 * 2) mint short-lived admin JWT (generateLink + verifyOtp), sign out in finally
 * 3) settings_update { act_type_enabled:{ebay_bundle_discount:true}, daily_caps:{ebay_bundle_discount:2}, is_test:true }
 * 4) bundle_preview { prefer:"discount", is_test:true } -> one bundle_draft bell (DB-only, no eBay write)
 * Never calls bundle_confirm_discount / bundle_undo_discount / bundle_confirm_create (Justin clicks the bell).
 * Never prints tokens, keys, or emails.
 * Usage: node scripts/brain/15-bundles-engine-p11-preview.mjs
 */
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { connectPgClient } from "../supabase/dbConnect.mjs";
import { groupPromotionsFromActs, resolveGroupPromotion } from "../../supabase/functions/_shared/brainBundleAct.ts";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
function loadEnv() {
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
  return env;
}
const env = loadEnv();
// Original group promotion ids. An end-and-recreate (replace_promotion_discount) moves a group to a new id,
// so the live id is the newest ebay_bundle_discount act row for that group (same rule as brain-safe-act).
const PROMOS = { beanies: "1116287599607@EBAY_US", charms: "1116296193607@EBAY_US" };
const pg = await connectPgClient();
const readSettings = async () => (await pg.query("SELECT acts_enabled, act_type_enabled, daily_caps FROM public.brain_settings WHERE id = 1")).rows[0];
const out = { ok: false, steps: {} };
let anon = null, token = null;
async function readPromo(id) {
  const r = await fetch(env.SUPABASE_URL + "/functions/v1/ebay-manage-listing", {
    method: "POST",
    headers: { Authorization: "Bearer " + env.SUPABASE_SERVICE_ROLE_KEY, apikey: env.SUPABASE_SERVICE_ROLE_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ action: "get_volume_discount", promotionId: id }),
  });
  const d = await r.json().catch(() => ({}));
  const p = d?.promotion || {};
  return { status: r.status, success: d?.success === true, error: d?.error, name: p.name, promotionStatus: p.promotionStatus, promotionType: p.promotionType,
    rules: (p.discountRules || []).map((x) => ({ minQty: x?.discountSpecification?.minQuantity, pct: x?.discountBenefit?.percentageOffOrder ?? x?.discountBenefit?.percentageOffItem, order: x?.ruleOrder })) };
}
async function callFn(body) {
  const r = await fetch(env.SUPABASE_URL + "/functions/v1/brain-safe-act", {
    method: "POST",
    headers: { Authorization: "Bearer " + token, apikey: env.SUPABASE_ANON_KEY, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return { status: r.status, data: await r.json().catch(() => ({})) };
}
try {
  const { rows: groupActs } = await pg.query(
    "SELECT after_qty, after_text, status, created_at FROM public.brain_act_log WHERE act_type = 'ebay_bundle_discount' AND status IN ('applied','undone','failed') ORDER BY created_at DESC LIMIT 200",
  );
  const groupState = groupPromotionsFromActs(groupActs);
  const livePromos = {};
  for (const g of Object.keys(PROMOS)) {
    const r = resolveGroupPromotion(groupState, g, PROMOS[g]);
    livePromos[g] = r.ok ? r.promotionId : null;
  }
  out.steps.promo_ids = Object.fromEntries(Object.keys(PROMOS).map((g) => [g, { original: PROMOS[g], live: livePromos[g], from_act_log: !!groupState[g] }]));
  out.steps.live_before = {};
  for (const g of Object.keys(PROMOS)) {
    out.steps.live_before[g] = livePromos[g] ? await readPromo(livePromos[g]) : { success: false, error: "group_promotion_unknown" };
  }
  out.steps.settings_before = await readSettings();
  const { rows: admins } = await pg.query("SELECT email FROM auth.users WHERE COALESCE((raw_app_meta_data->>'is_admin')::boolean,false)=true ORDER BY created_at LIMIT 1");
  if (!admins.length) throw new Error("no admin user");
  const svc = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data: link, error: lErr } = await svc.auth.admin.generateLink({ type: "magiclink", email: admins[0].email });
  if (lErr) throw lErr;
  anon = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data: sess, error: vErr } = await anon.auth.verifyOtp({ token_hash: link?.properties?.hashed_token, type: "magiclink" });
  if (vErr) throw vErr;
  token = sess.session.access_token;
  out.steps.jwt_minted = true;

  const su = await callFn({ mode: "settings_update", act_type_enabled: { ebay_bundle_discount: true }, daily_caps: { ebay_bundle_discount: 2 }, is_test: true, note: "brain/15 phase 11 owner go: buy-2 discount smoke, cap 2 (confirm + undo)" });
  out.steps.settings_update = { status: su.status, ok: su.data?.ok, error: su.data?.error, reason: su.data?.reason };
  const after = await readSettings();
  out.steps.settings_after = after;
  if (!su.data?.ok || after.act_type_enabled?.ebay_bundle_discount !== true || Number(after.daily_caps?.ebay_bundle_discount) !== 2) throw new Error("settings_update did not take");
  for (const [k, v] of Object.entries(out.steps.settings_before.act_type_enabled || {})) if (k !== "ebay_bundle_discount" && after.act_type_enabled?.[k] !== v) throw new Error("settings flag changed: " + k);
  for (const [k, v] of Object.entries(out.steps.settings_before.daily_caps || {})) if (k !== "ebay_bundle_discount" && after.daily_caps?.[k] !== v) throw new Error("cap changed: " + k);
  if (after.act_type_enabled?.ebay_bundle_create === true) throw new Error("ebay_bundle_create is enabled; expected off");

  const pv = await callFn({ mode: "bundle_preview", prefer: "discount", is_test: true });
  const d = pv.data || {};
  out.steps.preview = { status: pv.status, ok: d.ok, error: d.error, reason: d.reason, refusals: d.refusals, kind: d.kind, sku: d.sku, lever: d.lever, proposal: d.proposal, notification_id: d.notification_id, decision_id: d.decision_id, dedupe_key: d.dedupe_key, bell_created: d.bell_created, is_test: d.is_test };
  out.ok = d.ok === true && !!d.notification_id;
} catch (e) {
  out.error = String(e?.message || e);
} finally {
  try { if (anon && token) await anon.auth.signOut(); } catch {}
  await pg.end().catch(() => {});
}
console.log(JSON.stringify(out, null, 2));
process.exit(out.ok ? 0 : 1);
