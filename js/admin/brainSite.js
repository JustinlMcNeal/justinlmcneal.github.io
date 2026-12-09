/**
 * Brain Site panel (brain/17-site-pod phase 8).
 * Preview -> confirm a site-only fire sale, undo it, and flag / clear site_only_backorder.
 * Calls the phase 7 site act modes on brain-ebay-pulse as the signed-in admin. Never retries.
 */

import { getSb, escHtml } from "./brain/client.js";

const PULSE_FN = "brain-ebay-pulse";
const MODES = {
  preview: "site_fire_sale_preview",
  confirm: "site_fire_sale_confirm",
  undo: "site_fire_sale_undo",
  flag: "site_backorder_flag",
};
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Plain words for site act refusal codes (server message is appended when it adds detail). */
const SITE_ERRORS = {
  site_act_requires_admin_jwt: "Sign in as an admin first.",
  invalid_product: "Enter a product code or id.",
  invalid_pct: "Percent off must be a whole number 5-50.",
  invalid_days: "Days must be a whole number 1-30.",
  invalid_promotion: "Enter the fire sale promotion id.",
  invalid_on: "Pick flag on or off.",
  product_not_found: "No product with that code or id.",
  product_read_failed: "Could not read the product, so nothing changed.",
  settings_unavailable: "Brain settings could not be read, so nothing changed.",
  act_type_disabled: "This act is switched off in Brain settings.",
  daily_cap_unconfigured: "No daily cap is set for this act in Brain settings.",
  daily_cap_reached: "Today's limit for this act is used up.",
  kill_switch_off: "Acts are switched off (kill switch).",
  product_inactive: "Product is inactive on the site.",
  no_site_stock: "No active site stock to sell.",
  profit_unknown: "Price or cost is missing, so the profit bar cannot be checked.",
  soft_bar_not_cleared: "Profit after the discount is under the ~$2 bar.",
  fire_sale_already_active: "This SKU already has an active fire sale. Undo it first.",
  promotions_read_failed: "Could not read promotions, so nothing changed.",
  promotion_insert_failed: "The promotion could not be created.",
  decision_failed: "Could not write the decision log, so the change was rolled back.",
  promotion_not_found: "No promotion with that id.",
  not_site_fire_sale: "Only Brain fire sales (FIRE-*) can be undone here.",
  promotion_update_failed: "The promotion could not be switched off.",
  flag_unreadable: "The backorder flag is not readable yet (column not applied), so nothing changed.",
  marketplace_read_failed: "Could not confirm eBay / Amazon state, so the flag was not set.",
  ebay_listing_active: "eBay listing is active. End it by hand first.",
  amazon_listing_active: "Amazon listing exists. End it by hand first.",
  flag_update_failed: "The flag could not be saved.",
  site_act_failed: "Unexpected error. Nothing was retried.",
  unauthorized: "Sign in as an admin first.",
  forbidden: "Admins only.",
};

export function siteMessage(res) {
  if (!res) return "Site acts are unavailable right now.";
  const plain = SITE_ERRORS[res.error] || "";
  const msg = typeof res.message === "string" ? res.message : "";
  if (plain && msg && msg !== plain) return plain + " (" + msg + ")";
  return plain || msg || (res.ok ? "Done." : "Site acts are unavailable right now.");
}

/** POST { mode, ...body } to brain-ebay-pulse. Returns { ok, data, message }. */
export async function invokeSiteAct(mode, body = {}) {
  try {
    const sb = getSb();
    if (!sb?.functions) return { ok: false, data: null, message: siteMessage(null) };
    const { data, error } = await sb.functions.invoke(PULSE_FN, { body: { ...body, mode } });
    if (!error) {
      const res = data && typeof data === "object" ? data : null;
      const ok = Boolean(res && res.ok !== false && !res.error);
      return { ok, data: res, message: siteMessage(res) };
    }
    const ctx = error.context;
    let res = null;
    if (ctx && typeof ctx.json === "function") {
      res = await ctx.json().catch(() => null);
      if (!res && ctx.status === 401) res = { ok: false, error: "unauthorized" };
      if (!res && ctx.status === 403) res = { ok: false, error: "forbidden" };
    }
    return { ok: false, data: res, message: siteMessage(res) };
  } catch (err) {
    console.debug("[brain] site act unavailable:", err);
    return { ok: false, data: null, message: siteMessage(null) };
  }
}

/** Product input -> { product_id } or { product_code }; null when blank. */
export function productRef(raw) {
  const v = String(raw ?? "").trim();
  if (!v) return null;
  return UUID_RE.test(v) ? { product_id: v } : { product_code: v };
}

function money(cents) {
  const n = Number(cents);
  return Number.isFinite(n) ? "$" + (n / 100).toFixed(2) : "?";
}

function fmtDate(ts) {
  if (!ts) return "";
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return String(ts);
  return d.toLocaleDateString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric" });
}

const BTN = "min-h-[44px] rounded-lg border-2 border-black bg-white px-4 text-sm font-bold hover:bg-gray-50 disabled:opacity-40";
const BTN_DARK = "min-h-[44px] rounded-lg border-2 border-black bg-black px-4 text-sm font-bold text-white disabled:opacity-40";
const INPUT = "min-h-[44px] rounded-lg border border-gray-300 px-3 text-sm";

function shellHtml() {
  return (
    '<div class="brain-site space-y-4" data-site-mount>' +
    '<p class="text-xs text-gray-600">Site-only acts. Fire sales create a KK site promotion only; the backorder flag keeps a hack-order SKU off eBay and Amazon. Nothing here touches a marketplace listing.</p>' +
    '<div class="rounded-xl border border-gray-200 bg-white p-4">' +
    '<h3 class="text-sm font-black uppercase tracking-wider">Fire sale</h3>' +
    '<div class="mt-2 flex flex-wrap items-end gap-2">' +
    '<label class="text-xs font-semibold">Product code or id<br><input data-site-product class="' + INPUT + '" autocomplete="off"></label>' +
    '<label class="text-xs font-semibold">% off<br><input data-site-pct type="number" min="5" max="50" step="1" value="20" class="' + INPUT + ' w-20"></label>' +
    '<label class="text-xs font-semibold">Days<br><input data-site-days type="number" min="1" max="30" step="1" value="14" class="' + INPUT + ' w-20"></label>' +
    '<button type="button" data-site-preview class="' + BTN + '">Preview</button>' +
    '<button type="button" data-site-confirm class="' + BTN_DARK + '" disabled>Confirm</button>' +
    "</div>" +
    '<div data-site-preview-out class="mt-3 text-sm text-gray-700"></div>' +
    "</div>" +
    '<div class="rounded-xl border border-gray-200 bg-white p-4">' +
    '<h3 class="text-sm font-black uppercase tracking-wider">Undo fire sale</h3>' +
    '<div class="mt-2 flex flex-wrap items-end gap-2">' +
    '<label class="text-xs font-semibold">Promotion id<br><input data-site-promo class="' + INPUT + ' w-80 max-w-full" autocomplete="off"></label>' +
    '<button type="button" data-site-undo class="' + BTN + '">Undo</button>' +
    "</div>" +
    '<p data-site-undo-msg class="mt-2 text-xs text-gray-600"></p>' +
    "</div>" +
    '<div class="rounded-xl border border-gray-200 bg-white p-4">' +
    '<h3 class="text-sm font-black uppercase tracking-wider">Site-only backorder</h3>' +
    '<div class="mt-2 flex flex-wrap items-end gap-2">' +
    '<label class="text-xs font-semibold">Product code or id<br><input data-site-flag-product class="' + INPUT + '" autocomplete="off"></label>' +
    '<button type="button" data-site-flag="on" class="' + BTN_DARK + '">Flag on</button>' +
    '<button type="button" data-site-flag="off" class="' + BTN + '">Clear</button>' +
    "</div>" +
    '<p data-site-flag-msg class="mt-2 text-xs text-gray-600"></p>' +
    "</div>" +
    "</div>"
  );
}

function previewHtml(d) {
  const p = d.product || {};
  const c = d.check || {};
  const g = d.gate || {};
  const name = escHtml(p.code || p.name || p.id || "");
  const lines = [
    '<p class="font-semibold">' + name + " \u00b7 " + escHtml(d.pct) + "% off for " + escHtml(d.days) + " days</p>",
    '<p class="' + (c.clears ? "text-green-700" : "text-red-700") + '">' + escHtml(c.message || siteMessage({ error: c.reason })) +
      (c.profit_after_cents != null ? " Profit after: " + escHtml(money(c.profit_after_cents)) + "." : "") + "</p>",
    '<p class="' + (g.ok ? "text-gray-600" : "text-red-700") + '">' +
      (g.ok ? "Gate open: " + escHtml(g.remaining) + " of " + escHtml(g.cap) + " left today." : escHtml(siteMessage({ error: g.code, message: g.message }))) + "</p>",
  ];
  const active = Array.isArray(d.active_fire_sales) ? d.active_fire_sales : [];
  if (active.length) {
    lines.push('<p class="text-xs text-gray-600">Active fire sales: ' + active.map((a) =>
      escHtml(a.code) + " (ends " + escHtml(fmtDate(a.end_date)) + ', id <button type="button" class="underline" data-site-use-promo="' + escHtml(a.id) + '">' + escHtml(a.id) + "</button>)").join("; ") + "</p>");
  } else if (d.active_read_error) {
    lines.push('<p class="text-xs text-red-700">Could not read active fire sales: ' + escHtml(d.active_read_error) + "</p>");
  }
  return lines.join("");
}

export function canConfirm(d) {
  return Boolean(d && d.check && d.check.clears && d.gate && d.gate.ok && Array.isArray(d.active_fire_sales) && d.active_fire_sales.length === 0);
}

function wire(root) {
  const $ = (sel) => root.querySelector(sel);
  const out = $("[data-site-preview-out]");
  const confirmBtn = $("[data-site-confirm]");
  let last = null; // { key, body } of the preview that cleared

  const fireBody = () => {
    const ref = productRef($("[data-site-product]").value);
    if (!ref) return null;
    return { ...ref, pct: Number($("[data-site-pct]").value), days: Number($("[data-site-days]").value) };
  };
  const invalidate = () => { last = null; confirmBtn.disabled = true; };
  for (const sel of ["[data-site-product]", "[data-site-pct]", "[data-site-days]"]) $(sel).addEventListener("input", invalidate);

  $("[data-site-preview]").addEventListener("click", async (ev) => {
    const btn = ev.currentTarget;
    invalidate();
    const body = fireBody();
    if (!body) { out.textContent = siteMessage({ error: "invalid_product" }); return; }
    btn.disabled = true;
    out.textContent = "Checking\u2026";
    const r = await invokeSiteAct(MODES.preview, body);
    btn.disabled = false;
    if (!r.ok) { out.textContent = r.message; return; }
    out.innerHTML = previewHtml(r.data);
    if (canConfirm(r.data)) { last = { key: JSON.stringify(body), body }; confirmBtn.disabled = false; }
  });

  confirmBtn.addEventListener("click", async () => {
    const body = fireBody();
    if (!last || !body || JSON.stringify(body) !== last.key) { invalidate(); out.textContent = "Preview again before confirming."; return; }
    confirmBtn.disabled = true;
    out.textContent = "Creating the site promotion\u2026";
    const r = await invokeSiteAct(MODES.confirm, last.body);
    last = null;
    if (!r.ok) { out.textContent = r.message; return; }
    const d = r.data || {};
    out.textContent = "Fire sale live: " + (d.promotion_code || "") + " until " + fmtDate(d.end_date) + ". Promotion id " + (d.promotion_id || "") + "." +
      (d.transition_error ? " Decision log note: " + d.transition_error : "");
    if (d.promotion_id) $("[data-site-promo]").value = String(d.promotion_id);
  });

  out.addEventListener("click", (ev) => {
    const t = ev.target instanceof Element ? ev.target.closest("[data-site-use-promo]") : null;
    if (t) $("[data-site-promo]").value = t.getAttribute("data-site-use-promo") || "";
  });

  $("[data-site-undo]").addEventListener("click", async (ev) => {
    const btn = ev.currentTarget;
    const msg = $("[data-site-undo-msg]");
    const id = String($("[data-site-promo]").value || "").trim();
    if (!UUID_RE.test(id)) { msg.textContent = siteMessage({ error: "invalid_promotion" }); return; }
    btn.disabled = true;
    msg.textContent = "Switching it off\u2026";
    const r = await invokeSiteAct(MODES.undo, { promotion_id: id });
    btn.disabled = false;
    if (!r.ok) { msg.textContent = r.message; return; }
    const d = r.data || {};
    msg.textContent = d.already_inactive ? "Already off. Nothing changed." :
      "Fire sale off." + (d.decision_error ? " Decision log note: " + d.decision_error : "");
  });

  for (const btn of root.querySelectorAll("[data-site-flag]")) {
    btn.addEventListener("click", async () => {
      const msg = $("[data-site-flag-msg]");
      const ref = productRef($("[data-site-flag-product]").value);
      if (!ref) { msg.textContent = siteMessage({ error: "invalid_product" }); return; }
      const on = btn.getAttribute("data-site-flag") === "on";
      btn.disabled = true;
      msg.textContent = on ? "Flagging\u2026" : "Clearing\u2026";
      const r = await invokeSiteAct(MODES.flag, { ...ref, on });
      btn.disabled = false;
      if (!r.ok) { msg.textContent = r.message; return; }
      const d = r.data || {};
      const sku = (d.product && (d.product.code || d.product.id)) || "";
      msg.textContent = d.no_change ? sku + " already " + (on ? "flagged" : "clear") + ". Nothing changed." :
        sku + (on ? " is site-only backorder now. Marketplace relist and qty raises are refused." : " flag cleared.");
    });
  }
}

/** Tab entry (brain/index.js lazy-loads this for #site). */
export async function mount(panel) {
  if (!panel) return;
  panel.innerHTML = shellHtml();
  wire(panel);
}
