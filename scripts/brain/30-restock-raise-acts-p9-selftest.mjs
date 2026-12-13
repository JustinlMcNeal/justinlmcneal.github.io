#!/usr/bin/env node
// KK Brain restock raise acts — Pulse raise scan self-test (brain/30-restock-raise-acts phase 9).
// Run: node scripts/brain/30-restock-raise-acts-p9-selftest.mjs  (Node 24 runs the .ts modules directly)
// No network, no DB, no secrets. The Deno edge file is only read as source. Exits 1 on any failure.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import * as scan from "../../supabase/functions/_shared/brainQtyRaiseScan.ts";
import * as qr from "../../supabase/functions/_shared/brainQtyRaise.ts";
import * as gap from "../../supabase/functions/_shared/brainParcelReceiveGap.ts";
import { THEME_LEVERS, validateDecisionInsert } from "../../supabase/functions/_shared/brainLogCore.ts";

const rel = (p) => fileURLToPath(new URL("../../" + p, import.meta.url));
const read = (p) => readFileSync(rel(p), "utf8").replace(/\r\n/g, "\n");
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'])\/\/.*$/gm, "$1");

const PULSE = "supabase/functions/brain-ebay-pulse/index.ts";
const SCAN = "supabase/functions/_shared/brainQtyRaiseScan.ts";
const QR = "supabase/functions/_shared/brainQtyRaise.ts";
const GAP = "supabase/functions/_shared/brainParcelReceiveGap.ts";
const pulseCode = strip(read(PULSE));
const scanCode = strip(read(SCAN));

let failed = 0, passed = 0;
function check(name, fn) {
  try { fn(); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}

const fnStart = pulseCode.indexOf("async function runQtyRaiseScan(");
const fnBody = fnStart > 0 ? pulseCode.slice(fnStart, pulseCode.indexOf("\n}\n", fnStart)) : "";
const raisePart = fnBody.slice(fnBody.indexOf("qtyRaise: {"), fnBody.indexOf("parcelGap: {"));
const parcelPart = fnBody.slice(fnBody.indexOf("parcelGap: {"));

// ---------------- source checks: edge file ----------------
check("pulse: qty_raise_scan branch exists", () => assert.ok(/if\s*\(\s*mode\s*===\s*"qty_raise_scan"\s*\)/.test(pulseCode)));
check("pulse: qty_raise_scan parsed from body.mode", () => assert.ok(/body\?\.mode\s*===\s*"qty_raise_scan"/.test(pulseCode)));
check("pulse: Mode union has qty_raise_scan", () => assert.ok(/type Mode = [^;]*"qty_raise_scan"/.test(pulseCode)));
check("pulse: qty_raise_scan branch before runAllSensors call", () => {
  const b = pulseCode.search(/if\s*\(\s*mode\s*===\s*"qty_raise_scan"\s*\)/);
  const r = pulseCode.indexOf("await runAllSensors(");
  assert.ok(b > 0 && r > 0 && b < r, "branch=" + b + " sensors=" + r);
});
check("pulse: preview/send/store and image_gap_scan still present", () => {
  for (const m of ["preview", "send", "store", "image_gap_scan"]) assert.ok(new RegExp('mode\\s*===\\s*"' + m + '"').test(pulseCode), m);
  assert.ok(/"preview" \| "send" \| "store"/.test(pulseCode));
});
check("pulse: runQtyRaiseScan exists with both parts", () => {
  assert.ok(fnBody.length > 0, "runQtyRaiseScan missing");
  assert.ok(raisePart.length > 0 && parcelPart.length > 0);
});
check("pulse: qty_raise part — policy first, then own do-not-list, then decision, then bell", () => {
  const pol = raisePart.indexOf("checkBrainPolicy(");
  const lookup = raisePart.indexOf('select("id, ebay_do_not_list")');
  const gate = raisePart.indexOf("qtyRaiseDoNotListCleared(");
  const dec = raisePart.indexOf("insertDecision(");
  const bell = raisePart.indexOf('.from("brain_notifications")\n        .upsert');
  assert.ok(pol > 0 && lookup > pol && gate > pol, "pol=" + pol + " lookup=" + lookup + " gate=" + gate);
  assert.ok(dec > gate && bell > dec, "dec=" + dec + " bell=" + bell);
  assert.ok(/if\s*\(\s*!policy\.allowed\s*\)\s*\{[\s\S]{0,200}?continue;\s*\}/.test(raisePart), "policy block => skip");
  assert.ok(/reason: "decision_failed"[^}]*\}\);\s*continue;/.test(raisePart), "decision fail => no bell");
  assert.ok(/decision_id:\s*decisionId/.test(raisePart), "bell carries decision_id");
  assert.ok(/onConflict:\s*"dedupe_key",\s*ignoreDuplicates:\s*true/.test(raisePart), "idempotent bell");
  assert.ok(/remainingQtyRaiseSlots\(/.test(raisePart) && /if \(slots <= 0\) break;/.test(raisePart), "daily cap enforced");
  assert.ok(/rankQtyRaiseCandidates\(/.test(raisePart), "ranked by pure module (sold_30d)");
  assert.ok(/\.eq\("theme",\s*QTY_RAISE_THEME\)\.eq\("created_for_date",\s*etDate\)/.test(raisePart), "today's bells counted");
  assert.ok(/if \(opts\.dryRun\)[\s\S]{0,300}?continue;/.test(raisePart), "dry run writes nothing");
});
check("pulse: parcel part — decision before bell, decision_id, no Confirm, no receive", () => {
  const dec = parcelPart.indexOf("insertDecision(");
  const bell = parcelPart.indexOf('.from("brain_notifications")');
  const up = parcelPart.indexOf(".upsert(");
  assert.ok(dec > 0 && up > dec, "dec=" + dec + " upsert=" + up + " bell=" + bell);
  assert.ok(/decision_id:\s*decisionId/.test(parcelPart));
  assert.ok(/selectParcelReceiveGaps\(/.test(parcelPart));
  assert.ok(!/receive_parcel_import_inventory|\.update\(|\.delete\(/.test(parcelPart), "never receives / mutates parcels");
});
check("pulse: no eBay / push / fetch / safe-act / sync call inside runQtyRaiseScan", () => {
  assert.ok(!/getAccessToken|EBAY_API|fetch\(|sendPulseEmail|sendActionDigest|brain-safe-act|sync-ebay-inventory-quantity|relist-ebay|processEbayQuantityPatches|sendPush|web-push|brain-push|push_subscriptions|functions\.invoke/i.test(fnBody));
});
check("pulse: no loadEbayDoNotListProductIds used as clearance in the scan", () => assert.ok(!/loadEbayDoNotListProductIds/.test(fnBody)));
check("pulse: bell cap only via named export (no numeric cap literal in scan)", () => {
  assert.ok(/QTY_RAISE_SCAN_DAILY_BELL_CAP/.test(fnBody));
  assert.ok(!/slots\s*=\s*\d/.test(fnBody) && !/cap:\s*\d/.test(fnBody));
  assert.ok(!/=\s*5\s*;/.test(scanCode), "no hardcoded 5 in scan module");
});
check("pulse: theme strings come from constants (no new theme literals in scan fn)", () => {
  assert.ok(!/theme:\s*"/.test(fnBody));
});
check("sensors file not touched by this scan (no qty_raise in brainPulseSensors.ts)", () => {
  assert.ok(!/qty_raise_scan|brainQtyRaiseScan/.test(read("supabase/functions/_shared/brainPulseSensors.ts")));
});

// ---------------- purity ----------------
for (const p of [PULSE, SCAN, QR, GAP]) {
  check("no node: imports in " + p, () => assert.ok(!/(from|import)\s*\(?\s*["']node:/.test(read(p))));
}
check("scan module pure: no Deno, no URL imports, no client, no fetch", () => {
  assert.ok(!/\bDeno\b/.test(scanCode));
  assert.ok(!/from\s+["']https?:/.test(scanCode) && !/import\(\s*["']https?:/.test(scanCode));
  assert.ok(!/createClient|fetch\s*\(/.test(scanCode));
  const imports = [...scanCode.matchAll(/^\s*import[^;]*from\s+["']([^"']+)["']/gm)].map((m) => m[1]);
  for (const i of imports) assert.ok(["./brainQtyRaise.ts", "./brainParcelReceiveGap.ts"].includes(i), i);
});

// ---------------- constants ----------------
check("constants", () => {
  assert.equal(scan.QTY_RAISE_SCAN_MODE, "qty_raise_scan");
  assert.equal(scan.QTY_RAISE_THEME, "qty_raise");
  assert.equal(qr.QTY_RAISE_SCAN_DAILY_BELL_CAP, 5);
  assert.equal(THEME_LEVERS.qty_raise, scan.QTY_RAISE_LEVER);
  assert.equal(THEME_LEVERS.parcel_not_received, gap.PARCEL_NOT_RECEIVED_LEVER);
  assert.ok(scan.QTY_RAISE_VIEW_COLS.includes("sold_30d") && scan.QTY_RAISE_VIEW_COLS.includes("ebay_do_not_list"));
});
check("view columns exist in the 20270217 view SQL", () => {
  const sql = read("supabase/migrations/20270217_v_brain_qty_raise_candidates.sql");
  assert.ok(sql.includes("v_brain_qty_raise_candidates"));
  for (const c of scan.QTY_RAISE_VIEW_COLS.split(",").map((x) => x.trim())) assert.ok(new RegExp("\\b" + c + "\\b").test(sql), c);
});

// ---------------- pure behaviour ----------------
const V = (n) => "00000000-0000-4000-8000-00000000000" + n;
const row = (n, o = {}) => ({ variant_id: V(n), product_id: "p" + n, ebay_sku: "KK-" + n, sellable_qty: 5, ebay_qty: 1, ebay_listing_status: "active", ebay_do_not_list: false, site_only_backorder: false, sold_30d: n, ...o });

check("rank: sold_30d desc, then gap desc, then sku", () => {
  const r = scan.rankQtyRaiseCandidates([row(1), row(3), row(2), row(4, { sold_30d: 3, sellable_qty: 9 })]);
  assert.deepEqual(r.map((c) => c.sku), ["KK-4", "KK-3", "KK-2", "KK-1"]);
});
check("rank: fail closed on do-not-list not exactly false", () => {
  const r = scan.rankQtyRaiseCandidates([row(1, { ebay_do_not_list: true }), row(2, { ebay_do_not_list: null }), row(3, { ebay_do_not_list: undefined }), row(4)]);
  assert.deepEqual(r.map((c) => c.sku), ["KK-4"]);
});
check("rank: skips backorder, ended, no-raise, unreadable qty, missing sku, dup variant", () => {
  const r = scan.rankQtyRaiseCandidates([
    row(1, { site_only_backorder: true }), row(2, { ebay_listing_status: "ended" }), row(3, { ebay_listing_status: "OUT_OF_STOCK" }),
    row(4, { sellable_qty: 1 }), row(5, { ebay_qty: null }), row(6, { sellable_qty: "x" }), row(7, { ebay_sku: "", internal_sku: null }),
    row(8), row(8, { sold_30d: 99 }), null,
  ]);
  assert.deepEqual(r.map((c) => c.sku), ["KK-8"]);
  assert.equal(r[0].sellable_qty, 5); assert.equal(r[0].ebay_qty, 1); assert.equal(r[0].raise_gap, 4);
});
check("rank: empty / null input => no candidates", () => {
  assert.deepEqual(scan.rankQtyRaiseCandidates(null), []);
  assert.deepEqual(scan.rankQtyRaiseCandidates([]), []);
});
check("slots: cap from named export; bad count fails closed", () => {
  assert.equal(scan.remainingQtyRaiseSlots(0), 5);
  assert.equal(scan.remainingQtyRaiseSlots(3), 2);
  assert.equal(scan.remainingQtyRaiseSlots(7), 0);
  assert.equal(scan.remainingQtyRaiseSlots(null), 0);
  assert.equal(scan.remainingQtyRaiseSlots(-1), 0);
  assert.equal(scan.remainingQtyRaiseSlots("x"), 0);
  assert.equal(scan.remainingQtyRaiseSlots(0, 99), 5, "never above the named cap");
});
check("dedupe: per variant per day; filter drops today's keys", () => {
  const k = scan.qtyRaiseScanDedupeKey(V(1), "2026-12-13");
  assert.equal(k, "qty_raise:" + V(1) + ":2026-12-13");
  assert.notEqual(k, scan.qtyRaiseScanDedupeKey(V(1), "2026-12-14"));
  const c = scan.rankQtyRaiseCandidates([row(1), row(2)]);
  assert.deepEqual(scan.filterNewQtyRaise(c, [k], "2026-12-13").map((x) => x.sku), ["KK-2"]);
  assert.equal(scan.filterNewQtyRaise(c, [k], "2026-12-14").length, 2);
});
check("do-not-list clearance only on exactly false and no error", () => {
  assert.equal(scan.qtyRaiseDoNotListCleared({ data: { ebay_do_not_list: false }, error: null }), true);
  assert.equal(scan.qtyRaiseDoNotListCleared({ data: { ebay_do_not_list: true }, error: null }), false);
  assert.equal(scan.qtyRaiseDoNotListCleared({ data: { ebay_do_not_list: null }, error: null }), false);
  assert.equal(scan.qtyRaiseDoNotListCleared({ data: {}, error: null }), false);
  assert.equal(scan.qtyRaiseDoNotListCleared({ data: null, error: null }), false);
  assert.equal(scan.qtyRaiseDoNotListCleared({ data: { ebay_do_not_list: false }, error: { message: "x" } }), false);
  assert.equal(scan.qtyRaiseDoNotListCleared(null), false);
});
check("qty_raise rows: proposed decision (lever qty) + propose-only bell, target = sellable", () => {
  const [c] = scan.rankQtyRaiseCandidates([row(1)]);
  const { decision, bell } = scan.buildQtyRaiseScanRows(c, "2026-12-13");
  validateDecisionInsert(decision);
  assert.equal(decision.status, "proposed"); assert.equal(decision.lever, "qty"); assert.equal(decision.usage_class, "light");
  assert.equal(decision.dedupe_key, bell.dedupe_key); assert.equal(decision.issue_key, "qty-raise-" + V(1));
  assert.equal(bell.theme, "qty_raise"); assert.equal(bell.created_for_date, "2026-12-13");
  assert.equal(bell.payload.propose_only, true); assert.equal(bell.payload.apply, false);
  assert.equal(bell.payload.product_id, "p1"); assert.equal(bell.payload.variant_id, V(1));
  assert.equal(bell.payload.before_qty, 1); assert.equal(bell.payload.after_qty, 5);
  assert.ok(bell.payload.after_qty <= c.sellable_qty);
  assert.equal(bell.payload.act_type, "ebay_qty_raise");
  assert.ok(!("decision_id" in bell), "edge fn stamps decision_id after the decision insert");
});
check("parcel rows: proposed decision (lever restock_parcel) + no-Confirm bell", () => {
  const now = Date.parse("2026-12-13T12:00:00Z");
  const sel = gap.selectParcelReceiveGaps({ viewExists: false, imports: { rows: [
    { id: "imp1", parcel_id: "BOX1", status: "approved", approved_at: "2026-12-01T00:00:00Z", inventory_received_at: null },
    { id: "imp2", parcel_id: "BOX2", status: "approved", approved_at: "2026-12-13T00:00:00Z", inventory_received_at: null },
    { id: "imp3", parcel_id: "BOX3", status: "approved", approved_at: "2026-12-01T00:00:00Z", inventory_received_at: "2026-12-02T00:00:00Z" },
  ], error: null }, now });
  assert.equal(sel.gaps.length, 1);
  const { decision, bell } = scan.buildParcelGapScanRows(sel.gaps[0], "2026-12-13");
  validateDecisionInsert(decision);
  assert.equal(decision.status, "proposed"); assert.equal(decision.lever, "restock_parcel");
  assert.equal(bell.theme, "parcel_not_received"); assert.equal(bell.dedupe_key, "parcel_not_received:imp1:2026-12-13");
  assert.equal(bell.payload.can_confirm, false); assert.equal(bell.payload.propose_only, true);
  assert.equal(decision.dedupe_key, bell.dedupe_key);
});
check("relation-missing detection (plan 31 view absent) vs other errors", () => {
  assert.equal(scan.isRelationMissingError({ code: "42P01", message: "x" }), true);
  assert.equal(scan.isRelationMissingError({ code: "PGRST205", message: "x" }), true);
  assert.equal(scan.isRelationMissingError({ message: 'relation "public.v" does not exist' }), true);
  assert.equal(scan.isRelationMissingError({ code: "42501", message: "permission denied" }), false);
  assert.equal(scan.isRelationMissingError(null), false);
  const unknown = gap.selectParcelReceiveGaps({ viewExists: null, now: Date.now() });
  assert.equal(unknown.gaps.length, 0); assert.ok(unknown.error);
});

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
