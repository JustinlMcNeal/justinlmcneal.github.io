/**
 * Brain Performance tab (was Scores; brain/10-brain-page phase 6, brain/43 phase 4,
 * renamed + dense rows in brain/57-scores-tab-upgrade phase 2).
 * Reads v_brain_sku_scores_heat (Plan 06 + Plan 43 columns). Shows scores, never computes them. The only act
 * buttons are Approve/Deny on existing bell proposals (same brain-safe-act paths as Activity). Dense collapsed rows (thumb, SKU/name, focused score + 7d delta,
 * testing cue from v_brain_experiments_active); worst first; excluded/unscored hidden until Show excluded.
 * Thumbs: products.primary_image_url / catalog_image_url by code = SKU (placeholder when missing).
 * Tapping a row opens it (one at a time): open experiments + pending proposals with Approve/Deny via the
 * Activity/bell paths (performanceExpand.js, phase 3), then the per-channel detail (Plan 43 fields). Before migration 20270228
 * the view lacks the Plan 43 columns, so the tab falls back to the Plan 06 columns.
 * Phase 4: the open row also shows the score chart (performanceChart.js: score + units/day, 30/90/All chips,
 * shaped change markers); a marker or change row jumps to Activity filtered to that SKU + day (brainJump.js).
 * Phase 5: while #performance is open and the browser tab is visible, soft-refetch every 30s (brainSoftRefresh.js):
 * Supabase reads only, no AI, no reload; keeps focus/sort/search/Show excluded, the open row and chart window.
 * Skipped while an Approve/Deny is mid-flight. Broken thumbnails fall back to the placeholder.
 */

import { getSb, escHtml, isMissingRelation, easternDateKey } from "./client.js";
import { renderEmpty } from "./empty.js";
import { DEFAULT_VIEW, filterSortRows, hiddenCount, platformAvailability, thumbUrl, testingBySku, diagnosisBySku, isActiveEbay } from "./performanceRows.js?v=20261220diag";
import { photoLabelsPanelHtml, bindPhotoLabelsHandlers } from "./photoLabels.js?v=20261220p68";
import { controlsHtml, rowHtml } from "./performanceRender.js?v=20261220diag";
import { EXPAND_SLOT, choiceController, expandHtml, loadExpand } from "./performanceExpand.js?v=20261220ds";
import { CHART_SLOT, chartHtml } from "./performanceChart.js?v=20261220moves";

import { DEFAULT_WINDOW, loadChartData } from "./performanceChartData.js";
import { jumpToActivity } from "./brainJump.js";
import { startSoftRefresh } from "./brainSoftRefresh.js";

const VIEW = "v_brain_sku_scores_heat";
const CHANNELS = [
  { key: "overall", label: "Overall" },
  { key: "ebay", label: "eBay" },
  { key: "site", label: "Site" },
  { key: "amazon", label: "Amazon" },
];
const FIELDS = ["score", "state", "confidence", "delta_7d", "top_drag", "excluded_reason"];
const COLUMNS = [
  "sku", "product_id", "product_name", "ebay_status",
  ...CHANNELS.flatMap((c) => FIELDS.map((f) => c.key + "_" + f)),
  "is_virtual_bundle", "coefficients_version", "computed_at",
].join(",");
// Plan 43 columns (v_brain_sku_scores_heat after migration 20270228). Amazon stays unscored, so no extras.
const DETAIL_CHANNELS = ["overall", "ebay", "site"];
const DETAIL_FIELDS = ["subscores", "profit_orders", "units_90d"];
const COLUMNS_V43 = [
  COLUMNS,
  ...DETAIL_CHANNELS.flatMap((c) => DETAIL_FIELDS.map((f) => c + "_" + f)),
  "platform_gap", "platform_gap_flag", "days_of_cover", "seasonal_quiet",
].join(",");
const PLATFORM_GAP = 20;
const SUBSCORE_LABELS = [
  ["profit", "P"], ["velocity", "V"], ["listing", "L"], ["stock", "S"], ["cross", "X"],
];

function fmtDate(v) {
  if (!v) return "-";
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return String(v);
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
  }).format(d);
}

function fmtNum(v, digits = 0) {
  if (v == null || v === "") return "-";
  const n = Number(v);
  if (!Number.isFinite(n)) return String(v);
  return n.toFixed(digits);
}

function fmtDelta(v) {
  if (v == null || v === "") return "";
  const n = Number(v);
  if (!Number.isFinite(n) || n === 0) return n === 0 ? "\u00b10" : "";
  return (n > 0 ? "+" : "") + n.toFixed(0);
}

function scoreTone(score, state) {
  if (state === "excluded") return "bg-gray-100 text-gray-500";
  const n = Number(score);
  if (score == null || !Number.isFinite(n)) return "bg-gray-50 text-gray-500";
  if (n < 40) return "bg-red-100 text-red-800";
  if (n < 60) return "bg-amber-100 text-amber-800";
  if (n < 80) return "bg-lime-100 text-lime-800";
  return "bg-green-100 text-green-800";
}

function badge(text, cls) {
  return '<span class="inline-block rounded-full px-2 py-0.5 text-xs font-semibold ' + cls + '">' +
    escHtml(text) + "</span>";
}

function subscoreLine(subs) {
  if (!subs || typeof subs !== "object") return "";
  const parts = SUBSCORE_LABELS
    .filter(([k]) => subs[k] != null && Number.isFinite(Number(subs[k])))
    .map(([k, l]) => l + " " + Number(subs[k]).toFixed(0));
  return parts.length
    ? '<div class="mt-0.5 font-mono opacity-80" title="P profit, V velocity, L listing, S stock, X cross">' +
      escHtml(parts.join(" \u00b7 ")) + "</div>"
    : "";
}

function volumeLine(r, key) {
  const orders = r[key + "_profit_orders"];
  const units = r[key + "_units_90d"];
  if (orders == null && units == null) return "";
  return '<div class="opacity-80">' + escHtml(fmtNum(orders)) + " profit orders &middot; " +
    escHtml(fmtNum(units)) + " units 90d</div>";
}

function gapLine(r) {
  const gap = r.platform_gap;
  if (gap == null || gap === "") return "";
  const n = Number(gap);
  if (!Number.isFinite(n)) return "";
  const flagged = r.platform_gap_flag === true || n >= PLATFORM_GAP;
  return badge("gap " + n.toFixed(0) + (flagged ? " (review)" : ""),
    flagged ? "bg-orange-100 text-orange-800" : "bg-gray-100 text-gray-600");
}

function channelCell(r, c) {
  const score = r[c.key + "_score"];
  const state = r[c.key + "_state"];
  const conf = r[c.key + "_confidence"];
  const delta = fmtDelta(r[c.key + "_delta_7d"]);
  const drag = r[c.key + "_top_drag"];
  const excl = r[c.key + "_excluded_reason"];
  const excluded = state === "excluded";
  if (score == null && !state) {
    return '<div class="rounded-lg bg-gray-50 p-2 text-xs text-gray-400">' +
      '<div class="font-semibold">' + escHtml(c.label) + "</div><div>-</div></div>";
  }
  return (
    '<div class="rounded-lg p-2 text-xs ' + scoreTone(score, state) + '">' +
      '<div class="flex items-center justify-between gap-1 font-semibold">' +
        "<span>" + escHtml(c.label) + "</span>" +
        (delta ? '<span class="font-mono">' + escHtml(delta) + "</span>" : "") +
      "</div>" +
      (excluded
        ? '<div class="mt-0.5 font-bold">Excluded</div>' +
          (excl ? '<div class="mt-0.5 break-words">' + escHtml(excl) + "</div>" : "")
        : '<div class="mt-0.5 text-lg font-bold leading-tight">' + escHtml(fmtNum(score)) + "</div>" +
          (state ? "<div>" + escHtml(state) + "</div>" : "") +
          (conf != null ? '<div class="opacity-80">conf ' + escHtml(fmtNum(conf, 2)) + "</div>" : "") +
          volumeLine(r, c.key) +
          subscoreLine(r[c.key + "_subscores"]) +
          (drag ? '<div class="mt-0.5 break-words opacity-90">drag: ' + escHtml(drag) + "</div>" : "")) +
    "</div>"
  );
}


/** Read-only expand body: the Plan 06/43 per-channel cells (detail stays out of the collapsed row). */
function detailHtml(r) {
  const overallExcluded = r.overall_state === "excluded";
  const badges = [
    r.ebay_status ? badge("eBay: " + r.ebay_status, "bg-blue-100 text-blue-800") : "",
    r.is_virtual_bundle ? badge("bundle", "bg-purple-100 text-purple-800") : "",
    overallExcluded ? badge("excluded", "bg-gray-200 text-gray-700") : "",
    gapLine(r),
    r.seasonal_quiet === true ? badge("seasonal quiet", "bg-sky-100 text-sky-800") : "",
    r.days_of_cover != null && r.days_of_cover !== ""
      ? '<span class="text-xs text-gray-500">' + escHtml(fmtNum(r.days_of_cover)) + "d cover</span>" : "",
  ].join("");
  return (
    (badges ? '<div class="flex flex-wrap items-center gap-2">' + badges + "</div>" : "") +
    (r.product_name ? '<p class="mt-1 break-words text-sm text-gray-700">' + escHtml(r.product_name) + "</p>" : "") +
    (overallExcluded && r.overall_excluded_reason
      ? '<p class="mt-1 text-xs text-gray-500">Excluded: ' + escHtml(r.overall_excluded_reason) + "</p>" : "") +
    '<div class="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">' + CHANNELS.map((c) => channelCell(r, c)).join("") + "</div>" +
    '<p class="mt-2 text-xs text-gray-400">Computed ' + escHtml(fmtDate(r.computed_at)) +
      (r.coefficients_version ? " &middot; coeff " + escHtml(r.coefficients_version) : "") + "</p>"
  );
}

const THUMB_CHUNK = 150;

/** sku -> thumb URL. Failures just mean placeholders. */
async function loadThumbs(sb, skus) {
  const map = new Map();
  for (let i = 0; i < skus.length; i += THUMB_CHUNK) {
    const part = skus.slice(i, i + THUMB_CHUNK);
    const { data, error } = await sb.from("products").select("code, primary_image_url, catalog_image_url").in("code", part);
    if (error) { console.warn("[brain] performance thumbs", error.message || error); return map; }
    for (const p of data || []) { const u = thumbUrl(p); if (p.code && u) map.set(p.code, u); }
  }
  return map;
}

/** sku -> testing cue. Missing view or error = no cue (never fatal). */
async function loadTesting(sb) {
  const { data, error } = await sb.from("v_brain_experiments_active")
    .select("sku, platform, lever, status, days_left, change_text, before_patch, after_patch, policy_flags")
    .order("window_ends_at", { ascending: true, nullsFirst: false })
    .limit(500);
  if (error) { console.warn("[brain] performance testing cue", error.message || error); return new Map(); }
  return testingBySku(data);
}

/** Today's (Eastern) listing diagnosis by SKU (brain/66 phase 16). Table missing = unapplied; error = no cue. */
async function loadCoverage(sb) {
  try {
    const { data, error } = await sb.from("brain_photo_coverage")
      .select("product_id, checked_on, live_count, slot_max, required, present")
      .order("checked_on", { ascending: false })
      .limit(200);
    const map = new Map();
    if (!error) {
      for (const r of (data || [])) {
        if (r.product_id && !map.has(r.product_id)) map.set(r.product_id, r);
      }
    }
    return map;
  } catch { return new Map(); }
}

async function loadDiagnosis(sb) {
  const { data, error } = await sb.from("brain_listing_diagnoses")
    .select("sku, cause, lever, rank, review_status, reviewed_by, reviewed_lever, reviewed_rank, review_reason, hold_reason")
    .eq("diag_date", easternDateKey())
    .order("rank", { ascending: true })
    .limit(500);
  if (error) {
    if (isMissingRelation(error)) return { state: "unapplied", map: new Map() };
    console.warn("[brain] performance diagnosis", error.message || error);
    return { state: "error", map: new Map() };
  }
  return { state: (data || []).length ? "ok" : "empty", map: diagnosisBySku(data) };
}

function diagSummary(st) {
  const active = st.rows.filter(isActiveEbay);
  const s = st.diag.state;
  if (s === "unapplied") return " \u00b7 Diagnosis not applied yet";
  if (s === "error") return " \u00b7 Diagnosis could not load";
  if (s === "empty") return " \u00b7 No listing diagnosis today (" + active.length + " active eBay)";
  const done = active.filter((r) => st.diag.map.has(r.sku)).length;
  return " \u00b7 Diagnosed " + done + " of " + active.length + " active eBay" + (done < active.length ? " (" + (active.length - done) + " missing)" : "");
}

function renderList(panel, st) {
  const list = panel.querySelector('[data-perf="list"]');
  const count = panel.querySelector('[data-perf="count"]');
  if (!list) return;
  const shown = filterSortRows(st.rows, st.view);
  const hidden = st.view.showExcluded ? 0 : hiddenCount(st.rows, st.view.focus);
  if (count) {
    count.textContent = shown.length + " of " + st.rows.length + " SKU" + (st.rows.length === 1 ? "" : "s") +
      (hidden ? " \u00b7 " + hidden + " excluded/unscored hidden" : "") + diagSummary(st) + ".";
  }
  list.innerHTML = shown.length
    ? shown.map((r) => rowHtml(r, st.view, st.thumbs.get(r.sku), st.testing.get(r.sku), '<div data-perf-grid class="mb-2 grid grid-cols-1 items-start gap-2 sm:grid-cols-2">' + EXPAND_SLOT + CHART_SLOT + "</div>" + detailHtml(r), { active: isActiveEbay(r), state: st.diag.state, d: st.diag.map.get(r.sku) }, st.cov?.get(r.product_id))).join("")
    : '<li class="rounded border-2 border-dashed border-gray-300 p-3 text-sm text-gray-500">' +
      (st.view.q ? "No SKU matches that search." : "Nothing scored on this platform yet. Turn on Show excluded to see every SKU.") + "</li>";
  if (st.openSku) {
    const li = rowFor(panel, st.openSku);
    if (li) setOpen(li, true, st); else st.openSku = null;
  }
}

function rowFor(panel, sku) {
  return Array.from(panel.querySelectorAll("li[data-sku]")).find((li) => li.dataset.sku === sku) || null;
}

function paintExpand(li, st) {
  const slot = li.querySelector("[data-perf-expand]");
  if (slot) slot.innerHTML = expandHtml(st.expand.get(li.dataset.sku), st.ctl.state, st.chart.get(li.dataset.sku));
}

function setOpen(li, open, st) {
  const toggle = li.querySelector("[data-perf-toggle]");
  const detail = li.querySelector("[data-perf-detail]");
  if (toggle) toggle.setAttribute("aria-expanded", open ? "true" : "false");
  if (detail) detail.classList.toggle("hidden", !open);
  if (open) { paintExpand(li, st); paintChart(li, st); }
}

function paintChart(li, st) {
  const slot = li.querySelector("[data-perf-chart]");
  if (slot) slot.innerHTML = chartHtml(st.chart.get(li.dataset.sku), st.view.focus, st.chartWin);
  paintExpand(li, st); // experiment progress strip uses the chart data
}

/** Phase 4: load score history, units and changes once per SKU (cached for chip / focus changes). */
async function loadChart(panel, st, sku) {
  if (st.chart.has(sku)) return;
  const seq = ++st.chartSeq;
  const data = await loadChartData(st.sb, sku).catch(() => ({ sku, history: [], lines: [], changes: [], failed: true }));
  if (seq !== st.chartSeq && st.openSku !== sku) return;
  st.chart.set(sku, data);
  const li = st.openSku === sku ? rowFor(panel, sku) : null;
  if (li) paintChart(li, st);
}

/** Phase 3: (re)load experiments + proposals for the open SKU. Stale answers are dropped. */
async function loadOpen(panel, st, sku) {
  loadChart(panel, st, sku);
  const seq = ++st.expandSeq;
  const data = await loadExpand(st.sb, sku).catch(() => ({
    sku, experiments: [], proposals: [], expError: "Couldn't load experiments right now.", propError: "Couldn't load proposals right now.",
  }));
  if (seq !== st.expandSeq) return;
  st.expand.set(sku, data);
  st.ctl.track(data);
  const li = st.openSku === sku ? rowFor(panel, sku) : null;
  if (li) paintExpand(li, st);
}

/** After Approve/Deny: refresh the testing cue and the open row's experiments/proposals. */
async function refreshAfterChoice(panel, st, sku) {
  st.testing = await loadTesting(st.sb).catch(() => st.testing);
  renderList(panel, st);
  if (sku && st.openSku === sku) loadOpen(panel, st, sku);
}

/**
 * Phase 5 soft refresh: re-read scores + testing cue (and thumbs only for SKUs not seen yet), repaint in place.
 * A failed read keeps the last good rows. Returns true when rows were replaced.
 */
export async function softRefresh(panel, st) {
  if (!st || !st.reload || (st.ctl && st.ctl.busy && st.ctl.busy())) return false;
  const { data, error } = await st.reload();
  if (error || !Array.isArray(data) || !data.length) return false;
  const prevAvail = JSON.stringify(st.avail);
  const fresh = [...new Set(data.map((r) => r.sku).filter((k) => k && !st.thumbSeen.has(k)))];
  fresh.forEach((k) => st.thumbSeen.add(k));
  const [thumbs, testing, diag] = await Promise.all([
    fresh.length ? loadThumbs(st.sb, fresh).catch(() => new Map()) : new Map(),
    loadTesting(st.sb).catch(() => st.testing),
    loadDiagnosis(st.sb).catch(() => st.diag),
  ]);
  if (st.ctl && st.ctl.busy && st.ctl.busy()) return false;
  st.rows = data;
  st.avail = platformAvailability(data);
  for (const [k, v] of thumbs) st.thumbs.set(k, v);
  st.testing = testing;
  st.diag = diag; st.cov = await loadCoverage(st.sb);
  if (!st.avail[st.view.focus]) st.view.focus = DEFAULT_VIEW.focus;
  if (JSON.stringify(st.avail) !== prevAvail) renderControls(panel, st);
  else renderList(panel, st);
  if (st.openSku) loadOpen(panel, st, st.openSku);
  return true;
}

/** Swap a thumbnail that fails to load for the same "No img" placeholder (no inline handlers). */
function wireThumbFallback(panel) {
  if (!panel.addEventListener) return;
  panel.addEventListener("error", (e) => {
    const img = e.target;
    if (!img || img.tagName !== "IMG" || !img.closest || !img.closest(".kk-perf-row")) return;
    const ph = img.ownerDocument.createElement("span");
    ph.className = "flex h-10 w-10 shrink-0 items-center justify-center rounded border-2 border-black bg-gray-50 text-[9px] font-bold uppercase text-gray-400";
    ph.setAttribute("aria-hidden", "true");
    ph.textContent = "No img";
    img.replaceWith(ph);
  }, true);
}

function renderControls(panel, st) {
  panel.innerHTML = controlsHtml(st.view, st.avail);
  renderList(panel, st);
}

function wire(panel, st) {
  panel.addEventListener("click", (e) => {
    const chip = e.target.closest("[data-focus]");
    if (chip && !chip.disabled) {
      if (st.view.focus === chip.dataset.focus) return;
      st.view.focus = chip.dataset.focus;
      renderControls(panel, st);
      return;
    }
    const win = e.target.closest("[data-perf-window]");
    if (win) {
      st.chartWin = win.dataset.perfWindow;
      const li = st.openSku ? rowFor(panel, st.openSku) : null;
      if (li) paintChart(li, st);
      return;
    }
    const jump = e.target.closest("[data-perf-jump]");
    if (jump) { jumpToActivity({ sku: jump.dataset.sku, day: jump.dataset.day }); return; }
    if (st.ctl.onClick(e)) return;
    const toggle = e.target.closest("[data-perf-toggle]");
    const li = toggle?.closest("li[data-sku]");
    if (!li) return;
    const sku = li.dataset.sku;
    const open = toggle.getAttribute("aria-expanded") !== "true";
    // One expand at a time: opening a row closes the previous one.
    panel.querySelectorAll('[data-perf-toggle][aria-expanded="true"]').forEach((t) => {
      const other = t.closest("li[data-sku]");
      if (other && other !== li) setOpen(other, false, st);
    });
    st.openSku = open ? sku : null;
    setOpen(li, open, st);
    if (open) loadOpen(panel, st, sku);
  });
  panel.addEventListener("keydown", (e) => {
    const jump = e.target.closest ? e.target.closest("g[data-perf-jump]") : null;
    if (jump && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); jumpToActivity({ sku: jump.dataset.sku, day: jump.dataset.day }); }
  });
  panel.addEventListener("input", (e) => {
    if (e.target.matches('[data-perf="q"]')) { st.view.q = e.target.value; renderList(panel, st); }
  });
  panel.addEventListener("change", (e) => {
    if (e.target.matches('[data-perf="sort"]')) { st.view.sort = e.target.value; renderList(panel, st); }
    else if (e.target.matches('[data-perf="excluded"]')) { st.view.showExcluded = !!e.target.checked; renderList(panel, st); }
  });
}

export async function mount(panel, opts = {}) {
  if (!panel) return;
  panel.innerHTML = '<p class="text-sm text-gray-500">Loading performance...</p>';
  const sb = opts.sb || getSb();
  const load = (cols) => sb
    .from(VIEW)
    .select(cols)
    .order("overall_score", { ascending: true, nullsFirst: false })
    .limit(500);
  let cols = COLUMNS_V43;
  let { data, error } = await load(cols);
  // Plan 43 columns missing (migration not applied yet): fall back to the Plan 06 columns.
  if (error && !isMissingRelation(error) && /column/i.test(String(error.message || ""))) {
    cols = COLUMNS;
    ({ data, error } = await load(cols));
  }

  if (error) {
    // Runtime degrade: view missing -> Waits on plan 06, even if phase 1 saw it live.
    if (isMissingRelation(error)) {
      renderEmpty(panel, { waitsOnPlan: 6 });
      return;
    }
    console.error("[brain] scores load failed", error);
    renderEmpty(panel, { title: "Performance could not load.", detail: error.message || "Refresh to retry." });
    return;
  }

  const rows = Array.isArray(data) ? data : [];
  if (!rows.length) {
    renderEmpty(panel, { title: "No scores yet", detail: "Scores appear after the next scoring run." });
    return;
  }

  const skus = [...new Set(rows.map((r) => r.sku).filter(Boolean))];
  const [thumbs, testing, diag] = await Promise.all([
    loadThumbs(sb, skus).catch(() => new Map()),
    loadTesting(sb).catch(() => new Map()),
    loadDiagnosis(sb).catch(() => ({ state: "error", map: new Map() })),
  ]);
  const st = {
    sb, rows, thumbs, testing, diag, avail: platformAvailability(rows), view: { ...DEFAULT_VIEW },
    openSku: null, expand: new Map(), expandSeq: 0, ctl: null,
    chart: new Map(), chartSeq: 0, chartWin: DEFAULT_WINDOW,
    thumbSeen: new Set(skus), reload: () => load(cols), soft: null,
  };
  st.ctl = choiceController(sb, panel, (sku) => refreshAfterChoice(panel, st, sku));
  renderControls(panel, st);
  wire(panel, st);
  wireThumbFallback(panel);
  if (opts.softRefresh !== false && typeof document !== "undefined") {
    st.soft = startSoftRefresh(panel, () => softRefresh(panel, st));
  }
  return st;
}
