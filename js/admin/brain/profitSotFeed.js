/** Phone gate feed (brain/25-profit-sot-audit phase 11).
 *  Reads v_brain_gate_tracker only. Profit is v_order_summary_plus.profit_cents summed by the view.
 *  No second formula, no tool subtraction, no API call beyond the one view read.
 *  Plan 10 gate.js and plan 18 import this module instead of recomputing profit. */

import { getSb, escHtml, isMissingRelation } from "./client.js";

export const GATE_VIEW = "v_brain_gate_tracker";
export const BARS = [
  { cents: 10000, key: "distance_to_100_cents", cleared: "gate_100_cleared" },
  { cents: 15000, key: "distance_to_150_cents", cleared: "gate_150_cleared" },
  { cents: 20000, key: "distance_to_200_cents", cleared: "gate_200_cleared" },
];
const SLICE_LABELS = { all: "All channels", ebay: "eBay", site: "KK site" };
const SLICE_ORDER = ["all", "ebay", "site"];
const FALLBACK_REMINDER = "Tools are not in this number (Grok/Super, Higgsfield, Amazon API about $40/mo).";

function money(cents) {
  const n = Number(cents || 0) / 100;
  return n.toLocaleString("en-US", { style: "currency", currency: "USD" });
}

/** Read the three slice rows. Returns { ok, rows, missing, error }. */
export async function fetchGateTracker() {
  try {
    const sb = getSb();
    if (!sb) return { ok: false, rows: [], missing: false, error: "No Supabase client." };
    const { data, error } = await sb
      .from(GATE_VIEW)
      .select("slice, slice_order, window_start, window_end, profit_cents, order_count, priced_count, pending_count, distance_to_100_cents, distance_to_150_cents, distance_to_200_cents, gate_100_cleared, gate_150_cleared, gate_200_cleared, tools_reminder")
      .order("slice_order", { ascending: true });
    if (error) return { ok: false, rows: [], missing: isMissingRelation(error), error: error.message || "Read failed." };
    const rows = (data || []).slice().sort((a, b) => SLICE_ORDER.indexOf(a.slice) - SLICE_ORDER.indexOf(b.slice));
    return { ok: true, rows, missing: false, error: "" };
  } catch (err) {
    console.debug("[brain] gate feed unavailable:", err);
    return { ok: false, rows: [], missing: false, error: "Gate feed unavailable." };
  }
}

function barRowHtml(row, bar) {
  const hit = Boolean(row[bar.cleared]);
  const dist = Number(row[bar.key] || 0);
  return (
    '<li class="flex items-center justify-between py-1" style="font-size:16px;line-height:1.4">' +
    '<span class="font-semibold text-gray-800">' + escHtml(money(bar.cents)) + "</span>" +
    '<span class="' + (hit ? "text-green-700 font-bold" : "text-gray-700") + '">' +
    escHtml(hit ? "Cleared" : money(dist) + " to go") + "</span></li>"
  );
}

/** One stacked block per slice. Pure; safe to call from tests. */
export function sliceBlockHtml(row) {
  const label = SLICE_LABELS[row.slice] || String(row.slice || "");
  const pending = Number(row.pending_count || 0);
  return (
    '<section class="kk-gate-feed-slice rounded-xl border border-gray-200 bg-white p-4" style="font-size:16px">' +
    '<h3 class="font-bold text-gray-700" style="font-size:18px">' + escHtml(label) + "</h3>" +
    '<p class="mt-1 font-black text-gray-900" style="font-size:28px;line-height:1.2">' + escHtml(money(row.profit_cents)) + "</p>" +
    '<p class="text-gray-600">' + escHtml(Number(row.order_count || 0) + " orders · " + pending + " pending (not counted)") + "</p>" +
    '<ul class="mt-2 divide-y divide-gray-100">' + BARS.map((b) => barRowHtml(row, b)).join("") + "</ul>" +
    "</section>"
  );
}

/** Full feed HTML: stacked slices plus the tools reminder. No hover-only controls. */
export function gateFeedHtml(rows) {
  if (!rows || !rows.length) {
    return '<p class="text-gray-600" style="font-size:16px">No gate data yet.</p>';
  }
  const reminder = (rows.find((r) => r.tools_reminder) || {}).tools_reminder || FALLBACK_REMINDER;
  return (
    '<div class="kk-gate-feed flex flex-col gap-3" style="font-size:16px">' +
    '<p class="text-gray-600">Trailing 30 days · order profit only</p>' +
    rows.map(sliceBlockHtml).join("") +
    '<p class="kk-gate-feed-tools rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-900" style="font-size:16px">' +
    escHtml(reminder) + "</p></div>"
  );
}

/** Fetch and render into el. Returns the fetch result for callers that need the rows. */
export async function renderProfitSotFeed(el) {
  if (!el) return { ok: false, rows: [], missing: false, error: "No element." };
  el.innerHTML = '<p class="text-gray-500" style="font-size:16px">Loading gate feed…</p>';
  const res = await fetchGateTracker();
  if (!res.ok) {
    const msg = res.missing
      ? "Gate tracker view is not live yet (plan 25 phase 12 applies it)."
      : "Could not load the gate feed. " + res.error;
    el.innerHTML = '<p class="text-gray-600" style="font-size:16px">' + escHtml(msg) + "</p>";
    return res;
  }
  el.innerHTML = gateFeedHtml(res.rows);
  return res;
}
