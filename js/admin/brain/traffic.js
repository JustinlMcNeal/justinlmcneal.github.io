/**
 * Brain Traffic tab (brain/44-traffic-impressions phase 7).
 * Reads daily site and eBay traffic, then rolls one window at a time.
 * Range buttons (Today / 7 / 30 / 90 days) change every count and rate.
 * CTR = views / impressions in the window. Conversion = sales / views.
 * Column filters, header sort, thumbnails, and eBay listing links stay in the browser.
 * No marketplace buttons. Every database string is escaped.
 */

import { getSb, escHtml, isMissingRelation, easternDateKey } from "./client.js";
import { renderEmpty } from "./empty.js";
import {
  RANGES, DEFAULT_RANGE, TABLE_COLS, CHANNELS, LISTINGS, SAMPLES, SALES, FIELD, LABEL,
  VIEW, SITE_DAILY, EBAY_DAILY, IMPORT_STATUS, PAGE, MAX_ROWS,
  totalsHtml, rangeHtml, selectHtml, checkHtml, importLine,
  defaultFilters, num, pct, daysAgoEt, ratePct, rangeMeta, filterSortProducts,
} from "./trafficModel.js?v=20261228refresh";
import { averagesHtml } from "./trafficAverages.js";
import { TODAY_TABLE, buildTrafficRolls, todayStatusText, requestTodayRefresh, statusHtml } from "./trafficToday.js?v=20261228refresh";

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
  for (const btn of panel.querySelectorAll("button[data-range]")) {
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
  const averages = panel.querySelector("[data-traffic-averages]");
  if (count) count.textContent = countText(shown.length, rows.length, state.f.range);
  if (body) body.innerHTML = bodyHtml(shown, state.thumbs);
  const fallback = state.f.range === "1" ? state.fallbackDate : null;
  if (totals) totals.outerHTML = totalsHtml(roll.totals, state.f.range, fallback);
  const todayStatus = panel.querySelector("[data-traffic-today-status]");
  if (todayStatus) {
    todayStatus.hidden = state.f.range !== "1";
    todayStatus.textContent = todayStatusText(state.snapshots, state.fallbackDate, easternDateKey(), state.refreshing, state.refreshFailed);
  }
  if (averages) averages.outerHTML = averagesHtml(shown, state.f.range, rangeMeta(state.f.range).label);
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
    const rangeBtn = ev.target.closest("button[data-range]");
    if (rangeBtn) {
      state.f.range = rangeBtn.getAttribute("data-range") || DEFAULT_RANGE;
      if (state.recalculate) state.recalculate();
      paintTable(panel, state);
      if (state.f.range === "1" && state.refreshToday) void state.refreshToday();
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

  const [todayCache, site, ebay, imports, summary] = await Promise.all([
    sb.from(TODAY_TABLE).select("metric_date, rows, fetched_at, ebay_updated_at, status").gte("metric_date", since).order("metric_date", { ascending: false }),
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

  let rolls = {};
  let siteRows = site.data || [];
  let ebayRows = ebay.data || [];
  let snapshots = !todayCache.error && Array.isArray(todayCache.data) ? todayCache.data : [];
  let initialBuild = null;
  if (dailyOk) {
    initialBuild = buildTrafficRolls(siteRows, ebayRows, snapshots);
    rolls = initialBuild.rolls;
  } else {
    const rows = Array.isArray(summary.data) ? summary.data : [];
    rolls["1"] = { totals: { page_views: 0, sessions: 0, impressions: 0, views: 0, sales: 0 }, products: [] };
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
  const state = {
    f: defaultFilters(), rolls, thumbs, snapshots,
    fallbackDate: initialBuild?.fallbackDate || null,
    refreshing: false, refreshFailed: false,
  };
  if (dailyOk) {
    state.recalculate = () => {
      const built = buildTrafficRolls(siteRows, ebayRows, snapshots);
      state.rolls = built.rolls;
      state.fallbackDate = built.fallbackDate;
      state.snapshots = snapshots;
    };
    state.refreshToday = async () => {
      if (state.refreshing) return;
      state.refreshing = true;
      paintTable(panel, state);
      try {
        const result = await requestTodayRefresh(sb);
        const recentSince = daysAgoEt(7);
        const [freshSite, freshEbay, freshCache] = await Promise.all([
          readPages(() => sb.from(SITE_DAILY).select("metric_date, product_code, page_views, sessions").gte("metric_date", recentSince).order("metric_date", { ascending: true })),
          readPages(() => sb.from(EBAY_DAILY).select("metric_date, product_code, listing_id, impressions, views, transactions").gte("metric_date", recentSince).order("metric_date", { ascending: true })),
          sb.from(TODAY_TABLE).select("metric_date, rows, fetched_at, ebay_updated_at, status").gte("metric_date", since).order("metric_date", { ascending: false }),
        ]);
        if (!freshSite.error) siteRows = [...siteRows.filter((r) => String(r.metric_date) < recentSince), ...freshSite.data];
        if (!freshEbay.error) ebayRows = [...ebayRows.filter((r) => String(r.metric_date) < recentSince), ...freshEbay.data];
        if (!freshCache.error && Array.isArray(freshCache.data)) {
          snapshots = freshCache.data;
        } else if (result.snapshot) {
          snapshots = [result.snapshot, ...snapshots.filter((s) => s.metric_date !== result.snapshot.metric_date)];
        }
        state.refreshFailed = !result.ok || Boolean(freshSite.error || freshEbay.error || freshCache.error);
        state.recalculate();
        const known = new Set(products.map((p) => p.product_code));
        const added = state.rolls["90"].products.map((p) => p.product_code).filter((c) => !known.has(c));
        if (added.length) {
          for (const code of added) products.push({ product_code: code });
          const more = await loadThumbs(sb, added).catch(() => new Map());
          for (const [k, v] of more) state.thumbs.set(k, v);
        }
      } catch (e) {
        state.refreshFailed = true;
        console.warn("[brain] traffic refresh failed", e instanceof Error ? e.message : String(e));
      } finally {
        state.refreshing = false;
        paintTable(panel, state);
      }
    };
  }
  const roll = currentRoll(state);
  panel.innerHTML =
    '<p class="mb-2 text-xs text-gray-500">First-party site views and eBay listing traffic. Read-only here.</p>' +
    rangeHtml(state.f.range) +
    totalsHtml(roll.totals, state.f.range) +
    averagesHtml(filterSortProducts(roll.products, state.f), state.f.range, rangeMeta(state.f.range).label) +
    statusHtml("") +
    '<p class="my-2 text-xs text-gray-500">' + importLine(importRow || (summaryTotal ? {
      status: summaryTotal.import_status,
      metric_date: summaryTotal.import_metric_date,
      updated_at: summaryTotal.import_updated_at,
    } : null)) + "</p>" +
    '<p class="mb-2 text-xs text-gray-500">The range buttons change every count and rate. CTR is eBay views divided by impressions in that window. Conversion is eBay sales divided by views.</p>' +
    (dailyOk ? "" : '<p class="mb-2 text-xs text-amber-700">Daily traffic could not load, so Today is empty and Last 7 days uses the 30-day summary.</p>') +
    (products.length
      ? filtersHtml(state.f) +
        '<h3 data-traffic-count class="mb-1 mt-3 text-sm font-semibold">' + escHtml(countText(roll.products.length, roll.products.length, state.f.range)) + "</h3>" +
        '<div class="overflow-x-auto"><table class="min-w-full text-xs">' + headHtml(state.f) +
        '<tbody data-traffic-body>' + bodyHtml(filterSortProducts(roll.products, state.f), thumbs) + "</tbody></table></div>"
      : '<p class="text-sm text-gray-500">No per-product traffic yet.</p>');

  wire(panel, state);
}
