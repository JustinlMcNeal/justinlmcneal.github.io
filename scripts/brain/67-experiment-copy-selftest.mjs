#!/usr/bin/env node
// Plan 67 phase 4 (old 10): Brain page experiment copy selftest.
// Run: node scripts/brain/67-experiment-copy-selftest.mjs
import { fileURLToPath, pathToFileURL } from "node:url";
import { join } from "node:path";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const C = await import(pathToFileURL(join(ROOT, "js", "admin", "brain", "experimentDataCopy.js")).href);
const A = await import(pathToFileURL(join(ROOT, "js", "admin", "brain", "activityCopy.js")).href);
// performanceExpand.js imports browser-absolute paths (/js/shared/...), so it is checked as source text below.
const { readFileSync } = await import("node:fs");
const EXPAND_SRC = readFileSync(join(ROOT, "js", "admin", "brain", "performanceExpand.js"), "utf8");

let failed = 0, passed = 0;
function check(name, fn) {
  try { const r = fn(); if (r === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}

const active = {
  rules_version: 2, status: "active", lever: "title", funnel_step: "click", stop_metric: "clicks",
  sample_progress: 23, sample_target: 40, days_in: 9,
  started_at: "2026-12-11T08:00:00Z", min_ends_at: "2026-12-18T08:00:00Z", cap_ends_at: "2027-01-10T08:00:00Z",
};
check("active: 23 of 40 clicks · day 9 (min 7, cap 30)", () => C.activeProgressLine(active) === "23 of 40 clicks \u00b7 day 9 (min 7, cap 30)");
check("active views row uses views", () => C.activeProgressLine({ ...active, stop_metric: "views", sample_progress: 80, sample_target: 200 }).startsWith("80 of 200 views \u00b7 day 9"));
check("active v1 row keeps old text (empty v2 line)", () => C.activeProgressLine({ ...active, rules_version: 1 }) === "");
check("performance expand wires the v2 progress line and keeps v1 text otherwise", () => EXPAND_SRC.includes("activeProgressLine(x)") && EXPAND_SRC.includes('const bits = v2 ? ["active", v2] : [') && EXPAND_SRC.includes('"day " + inDays + " of " + winDays'));
check("performance expand reads all active-view columns (progress fields after migration 20270253)", () => EXPAND_SRC.includes('v_brain_experiments_active").select("*")'));
const base = { rules_version: 2, funnel_step: "click", stop_metric: "clicks", sample_progress: 42, sample_target: 40 };
const cmp = { judged_metric: "ctr", listing_before: 0.011, listing_after: 0.016, group_ratio: 1.0, adjusted_lift: 0.45, no_comparison_group: false };
const closed = {
  target_keep: { ...base, closed_reason: "target_keep", outcome: "keep", comparison: cmp },
  neutral_keep: { ...base, closed_reason: "neutral_keep", outcome: "keep", comparison: { ...cmp, listing_after: 0.0125, adjusted_lift: 0.045 } },
  neutral_revert: { ...base, funnel_step: "money", closed_reason: "neutral_revert", outcome: "revert", comparison: { judged_metric: "profit_per_impression", listing_before: 2, listing_after: 2.3, group_ratio: 1.0, adjusted_lift: 0.15, no_comparison_group: true } },
  not_enough_traffic: { ...base, sample_progress: 21.4, closed_reason: "not_enough_traffic", outcome: "inconclusive", comparison: {} },
};
check("closed target_keep line", () => {
  const l = C.closedResultLine(closed.target_keep);
  console.log("     " + l);
  return l === "CTR 1.1% \u2192 1.6% on 42 clicks, similar listings flat, +45%, kept";
});
check("closed neutral_keep line", () => {
  const l = C.closedResultLine(closed.neutral_keep);
  console.log("     " + l);
  return l.startsWith("CTR 1.1% \u2192 1.3%") && l.endsWith("no clear change, kept (not a winner)");
});
check("closed neutral_revert line (money, no comparison group)", () => {
  const l = C.closedResultLine(closed.neutral_revert);
  console.log("     " + l);
  return l.includes("profit per impression $0.0200 \u2192 $0.0230") && l.includes("no comparison group") && l.includes("+15%") && l.endsWith("no clear change, restored the previous value");
});
check("closed not_enough_traffic line", () => {
  const l = C.closedResultLine(closed.not_enough_traffic);
  console.log("     " + l);
  return l === "on 21.4 clicks, not enough traffic by the 30-day cap, left as is";
});
check("closed thin baseline noted", () => C.closedResultLine({ ...closed.target_keep, comparison: { ...cmp, thin_baseline: true } }).includes("thin baseline"));
check("closed v1 reason returns empty (old copy unchanged)", () => C.closedResultLine({ ...base, closed_reason: "window_keep" }) === "");
check("performance expand lists recent results (closed rows, read-only)", () => EXPAND_SRC.includes("Recent results") && EXPAND_SRC.includes("closedResultLine(x)") && EXPAND_SRC.includes('sb.from("brain_experiments").select("*")'));

const holdRow = { kind: "proposal", status: "dismissed", lever: "title", sku: "KK-0002", title_raw: "Experiment title on KK-0002 held: visibility first", rationale: "plan 67 start gate: projected 56 days to target" };
check("hold: visibility_first shows as a hold reason", () => C.activityHoldReason(holdRow) === "on hold: visibility first (too little traffic to judge a test within 30 days)");
check("hold: policy_flags.hold_reason visibility_first", () => C.activityHoldReason({ kind: "proposal", before_data: { policy_flags: { hold_reason: "visibility_first" } } }).startsWith("on hold: visibility first"));
check("performance expand shows a visibility_first hold on proposal rows", () => EXPAND_SRC.includes("activityHoldReason(p.row)") && EXPAND_SRC.includes("esc(hold67)"));
check("hold: unrelated proposal is not a hold", () => C.activityHoldReason({ kind: "proposal", title_raw: "Change title" }) === "");
check("activity copy shows the hold reason", () => A.describe(holdRow).summary.includes("visibility first"));

for (const [reason, row] of Object.entries(closed)) {
  check("activity closed row " + reason + " shows the result line", () => {
    const r = { kind: "experiment", status: row.outcome === "keep" ? "kept" : row.outcome, lever: "title", sku: "KK-0003", rationale: reason, detail_raw: row.outcome, experiment_data: row };
    return A.describe(r).summary === C.closedResultLine(row);
  });
}
check("activity closed row without enrichment still names the verdict", () => {
  const r = { kind: "experiment", status: "kept", lever: "title", sku: "KK-0003", rationale: "neutral_keep", detail_raw: "keep" };
  return A.describe(r).summary.endsWith("no clear change, kept (not a winner)");
});
check("activity active row with experiment_data shows progress", () => {
  const r = { kind: "experiment", status: "active", lever: "title", sku: "KK-0003", experiment_data: active };
  return A.describe(r).summary === "23 of 40 clicks \u00b7 day 9 (min 7, cap 30)";
});
check("activity non-experiment rows unchanged", () => A.describe({ kind: "notice", title_raw: "Hello", status: "sent" }).summary === "Hello");

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
