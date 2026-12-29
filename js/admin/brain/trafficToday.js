/**
 * Brain Traffic tab: current Eastern-day eBay traffic.
 * The server allows one eBay refresh per 15 minutes across all admin tabs and the schedule.
 */
import { escHtml, easternDateKey } from "./client.js";
import { RANGES, rollupWindow } from "./trafficModel.js?v=20261228refresh";

export const TODAY_TABLE = "brain_ebay_traffic_today";

export function mergeTrafficDays(completed, snapshots) {
  const base = Array.isArray(completed) ? completed : [];
  const completedDays = new Set(base.map((r) => String(r.metric_date)));
  const out = [...base];
  for (const s of snapshots || []) {
    if (!s || !Array.isArray(s.rows) || completedDays.has(String(s.metric_date))) continue;
    for (const r of s.rows) {
      if (String(r.metric_date) === String(s.metric_date)) out.push(r);
    }
  }
  return out;
}

export function buildTrafficRolls(site, completed, snapshots, today = easternDateKey()) {
  const ebay = mergeTrafficDays(completed, snapshots);
  const rolls = {};
  for (const r of RANGES) rolls[r.key] = rollupWindow(site, ebay, r.days, today);
  // Restrict Today to the exact Eastern day.
  const siteToday = (site || []).filter((r) => String(r.metric_date) === today);
  const ebayToday = ebay.filter((r) => String(r.metric_date) === today);
  let fallbackDate = null;
  if (!ebayToday.length) {
    for (const r of ebay) {
      const d = String(r.metric_date || "");
      if (d && d < today && (!fallbackDate || d > fallbackDate)) fallbackDate = d;
    }
  }
  const shown = fallbackDate
    ? ebay.filter((r) => String(r.metric_date) === fallbackDate).map((r) => ({ ...r, metric_date: today }))
    : ebayToday;
  rolls["1"] = rollupWindow(siteToday, shown, 1, today);
  return { rolls, fallbackDate, today };
}

export function formatEt(value) {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
  }).format(d) + " ET";
}

export function todayStatusText(snapshots, fallbackDate, today, refreshing = false, failed = false) {
  if (refreshing) return "Refreshing today's eBay traffic...";
  const snap = (snapshots || []).find((s) => String(s.metric_date) === today);
  const parts = [];
  if (fallbackDate) {
    parts.push("eBay has no data for today yet. Showing eBay data for " + fallbackDate + ". Site traffic is for today.");
  } else if (!snap || !snap.fetched_at) {
    parts.push("eBay has no data for today yet.");
  } else {
    parts.push("Today (" + today + ", ET): eBay traffic so far.");
  }
  if (snap?.fetched_at) {
    parts.push("Last updated " + formatEt(snap.fetched_at) + ".");
  } else if (fallbackDate) {
    parts.push("eBay data through " + fallbackDate + ".");
  } else {
    parts.push("Not updated yet.");
  }
  if (failed || snap?.status === "error") {
    parts.push("The latest refresh failed; showing the last saved data.");
  } else if (snap?.status === "pending") {
    parts.push("A refresh is in progress.");
  }
  parts.push("Click Today to refresh (at most every 15 minutes).");
  return parts.join(" ");
}

export async function requestTodayRefresh(sb) {
  try {
    const { data, error } = await sb.functions.invoke("brain-traffic-today", { body: {} });
    if (error) {
      let body = null;
      try { body = await error.context?.json(); } catch { /* use generic failure */ }
      return { ok: false, snapshot: body?.snapshot || null, message: error.message || "Refresh failed" };
    }
    return { ok: Boolean(data?.ok), snapshot: data?.snapshot || null, skipped: Boolean(data?.skipped) };
  } catch (e) {
    return { ok: false, snapshot: null, message: e instanceof Error ? e.message : String(e) };
  }
}

export function statusHtml(text) {
  return '<p data-traffic-today-status class="mb-2 text-xs text-gray-600" role="status" aria-live="polite" hidden>' +
    escHtml(text) + "</p>";
}
