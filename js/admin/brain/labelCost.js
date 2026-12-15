/**
 * Brain label cost section (brain/60-ebay-label-cost-cut phase 4).
 * Mounts inside the existing Tools tab of pages/admin/brain.html at [data-label-cost-mount].
 * Read-only v_brain_label_cost: label spend vs settled net profit, light-tier (<= 85 g) orders,
 * cheapest eligible service per SKU, est. saving per month, and "buy this service next time" text.
 * No Buy button, no label purchase, no listing write. Fails soft when the view is not applied yet.
 */

import { escHtml, getSb, isMissingRelation } from "./client.js";

const MOUNT_SEL = "[data-label-cost-mount]";
const VIEW = "v_brain_label_cost";
/** Orders in the view span roughly Jul-Dec 2026; used only for the per-month estimate. */
const MONTHS_OBSERVED = 6;
const MAX_ROWS = 25;
const CARD = "rounded-xl border border-gray-200 p-3";
const SERVICE_GROUND = "USPS Ground Advantage";
const BLOCKED_TEXT = {
  do_not_list: "eBay do-not-list: never touched",
  backorder: "Backorder / KK site only: never touched",
  frozen_coin: "Frozen coin: comparison only",
  unknown_sku: "Not in products",
};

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

/** Totals across view rows. Pure. */
export function summarize(rows) {
  const t = { label_cents: 0, net_cents: 0, labels: 0, light_labels: 0, light_label_cents: 0, saving_total_cents: 0 };
  for (const r of rows || []) {
    const spend = numOrNull(r.label_spend_cents) ?? 0;
    const paid = numOrNull(r.labels_paid) ?? 0;
    t.label_cents += spend;
    t.net_cents += numOrNull(r.net_profit_cents) ?? 0;
    t.labels += paid;
    if (r.light_tier && !r.blocked) { t.light_labels += paid; t.light_label_cents += spend; }
    t.saving_total_cents += numOrNull(r.saving_total_cents) ?? 0;
  }
  t.saving_month_cents = Math.round(t.saving_total_cents / MONTHS_OBSERVED);
  t.ratio = t.net_cents > 0 ? t.label_cents / t.net_cents : null;
  return t;
}

/** "Buy this service next time" advice for one row. Text only; never buys. Pure. */
export function adviceText(r) {
  if (r?.blocked) return BLOCKED_TEXT[r.blocked_reason] || "Blocked";
  const svc = r?.cheapest_eligible_service;
  if (!svc) return "Weight unknown: weigh it before picking a service.";
  if (r.envelope_candidate) {
    return "Buy " + svc + " next time if it is flat (<= 1/4 in). Confirm flat first.";
  }
  return "Keep " + SERVICE_GROUND + " (already the cheapest confirmed service).";
}

function stat(label, value, note = "") {
  return '<div class="' + CARD + '"><p class="text-xs font-bold uppercase tracking-wider text-gray-500">' + escHtml(label) +
    '</p><p class="text-lg font-black">' + escHtml(value) + "</p>" +
    (note ? '<p class="text-xs text-gray-500">' + escHtml(note) + "</p>" : "") + "</div>";
}

function rowHtml(r) {
  const w = numOrNull(r.product_weight_g);
  const saveMonth = Math.round((numOrNull(r.saving_total_cents) ?? 0) / MONTHS_OBSERVED);
  return '<li class="' + CARD + ' break-words">' +
    '<p class="text-sm font-black">' + escHtml(r.sku || "-") + (r.product_name ? ' <span class="font-normal text-gray-600">' + escHtml(r.product_name) + "</span>" : "") + "</p>" +
    '<p class="text-xs text-gray-600">' + escHtml((w === null ? "weight ?" : w + " g") + (r.light_tier ? " (light)" : "") +
      " | " + (numOrNull(r.labels_paid) ?? 0) + " labels " + money(r.label_spend_cents) + " (avg " + money(r.avg_label_cents) + ")" +
      " | net " + money(r.net_profit_cents)) + "</p>" +
    '<p class="text-xs"><span class="font-bold">Cheapest:</span> ' + escHtml(r.cheapest_eligible_service || "-") +
      (numOrNull(r.saving_per_order_cents) ? " | save " + escHtml(money(r.saving_per_order_cents)) + "/order, ~" + escHtml(money(saveMonth)) + "/mo" : "") + "</p>" +
    '<p class="text-xs text-gray-700">' + escHtml(adviceText(r)) + "</p></li>";
}

/** Sort: biggest saving first, then label spend. Pure. */
export function sortRows(rows) {
  return [...(rows || [])].sort((a, b) =>
    (numOrNull(b.saving_total_cents) ?? 0) - (numOrNull(a.saving_total_cents) ?? 0) ||
    (numOrNull(b.label_spend_cents) ?? 0) - (numOrNull(a.label_spend_cents) ?? 0));
}

/** Full section HTML. Pure apart from escHtml. */
export function renderLabelCost(rows) {
  if (!rows || !rows.length) return '<p class="text-xs text-gray-500">No eBay label data yet.</p>';
  const t = summarize(rows);
  const list = sortRows(rows).slice(0, MAX_ROWS);
  return [
    stat("Label spend vs net profit", money(t.label_cents) + " vs " + money(t.net_cents),
      (t.ratio === null ? "Net profit is zero or negative." : "Labels cost " + t.ratio.toFixed(1) + "x settled net profit.") + " " + t.labels + " labels."),
    stat("Light-tier orders (<= 85 g)", t.light_labels + " labels, " + money(t.light_label_cents), "Listable SKUs only."),
    stat("Est. saving", "~" + money(t.saving_month_cents) + "/mo", money(t.saving_total_cents) + " over ~" + MONTHS_OBSERVED + " months if envelope SKUs are confirmed flat."),
    '<p class="text-xs text-gray-500">Advice only. The Brain never buys a label; buy postage in eBay as usual.</p>',
    '<ul class="flex flex-col gap-2">' + list.map(rowHtml).join("") + "</ul>",
  ].join("");
}

async function init() {
  const root = document.querySelector(MOUNT_SEL);
  if (!root) return;
  root.innerHTML = '<div class="flex flex-col gap-2 max-w-full" data-label-body><p class="text-xs text-gray-500">Loading labels...</p></div>';
  const body = root.querySelector("[data-label-body]");
  try {
    const { data, error } = await getSb().from(VIEW).select("*").limit(500);
    if (error) {
      body.innerHTML = '<p class="text-xs text-gray-500">' + (isMissingRelation(error) ? "Label cost view is not applied yet." : "Label cost unavailable.") + "</p>";
      return;
    }
    body.innerHTML = renderLabelCost(data || []);
  } catch (err) {
    console.debug("[brain] label cost unavailable:", err);
    body.innerHTML = '<p class="text-xs text-gray-500">Label cost unavailable.</p>';
  }
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
}
