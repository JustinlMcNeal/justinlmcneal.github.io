/**
 * Brain Traffic tab: per-item averages for the selected range (Last week / 30 / 90 days).
 * Input rows are the product rows currently shown in the table for that range,
 * so the averages follow the range buttons and the table filters.
 *
 * Definitions (each item counts once, an unweighted mean):
 * - Avg impressions / item: mean eBay impressions over items with impressions > 0.
 * - Avg eBay views / item: mean eBay views over items with impressions > 0.
 * - Avg eBay sales / item: mean eBay sales over items with impressions > 0.
 * - Avg CTR / item: mean of each item's own CTR (views / impressions), items with impressions > 0.
 * - Avg conversion / item: mean of each item's own conversion (sales / views), items with views > 0.
 * - Avg site views / item: mean site views over items with site views > 0.
 * No eligible items shows a dash, never NaN or Infinity.
 */

import { escHtml } from "./client.js";

function finite(v) {
  if (v == null || v === "") return 0;
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function mean(values) {
  if (!values.length) return null;
  const m = values.reduce((s, v) => s + v, 0) / values.length;
  return Number.isFinite(m) ? m : null;
}

/** Per-item averages for product rows. Pure. */
export function perItemAverages(rows) {
  const list = Array.isArray(rows) ? rows.filter(Boolean) : [];
  const ebay = list.filter((r) => finite(r.ebay_impressions) > 0);
  const viewed = list.filter((r) => finite(r.ebay_views) > 0);
  const site = list.filter((r) => finite(r.site_views) > 0);
  return {
    items: list.length,
    impressions: { value: mean(ebay.map((r) => finite(r.ebay_impressions))), n: ebay.length },
    views: { value: mean(ebay.map((r) => finite(r.ebay_views))), n: ebay.length },
    sales: { value: mean(ebay.map((r) => finite(r.ebay_sales))), n: ebay.length },
    ctr: { value: mean(ebay.map((r) => (finite(r.ebay_views) / finite(r.ebay_impressions)) * 100)), n: ebay.length },
    conversion: { value: mean(viewed.map((r) => (finite(r.ebay_sales) / finite(r.ebay_views)) * 100)), n: viewed.length },
    siteViews: { value: mean(site.map((r) => finite(r.site_views))), n: site.length },
  };
}

function fmtAvg(v, digits) {
  if (v == null || !Number.isFinite(v)) return "\u2014";
  return v.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

function card(label, value, sub) {
  return '<div class="rounded border border-gray-200 p-2"><div class="text-xs text-gray-500">' +
    escHtml(label) + '</div><div class="text-lg font-semibold">' + value +
    '</div><div class="text-[11px] text-gray-500">' + escHtml(sub) + "</div></div>";
}

function across(n, what) {
  return "across " + n.toLocaleString("en-US") + " " + (n === 1 ? "item" : "items") + " " + what;
}

/** Average strip HTML for the shown rows and range. */
export function averagesHtml(rows, rangeKey, rangeLabel) {
  const a = perItemAverages(rows);
  const label = String(rangeLabel || "").toLowerCase();
  return '<div data-traffic-averages data-range="' + escHtml(String(rangeKey || "")) + '" class="mt-2">' +
    '<div class="mb-1 text-xs font-semibold text-gray-700">Per-item averages, ' + escHtml(label) + "</div>" +
    '<div class="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">' +
    card("Avg impressions / item", fmtAvg(a.impressions.value, 1), across(a.impressions.n, "with impressions")) +
    card("Avg eBay views / item", fmtAvg(a.views.value, 1), across(a.views.n, "with impressions")) +
    card("Avg CTR / item", a.ctr.value == null ? "\u2014" : fmtAvg(a.ctr.value, 2) + "%", across(a.ctr.n, "with impressions")) +
    card("Avg conversion / item", a.conversion.value == null ? "\u2014" : fmtAvg(a.conversion.value, 2) + "%", across(a.conversion.n, "with views")) +
    card("Avg eBay sales / item", fmtAvg(a.sales.value, 2), across(a.sales.n, "with impressions")) +
    card("Avg site views / item", fmtAvg(a.siteViews.value, 1), across(a.siteViews.n, "with site views")) +
    "</div>" +
    '<p class="mt-1 text-[11px] text-gray-500">Each average is the mean of the items shown in the table for this range, counting every item once. Avg CTR / item is the mean of each item\'s own CTR, so it can differ from total views divided by total impressions.</p>' +
    "</div>";
}
