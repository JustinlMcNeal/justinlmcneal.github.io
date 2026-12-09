/** Brain Acts tab (brain/10-brain-page phase 8). brain_act_log newest first, with Undo. */

import { getSb, escHtml, isMissingRelation, invokeSafeAct } from "./client.js";
import { renderEmpty, renderWaits } from "./empty.js";

const LIMIT = 100;
const STATUSES = ["applied", "undone", "failed"]; // previewed rows stay hidden
const LISTING_ACT_TYPE = "ebay_listing_text";

const BUNDLE_DISCOUNT_ACT_TYPE = "ebay_bundle_discount";
const BUNDLE_CREATE_ACT_TYPE = "ebay_bundle_create";
const PRICE_ACT_TYPE = "ebay_price_act";

/** Price rows (plan 16 ebay_price_act): before/after_price_cents + before/after_ad_pct columns, before/after_text JSON { lever, price_cents, ad_pct, best_offer }. */
function priceCentsText(v) {
  if (v === null || v === undefined || v === "") return "?";
  const x = Number(v);
  return Number.isFinite(x) ? "$" + (x / 100).toFixed(2) : "?";
}
function priceLeverWord(lever) {
  return lever === "ebay_ads" ? "ad rate" : lever === "best_offer" ? "Best Offer" : "price";
}
function bestOfferText(b) {
  if (!b || typeof b !== "object" || b.enabled !== true) return "Best Offer off";
  const acc = b.auto_accept_cents ?? b.autoAcceptCents;
  const dec = b.auto_decline_cents ?? b.autoDeclineCents;
  const has = (v) => v !== null && v !== undefined && v !== "";
  return "Best Offer on" + (has(acc) ? " \u00b7 accept " + priceCentsText(acc) : "") + (has(dec) ? " \u00b7 decline " + priceCentsText(dec) : "");
}
/** One side of a price act. col = the numeric snapshot column for that side (price cents or ad pct), side = parsed before/after_text JSON or the undo result side. */
function priceSideText(lever, col, side) {
  const s = side && typeof side === "object" ? side : {};
  if (lever === "ebay_ads") {
    const raw = col ?? s.ad_pct ?? s.adPct;
    if (raw === null || raw === undefined || raw === "") return "no ad";
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? n + "%" : "no ad";
  }
  if (lever === "best_offer") {
    const b = s.best_offer ?? s.bestOffer;
    return b && typeof b === "object" ? bestOfferText(b) : "?";
  }
  return priceCentsText(col ?? s.price_cents ?? s.priceCents);
}
/** "price: $20.99 \u2192 $19.99" (the SKU is shown before it in the row meta). */
function priceActLabel(r) {
  const lever = r.lever || "ebay_price";
  const bCol = lever === "ebay_ads" ? r.before_ad_pct : lever === "ebay_price" || !r.lever ? r.before_price_cents : null;
  const aCol = lever === "ebay_ads" ? r.after_ad_pct : lever === "ebay_price" || !r.lever ? r.after_price_cents : null;
  return escHtml(priceLeverWord(lever)) + ": " + escHtml(priceSideText(lever, bCol, parseActJson(r.before_text))) +
    " \u2192 " + escHtml(priceSideText(lever, aCol, parseActJson(r.after_text)));
}

/** Bundle rows store JSON in before_text/after_text: { promotion_id, percent, group_key, ... }. */
function parseActJson(t) {
  if (t && typeof t === "object") return t;
  try { const o = JSON.parse(String(t ?? "")); return o && typeof o === "object" ? o : {}; } catch { return {}; }
}
function bundleGroupName(key) {
  const k = String(key ?? "").trim();
  return k ? k.charAt(0).toUpperCase() + k.slice(1) : "";
}
function bundlePct(v) {
  return v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? "?" : String(Number(v));
}
/** Bundle discount rows (confirm and undo): "Charms buy-2: 10% \u2192 15%". */
function bundleActLabel(r) {
  if (r.act_type === BUNDLE_CREATE_ACT_TYPE) return "new 2-pack listing \u00b7 no undo";
  const b = parseActJson(r.before_text);
  const a = parseActJson(r.after_text);
  const group = bundleGroupName(a.group_key || b.group_key);
  return (group ? group + " " : "") + "buy-2: " + escHtml(bundlePct(r.before_qty ?? b.percent)) + "% \u2192 " +
    escHtml(bundlePct(r.after_qty ?? a.percent)) + "%";
}
const COLS = "id, act_type, sku, product_id, variant_id, before_qty, after_qty, status, undo_of, error, created_at, created_by, decision_id, notification_id, lever, before_text, after_text, before_price_cents, after_price_cents, before_ad_pct, after_ad_pct";

function fmtTs(ts) {
  if (!ts) return "";
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return String(ts);
  return d.toLocaleString("en-US", {
    timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
  }) + " ET";
}

/** Same rule as the bell (adminNav.js): only an applied, non-undo, not-yet-undone row. */
function canUndo(r) {
  return r.status === "applied" && r.act_type !== "undo" && !r.undo_of;
}

const STATUS_CLASS = {
  applied: "bg-green-100 text-green-800",
  undone: "bg-gray-100 text-gray-700",
  failed: "bg-red-100 text-red-800",
};

/** Listing text rows: "ebay_title: before → after", each text clipped to ~60 chars, escaped. */
function clipActText(s, max = 60) {
  const t = String(s ?? "");
  return t.length > max ? t.slice(0, max - 1) + "\u2026" : t;
}
function listingTextLabel(r) {
  const lever = r.lever || "text";
  const before = r.before_text == null || r.before_text === "" ? "(none)" : clipActText(r.before_text);
  const after = r.after_text == null || r.after_text === "" ? "(none)" : clipActText(r.after_text);
  return escHtml(lever) + ": " + escHtml(before) + " \u2192 " + escHtml(after);
}

function rowHtml(r) {
  const label = r.undo_of ? "undo" : (r.status || "unknown");
  const qty = r.before_qty != null || r.after_qty != null
    ? escHtml(r.before_qty ?? "?") + " \u2192 " + escHtml(r.after_qty ?? "?")
    : "";
  const isBundle = r.act_type === BUNDLE_DISCOUNT_ACT_TYPE || r.act_type === BUNDLE_CREATE_ACT_TYPE;
  const change = r.act_type === LISTING_ACT_TYPE ? listingTextLabel(r) : isBundle ? bundleActLabel(r) : r.act_type === PRICE_ACT_TYPE ? priceActLabel(r) : (qty ? "qty " + qty : "");
  const meta = [r.sku ? escHtml(r.sku) : "", change, r.created_by ? "by " + escHtml(r.created_by) : ""]
    .filter(Boolean)
    .join(r.act_type === PRICE_ACT_TYPE ? " " : " \u00b7 ");
  return (
    '<li class="brain-act rounded-xl border border-gray-200 bg-white p-3" data-act-id="' + escHtml(r.id) + '">' +
    '<div class="flex flex-wrap items-center gap-2">' +
    '<span class="rounded-full px-2 py-0.5 text-xs font-bold ' + (STATUS_CLASS[r.status] || "bg-gray-100 text-gray-700") + '">' + escHtml(label) + "</span>" +
    '<span class="text-sm font-semibold text-gray-900">' + escHtml(r.act_type || "") + "</span>" +
    '<span class="ml-auto text-xs text-gray-500">' + escHtml(fmtTs(r.created_at)) + "</span>" +
    "</div>" +
    (meta ? '<p class="mt-1 text-xs text-gray-600 break-words">' + meta + "</p>" : "") +
    (r.error ? '<p class="mt-1 text-xs text-red-700 break-words">' + escHtml(r.error) + "</p>" : "") +
    (canUndo(r)
      ? '<div class="mt-2 flex flex-wrap items-center gap-2">' +
        '<button type="button" data-act-undo="' + escHtml(r.id) + '" class="min-h-[44px] rounded-lg border border-gray-400 bg-white px-4 text-sm font-semibold hover:border-black">Undo</button>' +
        '<span data-act-msg class="text-xs text-gray-600"></span>' +
        "</div>"
      : "") +
    "</li>"
  );
}

async function loadActs(sb) {
  const { data, error } = await sb
    .from("brain_act_log")
    .select(COLS)
    .in("status", STATUSES)
    .order("created_at", { ascending: false })
    .limit(LIMIT);
  return { rows: data || [], error };
}

export async function mount(panel) {
  if (!panel) return;
  panel.innerHTML = '<p class="text-sm text-gray-500">Loading acts\u2026</p>';

  let sb;
  try {
    sb = getSb();
  } catch (err) {
    console.debug("[brain] acts client unavailable:", err);
  }
  if (!sb) {
    renderEmpty(panel, { title: "Could not reach the database.", detail: "Refresh to try again." });
    return;
  }

  const { rows, error } = await loadActs(sb);
  if (error) {
    if (isMissingRelation(error)) {
      renderWaits(panel, 4);
      return;
    }
    console.debug("[brain] acts load failed:", error);
    renderEmpty(panel, { title: "Could not load acts.", detail: error.message || "Refresh to try again." });
    return;
  }
  if (!rows.length) {
    renderEmpty(panel, { title: "No acts yet.", detail: "Applied, undone, and failed safe acts show here." });
    return;
  }

  panel.innerHTML =
    '<p class="mb-3 text-xs text-gray-500">Newest ' + rows.length + " (max " + LIMIT + "). Previews are hidden. Undo goes through brain-safe-act; the browser never calls eBay.</p>" +
    '<ul class="space-y-2">' + rows.map(rowHtml).join("") + "</ul>";

  panel.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-act-undo]");
    if (!btn || btn.disabled) return;
    const id = btn.getAttribute("data-act-undo");
    if (!id) return;
    const row = rows.find((r) => String(r.id) === String(id));
    const isListing = row?.act_type === LISTING_ACT_TYPE;
    const isBundleDiscount = row?.act_type === BUNDLE_DISCOUNT_ACT_TYPE;
    const isPrice = row?.act_type === PRICE_ACT_TYPE;
    const priceLever = row?.lever || "ebay_price";
    const question = isListing
      ? "Undo this act? This puts the old eBay text back on the listing."
      : isBundleDiscount
        ? "Undo this act? This puts the old buy-2 percent back on the eBay promotion."
        : isPrice
        ? "Undo this act? This restores the previous " + (priceLever === "ebay_ads" ? "ad rate" : priceLever === "best_offer" ? "Best Offer terms" : "price") + " on eBay."
        : "Undo this act? This restores the previous quantity on the channel.";
    if (!window.confirm(question)) return;
    const msgEl = btn.parentElement?.querySelector("[data-act-msg]");
    btn.disabled = true;
    btn.textContent = "Undoing\u2026";
    const res = await invokeSafeAct({ mode: isListing ? "listing_undo" : isBundleDiscount ? "bundle_undo_discount" : isPrice ? "price_undo" : "undo", act_log_id: id });
    const d = res.data || {};
    if (res.ok && isListing) {
      if (msgEl) msgEl.textContent = "Undone." + (d.sku ? " " + d.sku : "") + " old eBay " + (d.field || "text") + " is back.";
      btn.remove();
    } else if (res.ok && isPrice) {
      // price_undo returns applied (what the act set = live before the undo) and restored (what was put back).
      if (msgEl) msgEl.textContent = "Undone. " + (d.sku || row?.sku || "") + " " + priceLeverWord(priceLever) + ": " +
        priceSideText(priceLever, null, d.applied) + " \u2192 " + priceSideText(priceLever, null, d.restored) + ".";
      btn.remove();
    } else if (res.ok && isBundleDiscount) {
      // bundle_undo_discount returns live_percent_before_undo + restored_percent (not from_qty/restored_qty).
      const group = bundleGroupName(parseActJson(row?.after_text).group_key || parseActJson(row?.before_text).group_key);
      if (msgEl) msgEl.textContent = "Undone. " + (group ? group + " " : "") + "buy-2: " + bundlePct(d.live_percent_before_undo) + "% \u2192 " + bundlePct(d.restored_percent) + "%.";
      btn.remove();
    } else if (res.ok) {
      const detail = d.sku ? " " + d.sku + " " + (d.from_qty ?? "?") + " \u2192 " + (d.restored_qty ?? "?") + "." : "";
      if (msgEl) msgEl.textContent = "Undone." + detail;
      btn.remove();
    } else {
      if (msgEl) msgEl.textContent = "Undo refused: " + res.message;
      btn.disabled = false;
      btn.textContent = "Undo";
    }
  });
}
