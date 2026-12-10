#!/usr/bin/env node
// KK Brain new-item sourcing -- landed math self-test (brain/19-new-item-sourcing phase 3).
// Run: node scripts/brain/19-new-item-sourcing-p3-selftest.mjs  (Node 24 runs the .ts module directly)
// Imports pure brainTrialMath.ts. No network, no DB, no secrets. Exits 1 on failure.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SH = join(ROOT, "supabase", "functions", "_shared");
const SRC = readFileSync(join(SH, "brainTrialMath.ts"), "utf8");
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\s\/\/.*$/gm, "");
const CODE = strip(SRC);
const T = await import("../../supabase/functions/_shared/brainTrialMath.ts");

let failed = 0, passed = 0;
function check(name, fn) {
  try { fn(); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
const near = (a, b, eps = 0.011) => assert.ok(Math.abs(a - b) <= eps, a + " != " + b);

check("fallbacks 300, 55, 1.25, 7.21, 0.5 in file", () => {
  for (const lit of ["fixedCny: 300", "perKgCny: 55", "volumeFactor: 1.25", "fxRate: 7.21", "TRIAL_MIN_CHARGED_KG = 0.5"]) {
    assert.ok(CODE.includes(lit), "missing " + lit);
  }
  assert.deepEqual({ ...T.TRIAL_FALLBACK_MODEL }, { fixedCny: 300, perKgCny: 55, volumeFactor: 1.25, fxRate: 7.21 });
  assert.equal(T.TRIAL_MIN_CHARGED_KG, 0.5);
  assert.equal(T.TRIAL_PROFIT_BAR_USD, 2);
});

check("cites parcelPlanMath.js but does not import it", () => {
  assert.ok(SRC.includes("parcelPlanMath.js"));
  assert.ok(!/import[^;]*parcelPlanMath/.test(CODE));
  assert.ok(!/from\s+["']\/js\//.test(CODE));
});

check("pure: no node:, Deno, URL imports, network or I/O", () => {
  assert.ok(!/["']node:/.test(CODE), "node: import");
  assert.ok(!/\bDeno\b/.test(CODE), "Deno");
  assert.ok(!/from\s+["']https?:/.test(CODE), "URL import");
  assert.ok(!/\bfetch\s*\(|XMLHttpRequest|WebSocket|createClient|\.from\(\s*["']/.test(CODE), "network/db");
  const imports = [...CODE.matchAll(/from\s+["']([^"']+)["']/g)].map((m) => m[1]);
  assert.deepEqual(imports, ["./brainPriceFloor.ts"]);
  const dep = strip(readFileSync(join(SH, "brainPriceFloor.ts"), "utf8"));
  assert.ok(!/from\s+["']/.test(dep), "brainPriceFloor.ts must stay import-free");
});

check("chargedKg and min 0.5 kg match parcelPlanMath", () => {
  assert.equal(T.trialChargedKg(200, 1.25), 0.25);
  assert.equal(T.trialShipCny(0.25, { fixedCny: 300, perKgCny: 55 }), 300 + 55 * 0.5);
  assert.equal(T.trialShipCny(6.25, { fixedCny: 300, perKgCny: 55 }), 300 + 55 * 6.25);
});

check("standalone trial: fixed fee dominates -> loss", () => {
  const r = T.trialLandedMath({ unitCny: 10, unitWeightG: 100, sellUsd: 20, labelUsd: 4.85 });
  assert.equal(r.ok, true);
  near(r.chargedKg, 0.125, 1e-9);
  near(r.shipCny, 327.5);
  near(r.landedCny, 337.5);
  near(r.landedUsd, 337.5 / 7.21);
  near(r.profitUsd, 20 * (1 - 0.1325 - 0.08) - 0.4 - 4.85 - 337.5 / 7.21);
  assert.equal(r.verdict, "loss");
});

check("trial inside a parcel: weight share of inbound -> clears $2", () => {
  const r = T.trialLandedMath({ unitCny: 10, unitWeightG: 100, otherParcelGrams: 4900, sellUsd: 15 });
  const ship = 300 + 55 * ((5000 * 1.25) / 1000);
  const perUnit = ship * (100 / 5000);
  const landedUsd = (10 + perUnit) / 7.21;
  near(r.shipCny, ship);
  near(r.shipPerUnitCny, perUnit);
  near(r.landedUsd, landedUsd);
  assert.equal(r.labelUsd, 4.85);
  near(r.profitUsd, 15 * (1 - 0.1325 - 0.08) - 0.4 - 4.85 - landedUsd);
  assert.equal(r.verdict, "clears_bar");
  assert.equal(r.clearsBar, true);
});

check("qty and seller freight spread per unit", () => {
  const r = T.trialLandedMath({ unitCny: 8, qty: 4, sellerFreightCny: 12, unitWeightG: 50, otherParcelGrams: 3800 });
  const raw = 200 + 3800;
  const ship = 300 + 55 * ((raw * 1.25) / 1000);
  const perUnit = (ship * (200 / raw)) / 4;
  near(r.landedCny, 8 + 3 + perUnit);
  near(r.trialCostUsd, (32 + 12 + perUnit * 4) / 7.21);
  assert.equal(r.verdict, "landed_only");
  assert.equal(r.reason, "no_price");
  assert.equal(r.profitUsd, null);
});

check("model overrides win; bad overrides fall back", () => {
  const m = T.resolveTrialModel({ fixedCny: 200, perKgCny: 40, volumeFactor: 1.1, fxRate: 7 });
  assert.deepEqual(m, { fixedCny: 200, perKgCny: 40, volumeFactor: 1.1, fxRate: 7 });
  assert.deepEqual(T.resolveTrialModel({ fixedCny: 0, perKgCny: -1, volumeFactor: null, fxRate: NaN }),
    { fixedCny: 300, perKgCny: 55, volumeFactor: 1.25, fxRate: 7.21 });
});

check("bundle path vs below bar", () => {
  const base = { unitCny: 10, unitWeightG: 100, otherParcelGrams: 4900, sellUsd: 12 };
  const thin = T.trialLandedMath(base);
  assert.ok(thin.profitUsd >= 0 && thin.profitUsd < 2, "thin profit " + thin.profitUsd);
  assert.equal(thin.verdict, "below_bar");
  assert.match(thin.bundleNote, /bundle/i);
  const bun = T.trialLandedMath({ ...base, bundleProfitUsd: 3.5 });
  assert.equal(bun.verdict, "bundle_path");
  assert.equal(bun.bundleClears, true);
  assert.equal(bun.clearsBar, false);
});

check("invalid input refused, never throws", () => {
  assert.equal(T.trialLandedMath({ unitCny: -1, unitWeightG: 100 }).reason, "invalid_unit_cny");
  assert.equal(T.trialLandedMath({ unitCny: 5, unitWeightG: 0 }).reason, "invalid_weight");
  assert.equal(T.trialLandedMath({ unitCny: 5, unitWeightG: 10, qty: 1.5 }).reason, "invalid_qty");
  assert.equal(T.trialLandedMath({ unitCny: 5, unitWeightG: 10, sellUsd: 0 }).reason, "invalid_price");
  assert.equal(T.trialLandedMath({ unitCny: 5, unitWeightG: 10, sellUsd: 9, adRate: 1.2 }).reason, "invalid_rate");
  assert.equal(T.trialLandedMath({ unitCny: 5, unitWeightG: 40000, sellUsd: 99 }).reason, "missing_label");
  assert.equal(T.trialLandedMath(null).ok, false);
});

check("deterministic and does not mutate input", () => {
  const input = { unitCny: 12, unitWeightG: 80, otherParcelGrams: 2000, sellUsd: 14, model: { fxRate: 7.1 } };
  const snap = JSON.stringify(input);
  assert.deepEqual(T.trialLandedMath(input), T.trialLandedMath(input));
  assert.equal(JSON.stringify(input), snap);
});

console.log((failed ? "FAILED " : "PASSED ") + passed + "/" + (passed + failed));
process.exit(failed ? 1 : 0);
