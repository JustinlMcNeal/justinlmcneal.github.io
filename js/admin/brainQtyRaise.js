/**
 * Raise eBay qty page (brain/30-restock-raise-acts phase 7).
 * Phone page: before qty, after qty, Confirm, Undo. Large buttons.
 * Calls brain-safe-act modes raise_preview, raise_confirm, raise_undo only (phase 6).
 * Never calls eBay directly and never relists. Lowering stays on the stock_sync bell (plan 04).
 */

import { initAdminNav } from "/js/shared/adminNav.js";
import { requireAdmin } from "/js/shared/guard.js";
import { getSb, isMissingRelation, invokeSafeAct } from "/js/admin/brain/client.js";

const BELL_COLUMNS = "id, theme, sku, title, detail, propose, payload, created_at, acted_at, dismissed_at";
const ACT_COLUMNS = "id, notification_id, act_type, sku, before_qty, after_qty, status, undo_of, created_at";
const RAISE_THEME = "qty_raise";
const RAISE_ACT_TYPE = "ebay_qty_raise";
const RAISE_UNDO_ACT_TYPE = "ebay_qty_raise_undo";
const MAX_ROWS = 20;
const UNDO_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Plain words for raise refusal codes (falls back to the function's own reason). */
export const RAISE_ERRORS = {
  already_matched: "eBay already matches sellable stock. Nothing to raise.",
  act_type_disabled: "Raises are switched off (ebay_qty_raise flag).",
  kill_switch_off: "Safe acts are switched off (kill switch).",
  daily_cap_unconfigured: "No daily raise cap is set, so nothing was changed.",
  daily_cap_reached: "Today's raise limit is used up.",
  settings_unavailable: "Brain settings could not be read, so nothing was changed.",
  do_not_list: "This product is on the eBay do-not-list.",
  do_not_list_unknown: "Do-not-list flag is unknown, so nothing was changed.",
  do_not_list_lookup_failed: "Could not check the do-not-list, so nothing was changed.",
  policy_blocked: "Blocked by the policy guard.",
  site_backorder_refused: "Site-only backorder item. It never goes up on eBay.",
  live_deduction_off: "Bundle live deduction is off, so nothing was changed.",
  sellable_unknown: "Sellable stock could not be read.",
  ended_relist_proposal: "Listing is ended. That is a relist proposal, not a raise.",
  live_patch_disabled: "Live eBay qty changes are switched off.",
  live_qty_changed: "eBay qty changed since the raise. Undo by hand.",
  live_qty_unreadable: "Could not read live eBay qty, so nothing was changed.",
  decision_log_failed: "Could not write the decision log, so nothing was changed.",
  notification_dismissed: "This bell was dismissed.",
  already_undone: "Already undone.",
  undo_window_expired: "Undo window (7 days) has passed.",
  ebay_not_connected: "eBay is not connected, so nothing was changed.",
  sync_failed: "The raise did not apply.",
  undo_failed: "Undo did not restore the old qty.",
  unauthorized: "Sign in as an admin first.",
  forbidden: "Admins only.",
};

/** Message for a brain-safe-act raise response. */
export function raiseMessage(res, fallback) {
  const code = res && typeof res.error === "string" ? res.error : "";
  const plain = RAISE_ERRORS[code] || "";
  const reason = res && typeof res.reason === "string" ? res.reason : "";
  if (plain && reason && reason !== plain) return plain + " (" + reason + ")";
  return plain || reason || fallback || "Safe acts are unavailable right now.";
}

/** Request bodies. Only the three phase 6 raise modes. */
export function buildPreviewBody(productId, variantId) {
  return { mode: "raise_preview", product_id: String(productId).trim(), variant_id: String(variantId).trim() };
}
export function buildConfirmBody(notificationId) {
  return { mode: "raise_confirm", notification_id: String(notificationId) };
}
export function buildUndoBody(actLogId) {
  return { mode: "raise_undo", act_log_id: String(actLogId) };
}

/** Whole non-negative qty or null. */
export function qtyOf(value) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? Math.trunc(n) : null;
}

/** jsonb payload -> object. */
export function payloadOf(value) {
  if (value && typeof value === "object") return value;
  if (typeof value === "string") {
    try { const p = JSON.parse(value); return p && typeof p === "object" ? p : {}; } catch { return {}; }
  }
  return {};
}

/** Bell -> view model with before/after. A relist proposal or can_confirm false never gets Confirm. */
export function bellView(row) {
  const p = payloadOf(row?.payload);
  const relist = p.kind === "relist_proposal";
  return {
    id: row?.id,
    sku: row?.sku || p.sku || p.product_code || "Unknown SKU",
    before: qtyOf(p.before_qty),
    after: qtyOf(p.after_qty),
    canConfirm: !relist && p.can_confirm === true,
    relist,
    isTest: p.is_test === true,
    note: row?.propose || row?.detail || "",
    createdAt: row?.created_at || null,
  };
}

function fmtQty(n) {
  return n === null || n === undefined ? "?" : String(n);
}

function fmtWhen(iso) {
  return iso ? new Date(iso).toLocaleString("en-US", { timeZone: "America/New_York" }) + " ET" : "";
}

function setStatus(text) {
  const el = document.getElementById("qrStatus");
  if (el) el.textContent = text;
}

function buildLoginRedirect() {
  const next = location.pathname + location.search + location.hash;
  return "/pages/admin/login.html?next=" + encodeURIComponent(next);
}

function emptyState(root, title, detail) {
  const box = document.createElement("div");
  box.className = "bg-white border-4 border-dashed border-black p-6 text-center";
  const t = document.createElement("div");
  t.className = "font-black uppercase tracking-tighter text-lg";
  t.textContent = title;
  const d = document.createElement("p");
  d.className = "text-xs sm:text-sm text-gray-500 mt-1";
  d.textContent = detail;
  box.append(t, d);
  root.replaceChildren(box);
}

function field(card, name) {
  return card.querySelector('[data-field="' + name + '"]');
}

/** Fill one card (bell or act) with before/after. */
function fillCard(card, { sku, meta, status, before, after, note }) {
  field(card, "sku").textContent = sku;
  field(card, "meta").textContent = meta;
  field(card, "status").textContent = status;
  field(card, "before").textContent = fmtQty(before);
  field(card, "after").textContent = fmtQty(after);
  field(card, "note").textContent = note || "";
}

function showUndo(card, actLogId) {
  const undo = card.querySelector('button[data-action="undo"]');
  if (!undo || !actLogId) return;
  undo.classList.remove("hidden");
  undo.disabled = false;
  undo.onclick = () => runUndo(card, actLogId);
}

async function runConfirm(card, view) {
  const btn = card.querySelector('button[data-action="confirm"]');
  const result = field(card, "result");
  btn.disabled = true;
  result.textContent = "Raising on eBay…";
  const res = await invokeSafeAct(buildConfirmBody(view.id));
  const data = res.data || {};
  if (res.ok && data.status === "applied") {
    field(card, "status").textContent = "raised";
    field(card, "before").textContent = fmtQty(qtyOf(data.before_qty));
    field(card, "after").textContent = fmtQty(qtyOf(data.after_qty));
    result.textContent = "Raised " + fmtQty(qtyOf(data.before_qty)) + " → " + fmtQty(qtyOf(data.after_qty)) + ". Undo puts it back.";
    showUndo(card, data.act_log_id);
    return;
  }
  result.textContent = raiseMessage(data, res.ok ? "Raise did not apply." : res.message);
  if (data.error !== "already_matched" && data.error !== "notification_dismissed") btn.disabled = false;
}

async function runUndo(card, actLogId) {
  const btn = card.querySelector('button[data-action="undo"]');
  const result = field(card, "result");
  btn.disabled = true;
  result.textContent = "Undoing…";
  const res = await invokeSafeAct(buildUndoBody(actLogId));
  const data = res.data || {};
  if (res.ok) {
    field(card, "status").textContent = "undone";
    const back = qtyOf(data.after_qty ?? data.before_qty_restored ?? data.target_qty);
    result.textContent = back === null ? "Undone. Old qty restored." : "Undone. eBay qty back to " + back + ".";
    return;
  }
  result.textContent = raiseMessage(data, res.message);
  if (data.error !== "already_undone" && data.error !== "undo_window_expired") btn.disabled = false;
}

function renderBell(tpl, row, focusId) {
  const view = bellView(row);
  const card = tpl.content.firstElementChild.cloneNode(true);
  fillCard(card, {
    sku: view.sku,
    meta: [view.isTest ? "smoke" : "", fmtWhen(view.createdAt)].filter(Boolean).join(" · "),
    status: view.relist ? "relist proposal" : "waiting",
    before: view.before,
    after: view.after,
    note: view.relist ? "Ended listing. Relist is a proposal only; no Confirm here." : view.note,
  });
  const btn = card.querySelector('button[data-action="confirm"]');
  if (!view.canConfirm || view.before === null || view.after === null) {
    btn.disabled = true;
    btn.textContent = view.relist ? "Proposal only" : "Cannot confirm";
  } else {
    btn.addEventListener("click", () => runConfirm(card, view));
  }
  if (focusId && view.id === focusId) card.classList.add("ring-4", "ring-kkpink");
  return card;
}

function renderAct(tpl, act, undoneIds) {
  const card = tpl.content.firstElementChild.cloneNode(true);
  const undone = act.status === "undone" || undoneIds.has(act.id);
  const fresh = act.created_at && Date.now() - new Date(act.created_at).getTime() < UNDO_WINDOW_MS;
  fillCard(card, {
    sku: act.sku || "Unknown SKU",
    meta: fmtWhen(act.created_at),
    status: undone ? "undone" : act.status,
    before: qtyOf(act.before_qty),
    after: qtyOf(act.after_qty),
    note: undone ? "Already undone." : fresh ? "Undo restores the before qty if eBay still shows the after qty." : "Undo window (7 days) has passed.",
  });
  card.querySelector('button[data-action="confirm"]').classList.add("hidden");
  if (act.status === "applied" && !undone && fresh) showUndo(card, act.id);
  return card;
}

async function loadBells(focusId) {
  const root = document.getElementById("qrBells");
  const tpl = document.getElementById("qrBellTemplate");
  if (!root || !tpl) return 0;
  const { data, error } = await getSb()
    .from("brain_notifications")
    .select(BELL_COLUMNS)
    .eq("theme", RAISE_THEME)
    .is("dismissed_at", null)
    .is("acted_at", null)
    .order("created_at", { ascending: false })
    .limit(MAX_ROWS);
  if (error) {
    if (isMissingRelation(error)) { emptyState(root, "Bells are not set up yet.", "Nothing to show."); return 0; }
    console.error("[qty-raise] bells failed", error);
    emptyState(root, "Could not load raise bells.", error.message || "Refresh to retry.");
    return 0;
  }
  const rows = Array.isArray(data) ? data : [];
  if (!rows.length) { emptyState(root, "No raises waiting.", "Raise bells show up here after a restock."); return 0; }
  root.replaceChildren(...rows.map((row) => renderBell(tpl, row, focusId)));
  return rows.length;
}

async function loadActs() {
  const root = document.getElementById("qrActs");
  const tpl = document.getElementById("qrBellTemplate");
  if (!root || !tpl) return;
  const since = new Date(Date.now() - UNDO_WINDOW_MS).toISOString();
  const { data, error } = await getSb()
    .from("brain_act_log")
    .select(ACT_COLUMNS)
    .in("act_type", [RAISE_ACT_TYPE, RAISE_UNDO_ACT_TYPE])
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(MAX_ROWS * 2);
  if (error) {
    if (isMissingRelation(error)) { emptyState(root, "Act log is not set up yet.", "Nothing to undo."); return; }
    console.error("[qty-raise] acts failed", error);
    emptyState(root, "Could not load recent raises.", error.message || "Refresh to retry.");
    return;
  }
  const rows = Array.isArray(data) ? data : [];
  const undoneIds = new Set(rows.filter((r) => r.act_type === RAISE_UNDO_ACT_TYPE && r.status === "applied" && r.undo_of).map((r) => r.undo_of));
  const raises = rows.filter((r) => r.act_type === RAISE_ACT_TYPE).slice(0, MAX_ROWS);
  if (!raises.length) { emptyState(root, "No raises in the last 7 days.", "Confirmed raises show up here with Undo."); return; }
  root.replaceChildren(...raises.map((act) => renderAct(tpl, act, undoneIds)));
}

async function loadAll() {
  setStatus("Loading…");
  const focus = new URLSearchParams(location.search).get("id");
  const focusId = focus && UUID_RE.test(focus) ? focus : null;
  const [count] = await Promise.all([loadBells(focusId), loadActs()]);
  setStatus(count ? count + " raise" + (count === 1 ? "" : "s") + " waiting." : "No raises waiting.");
}

async function onPreview(ev) {
  ev.preventDefault();
  const productId = document.getElementById("qrProductId")?.value.trim() || "";
  const variantId = document.getElementById("qrVariantId")?.value.trim() || "";
  const out = document.getElementById("qrPreviewResult");
  const btn = ev.target.querySelector('button[type="submit"]');
  if (!UUID_RE.test(productId) || !UUID_RE.test(variantId)) {
    out.textContent = "Product id and variant id must both be uuids.";
    return;
  }
  btn.disabled = true;
  out.textContent = "Previewing (no eBay call)…";
  const res = await invokeSafeAct(buildPreviewBody(productId, variantId));
  const data = res.data || {};
  btn.disabled = false;
  if (res.ok) {
    out.textContent = "Before " + fmtQty(qtyOf(data.before_qty)) + " → after " + fmtQty(qtyOf(data.after_qty)) + ". Bell ready below.";
    await loadBells(data.notification_id || null);
    return;
  }
  out.textContent = raiseMessage(data, res.message);
}

async function boot() {
  const check = await requireAdmin();
  if (!check.ok) {
    location.replace(buildLoginRedirect());
    return;
  }
  await initAdminNav("Raise eBay qty");
  document.getElementById("qrRefresh")?.addEventListener("click", () => loadAll());
  document.getElementById("qrPreviewForm")?.addEventListener("submit", onPreview);
  await loadAll();
}

if (typeof document !== "undefined") {
  boot().catch((err) => {
    console.error("[qty-raise] boot failed", err);
    setStatus("Page failed to load. Refresh to retry.");
  });
}
