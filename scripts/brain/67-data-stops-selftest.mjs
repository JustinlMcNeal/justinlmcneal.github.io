#!/usr/bin/env node
// KK Brain plan 67 data-based experiment stops -- phase 2 (old 4, 5).
// Pure stop/judge rules (brainExperimentStopCore.ts) + loader fixture (brainExperimentStopLoad.ts).
// Run: node scripts/brain/67-data-stops-selftest.mjs
// Imports shared TS via Node type stripping. No network, no eBay, no DB.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SHARED = join(ROOT, "supabase", "functions", "_shared");
const CORE_PATH = join(SHARED, "brainExperimentStopCore.ts");
const LOAD_PATH = join(SHARED, "brainExperimentStopLoad.ts");
const read = (p) => readFileSync(p, "utf8").replace(/\r\n/g, "\n");
const CORE_SRC = read(CORE_PATH);
const LOAD_SRC = read(LOAD_PATH);
const S = await import(pathToFileURL(CORE_PATH).href);
const L = await import(pathToFileURL(LOAD_PATH).href);

let failed = 0, passed = 0;
const results = [];
function check(name, fn) {
  try { const r = fn(); if (r === false) throw new Error("assertion false"); passed++; results.push("ok   " + name); }
  catch (e) { failed++; results.push("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
async function checkAsync(name, fn) {
  try { const r = await fn(); if (r === false) throw new Error("assertion false"); passed++; results.push("ok   " + name); }
  catch (e) { failed++; results.push("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
const near = (a, b, eps = 1e-3) => a != null && Math.abs(a - b) <= eps;
const eq = (a, b, msg) => { if (a !== b) throw new Error((msg ? msg + ": " : "") + JSON.stringify(a) + " != " + JSON.stringify(b)); };

// Daily rows for [from, from+n-1], each with impressions, ctr, views, transactions.
function days(from, n, f) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const d = S.addDays(from, i);
    const v = typeof f === "function" ? f(i, d) : f;
    const row = { metric_date: d, impressions: 0, views: 0, click_through_rate: 0, transactions: 0, ...v };
    if (row.search_impressions === undefined) row.search_impressions = row.impressions;
    if (row.search_views === undefined) row.search_views = row.search_impressions * (row.click_through_rate || 0);
    out.push(row);
  }
  return out;
}
const noon = (d) => d + "T17:00:00.000Z"; // 12:00 ET (EST)

check("core has no imports and no Deno/node:/network", () =>
  !/^\s*import\s/m.test(CORE_SRC) && !/Deno\.|from "node:|from "https?:|\bfetch\(|jsr:|npm:|require\(/.test(CORE_SRC));
check("loader imports only the stop core and has no Deno/node:/network", () => {
  const imports = LOAD_SRC.split("\n").filter((l) => /^\s*(\}\s*)?from\s+"/.test(l) || /^\s*import\s/.test(l));
  return /\.\/brainExperimentStopCore\.ts"/.test(LOAD_SRC) && !/Deno\.|from "node:|from "https?:|\bfetch\(|jsr:|npm:/.test(LOAD_SRC) && imports.length >= 1;
});
check("loader has no write calls", () => !/\.(insert|update|upsert|delete|rpc)\(/.test(LOAD_SRC));

// ---- lever -> step ----
check("lever -> step map", () => {
  eq(S.classifyExperiment({ lever: "title", change_text: "title: New title" }).step, "click");
  eq(S.classifyExperiment({ lever: "title", change_text: "description: new body" }).step, "conversion");
  eq(S.classifyExperiment({ lever: "ebay_aspects" }).step, "visibility");
  eq(S.classifyExperiment({ lever: "category" }).step, "visibility");
  eq(S.classifyExperiment({ lever: "image", change_text: "photo crop (5 photos)" }).step, "click");
  eq(S.classifyExperiment({ lever: "image", change_text: "photo reorder (5 photos)" }).retired, true);
  eq(S.classifyExperiment({ lever: "price" }).step, "money");
  eq(S.classifyExperiment({ lever: "multi_buy" }).step, "money");
  eq(S.classifyExperiment({ lever: "best_offer" }).step, "money");
  eq(S.classifyExperiment({ lever: "relaunch" }), null);
  eq(S.classifyExperiment({ lever: "season" }), null);
  eq(S.classifyExperiment({ lever: "price", platform: "site" }), null);
  const c = S.classifyExperiment({ lever: "title", change_text: "description: x" });
  eq(c.stop_metric, "views"); eq(c.sample_target, 200);
  eq(S.stepSpec("visibility").sample_target, 14);
});
check("cost class: ads cut cosmetic, ads up cost, price cost", () => {
  eq(S.costClass("ads", { change_text: "ads: 8 -> 5" }), "cosmetic");
  eq(S.costClass("ads", { change_text: "ads: 5 -> 8" }), "cost");
  eq(S.costClass("price", { change_text: "price: 10 -> 12" }), "cost");
  eq(S.costClass("title"), "cosmetic");
});
check("ET date and v2 window", () => {
  eq(S.etDate("2026-12-15T03:30:00Z"), "2026-12-14");
  const w = S.v2Window("2026-12-14T17:00:00Z");
  eq(w.min_ends_at, "2026-12-21T17:00:00.000Z");
  eq(w.cap_ends_at, "2027-01-13T17:00:00.000Z");
  eq(w.window_ends_at, w.cap_ends_at);
});

// ---- progress ----
check("clicks = sum impressions x CTR; views; impression days", () => {
  const rows = days("2026-12-14", 3, { impressions: 1000, click_through_rate: 0.012, views: 30, transactions: 1 });
  const t = S.sumTraffic(rows, "2026-12-14", "2026-12-16");
  // Regression: KK_0064 denominator-mismatch bug (TOTAL_IMPRESSION_TOTAL=440 vs search_impressions=8, search_views=1, CTR=0.13)
  const kk64 = S.sumTraffic([{ metric_date: "2026-12-19", impressions: 440, views: 1, search_impressions: 8, search_views: 1, click_through_rate: 0.13, transactions: 0 }], "2026-12-19", "2026-12-19");
  eq(kk64.clicks, 1); eq(kk64.search_impressions, 8);
  eq(S.judgedValue("click", kk64), 1 / 8);
  const noSearch = S.sumTraffic([{ metric_date: "2026-12-19", impressions: 440, views: 1, search_impressions: null, search_views: null, click_through_rate: 0.13, transactions: 0 }], "2026-12-19", "2026-12-19");
  eq(noSearch.clicks, 0); eq(S.judgedValue("click", noSearch), null);
  eq(t.clicks, 36); eq(t.views, 90); eq(t.impression_days, 3); eq(t.transactions, 3);
  eq(S.stopProgress("clicks", t), 36);
});

// ---- REQUIRED: busy keep at day 7 (RULES example A) ----
const busyStart = noon("2026-12-14");
const busyBefore = days("2026-12-07", 7, { impressions: 10000 / 7, click_through_rate: 0.01 });
const busyAfter = days("2026-12-14", 7, { impressions: 10000 / 7, click_through_rate: 0.015 });
const busyRows = [...busyBefore, ...busyAfter];
check("busy keep at day 7: target met after min -> judge -> keep target_keep (+42.9%)", () => {
  const spec = S.classifyExperiment({ lever: "title", change_text: "title: x" });
  const after = S.afterPeriod(busyStart, "2026-12-20");
  eq(after.from, "2026-12-14");
  const prog = S.stopProgress(spec.stop_metric, S.sumTraffic(busyRows, after.from, after.to));
  if (!near(prog, 150, 0.01)) throw new Error("progress " + prog);
  const d7 = S.stopDecision({ started_at: busyStart, now: noon("2026-12-21"), progress: prog, target: spec.sample_target });
  eq(d7.action, "judge");
  const d6 = S.stopDecision({ started_at: busyStart, now: noon("2026-12-20"), progress: prog, target: spec.sample_target });
  eq(d6.action, "hold"); eq(d6.reason, "before_min");
  const base = S.baselineLookback({ started_at: busyStart, metric: "clicks", target: 40, rows: busyRows });
  eq(base.thin, false);
  const lb = S.sumTraffic(busyRows, base.from, base.to);
  const la = S.sumTraffic(busyRows, after.from, after.to);
  // group: 5 unchanged listings, CTR 1.20% -> 1.26%
  const gb = { ...S.emptyTotals(), impressions: 5000, search_impressions: 5000, clicks: 60 };
  const ga = { ...S.emptyTotals(), impressions: 5000, search_impressions: 5000, clicks: 63 };
  const adj = S.adjustedLift({ step: "click", listing_before: lb, listing_after: la, group_before: gb, group_after: ga });
  if (!near(adj.adjusted_lift, 0.4286, 0.001)) throw new Error("lift " + adj.adjusted_lift);
  const j = S.judgeV2({ kind: "title", adjusted_lift: adj.adjusted_lift, profit_per_unit_cents: 300 });
  eq(j.outcome, "keep"); eq(j.closed_reason, "target_keep");
});

// ---- REQUIRED: quiet cap -> not_enough_traffic (RULES example B) ----
const quietStart = noon("2026-12-14");
const quietRows = days("2026-12-14", 31, { impressions: 500 / 7, click_through_rate: 0.01 });
check("quiet listing holds below target, then cap -> inconclusive not_enough_traffic", () => {
  const p20 = S.stopProgress("clicks", S.sumTraffic(quietRows, "2026-12-14", "2027-01-02"));
  const mid = S.stopDecision({ started_at: quietStart, now: noon("2027-01-03"), progress: p20, target: 40 });
  eq(mid.action, "hold"); eq(mid.reason, "below_target");
  const p30 = S.stopProgress("clicks", S.sumTraffic(quietRows, "2026-12-14", "2027-01-12"));
  if (!near(p30, 500 / 7 * 0.01 * 30, 0.05)) throw new Error("p30 " + p30);
  const cap = S.stopDecision({ started_at: quietStart, now: "2027-01-13T17:00:00Z", progress: p30, target: 40 });
  eq(cap.action, "close"); eq(cap.outcome, "inconclusive"); eq(cap.closed_reason, "not_enough_traffic");
});

// ---- REQUIRED: start-gate refuse ----
check("start gate refuses quiet listing (under 100 impressions / 30d) with visibility_first; busy passes", () => {
  const q = days("2026-12-06", 7, { impressions: 20 / 7, click_through_rate: 0.01 });
  const g = S.startGate({ step: "click", rows: q, as_of: "2026-12-12", imported_days: 7 });
  eq(g.allowed, false); eq(g.hold_reason, "visibility_first");
  if (g.projected_days !== null && !near(g.projected_days, 105, 0.01)) throw new Error("projected " + g.projected_days);
  const b = days("2026-12-06", 7, { impressions: 10000 / 7, click_through_rate: 0.01 });
  const gb = S.startGate({ step: "click", rows: b, as_of: "2026-12-12", imported_days: 7 });
  eq(gb.allowed, true); if (!near(gb.projected_days, 0.21, 0.01)) throw new Error("busy projected " + gb.projected_days);
  const zero = S.startGate({ step: "money", rows: days("2026-12-06", 7, { impressions: 900 }), as_of: "2026-12-12" });
  eq(zero.allowed, false); eq(zero.hold_reason, "visibility_first");
  eq(S.startGate({ step: "visibility", rows: [], as_of: "2026-12-12" }).allowed, true);
});

// ---- REQUIRED: neutral title keep / neutral price revert ----
check("neutral title keep", () => {
  const j = S.judgeV2({ kind: "title", adjusted_lift: 0.05 });
  eq(j.outcome, "keep"); eq(j.closed_reason, "neutral_keep");
});
check("neutral price revert (RULES example C neutral: +15%)", () => {
  const before = { ...S.emptyTotals(), impressions: 10000, profit_cents: 20000 };
  const after = { ...S.emptyTotals(), impressions: 10000, profit_cents: 23000 };
  const gb = { ...S.emptyTotals(), impressions: 10000, profit_cents: 25000 };
  const adj = S.adjustedLift({ step: "money", listing_before: before, listing_after: after, group_before: gb, group_after: gb });
  if (!near(adj.adjusted_lift, 0.15)) throw new Error("lift " + adj.adjusted_lift);
  const j = S.judgeV2({ kind: "price", change_text: "price: 12.99 -> 11.69", adjusted_lift: adj.adjusted_lift });
  eq(j.outcome, "revert"); eq(j.closed_reason, "neutral_revert");
  const keepAfter = { ...S.emptyTotals(), impressions: 10000, profit_cents: 28000 };
  const k = S.adjustedLift({ step: "money", listing_before: before, listing_after: keepAfter, group_before: gb, group_after: gb });
  if (!near(k.adjusted_lift, 0.4)) throw new Error("keep lift " + k.adjusted_lift);
  eq(S.judgeV2({ kind: "price", adjusted_lift: k.adjusted_lift }).closed_reason, "target_keep");
});
check("harm passthrough and negative profit per unit revert", () => {
  const h = S.stopDecision({ started_at: busyStart, now: noon("2026-12-16"), progress: 0, target: 40, harm: true, harm_reason: "early_harm_stop" });
  eq(h.action, "close"); eq(h.closed_reason, "early_harm_stop");
  const j = S.judgeV2({ kind: "title", adjusted_lift: 0.5, harm: true, harm_reason: "window_harm" });
  eq(j.outcome, "revert"); eq(j.closed_reason, "window_harm");
  eq(S.judgeV2({ kind: "title", adjusted_lift: 0.5, profit_per_unit_cents: -10 }).outcome, "revert");
});

// ---- REQUIRED: comparison cancels a sitewide drop ----
check("comparison cancels a sitewide drop: listing -10%, group -35% -> adjusted +38.5% keep", () => {
  const lb = { ...S.emptyTotals(), impressions: 10000, search_impressions: 10000, clicks: 100 };
  const la = { ...S.emptyTotals(), impressions: 10000, search_impressions: 10000, clicks: 90 };
  const gb = { ...S.emptyTotals(), impressions: 20000, search_impressions: 20000, clicks: 200 };
  const ga = { ...S.emptyTotals(), impressions: 20000, search_impressions: 20000, clicks: 130 };
  const adj = S.adjustedLift({ step: "click", listing_before: lb, listing_after: la, group_before: gb, group_after: ga });
  if (!near(adj.listing_ratio, 0.9)) throw new Error("ratio " + adj.listing_ratio);
  if (!near(adj.adjusted_lift, 0.9 / 0.65 - 1, 1e-4)) throw new Error("lift " + adj.adjusted_lift);
  eq(S.judgeV2({ kind: "image", adjusted_lift: adj.adjusted_lift }).closed_reason, "target_keep");
  // raw alone would be neutral
  eq(S.judgeV2({ kind: "image", adjusted_lift: -0.1 }).closed_reason, "neutral_keep");
});

// ---- REQUIRED: no-group fallback ----
check("no-group fallback uses raw ratio and notes 'no comparison group'", () => {
  const lb = { ...S.emptyTotals(), impressions: 10000, search_impressions: 10000, clicks: 100 };
  const la = { ...S.emptyTotals(), impressions: 10000, search_impressions: 10000, clicks: 140 };
  const adj = S.adjustedLift({ step: "click", listing_before: lb, listing_after: la });
  eq(adj.no_comparison_group, true);
  if (!near(adj.adjusted_lift, 0.4)) throw new Error("lift " + adj.adjusted_lift);
  if (!adj.notes.includes("no comparison group")) throw new Error("note missing");
  const zeroBefore = S.adjustedLift({ step: "click", listing_before: { ...S.emptyTotals(), impressions: 100 }, listing_after: la });
  eq(zeroBefore.adjusted_lift, null);
  eq(S.judgeV2({ kind: "title", adjusted_lift: zeroBefore.adjusted_lift }).closed_reason, "neutral_keep");
});
check("comparison group pick: category >= 3, else band, exclusions", () => {
  const c = (sku, cat, imp, extra = {}) => ({ sku, category_id: cat, impressions_30d: imp, stock: 3, ...extra });
  const listing = { sku: "KK-A", category_id: "1", impressions_30d: 1000 };
  const g1 = S.pickComparisonGroup(listing, [c("KK-B", "1", 10), c("KK-C", "1", 10), c("KK-D", "1", 10)]);
  eq(g1.basis, "category"); eq(g1.members.length, 3);
  const g2 = S.pickComparisonGroup(listing, [c("KK-B", "1", 900), c("KK-C", "2", 1500), c("KK-D", "2", 600), c("KK-E", "2", 3000),
    c("KK-F", "1", 800, { written_in_period: true }), c("KK-G", "1", 800, { open_experiment: true }), c("KK-H", "1", 800, { stock: 0 }),
    c("KK-0067", "1", 800), c("KK-I", "1", 800, { do_not_list: true }), c("KK-J", "1", 800, { backorder: true })]);
  eq(g2.basis, "band"); eq(g2.members.join(","), "KK-B,KK-C,KK-D");
  eq(S.pickComparisonGroup(listing, [c("KK-E", "2", 3000)]).basis, "none");
});

// ---- REQUIRED: thin baseline ----
check("thin baseline: 60 days cannot reach target -> all 60 days, thin", () => {
  const rows = [...days("2026-10-01", 74, { impressions: 10, click_through_rate: 0.01 }), ...busyAfter];
  const b = S.baselineLookback({ started_at: busyStart, metric: "clicks", target: 40, rows });
  eq(b.thin, true); eq(b.days, 60); eq(b.to, "2026-12-13"); eq(b.from, S.addDays("2026-12-13", -59));
  const full = S.baselineLookback({ started_at: busyStart, metric: "clicks", target: 40, rows: busyRows });
  eq(full.thin, false); eq(full.from, "2026-12-11"); eq(full.to, "2026-12-13");
});

// ---- REQUIRED: running-row conversion past 30 days ----
check("running-row conversion past 30 days -> v2 with cap started+30d, next review closes not_enough_traffic", () => {
  const row = { sku: "KK-0043", platform: "ebay", lever: "title", change_text: "description: new", status: "active", started_at: noon("2026-11-10") };
  const c = S.convertRunningRow(row, noon("2026-12-20"));
  eq(c.convert, true); eq(c.rules_version, 2); eq(c.funnel_step, "conversion"); eq(c.sample_target, 200);
  eq(c.cap_ends_at, "2026-12-10T17:00:00.000Z"); eq(c.window_ends_at, c.cap_ends_at);
  eq(c.past_cap, true); eq(c.next_review, "close_not_enough_traffic_if_unmet");
  const d = S.stopDecision({ started_at: row.started_at, now: noon("2026-12-20"), progress: 12, target: c.sample_target, cap_ends_at: c.cap_ends_at, min_ends_at: c.min_ends_at });
  eq(d.closed_reason, "not_enough_traffic");
  const young = S.convertRunningRow({ ...row, started_at: noon("2026-12-16") }, noon("2026-12-20"));
  eq(young.past_cap, false); eq(young.next_review, "v2_review");
  eq(S.convertRunningRow({ ...row, lever: "relaunch" }, noon("2026-12-20")).convert, false);
  eq(S.convertRunningRow({ ...row, platform: "site", lever: "price" }, noon("2026-12-20")).reason, "site_row_stays_v1");
});

// ---- loader fixture ----
function fixtureClient(tables, log) {
  return {
    from(table) {
      let data = [...(tables[table] || [])];
      const q = {
        select() { log.push(["select", table]); return q; },
        eq(c, v) { data = data.filter((r) => r[c] === v); return q; },
        gte(c, v) { data = data.filter((r) => String(r[c]) >= String(v)); return q; },
        lte(c, v) { data = data.filter((r) => String(r[c]) <= String(v)); return q; },
        in(c, vs) { data = data.filter((r) => vs.includes(r[c])); return q; },
        not(c, op, v) { if (op === "is" && v === null) data = data.filter((r) => r[c] != null); return q; },
        insert() { log.push(["WRITE insert", table]); return q; },
        update() { log.push(["WRITE update", table]); return q; },
        upsert() { log.push(["WRITE upsert", table]); return q; },
        delete() { log.push(["WRITE delete", table]); return q; },
        then(res, rej) { return Promise.resolve({ data, error: null }).then(res, rej); },
      };
      return q;
    },
  };
}

const P = (id, code, cat, extra = {}) => ({ id, code, ebay_listing_id: "L" + id, ebay_category_id: cat, ebay_status: "active", ebay_do_not_list: false, site_only_backorder: false, ...extra });
const tr = (id, from, n, v) => days(from, n, v).map((r) => ({ ...r, listing_id: "L" + id, product_code: null }));
const tables = {
  products: [
    P("1", "KK-A", "45237"),
    P("2", "KK-B", "45237"),               // written sibling (act_log applied in after period) -> excluded
    P("3", "KK-C", "45237"),
    P("4", "KK-D", "45237"),
    P("5", "KK-E", "45237"),               // open experiment -> excluded
    P("6", "KK-F", "45237", { ebay_do_not_list: true }),
    P("7", "KK-0067", "45237"),            // frozen
    P("8", "KK-G", "45237", { site_only_backorder: true }),
    P("9", "KK-H", "45237"),               // 0 stock
    P("10", "KK-I", "45237"),              // closed experiment that overlapped -> written
    P("11", "KK-J", "45237"),              // unchanged sibling
  ],
  brain_ebay_listing_traffic: [
    ...tr("1", "2026-12-07", 14, { impressions: 1400, click_through_rate: 0.01, views: 40 }),
    ...["2", "3", "4", "5", "6", "7", "8", "9", "10", "11"].flatMap((id) => tr(id, "2026-12-07", 14, { impressions: 1000, click_through_rate: 0.012, views: 30 })),
  ],
  brain_experiments: [
    { sku: "KK-A", status: "active", started_at: noon("2026-12-14"), created_at: noon("2026-12-14"), closed_at: null, is_test: false },
    { sku: "KK-E", status: "proposed", started_at: null, created_at: noon("2026-12-10"), closed_at: null, is_test: false },
    { sku: "KK-I", status: "kept", started_at: noon("2026-12-01"), created_at: noon("2026-12-01"), closed_at: noon("2026-12-12"), is_test: false },
  ],
  brain_act_log: [
    { sku: "KK-B", status: "applied", created_at: noon("2026-12-16") },
    { sku: "KK-C", status: "previewed", created_at: noon("2026-12-16") },
  ],
  v_inventory_channel_sync_candidates: ["1", "2", "3", "4", "5", "6", "7", "8", "10"].concat(["11"]).map((id) => ({ product_id: id, available_qty_nonneg: 4 }))
    .concat([{ product_id: "9", available_qty_nonneg: 0 }]),
  ebay_listing_inventory_cache: [],
};

await checkAsync("loader fixture: written sibling excluded; category group from unchanged siblings", async () => {
  const log = [];
  const out = await L.loadStopInputs(fixtureClient(tables, log), { sku: "KK-A", started_at: busyStart, metric: "clicks", target: 40, last_imported_date: "2026-12-20" });
  eq(out.excluded["KK-B"], "written_in_period");
  eq(out.excluded["KK-E"], "open_experiment");
  eq(out.excluded["KK-F"], "do_not_list");
  eq(out.excluded["KK-0067"], "frozen");
  eq(out.excluded["KK-G"], "backorder");
  eq(out.excluded["KK-H"], "zero_stock");
  eq(out.excluded["KK-I"], "written_in_period");
  if (out.excluded["KK-C"]) throw new Error("previewed act must not exclude KK-C");
  eq(out.group.basis, "category"); eq(out.group.members.join(","), "KK-C,KK-D,KK-J");
  if (out.group.members.includes("KK-B")) throw new Error("written sibling in group");
  eq(out.after.from, "2026-12-14"); eq(out.after.to, "2026-12-20");
  if (!near(out.after.totals.clicks, 98, 0.01)) throw new Error("after clicks " + out.after.totals.clicks);
  eq(out.before.to, "2026-12-13");
  if (!out.group_before || !out.group_after) throw new Error("group totals missing");
  if (!near(out.group_after.impressions, 3 * 7 * 1000)) throw new Error("group after impressions " + out.group_after.impressions);
  const writes = log.filter((l) => String(l[0]).startsWith("WRITE"));
  eq(writes.length, 0, "loader writes");
});

await checkAsync("loader fixture: only one unchanged sibling -> band / none fallback", async () => {
  const t2 = { ...tables, brain_act_log: [...tables.brain_act_log, { sku: "KK-D", status: "applied", created_at: noon("2026-12-15") }] };
  const out = await L.loadStopInputs(fixtureClient(t2, []), { sku: "KK-A", started_at: busyStart, metric: "clicks", target: 40, last_imported_date: "2026-12-20" });
  eq(out.group.basis, "band"); eq(out.group.members.join(","), "KK-C,KK-J");
});


// ---- phase 3 (old 6, 7): review wiring + start paths + start gate ----
const X = await import(pathToFileURL(join(SHARED, "brainExperiment.ts")).href);

function db67(seed, opts = {}) {
  const tables = structuredClone(seed);
  const writes = [];
  let seq = 0;
  const from = (name) => {
    const t = (tables[name] ??= []);
    const st = { filters: [], op: "select", patch: null, row: null, cols: "", single: false, range: null, limit: null };
    const match = (r) => st.filters.every((f) => f(r));
    const run = () => {
      if (st.op === "select") {
        if (opts.noV2Cols && name === "brain_experiments" && /rules_version/.test(st.cols)) {
          return { data: null, error: { message: "column brain_experiments.rules_version does not exist", code: "42703" } };
        }
        let rows = t.filter(match);
        if (st.range) rows = rows.slice(st.range[0], st.range[1] + 1);
        if (st.limit != null) rows = rows.slice(0, st.limit);
        if (st.single) return { data: rows[0] ? { ...rows[0] } : null, error: null };
        return { data: rows.map((r) => ({ ...r })), error: null };
      }
      if (st.op === "update") {
        const rows = t.filter(match);
        for (const r of rows) Object.assign(r, structuredClone(st.patch));
        writes.push({ table: name, op: "update", patch: structuredClone(st.patch) });
        return { data: rows.map((r) => ({ ...r })), error: null };
      }
      const row = { id: "n" + ++seq, ...structuredClone(st.row) };
      t.push(row);
      writes.push({ table: name, op: st.op, row });
      return { data: st.single ? { ...row } : [{ ...row }], error: null };
    };
    const q = {
      select(c) { st.cols = String(c ?? ""); return q; },
      eq(c, v) { st.filters.push((r) => r[c] === v); return q; },
      in(c, vs) { st.filters.push((r) => vs.includes(r[c])); return q; },
      is(c, v) { st.filters.push((r) => (r[c] ?? null) === v); return q; },
      gte(c, v) { st.filters.push((r) => String(r[c]) >= String(v)); return q; },
      lte(c, v) { st.filters.push((r) => String(r[c]) <= String(v)); return q; },
      lt(c, v) { st.filters.push((r) => String(r[c]) < String(v)); return q; },
      not(c, op, v) { if (op === "is" && v === null) st.filters.push((r) => r[c] != null); else if (op === "in") { const xs = String(v).replace(/[()]/g, "").split(","); st.filters.push((r) => !xs.includes(String(r[c]))); } return q; },
      order() { return q; },
      range(a, b) { st.range = [a, b]; return q; },
      limit(n) { st.limit = n; return q; },
      maybeSingle() { st.single = true; return q; },
      single() { st.single = true; return q; },
      update(p) { st.op = "update"; st.patch = p; return q; },
      insert(r) { st.op = "insert"; st.row = r; return q; },
      upsert(r) { st.op = "upsert"; st.row = r; return q; },
      then(res, rej) { try { res(run()); } catch (e) { rej(e); } },
    };
    return q;
  };
  return { from, tables, writes };
}

const DAY = 86400000;
const isoDay = (d, h = "17:00:00") => d + "T" + h + ".000Z";
// traffic for listing id from date range
function trf(lid, code, from, n, v) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const row = { listing_id: lid, product_code: code, metric_date: S.addDays(from, i), impressions: 0, views: 0, click_through_rate: 0, transactions: 0, ...(typeof v === "function" ? v(i) : v) };
    if (row.search_impressions === undefined) row.search_impressions = row.impressions;
    if (row.search_views === undefined) row.search_views = row.search_impressions * (row.click_through_rate || 0);
    out.push(row);
  }
  return out;
}
const prod = (id, code, extra = {}) => ({ id, code, ebay_sku: code, ebay_listing_id: "L" + id, ebay_category_id: "45237", ebay_status: "active", ebay_do_not_list: false, site_only_backorder: false, ...extra });

// Review fixtures. Start 2026-12-01 17:00Z (12:00 ET). Traffic 2026-11-01 .. 2026-12-31.
const START = isoDay("2026-12-01");
const at = (days) => new Date(Date.parse(START) + days * DAY + 3600_000 * 2); // ~day N, 14:00 ET
function v2row(o) {
  const w = S.v2Window(START);
  return {
    platform: "ebay", status: "active", decision_id: null, settlement_grace_until: null,
    metrics_before: { baseline_units_per_day: 0.1, baseline_profit_per_unit_cents: 400 }, before_patch: null, after_patch: null,
    revert_eligible: false, act_log_id: null, is_test: false, policy_flags: {}, reverted_on_channel_at: null,
    started_at: START, window_ends_at: w.window_ends_at, rules_version: 2, sample_progress: null, comparison: null,
    min_ends_at: w.min_ends_at, cap_ends_at: w.cap_ends_at, ...o,
  };
}
function reviewSeed(rows, traffic, extra = {}) {
  const codes = [...new Set(rows.map((r) => r.sku))];
  return {
    brain_experiments: rows,
    products: codes.map((c, i) => prod("p" + i, c)).concat([prod("s1", "KK-SIB1"), prod("s2", "KK-SIB2"), prod("s3", "KK-SIB3")]),
    brain_ebay_listing_traffic: traffic,
    v_inventory_channel_sync_candidates: codes.map((c, i) => ({ product_id: "p" + i, available_qty_nonneg: 5 })).concat(["s1", "s2", "s3"].map((id) => ({ product_id: id, available_qty_nonneg: 5 }))),
    ebay_listing_inventory_cache: [],
    brain_act_log: [],
    v_ebay_product_recent_sales: [],
    v_ebay_order_profit: [],
    orders_raw: [],
    line_items_raw: [],
    brain_sku_scores: [],
    brain_notifications: [],
    brain_decisions: [],
    brain_decision_snapshots: [],
    ...extra,
  };
}
const sibTraffic = (from, n, v) => ["s1", "s2", "s3"].flatMap((id) => trf("L" + id, "KK-SIB" + id.slice(1), from, n, v));
const lidOf = (seed, code) => "L" + seed.products.find((p) => p.code === code).id;

async function dryReview(seed, now, opts = {}) {
  const db = db67(seed, opts);
  const r = await X.evaluateActiveExperiments(db, { now, dryRun: true });
  return { db, r, byId: Object.fromEntries(r.rows.map((x) => [x.experiment_id, x])) };
}

// busy title: 1500 impressions/day at 1% before, 1.5% after -> +50% -> target_keep
{
  const rows = [
    v2row({ id: "v2-keep", sku: "KK-KEEP", lever: "title", change_text: "title: New title", funnel_step: "click", stop_metric: "clicks", sample_target: 40 }),
    v2row({ id: "v2-nkeep", sku: "KK-NKEEP", lever: "title", change_text: "title: Other title", funnel_step: "click", stop_metric: "clicks", sample_target: 40 }),
    v2row({ id: "v2-nrev", sku: "KK-NREV", lever: "price", change_text: "price: 20.00 -> 18.00", funnel_step: "money", stop_metric: "clicks", sample_target: 40 }),
    v2row({ id: "v2-quiet", sku: "KK-QUIET", lever: "image", change_text: "photo crop (5 photos)", funnel_step: "click", stop_metric: "clicks", sample_target: 40 }),
    v2row({ id: "v2-min", sku: "KK-MIN", lever: "title", change_text: "title: Early", funnel_step: "click", stop_metric: "clicks", sample_target: 40 }),
    v2row({ id: "v1-same", sku: "KK-V1", lever: "title", change_text: "title: v1", rules_version: 1, window_ends_at: isoDay("2026-12-15"), funnel_step: null, stop_metric: null, sample_target: null, min_ends_at: null, cap_ends_at: null }),
  ];
  const seed = reviewSeed(rows, []);
  const lid = (c) => lidOf(seed, c);
  seed.brain_ebay_listing_traffic = [
    ...trf(lid("KK-KEEP"), "KK-KEEP", "2026-11-01", 30, { impressions: 1500, click_through_rate: 0.01 }),
    ...trf(lid("KK-KEEP"), "KK-KEEP", "2026-12-01", 31, { impressions: 1500, click_through_rate: 0.015 }),
    ...trf(lid("KK-NKEEP"), "KK-NKEEP", "2026-11-01", 30, { impressions: 1500, click_through_rate: 0.01 }),
    ...trf(lid("KK-NKEEP"), "KK-NKEEP", "2026-12-01", 31, { impressions: 1500, click_through_rate: 0.0105 }),
    ...trf(lid("KK-NREV"), "KK-NREV", "2026-11-01", 30, { impressions: 1500, click_through_rate: 0.01 }),
    ...trf(lid("KK-NREV"), "KK-NREV", "2026-12-01", 31, { impressions: 1500, click_through_rate: 0.01 }),
    ...trf(lid("KK-QUIET"), "KK-QUIET", "2026-11-01", 61, { impressions: 70, click_through_rate: 0.01 }),
    ...trf(lid("KK-MIN"), "KK-MIN", "2026-11-01", 61, { impressions: 1500, click_through_rate: 0.015 }),
    ...trf(lid("KK-V1"), "KK-V1", "2026-11-01", 61, { impressions: 1500, click_through_rate: 0.015 }),
    ...sibTraffic("2026-11-01", 61, { impressions: 1200, click_through_rate: 0.01 }),
  ];

  const d8 = await dryReview(seed, at(8));
  await checkAsync("p3 dry evaluate: busy v2 title at day 8 -> keep / target_keep", async () => {
    const x = d8.byId["v2-keep"];
    if (x.action !== "close" || x.outcome !== "keep" || x.closed_reason !== "target_keep") throw new Error(JSON.stringify(x));
  });
  await checkAsync("p3 dry evaluate: neutral cosmetic title -> keep / neutral_keep", async () => {
    const x = d8.byId["v2-nkeep"];
    if (x.action !== "close" || x.outcome !== "keep" || x.closed_reason !== "neutral_keep") throw new Error(JSON.stringify(x));
  });
  await checkAsync("p3 dry evaluate: neutral price (cost) -> revert / neutral_revert", async () => {
    const x = d8.byId["v2-nrev"];
    if (x.action !== "close" || x.outcome !== "revert" || x.closed_reason !== "neutral_revert") throw new Error(JSON.stringify(x));
  });
  await checkAsync("p3 dry evaluate: quiet v2 below target before cap -> hold", async () => {
    const x = d8.byId["v2-quiet"];
    if (x.action !== "hold") throw new Error(JSON.stringify(x));
  });
  await checkAsync("p3 dry evaluate: dry run writes nothing", async () => { eq(d8.db.writes.length, 0); eq(d8.r.writes, 0); });

  const d5 = await dryReview(seed, at(5));
  await checkAsync("p3 dry evaluate: target met but before 7-day minimum -> hold (before_min)", async () => {
    const x = d5.byId["v2-min"];
    if (x.action !== "hold" || x.decision_reason !== "before_min") throw new Error(JSON.stringify(x));
  });

  const d31 = await dryReview(seed, at(31));
  await checkAsync("p3 dry evaluate: quiet v2 at 30-day cap -> inconclusive / not_enough_traffic", async () => {
    const x = d31.byId["v2-quiet"];
    if (x.action !== "close" || x.outcome !== "inconclusive" || x.closed_reason !== "not_enough_traffic") throw new Error(JSON.stringify(x));
  });

  // v1 fixture unchanged: same row judged by the v1 path gives exactly judgeExperiment's verdict.
  await checkAsync("p3 v1 fixture unchanged (rules_version 1 runs today's judge)", async () => {
    const x = d8.byId["v1-same"];
    const j = X.judgeExperiment({
      sku: "KK-V1", started_at: START, window_ends_at: isoDay("2026-12-15"), now: at(8),
      baseline_units_per_day: 0.1, baseline_profit_per_unit_cents: 400, orders: [], ebay_do_not_list: false,
      stockout_in_window: false, stockout_seen: false, thin_extended: false, max_window_days: 14, mixed_carts: true,
      ctr: { ctr_before: null, ctr_after: null, impressions_after: null },
    });
    eq(x.action, j.action); eq(x.outcome, j.outcome); eq(x.closed_reason, j.closed_reason);
    if (x.rules_version) throw new Error("v1 row marked v2");
  });
  await checkAsync("p3 migration not applied (no rules_version column) -> v2-tagged fixtures fall back to v1 read", async () => {
    const f = await dryReview(seed, at(8), { noV2Cols: true });
    if (!f.r.ok) throw new Error(JSON.stringify(f.r.errors));
    eq(f.r.evaluated, rows.length);
    if (f.r.rows.some((x) => x.rules_version)) throw new Error("v2 path ran without columns");
  });

  // non-dry: nightly progress written on held v2 rows
  await checkAsync("p3 nightly non-dry review writes sample_progress + comparison on held v2 row", async () => {
    const db = db67(seed);
    await X.evaluateActiveExperiments(db, { now: at(8) });
    const q = db.tables.brain_experiments.find((e) => e.id === "v2-quiet");
    if (!(q.sample_progress > 0) || !q.comparison) throw new Error(JSON.stringify({ p: q.sample_progress, c: q.comparison }));
    const k = db.tables.brain_experiments.find((e) => e.id === "v2-keep");
    eq(k.closed_reason, "target_keep"); eq(k.status, "kept");
    const v1 = db.tables.brain_experiments.find((e) => e.id === "v1-same");
    if (v1.sample_progress != null) throw new Error("v1 row got progress");
  });
}

// early harm + contamination kept for v2
{
  const rows = [
    v2row({ id: "v2-harm", sku: "KK-HARM", lever: "title", change_text: "title: Harm", funnel_step: "click", stop_metric: "clicks", sample_target: 40 }),
    v2row({ id: "v2-cont", sku: "KK-CONT", lever: "title", change_text: "title: Cont", funnel_step: "click", stop_metric: "clicks", sample_target: 40, policy_flags: { stockout_seen: true } }),
  ];
  const seed = reviewSeed(rows, []);
  seed.brain_ebay_listing_traffic = [
    ...trf(lidOf(seed, "KK-HARM"), "KK-HARM", "2026-11-01", 40, { impressions: 1500, click_through_rate: 0.01 }),
    ...trf(lidOf(seed, "KK-CONT"), "KK-CONT", "2026-11-01", 40, { impressions: 1500, click_through_rate: 0.01 }),
    ...sibTraffic("2026-11-01", 40, { impressions: 1200, click_through_rate: 0.01 }),
  ];
  seed.products.find((p) => p.code === "KK-CONT").ebay_do_not_list = true;
  const d = await dryReview(seed, at(3));
  await checkAsync("p3 v2 contamination (do-not-list) closes contaminated as today", async () => {
    const x = d.byId["v2-cont"];
    if (x.closed_reason !== "contaminated") throw new Error(JSON.stringify(x));
  });
}

// money settlement grace: target met, unsettled order -> hold settlement_grace
{
  const rows = [v2row({ id: "v2-grace", sku: "KK-GRACE", lever: "ads", change_text: "ads: 2 -> 4", funnel_step: "money", stop_metric: "clicks", sample_target: 40 })];
  const seed = reviewSeed(rows, []);
  seed.brain_ebay_listing_traffic = [
    ...trf(lidOf(seed, "KK-GRACE"), "KK-GRACE", "2026-11-01", 40, { impressions: 1500, click_through_rate: 0.01 }),
    ...sibTraffic("2026-11-01", 40, { impressions: 1200, click_through_rate: 0.01 }),
  ];
  const soldAt = isoDay("2026-12-05");
  seed.v_ebay_product_recent_sales = [{ product_code: "KK-GRACE", kk_order_id: "og", sold_at: soldAt, quantity: 1, variant_title: null, line_total_cents: 3000 }];
  seed.v_ebay_order_profit = [{ kk_order_id: "og", stripe_checkout_session_id: "sg", finance_status: "pending", ebay_net_profit_cents: 900, shippo_label_cost_cents: 500 }];
  seed.orders_raw = [{ kk_order_id: "og", stripe_checkout_session_id: "sg", refund_status: null, refund_reason: null, refund_amount_cents: null }];
  seed.line_items_raw = [{ stripe_checkout_session_id: "sg", product_id: seed.products.find((p) => p.code === "KK-GRACE").id }];
  const d = await dryReview(seed, at(9));
  await checkAsync("p3 money v2 with unsettled order keeps settlement grace (hold)", async () => {
    const x = d.byId["v2-grace"];
    if (x.action !== "hold" || x.decision_reason !== "settlement_grace") throw new Error(JSON.stringify(x));
  });
}

// ---- start paths write v2 fields ----
function startSeed(trafficFor) {
  const codes = ["KK-BUSY", "KK-QUIET2"];
  const seed = {
    products: [prod("b", "KK-BUSY"), prod("q", "KK-QUIET2")],
    brain_ebay_listing_traffic: [
      ...trf("Lb", "KK-BUSY", "2026-12-06", 14, trafficFor.busy),
      ...trf("Lq", "KK-QUIET2", "2026-12-06", 14, trafficFor.quiet),
    ],
    v_inventory_channel_sync_candidates: [{ product_id: "b", available_qty_nonneg: 5 }, { product_id: "q", available_qty_nonneg: 5 }],
    brain_experiments: [], brain_decisions: [], brain_decision_events: [], brain_decision_snapshots: [], brain_act_log: [],
    v_ebay_product_recent_sales: [], v_ebay_order_profit: [], orders_raw: [], line_items_raw: [], brain_sku_scores: [],
  };
  return seed;
}
const startTraffic = { busy: { impressions: 1500, click_through_rate: 0.01, views: 60 }, quiet: { impressions: 2, click_through_rate: 0.01, views: 0 } };

const paths = [
  { name: "plan 49 text title", lever: "title", change_text: "title: Better title", flags: { listing_lever: "ebay_title" }, step: "click", metric: "clicks", target: 40 },
  { name: "plan 49 text description", lever: "title", change_text: "description: Better description", flags: { listing_lever: "ebay_description" }, step: "conversion", metric: "views", target: 200 },
  { name: "plan 51/62 photo crop", lever: "image", change_text: "photo crop (5 photos)", flags: { edit: "crop" }, step: "click", metric: "clicks", target: 40 },
  { name: "plan 54 price", lever: "price", change_text: "ebay_price: 20.00 -> 19.00", flags: {}, step: "money", metric: "clicks", target: 40 },
  { name: "plan 54 ads", lever: "ads", change_text: "ads: 2 -> 4", flags: {}, step: "money", metric: "clicks", target: 40 },
  { name: "plan 54 Best Offer", lever: "ship_offer", change_text: "best_offer: off -> on", flags: {}, step: "money", metric: "clicks", target: 40 },
  { name: "plan 61 category", lever: "category", change_text: "category: 45230 -> 45237", flags: {}, step: "visibility", metric: "impression_days", target: 14 },
  { name: "plan 61 specifics", lever: "title", change_text: "aspects: +Brand", flags: { listing_lever: "ebay_aspects" }, step: "visibility", metric: "impression_days", target: 14 },
  { name: "bundle", lever: "bundle", change_text: "bundle: 0 -> 10", flags: {}, step: "money", metric: "clicks", target: 40 },
];
for (const p of paths) {
  await checkAsync("p3 start path " + p.name + " writes v2 fields (propose + activate)", async () => {
    const db = db67(startSeed(startTraffic));
    const pr = await X.proposeExperiment(db, { sku: "KK-BUSY", lever: p.lever, change_text: p.change_text, policy_flags: p.flags });
    if (!pr.ok) throw new Error("refused " + pr.refused + " " + (pr.detail ?? ""));
    const row = db.tables.brain_experiments.find((e) => e.id === pr.experiment_id);
    eq(row.rules_version, 2, "rules_version"); eq(row.funnel_step, p.step, "step"); eq(row.stop_metric, p.metric, "metric"); eq(Number(row.sample_target), p.target, "target");
    const now = new Date("2026-12-20T15:00:00Z");
    const act = await X.activateExperiment(db, { experiment_id: pr.experiment_id, now });
    const a = db.tables.brain_experiments.find((e) => e.id === pr.experiment_id);
    eq(a.status, "active");
    eq(Date.parse(a.min_ends_at) - now.getTime(), 7 * DAY, "min");
    eq(Date.parse(a.cap_ends_at) - now.getTime(), 30 * DAY, "cap");
    eq(a.window_ends_at, a.cap_ends_at, "window=cap");
    eq(act.window_ends_at, a.cap_ends_at, "returned end");
    eq(a.rules_version, 2);
  });
}
await checkAsync("p3 v2 activation fields for multi_buy; plan 70: multi-buy hygiene inserts no experiment", async () => {
  const R = await import(pathToFileURL(join(SHARED, "brainExperimentStopReview.ts")).href);
  const f = R.v2ActivationFields({ lever: "multi_buy", platform: "ebay" }, "2026-12-20T15:00:00.000Z");
  eq(f.rules_version, 2); eq(f.funnel_step, "money"); eq(f.stop_metric, "clicks"); eq(f.sample_target, 40);
  eq(f.min_ends_at, "2026-12-27T15:00:00.000Z"); eq(f.cap_ends_at, "2027-01-19T15:00:00.000Z"); eq(f.window_ends_at, f.cap_ends_at);
  const src = read(join(SHARED, "brainQtyMultiBuyAuto.ts"));
  if (/v2ActivationFields\(\{ lever: "multi_buy"/.test(src) || /logExperiment\(sb, \{ sku: p\.code, platform: "ebay", lever: "multi_buy"/.test(src)) throw new Error("plan 70: multi-buy hygiene must not insert an experiment");
  if (!/startGateForWrite\(sb, \{ sku: p\.code, lever: "multi_buy"/.test(src)) throw new Error("multi-buy lacks start gate");
});
await checkAsync("p3 relaunch / site proposals stay v1", async () => {
  const db = db67(startSeed(startTraffic));
  const pr = await X.proposeExperiment(db, { sku: "KK-QUIET2", lever: "relaunch" });
  if (!pr.ok) throw new Error("refused " + pr.refused);
  const row = db.tables.brain_experiments.find((e) => e.id === pr.experiment_id);
  if (row.rules_version === 2) throw new Error("relaunch became v2");
});
await checkAsync("p3 optimizer / multi-buy sources call the start gate before the write", async () => {
  for (const f of ["listingTextOptimize.ts", "listingPhotoOptimize.ts", "priceOfferOptimize.ts", "brainQtyMultiBuyAuto.ts"]) {
    if (!read(join(SHARED, f)).includes("startGateForWrite(")) throw new Error(f + " missing start gate");
  }
});

// start gate: quiet refused with visibility_first and nothing opened; busy starts
await checkAsync("p3 start gate: quiet fixture refused with visibility_first, logs hold, starts nothing", async () => {
  const db = db67(startSeed(startTraffic));
  const pr = await X.proposeExperiment(db, { sku: "KK-QUIET2", lever: "title", change_text: "title: Quiet title", policy_flags: { listing_lever: "ebay_title" } });
  if (pr.ok || pr.refused !== "visibility_first") throw new Error(JSON.stringify(pr));
  eq(db.tables.brain_experiments.length, 0, "experiments opened");
  const logged = db.tables.brain_decisions.some((d) => d.policy_flags && d.policy_flags.refused === "visibility_first");
  if (!logged) throw new Error("no visibility_first decision logged");
});
await checkAsync("p3 start gate: busy fixture starts", async () => {
  const db = db67(startSeed(startTraffic));
  const pr = await X.proposeExperiment(db, { sku: "KK-BUSY", lever: "title", change_text: "title: Busy title", policy_flags: { listing_lever: "ebay_title" } });
  if (!pr.ok) throw new Error(JSON.stringify(pr));
  eq(db.tables.brain_experiments.length, 1);
});
await checkAsync("p3 start gate: quiet description refused (conversion, under 300 impressions / 30d)", async () => {
  const db = db67(startSeed(startTraffic));
  const pr = await X.proposeExperiment(db, { sku: "KK-QUIET2", lever: "title", change_text: "description: Quiet", policy_flags: { listing_lever: "ebay_description" } });
  if (pr.ok || pr.refused !== "visibility_first") throw new Error(JSON.stringify(pr));
});
await checkAsync("p3 start gate: visibility step (category) not gated on a quiet listing", async () => {
  const db = db67(startSeed(startTraffic));
  const pr = await X.proposeExperiment(db, { sku: "KK-QUIET2", lever: "category", change_text: "category: 1 -> 2" });
  if (!pr.ok) throw new Error(JSON.stringify(pr));
});
await checkAsync("p3 start gate: matched proposal on quiet listing refused, proposal stays proposed", async () => {
  const seed = startSeed(startTraffic);
  seed.brain_experiments = [{ id: "m1", sku: "KK-QUIET2", lever: "price", status: "proposed", decision_id: null, window_days: 21, is_test: false, change_text: "price: 1 -> 2" }];
  const db = db67(seed);
  const pr = await X.proposeOrMatchExperiment(db, "m1", { sku: "KK-QUIET2", lever: "price", change_text: "price: 1 -> 2" });
  if (pr.ok || pr.refused !== "visibility_first") throw new Error(JSON.stringify(pr));
  eq(db.tables.brain_experiments[0].status, "proposed");
});
await checkAsync("p3 start gate: caller pre-write check refuses quiet, allows busy; dry log=false writes nothing", async () => {
  const db = db67(startSeed(startTraffic));
  const q = await X.startGateForWrite(db, { sku: "KK-QUIET2", lever: "image", change_kind: "crop", log: false });
  eq(q.allowed, false); eq(q.hold_reason, "visibility_first"); eq(db.writes.length, 0);
  const b = await X.startGateForWrite(db, { sku: "KK-BUSY", lever: "price" });
  eq(b.allowed, true);
});


// ---- Store-sized start gate (Justin 2026-12-23) ----
check("store gate: title/photo/description pass at >= 300 impressions / 30d even with few clicks; fail below", () => {
  // 10 days, 100 impressions total = 300 / 30d pace; 2 search clicks would have failed the old 40-click gate.
  const hi = days("2026-12-13", 10, { impressions: 10, search_views: 0.2, views: 0 });
  for (const step of ["click", "conversion"]) { const g = S.startGate({ step, rows: hi, as_of: "2026-12-22", imported_days: 10 }); eq(g.allowed, true, step); }
  const lo = days("2026-12-13", 10, { impressions: 9, search_views: 3, views: 3 });
  for (const step of ["click", "conversion"]) { const g = S.startGate({ step, rows: lo, as_of: "2026-12-22", imported_days: 10 }); eq(g.allowed, false, step); eq(g.hold_reason, "visibility_first"); }
});
check("store gate: price/ads/Best Offer/bundle pass at >= 15 views / 30d; 0-view and invisible listings stay gated", () => {
  // KK-0046-like: 9 views over 10 days = 27 / 30d; KK-0010-like: 6 views = 18 / 30d.
  for (const v of [9, 6, 5]) { const g = S.startGate({ step: "money", rows: days("2026-12-13", 10, { impressions: 40, views: v / 10 }), as_of: "2026-12-22", imported_days: 10 }); eq(g.allowed, true, "views " + v); }
  eq(S.startGate({ step: "money", rows: days("2026-12-13", 10, { impressions: 40, views: 0.4 }), as_of: "2026-12-22", imported_days: 10 }).allowed, false, "12 views / 30d");
  eq(S.startGate({ step: "money", rows: days("2026-12-13", 10, { impressions: 400, views: 0 }), as_of: "2026-12-22", imported_days: 10 }).allowed, false, "0 views");
  // Under 100 impressions / 30d stays visibility_first even with views.
  eq(S.startGate({ step: "money", rows: days("2026-12-13", 10, { impressions: 3, views: 2 }), as_of: "2026-12-22", imported_days: 10 }).allowed, false, "invisible");
  eq(S.startGate({ step: "visibility", rows: [], as_of: "2026-12-22" }).allowed, true);
});

// ---- Revive proposed bundle row must not self-block the pack (KK-0010 / KK-0028) ----
{
  const DM = await import(pathToFileURL(join(SHARED, "listingDiagnosisMode.ts")).href);
  const BC = await import(pathToFileURL(join(SHARED, "bundleListingCreate.ts")).href);
  const reviveRow = { id: "r1", sku: "KK-1001", lever: "bundle", status: "proposed", is_test: false, policy_flags: { revive: true, revive_route: "plan53_bundle_mark" } };
  check("revive bundle queue row detected; active bundle / other proposed rows are not", () => {
    for (const F of [DM.isReviveBundleQueueRow, BC.isReviveBundleQueueRow]) {
      eq(F(reviveRow), true);
      eq(F({ ...reviveRow, status: "active" }), false);
      eq(F({ ...reviveRow, lever: "title" }), false);
      eq(F({ ...reviveRow, policy_flags: { revive: true, revive_route: "proposal_only" } }), false);
      eq(F({ ...reviveRow, policy_flags: null }), false);
    }
  });
  check("diagnosis: Revive proposed bundle row does not stamp open_experiment; a real open experiment still does", () => {
    const src = { experiments: [reviveRow] };
    const f1 = DM.buildListingFacts({ ...src, products: [{ id: "p1", code: "KK-1001", ebay_sku: "KK-1001", ebay_status: "active", ebay_listing_id: "L1", ebay_do_not_list: false, site_only_backorder: false, is_active: true }] }, new Date("2026-12-23T08:15:00Z")).find((f) => f.sku === "KK-1001");
    eq(f1 ? f1.open_experiment : "no-facts", null);
    const f2 = DM.buildListingFacts({ products: [{ id: "p1", code: "KK-1001", ebay_sku: "KK-1001", ebay_status: "active", ebay_listing_id: "L1", ebay_do_not_list: false, site_only_backorder: false, is_active: true }], experiments: [reviveRow, { id: "a1", sku: "KK-1001", lever: "title", status: "active", is_test: false }] }, new Date("2026-12-23T08:15:00Z")).find((f) => f.sku === "KK-1001");
    eq(f2.open_experiment && f2.open_experiment.lever, "title");
    const f3 = DM.buildListingFacts({ products: [{ id: "p1", code: "KK-1001", ebay_sku: "KK-1001", ebay_status: "active", ebay_listing_id: "L1", ebay_do_not_list: false, site_only_backorder: false, is_active: true }], experiments: [{ ...reviveRow, status: "active" }] }, new Date("2026-12-23T08:15:00Z")).find((f) => f.sku === "KK-1001");
    eq(f3.open_experiment && f3.open_experiment.lever, "bundle");
  });
  check("bundle builder ignores only the single's own Revive proposed bundle row", () => {
    const src = read(join(SHARED, "bundleListingCreate.ts"));
    if (!src.includes("isReviveBundleQueueRow(r)")) throw new Error("bundle open-experiment guard not updated");
    if (!src.includes("select(\"sku, lever, status, policy_flags\")")) throw new Error("bundle guard does not read lever/status/policy_flags");
  });
}
for (const r of results) console.log(r);
console.log((failed ? "FAILED" : "PASSED") + ": " + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
