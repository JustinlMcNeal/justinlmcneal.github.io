/**
 * Performance chart (brain/57-scores-tab-upgrade phase 4).
 * Lightweight SVG multi-line: score (left axis 0-100) + units/day (right axis) when sales exist.
 * Chips 30 / 90 / All. Shaped change markers (legend below); hover = native tooltip with before/after;
 * click a marker or a change row = Activity deep-link (brainJump.js). No chart library, no AI.
 */

import { WINDOWS, LEGEND, chartModel, dayDiff } from "./performanceChartData.js";
import { beforeAfterLines, leverWords } from "./activityCopy.js";

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ESC[c]);

/** Empty slot inside each row's hidden detail; filled when the row opens. */
export const CHART_SLOT = '<div data-perf-chart class="contents"></div>';

const W = 600;
const H = 190;
const PAD = { l: 30, r: 30, t: 10, b: 34 };
const MARK_Y = H - PAD.b + 12;
const CHIP = "min-h-[32px] rounded border-2 border-black px-2 py-0.5 text-[11px] font-bold uppercase";
const MAX_CHANGE_ROWS = 6;

function shortDay(day) {
  const d = new Date(day + "T12:00:00Z");
  if (Number.isNaN(d.getTime())) return day;
  return d.toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric" });
}

/** SVG markup for one marker shape centered at (x, y). */
export function shapeSvg(shape, x, y, r = 5) {
  const pts = (list) => list.map(([px, py]) => (x + px).toFixed(1) + "," + (y + py).toFixed(1)).join(" ");
  const poly = (n, rot, rad) => Array.from({ length: n }, (_, i) => {
    const a = (rot + (i * 360) / n) * Math.PI / 180;
    return [Math.cos(a) * rad, Math.sin(a) * rad];
  });
  switch (shape) {
    case "circle": return '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + (r * 0.85).toFixed(1) + '"/>';
    case "square": return '<rect x="' + (x - r * 0.8).toFixed(1) + '" y="' + (y - r * 0.8).toFixed(1) + '" width="' + (r * 1.6).toFixed(1) + '" height="' + (r * 1.6).toFixed(1) + '"/>';
    case "diamond": return '<polygon points="' + pts(poly(4, -90, r)) + '"/>';
    case "triangle": return '<polygon points="' + pts(poly(3, -90, r * 1.1)) + '"/>';
    case "star": return '<polygon points="' + pts(Array.from({ length: 10 }, (_, i) => {
      const a = (-90 + i * 36) * Math.PI / 180;
      const rad = i % 2 ? r * 0.45 : r * 1.1;
      return [Math.cos(a) * rad, Math.sin(a) * rad];
    })) + '"/>';
    default: return '<polygon points="' + pts(poly(6, 0, r)) + '"/>';
  }
}

/** Plain-English lines for one change (title, who, before/after). */
export function changeLines(item) {
  const row = item?.row || {};
  const who = row.specialist || row.department || row.actor_raw || "";
  const head = (row.title_raw || ("Changed " + leverWords(row.lever))) + (who ? " (" + who + ")" : "");
  let ba = [];
  try { ba = beforeAfterLines(row).lines || []; } catch { ba = []; }
  return [head, ...ba.slice(0, 3)];
}

function markerTitle(m) {
  const lines = [shortDay(m.day) + (m.items.length > 1 ? " \u00b7 " + m.items.length + " changes" : "")];
  for (const it of m.items.slice(0, 5)) lines.push("\u2022 " + changeLines(it).join(" | "));
  if (m.items.length > 5) lines.push("+" + (m.items.length - 5) + " more in Activity");
  lines.push("Click to open in Activity");
  return lines.join("\n");
}

function pathFor(points, x, y) {
  return points.map((p, i) => (i ? "L" : "M") + x(p.day).toFixed(1) + " " + y(p.value).toFixed(1)).join(" ");
}

function svgHtml(model, sku) {
  const span = Math.max(1, dayDiff(model.start, model.end));
  const x = (day) => PAD.l + (Math.min(span, Math.max(0, dayDiff(model.start, day))) / span) * (W - PAD.l - PAD.r);
  const plotH = H - PAD.t - PAD.b;
  const yScore = (v) => PAD.t + (1 - Math.min(100, Math.max(0, v)) / 100) * plotH;
  const uMax = Math.max(1, ...model.units.map((p) => p.value));
  const yUnits = (v) => PAD.t + (1 - v / uMax) * plotH;
  const parts = [];
  for (const g of [0, 50, 100]) {
    const yy = yScore(g).toFixed(1);
    parts.push('<line x1="' + PAD.l + '" x2="' + (W - PAD.r) + '" y1="' + yy + '" y2="' + yy + '" stroke="#e5e7eb" stroke-width="1"/>');
    parts.push('<text x="' + (PAD.l - 4) + '" y="' + (Number(yy) + 3) + '" text-anchor="end" font-size="9" fill="#6b7280">' + g + "</text>");
  }
  if (model.units.length) {
    parts.push('<text x="' + (W - PAD.r + 4) + '" y="' + (PAD.t + 3) + '" font-size="9" fill="#2563eb">' + uMax + "</text>");
    parts.push('<text x="' + (W - PAD.r + 4) + '" y="' + (H - PAD.b + 3) + '" font-size="9" fill="#2563eb">0</text>');
    parts.push('<path d="' + pathFor(model.units, x, yUnits) + '" fill="none" stroke="#2563eb" stroke-width="1.5" stroke-dasharray="4 3"/>');
  }
  if (model.score.length) {
    parts.push('<path d="' + pathFor(model.score, x, yScore) + '" fill="none" stroke="#111827" stroke-width="2.25" stroke-linejoin="round"/>');
    if (model.score.length === 1) {
      const p = model.score[0];
      parts.push('<circle cx="' + x(p.day).toFixed(1) + '" cy="' + yScore(p.value).toFixed(1) + '" r="3" fill="#111827"/>');
    }
  }
  const labels = [[model.start, "start"], [model.end, "end"]];
  if (span >= 6) {
    const half = new Date(Date.parse(model.start + "T12:00:00Z") + (span / 2) * 86400000).toISOString().slice(0, 10);
    labels.splice(1, 0, [half, "middle"]);
  }
  for (const [day, pos] of labels) {
    const anchor = pos === "start" ? "start" : (pos === "end" ? "end" : "middle");
    parts.push('<text x="' + x(day).toFixed(1) + '" y="' + (H - 2) + '" text-anchor="' + anchor + '" font-size="9" fill="#6b7280">' + esc(shortDay(day)) + "</text>");
  }
  parts.push('<line x1="' + PAD.l + '" x2="' + (W - PAD.r) + '" y1="' + (H - PAD.b) + '" y2="' + (H - PAD.b) + '" stroke="#9ca3af" stroke-width="1"/>');
  model.markers.forEach((m) => {
    parts.push('<g data-perf-jump data-sku="' + esc(sku) + '" data-day="' + esc(m.day) + '" role="button" tabindex="0" ' +
      'aria-label="' + esc(markerTitle(m).replace(/\n/g, ". ")) + '" class="cursor-pointer" fill="#ec4899" stroke="#111827" stroke-width="1">' +
      "<title>" + esc(markerTitle(m)) + "</title>" +
      '<rect x="' + (x(m.day) - 8).toFixed(1) + '" y="' + (MARK_Y - 9) + '" width="16" height="18" fill="transparent" stroke="none"/>' +
      shapeSvg(m.shape, x(m.day), MARK_Y) + "</g>");
  });
  return '<svg viewBox="0 0 ' + W + " " + H + '" class="kk-perf-svg block" style="height:180px;width:100%;max-width:560px" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Score history chart for ' + esc(sku) + '">' + parts.join("") + "</svg>";
}

function legendHtml(model) {
  const keys = [
    model.score.length ? '<span class="inline-flex items-center gap-1"><span class="inline-block h-0.5 w-4 bg-gray-900"></span>Score</span>' : "",
    model.units.length ? '<span class="inline-flex items-center gap-1"><span class="inline-block w-4 border-t-2 border-dashed border-blue-600"></span>Units/day</span>' : "",
  ];
  const shapes = LEGEND.map(([shape, label]) =>
    '<span class="inline-flex items-center gap-1"><svg viewBox="0 0 12 12" class="h-3 w-3" fill="#ec4899" stroke="#111827" stroke-width="1" aria-hidden="true">' +
    shapeSvg(shape, 6, 6, 4.2) + "</svg>" + esc(label) + "</span>");
  return '<div class="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-gray-600">' + keys.filter(Boolean).join("") + shapes.join("") + "</div>";
}

function section(title, body) {
  return '<div class="min-w-0"><p class="text-[11px] font-bold uppercase text-gray-500">' + esc(title) + "</p>" + body + "</div>";
}

function changesHtml(model, sku) {
  const items = [];
  for (const m of [...model.markers].reverse()) for (const it of m.items) items.push({ day: m.day, it });
  if (!items.length) return "";
  const shown = items.slice(0, MAX_CHANGE_ROWS);
  return '<ul class="mt-0.5 space-y-1">' + shown.map(({ day, it }) => {
    const lines = changeLines(it);
    return '<li><button type="button" data-perf-jump data-sku="' + esc(sku) + '" data-day="' + esc(day) + '" ' +
      'class="min-h-[44px] w-full rounded border border-gray-200 bg-white px-2 py-1 text-left text-xs hover:bg-gray-50">' +
      '<span class="font-semibold text-gray-900">' + esc(shortDay(day)) + " \u00b7 " + esc(lines[0]) + "</span>" +
      (lines.length > 1 ? '<span class="block break-words text-gray-600">' + esc(lines.slice(1).join(" \u00b7 ")) + "</span>" : "") +
      "</button></li>";
  }).join("") + "</ul>" +
    (items.length > MAX_CHANGE_ROWS ? '<p class="mt-1 text-[11px] text-gray-500">' + (items.length - MAX_CHANGE_ROWS) + " older change(s) in Activity.</p>" : "");
}

/**
 * Chart block for the open row. data = loadChartData() result (undefined = loading).
 * focus = platform focus key; win = window key.
 */
export function chartHtml(data, focus, win, now = new Date()) {
  const chips = WINDOWS.map((w) => {
    const on = w.key === win;
    return '<button type="button" data-perf-window="' + esc(w.key) + '" aria-pressed="' + (on ? "true" : "false") + '" class="' + CHIP + " " +
      (on ? "bg-black text-white" : "bg-white text-black hover:bg-kkpeach") + '">' + esc(w.label) + "</button>";
  }).join("");
  const head = '<div class="flex flex-wrap items-center justify-between gap-1.5"><p class="text-xs font-black uppercase">Score over time</p>' +
    '<div class="flex gap-1" role="group" aria-label="Chart window">' + chips + "</div></div>";
  const box = (inner) => '<div class="min-w-0 rounded border border-gray-200 bg-gray-50 p-2">' + head + inner + "</div>";
  if (!data) return box('<p class="mt-2 text-xs text-gray-500">Loading chart\u2026</p>');
  if (data.failed) return box('<p class="mt-2 text-xs text-gray-500">Couldn\u2019t load the chart right now.</p>');
  const model = chartModel(data, focus, win, now);
  if (model.empty) return box('<p class="mt-2 text-xs text-gray-500">No score history, sales or changes in this window yet.</p>');
  const note = !model.score.length ? '<p class="mt-1 text-[11px] text-gray-500">No score history for this platform in this window.</p>' : "";
  const changes = changesHtml(model, data.sku);
  return box('<div class="mt-1">' + svgHtml(model, data.sku) + "</div>" + note + legendHtml(model)) +
    (changes ? section("Changes", changes) : "");
}
