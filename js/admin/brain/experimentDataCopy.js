
/**
 * Plan 67 (brain/67-data-based-experiment-stops phase 4, old 10): plain-English experiment copy.
 * Pure: no DOM, no network. Used by the Performance expand (performanceExpand.js) and the
 * Activity copy (activityCopy.js). Rules: docs/plans/brain/67-data-based-experiment-stops/RULES.md.
 *
 * Active v2 row:  "23 of 40 clicks · day 9 (min 7, cap 30)"
 * Closed v2 row:  "CTR 1.1% → 1.6% on 4,200 impressions, similar listings flat, +45%, kept"
 */

const MIN_DAYS = 7;
const CAP_DAYS = 30;
const METRIC_WORDS = { clicks: "clicks", views: "views", impression_days: "days of impressions" };

const num = (v) => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const obj = (v) => {
  if (v && typeof v === "object") return v;
  if (typeof v === "string" && v.trim().startsWith("{")) { try { return JSON.parse(v); } catch { return null; } }
  return null;
};
const fmtNum = (n) => {
  const r = Math.round(n * 10) / 10;
  return Number.isInteger(r) ? r.toLocaleString("en-US") : r.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
};
const pct = (v, digits = 1) => (v * 100).toFixed(digits) + "%";
const signedPct = (v) => (v > 0 ? "+" : v < 0 ? "\u2212" : "") + Math.abs(v * 100).toFixed(1).replace(/\.0$/, "") + "%";

function daysIn(x, nowMs) {
  const d = num(x?.days_in);
  if (d !== null) return Math.max(0, Math.floor(d));
  const s = Date.parse(String(x?.started_at ?? ""));
  if (!Number.isFinite(s)) return null;
  return Math.max(0, Math.floor(((nowMs ?? Date.now()) - s) / 86400000));
}

function capDays(x) {
  const s = Date.parse(String(x?.started_at ?? ""));
  const c = Date.parse(String(x?.cap_ends_at ?? ""));
  if (Number.isFinite(s) && Number.isFinite(c)) return Math.round((c - s) / 86400000);
  return CAP_DAYS;
}

function minDays(x) {
  const s = Date.parse(String(x?.started_at ?? ""));
  const m = Date.parse(String(x?.min_ends_at ?? ""));
  if (Number.isFinite(s) && Number.isFinite(m)) return Math.round((m - s) / 86400000);
  return MIN_DAYS;
}

/** True for rows under the plan 67 data-stop rules. */
export function isV2(x) {
  return num(x?.rules_version) === 2;
}

/**
 * Active row progress, e.g. "23 of 40 clicks · day 9 (min 7, cap 30)".
 * Returns "" for v1 rows or proposed rows so callers keep their old text.
 */
export function activeProgressLine(x, nowMs) {
  if (!x || !isV2(x) || String(x.status || "").toLowerCase() === "proposed") return "";
  const metric = String(x.stop_metric || "");
  const word = METRIC_WORDS[metric] || metric.replace(/_/g, " ") || "data";
  const prog = num(x.sample_progress);
  const target = num(x.sample_target);
  const day = daysIn(x, nowMs);
  const progTxt = (prog === null ? "0" : fmtNum(prog)) + " of " + (target === null ? "?" : fmtNum(target)) + " " + word;
  const dayTxt = day === null ? "" : "day " + day + " (min " + minDays(x) + ", cap " + capDays(x) + ")";
  const cmp = obj(x.comparison);
  const grace = x.settlement_grace_until ? "waiting for orders to settle" : "";
  return [progTxt, dayTxt, grace, cmp && cmp.thin_baseline ? "thin baseline" : ""].filter(Boolean).join(" \u00b7 ");
}

const VERDICT = {
  target_keep: "kept",
  neutral_keep: "no clear change, kept (not a winner)",
  neutral_revert: "no clear change, restored the previous value",
  not_enough_traffic: "not enough traffic by the 30-day cap, left as is",
  early_harm_stop: "stopped early for harm, restored",
  window_harm: "harm, restored",
  contaminated: "another change landed during the test, not judged",
};

function metricText(step, metric, before, after) {
  if (before === null && after === null) return "";
  const f = (v) => {
    if (v === null) return "?";
    if (metric === "ctr" || step === "click") return pct(v);
    if (metric === "sales_per_view" || step === "conversion") return pct(v, 2);
    if (metric === "profit_per_impression" || step === "money") return "$" + (v / 100).toFixed(4);
    return fmtNum(v) + "/day";
  };
  const name = step === "click" ? "CTR" : step === "conversion" ? "sales per view" : step === "money" ? "profit per impression" : "impressions";
  return name + " " + f(before) + " \u2192 " + f(after);
}

function dataText(step, x, cmp) {
  const prog = num(x?.sample_progress);
  if (prog === null) return "";
  if (step === "conversion") return "on " + fmtNum(prog) + " views";
  if (step === "visibility") return "over " + fmtNum(prog) + " days of impressions";
  const after = obj(cmp?.after_totals);
  const imp = after ? num(after.impressions) : null;
  return "on " + fmtNum(prog) + " clicks" + (imp !== null ? " (" + fmtNum(imp) + " impressions)" : "");
}

function comparisonText(cmp) {
  if (!cmp) return "";
  if (cmp.no_comparison_group === true) return "no comparison group";
  const gr = num(cmp.group_ratio);
  if (gr === null) return "";
  const change = gr - 1;
  if (Math.abs(change) < 0.02) return "similar listings flat";
  return "similar listings " + signedPct(change);
}

/**
 * Closed row plain-language line: metric before → after, data amount, comparison note,
 * adjusted lift, verdict. v1 rows (no v2 reason / rules_version) return "".
 */
export function closedResultLine(x) {
  if (!x) return "";
  const reason = String(x.closed_reason || "").toLowerCase();
  const verdict = VERDICT[reason];
  if (!verdict) return "";
  const cmp = obj(x.comparison) || {};
  const step = String(x.funnel_step || "");
  const parts = [];
  if (reason !== "not_enough_traffic" && reason !== "contaminated") {
    const m = metricText(step, String(cmp.judged_metric || ""), num(cmp.listing_before), num(cmp.listing_after));
    if (m) parts.push(m);
  }
  const d = dataText(step, x, cmp);
  if (d) parts.push(d);
  if (reason !== "not_enough_traffic") {
    const c = comparisonText(cmp);
    if (c) parts.push(c);
    const lift = num(cmp.adjusted_lift);
    parts.push(lift === null ? "lift not measurable" : signedPct(lift));
  }
  if (cmp.thin_baseline === true) parts.push("thin baseline");
  parts.push(verdict);
  // "CTR 1.1% → 1.6% on 4,200 impressions, ..." : the data amount follows the metric with a space.
  let out = "";
  parts.forEach((p, i) => { out += i === 0 ? p : (/^on |^over /.test(p) && i === 1 ? " " : ", ") + p; });
  return out;
}

/** Hold reason in plain words; "" when not a plan 67 hold. */
export function holdReasonText(reason) {
  return String(reason || "").toLowerCase() === "visibility_first"
    ? "on hold: visibility first (too little traffic to judge a test within 30 days)"
    : "";
}

/** Hold reason carried by an Activity row (decision policy flags are not in v_brain_activity, so text is checked too). */
export function activityHoldReason(row) {
  if (!row) return "";
  const b = obj(row.before_data) || {};
  const a = obj(row.after_data) || {};
  const flags = obj(b.policy_flags) || obj(a.policy_flags) || {};
  const direct = b.hold_reason || a.hold_reason || flags.hold_reason || flags.refused || "";
  if (holdReasonText(direct)) return holdReasonText(direct);
  const txt = [row.title_raw, row.detail_raw, row.rationale].map((v) => String(v || "")).join(" ");
  if (/visibility[_ ]first/i.test(txt) && /held|hold|refus|start gate/i.test(txt)) return holdReasonText("visibility_first");
  return "";
}

/** Experiment copy for an Activity row (kind experiment, or a visibility_first hold), else "". */
export function activityExperimentLine(row, exp) {
  if (!row) return "";
  const hold = activityHoldReason(row);
  if (hold) return hold;
  if (String(row.kind || "") !== "experiment") return "";
  const x = exp || row;
  const status = String(row.status || x.status || "").toLowerCase();
  if (status === "active") return activeProgressLine({ ...x, status: "active" });
  const closed = closedResultLine({ ...x, closed_reason: x.closed_reason || row.rationale });
  return closed;
}
