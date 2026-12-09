#!/usr/bin/env node
// KK Brain pricing and ads -- price floor self-test (brain/16-pricing-ads-acts phase 4).
// Run: node scripts/brain/16-pricing-ads-acts-p4-selftest.mjs  (Node 24 runs the .ts module directly)
// Pure-module tests of supabase/functions/_shared/brainPriceFloor.ts plus a source scan
// (no Deno, no URL imports, no node: imports). No network, no DB, no secrets. Exits 1 on failure.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as m from "../../supabase/functions/_shared/brainPriceFloor.ts";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SRC_RAW = readFileSync(join(ROOT, "supabase", "functions", "_shared", "brainPriceFloor.ts"), "utf8");
const SRC = SRC_RAW.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

let failed = 0, passed = 0;
function check(name, fn) {
  try { fn(); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}

check("constants: FVF 13.25% + $0.40, $2 soft bar", () => {
  assert.equal(m.EBAY_FVF_RATE, 0.1325);
  assert.equal(m.EBAY_FIXED_FEE_USD, 0.40);
  assert.equal(m.SOFT_PROFIT_BAR_USD, 2);
});

check("label tiers mirror profitPreview.js", () => {
  assert.equal(m.estimateLabelCost(55), 4.85);
  assert.equal(m.estimateLabelCost(210), 5.30);
  assert.equal(m.estimateLabelCost(300), 5.75);
  assert.equal(m.estimateLabelCost(420), 6.20);
  assert.equal(m.estimateLabelCost(453.5), 6.50);
  assert.equal(m.estimateLabelCost(900), 8.50);
  assert.equal(m.estimateLabelCost(0), null);
  assert.equal(m.estimateLabelCost(null), null);
  assert.equal(m.estimateLabelCost(40000), null);
});

check("formula: $24.99 @10% label $6.20 landed $8.60 -> ~$3.98", () => {
  const r = m.evaluatePriceFloor({ price: 24.99, adRate: 0.10, label: 6.20, landed: 8.60 });
  assert.equal(r.ok, true);
  assert.ok(Math.abs(r.profit - 3.98) <= 0.01, "got " + r.profit);
  assert.equal(r.reason, "ok");
  assert.equal(r.belowSoftBar, false);
});

check("priceCents + adPct equal price + adRate; weight drives label", () => {
  const a = m.evaluatePriceFloor({ priceCents: 2499, adPct: 8, weightG: 420, landed: 8.60 });
  const b = m.evaluatePriceFloor({ price: 24.99, adRate: 0.08, label: 6.20, landed: 8.60 });
  assert.equal(a.label, 6.20);
  assert.equal(a.profit, b.profit);
});

check("negative profit is refused", () => {
  const r = m.evaluatePriceFloor({ price: 9.99, adRate: 0.10, label: 5.30, landed: 4.30 });
  assert.equal(r.refused, true);
  assert.equal(r.ok, false);
  assert.equal(r.reason, "negative_profit");
  assert.ok(r.profit < 0);
});

check("negative profit stays refused even when bundle clears", () => {
  const r = m.evaluatePriceFloor({ price: 9.99, adRate: 0.10, label: 5.30, landed: 4.30, bundleProfit: 4.0 });
  assert.equal(r.refused, true);
  assert.equal(r.reason, "negative_profit");
});

check("thin single below $2 without bundle context: allowed with warning flag", () => {
  const r = m.evaluatePriceFloor({ price: 13.99, adRate: 0.10, weightG: 210, landed: 4.30 });
  assert.equal(r.ok, true);
  assert.equal(r.refused, false);
  assert.ok(r.profit >= 0 && r.profit < 2, "got " + r.profit);
  assert.equal(r.reason, "below_soft_bar");
  assert.ok(r.flags.includes("below_soft_bar"));
});

check("thin single whose bundle profit clears: allowed, not forced to $2", () => {
  const r = m.evaluatePriceFloor({ price: 13.99, adRate: 0.10, weightG: 210, landed: 4.30, bundleProfit: 3.98 });
  assert.equal(r.ok, true);
  assert.equal(r.reason, "bundle_context");
  assert.equal(r.bundleClears, true);
  assert.equal(r.price, 13.99, "price is never forced up");
});

check("bundle profit under the bar does not count as clearing", () => {
  const r = m.evaluatePriceFloor({ price: 13.99, adRate: 0.10, weightG: 210, landed: 4.30, bundleProfit: 1.5 });
  assert.equal(r.bundleClears, false);
  assert.equal(r.reason, "below_soft_bar");
});

check("fails closed on bad or missing inputs", () => {
  assert.equal(m.evaluatePriceFloor({ price: 0, landed: 1, label: 5 }).reason, "invalid_price");
  assert.equal(m.evaluatePriceFloor({ price: NaN, landed: 1, label: 5 }).reason, "invalid_price");
  assert.equal(m.evaluatePriceFloor({ price: 10, adRate: -0.1, landed: 1, label: 5 }).reason, "invalid_ad_rate");
  assert.equal(m.evaluatePriceFloor({ price: 10, adRate: 0.9, landed: 1, label: 5 }).reason, "invalid_ad_rate");
  assert.equal(m.evaluatePriceFloor({ price: 10, label: 5 }).reason, "missing_landed");
  assert.equal(m.evaluatePriceFloor({ price: 10, landed: 1 }).reason, "missing_label");
  for (const r of [m.evaluatePriceFloor({ price: 10, label: 5 }), m.evaluatePriceFloor({ price: 10, landed: 1 })]) {
    assert.equal(r.refused, true); assert.equal(r.ok, false);
  }
});

check("no ad defaults to 0%", () => {
  const r = m.evaluatePriceFloor({ price: 20, label: 5, landed: 5 });
  assert.equal(r.adRate, 0);
  assert.equal(r.adCost, 0);
});

check("minPriceForProfit: break-even and $2 price round-trip", () => {
  const be = m.minPriceForProfit({ adRate: 0.10, label: 6.20, landed: 8.60 });
  assert.ok(be > 0);
  assert.equal(m.evaluatePriceFloor({ price: be, adRate: 0.10, label: 6.20, landed: 8.60 }).refused, false);
  assert.equal(m.evaluatePriceFloor({ price: be - 0.02, adRate: 0.10, label: 6.20, landed: 8.60 }).refused, true);
  const two = m.minPriceForProfit({ adRate: 0.10, label: 6.20, landed: 8.60, targetProfit: 2 });
  assert.ok(m.evaluatePriceFloor({ price: two, adRate: 0.10, label: 6.20, landed: 8.60 }).profit >= 1.99);
  assert.equal(m.minPriceForProfit({ adRate: 0.10, label: 6.20 }), null);
});

check("source scan: pure (no Deno, no URL imports, no node: imports, no fetch)", () => {
  assert.ok(!/\bDeno\b/.test(SRC), "Deno reference");
  assert.ok(!/from\s+["']https?:/.test(SRC), "URL import");
  assert.ok(!/["']node:/.test(SRC), "node: import");
  assert.ok(!/\bfetch\s*\(/.test(SRC), "fetch call");
  assert.ok(!/^\s*import\s/m.test(SRC), "any import");
});

console.log("\n" + passed + " passed, " + failed + " failed");
if (failed) { console.log("P4_SELFTEST_FAILED"); process.exit(1); }
console.log("P4_SELFTEST_PASSED");
