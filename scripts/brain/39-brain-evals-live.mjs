#!/usr/bin/env node
/**
 * KK Brain evals live proof (brain/39-brain-evals gated phase 5).
 * Zero eBay calls. Steps: unauth 401 on both functions; eval_preflight (real) for ebay_qty_lower (already on);
 * settings_update enabling a fake act type with is_test -> must refuse preflight_required; eval_weekly is_test;
 * every brain_settings flag and cap unchanged. Admin JWT minted via generateLink + verifyOtp, signed out in finally.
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
const FAKE = "brain39_fake_probe";
const pg = await connectPgClient();
const readSettings = async () => (await pg.query("SELECT act_type_enabled::text AS f, daily_caps::text AS c, acts_enabled FROM public.brain_settings WHERE id = 1")).rows[0];
const out = { ok: false, steps: {} };
let anon = null, token = null;
async function post(fn, body, headers) {
  const r = await fetch(env.SUPABASE_URL + "/functions/v1/" + fn, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });
  return { status: r.status, data: await r.json().catch(() => ({})) };
}
const cron = { "x-cron-secret": env.CRON_SECRET, apikey: env.SUPABASE_ANON_KEY, Authorization: "Bearer " + env.SUPABASE_ANON_KEY };
try {
  const before = await readSettings();
  out.steps.flags_before_len = before.f.length;
  // 1) unauth
  const u1 = await post("brain-safe-act", { mode: "settings_update", act_type_enabled: { [FAKE]: true }, is_test: true }, {});
  const u2 = await post("brain-ebay-pulse", { mode: "eval_weekly", is_test: true }, {});
  out.steps.unauth = { "brain-safe-act": u1.status, "brain-ebay-pulse": u2.status };
  // 2) real preflight for an already-on act type
  const pf = await post("brain-ebay-pulse", { mode: "eval_preflight", act_type: "ebay_qty_lower" }, cron);
  out.steps.preflight = { status: pf.status, ok: pf.data.ok ?? null, passed: pf.data.passed ?? null, run_id: pf.data.run_id ?? null, error: pf.data.error ?? null, summary: pf.data.summary ?? pf.data.result?.cases_matched ?? null };
  // 3) admin JWT + fake enable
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
  const decBefore = (await pg.query("SELECT count(*)::int n FROM public.brain_decisions")).rows[0].n;
  const fk = await post("brain-safe-act", { mode: "settings_update", act_type_enabled: { [FAKE]: true }, is_test: true }, { Authorization: "Bearer " + token, apikey: env.SUPABASE_ANON_KEY });
  const decAfter = (await pg.query("SELECT count(*)::int n FROM public.brain_decisions")).rows[0].n;
  out.steps.fake_enable = { status: fk.status, ok: fk.data.ok ?? null, error: fk.data.error ?? fk.data.refusal?.error ?? null, act_types: fk.data.act_types ?? fk.data.refusal?.act_types ?? null, decisions_added: decAfter - decBefore };
  // 4) weekly eval is_test
  const wk = await post("brain-ebay-pulse", { mode: "eval_weekly", is_test: true }, cron);
  out.steps.weekly = { status: wk.status, ok: wk.data.ok ?? null, passed: wk.data.passed ?? null, run_id: wk.data.run_id ?? null, written: wk.data.written ?? null, error: wk.data.error ?? null };
  const runs = await pg.query("SELECT id, kind, act_type, passed, is_test, created_at, result->>'cases_matched' m, result->>'cases_total' t, result->>'quality_score' q FROM public.brain_eval_runs ORDER BY created_at DESC LIMIT 5");
  out.steps.runs = runs.rows;
  const after = await readSettings();
  out.steps.flags_unchanged = after.f === before.f && after.c === before.c && after.acts_enabled === before.acts_enabled;
  out.steps.fake_absent = !JSON.parse(after.f)[FAKE];
} catch (e) {
  out.error = String(e?.message || e);
} finally {
  try { if (anon) await anon.auth.signOut(); out.steps.signed_out = true; } catch { out.steps.signed_out = false; }
  await pg.end();
  const s = out.steps;
  const fe = s.fake_enable || {};
  out.ok = !out.error && s.unauth?.["brain-safe-act"] === 401 && s.unauth?.["brain-ebay-pulse"] === 401 &&
    s.preflight?.passed === true && fe.ok === false && fe.error === "preflight_required" && fe.decisions_added === 0 &&
    s.weekly?.ok === true && s.flags_unchanged === true && s.fake_absent === true;
  console.log(JSON.stringify(out, null, 2));
  process.exit(out.ok ? 0 : 1);
}

