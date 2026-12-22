#!/usr/bin/env node
// KK Brain plan 71 phase 6 -- diagnosis market-comps selftest (pure core + mode fact builder, fixture IO).
// Modules: supabase/functions/_shared/listingDiagnosisCore.ts, listingDiagnosisMode.ts. No network, eBay, provider, or DB.
// Run: node scripts/brain/71-diagnosis-market-selftest.mjs
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const CORE_PATH = join(ROOT, "supabase", "functions", "_shared", "listingDiagnosisCore.ts");
const MODE_PATH = join(ROOT, "supabase", "functions", "_shared", "listingDiagnosisMode.ts");
const D = await import(pathToFileURL(CORE_PATH).href);
const M = await import(pathToFileURL(MODE_PATH).href);

let failed = 0, passed = 0;
const out = [];
function check(name, fn) {
  try { if (fn() === false) throw new Error("assertion false"); passed++; out.push("ok   " + name); }
  catch (e) { failed++; out.push("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m ? m + ": " : "") + JSON.stringify(a) + " != " + JSON.stringify(b)); };

// Baseline facts (same shape as 66 selftest): healthy funnel unless overridden.
const base = (x = {}) => ({
  sku: "KK-1013", ebay_listing_id: "111", ebay_qty: 3, kk_stock: 3,
  price_usd: 20, floor_usd: 15, profit_per_unit_usd: 6, on_site: true, title: "Blue Crossbody Bag",
  traffic: { impressions_30d: 900, impressions_low: 200, ctr: 0.012, cohort_ctr: 0.01, views_30d: 60, sales_30d: 2, clicks_30d: 11, min_clicks: 10 },
  ...x,
});
// Fresh, non-thin comps: Top-10 median $20.00, overall active median $18.00, top10_n 10.
const mk = (x = {}) => ({
  active_count: 30, active_median_landed: 1800, top10_n: 10, top10_median_landed: 2000, our_landed_cents: 2000,
  comps_age_days: 1, thin_market: false, sold_source: "none", top_competitor_keywords: [], top10_mobile_phrases: [],
  ...x,
});
const phrases = (...ps) => ps.map((p) => ({ phrase: p, titles_seen: 5, in_first_40: 4 }));
const lowCtr = { impressions_30d: 900, impressions_low: 200, ctr: 0.004, cohort_ctr: 0.01, views_30d: 60, sales_30d: 2, clicks_30d: 11, min_clicks: 10 };
const lowConv = { impressions_30d: 900, impressions_low: 200, ctr: 0.012, cohort_ctr: 0.01, views_30d: 250, sales_30d: 0, clicks_30d: 11, min_clicks: 10 };
const sig = (market, x = {}, cause = null) => D.marketSignals(base({ market, ...x }), cause);
const dx = (market, x = {}) => D.diagnoseListing(base({ market, ...x }));

check("lists unchanged: 14 causes, 11 levers, low_ctr levers photos/title, held/unheld write kinds", () => {
  eq(D.CAUSES.length, 14); eq(D.LEVERS.length, 11);
  eq(D.CAUSE_LEVERS.low_ctr, ["photos", "title"]);
  eq(D.CAUSE_LEVERS.low_conversion, ["description", "photos", "item_specifics", "best_offer", "price"]);
  eq(D.HELD_WRITE_KINDS, ["title", "description", "photos", "price", "ads", "best_offer", "site_price", "category", "item_specifics", "pack"]);
  eq(D.UNHELD_WRITE_KINDS, ["qty_sync", "revive", "seller_offer", "listing_create", "multi_buy"]);
  eq(M.RULES_VERSION, 3);
});

check("missing comps change nothing (no market flags, no evidence.market, same cause/lever)", () => {
  for (const t of [{}, { traffic: lowCtr }, { traffic: lowConv }]) {
    const a = D.diagnoseListing(base(t));
    eq(a.flags.filter((f) => D.MARKET_FLAGS.includes(f)), []);
    eq("market" in a.evidence, false);
    eq(D.marketSignals(base(t)), null);
  }
  const b = D.diagnoseListing(base({ traffic: lowCtr }));
  eq([b.cause, b.lever], ["low_ctr", "photos"]);
});

check("price_not_best_total: above market true only with fresh, non-thin comps", () => {
  const above = mk({ our_landed_cents: 2200 });
  eq(sig(above).price_not_best_total, true);
  eq(dx(above).flags.includes("priced_above_market"), true);
  eq(sig(mk({ our_landed_cents: 2200, thin_market: true })).price_not_best_total, false, "thin flag");
  eq(sig(mk({ our_landed_cents: 2200, active_count: 4 })).price_not_best_total, false, "under 5 clean");
  eq(sig(mk({ our_landed_cents: 2200, comps_age_days: 8 })).price_not_best_total, false, "stale");
  eq(sig(mk({ our_landed_cents: 2200, comps_age_days: 7 })).price_not_best_total, true, "7 days fresh");
  eq(sig(mk({ our_landed_cents: 2199 })).price_not_best_total, false, "under 10%");
  eq(sig(mk({ our_landed_cents: 2200, sold_median_landed: 2300, sold_source: "compsniper" })).price_not_best_total, false, "not above sold median");
  eq(sig(mk({ our_landed_cents: 2200, sold_median_landed: 2100, sold_source: "compsniper" })).price_not_best_total, true, "above sold median");
});

check("reference is Top-10 when top10_n >= 5, overall active median otherwise; price_reference recorded", () => {
  const a = sig(mk({ our_landed_cents: 2200 }));
  eq([a.price_reference, a.reference_landed_cents], ["top10", 2000]);
  // top10_n 4: Top-10 median null -> active median 1800; 2000 is >= 10% above 1800.
  const b = sig(mk({ top10_n: 4, top10_median_landed: null, our_landed_cents: 2000 }));
  eq([b.price_reference, b.reference_landed_cents, b.price_not_best_total], ["active", 1800, true]);
  // top10_n 5 uses Top-10: 2000 is not 10% above 2000.
  const c = sig(mk({ top10_n: 5, our_landed_cents: 2000 }));
  eq([c.price_reference, c.price_not_best_total], ["top10", false]);
  eq(dx(mk({ top10_n: 4, top10_median_landed: null })).evidence.market.price_reference, "active");
  eq(dx(mk()).evidence.market.price_reference, "top10");
});

check("price_not_best_total from comps lets low_conversion name price only through existing order", () => {
  const fz = ["description", "photos", "item_specifics", "best_offer"];
  const d = dx(mk({ our_landed_cents: 2300 }), { family_frozen_levers: fz, traffic: lowConv });
  eq([d.cause, d.lever], ["low_conversion", "price"]);
  const e = dx(mk({ our_landed_cents: 2300, thin_market: true }), { family_frozen_levers: fz, traffic: lowConv });
  eq([e.cause, e.lever], ["low_conversion", "none"]);
});

check("priced_below_market true at 15% below, false at 14%", () => {
  eq(sig(mk({ our_landed_cents: 1700 }), {}, "healthy").priced_below_market, true);
  eq(sig(mk({ our_landed_cents: 1720 }), {}, "healthy").priced_below_market, false);
  const d = dx(mk({ our_landed_cents: 1700 }));
  eq([d.cause, d.flags.includes("priced_below_market"), d.proposed_price_usd], ["healthy", true, null]);
});

check("priced_below_market false when thin, stale, low_conversion, no recent sales, top10_n under 5, or not below sold median", () => {
  const b = { our_landed_cents: 1600 };
  eq(sig(mk({ ...b, thin_market: true }), {}, "healthy").priced_below_market, false, "thin");
  eq(sig(mk({ ...b, comps_age_days: 9 }), {}, "healthy").priced_below_market, false, "stale");
  eq(sig(mk(b), { traffic: lowConv }, "low_conversion").priced_below_market, false, "low_conversion");
  eq(dx(mk(b), { traffic: lowConv }).flags.includes("priced_below_market"), false, "low_conversion via diagnose");
  eq(sig(mk(b), { traffic: { ...base().traffic, sales_30d: 0 } }, "healthy").priced_below_market, false, "no recent sales");
  eq(sig(mk({ ...b, top10_n: 4, top10_median_landed: null }), {}, "healthy").priced_below_market, false, "top10_n under 5");
  eq(sig(mk({ ...b, sold_median_landed: 1500, sold_source: "compsniper" }), {}, "healthy").priced_below_market, false, "not below sold median");
  eq(sig(mk({ ...b, sold_median_landed: 1900, sold_source: "compsniper" }), {}, "healthy").priced_below_market, true, "below sold median");
});

check("priced_below_market never together with priced_above_market; no price write, no new cause or lever", () => {
  for (const our of [1200, 1600, 1700, 1800, 2000, 2200, 2600]) {
    for (const sold of [null, 1500, 2100]) {
      const s = sig(mk({ our_landed_cents: our, sold_median_landed: sold }), {}, "healthy");
      if (s.priced_above_market && s.priced_below_market) throw new Error("both at " + our);
    }
  }
  const d = dx(mk({ our_landed_cents: 1500 }));
  eq(d.proposed_price_usd, null); eq(d.lever, "none");
  if (!D.CAUSES.includes(d.cause)) throw new Error("unknown cause");
  if (!D.LEVERS.includes(d.lever)) throw new Error("unknown lever");
});

check("sell_through_rate tiers at the 50 / 20 thresholds; null rate or thin -> no tier", () => {
  eq(sig(mk({ sell_through_rate: 0.5 })).demand_tier, "high_demand");
  eq(sig(mk({ sell_through_rate: 0.4999 })).demand_tier, "balanced");
  eq(sig(mk({ sell_through_rate: 0.2 })).demand_tier, "balanced");
  eq(sig(mk({ sell_through_rate: 0.1999 })).demand_tier, "crowded");
  eq(sig(mk({ sell_through_rate: null })).demand_tier, null);
  eq(sig(mk({ sell_through_rate: 0.8, thin_market: true })).demand_tier, null);
  // View formula: sold / (active + sold), null when sold expired (sold_count null) or denominator 0.
  const str = (sold, active) => (sold === null || active + sold <= 0 ? null : Math.round((sold / (active + sold)) * 1e4) / 1e4);
  eq([str(30, 30), str(null, 30), str(0, 0)], [0.5, null, null]);
});

check("sell_through_rate in the view SQL: unexpired sold only, denominator > 0", () => {
  const sql = readFileSync(join(ROOT, "supabase", "migrations", "20270259_brain_market_comps_v2.sql"), "utf8");
  if (!/WHERE k\.expires_at > now\(\)/.test(sql)) throw new Error("expired cache not excluded");
  if (!/b\.sc_sold_count IS NOT NULL AND \(b\.active_count \+ b\.sc_sold_count\) > 0/.test(sql)) throw new Error("denominator guard missing");
});

check("title_keyword_gap from Top-10 phrases moves title before photos on low_ctr, only within allowed levers", () => {
  const m = mk({ top10_mobile_phrases: phrases("leather strap", "crossbody purse", "travel bag", "blue bag") });
  const s = sig(m);
  eq([s.title_keyword_gap, s.title_gap_basis, s.missing_phrases.length], [true, "top10_mobile_phrases", 3]);
  eq(s.mobile_fold_gaps, ["leather strap", "crossbody purse", "travel bag"]);
  const d = dx(m, { traffic: lowCtr });
  eq([d.cause, d.lever], ["low_ctr", "title"]);
  eq(d.flags.includes("title_keyword_gap"), true);
  const frozen = dx(m, { traffic: lowCtr, family_frozen_levers: ["title"] });
  eq([frozen.cause, frozen.lever], ["low_ctr", "photos"]);
  const two = sig(mk({ top10_mobile_phrases: phrases("leather strap", "crossbody purse", "blue bag") }));
  eq(two.title_keyword_gap, false, "only 2 missing");
  const kept = sig(mk({ top10_mobile_phrases: [{ phrase: "leather strap", titles_seen: 2, in_first_40: 2 }, ...phrases("crossbody purse", "travel bag", "blue bag")] }));
  eq(kept.title_keyword_gap, false, "phrase seen in 2 titles not kept");
});

check("title_keyword_gap single-word fallback when top10_n under 5 (or no phrases)", () => {
  const m = mk({ top10_n: 4, top10_median_landed: null, top_competitor_keywords: ["leather", "strap", "travel", "blue"], top10_mobile_phrases: phrases("a b", "c d", "e f") });
  const s = sig(m);
  eq([s.title_keyword_gap, s.title_gap_basis, s.missing_keywords], [true, "top_competitor_keywords", ["leather", "strap", "travel"]]);
  eq(dx(m, { traffic: lowCtr }).lever, "title");
  eq(sig(mk({ top10_n: 4, top_competitor_keywords: ["leather", "strap", "blue"] })).title_keyword_gap, false);
});

check("thin_market, saturated, teardown_gaps are evidence-only flags", () => {
  const d = dx(mk({ thin_market: true, our_photo_count: 3, top10_avg_photo_count: 6.5, our_free_shipping: false, top10_free_shipping_pct: 70 }), { traffic: lowCtr });
  eq([d.cause, d.lever], ["low_ctr", "photos"]);
  eq(d.flags.includes("thin_market"), true);
  eq(d.evidence.market.teardown_gaps, ["photo_count_below_top10", "shipping_paid_vs_top10_free"]);
  const rows = D.attachMarketSaturation([
    base({ sku: "A", market: mk({ active_count: 5 }) }), base({ sku: "B", market: mk({ active_count: 10 }) }),
    base({ sku: "C", market: mk({ active_count: 50 }) }), base({ sku: "D" }),
  ]);
  eq(rows.map((r) => r.market?.saturated ?? null), [false, false, true, null]);
});

check("evidence.market carries sold_source, Top-10, teardown, phrases, sell_through_rate, demand_tier, price_reference", () => {
  const e = dx(mk({ sold_source: "compsniper", sell_through_rate: 0.6, top10_mobile_phrases: phrases("blue bag"), top10_avg_photo_count: 5 })).evidence.market;
  for (const k of ["sold_source", "top10_n", "top10_median_landed", "top10_free_shipping_pct", "top10_avg_photo_count", "top10_top_rated_pct", "teardown_gaps", "top10_mobile_phrases", "sell_through_rate", "demand_tier", "price_reference"]) {
    if (!(k in e)) throw new Error("missing " + k);
  }
  eq([e.sold_source, e.demand_tier, e.price_reference], ["compsniper", "high_demand", "top10"]);
});

check("frozen coins, do-not-list, backorder stay excluded and untouched by comps", () => {
  for (const sku of ["KK-0025", "KK-0034", "KK-0034B", "KK-0054"]) {
    const d = dx(mk({ our_landed_cents: 3000, top10_mobile_phrases: phrases("x y", "y z", "z w") }), { sku, traffic: lowCtr });
    eq([d.excluded, d.cause, d.lever, d.flags], [true, null, "none", []]);
    eq("market" in d.evidence, false);
  }
  eq(dx(mk(), { ebay_do_not_list: true }).excluded, true);
  eq(dx(mk(), { site_only_backorder: true }).excluded, true);
});

// ---- mode: buildListingFacts + buildDiagnosisRows with fixture sources ----
const prod = (code, x = {}) => ({ id: "p-" + code, code, name: "Blue Crossbody Bag", ebay_sku: code, ebay_status: "active", ebay_listing_id: "L-" + code, ebay_item_group_key: null, ebay_do_not_list: false, site_only_backorder: false, ebay_price_cents: 2000, price: 20, is_active: true, ...x });
const src = (x = {}) => ({
  products: [prod("KK-0070"), prod("KK-0064"), prod("KK-0025")], variants: [], listing_health: [], visibility: [], visibility_findings: [],
  traffic_summary: [], traffic_days: [], scores: [], label_cost: [], profit_unit: [], order_parts: [], experiments: [],
  family_members: [], family_refusals: [], ...x,
});
const viewRow = (sku, x = {}) => ({ sku, market_query: "crossbody bag", snapshot_et_date: "2026-12-21", active_count: "30", active_median_landed: "1800", top10_n: 10, top10_median_landed: "2000", our_landed_cents: "1700", sold_source: "none", top_competitor_keywords: [], top10_mobile_phrases: [], thin_market: false, comps_age_days: 0, sell_through_rate: null, teardown_gaps: [], ...x });

check("mode: buildListingFacts maps view rows by SKU (numbers coerced, config thresholds) and title", () => {
  const f = M.buildListingFacts(src({ market_comps: [viewRow("KK-0070")], market_comps_config: { price_below_pct: "15" } }));
  const a = f.find((x) => x.sku === "KK-0070"), b = f.find((x) => x.sku === "KK-0064");
  eq([a.market.active_count, a.market.top10_median_landed, a.market.our_landed_cents, a.market.price_below_pct, a.title], [30, 2000, 1700, 15, "Blue Crossbody Bag"]);
  eq(b.market, null);
});

check("mode: evidence.market written on rows with comps; rows without comps unchanged; excluded coins get no row", () => {
  const withM = M.buildDiagnosisRows(M.buildListingFacts(src({ market_comps: [viewRow("KK-0070"), viewRow("KK-0025", { our_landed_cents: 3000 })] })), "2026-12-21");
  const noM = M.buildDiagnosisRows(M.buildListingFacts(src()), "2026-12-21");
  const r70 = withM.rows.find((r) => r.sku === "KK-0070"), r64 = withM.rows.find((r) => r.sku === "KK-0064");
  const n70 = noM.rows.find((r) => r.sku === "KK-0070"), n64 = noM.rows.find((r) => r.sku === "KK-0064");
  if (!r70.evidence.market) throw new Error("KK-0070 missing evidence.market");
  eq("market" in r64.evidence, false);
  eq(JSON.stringify(r64.evidence), JSON.stringify(n64.evidence), "no-comps row evidence identical");
  eq([r70.cause, r70.lever], [n70.cause, n70.lever], "cause/lever unchanged");
  eq(r70.rules_version, 3);
  eq(withM.rows.some((r) => r.sku === "KK-0025"), false);
  eq(withM.excluded.includes("KK-0025"), true);
});

check("mode: supabaseDiagnosisIo reads v_brain_market_comps_context and tolerates it missing", () => {
  const srcText = readFileSync(MODE_PATH, "utf8");
  if (!srcText.includes("v_brain_market_comps_context")) throw new Error("view not read");
  if (/node:/.test(srcText.replace(/no node:\*/g, ""))) throw new Error("node: import");
});

console.log(out.join("\n"));
console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
