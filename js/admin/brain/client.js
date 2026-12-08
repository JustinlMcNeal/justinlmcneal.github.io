/** Shared Brain desk helpers (brain/10-brain-page phase 2). */

import { getSupabaseClient } from "/js/shared/supabaseClient.js";

/** Thin alias so tabs share the one site client. */
export function getSb() {
  return getSupabaseClient();
}

export function escHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}

/** YYYY-MM-DD in America/New_York (matches brain_notifications.created_for_date). */
export function easternDateKey(d = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(d);
}

/** True when a PostgREST/Postgres error means the table or view is not there yet. */
export function isMissingRelation(err) {
  if (!err) return false;
  const code = String(err.code || "");
  if (code === "42P01" || code === "PGRST205") return true;
  const msg = `${err.message || ""} ${err.details || ""} ${err.hint || ""}`.toLowerCase();
  return (
    msg.includes("does not exist") ||
    msg.includes("could not find the table") ||
    msg.includes("schema cache")
  );
}

const SAFE_ACT_FN = "brain-safe-act";

/** Plain words for brain-safe-act refusal codes. */
export const SAFE_ACT_ERRORS = {
  kill_switch_off: "Safe acts are switched off (kill switch).",
  settings_unavailable: "Brain settings could not be read, so nothing was changed.",
  invalid_settings_payload: "That settings change was not accepted. Nothing was saved.",
  decision_log_failed: "Could not write the decision log, so nothing was changed.",
  settings_write_failed: "Settings could not be saved. Nothing changed.",
  not_eligible: "Not eligible for an automatic change.",
  daily_cap_reached: "Today's limit of automatic changes is used up.",
  live_switch_off: "Live eBay changes are switched off.",
  ebay_do_not_list: "This product is on the eBay do-not-list.",
  ebay_not_connected: "eBay is not connected, so nothing was changed.",
  act_failed: "The change failed.",
  internal_error: "Unexpected error. Check the Acts tab before trying again.",
  unauthorized: "Sign in as an admin first.",
  forbidden: "Admins only.",
};

/** Plain message for a brain-safe-act response (refusals included). */
export function safeActMessage(res) {
  if (!res) return "Safe acts are unavailable right now.";
  const plain = SAFE_ACT_ERRORS[res.error] || "";
  const reason = typeof res.reason === "string" ? res.reason : "";
  if (plain && reason && reason !== plain) return `${plain} (${reason})`;
  return plain || reason || (res.ok ? "Done." : "Safe acts are unavailable right now.");
}

/**
 * POST to brain-safe-act. Returns { ok, data, message }.
 * Never retries. Callers (Acts undo, Usage save) decide when to call.
 */
export async function invokeSafeAct(body) {
  try {
    const sb = getSb();
    if (!sb?.functions) return { ok: false, data: null, message: safeActMessage(null) };
    const { data, error } = await sb.functions.invoke(SAFE_ACT_FN, { body });
    if (!error) {
      const res = data && typeof data === "object" ? data : null;
      const ok = Boolean(res && res.ok !== false && !res.error);
      return { ok, data: res, message: safeActMessage(res) };
    }
    const ctx = error.context;
    let res = null;
    if (ctx && typeof ctx.json === "function") {
      res = await ctx.json().catch(() => null);
      if (!res && ctx.status === 401) res = { ok: false, error: "unauthorized" };
      if (!res && ctx.status === 403) res = { ok: false, error: "forbidden" };
    }
    return { ok: false, data: res, message: safeActMessage(res) };
  } catch (err) {
    console.debug("[brain] safe act unavailable:", err);
    return { ok: false, data: null, message: safeActMessage(null) };
  }
}
