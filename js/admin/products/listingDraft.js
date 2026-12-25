/**
 * Phone listing draft panel (brain/28-listing-creation-pipeline phase 10).
 * Stacked layout, large Preview / Confirm / Undo / Publish buttons, coverage line from
 * v_brain_listing_coverage (site, eBay, Amazon false, TikTok false).
 * Calls brain-safe-act modes only: listing_create_preview, listing_create_confirm,
 * listing_create_undo, listing_create_publish. The browser never calls eBay.
 * Not mounted yet: phase 11 adds the script tag and mount point on pages/admin/products.html.
 */

import { getSb, isMissingRelation, invokeSafeAct } from "/js/admin/brain/client.js";

const COVERAGE_VIEW = "v_brain_listing_coverage";
const COVERAGE_COLUMNS = "product_id, code, site_listed, ebay_status, ebay_blocked, ebay_do_not_list, site_only_backorder, amazon_listed, tiktok_listed, sold_30d, ebay_missing, coverage_rank";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BTN = "w-full min-h-[48px] px-4 py-3 border-4 border-black font-black uppercase tracking-tight text-base disabled:opacity-40";

export const LISTING_DRAFT_MODES = Object.freeze({
  preview: "listing_create_preview",
  confirm: "listing_create_confirm",
  undo: "listing_create_undo",
  publish: "listing_create_publish",
});

/** Plain words for listing_create refusal codes (falls back to the function's own reason). */
export const LISTING_DRAFT_ERRORS = {
  do_not_list: "On the eBay do-not-list. Site only, no eBay draft.",
  backorder_blocked: "Site-only backorder item. It never goes on eBay.",
  policy_blocked: "Blocked by the policy guard.",
  missing_landed_cost: "No landed cost set. Add a unit cost first.",
  floor_refused: "Price is below the floor.",
  draft_refused: "Draft refused (see reasons).",
  kill_switch_off: "Safe acts are switched off (kill switch).",
  act_type_disabled: "Listing create is switched off (listing_create flag).",
  daily_cap_unconfigured: "No daily listing cap is set, so nothing was sent.",
  daily_cap_reached: "Today's listing limit is used up.",
  settings_unavailable: "Brain settings could not be read, so nothing was sent.",
  away_mode_price_refused: "Away mode is on. Confirm and publish wait until you are back.",
  away_mode_unreadable: "Away mode could not be read, so nothing was sent.",
  already_on_ebay: "Already has an eBay listing or draft.",
  variant_required: "Pick one variant, then preview again.",
  category_missing: "No eBay category id on this product.",
  channel_qty_unavailable: "No sellable qty for eBay.",
  create_failed: "eBay did not finish the draft. Nothing was published.",
  undo_active_listing: "Listing is live. Ending it is a human step on eBay.",
  already_undone: "Already undone.",
  discard_failed: "Draft was not removed.",
  unauthorized: "Sign in as an admin first.",
  forbidden: "Admins only.",
};

/** Message for a brain-safe-act listing_create response. */
export function listingDraftMessage(res, fallback) {
  const code = res && typeof res.error === "string" ? res.error : "";
  const plain = LISTING_DRAFT_ERRORS[code] || "";
  const reason = res && typeof res.reason === "string" ? res.reason : "";
  if (plain && reason && reason !== plain) return plain + " (" + reason + ")";
  return plain || reason || fallback || "Safe acts are unavailable right now.";
}

/** Request bodies. Only the four listing_create modes. */
export function buildPreviewBody(productId, variantId) {
  const body = { mode: LISTING_DRAFT_MODES.preview, product_id: String(productId).trim() };
  const v = variantId ? String(variantId).trim() : "";
  if (v) body.variant_id = v;
  return body;
}
export function buildConfirmBody(notificationId) {
  return { mode: LISTING_DRAFT_MODES.confirm, notification_id: String(notificationId) };
}
export function buildUndoBody(actLogId) {
  return { mode: LISTING_DRAFT_MODES.undo, act_log_id: String(actLogId) };
}
export function buildPublishBody(actLogId) {
  return { mode: LISTING_DRAFT_MODES.publish, act_log_id: String(actLogId) };
}

function yesNo(v) {
  return v === true ? "yes" : "no";
}

/** Coverage row -> one phone line. Amazon and TikTok are always false in this plan. */
export function coverageLine(row) {
  if (!row) return "Coverage: not in the coverage view yet.";
  let ebay = row.ebay_status ? String(row.ebay_status) : "not listed";
  if (row.ebay_blocked === true) ebay = "blocked" + (row.site_only_backorder === true ? " (backorder)" : row.ebay_do_not_list !== false ? " (do-not-list)" : "");
  return "Site " + yesNo(row.site_listed) + " · eBay " + ebay + " · Amazon no · TikTok no";
}

function fmtMoney(cents) {
  const n = Number(cents);
  return Number.isFinite(n) ? "$" + (n / 100).toFixed(2) : "?";
}

function summarize(obj) {
  if (!obj || typeof obj !== "object") return "";
  const price = obj.price_cents ?? obj.priceCents;
  const title = obj.title || "";
  const parts = [];
  if (title) parts.push(String(title));
  if (price !== undefined && price !== null) parts.push(fmtMoney(price));
  if (obj.qty !== undefined && obj.qty !== null) parts.push("qty " + obj.qty);
  return parts.join(" · ");
}

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}

function button(label, cls, action) {
  const b = el("button", BTN + " " + cls, label);
  b.type = "button";
  b.dataset.action = action;
  return b;
}

async function loadCoverage(productId) {
  const { data, error } = await getSb().from(COVERAGE_VIEW).select(COVERAGE_COLUMNS).eq("product_id", productId).maybeSingle();
  if (error) {
    if (isMissingRelation(error)) return { row: null, note: "Coverage view is not live yet." };
    console.error("[listing-draft] coverage failed", error);
    return { row: null, note: "Could not load coverage." };
  }
  return { row: data || null, note: "" };
}

/**
 * Mount the draft panel into root for one product.
 * opts: { productId, variantId? }. Returns { refresh }.
 */
export function mountListingDraft(root, opts = {}) {
  if (!root) return { refresh: async () => {} };
  const productId = String(opts.productId || "").trim();
  const variantId = String(opts.variantId || "").trim();
  const state = { notificationId: null, actLogId: null, busy: false };

  const box = el("section", "flex flex-col gap-3 bg-white border-4 border-black p-4 w-full max-w-md");
  const head = el("h3", "font-black uppercase tracking-tighter text-lg", "eBay draft");
  const coverage = el("p", "text-sm font-bold");
  coverage.dataset.field = "coverage";
  const beforeAfter = el("div", "flex flex-col gap-1 text-sm");
  const before = el("p", "", "");
  const after = el("p", "", "");
  beforeAfter.append(before, after);
  const result = el("p", "text-sm text-gray-700 min-h-[1.5rem]", "");
  result.setAttribute("role", "status");
  result.setAttribute("aria-live", "polite");
  const bPreview = button("Preview (no eBay call)", "bg-white", "preview");
  const bConfirm = button("Confirm draft", "bg-black text-white", "confirm");
  const bUndo = button("Undo draft", "bg-white", "undo");
  const bPublish = button("Publish", "bg-white", "publish");
  bConfirm.disabled = true;
  bUndo.classList.add("hidden");
  bPublish.classList.add("hidden");
  const note = el("p", "text-xs text-gray-500", "Confirm makes a draft only. Publish is a separate tap. Undo after publish is a human step on eBay.");
  box.append(head, coverage, beforeAfter, bPreview, bConfirm, bUndo, bPublish, result, note);
  root.replaceChildren(box);

  function busy(on) {
    state.busy = on;
    [bPreview, bConfirm, bUndo, bPublish].forEach((b) => { if (on) b.dataset.wasDisabled = b.disabled ? "1" : ""; b.disabled = on ? true : b.dataset.wasDisabled === "1"; });
  }

  async function refresh() {
    if (!UUID_RE.test(productId)) {
      coverage.textContent = "Save the product first.";
      bPreview.disabled = true;
      return;
    }
    const cov = await loadCoverage(productId);
    coverage.textContent = cov.note || coverageLine(cov.row);
    if (cov.row && cov.row.ebay_blocked === true) {
      bPreview.disabled = true;
      result.textContent = "eBay is blocked for this SKU. It stays site only.";
    }
  }

  async function onPreview() {
    if (state.busy) return;
    if (!UUID_RE.test(productId) || (variantId && !UUID_RE.test(variantId))) { result.textContent = "Product id (and variant id) must be uuids."; return; }
    busy(true);
    result.textContent = "Previewing (no eBay call)…";
    const res = await invokeSafeAct(buildPreviewBody(productId, variantId));
    const data = res.data || {};
    busy(false);
    if (res.ok && data.ok !== false) {
      before.textContent = "Before: " + (summarize(data.before) || "not on eBay");
      after.textContent = "After: " + (summarize(data.after) || "draft ready");
      state.notificationId = data.notification_id && UUID_RE.test(String(data.notification_id)) ? String(data.notification_id) : null;
      bConfirm.disabled = !state.notificationId;
      result.textContent = state.notificationId ? "Preview ready. Confirm creates the eBay draft (not published)." : "Preview logged, but no bell id came back.";
      return;
    }
    bConfirm.disabled = true;
    result.textContent = listingDraftMessage(data, res.message);
  }

  async function onConfirm() {
    if (state.busy || !state.notificationId) return;
    busy(true);
    result.textContent = "Creating eBay draft…";
    const res = await invokeSafeAct(buildConfirmBody(state.notificationId));
    const data = res.data || {};
    busy(false);
    if (res.ok && data.ok !== false) {
      state.actLogId = data.act_log_id && UUID_RE.test(String(data.act_log_id)) ? String(data.act_log_id) : null;
      bConfirm.disabled = true;
      bPreview.disabled = true;
      result.textContent = "Draft created" + (data.offer_id ? " (offer " + data.offer_id + ")" : "") + " at " + fmtMoney(data.price_cents) + ". Not published.";
      if (state.actLogId) {
        bUndo.classList.remove("hidden"); bUndo.disabled = false;
        bPublish.classList.remove("hidden"); bPublish.disabled = false;
      }
      await refresh();
      return;
    }
    result.textContent = listingDraftMessage(data, res.message);
  }

  async function onUndo() {
    if (state.busy || !state.actLogId) return;
    busy(true);
    result.textContent = "Removing draft…";
    const res = await invokeSafeAct(buildUndoBody(state.actLogId));
    const data = res.data || {};
    busy(false);
    if (res.ok && data.ok !== false) {
      bUndo.disabled = true; bPublish.disabled = true;
      result.textContent = "Draft removed from eBay.";
      await refresh();
      return;
    }
    result.textContent = listingDraftMessage(data, res.message);
  }

  async function onPublish() {
    if (state.busy || !state.actLogId) return;
    if (typeof window !== "undefined" && !window.confirm("Publish this listing live on eBay?")) return;
    busy(true);
    result.textContent = "Publishing…";
    const res = await invokeSafeAct(buildPublishBody(state.actLogId));
    const data = res.data || {};
    busy(false);
    if (res.ok && data.ok !== false && data.published === true) {
      bPublish.disabled = true; bUndo.disabled = true;
      result.textContent = "Live on eBay" + (data.listing_id ? " (listing " + data.listing_id + ")" : "") + ". Ending it is a human step on eBay.";
      await refresh();
      return;
    }
    result.textContent = listingDraftMessage(data, res.message);
  }

  bPreview.addEventListener("click", onPreview);
  bConfirm.addEventListener("click", onConfirm);
  bUndo.addEventListener("click", onUndo);
  bPublish.addEventListener("click", onPublish);
  refresh().catch((err) => { console.error("[listing-draft] refresh failed", err); coverage.textContent = "Could not load coverage."; });
  return { refresh };
}
