#!/usr/bin/env node
// KK Brain revive workflow — pure-logic self-test (brain/08-revive-workflow phase 3).
// Run: node scripts/brain/brain-revive-selftest.mjs   (Node 24+ runs the .ts core directly)
// No network, no DB, no secrets. Prints one line per check; exits 1 on any failure.

import assert from "node:assert/strict";
import { windowFor } from "../../supabase/functions/_shared/brainExperimentCore.ts";
import {
  reviveChecklist,
  checklistStep,
  parseReviveStep,
  supplierShipPerUnitUsd,
  landedCpi,
  usdToCents,
  countNonCancelledSales,
  ebayListingCreatedAtMs,
  listingAgeDays,
  evaluateReviveEligibility,
  evaluateLeverSkip,
  resolveNextReviveAction,
  collectCycleSkips,
  canProposeEnd,
  proposeEndDedupeKey,
  isProposeEndCooldownActive,
  siteFireSaleOption,
  buildProposeEndPackage,
  isStuckReviveHandoffSlot,
  reviveHandoffDeclined,
  HUMAN_END_NOTICE,
} from "../../supabase/functions/_shared/brainReviveCore.ts";

let passed = 0;
let failed = 0;
function check(name, fn) {
  try {
    fn();
    passed++;
    console.log(`PASS  ${name}`);
  } catch (e) {
    failed++;
    console.log(`FAIL  ${name}\n      ${e && e.message ? e.message.split("\n").join("\n      ") : e}`);
  }
}

const NOW = "2026-12-07T12:00:00.000Z";
const DAY = 86_400_000;
const ago = (d) => new Date(Date.parse(NOW) - d * DAY).toISOString();

const baseProduct = {
  code: "KK-0101",
  ebay_status: "active",
  ebay_do_not_list: false,
  created_at: ago(400),
};
const eligIn = (over = {}) => ({
  product: { ...baseProduct, ...(over.product ?? {}) },
  cache_created_ats: over.cache_created_ats ?? [ago(200)],
  sellable_qty: "sellable_qty" in over ? over.sellable_qty : 5,
  sales: over.sales ?? [{ sold_at: ago(120) }],
  experiments: over.experiments ?? [],
  now: NOW,
});

const goodCpi = landedCpi({ unit_cost_usd: 3, weight_g: 50 });
const ctx = (over = {}) => ({
  sku: "KK-0101",
  ebay_price_cents: 1999,
  cpi: goodCpi,
  est_channel_costs_cents: 600,
  current_ad_rate: 0,
  bundle_rules: [],
  season: null,
  reviews: [],
  ...over,
});
const resolveIn = (over = {}) => ({
  sku: "KK-0101",
  now: NOW,
  sellable_qty: 5,
  sales: [],
  cycle_rows: [],
  ctx: ctx(over.ctx ?? {}),
  ...Object.fromEntries(Object.entries(over).filter(([k]) => k !== "ctx")),
});

// ---------------- (a) checklist & windows ----------------

check("checklist order price,bundle,images,title,ads,ship_offer,season,supplier", () => {
  const c = reviveChecklist();
  assert.deepEqual(c.map((s) => s.token), ["price", "bundle", "images", "title", "ads", "ship_offer", "season", "supplier"]);
  assert.deepEqual(c.map((s) => s.revive_step), ["1", "2", "3", "4", "5", "6", "7", "8"]);
});

check("images -> image lever and window equals windowFor('image')", () => {
  const s3 = checklistStep("3");
  assert.equal(s3.token, "images");
  assert.equal(s3.lever, "image");
  assert.equal(s3.window_days, windowFor("image"));
  assert.equal(s3.window_days, windowFor("images"));
});

check("every window comes from windowFor (season/supplier null)", () => {
  for (const s of reviveChecklist()) assert.equal(s.window_days, windowFor(s.lever));
  assert.equal(checklistStep(7).window_days, null);
  assert.equal(checklistStep(8).window_days, null);
});

check("revive_step is TEXT '1'..'8'", () => {
  assert.equal(parseReviveStep("3"), 3);
  assert.equal(parseReviveStep(""), null);
  assert.equal(parseReviveStep("9"), null);
  assert.equal(parseReviveStep(null), null);
});

// ---------------- landed CPI ----------------

check("supplier ship mirrors order_supplier_ship_per_unit_usd (both branches + zero)", () => {
  assert.equal(supplierShipPerUnitUsd(0), 0);
  assert.equal(supplierShipPerUnitUsd(null), 0);
  // 50g: 1500 <= 2000 -> ((88 + 1500*0.12)*0.1437)/30
  assert.ok(Math.abs(supplierShipPerUnitUsd(50) - ((88 + 1500 * 0.12) * 0.1437) / 30) < 1e-12);
  // 100g: 3000 > 2000 -> ((297 + 3000*0.0523)*0.1437)/30
  assert.ok(Math.abs(supplierShipPerUnitUsd(100) - ((297 + 3000 * 0.0523) * 0.1437) / 30) < 1e-12);
});

check("landed CPI: unit_cost USD + ship -> cents (unit_cost never treated as cents)", () => {
  const c = landedCpi({ unit_cost_usd: 3, weight_g: 50 });
  const usd = 3 + ((88 + 1500 * 0.12) * 0.1437) / 30; // 4.28372
  assert.equal(c.cost_unknown, false);
  assert.equal(c.source, "unit_cost_plus_ship");
  assert.ok(Math.abs(c.cpi_usd - usd) < 1e-12);
  assert.equal(c.cpi_cents, Math.round(usd * 100));
  assert.equal(c.cpi_cents, 428);
});

check("landed CPI: variant override cents wins over unit_cost", () => {
  const c = landedCpi({ unit_cost_usd: 3, weight_g: 50, unit_cost_override_cents: 512 });
  assert.equal(c.source, "variant_override");
  assert.equal(c.cpi_cents, 512);
  assert.equal(c.cpi_usd, 5.12);
});

check("landed CPI: missing / zero cost => cost_unknown (no invented margin)", () => {
  for (const inp of [{}, { unit_cost_usd: 0, weight_g: 80 }, { unit_cost_usd: null }, { unit_cost_override_cents: 0 }]) {
    const c = landedCpi(inp);
    assert.equal(c.cost_unknown, true);
    assert.equal(c.cpi_cents, null);
  }
  assert.equal(evaluateLeverSkip("price", ctx({ cpi: landedCpi({}) })).reason, "cost_unknown");
});

check("products.price USD -> cents", () => {
  assert.equal(usdToCents(19.99), 1999);
  assert.equal(usdToCents("12.5"), 1250);
  assert.equal(usdToCents(null), null);
});

// ---------------- (b) start gates ----------------

check("eligible baseline (aged, in stock, quiet 90d, no open experiment)", () => {
  const r = evaluateReviveEligibility(eligIn());
  assert.equal(r.eligible, true, JSON.stringify(r.reasons));
  assert.equal(r.sales_90d, 0);
});

check("gate: ebay_status must be 'active'", () => {
  assert.ok(evaluateReviveEligibility(eligIn({ product: { ebay_status: "ended" } })).reasons.includes("ebay_not_active"));
});

check("gate: ebay_do_not_list fail-closed (true or null blocks)", () => {
  assert.ok(evaluateReviveEligibility(eligIn({ product: { ebay_do_not_list: true } })).reasons.includes("ebay_do_not_list"));
  assert.ok(evaluateReviveEligibility(eligIn({ product: { ebay_do_not_list: null } })).reasons.includes("ebay_do_not_list"));
});

check("gate: site_only_backorder === true blocks; missing column allowed", () => {
  assert.ok(evaluateReviveEligibility(eligIn({ product: { site_only_backorder: true } })).reasons.includes("site_only_backorder"));
  assert.equal(evaluateReviveEligibility(eligIn({ product: { site_only_backorder: "true" } })).eligible, true);
  assert.equal(evaluateReviveEligibility(eligIn()).eligible, true);
});

check("gate: GREATEST age — new eBay listing (<90d cache) blocked even if products.created_at is old", () => {
  assert.equal(ebayListingCreatedAtMs(ago(400), [ago(30), ago(10)]), Date.parse(ago(30)));
  const r = evaluateReviveEligibility(eligIn({ product: { created_at: ago(400) }, cache_created_ats: [ago(30), ago(10)] }));
  assert.equal(r.eligible, false);
  assert.ok(r.reasons.includes("listing_too_new"));
  assert.equal(r.listing_age_days, 30);
});

check("gate: GREATEST age — new product (<90d) blocked even if cache is old", () => {
  const r = evaluateReviveEligibility(eligIn({ product: { created_at: ago(20) }, cache_created_ats: [ago(300)] }));
  assert.ok(r.reasons.includes("listing_too_new"));
  assert.equal(listingAgeDays(ago(20), [ago(300)], NOW), 20);
});

check("gate: uncached falls back to products.created_at", () => {
  assert.equal(evaluateReviveEligibility(eligIn({ cache_created_ats: [] })).eligible, true);
  assert.ok(evaluateReviveEligibility(eligIn({ product: { created_at: ago(60) }, cache_created_ats: [] })).reasons.includes("listing_too_new"));
  assert.ok(evaluateReviveEligibility(eligIn({ product: { created_at: null }, cache_created_ats: [] })).reasons.includes("listing_age_unknown"));
});

check("gate: OOS (sellable_qty <= 0) blocks start", () => {
  assert.ok(evaluateReviveEligibility(eligIn({ sellable_qty: 0 })).reasons.includes("out_of_stock"));
  assert.ok(evaluateReviveEligibility(eligIn({ sellable_qty: null })).reasons.includes("out_of_stock"));
});

check("gate: any non-cancelled sale in 90d blocks (60d-old sale)", () => {
  const r = evaluateReviveEligibility(eligIn({ sales: [{ sold_at: ago(60) }] }));
  assert.ok(r.reasons.includes("sold_90d"));
  assert.ok(!r.reasons.includes("sold_30d"));
});

check("gate: 30d sale blocks", () => {
  assert.ok(evaluateReviveEligibility(eligIn({ sales: [{ sold_at: ago(5) }] })).reasons.includes("sold_30d"));
});

check("gate: cancelled-before-ship orders are ignored; post-ship refunds still count", () => {
  const cancelled = [
    { sold_at: ago(10), refund_status: "full", refund_reason: null },
    { sold_at: ago(40), refund_status: "full", refund_reason: "cancelled_before_ship" },
  ];
  assert.equal(evaluateReviveEligibility(eligIn({ sales: cancelled })).eligible, true);
  assert.equal(countNonCancelledSales([{ sold_at: ago(10), refund_status: "full", refund_reason: "returned" }], NOW, 30), 1);
});

check("gate: open experiment blocks; open relaunch_week (boolean true) blocks", () => {
  assert.ok(evaluateReviveEligibility(eligIn({ experiments: [{ lever: "title", status: "active", relaunch_week: false }] })).reasons.includes("open_experiment"));
  assert.ok(evaluateReviveEligibility(eligIn({ experiments: [{ lever: "relaunch", status: "proposed", relaunch_week: true }] })).reasons.includes("open_relaunch_week"));
  assert.equal(evaluateReviveEligibility(eligIn({ experiments: [{ lever: "title", status: "reverted", relaunch_week: false }] })).eligible, true);
});

// ---------------- (c) resolver: graduate / pause ----------------

check("graduate: non-cancelled 30d sale -> continue", () => {
  const a = resolveNextReviveAction(resolveIn({ sales: [{ sold_at: ago(3) }] }));
  assert.equal(a.action, "graduate");
  assert.equal(a.next_action, "continue");
  assert.equal(a.reason, "sale_30d");
});

check("graduate: cancelled 30d sale does NOT graduate", () => {
  const a = resolveNextReviveAction(resolveIn({ sales: [{ sold_at: ago(3), refund_status: "full" }] }));
  assert.notEqual(a.action, "graduate");
});

check("graduate: kept step -> continue (never propose_end)", () => {
  const a = resolveNextReviveAction(resolveIn({ cycle_rows: [{ lever: "price", status: "kept", revive_step: "1", started_at: ago(30) }] }));
  assert.equal(a.action, "graduate");
  assert.equal(a.reason, "kept");
  assert.equal(a.next_action, "continue");
});

check("pause: mid-cycle OOS -> out_of_stock", () => {
  const a = resolveNextReviveAction(resolveIn({ sellable_qty: 0, cycle_rows: [{ lever: "price", status: "reverted", revive_step: "1", started_at: ago(30) }] }));
  assert.equal(a.action, "pause");
  assert.equal(a.reason, "out_of_stock");
});

check("pause: open proposed/active step waits; open relaunch_week waits", () => {
  assert.equal(resolveNextReviveAction(resolveIn({ cycle_rows: [{ lever: "price", status: "active", revive_step: "1", started_at: ago(5) }] })).reason, "step_open");
  assert.equal(resolveNextReviveAction(resolveIn({ cycle_rows: [{ lever: "relaunch", status: "active", relaunch_week: true, started_at: ago(5) }] })).reason, "open_relaunch_week");
});

check("start: empty cycle proposes step 1 price with windowFor('price')", () => {
  const a = resolveNextReviveAction(resolveIn());
  assert.equal(a.action, "propose_step");
  assert.equal(a.step, 1);
  assert.equal(a.revive_step, "1");
  assert.equal(a.lever, "price");
  assert.equal(a.window_days, windowFor("price"));
  assert.equal(a.relaunch_week, false);
});

// ---------------- (d) skips & holds ----------------

check("skip: locked 2-pack price on KK-0016B / KK-0017B / KK-0059B", () => {
  for (const sku of ["KK-0016B", "KK-0017B", "KK-0059B"]) {
    assert.deepEqual(evaluateLeverSkip("price", ctx({ sku })), { kind: "skip", reason: "locked_2pack_price" });
  }
  const a = resolveNextReviveAction(resolveIn({ sku: "KK-0016B", ctx: { sku: "KK-0016B" } }));
  assert.equal(a.step, 2);
  assert.ok(a.skips.some((s) => s.step === 1 && s.reason === "locked_2pack_price"));
});

check("skip: below_cost_floor on price when margin < 0", () => {
  assert.equal(evaluateLeverSkip("price", ctx({ ebay_price_cents: 900 })).reason, "below_cost_floor");
});

check("skip: already_virtual_bundle when rule_type = 'virtual_bundle'", () => {
  assert.equal(evaluateLeverSkip("bundle", ctx({ bundle_rules: [{ rule_type: "virtual_bundle", is_active: true }] })).reason, "already_virtual_bundle");
  assert.equal(evaluateLeverSkip("bundle", ctx({ bundle_rules: [{ rule_type: "separate_stocked", is_active: true }] })).kind, "propose");
});

check("images step proposes light with heavy usage flag and image window", () => {
  const rows = [
    { lever: "price", status: "reverted", revive_step: "1", started_at: ago(60), closed_at: ago(40) },
    { lever: "bundle", status: "inconclusive", revive_step: "2", started_at: ago(30), closed_at: ago(9) },
  ];
  const a = resolveNextReviveAction(resolveIn({ cycle_rows: rows }));
  assert.equal(a.action, "propose_step");
  assert.equal(a.step, 3);
  assert.equal(a.lever, "image");
  assert.equal(a.window_days, windowFor("image"));
  assert.equal(a.policy_flags.act_usage_class, "heavy");
  assert.equal(a.tried_count, 2);
});

check("ads: profitable 0% eligible; min 2% bid pushing margin < 0 skips", () => {
  assert.equal(evaluateLeverSkip("ads", ctx()).kind, "propose");
  // margin = 1100 - 428 - 600 = 72; 2% bid = 22 -> 50 >= 0 -> propose
  assert.equal(evaluateLeverSkip("ads", ctx({ ebay_price_cents: 1100 })).kind, "propose");
  // margin = 1040 - 428 - 600 = 12; 2% bid = 21 -> -9 -> skip
  assert.equal(evaluateLeverSkip("ads", ctx({ ebay_price_cents: 1040 })).reason, "no_margin_for_min_2pct_ad");
});

check("season: untagged skip, in-season skip, off-season beanie keep_watching hold", () => {
  assert.equal(evaluateLeverSkip("season", ctx({ season: null })).reason, "not_seasonal_sku");
  assert.equal(evaluateLeverSkip("season", ctx({ season: { seasonal: true, in_season: true } })).reason, "in_season_still_quiet");
  const v = evaluateLeverSkip("season", ctx({ sku: "KK-BEANIE", season: { seasonal: true, in_season: false } }));
  assert.equal(v.kind, "hold");
  assert.equal(v.next_action, "keep_watching");
  const rows = [1, 2, 3, 4, 5, 6].map((n) => ({ lever: reviveChecklist()[n - 1].lever, status: "reverted", revive_step: String(n), started_at: ago(200 - n * 20) }));
  const a = resolveNextReviveAction(resolveIn({ sku: "KK-BEANIE", cycle_rows: rows, ctx: { sku: "KK-BEANIE", season: { seasonal: true, in_season: false } } }));
  assert.equal(a.action, "propose_step");
  assert.equal(a.step, 7);
  assert.equal(a.hold, true);
  assert.equal(a.next_action, "keep_watching");
  // held row stays proposed -> resolver pauses keep_watching
  const p = resolveNextReviveAction(resolveIn({ cycle_rows: [...rows, { lever: "season", status: "proposed", revive_step: "7", started_at: ago(1) }] }));
  assert.equal(p.action, "pause");
  assert.equal(p.reason, "keep_watching");
});

check("supplier: no complaints skip; rating <= 2 keyed by product code -> ping_justin hold", () => {
  assert.equal(evaluateLeverSkip("supplier", ctx({ reviews: [{ product_id: "KK-0101", rating: 5 }, { product_id: "KK-0999", rating: 1 }] })).reason, "no_quality_complaints");
  const v = evaluateLeverSkip("supplier", ctx({ reviews: [{ product_id: "KK-0101", rating: 2 }] }));
  assert.equal(v.kind, "hold");
  assert.equal(v.next_action, "ping_justin");
  const p = resolveNextReviveAction(resolveIn({ cycle_rows: [{ lever: "supplier", status: "proposed", revive_step: "8", started_at: ago(1) }] }));
  assert.equal(p.reason, "ping_justin");
});

// ---------------- (c) dismiss vs expiry ----------------

check("dismiss: owner_dismiss logs owner_dismissed and advances", () => {
  const a = resolveNextReviveAction(resolveIn({ cycle_rows: [{ lever: "price", status: "cancelled", closed_reason: "decision_dismissed", revive_step: "1", started_at: ago(10), closed_at: ago(2) }] }));
  assert.equal(a.action, "propose_step");
  assert.equal(a.step, 2);
  assert.equal(a.owner_dismissed_count, 1);
  assert.ok(a.skips.some((s) => s.step === 1 && s.reason === "owner_dismissed"));
});

const expRow = (closedDaysAgo, reason = "decision_expired") => ({
  lever: "price",
  status: "cancelled",
  closed_reason: reason,
  revive_step: "1",
  started_at: ago(closedDaysAgo + 14),
  closed_at: ago(closedDaysAgo),
});

check("expiry: 7d cooldown hold, then retry same step (retry 1, retry 2)", () => {
  const hold = resolveNextReviveAction(resolveIn({ cycle_rows: [expRow(3)] }));
  assert.equal(hold.action, "pause");
  assert.equal(hold.reason, "expiry_cooldown");
  assert.equal(hold.until, new Date(Date.parse(ago(3)) + 7 * DAY).toISOString());
  const r1 = resolveNextReviveAction(resolveIn({ cycle_rows: [expRow(8)] }));
  assert.equal(r1.action, "propose_step");
  assert.equal(r1.step, 1);
  assert.equal(r1.retry, 1);
  const r2 = resolveNextReviveAction(resolveIn({ cycle_rows: [expRow(40, "proposal_expired"), expRow(9, "aged_out")] }));
  assert.equal(r2.step, 1);
  assert.equal(r2.retry, 2);
});

check("expiry: 3rd expiry logs expired_unacted_max_retries and advances without counting", () => {
  const a = resolveNextReviveAction(resolveIn({ cycle_rows: [expRow(70), expRow(40), expRow(1)] }));
  assert.equal(a.action, "propose_step");
  assert.equal(a.step, 2);
  assert.ok(a.skips.some((s) => s.step === 1 && s.reason === "expired_unacted_max_retries"));
  assert.equal(a.tried_count, 0);
  assert.equal(a.owner_dismissed_count, 0);
});

check("blocked_no_trials: system skips + max-retry expiries alone never reach propose_end", () => {
  const rows = [expRow(70), expRow(40), expRow(10)];
  // Step 1 burned by 3 expiries, step 2 skips (virtual bundle) -> next real proposal is step 3.
  const a = resolveNextReviveAction(resolveIn({
    cycle_rows: rows,
    ctx: {
      bundle_rules: [{ rule_type: "virtual_bundle" }],
      season: null,
      reviews: [],
    },
  }));
  // Now log system skips for steps 3-6 too: only skips + max-retry expiry remain.
  assert.equal(a.step, 3);
  const skipped = [3, 4, 5, 6].map((n) => ({ step: n, lever: reviveChecklist()[n - 1].lever, reason: "test_system_skip", at: ago(1) }));
  const b = resolveNextReviveAction(resolveIn({
    cycle_rows: [...rows.slice(0, 2), { ...rows[2], skips: skipped }],
    ctx: { bundle_rules: [{ rule_type: "virtual_bundle" }], season: null, reviews: [] },
  }));
  assert.equal(b.action, "blocked_no_trials");
  assert.equal(b.tried_count, 0);
  assert.equal(b.owner_dismissed_count, 0);
  assert.equal(canProposeEnd(b), false);
  const pkg = buildProposeEndPackage({ sku: "KK-0101", cycle_key: "2026-09-01", tried_count: 0, owner_dismissed_count: 0, skips: b.skips, steps_log: [], sellable_qty: 5, cpi: goodCpi, now: NOW });
  assert.deepEqual(pkg, { ok: false, reason: "blocked_no_trials" });
});

check("collectCycleSkips dedupes by step+reason across rows", () => {
  const s = { step: 2, lever: "bundle", reason: "already_virtual_bundle", at: ago(1) };
  assert.equal(collectCycleSkips([{ lever: "x", status: "reverted", skips: [s] }, { lever: "y", status: "reverted", skips: [s] }]).length, 1);
});

// ---------------- (e) propose_end ----------------

const fullCycle = () => [
  { lever: "price", status: "reverted", revive_step: "1", started_at: ago(150), closed_at: ago(129) },
  { lever: "bundle", status: "cancelled", closed_reason: "owner_dismiss", revive_step: "2", started_at: ago(128), closed_at: ago(120) },
  { lever: "image", status: "inconclusive", revive_step: "3", started_at: ago(110), closed_at: ago(100) },
  { lever: "title", status: "reverted", revive_step: "4", started_at: ago(95), closed_at: ago(81) },
  { lever: "ads", status: "inconclusive", revive_step: "5", started_at: ago(80), closed_at: ago(59) },
  { lever: "ship_offer", status: "reverted", revive_step: "6", started_at: ago(50), closed_at: ago(29) },
];

check("propose_end: exhausted checklist with real trials -> propose_end (trailing 7-8 skips kept)", () => {
  const a = resolveNextReviveAction(resolveIn({ cycle_rows: fullCycle(), ctx: { season: null, reviews: [] } }));
  assert.equal(a.action, "propose_end");
  assert.equal(a.next_action, "propose_end");
  assert.equal(a.tried_count, 5);
  assert.equal(a.owner_dismissed_count, 1);
  assert.ok(a.skips.some((s) => s.step === 7 && s.reason === "not_seasonal_sku"));
  assert.ok(a.skips.some((s) => s.step === 8 && s.reason === "no_quality_complaints"));
});

check("propose_end package: steps_log, sellable_qty, stop_restocking, fire sale, human-end notice, dedupe key", () => {
  const a = resolveNextReviveAction(resolveIn({ cycle_rows: fullCycle(), ctx: { season: null, reviews: [] } }));
  const pkg = buildProposeEndPackage({
    sku: "KK-0101",
    cycle_key: "2026-07-10",
    tried_count: a.tried_count,
    owner_dismissed_count: a.owner_dismissed_count,
    skips: a.skips,
    steps_log: fullCycle(),
    sellable_qty: 7,
    site_price_usd: 19.99,
    cpi: goodCpi,
    now: NOW,
  });
  assert.equal(pkg.ok, true);
  assert.equal(pkg.dedupe_key, "revive-propose-end:KK-0101:2026-07-10");
  assert.equal(pkg.dedupe_key, proposeEndDedupeKey("KK-0101", "2026-07-10"));
  assert.equal(pkg.lever, "propose_end");
  assert.equal(pkg.status, "proposed");
  assert.equal(pkg.package.restock_recommendation, "stop_restocking");
  assert.equal(pkg.package.sellable_qty, 7);
  assert.equal(pkg.package.steps_log.length, 6);
  assert.equal(pkg.package.human_end_notice, HUMAN_END_NOTICE);
  assert.match(pkg.package.human_end_notice, /never/i);
  assert.ok(pkg.skips.some((s) => s.step === 8));
  // fire sale: 1999c * 0.8 = 1599; stripe = round(1599*0.029)+30 = 46+30 = 76; net = 1599 - 428 - 76 = 1095
  const fs = pkg.package.site_fire_sale_option;
  assert.equal(fs.site_price_cents, 1999);
  assert.equal(fs.sale_price_cents, 1599);
  assert.equal(fs.stripe_fee_cents, 76);
  assert.equal(fs.cpi_cents, 428);
  assert.equal(fs.est_net_cents, 1095);
  assert.equal(fs.eligible, true);
});

check("fire sale: below ~$2 soft bar ineligible; cost_unknown => eligible:false", () => {
  // $6.99 -> 699 -> 559; stripe 16+30=46; net 559-428-46 = 85 < 200
  const low = siteFireSaleOption({ site_price_usd: 6.99, cpi: goodCpi });
  assert.equal(low.eligible, false);
  assert.equal(low.reason, "below_soft_bar");
  const unk = siteFireSaleOption({ site_price_usd: 49.99, cpi: landedCpi({ unit_cost_usd: 0 }) });
  assert.equal(unk.eligible, false);
  assert.equal(unk.reason, "cost_unknown");
  assert.equal(unk.est_net_cents, null);
});

check("30d dismiss cooldown blocks propose_end; expires after 30d", () => {
  assert.equal(isProposeEndCooldownActive(ago(10), NOW), true);
  assert.equal(isProposeEndCooldownActive(ago(31), NOW), false);
  assert.equal(isProposeEndCooldownActive(null, NOW), false);
  const base = { sku: "KK-0101", cycle_key: "2026-07-10", tried_count: 2, owner_dismissed_count: 0, skips: [], steps_log: [], sellable_qty: 3, site_price_usd: 19.99, cpi: goodCpi, now: NOW };
  const blocked = buildProposeEndPackage({ ...base, last_propose_end_dismissed_at: ago(10) });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, "dismiss_cooldown");
  assert.equal(buildProposeEndPackage({ ...base, last_propose_end_dismissed_at: ago(31) }).ok, true);
});


// Stuck auto-handoff slots (KK-0002 Dec 16-22): released as skipped, never left locking the SKU.
const reviveCtx = { sku: "KK-0002", ebay_price_cents: 1997, cpi: goodCpi, current_ad_rate: null, bundle_rules: [], season: null, reviews: [] };
check("stuck handoff slot: proposed auto_handoff revive slot older than 3d is stuck", () => {
  const slot = { status: "proposed", created_at: ago(5.7), started_at: null, policy_flags: { revive: true, auto_handoff: true, revive_route: "plan54_price_auto_apply" } };
  assert.equal(isStuckReviveHandoffSlot(slot, NOW), true);
  assert.equal(isStuckReviveHandoffSlot({ ...slot, created_at: ago(1) }, NOW), false);
  assert.equal(isStuckReviveHandoffSlot({ ...slot, status: "active" }, NOW), false);
  assert.equal(isStuckReviveHandoffSlot({ ...slot, started_at: ago(5) }, NOW), false);
  assert.equal(isStuckReviveHandoffSlot({ ...slot, policy_flags: { revive: true, propose_only: true } }, NOW), false);
  assert.equal(isStuckReviveHandoffSlot({ ...slot, policy_flags: {} }, NOW), false);
});
check("stuck handoff slot released as skipped lets the cycle move to the next lever", () => {
  const open = { lever: "price", status: "proposed", revive_step: "1", created_at: ago(6), policy_flags: { revive: true, auto_handoff: true } };
  const base = { sku: "KK-0002", now: NOW, sellable_qty: 3, sales: [], ctx: reviveCtx };
  const before = resolveNextReviveAction({ ...base, cycle_rows: [open] });
  assert.equal(before.action, "pause");
  assert.equal(before.reason, "step_open");
  const released = { ...open, status: "skipped", closed_reason: "revive_handoff_unapplied", closed_at: NOW };
  const next = resolveNextReviveAction({ ...base, cycle_rows: [released] });
  assert.notEqual(next.action, "pause");
  if (next.action === "propose_step") assert.notEqual(next.lever, "price");
  console.log("      released slot -> " + next.action + (next.lever ? " " + next.lever : ""));
});
check("handoff decline releases price/title/image slots, not applied/timeout/bundle marks", () => {
  assert.equal(reviveHandoffDeclined("plan54_price_auto_apply", { ok: true, applied: false, refused: true }), true);
  assert.equal(reviveHandoffDeclined("plan49_listing_auto", { ok: true, applied: false, refused: true }), true);
  assert.equal(reviveHandoffDeclined("plan51_image_auto", { ok: true, applied: false, refused: true }), true);
  assert.equal(reviveHandoffDeclined("plan54_price_auto_apply", { ok: true, applied: true, refused: false }), false);
  assert.equal(reviveHandoffDeclined("plan54_price_auto_apply", { ok: false, applied: false, refused: false }), false);
  assert.equal(reviveHandoffDeclined("plan54_price_auto_apply", { ok: true, applied: false, refused: false }), false);
  assert.equal(reviveHandoffDeclined("plan53_bundle_mark", { ok: true, applied: false, refused: true }), false);
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
