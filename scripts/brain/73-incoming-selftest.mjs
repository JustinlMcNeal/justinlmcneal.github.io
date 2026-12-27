#!/usr/bin/env node
// Plan 73 incoming core selftest. No I/O. Run: node scripts/brain/73-incoming-selftest.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  estimateVsActual,
  etaFor,
  matchImportToIncoming,
  nextStatuses,
  provisionalLanded,
} from "../../supabase/functions/_shared/incomingParcelCore.ts";

const src = readFileSync(fileURLToPath(new URL("../../supabase/functions/_shared/incomingParcelCore.ts", import.meta.url)), "utf8");
let failed = 0;
let passed = 0;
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

check("core is browser-importable (no Deno / https / node)", () => {
  assert.equal(/from\s+["']node:/.test(src), false);
  assert.equal(/from\s+["']https:\/\//.test(src), false);
  assert.equal(/import\s+.*Deno/.test(src), false);
});

check("legal transitions", () => {
  assert.deepEqual(nextStatuses("ordered"), ["at_warehouse", "cancelled"]);
  assert.deepEqual(nextStatuses("at_warehouse"), ["shipped", "cancelled"]);
  assert.deepEqual(nextStatuses("shipped"), ["delivered", "cancelled"]);
  assert.deepEqual(nextStatuses("delivered"), ["received", "cancelled"]);
  assert.deepEqual(nextStatuses("received"), []);
  assert.deepEqual(nextStatuses("cancelled"), []);
});

check("illegal / unknown status has no next", () => {
  assert.deepEqual(nextStatuses("lost"), []);
  assert.deepEqual(nextStatuses(""), []);
});

check("ETA before shipping uses default 7 warehouse days + door days", () => {
  const eta = etaFor({ status: "ordered", ordered_at: "2026-12-10T00:00:00Z" }, [], 7, { warehouse_days_default: 7 });
  assert.equal(eta.eta_date, "2026-12-24");
  assert.equal(eta.label, "estimate");
  assert.equal(eta.warehouse_days, 7);
  assert.equal(eta.basis, "default");
});

check("ETA after shipping uses door time only", () => {
  const eta = etaFor({ status: "shipped", ordered_at: "2026-12-10T00:00:00Z", shipped_at: "2026-12-18T00:00:00Z" }, [], 7, {});
  assert.equal(eta.eta_date, "2026-12-25");
  assert.equal(eta.basis, "door_after_ship");
});

check("warehouse median used once 3 history parcels exist", () => {
  const history = [
    { ordered_at: "2026-11-01T00:00:00Z", shipped_at: "2026-11-05T00:00:00Z" },
    { ordered_at: "2026-11-10T00:00:00Z", shipped_at: "2026-11-16T00:00:00Z" },
    { ordered_at: "2026-11-20T00:00:00Z", shipped_at: "2026-11-28T00:00:00Z" },
  ];
  const eta = etaFor({ status: "ordered", ordered_at: "2026-12-10T00:00:00Z" }, history, 7, { warehouse_days_default: 7 });
  assert.equal(eta.warehouse_days, 6);
  assert.equal(eta.basis, "history_median");
});

check("shipping shares sum to the parcel estimate", () => {
  const lines = [
    { id: "a", product_id: "p1", qty: 2, unit_price_cny: 10, unit_weight_g: 100, seller_freight_cny: 0, target_price_usd: 20 },
    { id: "b", product_id: "p2", qty: 1, unit_price_cny: 20, unit_weight_g: 300, seller_freight_cny: 2, target_price_usd: 25 },
  ];
  const out = provisionalLanded(lines, { fixedCny: 300, perKgCny: 55, volumeFactor: 1.25, fxRate: 7.21 });
  const shareSum = out.rows.reduce((s, r, i) => s + r.shipShareUsd * (i === 0 ? 2 : 1), 0);
  assert.ok(Math.abs(shareSum - out.shipUsd) < 1e-9);
  assert.ok(out.rows[0].landedUsd > 0);
});

check("estimate vs actual delta per line", () => {
  const rows = estimateVsActual(
    [{ product_id: "p1", provisional_landed_usd: 4.5 }, { product_id: "p2", provisional_landed_usd: 3 }],
    [{ product_id: "p1", landed_cpi_usd: 5.1 }],
  );
  assert.equal(rows[0].delta, 5.1 - 4.5);
  assert.equal(rows[1].actual, null);
  assert.equal(rows[1].delta, null);
});

check("import match picks the parcel holding the same products", () => {
  const hit = matchImportToIncoming(
    [{ product_id: "p1" }, { product_id: "p2" }],
    [
      { id: "other", product_ids: ["p9"] },
      { id: "match", lines: [{ product_id: "p1" }, { product_id: "p2" }, { product_id: "p3" }] },
    ],
  );
  assert.equal(hit.parcel_id, "match");
  assert.equal(hit.overlap, 2);
});

console.log(passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
