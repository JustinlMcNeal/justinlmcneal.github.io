/**
 * Performance experiment progress (plan 57 follow-up, Justin t204u 2026-12-15).
 * For each open experiment: day-by-day strip since the start (units sold, score, views/impressions when present)
 * against the pre-experiment baseline (metrics_before), with "day X of N". Existing data only; read-only.
 */

import { etDay, addDays, dayDiff } from "./performanceChartData.js";

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ESC[c]);
const MAX_DAYS = 60;
const BASE_DAYS = 14;

function num(v) {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function fmt(n, digits = 0) {
  if (n == null) return "\u2013";
  return Number(n).toLocaleString("en-US", { maximumFractionDigits: digits });
}

function shortDay(day) {
  const d = new Date(day + "T12:00:00Z");
  if (Number.isNaN(d.getTime())) return day;
  return d.toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric" });
}

/** Views/impressions per day from optional analytics rows: [{ day, value }]. */
function viewsByDay(rows) {
  const m = new Map();
  for (const r of Array.isArray(rows) ? rows : []) {
    const day = etDay(r?.day ?? r?.date);
    const v = num(r?.value ?? r?.views ?? r?.impressions);
    if (day && v != null) m.set(day, (m.get(day) || 0) + v);
  }
  return m;
}

/**
 * Pure model for one experiment.
 * exp: v_brain_experiments_active row (+ metrics_before). chart: loadChartData() result for the SKU (history, lines, views?).
 * Returns null when the experiment has not started.
 */
export function progressModel(exp, chart, now = new Date()) {
  if (!exp || !exp.started_at) return null;
  const start = etDay(exp.started_at);
  if (!start) return null;
  const today = etDay(now);
  const total = num(exp.window_days) || (exp.window_ends_at ? Math.max(1, dayDiff(start, etDay(exp.window_ends_at))) : null);
  const elapsed = Math.max(1, dayDiff(start, today) + 1);
  const shown = Math.min(elapsed, total || elapsed, MAX_DAYS);
  const platform = String(exp.platform || "overall").toLowerCase();

  const units = new Map();
  for (const l of Array.isArray(chart?.lines) ? chart.lines : []) {
    const day = etDay(l?.order_date);
    const q = num(l?.quantity);
    if (day && q != null && q > 0) units.set(day, (units.get(day) || 0) + q);
  }
  const scoreFor = (want) => {
    const m = new Map();
    for (const h of Array.isArray(chart?.history) ? chart.history : []) {
      if (String(h?.platform || "").toLowerCase() !== want) continue;
      const day = etDay(h.score_date);
      const v = num(h.score);
      if (day && v != null) m.set(day, v);
    }
    return m;
  };
  let scores = scoreFor(platform);
  if (!scores.size) scores = scoreFor("overall");
  const views = viewsByDay(chart?.views);

  const mb = exp.metrics_before && typeof exp.metrics_before === "object" ? exp.metrics_before : {};
  let baseUnits = num(mb.baseline_units_per_day);
  if (baseUnits == null) {
    // No stored baseline: average units/day over the BASE_DAYS before the start.
    let sum = 0;
    for (let d = addDays(start, -BASE_DAYS); d < start; d = addDays(d, 1)) sum += units.get(d) || 0;
    baseUnits = chart && Array.isArray(chart.lines) ? sum / BASE_DAYS : null;
  }
  let baseScore = num(platform === "ebay" ? mb.score_ebay : null) ?? num(mb.score_overall);
  if (baseScore == null) {
    let best = null;
    for (const [day, v] of scores) if (day <= start && (!best || day > best[0])) best = [day, v];
    baseScore = best ? best[1] : null;
  }
  const baseViews = num(mb.impressions);

  const days = [];
  for (let i = 0; i < shown; i++) {
    const day = addDays(start, i);
    days.push({
      day, n: i + 1,
      units: chart && Array.isArray(chart.lines) ? (units.get(day) || 0) : null,
      score: scores.has(day) ? scores.get(day) : null,
      views: views.has(day) ? views.get(day) : null,
    });
  }
  const unitsSoFar = days.reduce((s, d) => s + (d.units || 0), 0);
  const withUnits = days.filter((d) => d.units != null).length;
  return {
    start, total, dayOf: Math.min(elapsed, total || elapsed), days,
    baseUnits, baseScore, baseViews, hasViews: views.size > 0,
    avgUnits: withUnits ? unitsSoFar / withUnits : null,
    loading: !chart,
  };
}

function cell(d, maxUnits) {
  const h = d.units != null && maxUnits > 0 ? Math.max(2, Math.round((d.units / maxUnits) * 26)) : 2;
  const tip = shortDay(d.day) + " \u00b7 day " + d.n + " \u00b7 units " + fmt(d.units) +
    (d.score != null ? " \u00b7 score " + fmt(d.score, 1) : "") + (d.views != null ? " \u00b7 views " + fmt(d.views) : "");
  return '<div class="flex w-7 shrink-0 flex-col items-center" title="' + esc(tip) + '">' +
    '<div class="flex h-7 w-full items-end justify-center"><div class="w-4 rounded-t bg-blue-500" style="height:' + h + 'px"></div></div>' +
    '<span class="text-[10px] font-semibold text-gray-800">' + esc(fmt(d.units)) + "</span>" +
    '<span class="text-[9px] text-gray-500">' + esc(d.score != null ? fmt(d.score) : "\u00b7") + "</span>" +
    (d.views != null ? '<span class="text-[9px] text-purple-700">' + esc(fmt(d.views)) + "</span>" : "") +
    '<span class="text-[9px] text-gray-400">' + d.n + "</span></div>";
}

/** Compact progress block for one open experiment. */
export function progressHtml(exp, chart, now = new Date()) {
  const m = progressModel(exp, chart, now);
  if (!m) return "";
  const head = '<p class="text-[11px] font-bold text-gray-700">Progress \u00b7 day ' + m.dayOf + (m.total ? " of " + m.total : "") + "</p>";
  if (m.loading) return '<div class="mt-1">' + head + '<p class="text-[11px] text-gray-500">Loading daily data\u2026</p></div>';
  const maxUnits = Math.max(m.baseUnits || 0, ...m.days.map((d) => d.units || 0));
  const base = "Baseline/day: units " + fmt(m.baseUnits, 2) + (m.baseScore != null ? " \u00b7 score " + fmt(m.baseScore, 1) : "") +
    (m.baseViews != null ? " \u00b7 impressions " + fmt(m.baseViews) : "");
  const sofar = m.avgUnits != null ? " \u00b7 so far " + fmt(m.avgUnits, 2) + " units/day" : "";
  const legend = "Each day: units sold (bar + number), score" + (m.hasViews ? ", views" : "") + ", day #.";
  return '<div class="mt-1" data-perf-progress>' + head +
    '<div class="mt-0.5 flex gap-0.5 overflow-x-auto pb-0.5">' + m.days.map((d) => cell(d, maxUnits)).join("") + "</div>" +
    '<p class="text-[10px] text-gray-600 break-words">' + esc(base + sofar) + "</p>" +
    '<p class="text-[10px] text-gray-400">' + esc(legend) + "</p></div>";
}
