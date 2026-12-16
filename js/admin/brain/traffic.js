/**
 * Brain Traffic tab (brain/44-traffic-impressions phase 7).
 * Reads daily site and eBay traffic, then rolls one window at a time.
 * Range buttons (7 / 30 / 90 days) change every count and rate.
 * CTR = views / impressions in the window. Conversion = sales / views.
 * Column filters, header sort, thumbnails, and eBay listing links stay in the browser.
 * No marketplace buttons. Every database string is escaped.
 */

import { getSb, escHtml, isMissingRelation, easternDateKey } from "./client.js";
import { renderEmpty } from "./empty.js";

const VIEW = "v_brain_traffic_summary";
const SITE_DAILY = "brain_site_traffic_daily";
const EBAY_DAILY = "brain_ebay_listing_traffic";
const IMPORT_STATUS = "brain_traffic_import_status";
const PAGE = 1000;
const MAX_ROWS = 30000;

/** Plan 62 CTR floor: CTR counts as measured at this many impressions in the selected window. */
export const CTR_SAMPLE = 100;

const RANGES = [
  { key: "7", days: 7, label: "Last week" },
  { key: "30", days: 30, label: "Last 30 days" },
  { key: "90", days: 90, label: "Last 90 days" },
];
const DEFAULT_RANGE = "30";

const TABLE_COLS = [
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
  ["measured", "CTR sample (" + CTR_SAMPLE + "+ impr.)"],
  ["thin", "Thin CTR sample"],
];
const SALES = [
  ["all", "Any sales"],
  ["any", "Has eBay sales"],
  ["none", "No eBay sales"],
];

const FIELD = "mt-0.5 w-full rounded border border-gray-300 bg-white px-1.5 py-1 text-xs font-normal normal-case text-gray-900";
const LABEL = "flex min-w-0 flex-col text-[11px] font-bold uppercase text-gray-500";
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

function num(v) {
  if (v == null || v === "") return "-";
  const n = Number(v);
  return Number.isFinite(n) ? n.toLocaleString("en-US") : escHtml(String(v));
}

/** Rates are percents (e.g. 1.25 = 1.25%). */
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

function daysAgoEt(days) {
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

function ratePct(part, whole) {
  const a = Number(part) || 0;
  const b = Number(whole) || 0;
  if (b <= 0) return null;
  return (a / b) * 100;
}

function rangeMeta(key) {
  return RANGES.find((r) => r.key === String(key)) || RANGES.find((r) => r.key === DEFAULT_RANGE);
}

function stat(label, value) {
  return '<div class="rounded border border-gray-200 p-2"><div class="text-xs text-gray-500">' +
    escHtml(label) + '</div><div class="text-lg font-semibold">' + value + "</div></div>";
}

function importLine(r) {
  if (!r || !r.status) return "eBay import has not run yet.";
  const status = String(r.status);
  const note = status === "scope_missing"
    ? " (eBay analytics scope missing; reconnect is an owner step)"
    : "";
  return "Last eBay import: " + escHtml(status) + note + " for " + escHtml(String(r.metric_date || "-")) +
    ", updated " + fmtDate(r.updated_at) + ".";
}

function totalsHtml(t, rangeKey) {
  const label = rangeMeta(rangeKey).label.toLowerCase();
  return '<div data-traffic-totals class="grid grid-cols-2 gap-2 sm:grid-cols-4">' +
    stat("Site page views, " + label, num(t?.page_views)) +
    stat("Site sessions, " + label, num(t?.sessions)) +
    stat("eBay impressions, " + label, num(t?.impressions)) +
    stat("eBay views, " + label, num(t?.views)) +
    "</div>";
}

function rangeHtml(cur) {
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

function codeKeys(code) {
  const c = String(code || "").trim();
  if (!c) return [];
  return [...new Set([c, c.replace(/_/g, "-"), c.replace(/-/g, "_")])];
}

function thumbUrl(product) {
  const u = product?.primary_image_url || product?.catalog_image_url || "";
  return /^https?:\/\//i.test(String(u)) ? String(u) : null;
}

function ebayItemUrl(id) {
  const s = String(id || "").trim();
  return /^\d+$/.test(s) ? "https://www.ebay.com/itm/" + s : "";
}

function thumbHtml(url) {
  if (!url) {
    return '<span class="flex h-9 w-9 shrink-0 items-center justify-center rounded border border-gray-200 bg-gray-50 text-[8px] font-bold uppercase text-gray-400" aria-hidden="true">No img</span>';
  }
  return '<img src="' + escHtml(url) + '" alt="" loading="lazy" referrerpolicy="no-referrer" data-traffic-thumb ' +
    'class="h-9 w-9 shrink-0 rounded border border-gray-300 bg-gray-50 object-cover">';
}

function productCell(r, thumbs) {
  const sku = String(r.product_code || "-");
  const url = thumbs?.get(sku) || "";
  return '<span class="inline-flex items-center gap-2">' + thumbHtml(url) +
    '<span class="font-mono">' + escHtml(sku) + "</span></span>";
}

function listingCell(r) {
  const id = String(r.ebay_listing_id || "").trim();
  if (!id) return "-";
  const href = ebayItemUrl(id);
  const label = escHtml(id);
  if (!href) return '<span class="font-mono">' + label + "</span>";
  return '<a href="' + escHtml(href) + '" target="_blank" rel="noopener noreferrer" class="font-mono text-blue-700 underline">' +
    label + "</a>";
}

function cell(r, col, thumbs) {
  if (col.key === "product_code") return productCell(r, thumbs);
  if (col.key === "ebay_listing_id") return listingCell(r);
  if (col.kind === "text") {
    const v = r[col.key];
    return v ? '<span class="font-mono">' + escHtml(String(v)) + "</span>" : "-";
  }
  if (col.key === "ebay_ctr" || col.key === "ebay_conversion") return pct(r[col.key]);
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

function bodyHtml(rows, thumbs) {
  if (!rows.length) {
    return '<tr><td class="px-2 py-3 text-sm text-gray-500" colspan="' + TABLE_COLS.length +
      '">No products match these filters.</td></tr>';
  }
  return rows.map((r) => "<tr class=\"border-t border-gray-100\">" +
    TABLE_COLS.map((c) => '<td class="px-2 py-1 whitespace-nowrap">' + cell(r, c, thumbs) + "</td>").join("") +
    "</tr>").join("");
}

function filtersHtml(f) {
  return '<form data-traffic-filters class="mb-2 rounded-xl border border-gray-200 bg-gray-50 p-2" onsubmit="return false">' +
    '<div class="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">' +
      '<label class="' + LABEL + ' sm:col-span-2">Search product or listing' +
        '<input data-traffic="q" type="search" value="' + escHtml(f.q) + '" placeholder="SKU or listing id" class="' + FIELD + '"></label>' +
      selectHtml("channel", "Channel", CHANNELS, f.channel) +
      selectHtml("listing", "Listing id", LISTINGS, f.listing) +
      selectHtml("sample", "CTR sample", SAMPLES, f.sample) +
      selectHtml("sales", "eBay sales", SALES, f.sales) +
    "</div>" +
    '<div class="mt-2 flex flex-wrap items-center gap-3">' +
      checkHtml("hideZero", "Hide zero-traffic rows", f.hideZero) +
      checkHtml("lowCtr", "Low CTR under 1% with a real sample", f.lowCtr) +
      '<button type="button" data-traffic-reset class="ml-auto rounded border border-gray-300 bg-white px-2 py-0.5 text-xs font-bold text-gray-700">Reset filters</button>' +
    "</div>" +
    '<p class="mt-1 text-[11px] text-gray-500">Each column box filters that column. Numbers: 100 or 100+ means 100 and up; =0 is exact; 10-50 is a range; &lt;1 works for CTR. Click a header to sort.</p>' +
    "</form>";
}

function countText(shown, total, rangeKey) {
  return "Per product, " + rangeMeta(rangeKey).label.toLowerCase() +
    " (" + shown + (shown === total ? "" : " of " + total) + ")";
}

function currentRoll(state) {
  return state.rolls[state.f.range] || state.rolls[DEFAULT_RANGE];
}

function paintRangeButtons(panel, rangeKey) {
  for (const btn of panel.querySelectorAll("[data-range]")) {
    const on = btn.getAttribute("data-range") === String(rangeKey);
    btn.setAttribute("aria-pressed", on ? "true" : "false");
    btn.classList.toggle("bg-black", on);
    btn.classList.toggle("text-white", on);
    btn.classList.toggle("bg-white", !on);
    btn.classList.toggle("text-black", !on);
  }
}

function paintTable(panel, state) {
  const roll = currentRoll(state);
  const rows = roll.products;
  const shown = filterSortProducts(rows, state.f);
  const count = panel.querySelector("[data-traffic-count]");
  const body = panel.querySelector("[data-traffic-body]");
  const totals = panel.querySelector("[data-traffic-totals]");
  if (count) count.textContent = countText(shown.length, rows.length, state.f.range);
  if (body) body.innerHTML = bodyHtml(shown, state.thumbs);
  if (totals) totals.outerHTML = totalsHtml(roll.totals, state.f.range);
  paintRangeButtons(panel, state.f.range);
  for (const icon of panel.querySelectorAll("[data-sort-icon]")) {
    icon.textContent = sortMark(state.f, icon.getAttribute("data-sort-icon"));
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
  const range = f.range;
  const next = defaultFilters();
  Object.assign(f, next);
  f.col = next.col;
  f.range = range;
  for (const el of panel.querySelectorAll("[data-traffic]")) {
    const name = el.getAttribute("data-traffic");
    if (!name) continue;
    if (el.type === "checkbox") el.checked = !!f[name];
    else el.value = f[name] ?? "";
  }
  for (const el of panel.querySelectorAll("[data-col-filter]")) el.value = "";
}

function wire(panel, state) {
  const apply = () => {
    readQuick(panel, state.f);
    paintTable(panel, state);
  };
  panel.addEventListener("input", apply);
  panel.addEventListener("change", apply);
  panel.addEventListener("error", (ev) => {
    const img = ev.target;
    if (!img || img.tagName !== "IMG" || !img.hasAttribute("data-traffic-thumb")) return;
    const ph = img.ownerDocument.createElement("span");
    ph.className = "flex h-9 w-9 shrink-0 items-center justify-center rounded border border-gray-200 bg-gray-50 text-[8px] font-bold uppercase text-gray-400";
    ph.setAttribute("aria-hidden", "true");
    ph.textContent = "No img";
    img.replaceWith(ph);
  }, true);
  panel.addEventListener("click", (ev) => {
    const rangeBtn = ev.target.closest("[data-range]");
    if (rangeBtn) {
      state.f.range = rangeBtn.getAttribute("data-range") || DEFAULT_RANGE;
      paintTable(panel, state);
      return;
    }
    const reset = ev.target.closest("[data-traffic-reset]");
    if (reset) {
      resetControls(panel, state.f);
      paintTable(panel, state);
      return;
    }
    const btn = ev.target.closest("[data-sort]");
    if (!btn) return;
    const key = btn.getAttribute("data-sort");
    if (state.f.sortKey === key) state.f.sortDir = state.f.sortDir === "desc" ? "asc" : "desc";
    else {
      state.f.sortKey = key;
      state.f.sortDir = key === "product_code" || key === "ebay_listing_id" ? "asc" : "desc";
    }
    paintTable(panel, state);
  });
}

async function readPages(makeQuery) {
  const out = [];
  for (let from = 0; from < MAX_ROWS; from += PAGE) {
    const { data, error } = await makeQuery().range(from, from + PAGE - 1);
    if (error) return { data: out, error };
    const chunk = Array.isArray(data) ? data : [];
    out.push(...chunk);
    if (chunk.length < PAGE) break;
  }
  return { data: out, error: null };
}

async function loadThumbs(sb, codes) {
  const map = new Map();
  const wanted = [...new Set((codes || []).flatMap(codeKeys))];
  for (let i = 0; i < wanted.length; i += 150) {
    const part = wanted.slice(i, i + 150);
    const { data, error } = await sb.from("products").select("code, primary_image_url, catalog_image_url").in("code", part);
    if (error) {
      console.warn("[brain] traffic thumbs", error.message || error);
      return map;
    }
    for (const p of data || []) {
      const u = thumbUrl(p);
      if (!p.code || !u) continue;
      for (const k of codeKeys(p.code)) map.set(k, u);
    }
  }
  return map;
}

function summaryFallback(rows, rangeKey) {
  const days = rangeMeta(rangeKey).days;
  const use90 = days > 30;
  const total = rows.find((r) => r.scope === "site_total") || {};
  const products = rows.filter((r) => r.scope === "product").map((r) => {
    const impressions = Number(use90 ? r.ebay_impressions_90d : r.ebay_impressions_30d) || 0;
    const views = Number(use90 ? r.ebay_views_90d : r.ebay_views_30d) || 0;
    const sales = Number(r.ebay_transactions_90d) || 0;
    return {
      product_code: r.product_code,
      ebay_listing_id: r.ebay_listing_id || "",
      site_views: Number(use90 ? r.site_product_views_90d : r.site_product_views_30d) || 0,
      site_sessions: Number(use90 ? r.site_product_sessions_90d : r.site_product_sessions_30d) || 0,
      ebay_impressions: impressions,
      ebay_views: views,
      ebay_sales: use90 ? sales : sales,
      ebay_ctr: ratePct(views, impressions),
      ebay_conversion: ratePct(use90 ? sales : sales, views),
    };
  });
  return {
    totals: {
      page_views: Number(use90 ? total.site_page_views_90d : total.site_page_views_30d) || 0,
      sessions: Number(use90 ? total.site_sessions_90d : total.site_sessions_30d) || 0,
      impressions: products.reduce((s, r) => s + r.ebay_impressions, 0),
      views: products.reduce((s, r) => s + r.ebay_views, 0),
      sales: products.reduce((s, r) => s + r.ebay_sales, 0),
    },
    products,
  };
}

export async function mount(panel) {
  if (!panel) return;
  panel.innerHTML = '<p class="text-sm text-gray-500">Loading traffic...</p>';
  const sb = getSb();
  const since = daysAgoEt(90);

  const [site, ebay, imports, summary] = await Promise.all([
    readPages(() => sb.from(SITE_DAILY).select("metric_date, product_code, page_views, sessions").gte("metric_date", since).order("metric_date", { ascending: true })),
    readPages(() => sb.from(EBAY_DAILY).select("metric_date, product_code, listing_id, impressions, views, transactions").gte("metric_date", since).order("metric_date", { ascending: true })),
    sb.from(IMPORT_STATUS).select("metric_date, status, updated_at").order("metric_date", { ascending: false }).limit(1),
    sb.from(VIEW).select("scope, product_code, site_page_views_30d, site_page_views_90d, site_sessions_30d, site_sessions_90d, site_product_views_30d, site_product_views_90d, site_product_sessions_30d, site_product_sessions_90d, ebay_impressions_30d, ebay_impressions_90d, ebay_views_30d, ebay_views_90d, ebay_transactions_90d, ebay_listing_id, import_metric_date, import_status, import_updated_at").limit(1000),
  ]);

  const dailyOk = !site.error && !ebay.error;
  if (!dailyOk && summary.error) {
    if (isMissingRelation(site.error) || isMissingRelation(ebay.error) || isMissingRelation(summary.error)) {
      renderEmpty(panel, { title: "Traffic not set up yet", detail: "Waits on plan 44 migration 20270229." });
      return;
    }
    console.error("[brain] traffic load failed", site.error || ebay.error || summary.error);
    renderEmpty(panel, { title: "Traffic could not load.", detail: (site.error || ebay.error || summary.error).message || "Refresh to retry." });
    return;
  }

  const rolls = {};
  if (dailyOk) {
    for (const r of RANGES) rolls[r.key] = rollupWindow(site.data, ebay.data, r.days);
  } else {
    const rows = Array.isArray(summary.data) ? summary.data : [];
    rolls["7"] = summaryFallback(rows, "30");
    rolls["30"] = summaryFallback(rows, "30");
    rolls["90"] = summaryFallback(rows, "90");
  }

  const products = rolls["90"].products.length ? rolls["90"].products : rolls[DEFAULT_RANGE].products;
  const importRow = (!imports.error && imports.data && imports.data[0]) || null;
  const summaryTotal = Array.isArray(summary.data) ? summary.data.find((r) => r.scope === "site_total") : null;
  if (!products.length && !summaryTotal) {
    renderEmpty(panel, { title: "No traffic yet", detail: "Counts appear after the first page views and eBay import." });
    return;
  }

  const thumbs = products.length
    ? await loadThumbs(sb, products.map((r) => r.product_code)).catch(() => new Map())
    : new Map();
  const state = { f: defaultFilters(), rolls, thumbs };
  const roll = currentRoll(state);
  panel.innerHTML =
    '<p class="mb-2 text-xs text-gray-500">First-party site views and eBay listing traffic. Read-only here.</p>' +
    rangeHtml(state.f.range) +
    totalsHtml(roll.totals, state.f.range) +
    '<p class="my-2 text-xs text-gray-500">' + importLine(importRow || (summaryTotal ? {
      status: summaryTotal.import_status,
      metric_date: summaryTotal.import_metric_date,
      updated_at: summaryTotal.import_updated_at,
    } : null)) + "</p>" +
    '<p class="mb-2 text-xs text-gray-500">The range buttons change every count and rate. CTR is eBay views divided by impressions in that window. Conversion is eBay sales divided by views.</p>' +
    (dailyOk ? "" : '<p class="mb-2 text-xs text-amber-700">Daily traffic could not load, so Last week uses the 30-day summary.</p>') +
    (products.length
      ? filtersHtml(state.f) +
        '<h3 data-traffic-count class="mb-1 mt-3 text-sm font-semibold">' + escHtml(countText(roll.products.length, roll.products.length, state.f.range)) + "</h3>" +
        '<div class="overflow-x-auto"><table class="min-w-full text-xs">' + headHtml(state.f) +
        '<tbody data-traffic-body>' + bodyHtml(filterSortProducts(roll.products, state.f), thumbs) + "</tbody></table></div>"
      : '<p class="text-sm text-gray-500">No per-product traffic yet.</p>');

  if (products.length) wire(panel, state);
}
