#!/usr/bin/env node
// KK Brain plan 70 phase 3 -- search-CTR benchmark selftest.
// Module: supabase/functions/_shared/listingCtrBenchmarkCore.ts. Pure. No network, eBay, model, or DB.
// Run: node scripts/brain/70-ctr-benchmark-selftest.mjs
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const MOD_PATH = join(ROOT, "supabase", "functions", "_shared", "listingCtrBenchmarkCore.ts");
const SRC = readFileSync(MOD_PATH, "utf8");
const C = await import(pathToFileURL(MOD_PATH).href);

let failed = 0, passed = 0;
const out = [];
function check(name, fn) {
  try { if (fn() === false) throw new Error("assertion false"); passed++; out.push("ok   " + name); }
  catch (e) { failed++; out.push("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m ? m + ": " : "") + JSON.stringify(a) + " != " + JSON.stringify(b)); };
const near = (a, b, m, eps = 1e-6) => { if (typeof a !== "number" || Math.abs(a - b) > eps) throw new Error((m ? m + ": " : "") + a + " !~ " + b); };

const CODE = SRC.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
check("module is pure (no imports, Deno, node:, fetch, SQL client)", () => {
  if (/^\s*import\s/m.test(CODE)) throw new Error("has import");
  if (/\bDeno\b|node:|\bfetch\s*\(|\brequire\s*\(|createClient|\.from\(\s*"/.test(CODE)) throw new Error("has I/O token");
});

const B = C;
const cfg = B.DEFAULT_CTR_CONFIG;
const days = (n, imp, views, start = 1) => Array.from({ length: n }, (_, i) => ({
  day: "2026-12-" + String(start + i).padStart(2, "0"),
  search_impressions: i === 0 ? imp - Math.floor(imp / n) * (n - 1) : Math.floor(imp / n),
  search_views: i === 0 ? views : 0,
}));
const groups = [
  { basis: "store", group_key: null, listing_count: 5, p75_search_ctr: 0.01524, pooled_search_ctr: 0.01194 },
  { basis: "category", group_key: "45230", listing_count: 4, p75_search_ctr: 0.01684, pooled_search_ctr: 0.0125 },
  { basis: "category", group_key: "45237", listing_count: 0, p75_search_ctr: null, pooled_search_ctr: null },
  { basis: "category", group_key: "175662", listing_count: 3, p75_search_ctr: 0.03, pooled_search_ctr: 0.02 },
];
const judge = (d, cat) => {
  const facts = B.searchCtrFacts(d, cfg.search_window_days, cfg);
  const pick = B.pickBenchmark({ ebay_category_id: cat }, groups, cfg);
  const floor = B.effectiveFloor(0.01524, cfg);
  return B.classifyCtr({ facts, pick, floor, cfg });
};

check("DEFAULT_CTR_CONFIG matches phase 2 table defaults", () => eq(
  [cfg.min_search_days, cfg.min_search_impressions, cfg.bayes_prior_impressions, cfg.ctr_floor_start, cfg.ctr_floor_target,
   cfg.zero_sales_min_views, cfg.ctr_exhaust_window_days, cfg.ctr_exhaust_max_fails, cfg.ctr_floor_ramp,
   cfg.min_category_listings, cfg.search_window_days, cfg.priority_funnel_weight],
  [7, 200, 100, 0.015, 0.02, 10, 90, 2, 0.6, 4, 30, 1]));
check("resolveCtrConfig: numeric strings merge, bad values ignored, missing row -> defaults", () => {
  const c = B.resolveCtrConfig({ min_search_impressions: "250", ctr_floor_start: "x", bayes_prior_impressions: -1 });
  eq([c.min_search_impressions, c.ctr_floor_start, c.bayes_prior_impressions], [250, 0.015, 100]);
  eq(B.resolveCtrConfig(null), { ...cfg });
});
check("6 days of data falls back (total_fallback, ctr_thin)", () => {
  const v = judge(days(6, 400, 8), "45230");
  eq([v.status, v.ctr_basis, v.ctr_thin, v.reason, v.smoothed_search_ctr], ["no_data", "total_fallback", true, "thin_search_data", null]);
});
check("0 impressions -> no_data, raw null", () => {
  const v = judge(days(8, 0, 0), "45230");
  eq([v.status, v.ctr_basis, v.search_ctr], ["no_data", "total_fallback", null]);
  eq(B.classifyCtr({ facts: B.searchCtrFacts([], 30, cfg), pick: null, floor: 0.015, cfg }).status, "no_data");
});
check("150 impressions (under 200) falls back", () => eq(judge(days(8, 150, 3), "45230").ctr_basis, "total_fallback"));
check("105-impression listing never judged; 1 vs 2 clicks give the same fallback", () => {
  const a = judge(days(8, 105, 1), "45237"), b = judge(days(8, 105, 2), "45237");
  eq([a.status, a.ctr_basis, a.ctr_thin], ["no_data", "total_fallback", true]);
  eq([b.status, b.ctr_basis, b.ctr_thin], [a.status, a.ctr_basis, a.ctr_thin]);
});
check("at 250 impressions one extra click moves smoothed less than raw", () => {
  const a = judge(days(8, 250, 3), "45230"), b = judge(days(8, 250, 4), "45230");
  const dRaw = b.search_ctr - a.search_ctr, dSm = b.smoothed_search_ctr - a.smoothed_search_ctr;
  near(dRaw, 1 / 250, "raw delta"); near(dSm, 1 / 350, "smoothed delta");
  if (!(dSm < dRaw && dSm > 0)) throw new Error("smoothed delta not smaller");
});
check("smoothSearchCtr formula", () => {
  near(B.smoothSearchCtr(8, 311, 0.0125, 100), (8 + 1.25) / 411);
  eq(B.smoothSearchCtr(0, 0, 0.01, 0), null);
});
check("category with 3 usable -> store; with 4 -> category", () => {
  eq(B.pickBenchmark({ ebay_category_id: "175662" }, groups, cfg).ctr_basis, "store");
  const p = B.pickBenchmark({ ebay_category_id: 45230 }, groups, cfg);
  eq([p.ctr_basis, p.benchmark, p.prior_ctr], ["category:45230", 0.01684, 0.0125]);
  eq(B.pickBenchmark({ ebay_category_id: null }, groups, cfg).ctr_basis, "store");
  eq(B.pickBenchmark({ ebay_category_id: "1" }, [], cfg), null);
});
check("floor ramp clamps 1.5%..2.0% and binds the threshold", () => {
  near(B.effectiveFloor(0.01524, cfg), 0.015);
  near(B.effectiveFloor(0.03, cfg), 0.018);
  near(B.effectiveFloor(0.05, cfg), 0.02);
  near(B.effectiveFloor(null, cfg), 0.015);
  near(B.ctrThreshold(0.01684, 0.015), 0.015, "floor binds (0.7 x 1.684% = 1.179%)");
  near(B.ctrThreshold(0.04, 0.015), 0.028, "benchmark binds");
  near(B.ctrThreshold(null, 0.015), 0.015);
});
check("KK-0070: 8 / 311 = 2.57% raw, category 45230 -> ok (not low, not strong)", () => {
  const v = judge(days(8, 311, 8), "45230");
  near(v.search_ctr, Math.round((8 / 311) * 1e6) / 1e6);
  near(v.smoothed_search_ctr, Math.round(((8 + 1.25) / 411) * 1e6) / 1e6);
  eq([v.status, v.ctr_basis, v.ctr_thin, v.benchmark], ["ok", "category:45230", false, 0.01684]);
  near(v.threshold, 0.015); near(v.target_ctr, 0.01684); near(v.strong_at, 0.02526);
});
check("KK_0064: 1 / 113 over 8 days, category 45237 (0 usable) -> total_fallback", () => {
  const v = judge(days(8, 113, 1), "45237");
  eq([v.status, v.ctr_basis, v.ctr_thin, v.search_impressions_30d, v.search_views_30d], ["no_data", "total_fallback", true, 113, 1]);
  near(v.search_ctr, Math.round((1 / 113) * 1e6) / 1e6);
});
check("low and strong on the smoothed CTR; raw and smoothed both returned", () => {
  const low = judge(days(8, 242, 0), "45237");
  eq([low.status, low.ctr_basis], ["low", "store"]);
  near(low.search_ctr, 0); near(low.smoothed_search_ctr, Math.round(((100 * 0.01194) / 342) * 1e6) / 1e6);
  const strong = judge(days(8, 400, 12), "45230");
  eq(strong.status, "strong");
  if (!("search_ctr" in strong && "smoothed_search_ctr" in strong)) throw new Error("missing fields");
});
check("usable but no benchmark group -> fallback with reason no_benchmark", () => {
  const facts = B.searchCtrFacts(days(8, 300, 6), 30, cfg);
  const v = B.classifyCtr({ facts, pick: null, floor: 0.015, cfg });
  eq([v.status, v.ctr_basis, v.ctr_thin, v.reason], ["no_data", "total_fallback", false, "no_benchmark"]);
});
check("searchCtrFacts: window by newest day, null-search days skipped", () => {
  const d = [
    { day: "2026-10-01", search_impressions: 500, search_views: 50 },
    { day: "2026-12-20", search_impressions: 100, search_views: 1 },
    { day: "2026-12-19", search_impressions: null, search_views: null },
    { day: "2026-12-18", search_impressions: 120, search_views: 2 },
  ];
  const f = B.searchCtrFacts(d, 30, cfg);
  eq([f.search_impressions_30d, f.search_views_30d, f.search_days, f.usable], [220, 3, 2, false]);
});

for (const l of out) console.log(l);
console.log((failed ? "FAILED " : "PASSED ") + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
