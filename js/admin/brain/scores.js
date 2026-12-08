/**
 * Brain Scores tab (brain/10-brain-page phase 6).
 * Reads v_brain_sku_scores_heat (Plan 06). Read-only: shows scores, never computes them,
 * and renders zero marketplace act buttons. Excluded channels are labeled, not actionable.
 */

import { getSb, escHtml, isMissingRelation } from "./client.js";
import { renderEmpty } from "./empty.js";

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
          (drag ? '<div class="mt-0.5 break-words opacity-90">drag: ' + escHtml(drag) + "</div>" : "")) +
    "</div>"
  );
}

function rowHtml(r) {
  const overallExcluded = r.overall_state === "excluded";
  return (
    '<li class="rounded-xl border border-gray-200 bg-white p-3">' +
      '<div class="flex flex-wrap items-center gap-2">' +
        '<span class="font-mono text-sm font-bold text-gray-900">' + escHtml(r.sku || "-") + "</span>" +
        (r.ebay_status ? badge("eBay: " + r.ebay_status, "bg-blue-100 text-blue-800") : "") +
        (r.is_virtual_bundle ? badge("bundle", "bg-purple-100 text-purple-800") : "") +
        (overallExcluded ? badge("excluded", "bg-gray-200 text-gray-700") : "") +
      "</div>" +
      (r.product_name ? '<p class="mt-1 text-sm text-gray-700 break-words">' + escHtml(r.product_name) + "</p>" : "") +
      (overallExcluded && r.overall_excluded_reason
        ? '<p class="mt-1 text-xs text-gray-500">Excluded: ' + escHtml(r.overall_excluded_reason) + "</p>"
        : "") +
      '<div class="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">' +
        CHANNELS.map((c) => channelCell(r, c)).join("") +
      "</div>" +
      '<p class="mt-2 text-xs text-gray-400">Computed ' + escHtml(fmtDate(r.computed_at)) +
        (r.coefficients_version ? " &middot; coeff " + escHtml(r.coefficients_version) : "") +
      "</p>" +
    "</li>"
  );
}

export async function mount(panel) {
  if (!panel) return;
  panel.innerHTML = '<p class="text-sm text-gray-500">Loading scores...</p>';
  const sb = getSb();
  const { data, error } = await sb
    .from(VIEW)
    .select(COLUMNS)
    .order("overall_score", { ascending: true, nullsFirst: false })
    .limit(500);

  if (error) {
    // Runtime degrade: view missing -> Waits on plan 06, even if phase 1 saw it live.
    if (isMissingRelation(error)) {
      renderEmpty(panel, { waitsOnPlan: 6 });
      return;
    }
    console.error("[brain] scores load failed", error);
    renderEmpty(panel, { title: "Scores could not load.", detail: error.message || "Refresh to retry." });
    return;
  }

  const rows = Array.isArray(data) ? data : [];
  if (!rows.length) {
    renderEmpty(panel, { title: "No scores yet", detail: "Scores appear after the next scoring run." });
    return;
  }

  const excludedCount = rows.filter((r) => r.overall_state === "excluded").length;
  panel.innerHTML =
    '<p class="mb-2 text-xs text-gray-500">' + escHtml(String(rows.length)) +
      " SKU" + (rows.length === 1 ? "" : "s") + ", weakest first" +
      (excludedCount ? " &middot; " + escHtml(String(excludedCount)) + " excluded" : "") +
      ". Read-only here.</p>" +
    '<ul class="space-y-2">' + rows.map(rowHtml).join("") + "</ul>";
}
