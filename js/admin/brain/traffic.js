/**
 * Brain Traffic tab (brain/44-traffic-impressions phase 7).
 * Reads v_brain_traffic_summary (migration 20270229). Read-only: shows site page views and sessions,
 * per-product site views, and eBay impressions, views, click-through and conversion.
 * No marketplace buttons. Every database string is escaped.
 */

import { getSb, escHtml, isMissingRelation } from "./client.js";
import { renderEmpty } from "./empty.js";

const VIEW = "v_brain_traffic_summary";
const COLUMNS = [
  "scope", "product_code",
  "site_page_views_30d", "site_page_views_90d", "site_sessions_30d", "site_sessions_90d",
  "site_product_views_30d", "site_product_views_90d", "site_product_sessions_30d", "site_product_sessions_90d",
  "ebay_impressions_30d", "ebay_impressions_90d", "ebay_views_30d", "ebay_views_90d", "ebay_transactions_90d",
  "ebay_listing_id", "ebay_latest_date", "ebay_latest_impressions", "ebay_latest_views",
  "ebay_latest_ctr", "ebay_latest_conversion", "ebay_latest_transactions",
  "import_metric_date", "import_status", "import_updated_at",
].join(",");

function num(v) {
  if (v == null || v === "") return "-";
  const n = Number(v);
  return Number.isFinite(n) ? n.toLocaleString("en-US") : escHtml(String(v));
}

/** eBay reports rates as percents (e.g. 1.25 = 1.25%). */
function pct(v) {
  if (v == null || v === "") return "-";
  const n = Number(v);
  return Number.isFinite(n) ? n.toFixed(2) + "%" : escHtml(String(v));
}

function fmtDate(v) {
  if (!v) return "-";
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return escHtml(String(v));
  return escHtml(new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
  }).format(d));
}

function stat(label, value) {
  return '<div class="rounded border border-gray-200 p-2"><div class="text-xs text-gray-500">' +
    escHtml(label) + '</div><div class="text-lg font-semibold">' + value + "</div></div>";
}

function importLine(r) {
  if (!r || !r.import_status) return "eBay import has not run yet.";
  const status = String(r.import_status);
  const note = status === "scope_missing"
    ? " (eBay analytics scope missing; reconnect is an owner step)"
    : "";
  return "Last eBay import: " + escHtml(status) + note + " for " + escHtml(String(r.import_metric_date || "-")) +
    ", updated " + fmtDate(r.import_updated_at) + ".";
}

function totalsHtml(t) {
  return '<div class="grid grid-cols-2 gap-2 sm:grid-cols-4">' +
    stat("Site page views 30d", num(t?.site_page_views_30d)) +
    stat("Site page views 90d", num(t?.site_page_views_90d)) +
    stat("Site sessions 30d", num(t?.site_sessions_30d)) +
    stat("Site sessions 90d", num(t?.site_sessions_90d)) +
    "</div>";
}

const TH = (s) => '<th class="px-2 py-1 text-left font-semibold">' + escHtml(s) + "</th>";
const TD = (s) => '<td class="px-2 py-1">' + s + "</td>";

function productTable(rows) {
  if (!rows.length) return '<p class="text-sm text-gray-500">No per-product traffic yet.</p>';
  const head = ["Product", "Site views 30d", "Site views 90d", "Site sessions 90d",
    "eBay impr. 30d", "eBay impr. 90d", "eBay views 90d", "eBay sales 90d",
    "Latest CTR", "Latest conv.", "Latest day"].map(TH).join("");
  const body = rows.map((r) => "<tr class=\"border-t border-gray-100\">" +
    TD('<span class="font-mono">' + escHtml(String(r.product_code || "-")) + "</span>") +
    TD(num(r.site_product_views_30d)) + TD(num(r.site_product_views_90d)) + TD(num(r.site_product_sessions_90d)) +
    TD(num(r.ebay_impressions_30d)) + TD(num(r.ebay_impressions_90d)) + TD(num(r.ebay_views_90d)) +
    TD(num(r.ebay_transactions_90d)) + TD(pct(r.ebay_latest_ctr)) + TD(pct(r.ebay_latest_conversion)) +
    TD(escHtml(String(r.ebay_latest_date || "-"))) + "</tr>").join("");
  return '<div class="overflow-x-auto"><table class="min-w-full text-xs"><thead><tr>' + head +
    "</tr></thead><tbody>" + body + "</tbody></table></div>";
}

function sortProducts(rows) {
  return rows.slice().sort((a, b) =>
    (Number(b.site_product_views_90d) || 0) + (Number(b.ebay_impressions_90d) || 0) -
    ((Number(a.site_product_views_90d) || 0) + (Number(a.ebay_impressions_90d) || 0)));
}

export async function mount(panel) {
  if (!panel) return;
  panel.innerHTML = '<p class="text-sm text-gray-500">Loading traffic...</p>';
  const { data, error } = await getSb().from(VIEW).select(COLUMNS).limit(1000);

  if (error) {
    if (isMissingRelation(error)) {
      renderEmpty(panel, { title: "Traffic not set up yet", detail: "Waits on plan 44 migration 20270229." });
      return;
    }
    console.error("[brain] traffic load failed", error);
    renderEmpty(panel, { title: "Traffic could not load.", detail: error.message || "Refresh to retry." });
    return;
  }

  const rows = Array.isArray(data) ? data : [];
  const total = rows.find((r) => r.scope === "site_total") || null;
  const products = sortProducts(rows.filter((r) => r.scope === "product"));
  if (!total && !products.length) {
    renderEmpty(panel, { title: "No traffic yet", detail: "Counts appear after the first page views and eBay import." });
    return;
  }

  panel.innerHTML =
    '<p class="mb-2 text-xs text-gray-500">First-party site views and eBay listing traffic. Read-only here.</p>' +
    totalsHtml(total) +
    '<p class="my-2 text-xs text-gray-500">' + importLine(total || products[0]) + "</p>" +
    '<h3 class="mb-1 mt-3 text-sm font-semibold">Per product (' + escHtml(String(products.length)) + ")</h3>" +
    productTable(products);
}
