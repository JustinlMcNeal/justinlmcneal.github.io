/**
 * KK Brain Activity — choice chrome (plan brain/63-activity-choices phase 2).
 * Pure HTML builders, no network, no DOM reads:
 *   - bucket filter pills (All / Needs me / Happened / Blocked / Notes) from activityBucket.js
 *   - Needs-me facts line: why, before → after, expected profit change, undo
 *   - Fix / Leave off for true holds (never Approve on a hold)
 *   - same-lever batch checkbox + batch bar (disabled on mixed levers)
 * Writes still go through activity.js approve/deny (bell brain-safe-act preview/confirm + dismiss).
 */

import { BUCKETS, BUCKET_LABELS, activityBucket } from "./activityBucket.js";
import { beforeAfterLines } from "./activityCopy.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[c]));
const obj = (v) => {
  if (v && typeof v === "object" && !Array.isArray(v)) return v;
  if (typeof v !== "string" || !/^\s*\{/.test(v)) return {};
  try { const o = JSON.parse(v); return o && typeof o === "object" ? o : {}; } catch { return {}; }
};
const clip = (s, n) => { const t = String(s ?? "").replace(/\s+/g, " ").trim(); return t.length > n ? t.slice(0, n - 1) + "…" : t; };
const has = (v) => v !== undefined && v !== null && v !== "";
const num = (v) => (has(v) && Number.isFinite(Number(v)) ? Number(v) : null);
const usd = (d) => (d < 0 ? "-" : "") + "$" + Math.abs(d).toFixed(2);

export const PILL = "inline-flex min-h-[44px] items-center gap-1 rounded-full border px-3 text-xs font-bold active:opacity-80";
const BTN = "inline-flex min-h-[44px] min-w-[88px] items-center justify-center rounded-lg px-3 text-sm font-bold active:opacity-80 disabled:opacity-50";

/** Loaded-row counts per bucket (plus all). */
export function bucketCounts(rows) {
  const c = { all: 0, needs_me: 0, happened: 0, blocked: 0, notes: 0 };
  for (const r of rows || []) { c.all++; const b = activityBucket(r); c[b] = (c[b] || 0) + 1; }
  return c;
}

/** Bucket filter pills. cur = "" | bucket. */
export function bucketPillsHtml(cur, counts) {
  const sel = cur || "all";
  const items = [["all", "All"]].concat(BUCKETS.map((b) => [b, BUCKET_LABELS[b]]));
  return '<div class="mb-2" data-activity-buckets><div class="flex flex-wrap gap-1.5" role="group" aria-label="Show">' +
    items.map(([k, label]) => {
      const on = sel === k;
      return '<button type="button" data-activity-bucket="' + esc(k) + '" aria-pressed="' + on + '" class="' + PILL + " " +
        (on ? "border-black bg-black text-white" : "border-gray-300 bg-white text-gray-800") + '">' + esc(label) +
        (counts ? ' <span class="opacity-70">' + esc(counts[k] || 0) + "</span>" : "") + "</button>";
    }).join("") + "</div>" +
    (counts ? '<p class="mt-1 text-[11px] text-gray-500">Counts are for the rows loaded so far.</p>' : "") + "</div>";
}

function fmtVal(v) {
  if (v && typeof v === "object") {
    if (has(v.price_cents)) return usd(Number(v.price_cents) / 100);
    if (has(v.ad_pct)) return v.ad_pct + "% ad rate";
    if (has(v.qty)) return "qty " + v.qty;
    return clip(Object.entries(v).filter(([, x]) => x === null || typeof x !== "object").map(([k, x]) => k.replace(/_/g, " ") + " " + x).join(", "), 80);
  }
  return clip(v, 80);
}

/** "old → new" from the bell payload / decision before_data, else the first diff lines. */
export function beforeAfterText(row, p) {
  const src = p || {};
  const pick = (ks) => { for (const k of ks) if (has(src[k])) return src[k]; return undefined; };
  const bv = pick(["before", "current", "before_text", "current_value", "current_price"]);
  const av = pick(["after", "target", "after_text", "proposed", "proposed_value", "proposed_price"]);
  if (bv !== undefined && av !== undefined) return fmtVal(bv) + " → " + fmtVal(av);
  if (av !== undefined) return "→ " + fmtVal(av);
  const { mode, lines } = beforeAfterLines(row || {});
  return mode === "diff" && lines.length ? clip(lines.slice(0, 2).join("; "), 160) : "";
}

const dollars = (src, base) => {
  const c = num(src[base + "_cents"]);
  if (c !== null) return c / 100;
  return num(src[base]);
};

/** "Expected profit change +$1.20 ($0.80 → $2.00)" when the payload carries it, else "". */
export function profitText(src) {
  const s = src || {};
  let delta = dollars(s, "expected_profit_delta");
  if (delta === null) delta = dollars(s, "profit_delta");
  const cur = dollars(s, "current_profit");
  const exp = dollars(s, "expected_profit");
  if (delta === null && cur !== null && exp !== null) delta = exp - cur;
  if (delta === null) return exp !== null ? "Expected profit " + usd(exp) : "";
  return "Expected profit change " + (delta >= 0 ? "+" : "-") + "$" + Math.abs(delta).toFixed(2) +
    (cur !== null && exp !== null ? " (" + usd(cur) + " → " + usd(exp) + ")" : "");
}

/** Undo line. Uses the payload's own undo text; otherwise says there is no automatic undo. */
export function undoText(src, hasBefore) {
  const s = src || {};
  const u = s.undo || s.undo_hint || s.undo_text;
  if (typeof u === "string" && u.trim()) return clip(u, 140);
  return hasBefore ? "No automatic undo (old value shown above)" : "No automatic undo";
}

/** Needs-me facts: why, before → after, expected profit change, undo. */
export function choiceFactsHtml(row, notif) {
  const src = Object.assign({}, obj(row?.before_data), obj(notif?.payload));
  const why = clip(row?.rationale || src.why || src.reason || "", 160);
  const ba = beforeAfterText(row, src);
  const items = [
    why ? ["Why", why] : null,
    ba ? ["Change", ba] : null,
    profitText(src) ? ["Profit", profitText(src)] : null,
    ["Undo", undoText(src, Boolean(ba) && !ba.startsWith("→"))],
  ].filter(Boolean);
  return '<ul class="mt-1.5 space-y-0.5 rounded bg-amber-50 p-2 text-xs text-gray-800" data-activity-facts>' +
    items.map(([k, v]) => '<li class="break-words"><b>' + esc(k) + ":</b> " + esc(v) + "</li>").join("") + "</ul>";
}

/** Lever key for same-lever batching. */
export function batchLever(row, notif) {
  const p = obj(notif?.payload);
  return String(row?.lever || p.lever || notif?.theme || "").toLowerCase();
}

/** Batch checkbox shown inside a choice strip. */
export function batchBoxHtml(nid, lever, checked) {
  return '<label class="inline-flex min-h-[44px] items-center gap-1.5 text-xs font-semibold text-gray-700">' +
    '<input type="checkbox" class="h-5 w-5" data-act-batch="' + esc(nid) + '" data-lever="' + esc(lever) + '"' + (checked ? " checked" : "") + "> Batch</label>";
}

/** { ok, lever, count, reason } for the selected [{ nid, lever }]. ok only when every lever matches. */
export function batchState(sel) {
  const list = Array.isArray(sel) ? sel : [];
  const levers = [...new Set(list.map((s) => s.lever || ""))];
  if (!list.length) return { ok: false, lever: "", count: 0, reason: "" };
  if (levers.length > 1) return { ok: false, lever: "", count: list.length, reason: "Mixed levers (" + levers.join(", ") + "). Batch only works on one lever." };
  if (!levers[0]) return { ok: false, lever: "", count: list.length, reason: "No lever on these rows, approve them one by one." };
  return { ok: true, lever: levers[0], count: list.length, reason: "" };
}

/** Sticky batch bar; empty when nothing is selected. busy disables buttons. */
export function batchBarHtml(sel, busy, msg) {
  const st = batchState(sel);
  if (!st.count && !msg) return '<div data-activity-batchbar></div>';
  const dis = !st.ok || busy ? " disabled" : "";
  return '<div data-activity-batchbar class="sticky top-0 z-10 mb-2 flex flex-wrap items-center gap-2 rounded-xl border border-gray-300 bg-white p-2 shadow-sm">' +
    (st.count ? '<p class="text-xs font-bold text-gray-800">' + esc(st.count) + " selected" + (st.ok ? " · " + esc(st.lever) : "") + "</p>" +
      '<button type="button" data-act-batch-approve class="' + BTN + ' bg-black text-white"' + dis + ">Approve " + esc(st.count) + "</button>" +
      '<button type="button" data-act-batch-deny class="' + BTN + ' border border-gray-300 bg-white text-gray-800"' + dis + ">Deny " + esc(st.count) + "</button>" +
      '<button type="button" data-act-batch-clear class="' + BTN + ' text-gray-600"' + (busy ? " disabled" : "") + ">Clear</button>" : "") +
    (st.reason ? '<p class="w-full text-xs text-amber-800">' + esc(st.reason) + "</p>" : "") +
    (msg ? '<p class="w-full text-xs text-gray-700 break-words">' + esc(msg) + "</p>" : "") + "</div>";
}

/** Fix / Leave off for a true hold. { nid, sku } or null. Leave off needs an open bell row. */
export function holdChoice(row, notif) {
  if (!row || activityBucket(row) !== "blocked") return null;
  if (notif && (notif.dismissed_at || notif.acted_at)) return null;
  return { nid: notif && notif.id != null ? String(notif.id) : "", sku: String(row.sku || "") };
}

export function holdChoiceHtml(hc, cs) {
  if (!hc) return "";
  const st = cs || { phase: "idle" };
  const done = st.phase === "done", busy = st.phase === "loading";
  const msgCls = st.phase === "error" ? "text-red-700" : done ? "text-emerald-700" : "text-gray-700";
  return '<div class="mt-2 flex flex-wrap items-center gap-2"' + (hc.nid ? ' data-activity-choice="' + esc(hc.nid) + '"' : "") + ">" +
    (done ? "" :
      '<a href="/pages/admin/products.html" target="_blank" rel="noopener" data-activity-fix class="' + BTN + ' bg-black text-white" title="Fix the missing piece' + (hc.sku ? " for " + esc(hc.sku) : "") + ' in Products">Fix</a>' +
      (hc.nid ? '<button type="button" data-act-leave="' + esc(hc.nid) + '" class="' + BTN + ' border border-gray-300 bg-white text-gray-800"' + (busy ? " disabled" : "") + ">Leave off</button>" : "")) +
    (st.msg ? '<p class="w-full text-xs ' + msgCls + ' break-words">' + esc(st.msg) + "</p>" : "") + "</div>";
}

/* ── Filter form controls (moved from activity.js, plan 63 phase 2) ── */

function opt(value, label, cur) {
  return '<option value="' + esc(value) + '"' + (String(cur) === String(value) ? " selected" : "") + ">" + esc(label) + "</option>";
}

export function selectHtml(name, label, values, cur, labels = {}) {
  return '<label class="flex min-w-0 flex-col text-[11px] font-bold uppercase text-gray-500">' + esc(label) +
    '<select data-filter="' + name + '" class="mt-0.5 w-full rounded border border-gray-300 bg-white px-1.5 py-1 text-xs font-normal normal-case text-gray-900">' +
    opt("", "All", cur) + values.map((v) => opt(v, labels[v] || v, cur)).join("") + "</select></label>";
}

export function checkHtml(name, label, on) {
  return '<label class="inline-flex items-center gap-1.5 text-xs text-gray-700">' +
    '<input type="checkbox" data-filter="' + name + '"' + (on ? " checked" : "") + "> " + esc(label) + "</label>";
}
