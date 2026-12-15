/**
 * Brain eBay visibility section (brain/61-ebay-visibility-triage phase 4).
 * Mounts inside the existing Tools tab of pages/admin/brain.html at [data-visibility-mount].
 * Read-only: v_brain_visibility_triage (30d funnel, cohort, lost clicks) joined with open
 * brain_visibility_findings rows (cause, owner, rank probe position). One column, phone-first.
 * No Fix button, no listing write, no pulse call. Fails soft when the view is not applied yet.
 */

import { escHtml, getSb, isMissingRelation } from "./client.js";

const MOUNT_SEL = "[data-visibility-mount]";
const VIEW = "v_brain_visibility_triage";
const FINDINGS = "brain_visibility_findings";
const MAX_ROWS = 25;
const CARD = "rounded-xl border border-gray-200 p-3";
const OWNER_TEXT = { "49": "Plan 49 text", "51": "Plan 51 photo", "54": "Plan 54 price", "61": "Plan 61 (category/specifics)", "48": "Plan 48 stock", none: "No owner" };
const CAUSE_TEXT = { category: "Category", aspects: "Item specifics", title_front: "Title front", price: "Price", photo: "Photos", policy: "Policy", stock: "Stock", other: "Other" };
const BLOCKED_TEXT = { backorder: "Backorder / KK site only: never touched", frozen_coin: "Frozen coin: never touched" };

function num(v) {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function normSku(s) {
  return String(s || "").trim().toUpperCase().replace(/_/g, "-");
}

/** Ratio to "0.39%"; null stays a dash. Pure. */
export function pct(r) {
  const n = num(r);
  return n === null ? "-" : (n * 100).toFixed(2) + "%";
}

/** Cents to "$12.34"; null stays a dash. Pure. */
export function money(cents) {
  const n = num(cents);
  return n === null ? "-" : "$" + (n / 100).toFixed(2);
}

/** Funnel totals plus cohort A/B split. Pure. */
export function summarize(rows) {
  const t = { listings: 0, impressions: 0, views: 0, units: 0, lost: 0, A: { n: 0, imp: 0, views: 0 }, B: { n: 0, imp: 0, views: 0 }, days: null, windowOk: null };
  for (const r of rows || []) {
    t.listings++;
    const imp = num(r.impressions_30d) ?? 0;
    const v = num(r.views_30d) ?? 0;
    t.impressions += imp;
    t.views += v;
    t.units += num(r.units_30d) ?? 0;
    if (!r.blocked) t.lost += num(r.lost_clicks) ?? 0;
    const c = t[r.cohort];
    if (c && (r.cohort === "A" || r.cohort === "B")) { c.n++; c.imp += imp; c.views += v; }
    if (t.days === null && num(r.traffic_days) !== null) { t.days = num(r.traffic_days); t.windowOk = !!r.window_ok; }
  }
  t.ctr = t.impressions > 0 ? t.views / t.impressions : null;
  return t;
}

/** Open findings grouped by SKU, biggest lost clicks first. Pure. */
export function groupFindings(findings) {
  const by = new Map();
  for (const f of findings || []) {
    const k = normSku(f.sku);
    if (!by.has(k)) by.set(k, []);
    by.get(k).push(f);
  }
  for (const list of by.values()) list.sort((a, b) => (num(b.lost_clicks) ?? 0) - (num(a.lost_clicks) ?? 0));
  return by;
}

/** Queue: unblocked rows by rank_lost (then lost clicks), blocked rows last. Pure. */
export function sortQueue(rows) {
  return [...(rows || [])].sort((a, b) => {
    if (!!a.blocked !== !!b.blocked) return a.blocked ? 1 : -1;
    const ra = num(a.rank_lost), rb = num(b.rank_lost);
    if (ra !== null && rb !== null && ra !== rb) return ra - rb;
    return (num(b.lost_clicks) ?? 0) - (num(a.lost_clicks) ?? 0) || (num(b.impressions_30d) ?? 0) - (num(a.impressions_30d) ?? 0);
  });
}

function stat(label, value, note = "") {
  return '<div class="' + CARD + '"><p class="text-xs font-bold uppercase tracking-wider text-gray-500">' + escHtml(label) +
    '</p><p class="text-lg font-black">' + escHtml(value) + "</p>" +
    (note ? '<p class="text-xs text-gray-500">' + escHtml(note) + "</p>" : "") + "</div>";
}

function causeLine(f) {
  const pos = num(f.rank_position);
  return '<p class="text-xs"><span class="font-bold">' + escHtml(CAUSE_TEXT[f.cause] || f.cause || "-") + "</span> -> " +
    escHtml(OWNER_TEXT[f.owner] || f.owner || "-") + escHtml(pos === null ? "" : " | search pos " + pos) +
    (f.evidence ? '<br><span class="text-gray-600">' + escHtml(String(f.evidence).slice(0, 160)) + "</span>" : "") + "</p>";
}

function rowHtml(r, found) {
  const rank = num(r.rank_lost);
  const pos = found.map((f) => num(f.rank_position)).find((p) => p !== null) ?? null;
  const head = (rank === null ? "" : "#" + rank + " ") + (r.sku || "-");
  return '<li class="' + CARD + ' break-words">' +
    '<p class="text-sm font-black">' + escHtml(head) + (r.cohort ? ' <span class="text-xs font-bold text-gray-500">cohort ' + escHtml(r.cohort) + "</span>" : "") +
    (r.product_name ? '<br><span class="text-xs font-normal text-gray-600">' + escHtml(r.product_name) + "</span>" : "") + "</p>" +
    '<p class="text-xs text-gray-600">' + escHtml((num(r.impressions_30d) ?? 0) + " imp | " + (num(r.views_30d) ?? 0) + " views | " + pct(r.ctr_30d) +
      " | " + (num(r.units_30d) ?? 0) + " sold | " + money(r.price_cents)) + "</p>" +
    '<p class="text-xs"><span class="font-bold">Lost clicks:</span> ' + escHtml(String(num(r.lost_clicks) ?? 0)) +
      ' | <span class="font-bold">Search pos:</span> ' + escHtml(pos === null ? "not probed" : String(pos)) + "</p>" +
    (r.blocked ? '<p class="text-xs text-gray-700">' + escHtml(BLOCKED_TEXT[r.blocked_reason] || "Blocked") + "</p>"
      : found.length ? found.map(causeLine).join("") : '<p class="text-xs text-gray-500">No cause recorded yet.</p>') +
    "</li>";
}

function cohortStat(label, c) {
  return stat(label, c.n + " listings", c.imp + " imp, " + c.views + " views, " + pct(c.imp > 0 ? c.views / c.imp : null) + " click-through");
}

/** Full section HTML. Pure apart from escHtml. */
export function renderVisibility(rows, findings) {
  if (!rows || !rows.length) return '<p class="text-xs text-gray-500">No eBay traffic rows yet.</p>';
  const t = summarize(rows);
  const by = groupFindings(findings);
  const list = sortQueue(rows).slice(0, MAX_ROWS);
  const windowNote = t.days === null ? "" : "Window: " + t.days + " traffic day(s)" + (t.windowOk ? "." : " (under 7, read with care).");
  return [
    stat("Funnel (30d)", t.impressions + " imp -> " + t.views + " views -> " + t.units + " sold",
      pct(t.ctr) + " click-through across " + t.listings + " listable listings. " + windowNote),
    stat("Lost clicks", String(Math.round(t.lost)), "Vs our best-quartile click-through."),
    cohortStat("Cohort A (>= 500 imp): seen, not clicked", t.A),
    cohortStat("Cohort B (< 50 imp): not seen", t.B),
    '<p class="text-xs text-gray-500">Read-only queue. Fixes run through the owning plan; nothing changes from this screen.</p>',
    '<ul class="flex flex-col gap-2">' + list.map((r) => rowHtml(r, by.get(normSku(r.sku)) || [])).join("") + "</ul>",
  ].join("");
}

async function init() {
  const root = document.querySelector(MOUNT_SEL);
  if (!root) return;
  root.innerHTML = '<div class="flex flex-col gap-2 max-w-full" data-visibility-body><p class="text-xs text-gray-500">Loading visibility...</p></div>';
  const body = root.querySelector("[data-visibility-body]");
  try {
    const sb = getSb();
    const [view, find] = await Promise.all([
      sb.from(VIEW).select("*").limit(500),
      sb.from(FINDINGS).select("sku,cause,owner,status,lost_clicks,rank_position,evidence").in("status", ["open", "handed_off"]).limit(1000),
    ]);
    if (view.error) {
      body.innerHTML = '<p class="text-xs text-gray-500">' + (isMissingRelation(view.error) ? "Visibility view is not applied yet." : "Visibility unavailable.") + "</p>";
      return;
    }
    if (find.error) console.debug("[brain] visibility findings unavailable:", find.error);
    body.innerHTML = renderVisibility(view.data || [], find.error ? [] : find.data || []);
  } catch (err) {
    console.debug("[brain] visibility unavailable:", err);
    body.innerHTML = '<p class="text-xs text-gray-500">Visibility unavailable.</p>';
  }
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
}
