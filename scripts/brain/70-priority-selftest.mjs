#!/usr/bin/env node
// KK Brain plan 70 phase 3 -- diagnosis priority selftest.
// Module: supabase/functions/_shared/listingPriorityCore.ts. Pure. No network, eBay, model, or DB.
// Run: node scripts/brain/70-priority-selftest.mjs
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const MOD_PATH = join(ROOT, "supabase", "functions", "_shared", "listingPriorityCore.ts");
const SRC = readFileSync(MOD_PATH, "utf8");
const Q = await import(pathToFileURL(MOD_PATH).href);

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

const P = Q;
check("low_ctr: more impressions x same gap ranks first", () => {
  const a = P.priorityScore("low_ctr", { search_impressions_30d: 400, smoothed_search_ctr: 0.01, ctr_benchmark: 0.01524, ctr_floor: 0.015 });
  const b = P.priorityScore("low_ctr", { search_impressions_30d: 200, smoothed_search_ctr: 0.01, ctr_benchmark: 0.01524, ctr_floor: 0.015 });
  eq([a, b], [2.096, 1.048]);
  if (!(a > b)) throw new Error("order");
});
check("low_ctr: zero gap (at or above target) scores 0", () => {
  eq(P.priorityScore("low_ctr", { search_impressions_30d: 400, smoothed_search_ctr: 0.02, ctr_benchmark: 0.01524, ctr_floor: 0.015 }), 0);
});
check("low_ctr target uses max(benchmark, floor)", () => {
  eq(P.priorityScore("low_ctr", { search_impressions_30d: 1000, smoothed_search_ctr: 0.01, ctr_benchmark: 0.01, ctr_floor: 0.015 }), 5);
});
check("low_conversion: 500 warm views beats 50", () => {
  const a = P.priorityScore("low_conversion", { search_views_30d: 500, profit_per_unit_usd: 4.93 });
  const b = P.priorityScore("low_conversion", { search_views_30d: 50, profit_per_unit_usd: 4.93 });
  eq([a, b], [2465, 246.5]);
});
check("low_conversion: KK-0070 8 x 4.93 = 39.44 at weight 1; weight scales", () => {
  eq(P.priorityScore("low_conversion", { search_views_30d: 8, views_30d: 15, profit_per_unit_usd: 4.93 }), 39.44);
  eq(P.priorityScore("low_conversion", { search_views_30d: 8, profit_per_unit_usd: 4.93 }, { priority_funnel_weight: 0.25 }), 9.86);
});
check("low_conversion: margin proxy and thin_margin_usd fallback", () => {
  eq(P.priorityScore("low_conversion", { views_30d: 10, profit_per_unit_usd: 0 }), 20, "default $2 bar, views_30d when no search views");
  eq(P.priorityScore("low_conversion", { search_views_30d: 10, profit_per_unit_usd: -1, thin_margin_usd: 3 }), 30);
  eq(P.priorityScore("low_conversion", { search_views_30d: 10 }, { thin_margin_usd: 2.5 }), 25);
});
check("other causes keep expected_profit_usd; missing input -> 0; 4 dp", () => {
  eq(P.priorityScore("label_cost", { expected_profit_usd: 13.98 }), 13.98);
  eq(P.priorityScore("stock_mismatch", {}), 0);
  eq(P.priorityScore("low_ctr", { search_impressions_30d: 300 }), 0);
  eq(P.priorityScore("low_conversion", { profit_per_unit_usd: 5 }), 0);
  eq(P.priorityScore(null, null), 0);
  eq(P.priorityScore("low_ctr", { search_impressions_30d: 333, smoothed_search_ctr: 0.0123456, ctr_floor: 0.015 }), 0.8839);
});
check("ties break by expected profit then sku", () => {
  const rows = [
    { sku: "KK-0002", priority_score: 5, expected_profit_usd: 1 },
    { sku: "KK-0001", priority_score: 5, expected_profit_usd: 1 },
    { sku: "KK-0003", priority_score: 5, expected_profit_usd: 2 },
  ];
  eq(rows.slice().sort(P.comparePriority).map((r) => r.sku), ["KK-0003", "KK-0001", "KK-0002"]);
});
check("same input in any order gives the same order", () => {
  const rows = [
    { sku: "KK-0070", priority_score: 39.44, expected_profit_usd: 0 },
    { sku: "KK-0067", priority_score: 2.84, expected_profit_usd: 0 },
    { sku: "KK-0017", priority_score: 2.7, expected_profit_usd: 0 },
    { sku: "KK-A", priority_score: 13.98, expected_profit_usd: 13.98 },
    { sku: "KK-B", priority_score: 0, expected_profit_usd: 0 },
    { sku: "KK-C", priority_score: null, expected_profit_usd: null },
  ];
  const want = ["KK-0070", "KK-A", "KK-0067", "KK-0017", "KK-B", "KK-C"];
  let seed = 7;
  for (let n = 0; n < 50; n++) {
    const s = rows.slice();
    for (let i = s.length - 1; i > 0; i--) { seed = (seed * 1103515245 + 12345) % 2147483648; const j = seed % (i + 1); [s[i], s[j]] = [s[j], s[i]]; }
    eq(s.sort(P.comparePriority).map((r) => r.sku), want);
  }
});

for (const l of out) console.log(l);
console.log((failed ? "FAILED " : "PASSED ") + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
