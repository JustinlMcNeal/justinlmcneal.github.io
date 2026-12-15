/**
 * Brain CTA section (brain/34-cta-ab-rotation phase 4).
 * Mounts inside the existing Tools tab of pages/admin/brain.html at [data-cta-mount].
 * Shows weekly label prints and scans (v_brain_cta_weekly), site coupon use (v_brain_cta_purchases),
 * and the open shop-wide test (brain_cta_tests). One button posts brain-ebay-pulse mode cta_propose,
 * which only writes a proposed test row and a proposed decision. Justin prints the insert by hand.
 * Never writes promotions, labelPrint.js, packing-label art, banners or coupons. Fails soft when the
 * views or table are not applied yet.
 */

import { escHtml, getSb, isMissingRelation } from "./client.js";

const MOUNT_SEL = "[data-cta-mount]";
const PULSE_FN = "brain-ebay-pulse";
const WEEKS = 8;
const LEVERS = [
  { value: "offer", label: "Offer (what the insert gives)" },
  { value: "insert_copy", label: "Insert copy (the words)" },
  { value: "qr_placement", label: "QR placement" },
];
const CONTROL = "direct15";
const WINDOW_DEFAULT = 28;

const CARD = "rounded-xl border border-gray-200 p-3";
const BTN = "min-h-[44px] rounded-xl border border-gray-300 px-3 text-sm font-bold hover:bg-gray-50";
const BTN_MAIN = "min-h-[44px] rounded-xl bg-black text-white px-3 text-sm font-bold hover:bg-gray-800";
const INPUT = "min-h-[44px] w-full rounded-xl border border-gray-300 px-3 text-sm";

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

/** Monday-ish week start N weeks back as YYYY-MM-DD (UTC). Pure. */
export function weeksBackStart(now = new Date(), weeks = WEEKS) {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - weeks * 7));
  return d.toISOString().slice(0, 10);
}

/** Merge weekly print/scan rows and purchase rows into one row per week, newest first. Pure. */
export function mergeWeeks(weekly, purchases) {
  const map = new Map();
  const get = (wk) => {
    if (!map.has(wk)) map.set(wk, { week_start: wk, prints: 0, scans: 0, direct15_orders: 0, coupon_orders: 0 });
    return map.get(wk);
  };
  for (const r of Array.isArray(weekly) ? weekly : []) {
    if (!r || !r.week_start) continue;
    const row = get(String(r.week_start).slice(0, 10));
    row.prints += num(r.prints);
    row.scans += num(r.scans);
  }
  for (const r of Array.isArray(purchases) ? purchases : []) {
    if (!r || !r.week_start) continue;
    const row = get(String(r.week_start).slice(0, 10));
    row.coupon_orders += num(r.orders);
    if (r.is_direct15) row.direct15_orders += num(r.orders);
  }
  return [...map.values()].sort((a, b) => (a.week_start < b.week_start ? 1 : -1));
}

/** Body for cta_propose. Only the module's allowed keys; control stays direct15. Pure. */
export function proposeBody(lever, challenger, windowDays, notes, dryRun) {
  const body = { mode: "cta_propose", lever, dry_run: dryRun === true };
  const ch = String(challenger || "").trim();
  if (ch) body.challenger_label = ch.slice(0, 280);
  const wd = Number(windowDays);
  body.window_days = Number.isFinite(wd) && wd >= 7 && wd <= 120 ? Math.round(wd) : WINDOW_DEFAULT;
  const n = String(notes || "").trim();
  if (n) body.notes = n.slice(0, 280);
  return body;
}

function skeleton(root) {
  const opts = LEVERS.map((l) => '<option value="' + l.value + '">' + escHtml(l.label) + "</option>").join("");
  root.innerHTML =
    '<p class="text-xs text-gray-500 mb-2">Packing-insert CTA. Control is <b>' + CONTROL + "</b> (15% off). Scans are a leading count; purchases are site orders that used a coupon in the same week. You print the insert yourself; the Brain only proposes.</p>" +
    '<div data-cta-weeks class="' + CARD + '"><p class="text-xs text-gray-500">Loading weekly counts...</p></div>' +
    '<div data-cta-open class="' + CARD + ' mt-3"><p class="text-xs text-gray-500">Loading open test...</p></div>' +
    '<div class="' + CARD + ' mt-3">' +
      '<h3 class="text-xs font-black uppercase tracking-wider mb-2">Propose one test (proposed only)</h3>' +
      '<div class="grid grid-cols-1 sm:grid-cols-2 gap-2">' +
        '<label class="text-xs font-bold">Lever<select data-cta-lever class="' + INPUT + ' mt-1">' + opts + "</select></label>" +
        '<label class="text-xs font-bold">Window (days)<input data-cta-window type="number" inputmode="numeric" min="7" max="120" value="' + WINDOW_DEFAULT + '" class="' + INPUT + ' mt-1"></label>' +
        '<label class="text-xs font-bold sm:col-span-2">Challenger (text only)<input data-cta-challenger type="text" maxlength="280" placeholder="e.g. free shipping on next order" class="' + INPUT + ' mt-1"></label>' +
        '<label class="text-xs font-bold sm:col-span-2">Notes<input data-cta-notes type="text" maxlength="280" class="' + INPUT + ' mt-1"></label>' +
      "</div>" +
      '<div class="flex flex-wrap gap-2 mt-2">' +
        '<button type="button" data-cta-preview class="' + BTN + '">Preview (dry run)</button>' +
        '<button type="button" data-cta-propose class="' + BTN_MAIN + '">Propose</button>' +
      "</div>" +
      '<p class="text-xs text-gray-500 mt-1">Writes one proposed test and one proposed decision. Never changes promotions, coupons, print files or banners.</p>' +
      '<div data-cta-result class="mt-2 text-sm"></div>' +
    "</div>";
}

async function loadWeeks(root) {
  const box = root.querySelector("[data-cta-weeks]");
  const from = weeksBackStart();
  const sb = getSb();
  const [w, p] = await Promise.all([
    sb.from("v_brain_cta_weekly").select("week_start,label_type,prints,scans").gte("week_start", from),
    sb.from("v_brain_cta_purchases").select("week_start,coupon_code,is_direct15,orders").gte("week_start", from),
  ]);
  const err = w.error || p.error;
  if (err) {
    box.innerHTML = '<p class="text-xs text-gray-500">' + (isMissingRelation(err) ? "CTA views not applied yet." : "CTA counts unavailable: " + escHtml(err.message || "error")) + "</p>";
    return;
  }
  const rows = mergeWeeks(w.data, p.data);
  if (!rows.length) {
    box.innerHTML = '<p class="text-xs text-gray-500">No prints, scans or coupon orders in the last ' + WEEKS + " weeks.</p>";
    return;
  }
  box.innerHTML =
    '<div class="grid grid-cols-5 gap-1 text-xs font-black uppercase tracking-wider border-b border-gray-200 pb-1"><span>Week</span><span class="text-right">Prints</span><span class="text-right">Scans</span><span class="text-right">' + CONTROL + '</span><span class="text-right">Coupons</span></div>' +
    rows.map((r) =>
      '<div class="grid grid-cols-5 gap-1 text-sm border-b border-gray-100 py-2"><span>' + escHtml(r.week_start.slice(5)) + '</span><span class="text-right">' + r.prints + '</span><span class="text-right">' + r.scans + '</span><span class="text-right font-bold">' + r.direct15_orders + '</span><span class="text-right">' + r.coupon_orders + "</span></div>").join("");
}

async function loadOpen(root) {
  const box = root.querySelector("[data-cta-open]");
  const { data, error } = await getSb().from("brain_cta_tests")
    .select("test_key,lever,status,control_label,challenger_label,window_days,is_test,proposed_at,started_at")
    .in("status", ["proposed", "active"]).order("proposed_at", { ascending: false }).limit(1);
  if (error) {
    box.innerHTML = '<p class="text-xs text-gray-500">' + (isMissingRelation(error) ? "CTA test table not applied yet." : "Open test unavailable: " + escHtml(error.message || "error")) + "</p>";
    return;
  }
  const t = Array.isArray(data) ? data[0] : null;
  if (!t) {
    box.innerHTML = '<p class="text-sm">No open test. Control <b>' + CONTROL + "</b> is what prints.</p>";
    return;
  }
  box.innerHTML =
    '<h3 class="text-xs font-black uppercase tracking-wider mb-1">Open test' + (t.is_test ? " (test row)" : "") + "</h3>" +
    '<div class="text-sm"><b>' + escHtml(t.lever) + "</b> - " + escHtml(t.status) + "</div>" +
    '<div class="text-sm">' + escHtml(t.control_label || CONTROL) + " vs " + escHtml(t.challenger_label || "-") + " - " + num(t.window_days) + " days</div>" +
    '<div class="text-xs text-gray-500 mt-1">' + (t.started_at ? "Started " + escHtml(String(t.started_at).slice(0, 10)) : "Proposed " + escHtml(String(t.proposed_at || "").slice(0, 10)) + ". Clock starts when you mark it active.") + "</div>";
}

async function propose(root, dryRun) {
  const out = root.querySelector("[data-cta-result]");
  const body = proposeBody(
    root.querySelector("[data-cta-lever]").value,
    root.querySelector("[data-cta-challenger]").value,
    root.querySelector("[data-cta-window]").value,
    root.querySelector("[data-cta-notes]").value,
    dryRun,
  );
  out.textContent = dryRun ? "Previewing..." : "Proposing...";
  try {
    const { data, error } = await getSb().functions.invoke(PULSE_FN, { body });
    if (error) { out.textContent = "Failed: " + (error.message || "error"); return; }
    if (!data || data.ok === false) { out.textContent = "Refused: " + ((data && (data.error || data.detail)) || "unknown"); return; }
    out.textContent = dryRun ? "Preview ok. Nothing written." : "Proposed. One test row and one decision written.";
    if (!dryRun) await loadOpen(root);
  } catch (err) {
    out.textContent = "Failed: " + (err && err.message ? err.message : String(err));
  }
}

async function init() {
  const root = document.querySelector(MOUNT_SEL);
  if (!root) return;
  skeleton(root);
  root.querySelector("[data-cta-preview]").addEventListener("click", () => propose(root, true));
  root.querySelector("[data-cta-propose]").addEventListener("click", () => propose(root, false));
  try { await loadWeeks(root); } catch (err) { console.debug("[brain] cta weeks failed:", err); }
  try { await loadOpen(root); } catch (err) { console.debug("[brain] cta open failed:", err); }
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
}
