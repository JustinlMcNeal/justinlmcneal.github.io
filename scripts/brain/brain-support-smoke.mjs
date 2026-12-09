#!/usr/bin/env node
/**
 * Plan brain/12-support-drafts phase 13 (GATED, copy-paste mode): one is_test smoke.
 * paste (is_test, synthetic text, synthetic conversation id) -> approve -> brain-safe-act support_send
 * (must refuse can_send_false) -> copy -> copied. Then deletes the test draft + its smoke bell
 * (+ is_test decision if deletable). Zero buyer messages, zero eBay calls (is_test skips push).
 * Prints ids + statuses only. Never prints tokens, keys, emails, or draft text.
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
const BASE = env.SUPABASE_URL.replace(/\/$/, "");
const pg = await connectPgClient();
const q1 = async (sql, p) => (await pg.query(sql, p)).rows[0];
const out = { ok: false, steps: {} };
let anon = null, token = null, draftId = null, decisionId = null, notifId = null;
async function post(fn, body) {
  const r = await fetch(BASE + "/functions/v1/" + fn, { method: "POST", headers: { Authorization: "Bearer " + token, apikey: env.SUPABASE_ANON_KEY, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { status: r.status, data: await r.json().catch(() => ({})) };
}
const gateKeys = () => q1("SELECT (act_type_enabled ? 'support_send') AS flag_key, (daily_caps ? 'support_send') AS cap_key FROM public.brain_settings WHERE id=1");
const rowStatus = async () => (await q1("SELECT status FROM public.brain_support_drafts WHERE id=$1", [draftId]))?.status ?? null;
try {
  out.steps.gate_before = await gateKeys();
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

  const tag = "SMOKE-P13-" + Date.now();
  const paste = await post("brain-ebay-pulse", { mode: "support", action: "paste", is_test: true, buyer_text: "[SMOKE TEST - synthetic, not a buyer] Hi, where is my order?", conversation_id: tag, external_id: tag });
  draftId = paste.data.draft_id ?? null; decisionId = paste.data.decision_id ?? null; notifId = paste.data.notification_id ?? null;
  out.steps.paste = { status: paste.status, ok: paste.data.ok ?? null, error: paste.data.error ?? null, draft_id: draftId, decision_id: decisionId, notification_id: notifId, is_test: paste.data.is_test ?? null, push_skipped: paste.data.push?.skipped ?? null, row_status: draftId ? await rowStatus() : null };
  if (!draftId) throw new Error("paste_failed:" + (paste.data.error || paste.status));
  const inQueue = await q1("SELECT count(*)::int AS n FROM public.v_brain_support_queue WHERE id=$1", [draftId]);
  out.steps.excluded_from_queue = inQueue.n === 0;

  const ap = await post("brain-ebay-pulse", { mode: "support", action: "approve", draft_id: draftId });
  out.steps.approve = { status: ap.status, ok: ap.data.ok ?? null, error: ap.data.error ?? null, row_status: await rowStatus() };

  const actBefore = await q1("SELECT count(*)::int AS n FROM public.brain_act_log WHERE act_type='support_send'");
  const ss = await post("brain-safe-act", { mode: "support_send", draft_id: draftId });
  const actAfter = await q1("SELECT count(*)::int AS n FROM public.brain_act_log WHERE act_type='support_send'");
  out.steps.support_send = { status: ss.status, ok: ss.data.ok ?? null, error: ss.data.error ?? null, row_status: await rowStatus(), act_log_unchanged: actBefore.n === actAfter.n };

  const cp = await post("brain-ebay-pulse", { mode: "support", action: "copy", draft_id: draftId });
  out.steps.copy = { status: cp.status, ok: cp.data.ok ?? null, error: cp.data.error ?? null, row_status: await rowStatus() };
  out.steps.gate_after = await gateKeys();

  out.ok = out.steps.paste.ok === true && out.steps.excluded_from_queue && out.steps.approve.row_status === "approved"
    && out.steps.support_send.error === "can_send_false" && out.steps.support_send.row_status === "approved" && out.steps.support_send.act_log_unchanged
    && out.steps.copy.row_status === "copied" && !out.steps.gate_after.flag_key && !out.steps.gate_after.cap_key;
} catch (e) {
  out.error = String(e?.message || e);
} finally {
  const cleanup = {};
  if (draftId) {
    try { cleanup.draft_deleted = (await pg.query("DELETE FROM public.brain_support_drafts WHERE id=$1 AND is_test", [draftId])).rowCount; } catch (e) { cleanup.draft_delete_error = String(e.message).slice(0, 120); }
    try { cleanup.bell_deleted = (await pg.query("DELETE FROM public.brain_notifications WHERE (id::text=$1 OR payload->>'draft_id'=$2) AND (payload->>'is_test')='true'", [String(notifId), draftId])).rowCount; } catch (e) { cleanup.bell_delete_error = String(e.message).slice(0, 120); }
    if (decisionId) {
      try { cleanup.decision_deleted = (await pg.query("DELETE FROM public.brain_decisions WHERE id=$1 AND is_test", [decisionId])).rowCount; } catch (e) { cleanup.decision_kept_is_test = true; cleanup.decision_delete_error = String(e.message).slice(0, 120); }
    }
    cleanup.draft_remaining = (await q1("SELECT count(*)::int AS n FROM public.brain_support_drafts WHERE id=$1", [draftId])).n;
  }
  out.cleanup = cleanup;
  try { if (anon && token) await anon.auth.signOut(); } catch {}
  await pg.end().catch(() => {});
}
if (out.ok && out.cleanup.draft_remaining !== 0) out.ok = false;
console.log(JSON.stringify(out, null, 2));
console.log(out.ok ? "SUPPORT_SMOKE_PASSED" : "SUPPORT_SMOKE_FAILED");
process.exit(out.ok ? 0 : 1);
