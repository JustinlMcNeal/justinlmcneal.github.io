#!/usr/bin/env node
// KK Brain restock + parcel proposal — pure-logic self-test (brain/13-restock-parcel phase 3).
// Run: node scripts/brain/brain-restock-selftest.mjs   (Node 24+ runs the .ts core directly)
// No network, no DB, no secrets. Prints one line per check; exits 1 on any failure.

import assert from "node:assert/strict";
import {
  FALLBACK_MODEL,
  HARD_CAP_GRAMS,
  MIN_CHARGED_KG,
  resolveShippingModel,
  chargedGrams,
  shippingCnyForKg,
  estimateLabelCostUsd,
  expectedUnitProfitUsd,
  softCapUsd,
  trialReserve,
  holidayWindow,
  lineSkipReason,
  priceLines,
  enforceHardCap,
  withinHardCap,
  buildRestockProposal,
} from "../../supabase/functions/_shared/parcelProposalCore.ts";

let failed = 0;
let passed = 0;
let assertions = 0;
function check(name, fn) {
  try {
    fn();
    passed++;
    console.log("ok   " + name);
  } catch (e) {
    failed++;
    console.log("FAIL " + name + ": " + (e && e.message ? e.message : e));
  }
}
const eq = (a, b, m) => { assertions++; assert.equal(a, b, m); };
const ok = (v, m) => { assertions++; assert.ok(v, m); };
const near = (a, b, m, eps = 1e-6) => { assertions++; assert.ok(Math.abs(a - b) <= eps, (m || "near") + ": " + a + " vs " + b); };

// A non-holiday date keeps themed share out of the basic fills.
const OFF = "2026-04-15";
const M = resolveShippingModel(null);
const R = { fvfPct: 13.25, fixedFeeUsd: 0.4, adPct: 8 };

let seq = 0;
function cand(over = {}) {
  seq++;
  return {
    product_id: "p" + seq,
    code: "KK-9" + String(seq).padStart(3, "0"),
    name: "Item " + seq,
    sellable: 0,
    units_30d: 10,
    units_90d: 20,
    days_of_cover: 0,
    suggested_qty: 10,
    unit_weight_g: 100,
    last_unit_price_cny: 10,
    sell_price_usd: 20,
    score_overall: 50,
    score_state: "active",
    ...over,
  };
}

// --- math mirrors parcelPlanMath.js --------------------------------------------------
check("fallback model = parcelPlanMath FALLBACK_MODEL (300 / 55 / 1.25 / FX 7.21), min 0.5 kg", () => {
  eq(FALLBACK_MODEL.fixedCny, 300); eq(FALLBACK_MODEL.perKgCny, 55);
  eq(FALLBACK_MODEL.volumeFactor, 1.25); eq(FALLBACK_MODEL.fxRate, 7.21); eq(MIN_CHARGED_KG, 0.5);
  eq(M.fxRate, 7.21);
  const fit = resolveShippingModel({ fixedCny: 250, perKgCny: 60, volumeFactor: 1.4, fxRate: 7.1 });
  eq(fit.fixedCny, 250); eq(fit.volumeFactor, 1.4); eq(fit.fxRate, 7.1);
  eq(resolveShippingModel({ fxRate: 0, perKgCny: -1 }).fxRate, 7.21);
  eq(resolveShippingModel({ fxRate: 0, perKgCny: -1 }).perKgCny, 55);
});
check("charged grams + shipping CNY formula", () => {
  eq(chargedGrams(1000, 1.25), 1250);
  eq(shippingCnyForKg(0.1, M), 300 + 55 * 0.5); // min charged kg
  eq(shippingCnyForKg(2, M), 300 + 110);
});
check("label tiers match profitPreview.estimateLabelCost", () => {
  eq(estimateLabelCostUsd(0), null); eq(estimateLabelCostUsd(100), 4.85); eq(estimateLabelCostUsd(200), 5.3);
  eq(estimateLabelCostUsd(400), 6.2); eq(estimateLabelCostUsd(800), 8.5); eq(estimateLabelCostUsd(40000), null);
  // profit = sell*(1-13.25%-8%) - 0.40 - label - landed
  near(expectedUnitProfitUsd(20, 100, 3, R), 20 * (1 - 0.1325 - 0.08) - 0.4 - 4.85 - 3);
});

// --- (a) over-cap refusal ---------------------------------------------------------------
check("(a) hard cap: drops weakest profit/charged-g line until physical AND charged <= 8500 g", () => {
  const strong = cand({ unit_weight_g: 500, last_unit_price_cny: 5, sell_price_usd: 40, suggested_qty: 8 });
  const weak = cand({ unit_weight_g: 500, last_unit_price_cny: 40, sell_price_usd: 15, suggested_qty: 8 });
  const lines = priceLines([{ c: strong, qty: 8, themed: false }, { c: weak, qty: 8, themed: false }], M, R);
  ok(!withinHardCap(lines, M), "8000 g raw = 10000 g charged should be over");
  const r = enforceHardCap(lines, M);
  eq(r.lines.length, 1); eq(r.lines[0].product_id, strong.product_id);
  eq(r.dropped[0].product_id, weak.product_id); eq(r.dropped[0].reason, "hard_cap_8500g");
  ok(withinHardCap(r.lines, M));
});
check("(a) charged weight alone triggers the cap (7000 g physical * 1.25 = 8750 g)", () => {
  const a = cand({ unit_weight_g: 3500, suggested_qty: 1, sell_price_usd: 200 });
  const b = cand({ unit_weight_g: 3500, suggested_qty: 1, sell_price_usd: 100 });
  const lines = priceLines([{ c: a, qty: 1, themed: false }, { c: b, qty: 1, themed: false }], M, R);
  ok(7000 <= HARD_CAP_GRAMS && !withinHardCap(lines, M));
  eq(enforceHardCap(lines, M).lines.length, 1);
});
check("(a) builder never returns a parcel over 8500 g even with huge demand + cap", () => {
  const cs = [];
  for (let i = 0; i < 6; i++) cs.push(cand({ unit_weight_g: 300, last_unit_price_cny: 3, sell_price_usd: 30, suggested_qty: 50 }));
  const p = buildRestockProposal({ candidates: cs, profit30dUsd: 100000, today: OFF, model: { fxRate: 1000 } });
  eq(p.status, "proposal");
  ok(p.totals.charged_grams > 8000, "cap should bind: " + p.totals.charged_grams);
  ok(p.totals.raw_grams <= 8500 && p.totals.charged_grams <= 8500, JSON.stringify(p.totals));
});

// --- (b) soft-cap-zero empty -----------------------------------------------------------
check("(b) soft cap = min(500, 0.5 * profit30d); missing / <= 0 -> 0", () => {
  eq(softCapUsd(2000), 500); eq(softCapUsd(400), 200); eq(softCapUsd(0), 0);
  eq(softCapUsd(-50), 0); eq(softCapUsd(null), 0); eq(softCapUsd(undefined), 0);
});
for (const v of [null, 0, -12.5, undefined]) {
  check("(b) profit30d=" + v + " -> warn soft_cap_zero with zero lines", () => {
    const p = buildRestockProposal({ candidates: [cand()], profit30dUsd: v, today: OFF });
    eq(p.status, "warn"); eq(p.reason, "soft_cap_zero"); eq(p.lines.length, 0); eq(p.caps.soft_cap_usd, 0);
  });
}
check("no candidates -> silence (no row)", () => {
  const p = buildRestockProposal({ candidates: [], profit30dUsd: 800, today: OFF });
  eq(p.status, "silent"); eq(p.lines.length, 0);
});

// --- (c) missing-weight skip -------------------------------------------------------------
check("(c) skip weight <= 0 / null and non-positive CNY price (never invent landed cost)", () => {
  eq(lineSkipReason(cand({ unit_weight_g: 0 }), M), "missing_weight");
  eq(lineSkipReason(cand({ unit_weight_g: null }), M), "missing_weight");
  eq(lineSkipReason(cand({ last_unit_price_cny: 0 }), M), "missing_unit_price_cny");
  eq(lineSkipReason(cand({ last_unit_price_cny: null }), M), "missing_unit_price_cny");
  eq(lineSkipReason(cand(), M), null);
});
check("(c) builder skips missing-weight line, keeps good one", () => {
  const bad = cand({ unit_weight_g: 0 });
  const good = cand();
  const p = buildRestockProposal({ candidates: [bad, good], profit30dUsd: 1000, today: OFF });
  eq(p.status, "proposal");
  ok(!p.lines.some((l) => l.product_id === bad.product_id));
  ok(p.skipped.some((s) => s.product_id === bad.product_id && s.reason === "missing_weight"));
});
check("(c) all candidates unfillable -> warn empty_after_filters", () => {
  const p = buildRestockProposal({ candidates: [cand({ unit_weight_g: 0 }), cand({ last_unit_price_cny: -1 })], profit30dUsd: 1000, today: OFF });
  eq(p.status, "warn"); eq(p.reason, "empty_after_filters"); eq(p.lines.length, 0);
});

// --- (d) trial reserve on healthy fill ----------------------------------------------------
check("(d) trial reserve ~$50 split into 2-4 empty slots", () => {
  const t = trialReserve(500);
  eq(t.reserve_usd, 50); ok(t.slots.length >= 2 && t.slots.length <= 4);
  ok(t.slots.every((s) => s.kind === "trial" && !("product_id" in s)));
  eq(trialReserve(0).slots.length, 0);
});
check("(d) healthy fill carries trial slots and stays within soft cap minus reserve", () => {
  const cs = [cand({ suggested_qty: 40 }), cand({ suggested_qty: 40, sell_price_usd: 25 }), cand({ suggested_qty: 40, unit_weight_g: 80 })];
  const p = buildRestockProposal({ candidates: cs, profit30dUsd: 1200, today: OFF });
  eq(p.status, "proposal"); ok(p.lines.length > 0);
  eq(p.caps.soft_cap_usd, 500); eq(p.caps.trial_reserve_usd, 50);
  ok(p.trial_slots.length >= 2 && p.trial_slots.length <= 4);
  ok(p.totals.cash_usd <= p.caps.soft_cap_usd - p.caps.trial_reserve_usd + 0.01, "cash " + p.totals.cash_usd);
  ok(p.lines.every((l) => l.expected_profit_usd > 0));
  eq(p.planner_path, "/pages/admin/parcelImports.html#parcelPlanner");
});

// --- (e) single-unit overweight -----------------------------------------------------------
check("(e) single unit > 8500 g physical or charged is excluded", () => {
  eq(lineSkipReason(cand({ unit_weight_g: 9000 }), M), "single_unit_over_hard_cap");
  eq(lineSkipReason(cand({ unit_weight_g: 7000 }), M), "single_unit_over_hard_cap"); // 8750 charged
  const heavy = cand({ unit_weight_g: 9000, sell_price_usd: 500 });
  const p = buildRestockProposal({ candidates: [heavy, cand()], profit30dUsd: 1000, today: OFF });
  ok(!p.lines.some((l) => l.product_id === heavy.product_id));
  ok(p.skipped.some((s) => s.product_id === heavy.product_id && s.reason === "single_unit_over_hard_cap"));
});

// --- positive fill order + seatbelts -------------------------------------------------------
check("fill order: best expected profit per charged gram first; losers never added", () => {
  const best = cand({ unit_weight_g: 50, last_unit_price_cny: 5, sell_price_usd: 20, suggested_qty: 5 });
  const mid = cand({ unit_weight_g: 200, last_unit_price_cny: 10, sell_price_usd: 20, suggested_qty: 5 });
  const loser = cand({ unit_weight_g: 200, last_unit_price_cny: 150, sell_price_usd: 10, suggested_qty: 5 });
  const p = buildRestockProposal({ candidates: [mid, loser, best], profit30dUsd: 1000, today: OFF });
  eq(p.lines[0].product_id, best.product_id);
  ok(p.lines.some((l) => l.product_id === mid.product_id));
  ok(!p.lines.some((l) => l.product_id === loser.product_id));
});
check("score tie-break: higher overall first when profit/g ties; excluded state skipped", () => {
  const lo = cand({ score_overall: 40 });
  const hi = cand({ score_overall: 90 });
  const ex = cand({ score_state: "excluded", score_overall: 99 });
  const p = buildRestockProposal({ candidates: [lo, hi, ex], profit30dUsd: 1000, today: OFF });
  eq(p.lines[0].product_id, hi.product_id);
  ok(!p.lines.some((l) => l.product_id === ex.product_id));
});
check("stop_restocking / propose_end ids excluded; all excluded -> silence", () => {
  const a = cand(); const b = cand();
  const p = buildRestockProposal({ candidates: [a, b], profit30dUsd: 1000, today: OFF, excludeProductIds: [a.product_id] });
  ok(!p.lines.some((l) => l.product_id === a.product_id));
  const q = buildRestockProposal({ candidates: [a], profit30dUsd: 1000, today: OFF, excludeProductIds: [a.product_id] });
  eq(q.status, "silent");
});
check("ebay_do_not_list fail-closed when the flag is present", () => {
  eq(lineSkipReason(cand({ ebay_do_not_list: true }), M), "ebay_do_not_list");
  eq(lineSkipReason(cand({ ebay_do_not_list: false }), M), null);
});

// --- holiday / themed share ------------------------------------------------------------------
check("holiday windows: Christmas (beanie), July 4 (empty themed slot), off-season closed", () => {
  const x = holidayWindow("2026-12-08"); eq(x.open, true); eq(x.holiday, "christmas"); eq(x.beanie, true);
  const j = holidayWindow("2026-06-10"); eq(j.open, true); eq(j.holiday, "july4"); eq(j.beanie, false);
  eq(holidayWindow(OFF).open, false);
  const v = holidayWindow("2027-01-20"); eq(v.holiday, "valentines"); eq(v.beanie, true);
});
check("themed share 25%: beanie codes fill themed lines in Christmas window", () => {
  const beanie = cand({ code: "KK-0016", suggested_qty: 30 });
  const other = cand({ suggested_qty: 30 });
  const p = buildRestockProposal({ candidates: [beanie, other], profit30dUsd: 1000, today: "2026-12-08" });
  eq(p.status, "proposal");
  ok(p.caps.themed_budget_usd > 0);
  near(p.caps.themed_budget_usd, Math.round((500 - 50) * 0.25 * 100) / 100, "themed budget", 0.01);
  ok(p.lines.some((l) => l.themed && l.code === "KK-0016"));
});
check("July 4 window reserves an empty themed slot (no product ids)", () => {
  const p = buildRestockProposal({ candidates: [cand({ suggested_qty: 30 })], profit30dUsd: 1000, today: "2026-06-10" });
  eq(p.themed_slots.length, 1); eq(p.themed_slots[0].kind, "themed"); eq(p.themed_slots[0].holiday, "july4");
  ok(p.lines.every((l) => !l.themed));
});

console.log("\n" + passed + " passed, " + failed + " failed, " + assertions + " assertions");
process.exit(failed ? 1 : 0);
