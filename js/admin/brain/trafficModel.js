/**
 * Brain Traffic tab model: range constants, filters, sort, and window rollup.
 * Split out of traffic.js so each file stays at or under 500 lines.
 * Pure helpers only; no DOM writes.
 */

import { escHtml, easternDateKey } from "./client.js";

export const VIEW = "v_brain_traffic_summary";
export const SITE_DAILY = "brain_site_traffic_daily";
export const EBAY_DAILY = "brain_ebay_listing_traffic";
export const IMPORT_STATUS = "brain_traffic_import_status";
export const PAGE = 1000;
export const MAX_ROWS = 30000;

/** Plan 62 CTR floor: CTR counts as measured at this many impressions in the selected window. */
export const CTR_SAMPLE = 100;

export const RANGES = [
  { key: "1", days: 1, label: "Today" },
  { key: "7", days: 7, label: "Last 7 days" },
  { key: "30", days: 30, label: "Last 30 days" },
  { key: "90", days: 90, label: "Last 90 days" },
];
export const DEFAULT_RANGE = "30";

export const TABLE_COLS = [
  { key: "product_code", label: "Product", kind: "text", hint: "code" },
  { key: "ebay_listing_id", label: "Listing", kind: "text", hint: "id" },
  { key: "site_views", label: "Site views", kind: "num", hint: "100+" },
  { key: "site_sessions", label: "Site sessions", kind: "num", hint: "10+" },
  { key: "ebay_impressions", label: "eBay impr.", kind: "num", hint: "100+" },
  { key: "ebay_views", label: "eBay views", kind: "num", hint: "10+" },
  { key: "ebay_sales", label: "eBay sales", kind: "num", hint: "=0" },
  { key: "ebay_ctr", label: "CTR", kind: "num", hint: "<1" },
  { key: "ebay_conversion", label: "Conv.", kind: "num", hint: "<1" },
];

export const CHANNELS = [
  ["all", "All products"],
  ["site", "Has site views"],
  ["ebay", "Has eBay impressions"],
  ["both", "Site and eBay"],
  ["site_only", "Site only"],
  ["ebay_only", "eBay only"],
];
export const LISTINGS = [
  ["all", "Any listing"],
  ["has", "Has listing id"],
  ["missing", "No listing id"],
];
export const SAMPLES = [
  ["all", "Any sample"],
  ["measured", "CTR sample (" + CTR_SAMPLE + "+ impr.)"],
  ["thin", "Thin CTR sample"],
];
export const SALES = [
  ["all", "Any sales"],
  ["any", "Has eBay sales"],
  ["none", "No eBay sales"],
];

export const FIELD = "mt-0.5 w-full rounded border border-gray-300 bg-white px-1.5 py-1 text-xs font-normal normal-case text-gray-900";
export const LABEL = "flex min-w-0 flex-col text-[11px] font-bold uppercase text-gray-500";
const CHIP = "min-h-[36px] rounded border-2 border-black px-2.5 py-1 text-xs font-bold uppercase";

export function defaultFilters() {
  const col = {};
  for (const c of TABLE_COLS) col[c.key] = "";
  return {
    col,
    q: "",
    channel: "all",
    listing: "all",
    sample: "all",
    sales: "all",
    hideZero: false,
    lowCtr: false,
    sortKey: "heat",
    sortDir: "desc",
    range: DEFAULT_RANGE,
  };
}

function numOrNull(v) {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export function num(v) {
  if (v == null || v === "") return "-";
  const n = Number(v);
  return Number.isFinite(n) ? n.toLocaleString("en-US") : escHtml(String(v));
}

/** Rates are percents (e.g. 1.25 = 1.25%). */
export function pct(v) {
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

export function daysAgoEt(days) {
  const et = easternDateKey();
  const [y, m, d] = et.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d - days)).toISOString().slice(0, 10);
}

/** Same window as v_brain_traffic_summary: metric_date > today - N. */
export function inWindow(metricDate, days, today = easternDateKey()) {
  const day = String(metricDate || "");
  if (!day) return false;
  const [y, m, d] = String(today).split("-").map(Number);
  const start = new Date(Date.UTC(y, m - 1, d - days)).toISOString().slice(0, 10);
  return day > start;
}

export function ratePct(part, whole) {
  const a = Number(part) || 0;
  const b = Number(whole) || 0;
  if (b <= 0) return null;
  return (a / b) * 100;
}

export function rangeMeta(key) {
  return RANGES.find((r) => r.key === String(key)) || RANGES.find((r) => r.key === DEFAULT_RANGE);
}

function stat(label, value) {
  return '<div class="rounded border border-gray-200 p-2"><div class="text-xs text-gray-500">' +
    escHtml(label) + '</div><div class="text-lg font-semibold">' + value + "</div></div>";
}

export function importLine(r) {
  if (!r || !r.status) return "eBay import has not run yet.";
  const status = String(r.status);
  const note = status === "scope_missing"
    ? " (eBay analytics scope missing; reconnect is an owner step)"
    : "";
  return "Last eBay import: " + escHtml(status) + note + " for " + escHtml(String(r.metric_date || "-")) +
    ", updated " + fmtDate(r.updated_at) + ".";
}

export function totalsHtml(t, rangeKey, ebayFallbackDate = null) {
  const label = rangeMeta(rangeKey).label.toLowerCase();
  const ebayLabel = String(rangeKey) === "1" && ebayFallbackDate ? escHtml(String(ebayFallbackDate)) : label;
  return '<div data-traffic-totals class="grid grid-cols-2 gap-2 sm:grid-cols-4">' +
    stat("Site page views, " + label, num(t?.page_views)) +
    stat("Site sessions, " + label, num(t?.sessions)) +
    stat("eBay impressions, " + ebayLabel, num(t?.impressions)) +
    stat("eBay views, " + ebayLabel, num(t?.views)) +
    "</div>";
}

export function rangeHtml(cur) {
  return '<div class="mb-2 flex flex-wrap gap-1.5" role="group" aria-label="Traffic date range">' +
    RANGES.map((r) => {
      const on = r.key === String(cur);
      return '<button type="button" data-range="' + escHtml(r.key) + '" aria-pressed="' + (on ? "true" : "false") +
        '" class="' + CHIP + " " + (on ? "bg-black text-white" : "bg-white text-black") + '">' +
        escHtml(r.label) + "</button>";
    }).join("") +
    "</div>";
}

function opt(value, label, cur) {
  return '<option value="' + escHtml(value) + '"' + (String(cur) === String(value) ? " selected" : "") + ">" +
    escHtml(label) + "</option>";
}

export function selectHtml(name, label, pairs, cur) {
  return '<label class="' + LABEL + '">' + escHtml(label) +
    '<select data-traffic="' + escHtml(name) + '" class="' + FIELD + '">' +
    pairs.map(([v, t]) => opt(v, t, cur)).join("") + "</select></label>";
}

export function checkHtml(name, label, on) {
  return '<label class="inline-flex items-center gap-1.5 text-xs text-gray-700">' +
    '<input type="checkbox" data-traffic="' + escHtml(name) + '"' + (on ? " checked" : "") + "> " +
    escHtml(label) + "</label>";
}

function heat(r) {
  return (Number(r.site_views) || 0) + (Number(r.ebay_impressions) || 0);
}

function sortValue(r, key) {
  if (key === "heat") return heat(r);
  const col = TABLE_COLS.find((c) => c.key === key);
  if (!col) return heat(r);
  if (col.kind === "text") return String(r[key] || "");
  return numOrNull(r[key]);
}

/** Parse a column number box. Bare numbers mean "at least"; =0 is exact. Pure. */
export function parseNumFilter(raw) {
  const s = String(raw || "").trim().replace(/%/g, "").replace(/,/g, "");
  if (!s) return null;
  const range = s.match(/^(-?\d+(?:\.\d+)?)\s*(?:-|\.\.|to)\s*(-?\d+(?:\.\d+)?)$/i);
  if (range) return { min: Number(range[1]), max: Number(range[2]) };
  const plus = s.match(/^(-?\d+(?:\.\d+)?)\+$/);
  if (plus) return { op: ">=", n: Number(plus[1]) };
  const m = s.match(/^(>=|<=|>|<|=)?\s*(-?\d+(?:\.\d+)?)$/);
  if (!m) return { invalid: true };
  return { op: m[1] || ">=", n: Number(m[2]) };
}

function matchNum(value, spec) {
  if (!spec) return true;
  if (spec.invalid) return true;
  const v = numOrNull(value);
  if (v == null) return false;
  if (spec.min != null && spec.max != null) return v >= spec.min && v <= spec.max;
  if (spec.op === ">") return v > spec.n;
  if (spec.op === "<") return v < spec.n;
  if (spec.op === "<=") return v <= spec.n;
  if (spec.op === "=") return v === spec.n;
  return v >= spec.n;
}

function matchText(value, raw) {
  const q = String(raw || "").trim().toLowerCase();
  if (!q) return true;
  return String(value || "").toLowerCase().includes(q);
}

function hasSite(r) { return (Number(r.site_views) || 0) > 0; }
function hasEbay(r) { return (Number(r.ebay_impressions) || 0) > 0; }
function hasListing(r) { return String(r.ebay_listing_id || "").trim() !== ""; }
function measured(r) { return (Number(r.ebay_impressions) || 0) >= CTR_SAMPLE; }

/** True when a product row survives the current filters. Pure. */
export function rowMatches(r, f) {
  if (!r) return false;
  if (!matchText(r.product_code, f.q) && !matchText(r.ebay_listing_id, f.q)) return false;
  for (const c of TABLE_COLS) {
    const raw = f.col?.[c.key];
    if (!raw) continue;
    if (c.kind === "text" && !matchText(r[c.key], raw)) return false;
    if (c.kind === "num" && !matchNum(r[c.key], parseNumFilter(raw))) return false;
  }
  if (f.channel === "site" && !hasSite(r)) return false;
  if (f.channel === "ebay" && !hasEbay(r)) return false;
  if (f.channel === "both" && !(hasSite(r) && hasEbay(r))) return false;
  if (f.channel === "site_only" && !(hasSite(r) && !hasEbay(r))) return false;
  if (f.channel === "ebay_only" && !(hasEbay(r) && !hasSite(r))) return false;
  if (f.listing === "has" && !hasListing(r)) return false;
  if (f.listing === "missing" && hasListing(r)) return false;
  if (f.sample === "measured" && !measured(r)) return false;
  if (f.sample === "thin" && measured(r)) return false;
  if (f.sales === "any" && !((Number(r.ebay_sales) || 0) > 0)) return false;
  if (f.sales === "none" && (Number(r.ebay_sales) || 0) > 0) return false;
  if (f.hideZero && !hasSite(r) && !hasEbay(r)) return false;
  if (f.lowCtr) {
    const ctr = numOrNull(r.ebay_ctr);
    if (!measured(r) || ctr == null || ctr >= 1) return false;
  }
  return true;
}

function compareRows(a, b, key, dir) {
  const sign = dir === "asc" ? 1 : -1;
  const av = sortValue(a, key);
  const bv = sortValue(b, key);
  const aMiss = av == null || av === "";
  const bMiss = bv == null || bv === "";
  if (aMiss && bMiss) return String(a.product_code || "").localeCompare(String(b.product_code || ""));
  if (aMiss) return 1;
  if (bMiss) return -1;
  if (typeof av === "number" && typeof bv === "number") {
    if (av !== bv) return (av - bv) * sign;
  } else {
    const c = String(av).localeCompare(String(bv), "en", { numeric: true, sensitivity: "base" });
    if (c) return c * sign;
  }
  return String(a.product_code || "").localeCompare(String(b.product_code || ""));
}

/** Filter then sort product rows. Pure. */
export function filterSortProducts(rows, f = defaultFilters()) {
  const list = (Array.isArray(rows) ? rows : []).filter((r) => rowMatches(r, f));
  return list.slice().sort((a, b) => compareRows(a, b, f.sortKey || "heat", f.sortDir || "desc"));
}

function emptyProduct(code) {
  return {
    product_code: code,
    ebay_listing_id: "",
    site_views: 0,
    site_sessions: 0,
    ebay_impressions: 0,
    ebay_views: 0,
    ebay_sales: 0,
    ebay_ctr: null,
    ebay_conversion: null,
  };
}

/** Roll daily rows into one product list and site totals for a day window. Pure. */
export function rollupWindow(siteRows, ebayRows, days, today = easternDateKey()) {
  const totals = { page_views: 0, sessions: 0, impressions: 0, views: 0, sales: 0 };
  const by = new Map();
  const touch = (code) => {
    const k = String(code || "").trim();
    if (!k) return null;
    if (!by.has(k)) by.set(k, emptyProduct(k));
    return by.get(k);
  };

  for (const r of siteRows || []) {
    if (!inWindow(r.metric_date, days, today)) continue;
    totals.page_views += Number(r.page_views) || 0;
    totals.sessions += Number(r.sessions) || 0;
    const row = touch(r.product_code);
    if (!row) continue;
    row.site_views += Number(r.page_views) || 0;
    row.site_sessions += Number(r.sessions) || 0;
  }

  const latestListing = new Map();
  for (const r of ebayRows || []) {
    if (!inWindow(r.metric_date, days, today)) continue;
    totals.impressions += Number(r.impressions) || 0;
    totals.views += Number(r.views) || 0;
    totals.sales += Number(r.transactions) || 0;
    const row = touch(r.product_code);
    if (!row) continue;
    row.ebay_impressions += Number(r.impressions) || 0;
    row.ebay_views += Number(r.views) || 0;
    row.ebay_sales += Number(r.transactions) || 0;
    const prev = latestListing.get(row.product_code);
    const day = String(r.metric_date || "");
    if (!prev || day > prev.day) latestListing.set(row.product_code, { day, id: String(r.listing_id || "") });
  }

  const products = [...by.values()].map((row) => {
    const listing = latestListing.get(row.product_code);
    row.ebay_listing_id = listing?.id || "";
    row.ebay_ctr = ratePct(row.ebay_views, row.ebay_impressions);
    row.ebay_conversion = ratePct(row.ebay_sales, row.ebay_views);
    return row;
  });
  return { totals, products };
}

