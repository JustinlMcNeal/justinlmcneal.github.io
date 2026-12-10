/**
 * Brain sourcing section (brain/19-new-item-sourcing phase 7): "Find supplier alts".
 * Justin pastes a quote; the Brain does the landed math and hard-no checks.
 * Calls only the phase 6 trial modes on brain-ebay-pulse (trial_preview, trial_save, trial_reject)
 * as the signed-in admin. No fetch to suppliers, marketplaces, or any other host. Never retries.
 */

import { getSb, escHtml } from "./brain/client.js";

const PULSE_FN = "brain-ebay-pulse";
const MODES = { preview: "trial_preview", save: "trial_save", reject: "trial_reject" };
const SOURCES = ["baestao", "1688", "alibaba", "aliexpress", "other"];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Plain words for trial refusal codes (server detail is appended when it adds something). */
const TRIAL_ERRORS = {
  trial_requires_admin: "Sign in as an admin first.",
  candidate_id_required: "Enter a candidate id.",
  candidate_read_failed: "Could not read that candidate, so nothing changed.",
  candidate_not_found: "No candidate with that id.",
  candidate_update_failed: "The candidate could not be rejected.",
  settings_unreadable: "Brain settings could not be read, so nothing was saved.",
  acts_disabled: "Acts are switched off (kill switch), so nothing was saved.",
  invalid_math: "The quote numbers are not valid.",
  hard_no: "Hard no. This item is refused.",
  ebay_not_cleared: "eBay is not cleared for this item (do-not-list, missing, or unreadable). Pick site.",
  decision_insert_failed: "Could not write the decision log, so nothing was saved.",
  candidate_insert_failed: "The candidate could not be saved. The decision was dismissed.",
  unauthorized: "Sign in as an admin first.",
  forbidden: "Admins only.",
};

export function trialMessage(res) {
  if (!res) return "Sourcing is unavailable right now.";
  const plain = TRIAL_ERRORS[res.error] || "";
  const detail = typeof res.detail === "string" ? res.detail : typeof res.message === "string" ? res.message : "";
  if (plain && detail && detail !== plain) return plain + " (" + detail + ")";
  return plain || detail || (res.ok ? "Done." : "Sourcing is unavailable right now.");
}

/** POST { mode, ...body } to brain-ebay-pulse. Returns { ok, data, message }. */
export async function invokeTrial(mode, body = {}) {
  try {
    const sb = getSb();
    if (!sb?.functions) return { ok: false, data: null, message: trialMessage(null) };
    const { data, error } = await sb.functions.invoke(PULSE_FN, { body: { ...body, mode } });
    if (!error) {
      const res = data && typeof data === "object" ? data : null;
      const ok = Boolean(res && res.ok !== false && !res.error);
      return { ok, data: res, message: trialMessage(res) };
    }
    const ctx = error.context;
    let res = null;
    if (ctx && typeof ctx.json === "function") {
      res = await ctx.json().catch(() => null);
      if (!res && ctx.status === 401) res = { ok: false, error: "unauthorized" };
      if (!res && ctx.status === 403) res = { ok: false, error: "forbidden" };
    }
    return { ok: false, data: res, message: trialMessage(res) };
  } catch (err) {
    console.debug("[brain] sourcing unavailable:", err);
    return { ok: false, data: null, message: trialMessage(null) };
  }
}

/** "" -> null; otherwise a finite number or NaN (server rejects NaN). */
function num(raw) {
  const v = String(raw ?? "").trim();
  if (!v) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : NaN;
}

/** Percent box (13.25) -> fraction (0.1325); blank -> null (server default). */
function pct(raw) {
  const n = num(raw);
  return n == null || Number.isNaN(n) ? n : n / 100;
}

/** Form values -> trial body. Returns { body } or { error }. Pure (testable). */
export function buildTrialBody(f) {
  const name = String(f.working_name ?? "").trim();
  if (!name) return { error: "Enter a working name." };
  const unit = num(f.unit_cny);
  if (unit == null || Number.isNaN(unit) || unit < 0) return { error: "Enter the unit price in CNY." };
  const grams = num(f.grams);
  if (grams == null || Number.isNaN(grams) || grams <= 0) return { error: "Enter the unit weight in grams." };
  const src = String(f.source ?? "").toLowerCase();
  const channel = f.channel === "ebay" ? "ebay" : "site";
  const body = {
    working_name: name.slice(0, 200),
    source: SOURCES.includes(src) ? src : "other",
    demand_note: String(f.demand_note ?? "").trim() || null,
    paste: String(f.paste ?? "").trim() || null,
    product_code: String(f.product_code ?? "").trim() || null,
    channel_wanted: channel,
    unit_cny: unit,
    grams,
    qty: num(f.qty),
    seller_freight_cny: num(f.seller_freight_cny),
    sell_usd: num(f.sell_usd),
    label_usd: num(f.label_usd),
    fvf_rate: pct(f.fee_pct),
    fixed_fee_usd: num(f.fixed_fee_usd),
    ad_rate: pct(f.ad_pct),
    is_test: f.is_test === true,
  };
  for (const k of Object.keys(body)) if (body[k] === null) delete body[k];
  for (const k of Object.keys(body)) if (typeof body[k] === "number" && Number.isNaN(body[k])) return { error: "Check the number in " + k.replace(/_/g, " ") + "." };
  return { body };
}

function usd(n) {
  const v = Number(n);
  return n == null || !Number.isFinite(v) ? "-" : "$" + v.toFixed(2);
}

const VERDICT_WORDS = {
  clears_bar: "Clears the ~$2 bar.",
  bundle_path: "Under the bar alone; a bundle path clears it.",
  below_bar: "Profitable but under the ~$2 bar.",
  loss: "Loses money at this price.",
  landed_only: "Landed cost only (no sell price given).",
  invalid: "Numbers are not valid.",
};

/** True when a preview may be saved (math ok and not a hard no). */
export function canSave(p) {
  return Boolean(p && p.math && p.math.ok && p.policy && !p.policy.refused);
}

function previewHtml(p) {
  const m = p.math || {};
  const pol = p.policy || {};
  const fit = pol.channel_fit || {};
  const rows = [
    ["Landed / unit", usd(m.landedUsd) + " (" + escHtml(m.landedCny) + " CNY)"],
    ["Inbound ship / unit", usd(m.shipPerUnitUsd) + " \u00b7 charged " + escHtml(m.chargedKg) + " kg"],
    ["Trial cost", usd(m.trialCostUsd) + " for " + escHtml(m.qty) + " unit(s)"],
    ["Fees + ads + label", usd(m.feesUsd) + " + " + usd(m.adUsd) + " + " + usd(m.labelUsd)],
    ["Profit / sale", usd(m.profitUsd) + (m.marginPct != null ? " (" + escHtml(m.marginPct) + "%)" : "")],
    ["Channel fit", escHtml(fit.channel || "site") + " \u00b7 " + escHtml(fit.reason || "")],
  ];
  const ok = canSave(p);
  const lines = [
    '<p class="font-semibold ' + (m.clearsBar || m.bundleClears ? "text-green-700" : "text-gray-800") + '">' +
      escHtml(VERDICT_WORDS[m.verdict] || m.verdict || "") + "</p>",
    '<dl class="mt-2 grid grid-cols-1 gap-1 sm:grid-cols-2 text-xs">' +
      rows.map(([k, v]) => '<div><dt class="inline font-bold">' + escHtml(k) + ':</dt> <dd class="inline">' + v + "</dd></div>").join("") +
      "</dl>",
  ];
  if (m.bundleNote) lines.push('<p class="mt-2 text-xs text-gray-600">' + escHtml(m.bundleNote) + "</p>");
  const flags = Array.isArray(pol.hard_no_flags) ? pol.hard_no_flags : [];
  if (flags.length) lines.push('<p class="mt-1 text-xs text-amber-700">Flags: ' + flags.map(escHtml).join(", ") + "</p>");
  if (pol.refused) {
    const why = Array.isArray(pol.refuse_reasons) ? pol.refuse_reasons : [];
    lines.push('<p class="mt-1 text-xs text-red-700">Refused: ' + (why.map(escHtml).join("; ") || "hard no") + "</p>");
  } else if (pol.needs_owner_shortlist) {
    lines.push('<p class="mt-1 text-xs text-gray-600">Stays proposed until you shortlist it.</p>');
  }
  if (!ok && m.ok === false) lines.push('<p class="mt-1 text-xs text-red-700">Math: ' + escHtml(m.reason || "invalid") + "</p>");
  lines.push('<p class="mt-1 text-xs text-gray-500">Preview only. Nothing was saved.</p>');
  return lines.join("");
}

const BTN = "min-h-[44px] rounded-lg border-2 border-black bg-white px-4 text-sm font-bold hover:bg-gray-50 disabled:opacity-40";
const BTN_DARK = "min-h-[44px] rounded-lg border-2 border-black bg-black px-4 text-sm font-bold text-white disabled:opacity-40";
const INPUT = "min-h-[44px] w-full rounded-lg border border-gray-300 px-3 text-sm";
const LABEL = "block text-xs font-semibold";

function field(key, label, attrs = "") {
  return '<label class="' + LABEL + '">' + escHtml(label) + '<input data-trial="' + key + '" class="' + INPUT + '" autocomplete="off" ' + attrs + "></label>";
}

function shellHtml() {
  const opts = SOURCES.map((s) => '<option value="' + s + '">' + escHtml(s) + "</option>").join("");
  return (
    '<div class="brain-sourcing space-y-3" data-sourcing-root>' +
    '<p class="text-xs text-gray-600">Paste a supplier quote. The Brain does landed math (Parcel Planner formula) and hard-no checks. ' +
    "It calls no supplier or marketplace. Save writes one proposed candidate (lever supplier); nothing is ordered or paid.</p>" +
    '<div class="grid grid-cols-1 gap-2 sm:grid-cols-3">' +
    field("working_name", "Working name") +
    '<label class="' + LABEL + '">Source<select data-trial="source" class="' + INPUT + '">' + opts + "</select></label>" +
    '<label class="' + LABEL + '">Channel<select data-trial="channel" class="' + INPUT + '"><option value="site">site</option><option value="ebay">ebay</option></select></label>' +
    field("unit_cny", "Unit CNY", 'type="number" min="0" step="0.01"') +
    field("seller_freight_cny", "Seller freight CNY (line)", 'type="number" min="0" step="0.01"') +
    field("grams", "Unit grams", 'type="number" min="1" step="1"') +
    field("qty", "Qty (default 1)", 'type="number" min="1" step="1"') +
    field("sell_usd", "Sell USD (optional)", 'type="number" min="0" step="0.01"') +
    field("label_usd", "US label USD (optional)", 'type="number" min="0" step="0.01"') +
    field("fee_pct", "Fee % (default 13.25)", 'type="number" min="0" max="99" step="0.01"') +
    field("fixed_fee_usd", "Fixed fee USD (default 0.40)", 'type="number" min="0" step="0.01"') +
    field("ad_pct", "Ads % (default 8)", 'type="number" min="0" max="99" step="0.1"') +
    field("product_code", "KK code (optional, for eBay fit)") +
    "</div>" +
    '<label class="' + LABEL + '">Demand note<textarea data-trial="demand_note" rows="2" class="' + INPUT + ' py-2"></textarea></label>' +
    '<label class="' + LABEL + '">Quote paste (optional)<textarea data-trial="paste" rows="3" class="' + INPUT + ' py-2"></textarea></label>' +
    '<label class="inline-flex items-center gap-2 text-xs font-semibold"><input type="checkbox" data-trial="is_test"> Test row (is_test)</label>' +
    '<div class="flex flex-wrap gap-2">' +
    '<button type="button" data-trial-preview class="' + BTN + '">Preview</button>' +
    '<button type="button" data-trial-save class="' + BTN_DARK + '" disabled>Save candidate</button>' +
    "</div>" +
    '<div data-trial-out class="text-sm text-gray-700" aria-live="polite"></div>' +
    '<div class="flex flex-wrap items-end gap-2 border-t border-gray-200 pt-3">' +
    '<label class="' + LABEL + '">Reject candidate id<input data-trial-reject-id class="' + INPUT + ' sm:w-80" autocomplete="off"></label>' +
    '<button type="button" data-trial-reject class="' + BTN + '">Reject</button>' +
    "</div>" +
    '<p data-trial-reject-msg class="text-xs text-gray-600" aria-live="polite"></p>' +
    "</div>"
  );
}

function readForm(root) {
  const f = {};
  for (const el of root.querySelectorAll("[data-trial]")) {
    const k = el.getAttribute("data-trial");
    f[k] = el.type === "checkbox" ? el.checked : el.value;
  }
  return f;
}

function wire(root) {
  const $ = (sel) => root.querySelector(sel);
  const out = $("[data-trial-out]");
  const saveBtn = $("[data-trial-save]");
  let last = null; // { key, body } of the preview that may be saved

  const invalidate = () => { last = null; saveBtn.disabled = true; };
  for (const el of root.querySelectorAll("[data-trial]")) {
    el.addEventListener("input", invalidate);
    el.addEventListener("change", invalidate);
  }

  $("[data-trial-preview]").addEventListener("click", async (ev) => {
    const btn = ev.currentTarget;
    invalidate();
    const built = buildTrialBody(readForm(root));
    if (built.error) { out.textContent = built.error; return; }
    btn.disabled = true;
    out.textContent = "Checking\u2026";
    const r = await invokeTrial(MODES.preview, built.body);
    btn.disabled = false;
    if (!r.ok) { out.textContent = r.message; return; }
    const p = (r.data && r.data.preview) || null;
    if (!p) { out.textContent = trialMessage(null); return; }
    out.innerHTML = previewHtml(p);
    if (canSave(p)) { last = { key: JSON.stringify(built.body), body: built.body }; saveBtn.disabled = false; }
  });

  saveBtn.addEventListener("click", async () => {
    const built = buildTrialBody(readForm(root));
    if (!last || built.error || JSON.stringify(built.body) !== last.key) { invalidate(); out.textContent = "Preview again before saving."; return; }
    saveBtn.disabled = true;
    out.textContent = "Saving the candidate\u2026";
    const r = await invokeTrial(MODES.save, last.body);
    last = null;
    if (!r.ok) { out.textContent = r.message; return; }
    const d = r.data || {};
    out.textContent = "Saved as proposed. Candidate " + (d.candidate_id || "?") + ", decision " + (d.decision_id || "?") + ".";
    if (d.candidate_id) $("[data-trial-reject-id]").value = String(d.candidate_id);
  });

  $("[data-trial-reject]").addEventListener("click", async (ev) => {
    const btn = ev.currentTarget;
    const msg = $("[data-trial-reject-msg]");
    const id = String($("[data-trial-reject-id]").value || "").trim();
    if (!UUID_RE.test(id)) { msg.textContent = trialMessage({ error: "candidate_id_required" }); return; }
    btn.disabled = true;
    msg.textContent = "Rejecting\u2026";
    const r = await invokeTrial(MODES.reject, { candidate_id: id });
    btn.disabled = false;
    if (!r.ok) { msg.textContent = r.message; return; }
    const d = r.data || {};
    const dec = d.decision || {};
    msg.textContent = (d.candidate_moved ? "Rejected. Row kept." : "Already rejected. Nothing changed.") +
      (dec.moved ? " Decision dismissed." : dec.error ? " Decision note: " + dec.error : "");
  });
}

/** Fill a panel or section with the sourcing form. */
export async function mount(panel) {
  if (!panel || panel.getAttribute("data-sourcing-mounted") === "1") return;
  panel.setAttribute("data-sourcing-mounted", "1");
  panel.innerHTML = shellHtml();
  wire(panel);
}

// Self-mount on brain.html (module scripts run after parse). Admin guard lives in brain/index.js.
if (typeof document !== "undefined") {
  const el = document.querySelector("[data-sourcing-mount]");
  if (el) mount(el);
}
