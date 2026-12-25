/**
 * Performance chart data (brain/57-scores-tab-upgrade phase 4).
 * Pure helpers (no DOM) + one loader. Series: score from brain_sku_score_history (always when history exists),
 * units/day from line_items_raw (product_id = SKU) when the SKU has sales in the window. No profit line:
 * phase 1 found no honest per-SKU daily profit series, so it is omitted (never faked).
 * Markers: applied changes from v_brain_activity grouped per ET day; one shape per change type,
 * several changes on one day = one combined hexagon. Reads only, no AI.
 * Score moves (>= 1 pt day over day) come from scoreChangeExplain.js using the stored subscores/why.
 */

import { scoreMoves } from "./scoreChangeExplain.js";

export const WINDOWS = [
  { key: "30", label: "30 days", days: 30 },
  { key: "90", label: "90 days", days: 90 },
  { key: "all", label: "All", days: null },
];
export const DEFAULT_WINDOW = "30";
/** Max marker days drawn per chart (latest kept). */
export const MARKER_CAP = 30;

/** Change type -> marker shape (legend in RUNBOOK + under the chart). */
export const SHAPES = {
  price: "star", listing: "triangle", photo: "diamond", promo: "square", qty: "circle", mixed: "hexagon",
};
export const LEGEND = [
  ["star", "Price / ads / Best Offer"],
  ["triangle", "Title / listing text"],
  ["diamond", "Photos"],
  ["square", "Promo / bundle"],
  ["circle", "Stock / restock"],
  ["hexagon", "Several changes that day"],
];

const CHANGE_KINDS = ["write", "approval", "experiment", "revive"];
const SKIP_STATUS = new Set(["failed", "denied", "dismissed", "cancelled", "proposed", "previewed"]);
const ACT_COLS = "activity_id, ts, kind, action_type, lever, status, sku, platform, department, specialist, " +
  "actor_raw, title_raw, before_data, after_data, decision_id, is_noise, is_test";

const lc = (v) => String(v ?? "").trim().toLowerCase();

function num(v) {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** ET calendar day (YYYY-MM-DD) for a timestamp or date string. */
export function etDay(v) {
  if (!v) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(v))) return String(v);
  const d = v instanceof Date ? v : new Date(v);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(d);
}

export function addDays(day, n) {
  const d = new Date(day + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function dayDiff(a, b) {
  return Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 86400000);
}

/** First day shown for a window key; null = All (earliest data). */
export function windowStart(key, now = new Date()) {
  const w = WINDOWS.find((x) => x.key === key) || WINDOWS[0];
  return w.days == null ? null : addDays(etDay(now), -(w.days - 1));
}

/** Change type for one activity row, or null when it is not a chart change. */
export function changeType(row) {
  const lever = lc(row?.lever);
  const at = lc(row?.action_type);
  if (/image|photo/.test(at) || lever === "image" || lever === "photo") return "photo";
  if (["price", "ebay_price", "ads", "ebay_ads", "best_offer"].includes(lever) || /price|ads|best_offer|markdown/.test(at)) return "price";
  if (["promo", "bundle", "multi_buy", "new_bundle"].includes(lever) || /promo|bundle|volume|multi_buy/.test(at)) return "promo";
  if (["qty", "restock_parcel", "supplier"].includes(lever) || /qty|restock/.test(at)) return "qty";
  if (["listing", "title", "relist", "propose_end"].includes(lever) || /listing|title|relist/.test(at)) return "listing";
  return null;
}

/** Shape for a marker day: one change = its type shape; several = combined hexagon. */
export function markerShape(types) {
  const list = Array.isArray(types) ? types.filter(Boolean) : [];
  if (list.length === 1) return SHAPES[list[0]] || SHAPES.mixed;
  return SHAPES.mixed;
}

/** Score points for one platform, oldest first, inside the window. */
export function scoreSeries(history, platform, start) {
  const p = lc(platform) || "overall";
  const byDay = new Map();
  for (const h of Array.isArray(history) ? history : []) {
    if (lc(h?.platform) !== p) continue;
    const day = etDay(h.score_date);
    const v = num(h.score);
    if (!day || v == null || (start && day < start)) continue;
    byDay.set(day, v);
  }
  return [...byDay.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([day, value]) => ({ day, value }));
}

/**
 * Units sold per ET day inside [start, end]. Empty when the SKU sold nothing in the window (line omitted).
 * When there are sales, days without orders are real zeros (orders table is the full order log).
 */
export function unitsSeries(lines, start, end) {
  const byDay = new Map();
  let first = null;
  for (const l of Array.isArray(lines) ? lines : []) {
    const day = etDay(l?.order_date);
    const q = num(l?.quantity);
    if (!day || q == null || q <= 0 || (start && day < start) || (end && day > end)) continue;
    byDay.set(day, (byDay.get(day) || 0) + q);
    if (!first || day < first) first = day;
  }
  if (!byDay.size) return [];
  const from = start || first;
  const to = end || [...byDay.keys()].sort().pop();
  const out = [];
  for (let d = from, i = 0; d <= to && i < 4000; d = addDays(d, 1), i++) out.push({ day: d, value: byDay.get(d) || 0 });
  return out;
}

/**
 * Activity rows -> marker days (latest cap days kept, oldest first).
 * Each: { day, shape, types, items: [{ row, type }] }.
 */
export function groupMarkers(rows, start, cap = MARKER_CAP) {
  const byDay = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!CHANGE_KINDS.includes(lc(row?.kind))) continue;
    if (SKIP_STATUS.has(lc(row?.status)) || row?.is_test === true || row?.is_noise === true) continue;
    const type = changeType(row);
    const day = etDay(row?.ts);
    if (!type || !day || (start && day < start)) continue;
    if (!byDay.has(day)) byDay.set(day, []);
    byDay.get(day).push({ row, type });
  }
  const days = [...byDay.keys()].sort();
  const kept = days.slice(Math.max(0, days.length - Math.max(1, cap)));
  return kept.map((day) => {
    const items = byDay.get(day);
    const types = [...new Set(items.map((i) => i.type))];
    return { day, items, types, shape: items.length > 1 ? SHAPES.mixed : markerShape(types) };
  });
}

/**
 * Store-change marker days that can explain a score move: applied on or after the previous score day and
 * before the move day (scores run at 02:00 ET, so a change on day D first shows in D+1's score).
 */
export function changesBefore(markers, move) {
  return (Array.isArray(markers) ? markers : []).filter((m) => m.day >= move.prevDay && m.day < move.day);
}

/** Chart model for a window: { start, end, score, units, markers, moves, empty }. */
export function chartModel(data, platform, winKey, now = new Date()) {
  const end = etDay(now);
  const ws = windowStart(winKey, now);
  const score = scoreSeries(data?.history, platform, ws);
  const markers = groupMarkers(data?.changes, ws);
  const allMarkers = groupMarkers(data?.changes, null, Infinity);
  const moves = scoreMoves(data?.history, platform, etDay, ws).map((m) => ({ ...m, changes: changesBefore(allMarkers, m) }));
  let start = ws;
  if (!start) {
    const firsts = [score[0]?.day, markers[0]?.day].filter(Boolean).sort();
    start = firsts[0] || addDays(end, -29);
  }
  const units = unitsSeries(data?.lines, start, end);
  return { start, end, score, units, markers, moves, empty: !score.length && !units.length && !markers.length };
}

/** Load history, units and change rows for one SKU. Each source fails soft (its line is just omitted). */
export async function loadChartData(sb, sku) {
  const soft = (p) => p.then((r) => (r && !r.error ? r.data || [] : null), () => null);
  const [history, lines, changes] = await Promise.all([
    soft(sb.from("brain_sku_score_history").select("platform, score_date, score, state, subscores, why, coefficients_version").eq("sku", sku)
      .order("score_date", { ascending: true }).limit(3000)),
    soft(sb.from("line_items_raw").select("quantity, order_date").eq("product_id", sku)
      .order("order_date", { ascending: false }).limit(3000)),
    soft(sb.from("v_brain_activity").select(ACT_COLS).eq("sku", sku).in("kind", CHANGE_KINDS)
      .eq("is_noise", false).not("is_test", "is", true).order("ts", { ascending: false }).limit(300)),
  ]);
  return {
    sku,
    history: history || [],
    lines: lines || [],
    changes: changes || [],
    failed: history == null && lines == null && changes == null,
  };
}
