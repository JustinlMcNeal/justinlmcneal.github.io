#!/usr/bin/env node
// KK Brain pricing and ads -- undo self-test (brain/16-pricing-ads-acts phase 7).
// Run: node scripts/brain/16-pricing-ads-acts-p7-selftest.mjs  (Node 24 runs the .ts modules directly)
// Pure-module tests of _shared/brainPriceAct.ts evaluatePriceUndo / buildPriceUndoActRow plus a source
// scan of brain-safe-act/index.ts (that edge file uses Deno, so it is read as text, never imported).
// No network, no DB, no eBay, no secrets. Exits 1 on any failure.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as pa from "../../supabase/functions/_shared/brainPriceAct.ts";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const read = (rel) => readFileSync(join(ROOT, rel), "utf8");
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
const IDX = stripComments(read("supabase/functions/brain-safe-act/index.ts"));
const MOD_SRC = read("supabase/functions/_shared/brainPriceAct.ts");
const MOD = stripComments(MOD_SRC);

let failed = 0, passed = 0;
function check(name, fn) {
  try { fn(); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
function fnBody(src, name) {
  const start = src.search(new RegExp("(async\\s+)?function\\s+" + name + "\\s*\\("));
  assert.ok(start >= 0, "function " + name + " not found");
  const rest = src.slice(start + 10);
  const next = rest.search(/\n(async\s+)?function\s+\w+\s*\(|\nDeno\.serve\(/);
  return src.slice(start, next >= 0 ? start + 10 + next : src.length);
}
const REFUSALS = [];
function refused(r, code) {
  assert.equal(r.ok, false, "expected a refusal, got ok");
  if (code) assert.equal(r.code, code, "code " + r.code + " (" + r.reason + ")");
  assert.ok(typeof r.reason === "string" && r.reason.trim().length > 0, "refusal " + r.code + " has no reason");
  REFUSALS.push(r);
  return r;
}

// ---------------------------------------------------------------- fixtures
const PID = "11111111-2222-4333-8444-555555555555";
const ACT = "33333333-4444-4555-8666-777777777777";
const DEC = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const NOW = Date.parse("2026-12-09T20:00:00Z");
const product = (over = {}) => ({
  id: PID, code: "KK-TEST-1", ebay_sku: "KK-TEST-1", ebay_offer_id: "OFF1", ebay_listing_id: "L1",
  ebay_price_cents: 2299, ebay_ad_rate_pct: "8.00", ebay_do_not_list: false, unit_cost: 6, weight_g: 100, ...over,
});
const side = (lever, p, a, bo = null) => JSON.stringify({ lever, price_cents: p, ad_pct: a, best_offer: bo });
const priceAct = (over = {}) => ({
  id: ACT, notification_id: null, act_type: "ebay_price_act", status: "applied", lever: "ebay_price", sku: "KK-TEST-1",
  product_id: PID, before_price_cents: 2499, after_price_cents: 2299, before_ad_pct: 8, after_ad_pct: 8,
  before_text: side("ebay_price", 2499, 8), after_text: side("ebay_price", 2299, 8),
  undo_of: null, created_at: "2026-12-09T15:00:00Z", decision_id: DEC, ...over,
});
const adAct = (before, after, over = {}) => priceAct({
  lever: "ebay_ads", before_price_cents: 2299, after_price_cents: 2299,
  before_ad_pct: before || null, after_ad_pct: after || null,
  before_text: side("ebay_ads", 2299, before), after_text: side("ebay_ads", 2299, after), ...over,
});
const OFF = { enabled: false, auto_accept_cents: null, auto_decline_cents: null };
const ON = { enabled: true, auto_accept_cents: 2000, auto_decline_cents: 1500 };
const boAct = (b, a, over = {}) => priceAct({
  lever: "best_offer", before_price_cents: 2299, after_price_cents: 2299,
  before_text: side("best_offer", 2299, 8, b), after_text: side("best_offer", 2299, 8, a), ...over,
});
const undo = (actRow, over = {}) => pa.evaluatePriceUndo({
  requestBody: { mode: "price_undo", act_log_id: ACT },
  actRow, priorUndos: { rows: [] }, laterActs: { rows: [] }, product: product(), gate: { ok: true }, nowMs: NOW, ...over,
});

// ---------------------------------------------------------------- pure module
check("module is pure: no Deno, no URL imports, no node: imports", () => {
  assert.ok(!/\bDeno\./.test(MOD), "Deno");
  assert.ok(!/from\s+["']https?:/.test(MOD_SRC), "URL import");
  assert.ok(!/from\s+["']node:/.test(MOD_SRC) && !/import\(\s*["']node:/.test(MOD_SRC), "node: import");
  assert.ok(pa.PRICE_MODES.includes("price_undo"));
  assert.equal(pa.PRICE_UNDO_MODE, "price_undo");
});
check("price: restores before_price_cents with one update_offer", () => {
  const p = undo(priceAct());
  assert.equal(p.ok, true, p.reason);
  assert.equal(p.call.fn, "ebay-manage-listing");
  assert.equal(p.call.action, "update_offer");
  assert.equal(p.call.body.priceCents, 2499);
  assert.equal(p.call.body.offerId, "OFF1");
  assert.equal(p.call.body.sku, "KK-TEST-1");
  assert.equal(p.restore.priceCents, 2499);
  assert.equal(p.applied.priceCents, 2299);
  assert.equal(p.priceDeltaCents, 200);
  assert.equal(p.liveSource, "products.ebay_price_cents");
  assert.equal(p.decisionId, DEC);
});
check("price: refuses when the live value no longer equals the logged after value", () => {
  refused(undo(priceAct(), { product: product({ ebay_price_cents: 2399 }) }), "live_value_changed");
  refused(undo(priceAct(), { product: product({ ebay_price_cents: null }) }), "live_value_changed");
  refused(undo(priceAct({ before_price_cents: null, before_text: side("ebay_price", null, 8) })), "act_row_invalid");
  refused(undo(priceAct(), { product: product({ ebay_offer_id: null }) }), "missing_offer_id");
});
check("ads: previous percent goes back via set_listing_ad; ad that was off goes back via remove_listing_ad (never a 0 bid)", () => {
  const removed = undo(adAct(8, 0), { product: product({ ebay_ad_rate_pct: null }) });
  assert.equal(removed.ok, true, removed.reason);
  assert.equal(removed.call.fn, "ebay-manage-ads");
  assert.equal(removed.call.action, "set_listing_ad");
  assert.equal(removed.call.body.bidPercentage, 8);
  assert.equal(removed.call.body.listingId, "L1");
  const added = undo(adAct(0, 5), { product: product({ ebay_ad_rate_pct: "5.00" }) });
  assert.equal(added.ok, true, added.reason);
  assert.equal(added.call.action, "remove_listing_ad");
  assert.ok(!("bidPercentage" in added.call.body), "no 0 bid");
  const moved = undo(adAct(8, 12), { product: product({ ebay_ad_rate_pct: 12 }) });
  assert.equal(moved.call.action, "set_listing_ad");
  assert.equal(moved.call.body.bidPercentage, 8);
  refused(undo(adAct(8, 12), { product: product({ ebay_ad_rate_pct: 10 }) }), "live_value_changed");
  refused(undo(adAct(8, 0), { product: product({ ebay_ad_rate_pct: 3 }) }), "live_value_changed");
  refused(undo(adAct(8, 12), { product: product({ ebay_ad_rate_pct: 12, ebay_listing_id: null }) }), "missing_listing_id");
  refused(undo(adAct(1, 12), { product: product({ ebay_ad_rate_pct: 12 }) }), "invalid_restore_ad");
});
check("best offer: previous terms go back with one update_offer; unknown previous terms refuse", () => {
  const off = undo(boAct(OFF, ON));
  assert.equal(off.ok, true, off.reason);
  assert.equal(off.call.action, "update_offer");
  assert.deepEqual(off.call.body.bestOfferTerms, { bestOfferEnabled: false });
  assert.ok(!("priceCents" in off.call.body), "Best Offer undo does not touch the price");
  const on = undo(boAct(ON, OFF));
  assert.deepEqual(on.call.body.bestOfferTerms, { bestOfferEnabled: true, autoAcceptPrice: "20.00", autoDeclinePrice: "15.00" });
  assert.ok(/no stored Best Offer column/.test(on.liveSource));
  refused(undo(boAct(null, ON)), "previous_best_offer_unknown");
  refused(undo(boAct(OFF, null)), "act_row_invalid");
  refused(undo(boAct(ON, ON)), "no_change");
  refused(undo(boAct(OFF, ON), { laterActs: { rows: [{ id: "later" }] } }), "superseded");
});
check("do-not-list fails closed: true, null/unknown and a lookup error all refuse", () => {
  refused(undo(priceAct(), { product: product({ ebay_do_not_list: true }) }), "ebay_do_not_list");
  refused(undo(priceAct(), { product: product({ ebay_do_not_list: null }) }), "do_not_list_unknown");
  refused(undo(priceAct(), { product: product({ ebay_do_not_list: undefined }) }), "do_not_list_unknown");
  refused(undo(priceAct(), { product: null, productError: new Error("timeout") }), "do_not_list_lookup_failed");
  refused(undo(priceAct(), { product: null }), "product_not_found");
});
check("settings fail closed: dead kill switch / missing gate refuse", () => {
  refused(undo(priceAct(), { gate: { ok: false, code: "acts_disabled", reason: "Kill switch is off." } }), "acts_disabled");
  refused(undo(priceAct(), { gate: null }), "settings_unavailable");
});
check("act row checks: wrong type, an undo row, not applied, already undone, window, lookups", () => {
  refused(undo(priceAct({ act_type: "ebay_qty_lower" })), "not_price_act");
  refused(undo(priceAct({ undo_of: "x" })), "not_undoable");
  refused(undo(priceAct({ status: "undone" })), "already_undone");
  refused(undo(priceAct({ status: "failed" })), "not_applied");
  refused(undo(priceAct(), { priorUndos: { rows: [{ id: "u1" }] } }), "already_undone");
  refused(undo(priceAct(), { priorUndos: null }), "undo_lookup_failed");
  refused(undo(priceAct(), { priorUndos: { rows: null, error: new Error("x") } }), "undo_lookup_failed");
  refused(undo(priceAct(), { laterActs: null }), "later_act_lookup_failed");
  refused(undo(priceAct(), { laterActs: { rows: [{ id: "later" }] } }), "superseded");
  refused(undo(priceAct({ created_at: "2026-12-01T00:00:00Z" })), "undo_window_expired");
  refused(undo(priceAct({ created_at: null })), "act_row_invalid");
  refused(undo(null), "act_not_found");
  refused(undo(priceAct(), { actRowError: new Error("x") }), "act_lookup_failed");
  refused(undo(priceAct({ lever: "title" })), "unknown_lever");
  refused(undo(priceAct({ product_id: null })), "act_row_invalid");
  refused(undo(priceAct(), { requestBody: { mode: "price_undo", act_log_id: ACT, action: "end_item" } }), "ebay_action_not_allowed");
});
check("undo act row: undo_of, sides swapped, failed row keeps the applied value", () => {
  const p = undo(priceAct());
  const row = pa.buildPriceUndoActRow({ status: "applied", plan: p, createdBy: "u1" });
  assert.equal(row.act_type, "ebay_price_act");
  assert.equal(row.undo_of, ACT);
  assert.equal(row.before_price_cents, 2299);
  assert.equal(row.after_price_cents, 2499);
  assert.equal(row.status, "applied");
  assert.equal(row.error, null);
  assert.equal(row.decision_id, DEC);
  const f = pa.buildPriceUndoActRow({ status: "failed", plan: p, createdBy: "u1", error: "price_undo_failed: x" });
  assert.equal(f.after_price_cents, 2299);
  assert.ok(f.error);
  const a = pa.buildPriceUndoActRow({ status: "applied", plan: undo(adAct(0, 5), { product: product({ ebay_ad_rate_pct: 5 }) }), createdBy: "u1" });
  assert.equal(a.before_ad_pct, 5);
  assert.equal(a.after_ad_pct, null, "removed ad = null, not 0");
});
check("round trip: an act row built by buildPriceActRow undoes cleanly", () => {
  const confirmLike = { decisionId: DEC, productId: PID, sku: "KK-TEST-1", lever: "ebay_price",
    before: { priceCents: 2499, adPct: 8, bestOffer: null }, after: { priceCents: 2299, adPct: 8, bestOffer: null } };
  const row = pa.buildPriceActRow({ status: "applied", plan: confirmLike, notificationId: null, createdBy: "u1" });
  const p = undo({ ...row, id: ACT, created_at: "2026-12-09T15:00:00Z" });
  assert.equal(p.ok, true, p.reason);
  assert.equal(p.call.body.priceCents, 2499);
});

// ---------------------------------------------------------------- source scan (brain-safe-act)
const H = (() => { try { return fnBody(IDX, "handlePriceUndo"); } catch { return ""; } })();
const UNDO_MOD = MOD.slice(MOD.indexOf("PRICE_UNDO_MODE"));
check("handlePriceUndo exists and runs evaluatePriceUndo, the price settings gate and callPriceWrite only", () => {
  assert.ok(H.length > 0, "handlePriceUndo missing");
  assert.ok(/evaluatePriceUndo\(/.test(H));
  assert.ok(/loadActGate\(service, PRICE_ACT_TYPE\)/.test(H));
  assert.ok(/callPriceWrite\(ctx, c\)/.test(H) && /runPriceWrites\(/.test(H));
  assert.ok(/\.eq\("undo_of", actLogId\)/.test(H), "prior undo lookup");
  assert.ok(/\.gt\("created_at"/.test(H), "later act lookup");
  assert.ok(/\.from\("products"\)\.select\(PRICE_PRODUCT_COLUMNS\)/.test(H), "do-not-list from products");
  assert.ok(/undo_of/.test(MOD) && /buildPriceUndoActRow\(/.test(H));
  assert.ok(/status: "undone"/.test(H) && /"reverted"/.test(H));
  assert.ok(!/loadEbayDoNotListProductIds/.test(H + UNDO_MOD), "never the empty-on-error helper");
});
check("undo never ends / withdraws / deletes a listing and never reads ads live", () => {
  for (const bad of ["withdraw", "end_item", "endItem", "EndItem", "delete_item", "delete_offer", "get_listing_ad", "sync_listing_ad", "fetch("]) {
    assert.ok(!H.includes(bad), "handler mentions " + bad);
    assert.ok(!UNDO_MOD.includes(bad), "module undo mentions " + bad);
  }
  assert.ok(/checkPriceEbayCall\(call\.fn, call\.action\)/.test(UNDO_MOD), "undo call is allow-listed");
});
check("routing: price_undo mode + mode undo on an ebay_price_act row; admin user required first (no workers)", () => {
  assert.ok(/type Mode =[^;]*"price_undo"/.test(IDX), "Mode");
  assert.ok(/body\?\.mode === "price_undo"\s*\?\s*"price_undo"/.test(IDX), "parse");
  assert.ok(/mode === "price_undo"\)\s*\{\s*return await handlePriceUndo\(/.test(IDX), "route");
  assert.ok(/undoTypeRow\?\.act_type === PRICE_ACT_TYPE\)\s*\{[\s\S]{0,200}return await handlePriceUndo\(/.test(IDX), "undo routing");
  assert.ok(/"price_preview", "price_confirm", "price_undo"/.test(IDX), "invalid_mode message");
  const h = fnBody(IDX, "handle");
  const adminAt = h.indexOf("admin_user_required");
  assert.ok(adminAt > 0 && adminAt < h.indexOf('mode === "price_undo"'), "admin user check before price_undo");
  assert.ok(adminAt < h.indexOf("handlePriceUndo(undoService"), "admin user check before undo routing");
});
check("phase 6 self-test still passes", () => {
  const r = spawnSync(process.execPath, [join(ROOT, "scripts/brain/16-pricing-ads-acts-p6-selftest.mjs")], { encoding: "utf8" });
  assert.equal(r.status, 0, (r.stdout || "").split("\n").filter((l) => l.startsWith("FAIL")).join("; ") || r.stderr);
});
check("every refusal seen has a reason", () => {
  assert.ok(REFUSALS.length >= 35, "saw " + REFUSALS.length);
  for (const [k, v] of Object.entries(pa.PRICE_UNDO_REFUSAL_REASONS)) assert.ok(typeof v === "string" && v.trim(), k);
});

console.log("\n" + passed + " passed, " + failed + " failed");
if (!failed) console.log("P7_SELFTEST_PASSED");
process.exit(failed ? 1 : 0);
