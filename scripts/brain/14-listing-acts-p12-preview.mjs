#!/usr/bin/env node
/**
 * KK Brain listing acts phase 12 (GATED, owner go 2026-12-08): preview only.
 * 1) mint short-lived admin JWT (generateLink + verifyOtp), sign out in finally
 * 2) settings_update { act_type_enabled:{ebay_listing_text:true}, daily_caps:{ebay_listing_text:1}, is_test:true }
 * 3) listing_preview { product_id, lever:"ebay_title", is_test:true } -> listing_draft bell (DB-only, no eBay call)
 * Never calls listing_confirm / listing_undo. Never prints tokens, keys, or emails.
 * Usage: node scripts/brain/14-listing-acts-p12-preview.mjs --product <uuid>
 */
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { connectPgClient } from "../supabase/dbConnect.mjs";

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
const pi = process.argv.indexOf("--product");
const productId = pi > -1 ? process.argv[pi + 1] : "";
if (!/^[0-9a-f-]{36}$/i.test(productId || "")) { console.error("need --product <uuid>"); process.exit(2); }
const pg = await connectPgClient();
const readSettings = async () => (await pg.query("SELECT acts_enabled, act_type_enabled, daily_caps FROM public.brain_settings WHERE id = 1")).rows[0];
const out = { ok: false, steps: {} };
let anon = null, token = null;
async function callFn(body) {
  const r = await fetch(env.SUPABASE_URL + "/functions/v1/brain-safe-act", {
    method: "POST",
    headers: { Authorization: "Bearer " + token, apikey: env.SUPABASE_ANON_KEY, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return { status: r.status, data: await r.json().catch(() => ({})) };
}
try {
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

  const su = await callFn({ mode: "settings_update", act_type_enabled: { ebay_listing_text: true }, daily_caps: { ebay_listing_text: 1 }, is_test: true, note: "brain/14 phase 12 owner go: listing text smoke, cap 1" });
  out.steps.settings_update = { status: su.status, ok: su.data?.ok, error: su.data?.error, reason: su.data?.reason };
  const after = await readSettings();
  out.steps.settings_after = after;
  if (!su.data?.ok || after.act_type_enabled?.ebay_listing_text !== true || Number(after.daily_caps?.ebay_listing_text) !== 1) throw new Error("settings_update did not take");
  for (const [k, v] of Object.entries(out.steps.settings_before.act_type_enabled || {})) if (after.act_type_enabled?.[k] !== v) throw new Error("settings flag wiped: " + k);

  const pv = await callFn({ mode: "listing_preview", product_id: productId, lever: "ebay_title", is_test: true });
  const d = pv.data || {};
  out.steps.preview = { status: pv.status, ok: d.ok, error: d.error, reason: d.reason, kind: d.kind, sku: d.sku, field: d.field, after_text: d.after_text, draft_source: d.draft_source, draft_reason: d.draft_reason, notification_id: d.notification_id, decision_id: d.decision_id, act_log_id: d.act_log_id, bell_created: d.bell_created, cap: d.cap, is_test: d.is_test };
  out.ok = d.ok === true && d.kind === "text" && !!d.notification_id;
} catch (e) {
  out.error = String(e?.message || e);
} finally {
  try { if (anon && token) await anon.auth.signOut(); } catch {}
  await pg.end().catch(() => {});
}
console.log(JSON.stringify(out, null, 2));
process.exit(out.ok ? 0 : 1);
