#!/usr/bin/env node
/**
 * Plan brain/11-push-and-chat phase 11 (GATED): one admin smoke push + chat smoke + email_fallback flag.
 * 1) active admin push_subscriptions count (0 => stop, leave email_fallback true)
 * 2) ONE themed admin push (themes:["stock_sync"], target admin forced, unique smoke tag) via real service-role bearer
 * 3) mint short-lived admin JWT (generateLink + verifyOtp), sign out in finally
 * 4) paused proof: governor heavy-paused => chat with propose must return usage_heavy_paused and write nothing
 * 5) settings_update usage_week_pct (owner's real weekly usage, passed via --usage) then read-only chat (no propose)
 * 6) settings_update email_fallback:false ONLY if push sent >= 1
 * Zero customer pushes, zero buyer email, zero marketplace calls. Never prints tokens, keys, or emails.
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
const ui = process.argv.indexOf("--usage");
const usagePct = ui > -1 ? Number(process.argv[ui + 1]) : NaN;
if (!Number.isFinite(usagePct) || usagePct < 0 || usagePct > 100) { console.error("pass --usage <0..100>"); process.exit(2); }
const BASE = env.SUPABASE_URL.replace(/\/$/, "");
const pg = await connectPgClient();
const q1 = async (sql) => (await pg.query(sql)).rows[0];
const chatCounts = async () => q1("SELECT (SELECT count(*) FROM public.brain_decisions WHERE actor='chat')::int AS decisions, (SELECT count(*) FROM public.brain_notifications WHERE payload->>'source'='chat')::int AS bells");
const out = { ok: false, steps: {} };
let anon = null, token = null;
async function post(fn, body, bearer, apikey) {
  const r = await fetch(BASE + "/functions/v1/" + fn, { method: "POST", headers: { Authorization: "Bearer " + bearer, apikey, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { status: r.status, data: await r.json().catch(() => ({})) };
}
try {
  const subs = await q1("SELECT count(*) FILTER (WHERE is_admin AND is_active)::int AS admin_active, count(*) FILTER (WHERE is_active)::int AS active_total FROM public.push_subscriptions");
  out.steps.subs = subs;
  if (subs.admin_active === 0) throw new Error("no_admin_subscription");

  const tag = "brain-smoke-p11-" + Date.now();
  const push = await post("send-push-notification", {
    target: "admin", themes: ["stock_sync"], title: "KK Brain - smoke test", body: "Plan 11 phase 11 admin push smoke. Tap to open Brain.",
    url: "/pages/admin/brain.html#today", tag,
  }, env.SUPABASE_SERVICE_ROLE_KEY, env.SUPABASE_SERVICE_ROLE_KEY);
  out.steps.push = { status: push.status, success: push.data.success ?? null, sent: push.data.sent ?? 0, failed: push.data.failed ?? null, skipped: push.data.skipped ?? null, error: push.data.error ?? null, tag };
  const sent = push.status === 200 && push.data.success ? Number(push.data.sent || 0) : 0;

  const { rows: admins } = await pg.query("SELECT email FROM auth.users WHERE COALESCE((raw_app_meta_data->>'is_admin')::boolean,false)=true ORDER BY created_at LIMIT 1");
  if (!admins.length) throw new Error("no admin user");
  const svc = createClient(BASE, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data: link, error: lErr } = await svc.auth.admin.generateLink({ type: "magiclink", email: admins[0].email });
  if (lErr) throw lErr;
  anon = createClient(BASE, env.SUPABASE_ANON_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data: sess, error: vErr } = await anon.auth.verifyOtp({ token_hash: link?.properties?.hashed_token, type: "magiclink" });
  if (vErr) throw vErr;
  token = sess.session.access_token;
  out.steps.jwt_minted = true;

  const gov0 = await q1("SELECT usage_week_pct, email_fallback FROM public.brain_settings WHERE id=1");
  out.steps.settings_before = gov0;
  if (gov0.usage_week_pct === null || Number(gov0.usage_week_pct) >= 70) {
    const c0 = await chatCounts();
    const p = await post("brain-ebay-pulse", { mode: "chat", message: "smoke paused probe", propose: { title: "Smoke paused probe (must not write)", theme: "health" }, is_test: true }, token, env.SUPABASE_ANON_KEY);
    const c1 = await chatCounts();
    out.steps.paused_probe = { status: p.status, error: p.data.error ?? null, written: p.data.written ?? null, counts_before: c0, counts_after: c1, wrote_nothing: c0.decisions === c1.decisions && c0.bells === c1.bells };
  } else out.steps.paused_probe = { skipped: "usage already set below 70" };

  const us = await post("brain-safe-act", { mode: "settings_update", usage_week_pct: usagePct, is_test: true }, token, env.SUPABASE_ANON_KEY);
  out.steps.usage_update = { status: us.status, ok: us.data.ok ?? null, error: us.data.error ?? null, decision_id: us.data.decision_id ?? null };

  const c2 = await chatCounts();
  const ch = await post("brain-ebay-pulse", { mode: "chat", message: "what needs me today?", is_test: true }, token, env.SUPABASE_ANON_KEY);
  const c3 = await chatCounts();
  out.steps.chat_readonly = { status: ch.status, ok: ch.data.ok ?? null, intent: ch.data.intent ?? null, error: ch.data.error ?? null, usage_week_pct: ch.data.usage_week_pct ?? null, read_errors: ch.data.read_errors ?? null, written: ch.data.written ?? null, reply_lines: String(ch.data.reply || "").split("\n").length, reply_head: String(ch.data.reply || "").split("\n")[0]?.slice(0, 120) ?? "", wrote_nothing: c2.decisions === c3.decisions && c2.bells === c3.bells };

  if (sent >= 1) {
    const ef = await post("brain-safe-act", { mode: "settings_update", email_fallback: false, is_test: true }, token, env.SUPABASE_ANON_KEY);
    out.steps.email_fallback_update = { status: ef.status, ok: ef.data.ok ?? null, error: ef.data.error ?? null, decision_id: ef.data.decision_id ?? null };
  } else out.steps.email_fallback_update = { skipped: "sent < 1 - email_fallback stays true" };
  out.steps.settings_after = await q1("SELECT usage_week_pct, email_fallback FROM public.brain_settings WHERE id=1");
  out.ok = sent >= 1 && out.steps.chat_readonly.ok === true && out.steps.chat_readonly.wrote_nothing && (out.steps.paused_probe.wrote_nothing !== false);
} catch (e) {
  out.error = String(e?.message || e);
} finally {
  try { if (anon && token) await anon.auth.signOut(); } catch {}
  await pg.end().catch(() => {});
}
console.log(JSON.stringify(out, null, 2));
console.log(out.ok ? "PUSH_CHAT_SMOKE_PASSED" : "PUSH_CHAT_SMOKE_FAILED");
process.exit(out.ok ? 0 : 1);
