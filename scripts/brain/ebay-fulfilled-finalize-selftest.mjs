#!/usr/bin/env node
/**
 * Selftest: eBay FULFILLED orders finalize open reservations immediately
 * (prevents stale open holds & double-decrements on ESUS / eBay-label orders).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { shouldFinalizeOnLabelStatus } from "../../supabase/functions/_shared/finalizeKkReservations.ts";

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log("ok  ", name);
}

test("shouldFinalizeOnLabelStatus triggers on pending -> shipped", () => {
  assert.equal(shouldFinalizeOnLabelStatus("shipped", "pending"), true);
});
test("shouldFinalizeOnLabelStatus triggers on label_purchased -> shipped", () => {
  assert.equal(shouldFinalizeOnLabelStatus("shipped", "label_purchased"), true);
});
test("shouldFinalizeOnLabelStatus triggers on pending -> delivered", () => {
  assert.equal(shouldFinalizeOnLabelStatus("delivered", "pending"), true);
});
test("shouldFinalizeOnLabelStatus skips already shipped -> shipped", () => {
  assert.equal(shouldFinalizeOnLabelStatus("shipped", "shipped"), false);
});
test("shouldFinalizeOnLabelStatus skips shipped -> delivered", () => {
  assert.equal(shouldFinalizeOnLabelStatus("delivered", "shipped"), false);
});
test("shouldFinalizeOnLabelStatus skips pending -> label_purchased", () => {
  assert.equal(shouldFinalizeOnLabelStatus("label_purchased", "pending"), false);
});

const cancelAware = readFileSync("supabase/functions/_shared/ebayOrderCancelAware.ts", "utf8");
const syncOrders = readFileSync("supabase/functions/ebay-sync-orders/index.ts", "utf8");

test("ebayOrderCancelAware imports and calls finalizeKkOrderReservations on transition to shipped", () => {
  assert.match(cancelAware, /finalizeKkOrderReservations/);
  assert.match(cancelAware, /shouldFinalizeOnLabelStatus\(labelStatus,\s*prevLabelStatus\)/);
  assert.match(cancelAware, /"ebay_order_fulfilled"/);
  assert.doesNotMatch(cancelAware, /from\s+["']node:/);
});

test("ebay-sync-orders finalizes immediately when a new order is ingested already FULFILLED", () => {
  assert.match(syncOrders, /finalizeKkOrderReservations/);
  assert.match(syncOrders, /shouldFinalizeOnLabelStatus\(labelStatus,\s*"pending"\)/);
  assert.match(syncOrders, /"ebay_order_fulfilled"/);
  assert.doesNotMatch(syncOrders, /from\s+["']node:/);
});

console.log("\n" + passed + " passed, 0 failed\nebay_fulfilled_finalize_selftest_passed");
