#!/usr/bin/env node
// KK Brain bundles engine -- bundle math self-test (brain/15-bundles-engine phase 4).
// Run: node scripts/brain/15-bundles-engine-p4-selftest.mjs  (Node 24 runs the .ts module directly)
// Pure-module tests of supabase/functions/_shared/brainBundleMath.ts plus a source scan
// (no Deno, no URL imports, no node: imports). No network, no DB, no secrets. Exits 1 on failure.

import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as m from "../../supabase/functions/_shared/brainBundleMath.ts";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const FN_DIR = join(ROOT, "supabase", "functions");
const SRC_RAW = readFileSync(join(FN_DIR, "_shared", "brainBundleMath.ts"), "utf8");
const SRC = SRC_RAW.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

let failed = 0, passed = 0;
function check(name, fn) {
  try { fn(); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}

check("constants: FVF 13.25% + $0.40, $2 bar", () => {
  assert.equal(m.EBAY_FVF_RATE, 0.1325);
  assert.equal(m.EBAY_FIXED_FEE_USD, 0.40);
  assert.equal(m.BUNDLE_MIN_PROFIT_USD, 2);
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

check("matches MATH.md Cat Ear history ($24.99 @10% $6.20 -> ~$3.98; @8% -> ~$4.48)", () => {
  const p10 = m.saleProfit({ price: 24.99, adRate: 0.10, label: 6.20, landed: 8.60 });
  const p8 = m.saleProfit({ price: 24.99, adRate: 0.08, label: 6.20, landed: 8.60 });
  assert.ok(p10.ok && p8.ok);
  assert.ok(Math.abs(p10.profit - 3.98) <= 0.01, "got " + p10.profit);
  assert.ok(Math.abs(p8.profit - 4.48) <= 0.01, "got " + p8.profit);
});

check("weight drives label when label not given", () => {
  const p = m.saleProfit({ price: 24.99, adRate: 0.10, weightG: 420, landed: 8.60 });
  assert.equal(p.label, 6.20);
});

check("two-label win: shared-label bundle clears and beats two singles", () => {
  // Cat Ear: 2-pack $24.99 (420 g, one label) vs two $13.99 singles (210 g each, two labels).
  const single = { price: 13.99, adRate: 0.10, weightG: 210, landed: 4.30 };
  const r = m.evaluateBundle({ bundle: { price: 24.99, adRate: 0.10, weightG: 420, landed: 8.60 }, singles: [single, single] });
  assert.equal(r.clears, true, r.reason);
  assert.equal(r.reason, "clears");
  assert.ok(r.bundleProfit >= 2);
  assert.ok(r.bundleProfit > r.singlesProfit, r.bundleProfit + " vs " + r.singlesProfit);
  assert.ok(r.edge > 0);
});

check("sub-$2 refusal (bundle profit below bar even if it beats singles)", () => {
  const single = { price: 9.99, adRate: 0.10, label: 4.85, landed: 3.00 }; // each single loses money
  const r = m.evaluateBundle({ bundle: { price: 15.99, adRate: 0.10, label: 5.30, landed: 6.00 }, singles: [single, single] });
  assert.equal(r.clears, false);
  assert.equal(r.reason, "below_min_profit");
  assert.ok(r.bundleProfit < 2, "got " + r.bundleProfit);
  assert.ok(r.bundleProfit > r.singlesProfit);
});

check("refuses when two singles out-earn the bundle", () => {
  const single = { price: 19.99, adRate: 0.08, label: 4.85, landed: 2.00 };
  const r = m.evaluateBundle({ bundle: { price: 24.99, adRate: 0.10, label: 5.30, landed: 4.00 }, singles: [single, single] });
  assert.equal(r.clears, false);
  assert.equal(r.reason, "loses_to_two_singles");
  assert.ok(r.bundleProfit >= 2);
});

check("refusals carry reasons for bad inputs", () => {
  const s = { price: 13.99, adRate: 0.10, label: 5.30, landed: 4.30 };
  const ok = { price: 24.99, adRate: 0.10, label: 6.20, landed: 8.60 };
  const cases = [
    [{ bundle: ok, singles: [s] }, "need_two_singles"],
    [{ singles: [s, s] }, "missing_bundle"],
    [{ bundle: { ...ok, price: 0 }, singles: [s, s] }, "bundle_bad_price"],
    [{ bundle: { ...ok, adRate: 0.95 }, singles: [s, s] }, "bundle_bad_ad_rate"],
    [{ bundle: { ...ok, landed: null }, singles: [s, s] }, "bundle_missing_landed_cpi"],
    [{ bundle: { price: 24.99, adRate: 0.1, landed: 8.6 }, singles: [s, s] }, "bundle_label_unknown"],
    [{ bundle: ok, singles: [s, { ...s, landed: NaN }] }, "single_missing_landed_cpi"],
  ];
  for (const [input, reason] of cases) {
    const r = m.evaluateBundle(input);
    assert.equal(r.clears, false);
    assert.equal(r.reason, reason);
  }
});

check("source scan: pure module (no imports, no Deno, no URL, no node:)", () => {
  assert.ok(!/^\s*import\s/m.test(SRC), "module has an import");
  assert.ok(!/\bDeno\b/.test(SRC), "Deno reference");
  assert.ok(!/https?:\/\//.test(SRC), "URL reference");
  assert.ok(!/from\s+["']node:/.test(SRC) && !/require\(/.test(SRC), "node: import");
  assert.ok(!/\bfetch\s*\(/.test(SRC), "network call");
  assert.ok(!/24\.99|19\.99/.test(SRC), "locked price hard-coded in code");
});

check("no node: import anywhere under supabase/functions", () => {
  const bad = [];
  const walk = (d) => {
    for (const f of readdirSync(d)) {
      const p = join(d, f);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(ts|js|mjs|tsx)$/.test(f) && /(from\s+|import\s*\(\s*)["']node:/.test(readFileSync(p, "utf8"))) bad.push(p);
    }
  };
  walk(FN_DIR);
  assert.deepEqual(bad, []);
});

console.log((failed ? "FAILED" : "PASSED") + " " + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
