#!/usr/bin/env node
/**
 * KK Brain kill-switch drill (brain/09-trust-and-seatbelts gated phase 11).
 * Zero eBay calls: only settings_update + preview (DB-only) on brain-safe-act.
 * 1) mint short-lived admin JWT (generateLink + verifyOtp), sign out in finally
 * 2) settings_update { acts_enabled:false, is_test:true }
 * 3) preview on a stock_sync bell item -> must refuse kill_switch_off
 * 4) settings_update { acts_enabled:true, is_test:true } (always, in finally) and verify
 *    acts_enabled = true and streak_reset_at bumped.
 * Never prints tokens, keys, or emails.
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
const pg = await connectPgClient();
const readSettings = async () => (await pg.query("SELECT acts_enabled, streak_reset_at, act_type_enabled, daily_caps, fail_streak_limit, usage_week_pct FROM public.brain_settings WHERE id = 1")).rows[0];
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
  const before = await readSettings();
  out.steps.before = { acts_enabled: before.acts_enabled, streak_reset_at: before.streak_reset_at };
  const { rows: admins } = await pg.query("SELECT email FROM auth.users WHERE COALESCE((raw_app_meta_data->>'is_admin')::boolean,false)=true ORDER BY created_at LIMIT 1");
  const { rows: notes } = await pg.query("SELECT n.id FROM public.brain_notifications n WHERE n.theme='stock_sync' AND n.dismissed_at IS NULL ORDER BY n.created_at DESC LIMIT 1");
  if (!admins.length) throw new Error("no admin user");
  if (!notes.length) throw new Error("no stock_sync bell item for preview probe");
  const svc = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data: link, error: lErr } = await svc.auth.admin.generateLink({ type: "magiclink", email: admins[0].email });
  if (lErr) throw lErr;
  anon = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data: sess, error: vErr } = await anon.auth.verifyOtp({ token_hash: link?.properties?.hashed_token, type: "magiclink" });
  if (vErr) throw vErr;
  token = sess.session.access_token;
  out.steps.jwt_minted = true;

  const off = await callFn({ mode: "settings_update", acts_enabled: false, is_test: true });
  out.steps.off = { status: off.status, ok: off.data.ok, error: off.data.error ?? null, decision_id: off.data.decision_id ?? null };
  const mid = await readSettings();
  out.steps.after_off_acts_enabled = mid.acts_enabled;

  const pv = await callFn({ mode: "preview", notification_id: notes[0].id });
  out.steps.preview = { status: pv.status, ok: pv.data.ok, can_confirm: pv.data.can_confirm ?? null, error: pv.data.refusal?.error ?? pv.data.error ?? null, reason: pv.data.refusal?.reason ?? pv.data.reason ?? null, notification_id: notes[0].id };
} catch (e) {
  out.error = String(e?.message || e);
} finally {
  try {
    if (token) {
      const on = await callFn({ mode: "settings_update", acts_enabled: true, is_test: true });
      out.steps.on = { status: on.status, ok: on.data.ok, error: on.data.error ?? null, decision_id: on.data.decision_id ?? null };
    }
  } catch (e) { out.steps.on_error = String(e?.message || e); }
  const after = await readSettings();
  if (after.acts_enabled !== true) {
    await pg.query("UPDATE public.brain_settings SET acts_enabled = true, updated_at = now() WHERE id = 1");
    out.steps.fallback_sql_restore = true;
  }
  const fin = await readSettings();
  out.steps.final = fin;
  try { if (anon) await anon.auth.signOut(); out.steps.signed_out = true; } catch { out.steps.signed_out = false; }
  await pg.end();
  const b = out.steps.before;
  out.streak_reset_bumped = b ? new Date(fin.streak_reset_at) > new Date(b.streak_reset_at) : false;
  out.ok = !out.error && out.steps.off?.ok === true && out.steps.after_off_acts_enabled === false &&
    out.steps.preview?.error === "kill_switch_off" && out.steps.preview?.can_confirm !== true && out.steps.on?.ok === true && fin.acts_enabled === true &&
    out.streak_reset_bumped && !out.steps.fallback_sql_restore;
  console.log(JSON.stringify(out, null, 2));
  process.exit(out.ok ? 0 : 1);
}
