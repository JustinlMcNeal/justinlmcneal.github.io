#!/usr/bin/env node
// KK Brain plan 70 phase 5 selftest -- diagnosis wiring (search CTR, smoothing, exhaustion,
// lever split, priority_score, RULES_VERSION = 2, and agent review blocking).
// Pure: fake facts + fake writer only. No network, eBay, model, or DB.
// Run: node scripts/brain/70-diagnosis-ctr-selftest.mjs
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const D = await import(pathToFileURL(join(ROOT, "supabase", "functions", "_shared", "listingDiagnosisCore.ts")).href);
const M = await import(pathToFileURL(join(ROOT, "supabase", "functions", "_shared", "listingDiagnosisMode.ts")).href);

let failed = 0, passed = 0;
const out = [];
async function check(name, fn) {
  try { if ((await fn()) === false) throw new Error("assertion false"); passed++; out.push("ok   " + name); }
  catch (e) { failed++; out.push("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m ? m + ": " : "") + JSON.stringify(a) + " != " + JSON.stringify(b)); };

const NOW = new Date("2026-12-21T08:00:00Z");
const day = (n) => new Date(Date.UTC(2026, 11, 20) - n * 86400000).toISOString().slice(0, 10);

function baseSources(products, extra = {}) {
  const variants = products.map((p) => ({ product_id: p.id, is_active: true, stock: 5, unit_cost_override_cents: null, weight_g_override: null }));
  const listing_health = products.map((p) => ({ sku: p.code, ebay_status: "active", ebay_listing_id: p.ebay_listing_id, cache_available_qty: 5, ebay_units_30d: p._sales ?? 0 }));
  const visibility = products.map((p) => ({
    sku: p.code, listing_id: p.ebay_listing_id, impressions_30d: p._imp ?? 900, views_30d: p._views ?? 12,
    ctr_30d: p._total_ctr ?? 0.013, transactions_30d: p._sales ?? 0, units_30d: p._sales ?? 0,
    cohort: "A", best_quartile_ctr: p._cohort_ctr ?? 0.01, site_stock: 5,
  }));
  const traffic_days = [];
  for (const p of products) {
    const nDays = p._imported_days ?? 15;
    for (let i = 0; i < nDays; i++) {
      traffic_days.push({
        listing_id: p.ebay_listing_id, product_code: p.code, metric_date: day(i),
        impressions: 300, views: 30, search_impressions: 200, search_views: 15, click_through_rate: 0.10, transactions: 2,
      });
    }
  }
  return {
    products, variants, listing_health, visibility,
    visibility_findings: [],
    traffic_summary: products.map((p) => ({ scope: "product", product_code: p.code, ebay_impressions_30d: p._imp ?? 900, ebay_views_30d: p._views ?? 12 })),
    traffic_days,
    scores: products.map((p) => ({ sku: p.code, platform: "ebay", state: "scored", score: 50 })),
    label_cost: products.map((p) => ({ sku: p.code, avg_label_cents: 450, product_weight_g: 100 })),
    profit_unit: products.map((p) => ({ sku: p.code, channel: "ebay", profit_per_unit_cents: p._profit_cents ?? 500, settled_units: 2 })),
    order_parts: [],
    experiments: [],
    family_members: [],
    family_refusals: [],
    ctr_config: null,
    search_ctr_30d: extra.search_ctr_30d ?? [],
    search_ctr_benchmark: extra.search_ctr_benchmark ?? [
      { basis: "store", group_key: "store", listing_count: 5, p75_search_ctr: 0.020, pooled_search_ctr: 0.012, meets_min: true },
      { basis: "category", group_key: "45230", listing_count: 4, p75_search_ctr: 0.022, pooled_search_ctr: 0.014, meets_min: true },
    ],
    closed_experiments: extra.closed_experiments ?? [],
    ...extra,
  };
}

const prod = (id, code, lid, x = {}) => ({
  id, code, ebay_sku: code, ebay_status: "active", ebay_listing_id: lid, ebay_item_group_key: null,
  ebay_category_id: "45230", ebay_do_not_list: false, site_only_backorder: false,
  ebay_price_cents: 2200, price: 22, ebay_ad_rate_pct: 0, unit_cost: 3, weight_g: 100, is_active: true, ...x,
});

// Plan 70 set RULES_VERSION 2; plan 71 phase 6 bumped it to 3.
await check("RULES_VERSION is 3 (plan 70 v2 + plan 71 market comps)", () => { eq(M.RULES_VERSION, 3); });

await check("KK-0070 leaves healthy: ok smoothed search CTR + views >= 10 + 0 sales -> low_conversion (ctr_ok, gallery)", async () => {
  const src = baseSources(
    [prod("p70", "KK-0070", "L70", { _views: 12, _sales: 0, _profit_cents: 493, _total_ctr: 0.0038, _cohort_ctr: 0.0031 })],
    { search_ctr_30d: [{ listing_id: "L70", product_code: "KK-0070", ebay_category_id: "45230", search_impressions_30d: 370, search_views_30d: 8, search_days: 8, search_ctr_30d: 0.021622, usable: true }] },
  );
  const res = await M.runListingDiagnose({ loadSources: async () => src, writeDiagnoses: async () => 0 }, { dryRun: true, now: NOW });
  const row = res.body.diagnoses[0];
  eq([row.cause, row.lever], ["low_conversion", "description"]);
  if (!row.evidence.flags.includes("ctr_ok")) throw new Error("missing ctr_ok flag: " + JSON.stringify(row.evidence.flags));
  eq(row.evidence.photo_target, "gallery");
  eq(row.evidence.ctr_basis, "category:45230");
  eq(row.evidence.search_ctr, 0.021622);
  if (!(row.evidence.smoothed_search_ctr > 0.0154)) throw new Error("unexpected smoothed CTR: " + row.evidence.smoothed_search_ctr);
  eq(row.priority_score, 39.44);
  eq(row.evidence.priority.score, 39.44);
});

await check("105-impression listing falls back instead of flipping on 1 vs 2 clicks", async () => {
  const runClicks = async (clicks) => {
    const src = baseSources(
      [prod("p1", "KK-105", "L105", { _views: 12, _sales: 2, _total_ctr: 0.012, _cohort_ctr: 0.010 })],
      { search_ctr_30d: [{ listing_id: "L105", product_code: "KK-105", ebay_category_id: "45230", search_impressions_30d: 105, search_views_30d: clicks, search_days: 8, search_ctr_30d: clicks / 105, usable: false }] },
    );
    const res = await M.runListingDiagnose({ loadSources: async () => src, writeDiagnoses: async () => 0 }, { dryRun: true, now: NOW });
    return res.body.diagnoses[0];
  };
  const r1 = await runClicks(1), r2 = await runClicks(2);
  eq([r1.cause, r1.evidence.ctr_basis, r1.evidence.ctr_thin], ["healthy", "total_fallback", true]);
  eq([r2.cause, r2.evidence.ctr_basis, r2.evidence.ctr_thin], ["healthy", "total_fallback", true]);
});

await check("thin data (< 7 search days) falls back to total-CTR rule", async () => {
  const src = baseSources(
    [prod("p2", "KK-THIN", "LT1", { _views: 4, _sales: 1, _total_ctr: 0.004, _cohort_ctr: 0.010 })],
    { search_ctr_30d: [{ listing_id: "LT1", product_code: "KK-THIN", ebay_category_id: "45230", search_impressions_30d: 300, search_views_30d: 1, search_days: 5, search_ctr_30d: 0.003333, usable: false }] },
  );
  const res = await M.runListingDiagnose({ loadSources: async () => src, writeDiagnoses: async () => 0 }, { dryRun: true, now: NOW });
  const row = res.body.diagnoses[0];
  eq([row.cause, row.lever, row.evidence.ctr_basis, row.evidence.ctr_thin, row.evidence.photo_target], ["low_ctr", "photos", "total_fallback", true, "hero"]);
});

await check("exhausted listing names low_conversion (ctr_exhausted), keeps gallery photos open when description frozen", async () => {
  const closed = [
    { id: "e1", sku: "KK-EXH", lever: "image", change_text: "crop", policy_flags: { edit: "crop" }, status: "reverted", is_test: false, closed_at: "2026-11-25T10:00:00Z" },
    { id: "e2", sku: "KK-EXH", lever: "title", change_text: "title keyword refresh", policy_flags: { listing_lever: "title" }, status: "inconclusive", is_test: false, closed_at: "2026-12-10T10:00:00Z" },
  ];
  const src = baseSources(
    [prod("pe", "KK-EXH", "LE1", { _views: 5, _sales: 0 })],
    {
      search_ctr_30d: [{ listing_id: "LE1", product_code: "KK-EXH", ebay_category_id: "45230", search_impressions_30d: 350, search_views_30d: 1, search_days: 10, search_ctr_30d: 0.002857, usable: true }],
      closed_experiments: closed,
      family_members: [{ sku: "KK-EXH", family_key: "FAM1", role: "member" }],
      family_refusals: [{ family_key: "FAM1", lever: "description", active: true, is_test: false }],
    },
  );
  const res = await M.runListingDiagnose({ loadSources: async () => src, writeDiagnoses: async () => 0 }, { dryRun: true, now: NOW });
  const row = res.body.diagnoses[0];
  eq([row.cause, row.lever, row.evidence.photo_target], ["low_conversion", "photos", "gallery"]);
  if (!row.evidence.flags.includes("ctr_exhausted")) throw new Error("missing ctr_exhausted flag");
  eq(row.evidence.exhaustion.exhausted, true);
  eq(row.evidence.exhaustion.failed_levers, ["hero_photo", "title"]);
});

await check("two description edits do NOT exhaust CTR (even when stored under lever title)", async () => {
  const closed = [
    { id: "d1", sku: "KK-DESC", lever: "title", change_text: "description rewrite", policy_flags: { edit: "description" }, status: "reverted", is_test: false, closed_at: "2026-11-25T10:00:00Z" },
    { id: "d2", sku: "KK-DESC", lever: "description", change_text: "description bullets", policy_flags: { listing_lever: "description" }, status: "inconclusive", is_test: false, closed_at: "2026-12-10T10:00:00Z" },
  ];
  const src = baseSources(
    [prod("pd", "KK-DESC", "LD1", { _views: 5, _sales: 0 })],
    {
      search_ctr_30d: [{ listing_id: "LD1", product_code: "KK-DESC", ebay_category_id: "45230", search_impressions_30d: 350, search_views_30d: 1, search_days: 10, search_ctr_30d: 0.002857, usable: true }],
      closed_experiments: closed,
    },
  );
  const res = await M.runListingDiagnose({ loadSources: async () => src, writeDiagnoses: async () => 0 }, { dryRun: true, now: NOW });
  const row = res.body.diagnoses[0];
  eq([row.cause, row.lever, row.evidence.photo_target, row.evidence.exhaustion.exhausted], ["low_ctr", "photos", "hero", false]);
});

await check("KK Listings review cannot re-pick a CTR-blocked lever", () => {
  const l = {
    sku: "KK-REV", ebay_listing_id: "LR1", ebay_qty: 3, kk_stock: 3,
    price_usd: 22, floor_usd: 15, profit_per_unit_usd: 6, on_site: true,
    traffic: {
      impressions_30d: 900, impressions_low: 50, views_30d: 12, sales_30d: 0,
      search_impressions_30d: 350, search_views_30d: 1, search_days: 10,
      search_ctr: 0.002857, smoothed_search_ctr: 0.0053,
      ctr_benchmark: 0.022, ctr_floor: 0.015, ctr_basis: "category:45230",
      ctr_exhausted: false, failed_ctr_levers: ["hero_photo"],
    },
  };
  const ranked = D.rankCatalog([l]);
  // Hero photo already failed once -> diagnosis picks title, not photos.
  eq([ranked[0].cause, ranked[0].lever], ["low_ctr", "title"]);
  // Review tries to switch back to photos -> blocked as ctr_exhausted.
  const rev = D.applyAgentReview(ranked, { lever_changes: [{ sku: "KK-REV", lever: "photos", reason: "retry hero" }] }, {});
  eq(rev.ranked[0].lever, "title");
  eq(rev.ignored, ["lever:KK-REV:ctr_exhausted"]);
});

await check("higher priority_score ranks first even with lower expected_profit_usd", () => {
  const highPriorityLowProfit = {
    sku: "KK-HI-PRI", ebay_listing_id: "LP1", ebay_qty: 3, kk_stock: 3,
    price_usd: 22, floor_usd: 15, profit_per_unit_usd: 4, on_site: true,
    traffic: {
      impressions_30d: 1200, impressions_low: 50, views_30d: 15, sales_30d: 0, imported_days: 15,
      search_impressions_30d: 400, search_views_30d: 10, search_days: 10,
      search_ctr: 0.025, smoothed_search_ctr: 0.0228,
      ctr_benchmark: 0.020, ctr_floor: 0.015, ctr_basis: "store",
    },
  }; // low_conversion: priority = 10 * 4 = 40, expected_profit = 4
  const lowPriorityHighProfit = {
    sku: "KK-HI-EXP", ebay_listing_id: "LP2", ebay_qty: 3, kk_stock: 3,
    price_usd: 14, floor_usd: 15, profit_per_unit_usd: 12, on_site: true,
    traffic: { impressions_30d: 900, impressions_low: 50, views_30d: 10, sales_30d: 1 },
  }; // under_floor: priority = expected_profit = 13
  const ranked = D.rankCatalog([lowPriorityHighProfit, highPriorityLowProfit]);
  eq(ranked.map((x) => x.sku), ["KK-HI-PRI", "KK-HI-EXP"]);
  eq([ranked[0].rank, ranked[1].rank], [1, 2]);
  if (!(ranked[0].priority_score > ranked[1].priority_score)) throw new Error("priority order wrong");
});

console.log(out.join("\n"));
console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
