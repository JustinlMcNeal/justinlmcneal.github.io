#!/usr/bin/env node
// KK Brain learning loop — pure-logic self-test (brain/07-learning-loop phase 3).
// Run: node scripts/brain/brain-experiment-selftest.mjs   (Node 24+ runs the .ts core directly)
// No network, no DB, no secrets. Prints one line per check; exits 1 on any failure.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  canonicalLever,
  windowFor,
  isMarketplaceSalesLever,
  normalizeChangeFingerprint,
  canMoveExperiment,
  statusForOutcome,
  decisionStatusForOutcome,
  isSettledFinanceStatus,
  isCancelledBeforeShip,
  netProfitCents,
  isSingleSkuOrder,
  eligibleOrders,
  computeStretch,
  checkEarlyHarm,
  checkSettlementGrace,
  judgeExperiment,
  EXPERIMENT_MOVES,
} from "../../supabase/functions/_shared/brainExperimentCore.ts";

let failed = 0;
function check(name, fn) {
  try {
    fn();
    console.log(`ok   ${name}`);
  } catch (e) {
    failed++;
    console.log(`FAIL ${name}: ${e && e.message ? e.message : e}`);
  }
}

const DAY = 86_400_000;
const START = Date.parse("2026-11-01T00:00:00Z");
const iso = (d) => new Date(START + d * DAY).toISOString();
const SKU = "KK-TEST-1";
let n = 0;
const order = (over = {}) => ({
  order_id: "o" + ++n,
  ordered_at: iso(1),
  finance_status: "complete",
  product_codes: [SKU],
  units: 1,
  profit_cents: 500,
  refund_status: null,
  refund_reason: null,
  refund_amount_cents: 0,
  has_unmapped_line: false,
  ...over,
});
const judge = (over = {}) =>
  judgeExperiment({
    sku: SKU,
    started_at: iso(0),
    window_ends_at: iso(21),
    now: iso(22),
    baseline_units_per_day: 0.1,
    baseline_profit_per_unit_cents: 400,
    orders: [],
    ebay_do_not_list: false,
    stockout_in_window: false,
    ...over,
  });

// ---- core file hygiene
check("core is erasable TS with zero imports", () => {
  const src = readFileSync(new URL("../../supabase/functions/_shared/brainExperimentCore.ts", import.meta.url), "utf8");
  assert.equal(/^\s*import\s/m.test(src), false, "has import");
  assert.equal(/\bexport\s+enum\b|^\s*enum\s/m.test(src), false, "has enum");
  assert.equal(/\bnamespace\s+\w+\s*\{/.test(src), false, "has namespace");
  assert.equal(/constructor\s*\(\s*(public|private|protected|readonly)\s/.test(src), false, "has parameter property");
  assert.equal(/https?:\/\/(esm\.sh|deno\.land|jsr\.io)/.test(src), false, "has URL import");
  assert.equal(/brain-safe-act|ebay-manage|createClient/.test(src), false, "references marketplace/supabase client");
});

// ---- levers & windows
check("canonicalLever aliases", () => {
  const map = {
    image: "image", images: "image", IMAGES: "image",
    title: "title", ebay_title: "title", description: "title", ebay_description: "title", aspects: "title", ebay_aspects: "title",
    price: "price", ebay_price: "price", ads: "ads", ebay_ads: "ads",
    bundle: "bundle", bundle_discount: "bundle", ship_offer: "ship_offer", best_offer: "ship_offer", "best-offer": "ship_offer",
    relaunch: "relaunch", season: "season", supplier: "supplier", " Ebay Title ": "title",
  };
  for (const [k, v] of Object.entries(map)) assert.equal(canonicalLever(k), v, k);
  assert.equal(canonicalLever("qty"), null);
  assert.equal(canonicalLever(""), null);
  assert.equal(canonicalLever(null), null);
});
check("windowFor defaults", () => {
  assert.equal(windowFor("image"), 10);
  assert.equal(windowFor("images"), 10);
  assert.equal(windowFor("ebay_title"), 14);
  assert.equal(windowFor("aspects"), 14);
  for (const l of ["price", "ads", "bundle", "bundle_discount", "ship_offer", "best_offer"]) assert.equal(windowFor(l), 21, l);
  assert.equal(windowFor("relaunch"), 14);
  assert.equal(windowFor("season"), null);
  assert.equal(windowFor("supplier"), null);
  assert.equal(windowFor("nope"), null);
});
check("isMarketplaceSalesLever", () => {
  assert.equal(isMarketplaceSalesLever("price"), true);
  assert.equal(isMarketplaceSalesLever("relaunch"), true);
  assert.equal(isMarketplaceSalesLever("season"), false);
  assert.equal(isMarketplaceSalesLever("supplier"), false);
  assert.equal(isMarketplaceSalesLever("unknown"), false);
});
check("normalizeChangeFingerprint matches DB normalization", () => {
  assert.equal(normalizeChangeFingerprint("  Price  TO\t$19.99\n"), "price to $19.99");
  assert.equal(normalizeChangeFingerprint("price to $19.99"), normalizeChangeFingerprint("PRICE   to  $19.99 "));
  assert.notEqual(normalizeChangeFingerprint("price to $19.99"), normalizeChangeFingerprint("price to $18.99"));
  assert.equal(normalizeChangeFingerprint("   "), null);
  assert.equal(normalizeChangeFingerprint(null), null);
});

// ---- statuses
check("canMoveExperiment legal + illegal moves", () => {
  assert.equal(canMoveExperiment("proposed", "active"), true);
  assert.equal(canMoveExperiment("proposed", "skipped"), true);
  assert.equal(canMoveExperiment("proposed", "cancelled"), true);
  for (const t of ["kept", "reverted", "inconclusive", "cancelled"]) assert.equal(canMoveExperiment("active", t), true, t);
  assert.equal(canMoveExperiment("proposed", "kept"), false);
  assert.equal(canMoveExperiment("active", "proposed"), false);
  assert.equal(canMoveExperiment("active", "active"), false);
  assert.equal(canMoveExperiment("active", "skipped"), false);
  for (const t of ["kept", "reverted", "inconclusive", "skipped", "cancelled"]) {
    assert.equal(EXPERIMENT_MOVES[t].length, 0, t + " terminal");
    assert.equal(canMoveExperiment(t, "active"), false);
  }
  assert.equal(canMoveExperiment("bogus", "active"), false);
});
check("season/supplier never go active", () => {
  assert.equal(canMoveExperiment("proposed", "active", "season"), false);
  assert.equal(canMoveExperiment("proposed", "active", "supplier"), false);
  assert.equal(canMoveExperiment("proposed", "active", "price"), true);
  assert.equal(canMoveExperiment("proposed", "cancelled", "season"), true);
});
check("decisionStatusForOutcome: keep -> acted (never approved)", () => {
  assert.equal(decisionStatusForOutcome("keep"), "acted");
  assert.equal(decisionStatusForOutcome("revert"), "reverted");
  assert.equal(decisionStatusForOutcome("inconclusive"), "inconclusive");
  assert.equal(decisionStatusForOutcome("refused"), "dismissed");
  assert.throws(() => decisionStatusForOutcome("approved"));
  assert.equal(statusForOutcome("keep"), "kept");
  assert.equal(statusForOutcome("revert"), "reverted");
  assert.equal(statusForOutcome("inconclusive"), "inconclusive");
});

// ---- finance / orders
check("isSettledFinanceStatus counts estimated_no_ad_fee (organic)", () => {
  assert.equal(isSettledFinanceStatus("complete"), true);
  assert.equal(isSettledFinanceStatus("estimated_no_ad_fee"), true);
  assert.equal(isSettledFinanceStatus("pending"), false);
  assert.equal(isSettledFinanceStatus("estimated"), false);
  assert.equal(isSettledFinanceStatus(null), false);
});
check("pre-ship cancel detection", () => {
  assert.equal(isCancelledBeforeShip({ refund_status: "full", refund_reason: null }), true);
  assert.equal(isCancelledBeforeShip({ refund_status: "full", refund_reason: "cancelled_before_ship" }), true);
  assert.equal(isCancelledBeforeShip({ refund_status: "full", refund_reason: "returned" }), false);
  assert.equal(isCancelledBeforeShip({ refund_status: "partial", refund_reason: null }), false);
  assert.equal(isCancelledBeforeShip({ refund_status: null, refund_reason: null }), false);
});
check("netProfitCents subtracts post-ship refunds", () => {
  assert.equal(netProfitCents(order({ profit_cents: 500 })), 500);
  assert.equal(netProfitCents(order({ profit_cents: 500, refund_status: "full", refund_reason: "returned", refund_amount_cents: 1200 })), -700);
  assert.equal(netProfitCents(order({ profit_cents: 500, refund_status: "partial", refund_reason: "refunded_kept_item", refund_amount_cents: 200 })), 300);
});
check("single-SKU: multi-variant same code counts, mixed codes do not", () => {
  assert.equal(isSingleSkuOrder(order({ product_codes: [SKU, SKU, SKU] }), SKU), true);
  assert.equal(isSingleSkuOrder(order({ product_codes: [SKU, "OTHER"] }), SKU), false);
  assert.equal(isSingleSkuOrder(order({ product_codes: ["OTHER"] }), SKU), false);
  assert.equal(isSingleSkuOrder(order({ product_codes: [] }), SKU), false);
});
check("eligibleOrders drops unmapped, cancelled, mixed, out-of-window", () => {
  const os = [
    order(),
    order({ has_unmapped_line: true }),
    order({ refund_status: "full", refund_reason: null }),
    order({ product_codes: [SKU, "X"] }),
    order({ ordered_at: iso(-1) }),
    order({ ordered_at: iso(30) }),
    order({ product_codes: [SKU, SKU], units: 2 }),
  ];
  const e = eligibleOrders(os, SKU, iso(0), iso(21));
  assert.equal(e.length, 2);
});

// ---- stretch
check("computeStretch unwired -> impressions_unwired + 0d", () => {
  assert.deepEqual(computeStretch({ impressions: null, floor: 500, windowDays: 21 }), { stretch_days: 0, stretch_reason: "impressions_unwired" });
  assert.deepEqual(computeStretch({ impressions: undefined, floor: 500, windowDays: 14 }), { stretch_days: 0, stretch_reason: "impressions_unwired" });
});
check("computeStretch wired below floor -> +7d up to cap", () => {
  assert.equal(computeStretch({ impressions: 100, floor: 500, windowDays: 14 }).stretch_days, 7);
  assert.equal(computeStretch({ impressions: 100, floor: 500, windowDays: 14, currentStretchDays: 7 }).stretch_days, 7);
  assert.equal(computeStretch({ impressions: 100, floor: 500, windowDays: 14, capDays: 18 }).stretch_days, 4);
  assert.equal(computeStretch({ impressions: 900, floor: 500, windowDays: 14 }).stretch_days, 0);
});

// ---- early harm
check("checkEarlyHarm: 2 losing settled orders", () => {
  const r = checkEarlyHarm({ sku: SKU, orders: [order({ profit_cents: -50 }), order({ profit_cents: -10 })], started_at: iso(0) });
  assert.equal(r.harm, true);
  assert.equal(r.harm_reason, "losing_orders");
});
check("checkEarlyHarm: settled net loss <= -200c", () => {
  const r = checkEarlyHarm({ sku: SKU, orders: [order({ profit_cents: -250 })], started_at: iso(0) });
  assert.equal(r.harm, true);
  assert.equal(r.harm_reason, "window_net_loss");
  assert.equal(checkEarlyHarm({ sku: SKU, orders: [order({ profit_cents: -150 })], started_at: iso(0) }).harm, false);
});
check("checkEarlyHarm: post-ship refund harm counts", () => {
  const r = checkEarlyHarm({ sku: SKU, orders: [order({ profit_cents: 400, refund_status: "full", refund_reason: "returned", refund_amount_cents: 1500 })], started_at: iso(0) });
  assert.equal(r.harm, true);
  assert.equal(r.settled_net_profit_cents, -1100);
});
check("checkEarlyHarm ignores unsettled, pre-ship cancel, unmapped, mixed", () => {
  const r = checkEarlyHarm({
    sku: SKU,
    started_at: iso(0),
    orders: [
      order({ profit_cents: -900, finance_status: "pending" }),
      order({ profit_cents: -900, refund_status: "full", refund_reason: null }),
      order({ profit_cents: -900, has_unmapped_line: true }),
      order({ profit_cents: -900, product_codes: [SKU, "Y"] }),
    ],
  });
  assert.equal(r.harm, false);
});
check("checkEarlyHarm counts organic estimated_no_ad_fee losses", () => {
  const r = checkEarlyHarm({ sku: SKU, started_at: iso(0), orders: [order({ finance_status: "estimated_no_ad_fee", profit_cents: -300 })] });
  assert.equal(r.harm, true);
});
check("checkEarlyHarm CTR drop only when wired >= 200 impressions", () => {
  assert.equal(checkEarlyHarm({ sku: SKU, orders: [], ctr: { ctr_before: 0.04, ctr_after: 0.01, impressions_after: 250 } }).harm_reason, "ctr_drop");
  assert.equal(checkEarlyHarm({ sku: SKU, orders: [], ctr: { ctr_before: 0.04, ctr_after: 0.01, impressions_after: 150 } }).harm, false);
  assert.equal(checkEarlyHarm({ sku: SKU, orders: [], ctr: { ctr_before: null, ctr_after: 0.01, impressions_after: 500 } }).harm, false);
});

// ---- settlement grace
check("checkSettlementGrace holds up to 48h when unsettled & no harm", () => {
  const os = [order({ ordered_at: iso(20), finance_status: "pending" })];
  const g = checkSettlementGrace({ sku: SKU, orders: os, started_at: iso(0), window_ends_at: iso(21), now: iso(21.5), harm: false });
  assert.equal(g.hold, true);
  assert.equal(g.settlement_grace_until, iso(23));
  assert.equal(checkSettlementGrace({ sku: SKU, orders: os, started_at: iso(0), window_ends_at: iso(21), now: iso(23.1), harm: false }).hold, false);
  assert.equal(checkSettlementGrace({ sku: SKU, orders: os, started_at: iso(0), window_ends_at: iso(21), now: iso(21.5), harm: true }).hold, false);
  assert.equal(checkSettlementGrace({ sku: SKU, orders: os, started_at: iso(0), window_ends_at: iso(21), now: iso(20.5), harm: false }).hold, false);
  assert.equal(checkSettlementGrace({ sku: SKU, orders: [order()], started_at: iso(0), window_ends_at: iso(21), now: iso(21.5), harm: false }).hold, false);
});
check("checkSettlementGrace ignores unsettled pre-ship cancels", () => {
  const os = [order({ ordered_at: iso(20), finance_status: "pending", refund_status: "full", refund_reason: null })];
  assert.equal(checkSettlementGrace({ sku: SKU, orders: os, started_at: iso(0), window_ends_at: iso(21), now: iso(21.5), harm: false }).hold, false);
});

// ---- judge
check("judge: quiet window mid-way holds", () => {
  const j = judge({ now: iso(10) });
  assert.equal(j.action, "hold");
  assert.equal(j.closed_reason, "in_window");
});
check("judge: mid-window clear harm -> early_harm_stop revert", () => {
  const j = judge({ now: iso(8), orders: [order({ profit_cents: -100 }), order({ profit_cents: -100, ordered_at: iso(2) })] });
  assert.equal(j.action, "close");
  assert.equal(j.outcome, "revert");
  assert.equal(j.status, "reverted");
  assert.equal(j.closed_reason, "early_harm_stop");
  assert.equal(decisionStatusForOutcome(j.outcome), "reverted");
});
check("judge: stockout never yields revert", () => {
  const harmful = [order({ profit_cents: -500 }), order({ profit_cents: -500 })];
  for (const now of [iso(8), iso(22)]) {
    const j = judge({ now, orders: harmful, stockout_in_window: true });
    assert.notEqual(j.outcome, "revert");
    assert.equal(j.outcome, "inconclusive");
    assert.equal(j.contamination_reason, "stockout_in_window");
    assert.equal(j.harm, true, "harm still recorded");
  }
});
check("judge: do_not_list (or unknown) -> inconclusive, never revert", () => {
  for (const flag of [true, null]) {
    const j = judge({ now: iso(5), ebay_do_not_list: flag, orders: [order({ profit_cents: -900 })] });
    assert.equal(j.outcome, "inconclusive");
    assert.equal(j.contamination_reason, "do_not_list_flagged");
  }
});
check("judge: stockout after keep already cleared -> keep", () => {
  const os = [order({ ordered_at: iso(2) }), order({ ordered_at: iso(5) }), order({ ordered_at: iso(9) })];
  const j = judge({ orders: os, stockout_in_window: true });
  assert.equal(j.outcome, "keep");
});
check("judge: settlement grace at window end", () => {
  const j = judge({ now: iso(21.5), orders: [order({ ordered_at: iso(3) }), order({ ordered_at: iso(20.5), finance_status: "pending" })] });
  assert.equal(j.action, "hold");
  assert.equal(j.closed_reason, "settlement_grace");
  assert.equal(j.settlement_grace_until, iso(23));
});
check("judge: keep on units lift (organic estimated_no_ad_fee counts)", () => {
  const os = [
    order({ finance_status: "estimated_no_ad_fee", ordered_at: iso(2) }),
    order({ finance_status: "estimated_no_ad_fee", ordered_at: iso(6) }),
    order({ finance_status: "complete", ordered_at: iso(9) }),
  ];
  const j = judge({ orders: os, baseline_units_per_day: 0.1 });
  assert.equal(j.outcome, "keep");
  assert.equal(j.status, "kept");
  assert.equal(j.metrics_after.window_units, 3);
  assert.equal(decisionStatusForOutcome(j.outcome), "acted");
});
check("judge: keep on profit/unit lift at >= 0.85x baseline rate", () => {
  const os = [order({ profit_cents: 600, ordered_at: iso(2) }), order({ profit_cents: 600, ordered_at: iso(9) })];
  const j = judge({ orders: os, baseline_units_per_day: 2 / 21, baseline_profit_per_unit_cents: 400 });
  assert.equal(j.outcome, "keep");
});
check("judge: +50c profit lift path", () => {
  const os = [order({ profit_cents: 160, ordered_at: iso(2) }), order({ profit_cents: 160, ordered_at: iso(9) })];
  const j = judge({ orders: os, baseline_units_per_day: 2 / 21, baseline_profit_per_unit_cents: 100 });
  assert.equal(j.outcome, "keep");
});
check("judge: 1 unit is below sample floor -> inconclusive", () => {
  const j = judge({ orders: [order({ profit_cents: 2000 })], baseline_units_per_day: 0, thin_extended: true });
  assert.equal(j.outcome, "inconclusive");
  assert.equal(j.closed_reason, "sample_below_floor");
});
check("judge: flat rate -> inconclusive (no thrash)", () => {
  const os = [order({ profit_cents: 400, ordered_at: iso(2) }), order({ profit_cents: 400, ordered_at: iso(9) })];
  const j = judge({ orders: os, baseline_units_per_day: 2 / 21, baseline_profit_per_unit_cents: 400 });
  assert.equal(j.outcome, "inconclusive");
  assert.equal(j.closed_reason, "no_clear_signal");
});
check("judge: negative profit/unit at close -> revert", () => {
  const j = judge({ orders: [order({ profit_cents: -150, ordered_at: iso(3) })] });
  assert.equal(j.outcome, "revert");
  assert.equal(j.closed_reason, "window_harm");
  assert.equal(j.harm, true);
});
check("judge: post-ship refund harm at close -> revert", () => {
  const os = [order({ profit_cents: 400, refund_status: "full", refund_reason: "returned", refund_amount_cents: 900, ordered_at: iso(4) })];
  const j = judge({ orders: os });
  assert.equal(j.outcome, "revert");
});
check("judge: pre-ship cancels and unmapped-line orders are excluded", () => {
  const os = [
    order({ profit_cents: -900, refund_status: "full", refund_reason: null, ordered_at: iso(2) }),
    order({ profit_cents: -900, has_unmapped_line: true, ordered_at: iso(3) }),
    order({ profit_cents: 700, ordered_at: iso(4) }),
    order({ profit_cents: 700, ordered_at: iso(8) }),
  ];
  const j = judge({ orders: os, baseline_units_per_day: 0.05 });
  assert.equal(j.metrics_after.window_orders, 2);
  assert.equal(j.outcome, "keep");
});
check("judge: multi-variant single-SKU order counts its units", () => {
  const os = [order({ product_codes: [SKU, SKU], units: 2, profit_cents: 900, ordered_at: iso(4) })];
  const j = judge({ orders: os, baseline_units_per_day: 0.05 });
  assert.equal(j.metrics_after.window_units, 2);
  assert.equal(j.outcome, "keep");
});
check("judge: zero sales at close -> inconclusive, not revert", () => {
  const j = judge({ thin_extended: true });
  assert.equal(j.outcome, "inconclusive");
  assert.equal(j.harm, false);
});

if (failed) {
  console.log(`\nbrain-experiment-selftest: ${failed} FAILED`);
  process.exit(1);
}
console.log("\nbrain-experiment-selftest: all checks passed");
