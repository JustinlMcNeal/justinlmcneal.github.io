/**
 * KK Brain Activity — bell choice helpers (split out of activity.js by plan brain/63-activity-choices phase 2).
 * Plan 56 phase 9 inline Approve / Deny: links Activity rows to brain_notifications, builds the same
 * brain-safe-act preview/confirm bodies the bell uses, and renders the choice strip (plus the plan 63
 * same-lever batch checkbox). activity.js re-exports everything here, so imports stay unchanged.
 */

import { holdInfo } from "./activityCopy.js";
import { batchBoxHtml } from "./activityChoices.js";
import { choiceKindFor, choiceDeepLink, isRecordChoice } from "./activityChoiceKind.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[c]));

/* ── Phase 9: inline Approve / Deny ───────────────────────────────────
 * Reuses the bell: same brain_notifications row, same brain-safe-act preview/confirm modes
 * (adminNav run*Preview / run*Confirm), same dismiss (dismissed_at). No second approval system.
 * Which rows: open bell item with a confirm step (crewMobile hasConfirmStep). Never propose_only holds. */

/** Linked bell row: notice rows carry the notification id as ref_id; proposals link by decision_id. */
export function notifFor(row, notifs) {
  if (!row || !notifs) return null;
  if (row.kind === "notice" && row.ref_id != null) return notifs.byId[String(row.ref_id)] || null;
  if (row.kind === "proposal" && row.decision_id != null) return notifs.byDecision[String(row.decision_id)] || null;
  return null;
}

/** { nid, theme } when the row gets Approve/Deny, else null. hasConfirm = crewMobile hasConfirmStep. */
export function choiceFor(row, notif, hasConfirm) {
  if (!row || !notif || typeof hasConfirm !== "function") return null;
  if (holdInfo(row)) return null; // phase 10: holds / info rows are never a choice
  if (notif.dismissed_at || notif.acted_at) return null;
  if (row.kind === "proposal" && String(row.status || "").toLowerCase() !== "proposed") return null;
  // plan 63 phase 3: real choices first (their payload may still say propose_only / apply:false from older writers).
  const kind = choiceKindFor(notif);
  if (kind === "parcel_receive") return { nid: String(notif.id), theme: String(notif.theme || ""), receiveHref: choiceDeepLink(kind, notif) };
  if (kind && kind !== "under_2") return { nid: String(notif.id), theme: String(notif.theme || "") };
  const p = notif.payload && typeof notif.payload === "object" ? notif.payload : {};
  if (p.propose_only === true || p.apply === false || notif.theme === "bundle_listing_hold") return null;
  if (!hasConfirm(notif)) return null;
  return { nid: String(notif.id), theme: String(notif.theme || "") };
}

/**
 * Plain-English reason an open proposal row has no Approve/Deny, else "".
 * notifsLoaded = the bell read finished (false while unknown, so no wrong chip).
 */
export function noChoiceReason(row, notif, hasConfirm, notifsLoaded = true) {
  if (!row || row.kind !== "proposal" || String(row.status || "").toLowerCase() !== "proposed") return "";
  if (choiceFor(row, notif, hasConfirm)) return "";
  if (row.is_test === true) return "Test row, nothing to approve";
  if (!notifsLoaded) return "Couldn't check the bell for an approval, reload the page";
  if (/^Experiment /.test(String(row.title_raw || ""))) return ""; // plan 63: experiment occupancy is a happened event, not a suggestion
  const hold = holdInfo(row);
  if (hold && !notif) return hold.type === "bundle_hold" ? "On hold until fixed, nothing to approve" : "Info only, nothing to approve";
  if (!notif) return row.decision_id == null ? "Info only, nothing to approve" : "No open approval item in the bell, nothing to approve";
  const p = notif.payload && typeof notif.payload === "object" ? notif.payload : {};
  if (p.kind === "bundle_listing_hold" || p.kind === "listing_create_hold" || notif.theme === "bundle_listing_hold") return "On hold until fixed, nothing to approve";
  if (p.propose_only === true || p.apply === false) return "Info only, nothing to approve";
  if (typeof hasConfirm === "function" && !hasConfirm(notif)) return "Info only, nothing to approve";
  return "Info only, nothing to approve";
}

export function noChoiceHtml(reason) {
  if (!reason) return "";
  return '<p class="mt-1.5"><span class="inline-block rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-semibold text-gray-600" data-activity-no-choice>' + esc(reason) + "</span></p>";
}
/** Bell preview body (mirrors adminNav). null = theme has no preview (bundle); {error} = incomplete draft. */
export function previewBody(n) {
  const p = n?.payload && typeof n.payload === "object" ? n.payload : {};
  if (isRecordChoice(n)) return { mode: "choice_preview", notification_id: n.id };
  if (n?.theme === "stock_sync") return { mode: "preview", notification_id: n.id };
  if (n?.theme === "listing_draft") {
    if (!p.product_id || !p.lever || typeof p.after_text !== "string" || !p.after_text) return { error: "listing_draft_incomplete" };
    const b = { mode: "listing_preview", product_id: p.product_id, lever: p.lever, after_text: p.after_text };
    if (p.is_test === true) b.is_test = true;
    return b;
  }
  if (n?.theme === "price_draft") {
    const t = p.target && typeof p.target === "object" ? p.target : {};
    const b = { mode: "price_preview", product_id: p.product_id, lever: p.lever };
    if (p.lever === "ebay_price") b.price_cents = t.price_cents;
    else if (p.lever === "ebay_ads") b.ad_pct = t.ad_pct;
    else if (p.lever === "best_offer") b.best_offer = t.best_offer;
    const v = p.lever === "ebay_price" ? b.price_cents : p.lever === "ebay_ads" ? b.ad_pct : b.best_offer;
    if (!p.product_id || v === null || v === undefined || v === "") return { error: "price_draft_incomplete" };
    if (p.current_best_offer && typeof p.current_best_offer === "object") b.current_best_offer = p.current_best_offer;
    if (p.bundle_profit !== null && p.bundle_profit !== undefined && Number.isFinite(Number(p.bundle_profit))) b.bundle_profit = Number(p.bundle_profit);
    if (p.is_test === true) b.is_test = true;
    return b;
  }
  return null;
}

/** True when a preview response is the one the bell accepts for that theme. */
export function previewOk(n, res) {
  if (!res || !res.ok) return false;
  if (isRecordChoice(n)) return res.mode === "choice_preview";
  if (n?.theme === "stock_sync") return res.mode === "preview";
  if (n?.theme === "listing_draft") return res.mode === "listing_preview" && res.kind === "text" && Boolean(res.notification_id);
  if (n?.theme === "price_draft") return res.mode === "price_preview" && Boolean(res.notification_id);
  return false;
}

/** Bell confirm body. Listing/price confirm the notification id the preview returned. */
export function confirmBody(n, preview) {
  const id = (preview && preview.notification_id) || n?.id;
  if (isRecordChoice(n)) return { mode: "choice_confirm", notification_id: n.id };
  if (n?.theme === "stock_sync") return { mode: "confirm", notification_id: n.id };
  if (n?.theme === "listing_draft") return { mode: "listing_confirm", notification_id: id };
  if (n?.theme === "price_draft") return { mode: "price_confirm", notification_id: id };
  if (n?.theme === "bundle_draft") {
    const k = n.payload && n.payload.kind;
    if (k === "new_pack") return { mode: "bundle_confirm_create", notification_id: n.id };
    if (k === "buy2_discount") return { mode: "bundle_confirm_discount", notification_id: n.id };
  }
  return null;
}

/** One cheap read: bell rows linked to this page (notice ref_id or open proposal decision_id). */
export async function loadNotifs(sb, rows) {
  const out = { byId: {}, byDecision: {} };
  const ids = [...new Set((rows || []).filter((r) => r?.kind === "notice" && r.ref_id != null).map((r) => String(r.ref_id)))];
  const dids = [...new Set((rows || []).filter((r) => r?.kind === "proposal" && r.decision_id != null &&
    String(r.status || "").toLowerCase() === "proposed").map((r) => String(r.decision_id)))];
  const clean = (a) => a.filter((v) => /^[A-Za-z0-9-]+$/.test(v));
  const parts = [];
  if (clean(ids).length) parts.push("id.in.(" + clean(ids).join(",") + ")");
  if (clean(dids).length) parts.push("decision_id.in.(" + clean(dids).join(",") + ")");
  if (!parts.length) return out;
  try {
    const { data, error } = await sb.from("brain_notifications")
      .select("id, theme, sku, payload, decision_id, dismissed_at, acted_at").or(parts.join(","));
    if (error || !Array.isArray(data)) { out.failed = true; return out; }
    for (const n of data) {
      if (!n || n.id == null) continue;
      out.byId[String(n.id)] = n;
      if (n.decision_id != null && !n.dismissed_at && !n.acted_at) out.byDecision[String(n.decision_id)] = n;
    }
  } catch { out.failed = true; /* buttons just do not show */ }
  return out;
}

const BTN = "inline-flex min-h-[44px] min-w-[88px] items-center justify-center rounded-lg px-3 text-sm font-bold active:opacity-80 disabled:opacity-50";

/** Approve/Deny strip for the summary line. cs = { phase, msg }. */
export function choiceHtml(choice, cs) {
  if (!choice) return "";
  const st = cs || { phase: "idle" };
  const busy = st.phase === "loading";
  const done = st.phase === "done";
  const msgCls = st.phase === "error" ? "text-red-700" : done ? "text-emerald-700" : "text-gray-700";
  return '<div class="mt-2 flex flex-wrap items-center gap-2" data-activity-choice="' + esc(choice.nid) + '">' +
    (done ? "" :
      (choice.receiveHref
        ? '<a href="' + esc(choice.receiveHref) + '" target="_blank" rel="noopener" data-act-receive class="' + BTN + ' bg-black text-white">Receive</a>'
        : '<button type="button" data-act-approve="' + esc(choice.nid) + '" class="' + BTN + ' bg-black text-white"' + (busy ? " disabled" : "") + ">" +
        (st.phase === "preview" ? "Confirm change" : "Approve") + "</button>") +
      '<button type="button" data-act-deny="' + esc(choice.nid) + '" class="' + BTN + ' border border-gray-300 bg-white text-gray-800"' + (busy ? " disabled" : "") + ">Deny</button>" +
      (choice.lever ? batchBoxHtml(choice.nid, choice.lever, choice.checked) : "")) +
    (st.msg ? '<p class="w-full text-xs ' + msgCls + ' break-words">' + esc(st.msg) + "</p>" : "") +
    "</div>";
}
