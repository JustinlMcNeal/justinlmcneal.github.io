/**
 * Brain Traffic tab (brain/44-traffic-impressions phase 7).
 * Reads v_brain_traffic_summary (migration 20270229). Read-only: shows site page views and sessions,
 * per-product site views, and eBay impressions, views, click-through and conversion.
 * Column filters, header sort, and quick traffic filters stay in the browser.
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

/** Plan 62 CTR floor: latest CTR is treated as measured at this many 30d impressions. */
export const CTR_SAMPLE = 100;

const TABLE_COLS = [
  { key: "product_code", label: "Product", kind: "text", hint: "code" },
  { key: "ebay_listing_id", label: "Listing", kind: "text", hint: "id" },
  { key: "site_product_views_30d", label: "Site views 30d", kind: "num", hint: "100+" },
  { key: "site_product_views_90d", label: "Site views 90d", kind: "num", hint: "100+" },
  { key: "site_product_sessions_90d", label: "Site sessions 90d", kind: "num", hint: "10+" },
  { key: "ebay_impressions_30d", label: "eBay impr. 30d", kind: "num", hint: "100+" },
  { key: "ebay_impressions_90d", label: "eBay impr. 90d", kind: "num", hint: "100+" },
  { key: "ebay_views_90d", label: "eBay views 90d", kind: "num", hint: "10+" },
  { key: "ebay_transactions_90d", label: "eBay sales 90d", kind: "num", hint: "=0" },
  { key: "ebay_latest_ctr", label: "Latest CTR", kind: "num", hint: "<1" },
  { key: "ebay_latest_conversion", label: "Latest conv.", kind: "num", hint: "<1" },
  { key: "ebay_latest_date", label: "Latest day", kind: "date", hint: "2026-12-14" },
];

const CHANNELS = [
  ["all", "All products"],
  ["site", "Has site views"],
  ["ebay", "Has eBay impressions"],
  ["both", "Site and eBay"],
  ["site_only", "Site only"],
  ["ebay_only", "eBay only"],
];
const LISTINGS = [
  ["all", "Any listing"],
  ["has", "Has listing id"],
  ["missing", "No listing id"],
];
const SAMPLES = [
  ["all", "Any sample"],
  ["measured", "CTR sample (" + CTR_SAMPLE + "+ impr. 30d)"],
  ["thin", "Thin CTR sample"],
];
const SALES = [
  ["all", "Any sales"],
  ["any", "Has eBay sales"],
  ["none", "No eBay sales"],
];

const FIELD = "mt-0.5 w-full rounded border border-gray-300 bg-white px-1.5 py-1 text-xs font-normal normal-case text-gray-900";
const LABEL = "flex min-w-0 flex-col text-[11px] font-bold uppercase text-gray-500";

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
    latestFrom: "",
    latestTo: "",
    hideZero: false,
    lowCtr: false,
    stale: false,
    sortKey: "heat",
    sortDir: "desc",
  };
}

function numOrNull(v) {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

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

function opt(value, label, cur) {
  return '<option value="' + escHtml(value) + '"' + (String(cur) === String(value) ? " selected" : "") + ">" +
    escHtml(label) + "</option>";
}

function selectHtml(name, label, pairs, cur) {
  return '<label class="' + LABEL + '">' + escHtml(label) +
    '<select data-traffic="' + escHtml(name) + '" class="' + FIELD + '">' +
    pairs.map(([v, t]) => opt(v, t, cur)).join("") + "</select></label>";
}

function checkHtml(name, label, on) {
  return '<label class="inline-flex items-center gap-1.5 text-xs text-gray-700">' +
    '<input type="checkbox" data-traffic="' + escHtml(name) + '"' + (on ? " checked" : "") + "> " +
    escHtml(label) + "</label>";
}

function heat(r) {
  return (Number(r.site_product_views_90d) || 0) + (Number(r.ebay_impressions_90d) || 0);
}

function sortValue(r, key) {
  if (key === "heat") return heat(r);
  const col = TABLE_COLS.find((c) => c.key === key);
  if (!col) return heat(r);
  if (col.kind === "text" || col.kind === "date") return String(r[key] || "");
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

function matchDate(value, raw) {
  const s = String(raw || "").trim();
  if (!s) return true;
  const v = String(value || "");
  if (!v) return false;
  const m = s.match(/^(>=|<=|>|<|=)?\s*(\d{4}-\d{2}(?:-\d{2})?)$/);
  if (!m) return v.includes(s);
  const op = m[1] || "=";
  const d = m[2];
  const left = v.slice(0, d.length);
  if (op === ">") return left > d;
  if (op === "<") return left < d;
  if (op === ">=") return left >= d;
  if (op === "<=") return left <= d;
  return left === d || v.startsWith(d);
}

function daysAgoEt(days) {
  const now = new Date();
  const et = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(now);
  const [y, m, d] = et.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d - days));
  return dt.toISOString().slice(0, 10);
}

function hasSite(r) { return (Number(r.site_product_views_90d) || 0) > 0; }
function hasEbay(r) { return (Number(r.ebay_impressions_90d) || 0) > 0; }
function hasListing(r) { return String(r.ebay_listing_id || "").trim() !== ""; }
function measured(r) { return (Number(r.ebay_impressions_30d) || 0) >= CTR_SAMPLE; }

/** True when a product row survives the current filters. Pure. */
export function rowMatches(r, f) {
  if (!r) return false;
  if (!matchText(r.product_code, f.q) && !matchText(r.ebay_listing_id, f.q)) return false;
  for (const c of TABLE_COLS) {
    const raw = f.col?.[c.key];
    if (!raw) continue;
    if (c.kind === "text" && !matchText(r[c.key], raw)) return false;
    if (c.kind === "date" && !matchDate(r[c.key], raw)) return false;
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
  if (f.sales === "any" && !((Number(r.ebay_transactions_90d) || 0) > 0)) return false;
  if (f.sales === "none" && (Number(r.ebay_transactions_90d) || 0) > 0) return false;
  if (f.latestFrom && String(r.ebay_latest_date || "") < f.latestFrom) return false;
  if (f.latestTo && String(r.ebay_latest_date || "") > f.latestTo) return false;
  if (f.hideZero && !hasSite(r) && !hasEbay(r)) return false;
  if (f.lowCtr) {
    const ctr = numOrNull(r.ebay_latest_ctr);
    if (!measured(r) || ctr == null || ctr >= 1) return false;
  }
  if (f.stale) {
    const day = String(r.ebay_latest_date || "");
    if (!day || day >= daysAgoEt(3)) return false;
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

function cell(r, col) {
  if (col.kind === "text") {
    const v = r[col.key];
    return v ? '<span class="font-mono">' + escHtml(String(v)) + "</span>" : "-";
  }
  if (col.kind === "date") return escHtml(String(r[col.key] || "-"));
  if (col.key === "ebay_latest_ctr" || col.key === "ebay_latest_conversion") return pct(r[col.key]);
  return num(r[col.key]);
}

function sortMark(f, key) {
  if (f.sortKey !== key) return "↕";
  return f.sortDir === "asc" ? "↑" : "↓";
}

function headHtml(f) {
  const labels = TABLE_COLS.map((c) =>
    '<th class="px-2 py-1 text-left font-semibold whitespace-nowrap">' +
      '<button type="button" data-sort="' + escHtml(c.key) + '" class="inline-flex items-center gap-1 font-semibold" aria-label="Sort ' +
      escHtml(c.label) + '">' + escHtml(c.label) +
      ' <span data-sort-icon="' + escHtml(c.key) + '" class="font-normal text-gray-500">' + sortMark(f, c.key) + "</span></button></th>"
  ).join("");
  const filters = TABLE_COLS.map((c) =>
    '<th class="px-1 py-1 font-normal">' +
      '<input data-col-filter="' + escHtml(c.key) + '" value="' + escHtml(f.col[c.key] || "") +
      '" placeholder="' + escHtml(c.hint) + '" aria-label="Filter ' + escHtml(c.label) +
      '" class="w-full min-w-[4.5rem] rounded border border-gray-300 px-1 py-0.5 text-[11px] font-normal"></th>'
  ).join("");
  return "<thead><tr>" + labels + "</tr><tr class=\"bg-gray-50\">" + filters + "</tr></thead>";
}

function bodyHtml(rows) {
  if (!rows.length) {
    return '<tr><td class="px-2 py-3 text-sm text-gray-500" colspan="' + TABLE_COLS.length +
      '">No products match these filters.</td></tr>';
  }
  return rows.map((r) => "<tr class=\"border-t border-gray-100\">" +
    TABLE_COLS.map((c) => '<td class="px-2 py-1 whitespace-nowrap">' + cell(r, c) + "</td>").join("") +
    "</tr>").join("");
}

function filtersHtml(f) {
  return '<form data-traffic-filters class="mb-2 rounded-xl border border-gray-200 bg-gray-50 p-2" onsubmit="return false">' +
    '<div class="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">' +
      '<label class="' + LABEL + ' sm:col-span-2">Search product or listing' +
        '<input data-traffic="q" type="search" value="' + escHtml(f.q) + '" placeholder="SKU or listing id" class="' + FIELD + '"></label>' +
      selectHtml("channel", "Channel", CHANNELS, f.channel) +
      selectHtml("listing", "Listing id", LISTINGS, f.listing) +
      selectHtml("sample", "CTR sample", SAMPLES, f.sample) +
      selectHtml("sales", "eBay sales", SALES, f.sales) +
      '<label class="' + LABEL + '">Latest day from' +
        '<input data-traffic="latestFrom" type="date" value="' + escHtml(f.latestFrom) + '" class="' + FIELD + '"></label>' +
      '<label class="' + LABEL + '">Latest day to' +
        '<input data-traffic="latestTo" type="date" value="' + escHtml(f.latestTo) + '" class="' + FIELD + '"></label>' +
    "</div>" +
    '<div class="mt-2 flex flex-wrap items-center gap-3">' +
      checkHtml("hideZero", "Hide zero-traffic rows", f.hideZero) +
      checkHtml("lowCtr", "Low CTR under 1% with a real sample", f.lowCtr) +
      checkHtml("stale", "eBay day older than 3 days", f.stale) +
      '<button type="button" data-traffic-reset class="ml-auto rounded border border-gray-300 bg-white px-2 py-0.5 text-xs font-bold text-gray-700">Reset filters</button>' +
    "</div>" +
    '<p class="mt-1 text-[11px] text-gray-500">Each column box filters that column. Numbers: 100 or 100+ means 100 and up; =0 is exact; 10-50 is a range; &lt;1 works for CTR. Click a header to sort.</p>' +
    "</form>";
}

function countText(shown, total) {
  return "Per product (" + shown + (shown === total ? "" : " of " + total) + ")";
}

function paintTable(panel, rows, f) {
  const shown = filterSortProducts(rows, f);
  const count = panel.querySelector("[data-traffic-count]");
  const body = panel.querySelector("[data-traffic-body]");
  if (count) count.textContent = countText(shown.length, rows.length);
  if (body) body.innerHTML = bodyHtml(shown);
  for (const icon of panel.querySelectorAll("[data-sort-icon]")) {
    icon.textContent = sortMark(f, icon.getAttribute("data-sort-icon"));
  }
}

function readQuick(panel, f) {
  for (const el of panel.querySelectorAll("[data-traffic]")) {
    const name = el.getAttribute("data-traffic");
    if (!name) continue;
    f[name] = el.type === "checkbox" ? el.checked : el.value;
  }
  for (const el of panel.querySelectorAll("[data-col-filter]")) {
    f.col[el.getAttribute("data-col-filter")] = el.value;
  }
}

function resetControls(panel, f) {
  const next = defaultFilters();
  Object.assign(f, next);
  f.col = next.col;
  for (const el of panel.querySelectorAll("[data-traffic]")) {
    const name = el.getAttribute("data-traffic");
    if (!name) continue;
    if (el.type === "checkbox") el.checked = !!f[name];
    else el.value = f[name] ?? "";
  }
  for (const el of panel.querySelectorAll("[data-col-filter]")) el.value = "";
}

function wire(panel, rows, f) {
  const apply = () => {
    readQuick(panel, f);
    paintTable(panel, rows, f);
  };
  panel.addEventListener("input", apply);
  panel.addEventListener("change", apply);
  panel.addEventListener("click", (ev) => {
    const reset = ev.target.closest("[data-traffic-reset]");
    if (reset) {
      resetControls(panel, f);
      paintTable(panel, rows, f);
      return;
    }
    const btn = ev.target.closest("[data-sort]");
    if (!btn) return;
    const key = btn.getAttribute("data-sort");
    if (f.sortKey === key) f.sortDir = f.sortDir === "desc" ? "asc" : "desc";
    else {
      f.sortKey = key;
      f.sortDir = key === "product_code" || key === "ebay_listing_id" || key === "ebay_latest_date" ? "asc" : "desc";
    }
    paintTable(panel, rows, f);
  });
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
  const products = rows.filter((r) => r.scope === "product");
  if (!total && !products.length) {
    renderEmpty(panel, { title: "No traffic yet", detail: "Counts appear after the first page views and eBay import." });
    return;
  }

  const f = defaultFilters();
  panel.innerHTML =
    '<p class="mb-2 text-xs text-gray-500">First-party site views and eBay listing traffic. Read-only here.</p>' +
    totalsHtml(total) +
    '<p class="my-2 text-xs text-gray-500">' + importLine(total || products[0]) + "</p>" +
    (products.length
      ? filtersHtml(f) +
        '<h3 data-traffic-count class="mb-1 mt-3 text-sm font-semibold">' + escHtml(countText(products.length, products.length)) + "</h3>" +
        '<div class="overflow-x-auto"><table class="min-w-full text-xs">' + headHtml(f) +
        '<tbody data-traffic-body>' + bodyHtml(filterSortProducts(products, f)) + "</tbody></table></div>"
      : '<p class="text-sm text-gray-500">No per-product traffic yet.</p>');

  if (products.length) wire(panel, products, f);
}
