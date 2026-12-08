#!/usr/bin/env node
// KK Brain SKU score — pure-logic self-test (brain/06-sku-score phase 3).
// Run: node scripts/brain/brain-score-selftest.mjs   (Node 24+ runs the .ts core directly)
// No network, no DB, no secrets. Prints one line per check; exits 1 on any failure.

import assert from "node:assert/strict";
import {
  COEFFICIENTS_VERSION,
  WEIGHTS,
  SETTLED_FINANCE_STATUSES,
  isSettled,
  isCancelledBeforeShip,
  ebayListingCreatedAt,
  shrinkToward50,
  buildBundlePullIndex,
  computeSkuScores,
  validateScoreRow,
  scoreDistribution,
  rankPulseItemsByScore,
} from "../../supabase/functions/_shared/brainScoreCore.ts";

let failed = 0;
let passed = 0;
let assertions = 0;
function check(name, fn) {
  try {
    fn();
    passed++;
    console.log(`ok   ${name}`);
  } catch (e) {
    failed++;
    console.log(`FAIL ${name}: ${e && e.message ? e.message : e}`);
  }
}
// Counting wrappers around node:assert/strict.
const eq = (a, b, m) => { assertions++; assert.equal(a, b, m); };
const deq = (a, b, m) => { assertions++; assert.deepEqual(a, b, m); };
const ok = (v, m) => { assertions++; assert.ok(v, m); };

// ---------------------------------------------------------------------------
// Fixture builders
// ---------------------------------------------------------------------------
const NOW = "2026-12-07T12:00:00.000Z";
const NOW_MS = Date.parse(NOW);
const daysAgo = (d) => new Date(NOW_MS - d * 86_400_000).toISOString();

let idSeq = 0;
function product(code, over = {}) {
  return {
    id: `p-${code}`,
    code,
    name: "Karry Kraze premium collectible fixture title long",
    is_active: true,
    created_at: daysAgo(200),
    ebay_status: "active",
    ebay_sku: code,
    ebay_offer_id: `off-${code}`,
    ebay_listing_id: `lst-${code}`,
    ebay_category_id: "1234",
    ebay_price_cents: 1299,
    ebay_volume_promo_id: "vp-1",
    ebay_do_not_list: false,
    gallery_count: 6,
    ebay_cache_created_at: null,
    ...over,
  };
}
function variant(productId, avail, ebayQty = null) {
  return { product_id: productId, variant_id: `v-${++idSeq}`, available_qty_nonneg: avail, ebay_current_qty: ebayQty };
}
/** n single-SKU orders of one code. */
function orders(code, n, { profit = 400, status = "complete", qty = 1, startDay = 1, stepDays = 2, refund = null, title = null } = {}) {
  const lines = [];
  const metas = [];
  for (let i = 0; i < n; i++) {
    const oid = `o-${code}-${++idSeq}`;
    lines.push({ product_code: code, kk_order_id: oid, sold_at: daysAgo(startDay + i * stepDays), quantity: qty, variant_title: title });
    const m = { kk_order_id: oid, finance_status: status, ebay_net_profit_cents: profit * qty, refund_status: null, refund_reason: null, refund_amount_cents: 0, has_unmapped_line: false };
    if (refund && refund(i)) Object.assign(m, refund(i));
    metas.push(m);
  }
  return { lines, metas };
}
function run(products, { lines = [], metas = [], variants = [], bundleRules = [], prevScores, scores7d, channelInputs } = {}) {
  const rows = computeSkuScores({ nowIso: NOW, products, salesLines: lines, orders: metas, variants, bundleRules, prevScores, scores7d, channelInputs });
  for (const r of rows) {
    const err = validateScoreRow(r);
    if (err) throw new Error(`invariant ${r.sku}/${r.platform}: ${err}`);
  }
  return rows;
}
const row = (rows, sku, platform = "ebay") => {
  const r = rows.find((x) => x.sku === sku && x.platform === platform);
  if (!r) throw new Error(`missing row ${sku}/${platform}`);
  return r;
};
function merge(...parts) {
  return { lines: parts.flatMap((p) => p.lines), metas: parts.flatMap((p) => p.metas) };
}

// ---------------------------------------------------------------------------
// Contract constants
// ---------------------------------------------------------------------------
check("coefficients version + locked weights", () => {
  eq(COEFFICIENTS_VERSION, "2026-12-v1");
  deq({ ...WEIGHTS }, { profit: 40, velocity: 25, listing: 15, stock: 15, cross: 5 });
  deq([...SETTLED_FINANCE_STATUSES], ["complete", "estimated_no_ad_fee"]);
  ok(isSettled("complete") && isSettled("estimated_no_ad_fee"));
  ok(!isSettled("pending") && !isSettled(null) && !isSettled("estimated"));
});

check("cancelled_before_ship detection (null reason on full refund = cancel)", () => {
  ok(isCancelledBeforeShip({ kk_order_id: "x", refund_status: "full", refund_reason: null }));
  ok(isCancelledBeforeShip({ kk_order_id: "x", refund_status: "full", refund_reason: "cancelled_before_ship" }));
  ok(!isCancelledBeforeShip({ kk_order_id: "x", refund_status: "full", refund_reason: "return" }));
  ok(!isCancelledBeforeShip({ kk_order_id: "x", refund_status: "partial", refund_reason: null }));
});

check("shrinkage n/(n+3) toward 50", () => {
  eq(shrinkToward50(100, 0), 50);
  eq(shrinkToward50(100, 3), 75);
  eq(shrinkToward50(0, 1), 37.5);
});

// ---------------------------------------------------------------------------
// Hero
// ---------------------------------------------------------------------------
const hero = product("KK-HERO");
const heroSales = orders("KK-HERO", 12, { profit: 450, startDay: 1, stepDays: 2 });
const heroRows = run([hero], { ...heroSales, variants: [variant(hero.id, 12), variant(hero.id, 8)] });

check("hero: high score, high confidence, overall mirrors ebay", () => {
  const e = row(heroRows, "KK-HERO");
  const o = row(heroRows, "KK-HERO", "overall");
  eq(e.state, "scored");
  ok(e.score >= 80, `hero score ${e.score}`);
  eq(e.confidence, "high");
  eq(e.why.profit_orders_n, 12);
  eq(e.why.units_30d, 12);
  eq(e.subscores.listing, 100);
  eq(e.subscores.stock, 100);
  eq(e.subscores.cross, null);
  eq(o.state, "scored");
  eq(o.score, e.score);
  eq(o.why.overall_equals_ebay, true);
  eq(o.subscores.cross, null);
  eq(e.why.ctr, "unwired");
  eq(e.why.conv, "unwired");
  ok("review_sentiment" in e.why && e.why.review_sentiment === null);
  ok("seasonal_tilt" in e.why && e.why.seasonal_tilt === null);
  eq(e.why.top_positive !== null, true);
  eq(e.coefficients_version, "2026-12-v1");
});

check("site/amazon rows are unscored placeholders; no tiktok row by default", () => {
  eq(row(heroRows, "KK-HERO", "site").state, "unscored");
  eq(row(heroRows, "KK-HERO", "site").score, null);
  eq(row(heroRows, "KK-HERO", "amazon").state, "unscored");
  eq(heroRows.filter((r) => r.platform === "tiktok").length, 0);
  eq(heroRows.length, 4);
});

// ---------------------------------------------------------------------------
// Organic estimated_no_ad_fee seller
// ---------------------------------------------------------------------------
check("organic estimated_no_ad_fee sales count toward profit (unsettled do not)", () => {
  const p = product("KK-ORG");
  const organic = orders("KK-ORG", 4, { profit: 300, status: "estimated_no_ad_fee" });
  const r1 = row(run([p], { ...organic, variants: [variant(p.id, 10)] }), "KK-ORG");
  eq(r1.why.profit_orders_n, 4);
  ok(r1.subscores.profit !== null && r1.subscores.profit > 50, `profit ${r1.subscores.profit}`);
  const pending = orders("KK-ORG", 4, { profit: 300, status: "pending" });
  const r2 = row(run([p], { ...pending, variants: [variant(p.id, 10)] }), "KK-ORG");
  eq(r2.why.profit_orders_n, 0);
  eq(r2.subscores.profit, null);
  eq(r2.why.unsettled_orders, 4);
  eq(r2.subscores.velocity, r1.subscores.velocity);
});

// ---------------------------------------------------------------------------
// OOS hero (stockout + oversell drift)
// ---------------------------------------------------------------------------
const oosHero = product("KK-OOS");
const oosSales = orders("KK-OOS", 12, { profit: 450 });
const oosRows = run([oosHero], { ...oosSales, variants: [variant(oosHero.id, 0, 3), variant(oosHero.id, 0, 0)] });
check("OOS hero: stock 0, stockout + oversell flags, still a scored hero", () => {
  const e = row(oosRows, "KK-OOS");
  eq(e.subscores.stock, 0);
  eq(e.why.flags.stockout, true);
  eq(e.why.flags.oversell_drift, true);
  ok(["oversell_drift", "stockout"].includes(e.why.top_drag), `top_drag ${e.why.top_drag}`);
  ok(e.score >= 60, `OOS hero should stay high-value ${e.score}`);
  ok(e.score < row(heroRows, "KK-HERO").score);
});

// ---------------------------------------------------------------------------
// 2-pack component drain + virtual bundle
// ---------------------------------------------------------------------------
const comp = product("KK-0016", { created_at: daysAgo(300) });
const bundle = product("KK-0016B", { created_at: daysAgo(300) });
// Two bundle variants (colorways), each pulls 2x KK-0016.
const bundleRules = [
  { bundle_variant_id: "bv-red", bundle_product_id: bundle.id, bundle_variant_title: "Red", component_product_id: comp.id, component_qty: 2, is_active: true },
  { bundle_variant_id: "bv-blue", bundle_product_id: bundle.id, bundle_variant_title: "Blue", component_product_id: comp.id, component_qty: 2, is_active: true },
  { bundle_variant_id: "bv-old", bundle_product_id: bundle.id, bundle_variant_title: "Old", component_product_id: comp.id, component_qty: 9, is_active: false },
];
const bRed = orders("KK-0016B", 5, { profit: 500, title: "Red" });
const bBlue = orders("KK-0016B", 5, { profit: 500, title: "blue" });
const bUnknown = orders("KK-0016B", 1, { profit: 500, title: "Mystery" });
const bundleRows = run([comp, bundle], {
  ...merge(bRed, bBlue, bUnknown),
  variants: [variant(comp.id, 4, 4), variant(bundle.id, 2, 2)],
  bundleRules,
});
check("bundle pull index groups per (bundle_variant_id, component_product_id) and averages", () => {
  const idx = buildBundlePullIndex(bundleRules).get(bundle.id);
  eq(idx.average.get(comp.id), 2);
  eq(idx.byVariantTitle.get("red").get(comp.id), 2);
  eq(idx.byVariantTitle.has("old"), false);
});
check("2-pack component drain: pull not multiplied by variant count; cover risk on component", () => {
  const c = row(bundleRows, "KK-0016");
  eq(c.why.bundle_pull_units_30d, 22, "11 bundles x 2 = 22 (never 44)");
  eq(c.why.physical_drain_90d, 22);
  eq(c.why.flags.cover_risk, true);
  ok(c.why.days_of_cover < 7, `cover ${c.why.days_of_cover}`);
  eq(c.why.is_virtual_bundle, false);
  ok(c.subscores.stock < 50);
});
check("virtual bundle parent flagged is_virtual_bundle (ebay + overall)", () => {
  const b = row(bundleRows, "KK-0016B");
  eq(b.why.is_virtual_bundle, true);
  eq(row(bundleRows, "KK-0016B", "overall").why.is_virtual_bundle, true);
  eq(b.why.units_30d, 11);
  eq(b.why.bundle_pull_units_30d, 0);
});

// ---------------------------------------------------------------------------
// Negative-profit bleeder
// ---------------------------------------------------------------------------
check("negative-profit bleeder capped <= 35 despite high velocity", () => {
  const p = product("KK-BLEED");
  const s = orders("KK-BLEED", 15, { profit: -150, stepDays: 1 });
  const e = row(run([p], { ...s, variants: [variant(p.id, 30)] }), "KK-BLEED");
  ok(e.score <= 35, `bleeder ${e.score}`);
  eq(e.why.flags.negative_profit_bleed, true);
  eq(e.why.top_drag, "negative_profit_bleed");
  ok(e.subscores.velocity > 90);
  ok(e.why.avg_unit_profit_cents < 0);
});
check("single negative order is not enough for bleed cap (needs >= 2)", () => {
  const p = product("KK-ONEBAD");
  const s = orders("KK-ONEBAD", 1, { profit: -500 });
  const e = row(run([p], { ...s, variants: [variant(p.id, 5)] }), "KK-ONEBAD");
  ok(!e.why.flags.negative_profit_bleed);
});

// ---------------------------------------------------------------------------
// Multi-line-only seller
// ---------------------------------------------------------------------------
check("multi-line-only seller: profit stays null (not 0), velocity counts, renormalized", () => {
  const a = product("KK-MULTI");
  const other = product("KK-OTHER");
  const lines = [];
  const metas = [];
  for (let i = 0; i < 6; i++) {
    const oid = `o-multi-${i}`;
    lines.push({ product_code: "KK-MULTI", kk_order_id: oid, sold_at: daysAgo(1 + i * 3), quantity: 1 });
    lines.push({ product_code: "KK-OTHER", kk_order_id: oid, sold_at: daysAgo(1 + i * 3), quantity: 1 });
    metas.push({ kk_order_id: oid, finance_status: "complete", ebay_net_profit_cents: 600 });
  }
  // single-code order with an unmapped line: also excluded from profit
  lines.push({ product_code: "KK-MULTI", kk_order_id: "o-unmapped", sold_at: daysAgo(2), quantity: 1 });
  metas.push({ kk_order_id: "o-unmapped", finance_status: "complete", ebay_net_profit_cents: 600, has_unmapped_line: true });
  const rows = run([a, other], { lines, metas, variants: [variant(a.id, 20), variant(other.id, 20)] });
  const e = row(rows, "KK-MULTI");
  eq(e.subscores.profit, null);
  eq(e.why.profit_orders_n, 0);
  eq(e.why.excluded_multi_sku_orders, 7);
  eq(e.why.units_30d, 7);
  ok(e.subscores.velocity > 80);
  eq(e.state, "scored");
  // renormalized over velocity+listing+stock (55)
  const expect = Math.round(((e.subscores.velocity * 25 + e.subscores.listing * 15 + e.subscores.stock * 15) / 55) * 100) / 100;
  eq(e.score, expect);
});

// ---------------------------------------------------------------------------
// 90d dead dust-collector
// ---------------------------------------------------------------------------
check("90d dead dust-collector capped <= 40, idle stock neutral 50, below real sellers", () => {
  const dead = product("KK-DUST", { created_at: daysAgo(120) });
  const thin = product("KK-THIN", { created_at: daysAgo(120), gallery_count: 1, name: "Short ttl", ebay_volume_promo_id: null });
  const s = orders("KK-THIN", 3, { profit: 40, startDay: 10, stepDays: 20 });
  const rows = run([dead, thin], { ...s, variants: [variant(dead.id, 10), variant(thin.id, 10)] });
  const d = row(rows, "KK-DUST");
  ok(d.score <= 40, `dust ${d.score}`);
  eq(d.why.flags.dead_90d_cap, true);
  eq(d.why.flags.idle_stock, true);
  eq(d.subscores.stock, 50);
  eq(d.subscores.velocity, 0);
  eq(d.why.top_drag, "dead_90d");
  ok(row(rows, "KK-THIN").score > d.score, `thin seller ${row(rows, "KK-THIN").score} must beat dust ${d.score}`);
  ok(row(heroRows, "KK-HERO").score > d.score);
});

// ---------------------------------------------------------------------------
// New listing grace
// ---------------------------------------------------------------------------
check("new listing (<14d): grace, no dead cap, velocity null not 0", () => {
  const p = product("KK-NEW", { created_at: daysAgo(5) });
  const e = row(run([p], { variants: [variant(p.id, 10)] }), "KK-NEW");
  eq(e.why.flags.new_listing_grace, true);
  ok(!e.why.flags.dead_90d_cap);
  eq(e.subscores.velocity, null);
  ok(e.score > 40, `new listing ${e.score}`);
});
check("older site SKU newly listed on eBay gets grace via GREATEST(created_at, cache)", () => {
  const p = product("KK-OLDSITE", { created_at: daysAgo(400), ebay_cache_created_at: daysAgo(3) });
  eq(ebayListingCreatedAt(p), daysAgo(3));
  const e = row(run([p], { variants: [variant(p.id, 10)] }), "KK-OLDSITE");
  eq(e.why.flags.new_listing_grace, true);
  ok(!e.why.flags.dead_90d_cap);
  const uncached = product("KK-OLDSITE2", { created_at: daysAgo(400), ebay_cache_created_at: null });
  eq(ebayListingCreatedAt(uncached), daysAgo(400));
  const e2 = row(run([uncached], { variants: [variant(uncached.id, 10)] }), "KK-OLDSITE2");
  eq(e2.why.flags.dead_90d_cap, true);
  ok(e2.score <= 40);
  // stale cache older than product: product.created_at wins
  const p3 = product("KK-OLDCACHE", { created_at: daysAgo(4), ebay_cache_created_at: daysAgo(90) });
  eq(ebayListingCreatedAt(p3), daysAgo(4));
});

// ---------------------------------------------------------------------------
// Chronic returner + cancelled_before_ship exclusion
// ---------------------------------------------------------------------------
check("chronic returner: returns drag up to -15 vs clean twin", () => {
  const clean = product("KK-CLEAN");
  const ret = product("KK-RET");
  const c = orders("KK-CLEAN", 6, { profit: 400 });
  const r = orders("KK-RET", 6, {
    profit: 400,
    refund: (i) => (i % 2 === 0 ? { refund_status: "full", refund_reason: "return", refund_amount_cents: 0 } : null),
  });
  const rows = run([clean, ret], { ...merge(c, r), variants: [variant(clean.id, 10), variant(ret.id, 10)] });
  const ce = row(rows, "KK-CLEAN");
  const re = row(rows, "KK-RET");
  eq(re.why.returns_90d.refunded_orders, 3);
  eq(re.why.returns_90d.drag, 15);
  eq(re.why.flags.returns_drag, true);
  eq(re.why.top_drag, "returns");
  eq(Math.round((ce.score - re.score) * 100) / 100, 15);
});
check("post-ship refund amount is netted from profit", () => {
  const a = product("KK-NET");
  const s = orders("KK-NET", 3, { profit: 400, refund: () => ({ refund_status: "partial", refund_reason: "item_not_as_described", refund_amount_cents: 400 }) });
  const e = row(run([a], { ...s, variants: [variant(a.id, 10)] }), "KK-NET");
  eq(e.why.avg_unit_profit_cents, 0);
  eq(e.why.trailing_contribution_cents, 0);
});
check("cancelled_before_ship orders excluded from velocity and profit", () => {
  const p = product("KK-CXL");
  const keep = orders("KK-CXL", 2, { profit: 400 });
  const cxl = orders("KK-CXL", 5, { profit: 400, refund: () => ({ refund_status: "full", refund_reason: null, refund_amount_cents: 1299 }) });
  const e = row(run([p], { ...merge(keep, cxl), variants: [variant(p.id, 10)] }), "KK-CXL");
  eq(e.why.units_90d, 2);
  eq(e.why.profit_orders_n, 2);
  eq(e.why.returns_90d.refunded_orders, 0);
});

// ---------------------------------------------------------------------------
// Do-not-list + states
// ---------------------------------------------------------------------------
check("do-not-list true/null/undefined -> ebay excluded, score null, overall excluded (fail closed)", () => {
  const t = product("KK-0025", { ebay_do_not_list: true });
  const n = product("KK-DNLNULL", { ebay_do_not_list: null });
  const u = product("KK-DNLUNDEF");
  delete u.ebay_do_not_list;
  const s = orders("KK-0025", 5, { profit: 900 });
  const rows = run([t, n, u], { ...s, variants: [variant(t.id, 10), variant(n.id, 10), variant(u.id, 10)] });
  for (const sku of ["KK-0025", "KK-DNLNULL", "KK-DNLUNDEF"]) {
    const e = row(rows, sku);
    eq(e.state, "excluded");
    eq(e.score, null);
    eq(e.confidence, "none");
    const o = row(rows, sku, "overall");
    eq(o.state, "excluded");
    eq(o.score, null);
  }
  eq(row(rows, "KK-0025").why.excluded, "ebay_do_not_list");
  eq(row(rows, "KK-0025", "overall").why.excluded, "ebay_do_not_list");
  eq(row(rows, "KK-DNLNULL").why.excluded, "do_not_list_unconfirmed");
  eq(row(rows, "KK-DNLUNDEF").why.excluded, "do_not_list_unconfirmed");
});
check("do-not-list SKU gets site-backed overall once site pod scores it; ebay stays excluded", () => {
  const t = product("KK-0025", { ebay_do_not_list: true });
  const rows = run([t], { variants: [variant(t.id, 10)], channelInputs: { "KK-0025": { site: { state: "scored", score: 72, confidence: "medium" } } } });
  eq(row(rows, "KK-0025").state, "excluded");
  const o = row(rows, "KK-0025", "overall");
  eq(o.state, "scored");
  eq(o.score, 72);
  eq(o.why.overall_equals_ebay, false);
});
check("unlisted / ended / inactive -> insufficient_data with null score", () => {
  const a = product("KK-UNL", { ebay_status: "not_listed" });
  const b = product("KK-END", { ebay_status: "ended" });
  const c = product("KK-INACT", { is_active: false });
  const d = product("KK-NULLST", { ebay_status: null });
  const rows = run([a, b, c, d]);
  for (const sku of ["KK-UNL", "KK-END", "KK-INACT", "KK-NULLST"]) {
    eq(row(rows, sku).state, "insufficient_data");
    eq(row(rows, sku).score, null);
    eq(row(rows, sku, "overall").state, "insufficient_data");
  }
  eq(row(rows, "KK-INACT").why.reason, "product_inactive");
});
check("missing stock data keeps stock subscore null (never 0)", () => {
  const p = product("KK-NOSTOCK");
  const s = orders("KK-NOSTOCK", 3, { profit: 300 });
  const e = row(run([p], { ...s }), "KK-NOSTOCK");
  eq(e.subscores.stock, null);
  eq(e.state, "scored");
});

// ---------------------------------------------------------------------------
// Cross channel + deltas
// ---------------------------------------------------------------------------
check("cross lights up with >= 2 scored channels; cross_learn_candidate at >= 20 gap", () => {
  const rows = run([hero], {
    ...heroSales,
    variants: [variant(hero.id, 20)],
    channelInputs: { "KK-HERO": { amazon: { state: "scored", score: 40 }, tiktok: { state: "unscored", score: null } } },
  });
  const e = row(rows, "KK-HERO");
  const o = row(rows, "KK-HERO", "overall");
  ok(o.subscores.cross !== null);
  eq(o.subscores.cross, e.score);
  eq(o.why.cross_learn_candidate, true);
  eq(o.why.cross_learn_from, "ebay");
  eq(o.why.cross_learn_to, "amazon");
  const expect = Math.round((((e.score + 40) / 2) * 95 + e.score * 5) / 100 * 100) / 100;
  eq(o.score, expect);
  eq(row(rows, "KK-HERO", "tiktok").state, "unscored");
  const near = run([hero], { ...heroSales, variants: [variant(hero.id, 20)], channelInputs: { "KK-HERO": { site: { state: "scored", score: e.score - 5 } } } });
  eq(row(near, "KK-HERO", "overall").why.cross_learn_candidate, false);
});
check("delta_prev / delta_7d computed per platform; null when no history", () => {
  const e0 = row(heroRows, "KK-HERO");
  eq(e0.delta_prev, null);
  eq(e0.delta_7d, null);
  const rows = run([hero], {
    ...heroSales,
    variants: [variant(hero.id, 12), variant(hero.id, 8)],
    prevScores: { "KK-HERO|ebay": e0.score - 2, "KK-HERO|overall": e0.score - 2 },
    scores7d: { "KK-HERO|ebay": e0.score + 10 },
  });
  eq(row(rows, "KK-HERO").delta_prev, 2);
  eq(row(rows, "KK-HERO").delta_7d, -10);
  eq(row(rows, "KK-HERO", "overall").delta_prev, 2);
  eq(row(rows, "KK-HERO", "overall").delta_7d, null);
});

// ---------------------------------------------------------------------------
// Bounds fuzz
// ---------------------------------------------------------------------------
check("[0,100] bounds + state/score invariant over 300 random SKUs", () => {
  let seed = 42;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const prods = [];
  const lines = [];
  const metas = [];
  const vars = [];
  for (let i = 0; i < 300; i++) {
    const code = `KK-F${i}`;
    const p = product(code, {
      created_at: daysAgo(Math.floor(rnd() * 400)),
      ebay_cache_created_at: rnd() < 0.3 ? daysAgo(Math.floor(rnd() * 60)) : null,
      ebay_status: pick(["active", "active", "active", "out_of_stock", "ended", "not_listed", null]),
      ebay_do_not_list: pick([false, false, false, false, true, null]),
      gallery_count: Math.floor(rnd() * 8),
      name: pick(["", "abc", "Medium title here", "A very long descriptive collectible title for eBay"]),
      ebay_price_cents: pick([0, null, 999]),
      ebay_volume_promo_id: pick([null, "vp"]),
    });
    prods.push(p);
    const nOrders = Math.floor(rnd() * 25);
    for (let k = 0; k < nOrders; k++) {
      const oid = `f-${i}-${k}`;
      const qty = 1 + Math.floor(rnd() * 4);
      lines.push({ product_code: code, kk_order_id: oid, sold_at: daysAgo(Math.floor(rnd() * 95)), quantity: qty });
      if (rnd() < 0.1) lines.push({ product_code: `KK-F${(i + 1) % 300}`, kk_order_id: oid, sold_at: daysAgo(3), quantity: 1 });
      metas.push({
        kk_order_id: oid,
        finance_status: pick(["complete", "estimated_no_ad_fee", "pending", null]),
        ebay_net_profit_cents: Math.floor(rnd() * 4000) - 2000,
        refund_status: pick([null, null, null, "full", "partial"]),
        refund_reason: pick([null, "return", "cancelled_before_ship"]),
        refund_amount_cents: Math.floor(rnd() * 3000),
        has_unmapped_line: rnd() < 0.05,
      });
    }
    const nv = Math.floor(rnd() * 3);
    for (let v = 0; v < nv; v++) vars.push(variant(p.id, Math.floor(rnd() * 30), rnd() < 0.2 ? Math.floor(rnd() * 40) : null));
  }
  const rows = run(prods, { lines, metas, variants: vars });
  eq(rows.length, 300 * 4);
  let scored = 0;
  for (const r of rows) {
    eq(validateScoreRow(r), null);
    if (r.state === "scored") {
      scored++;
      ok(r.score >= 0 && r.score <= 100);
    } else ok(r.score === null);
    if (r.platform === "ebay" && r.state === "excluded") ok(r.score === null);
  }
  ok(scored > 50, `scored ${scored}`);
  const dnl = prods.filter((p) => p.ebay_do_not_list !== false).map((p) => p.code);
  for (const sku of dnl) eq(row(rows, sku).state, "excluded");
  const dist = scoreDistribution(rows.filter((r) => r.platform === "ebay").map((r) => r.score));
  ok(dist.min <= dist.p25 && dist.p25 <= dist.median && dist.median <= dist.p75 && dist.p75 <= dist.max);
});
check("validateScoreRow rejects broken invariants", () => {
  const base = { ...row(heroRows, "KK-HERO") };
  ok(validateScoreRow({ ...base, score: 101 }) !== null);
  ok(validateScoreRow({ ...base, score: null }) !== null);
  ok(validateScoreRow({ ...base, state: "excluded" }) !== null);
  ok(validateScoreRow({ ...base, platform: "etsy" }) !== null);
});

// ---------------------------------------------------------------------------
// Pulse ranking invariants
// ---------------------------------------------------------------------------
const scoreMap = { HERO: 92, SLOW: 30, MID: 60, BAD: 12, GOOD: 85 };
const pulseItems = [
  { id: "rev-1", theme: "revive", severity: "warn", sku: "MID" },
  { id: "info-1", theme: "other", severity: "info", sku: "GOOD" },
  { id: "rev-2", theme: "revive", severity: "warn", sku: "BAD" },
  { id: "stock-slow", theme: "stock_sync", severity: "action", sku: "SLOW" },
  { id: "revive-more", theme: "revive", severity: "info" },
  { id: "lh-unscored", theme: "listing_health", severity: "warn", sku: "NOPE" },
  { id: "stock-hero", theme: "stock_sync", severity: "action", sku: "HERO" },
  { id: "lh-good", theme: "listing_health", severity: "warn", sku: "GOOD" },
  { id: "ads-nosku", theme: "ads", severity: "warn" },
  { id: "vel-hero", theme: "velocity", severity: "warn", sku: "HERO" },
];
const ranked = rankPulseItemsByScore(pulseItems, scoreMap);
const ids = ranked.map((i) => i.id);
check("ranking: no items dropped/duplicated; input not mutated", () => {
  eq(ranked.length, pulseItems.length);
  deq([...ids].sort(), pulseItems.map((i) => i.id).sort());
  eq(pulseItems[0].id, "rev-1");
});
check("ranking: severity tier preserved (action before warn before info)", () => {
  const tier = { action: 0, warn: 1, info: 2 };
  const t = ranked.filter((i) => i.id !== "revive-more").map((i) => tier[i.severity]);
  for (let k = 1; k < t.length; k++) ok(t[k] >= t[k - 1], `tier order broken at ${k}: ${ids.join(",")}`);
  eq(ids[0], "stock-hero");
});
check("ranking: protect-hero themes high score first (hero oversell above slow-mover)", () => {
  ok(ids.indexOf("stock-hero") < ids.indexOf("stock-slow"));
});
check("ranking: fix themes low score first; hero theme urgency mixes by score", () => {
  ok(ids.indexOf("rev-2") < ids.indexOf("rev-1"), "BAD(12) revive before MID(60)");
  ok(ids.indexOf("rev-2") < ids.indexOf("lh-good"));
  ok(ids.indexOf("vel-hero") < ids.indexOf("rev-1"), "velocity hero 92 urgency above MID fix 40");
});
check("ranking: unscored after scored within tier, original order kept", () => {
  const warn = ranked.filter((i) => i.severity === "warn").map((i) => i.id);
  deq(warn.slice(-2), ["lh-unscored", "ads-nosku"]);
});
check("ranking: revive-more pinned right after the last revive item", () => {
  const k = ids.indexOf("revive-more");
  const lastRevive = Math.max(...ranked.map((i, j) => (i.theme === "revive" && i.id !== "revive-more" ? j : -1)));
  eq(k, lastRevive + 1);
});
check("ranking: exact golden order", () => {
  deq(ids, ["stock-hero", "stock-slow", "vel-hero", "rev-2", "rev-1", "revive-more", "lh-good", "lh-unscored", "ads-nosku", "info-1"]);
});
check("ranking: staleFallback / missing scores -> original order", () => {
  deq(rankPulseItemsByScore(pulseItems, scoreMap, { staleFallback: true }).map((i) => i.id), pulseItems.map((i) => i.id));
  deq(rankPulseItemsByScore(pulseItems, null).map((i) => i.id), pulseItems.map((i) => i.id));
  ok(rankPulseItemsByScore(pulseItems, scoreMap, { staleFallback: true }) !== pulseItems, "returns a copy");
});
check("ranking: Map lookup works same as record; empty list safe", () => {
  deq(rankPulseItemsByScore(pulseItems, new Map(Object.entries(scoreMap))).map((i) => i.id), ids);
  deq(rankPulseItemsByScore([], scoreMap), []);
});
check("ranking: real scores — OOS hero oversell outranks warn revive of dust-collector", () => {
  const map = { "KK-OOS": row(oosRows, "KK-OOS", "overall").score, "KK-DUST": 30 };
  const r = rankPulseItemsByScore(
    [
      { id: "rev-dust", theme: "revive", severity: "warn", sku: "KK-DUST" },
      { id: "oos", theme: "stock_sync", severity: "action", sku: "KK-OOS" },
    ],
    map,
  );
  eq(r[0].id, "oos");
});

console.log(`\n${passed} passed, ${failed} failed, ${assertions} assertions`);
process.exit(failed ? 1 : 0);
