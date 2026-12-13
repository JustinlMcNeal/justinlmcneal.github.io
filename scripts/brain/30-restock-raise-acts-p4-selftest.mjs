#!/usr/bin/env node
// KK Brain restock raise acts -- raise and relist rules self-test (brain/30-restock-raise-acts phase 4).
// Run: node scripts/brain/30-restock-raise-acts-p4-selftest.mjs  (Node 24 runs the .ts module directly)
// Pure-module tests of supabase/functions/_shared/brainQtyRaise.ts plus a source scan.
// No network, no DB, no secrets. Exits 1 on failure.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as m from "../../supabase/functions/_shared/brainQtyRaise.ts";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SRC_RAW = readFileSync(join(ROOT, "supabase", "functions", "_shared", "brainQtyRaise.ts"), "utf8");
const SRC = SRC_RAW.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const SYNC_RAW = readFileSync(join(ROOT, "supabase", "functions", "_shared", "inventoryEbaySyncUtils.ts"), "utf8");

let failed = 0, passed = 0;
function check(name, fn) {
  try { fn(); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}

const clear = { allowed: true, flag: "clear", reason: "not_site_only_backorder" };
const base = { listingStatus: "active", liveQty: 1, sellableQty: 4, ebayDoNotList: false, backorderAction: "qty_set", backorderDecision: clear };
const d = (over) => m.decideQtyRaise({ ...base, ...over });

check("constants", () => {
  assert.equal(m.RAISE_ACT_TYPE, "ebay_qty_raise");
  assert.equal(m.RAISE_UNDO_ACT_TYPE, "ebay_qty_raise_undo");
  assert.equal(m.QTY_RAISE_SCAN_DAILY_BELL_CAP, 5);
});

check("refusal map has every locked code", () => {
  const want = ["raise_not_allowed","already_matched","act_type_disabled","kill_switch_off","daily_cap_unconfigured","daily_cap_reached","settings_unavailable","do_not_list","do_not_list_unknown","do_not_list_lookup_failed","policy_blocked","site_backorder_refused","live_deduction_off","sellable_unknown","ended_relist_proposal","live_patch_disabled","live_qty_changed","live_qty_unreadable","decision_log_failed"];
  assert.deepEqual(Object.keys(m.QTY_RAISE_REFUSAL_CODES).sort(), [...want].sort());
});

check("ENDED_STATUSES copy matches inventoryEbaySyncUtils.ts source string", () => {
  const mt = SYNC_RAW.match(/const ENDED_STATUSES = new Set\(\[([^\]]*)\]\)/);
  assert.ok(mt, "ENDED_STATUSES not found in sync utils");
  const srcSet = [...mt[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]).sort();
  assert.deepEqual([...m.ENDED_STATUSES].sort(), srcSet);
  assert.deepEqual(srcSet, ["ended", "inactive", "out_of_stock", "withdrawn"]);
});

check("active + sellable > live -> raise to sellable", () => {
  const r = d({});
  assert.equal(r.outcome, "raise");
  assert.equal(r.actType, "ebay_qty_raise");
  assert.equal(r.beforeQty, 1);
  assert.equal(r.targetQty, 4);
});

check("target never above sellable (fractional floors)", () => {
  const r = d({ sellableQty: 3.9, liveQty: 0 });
  assert.equal(r.outcome, "raise");
  assert.equal(r.targetQty, 3);
  for (const s of [1, 2, 7, 50]) { const x = d({ sellableQty: s, liveQty: 0 }); assert.ok(x.targetQty <= s); }
});

check("sellable <= live -> already_matched", () => {
  assert.equal(d({ sellableQty: 4, liveQty: 4 }).code, "already_matched");
  assert.equal(d({ sellableQty: 2, liveQty: 4 }).code, "already_matched");
});

check("unknown live qty refuses", () => {
  assert.equal(d({ liveQty: null }).code, "live_qty_unreadable");
  assert.equal(d({ liveQty: "abc" }).code, "live_qty_unreadable");
});

check("do-not-list fails closed", () => {
  assert.equal(d({ ebayDoNotList: true }).code, "do_not_list");
  assert.equal(d({ ebayDoNotList: null }).code, "do_not_list_unknown");
  assert.equal(d({ ebayDoNotList: undefined }).code, "do_not_list_unknown");
  assert.equal(d({ ebayDoNotList: "false" }).code, "do_not_list_unknown");
  assert.equal(d({ ebayDoNotList: false, doNotListLookupFailed: true }).code, "do_not_list_lookup_failed");
  assert.equal(d({ listingStatus: "ended", backorderAction: "relist", ebayDoNotList: true }).code, "do_not_list");
});

check("backorder guard: flagged / unreadable / missing / mismatch refuse", () => {
  assert.equal(d({ backorderDecision: { allowed: false, flag: "flagged", reason: "refuse_qty_raise_site_only_backorder" } }).code, "site_backorder_refused");
  assert.equal(d({ backorderDecision: { allowed: false, flag: "unreadable", reason: "refuse_qty_raise_flag_unreadable" } }).code, "site_backorder_refused");
  assert.equal(d({ backorderDecision: { allowed: true, flag: "unreadable" } }).code, "site_backorder_refused");
  assert.equal(d({ backorderDecision: null }).code, "site_backorder_refused");
  assert.equal(d({ backorderAction: "relist" }).code, "site_backorder_refused");
  assert.equal(d({ listingStatus: "ended", backorderAction: "qty_set" }).code, "site_backorder_refused");
  const f = d({ backorderDecision: { allowed: false, flag: "flagged", reason: "refuse_qty_raise_site_only_backorder" } });
  assert.equal(f.detail, "refuse_qty_raise_site_only_backorder");
});

check("virtual bundle with live deduction off refuses", () => {
  assert.equal(d({ hasVirtualBundleRule: true, liveDeductionEnabled: false }).code, "live_deduction_off");
  assert.equal(d({ hasVirtualBundleRule: true, liveDeductionEnabled: null }).code, "live_deduction_off");
  assert.equal(d({ hasVirtualBundleRule: true, liveDeductionEnabled: true }).outcome, "raise");
});

check("unknown sellable refuses", () => {
  for (const s of [null, undefined, "", "x", -1, true]) assert.equal(d({ sellableQty: s }).code, "sellable_unknown");
});

check("ended statuses -> relist_proposal, never raise", () => {
  for (const s of ["ended", "OUT_OF_STOCK", " withdrawn ", "inactive"]) {
    const r = d({ listingStatus: s, backorderAction: "relist", liveQty: 0, sellableQty: 3 });
    assert.equal(r.outcome, "relist_proposal", s);
    assert.equal(r.code, "ended_relist_proposal");
    assert.equal(r.targetQty, 3);
  }
  assert.equal(d({ listingStatus: "ended", backorderAction: "relist", sellableQty: 0 }).code, "already_matched");
  assert.equal(m.expectedBackorderAction("ended"), "relist");
  assert.equal(m.expectedBackorderAction("active"), "qty_set");
});

check("source scan: pure, no network, no windowFor, no day counts", () => {
  assert.ok(!/from\s+["']https?:/.test(SRC), "URL import");
  assert.ok(!/["']node:/.test(SRC), "node: import");
  assert.ok(!/\bDeno\b/.test(SRC), "Deno");
  assert.ok(!/\bfetch\s*\(/.test(SRC), "fetch");
  assert.ok(!/windowFor/.test(SRC), "windowFor");
  assert.ok(!/relist-ebay-from-product|relist-ebay-variation-group/.test(SRC), "relist function call");
  assert.ok(!/\bdays?\b/i.test(SRC), "day count");
  assert.ok(!/^\s*import\s/m.test(SRC), "no imports at all");
});

console.log("\n" + passed + " passed, " + failed + " failed");
if (failed) process.exit(1);
console.log("30-restock-raise-acts p4 selftest PASSED");
