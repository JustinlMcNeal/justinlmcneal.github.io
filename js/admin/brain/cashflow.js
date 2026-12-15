/**
 * Brain cash section (brain/37-cashflow-forecast phase 4).
 * Mounts inside the existing Tools tab of pages/admin/brain.html at [data-cashflow-mount].
 * Read-only 30-day cash picture from v_brain_cashflow_30d: coverage days, cash in (trailing 30d
 * contribution, NOT a bank balance), cash out, safe parcel cap, gate distances $100/$150/$200,
 * a what-if amount, the tools reminder, and a "can we afford X" answer. Afford math mirrors
 * supabase/functions/_shared/cashflowAfford.ts. No Pay button, no order, no bank connector,
 * no writes. Fails soft when the view is not applied yet.
 */

import { escHtml, getSb, isMissingRelation } from "./client.js";

const MOUNT_SEL = "[data-cashflow-mount]";
const VIEW = "v_brain_cashflow_30d";
const SAFE_CAP_MAX_CENTS = 50000;
const SAFE_CAP_SHARE = 0.5;
const GATES_CENTS = [10000, 15000, 20000];
export const NOT_BANK_LABEL = "Contribution, not cash in the bank. Not a bank balance.";
const TOOLS_REMINDER = "Tools and subscriptions are shown in cash out but are not in the gate.";

const CARD = "rounded-xl border border-gray-200 p-3";
const BTN = "min-h-[44px] rounded-xl border border-gray-300 px-3 text-sm font-bold hover:bg-gray-50";
const INPUT = "min-h-[44px] w-full rounded-xl border border-gray-300 px-3 text-sm";

let lastRow = null;

function numOrNull(v) {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** Cents to "$1,234.56"; null stays a dash (unknown, not zero). Pure. */
export function money(cents) {
  const n = numOrNull(cents);
  if (n === null) return "-";
  const sign = n < 0 ? "-" : "";
  return sign + "$" + (Math.abs(n) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** min($500, 50% of trailing profit); $0 when missing, zero, or negative. Pure. */
export function safeCapCents(trailingProfitCents) {
  const p = numOrNull(trailingProfitCents);
  if (p === null || p <= 0) return 0;
  return Math.min(SAFE_CAP_MAX_CENTS, Math.floor(p * SAFE_CAP_SHARE));
}

/** Dollars text ("12.50", "$12") to whole cents, or null. Pure. */
export function parseDollarsToCents(v) {
  const s = String(v ?? "").replace(/[$,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const c = Math.round(Number(s) * 100);
  return c > 0 ? c : null;
}

/** Gate distances for a trailing profit (optionally plus a what-if delta). Pure. */
export function gateRows(trailingProfitCents, deltaCents = 0) {
  const p = (numOrNull(trailingProfitCents) ?? 0) + (numOrNull(deltaCents) ?? 0);
  return GATES_CENTS.map((g) => ({ gate_cents: g, gap_cents: Math.max(0, g - p), met: p >= g }));
}

/** Read-only "can we afford X". Mirrors cashflowAfford.affordAnswer. Never spends. Pure. */
export function affordAnswer(row, amountCents, kind = "parcel") {
  const cap = safeCapCents(row?.trailing_profit_cents);
  const amount = numOrNull(amountCents);
  if (amount === null || amount <= 0) return { verdict: "refuse", cap_cents: cap, reason: "Enter a dollar amount." };
  if (cap <= 0) return { verdict: "refuse", cap_cents: 0, reason: "Safe cap is $0: trailing 30d profit is missing, zero, or negative." };
  if (amount > cap) return { verdict: "refuse", cap_cents: cap, reason: money(amount) + " is over the safe cap " + money(cap) + " by " + money(amount - cap) + "." };
  return { verdict: "allow", cap_cents: cap, reason: money(amount) + " fits the safe cap " + money(cap) + (kind === "tool" ? " (tools are not in the gate)." : ".") };
}

function stat(label, value, note = "") {
  return '<div class="' + CARD + '"><p class="text-xs font-bold uppercase tracking-wider text-gray-500">' + escHtml(label) +
    '</p><p class="text-lg font-black">' + escHtml(value) + "</p>" +
    (note ? '<p class="text-xs text-gray-500">' + escHtml(note) + "</p>" : "") + "</div>";
}

function gatesHtml(rows) {
  return rows.map((g) => '<li class="flex justify-between"><span>' + escHtml(money(g.gate_cents)) + " gate</span><span class=\"font-bold\">" +
    escHtml(g.met ? "met" : money(g.gap_cents) + " to go") + "</span></li>").join("");
}

/** HTML for one view row. Pure apart from escHtml. */
export function renderForecast(row) {
  const cov = numOrNull(row?.coverage_days);
  return [
    '<p class="text-xs font-bold text-amber-700">' + escHtml(NOT_BANK_LABEL) + "</p>",
    stat("Coverage", cov === null ? "-" : cov + " days", "Days of run rate left after planned cash out."),
    stat("Cash in (30d)", money(row?.trailing_profit_cents), "Payout proxy: trailing 30d order profit. Not a bank balance."),
    stat("Cash out", money(row?.cash_out_cents), "Planned parcel " + money(row?.planned_parcel_cents) + " + tools " + money(row?.tools_cents_30d)),
    stat("Safe parcel", money(row?.safe_parcel_cap_cents ?? safeCapCents(row?.trailing_profit_cents)), "min($500, 50% of 30d profit)."),
    '<div class="' + CARD + '"><p class="text-xs font-bold uppercase tracking-wider text-gray-500">Gates</p><ul class="text-sm" data-cash-gates>' +
      gatesHtml(gateRows(row?.trailing_profit_cents)) + "</ul></div>",
    '<p class="text-xs text-gray-500">' + escHtml(TOOLS_REMINDER) + "</p>",
  ].join("");
}

function formHtml() {
  return '<div class="' + CARD + '"><p class="text-xs font-bold uppercase tracking-wider text-gray-500 mb-2">Can we afford it?</p>' +
    '<label class="block text-xs font-bold mb-1" for="cashAmount">Amount (USD)</label>' +
    '<input id="cashAmount" class="' + INPUT + '" inputmode="decimal" placeholder="500" data-cash-amount>' +
    '<label class="block text-xs font-bold mt-2 mb-1" for="cashKind">Kind</label>' +
    '<select id="cashKind" class="' + INPUT + '" data-cash-kind><option value="parcel">Parcel</option><option value="tool">Tool</option><option value="other">Other</option></select>' +
    '<button type="button" class="' + BTN + ' mt-2 w-full" data-cash-check>Check (read-only)</button>' +
    '<p class="text-sm mt-2" data-cash-answer aria-live="polite"></p>' +
    '<p class="text-xs text-gray-500 mt-1" data-cash-whatif></p></div>';
}

function onCheck(root) {
  const cents = parseDollarsToCents(root.querySelector("[data-cash-amount]")?.value);
  const kind = root.querySelector("[data-cash-kind]")?.value || "parcel";
  const ans = affordAnswer(lastRow, cents, kind);
  const out = root.querySelector("[data-cash-answer]");
  if (out) out.innerHTML = '<span class="font-black">' + (ans.verdict === "allow" ? "Fits" : "Not now") + ":</span> " + escHtml(ans.reason);
  const wi = root.querySelector("[data-cash-whatif]");
  if (wi) {
    const g = cents === null ? [] : gateRows(lastRow?.trailing_profit_cents, -cents);
    wi.textContent = g.length ? "What-if, if this came out of 30d profit: " + g.map((x) => money(x.gate_cents) + " " + (x.met ? "met" : money(x.gap_cents) + " to go")).join(", ") + ". Forecast only; nothing is ordered." : "";
  }
}

async function init() {
  const root = document.querySelector(MOUNT_SEL);
  if (!root) return;
  root.innerHTML = '<div class="flex flex-col gap-2 max-w-full" data-cash-body><p class="text-xs text-gray-500">Loading cash...</p></div>' + formHtml();
  root.querySelector("[data-cash-check]")?.addEventListener("click", () => onCheck(root));
  const body = root.querySelector("[data-cash-body]");
  try {
    const { data, error } = await getSb().from(VIEW).select("*").limit(1).maybeSingle();
    if (error) {
      body.innerHTML = '<p class="text-xs text-gray-500">' + (isMissingRelation(error) ? "Cash forecast is not applied yet." : "Cash forecast unavailable.") + "</p>";
      return;
    }
    lastRow = data || {};
    body.innerHTML = renderForecast(lastRow);
  } catch (err) {
    console.debug("[brain] cashflow unavailable:", err);
    body.innerHTML = '<p class="text-xs text-gray-500">Cash forecast unavailable.</p>';
  }
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
}
