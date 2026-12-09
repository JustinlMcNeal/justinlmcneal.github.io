#!/usr/bin/env node
// KK Brain pricing and ads -- multi-variant listing self-test (brain/16-pricing-ads-acts, price_confirm fix 2026-12-09).
// Run: node scripts/brain/16-pricing-ads-acts-variants-selftest.mjs  (Node 24 runs the .ts modules directly)
// Regression: KK-0001 Confirm failed with STALE_OFFER_RELINK_REQUIRED because the draft sent products.code as the
// expected SKU (ebay_sku is null; live offer SKU is KK-0001-CREAM) and only the cream offer was targeted.
// Pure-module tests of _shared/brainPriceAct.ts (mock eBay, no network, no DB) + a source scan of brain-safe-act.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as pa from "../../supabase/functions/_shared/brainPriceAct.ts";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const read = (rel) => readFileSync(join(ROOT, rel), "utf8");
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
const IDX = stripComments(read("supabase/functions/brain-safe-act/index.ts"));

let failed = 0, passed = 0;
function check(name, fn) {
  const done = (ok, e) => { if (ok) { passed++; console.log("ok   " + name); } else { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); } };
  try { const r = fn(); if (r && typeof r.then === "function") return r.then(() => done(true), (e) => done(false, e)); done(true); }
  catch (e) { done(false, e); }
}
function fnBody(src, name) {
  const start = src.search(new RegExp("(async\\s+)?function\\s+" + name + "\\s*\\("));
  assert.ok(start >= 0, "function " + name + " not found");
  const rest = src.slice(start + 10);
  const next = rest.search(/\n(async\s+)?function\s+\w+\s*\(|\nDeno\.serve\(/);
  return src.slice(start, next >= 0 ? start + 10 + next : src.length);
}

const LISTING = "377129618512";
const OFFERS = { "KK-0001-CREAM": "154369851011", "KK-0001-BLACK": "154369849011", "KK-0001-PINK": "154369854011" };
const cacheRows = Object.entries(OFFERS).map(([sku, offerId]) => ({ ebay_item_id: LISTING, ebay_sku: sku, listing_status: "active", raw_payload_json: { offerId } }));
const priceCall = { fn: "ebay-manage-listing", action: "update_offer", body: { offerId: "154369851011", priceCents: 2099, sku: "KK-0001", listingId: LISTING } };

// Mock eBay: same SKU / listing guard + price state as ebay-manage-listing update_offer.
function mockEbay(failOffers = [], skipOffers = []) {
  const live = new Map(Object.entries(OFFERS).map(([sku, id]) => [id, { sku, price: 1999 }]));
  const log = [];
  const write = async (c) => {
    log.push(c);
    const o = live.get(String(c.body.offerId));
    if (!o) return { httpStatus: 200, data: { success: false, code: "STALE_OFFER_RELINK_REQUIRED", error: "not found" }, threw: null };
    const expected = c.body.expectedSku ?? c.body.sku;
    if (expected && expected !== o.sku) return { httpStatus: 200, data: { success: false, code: "STALE_OFFER_RELINK_REQUIRED", error: "sku mismatch" }, threw: null };
    if (failOffers.includes(c.body.offerId) && c.body.priceCents === 2099) return { httpStatus: 200, data: { success: false, error: "eBay said no" }, threw: null };
    if (skipOffers.includes(c.body.offerId) && c.body.priceCents === 2099) return { httpStatus: 200, data: { success: true, priceUpdateSkipped: true }, threw: null };
    o.price = c.body.priceCents;
    return { httpStatus: 200, data: { success: true, offerId: c.body.offerId }, threw: null };
  };
  return { live, log, write };
}
const prices = (m) => [...m.live.values()].map((o) => o.price);

check("regression: the old single call (sku = product code) is refused by the SKU guard and touches one offer", async () => {
  const m = mockEbay();
  const res = await m.write(priceCall);
  assert.equal(pa.priceWriteOutcome(priceCall, "ebay_price", res).wrote, false);
  assert.deepEqual(prices(m), [1999, 1999, 1999]);
});

check("resolvePriceVariants: three cached variants resolve with their own SKU + offer id", () => {
  const r = pa.resolvePriceVariants({ productOfferId: "154369851011", listingId: LISTING, ebaySku: null, cacheRows });
  assert.equal(r.ok, true);
  assert.equal(r.source, "cache");
  assert.deepEqual(r.variants.map((v) => v.sku).sort(), ["KK-0001-BLACK", "KK-0001-CREAM", "KK-0001-PINK"]);
  assert.equal(r.variants.find((v) => v.sku === "KK-0001-PINK").offerId, "154369854011");
});

check("resolvePriceVariants fails closed: lookup error, no rows result, missing offer id, stored offer not in group, unresolved single", () => {
  const ok = { productOfferId: "154369851011", listingId: LISTING, ebaySku: null, cacheRows };
  assert.equal(pa.resolvePriceVariants({ ...ok, cacheRows: null, cacheError: { message: "x" } }).code, "variant_offers_lookup_failed");
  assert.equal(pa.resolvePriceVariants({ ...ok, cacheRows: null }).code, "variant_offers_lookup_failed");
  assert.equal(pa.resolvePriceVariants({ ...ok, productOfferId: null }).code, "missing_offer_id");
  assert.equal(pa.resolvePriceVariants({ ...ok, cacheRows: [...cacheRows, { ebay_item_id: LISTING, ebay_sku: "KK-0001-RED", listing_status: "active", raw_payload_json: {} }] }).code, "variant_offers_unresolved");
  assert.equal(pa.resolvePriceVariants({ ...ok, productOfferId: "999" }).code, "variant_offers_mismatch");
  assert.equal(pa.resolvePriceVariants({ ...ok, cacheRows: [] }).code, "variant_offers_unresolved");
  for (const code of ["variant_offers_lookup_failed", "variant_offers_unresolved", "variant_offers_mismatch"]) assert.ok(pa.PRICE_REFUSAL_REASONS[code]);
});

check("resolvePriceVariants: other listings / ended rows are ignored; single-offer product with ebay_sku falls back", () => {
  const other = { ebay_item_id: "1", ebay_sku: "X", listing_status: "active", raw_payload_json: { offerId: "7" } };
  const ended = { ebay_item_id: LISTING, ebay_sku: "KK-0001-OLD", listing_status: "ended", raw_payload_json: { offerId: "8" } };
  const r = pa.resolvePriceVariants({ productOfferId: "154369851011", listingId: LISTING, ebaySku: null, cacheRows: [...cacheRows, other, ended] });
  assert.equal(r.variants.length, 3);
  const s = pa.resolvePriceVariants({ productOfferId: "55", listingId: "9", ebaySku: "KK-0099", cacheRows: [] });
  assert.deepEqual(s.variants, [{ offerId: "55", sku: "KK-0099" }]);
  assert.equal(s.source, "product");
});

check("fanOutOfferCall: one update_offer per variant, expectedSku = variant SKU, sku = product code; other calls pass through", () => {
  const v = pa.resolvePriceVariants({ productOfferId: "154369851011", listingId: LISTING, ebaySku: null, cacheRows }).variants;
  const calls = pa.fanOutOfferCall(priceCall, v, "KK-0001");
  assert.equal(calls.length, 3);
  for (const c of calls) {
    assert.equal(c.action, "update_offer");
    assert.equal(c.body.priceCents, 2099);
    assert.equal(c.body.sku, "KK-0001");
    assert.equal(c.body.listingId, LISTING);
    assert.equal(c.body.expectedSku, v.find((x) => x.offerId === c.body.offerId).sku);
  }
  const ad = { fn: "ebay-manage-ads", action: "set_listing_ad", body: { listingId: LISTING, bidPercentage: 5 } };
  assert.deepEqual(pa.fanOutOfferCall(ad, v, "KK-0001"), [ad]);
  assert.equal(pa.fanOutOfferCall(priceCall, v, null)[0].body.sku, undefined);
  for (const c of calls) assert.ok(pa.checkPriceEbayCall(c.fn, c.action).ok);
});

check("runPriceWrites: one Confirm moves all three variant offers to the new price", async () => {
  const m = mockEbay();
  const v = pa.resolvePriceVariants({ productOfferId: "154369851011", listingId: LISTING, ebaySku: null, cacheRows }).variants;
  const calls = pa.fanOutOfferCall(priceCall, v, "KK-0001");
  const out = await pa.runPriceWrites({ calls, rollbackCalls: pa.rollbackOfferCalls(calls, "ebay_price", { priceCents: 1999 }), lever: "ebay_price", write: m.write });
  assert.equal(out.wrote, true, String(out.error));
  assert.deepEqual(prices(m), [2099, 2099, 2099]);
  assert.match(out.note, /updated 3 variant offers/);
});

check("runPriceWrites: undo restores every variant (calls built like price_undo, restore side = before)", async () => {
  const m = mockEbay();
  const v = pa.resolvePriceVariants({ productOfferId: "154369851011", listingId: LISTING, ebaySku: null, cacheRows }).variants;
  const up = pa.fanOutOfferCall(priceCall, v, "KK-0001");
  await pa.runPriceWrites({ calls: up, rollbackCalls: [], lever: "ebay_price", write: m.write });
  const undoCall = { fn: "ebay-manage-listing", action: "update_offer", body: { offerId: "154369851011", priceCents: 1999, sku: "KK-0001", listingId: LISTING } };
  const calls = pa.fanOutOfferCall(undoCall, v, "KK-0001");
  const out = await pa.runPriceWrites({ calls, rollbackCalls: pa.rollbackOfferCalls(calls, "ebay_price", { priceCents: 2099 }), lever: "ebay_price", write: m.write });
  assert.equal(out.wrote, true);
  assert.deepEqual(prices(m), [1999, 1999, 1999]);
});

check("runPriceWrites: a variant fails mid-way -> earlier variants rolled back, act is a failure", async () => {
  const m = mockEbay(["154369854011"]);
  const v = pa.resolvePriceVariants({ productOfferId: "154369851011", listingId: LISTING, ebaySku: null, cacheRows }).variants;
  const calls = pa.fanOutOfferCall(priceCall, v, "KK-0001");
  const out = await pa.runPriceWrites({ calls, rollbackCalls: pa.rollbackOfferCalls(calls, "ebay_price", { priceCents: 1999 }), lever: "ebay_price", write: m.write });
  assert.equal(out.wrote, false);
  assert.match(out.error, /rolled back 2\/2/);
  assert.equal(out.rollbackFailed.length, 0);
  assert.deepEqual(prices(m), [1999, 1999, 1999], "all variants back at the old price");
});

check("runPriceWrites: first variant fails -> nothing else is called; a sale-lock skip counts as failure", async () => {
  const m = mockEbay(["154369851011"]);
  const v = pa.resolvePriceVariants({ productOfferId: "154369851011", listingId: LISTING, ebaySku: null, cacheRows }).variants;
  const calls = pa.fanOutOfferCall(priceCall, v, "KK-0001");
  const out = await pa.runPriceWrites({ calls, rollbackCalls: pa.rollbackOfferCalls(calls, "ebay_price", { priceCents: 1999 }), lever: "ebay_price", write: m.write });
  assert.equal(out.wrote, false);
  assert.equal(m.log.length, 1, "stopped at the first failure");
  const m2 = mockEbay([], ["154369849011"]);
  const out2 = await pa.runPriceWrites({ calls, rollbackCalls: pa.rollbackOfferCalls(calls, "ebay_price", { priceCents: 1999 }), lever: "ebay_price", write: m2.write });
  assert.equal(out2.wrote, false);
  assert.match(out2.error, /price_update_skipped/);
  assert.deepEqual(prices(m2), [1999, 1999, 1999]);
});

check("runPriceWrites: a failed rollback is reported loudly", async () => {
  const m = mockEbay(["154369854011"]);
  const v = pa.resolvePriceVariants({ productOfferId: "154369851011", listingId: LISTING, ebaySku: null, cacheRows }).variants;
  const calls = pa.fanOutOfferCall(priceCall, v, "KK-0001");
  const write = async (c) => (c.body.priceCents === 1999 ? { httpStatus: 0, data: null, threw: "net down" } : m.write(c));
  const out = await pa.runPriceWrites({ calls, rollbackCalls: pa.rollbackOfferCalls(calls, "ebay_price", { priceCents: 1999 }), lever: "ebay_price", write });
  assert.equal(out.wrote, false);
  assert.ok(out.rollbackFailed.length > 0);
  assert.match(out.error, /ROLLBACK FAILED/);
});

check("runPriceWrites: a single non-offer call (ads) behaves as before", async () => {
  const ad = { fn: "ebay-manage-ads", action: "set_listing_ad", body: { listingId: LISTING, bidPercentage: 5 } };
  const out = await pa.runPriceWrites({ calls: [ad], rollbackCalls: [], lever: "ebay_ads", write: async () => ({ httpStatus: 200, data: { success: true }, threw: null }) });
  assert.equal(out.wrote, true);
  assert.equal(out.note, null);
  const bad = await pa.runPriceWrites({ calls: [ad], rollbackCalls: [], lever: "ebay_ads", write: async () => ({ httpStatus: 200, data: { success: false, error: "no" }, threw: null }) });
  assert.equal(bad.wrote, false);
  assert.equal(bad.error, "no");
});

check("rollbackOfferCalls: best_offer rolls back to the previous terms; price rollback carries the old price only", () => {
  const bo = { fn: "ebay-manage-listing", action: "update_offer", body: { offerId: "1", expectedSku: "A", bestOfferTerms: { bestOfferEnabled: true, autoAcceptPrice: "18.00" } } };
  const rb = pa.rollbackOfferCalls([bo], "best_offer", { bestOffer: { enabled: true, autoAcceptCents: 1700, autoDeclineCents: 1200 } })[0];
  assert.deepEqual(rb.body.bestOfferTerms, { bestOfferEnabled: true, autoAcceptPrice: "17.00", autoDeclinePrice: "12.00" });
  const off = pa.rollbackOfferCalls([bo], "best_offer", { bestOffer: { enabled: false } })[0];
  assert.deepEqual(off.body.bestOfferTerms, { bestOfferEnabled: false });
  const pr = pa.rollbackOfferCalls([{ ...priceCall }], "ebay_price", { priceCents: 1999 })[0];
  assert.equal(pr.body.priceCents, 1999);
  assert.equal(pr.body.bestOfferTerms, undefined);
});

check("act rows carry the variant offers in before/after_text; undo-reading still parses them", () => {
  const variants = [{ offerId: "1", sku: "A" }, { offerId: "2", sku: "B" }];
  const plan = { decisionId: "d", productId: "p", sku: "KK-0001", lever: "ebay_price", before: { priceCents: 1999, adPct: 0, bestOffer: null }, after: { priceCents: 2099, adPct: 0, bestOffer: null } };
  const row = pa.buildPriceActRow({ status: "applied", plan, notificationId: null, createdBy: "u", variants });
  const after = JSON.parse(row.after_text);
  assert.deepEqual(after.offers, [{ offer_id: "1", sku: "A" }, { offer_id: "2", sku: "B" }]);
  assert.equal(pa.readPriceSideText(row.after_text).priceCents, 2099);
  assert.equal(row.before_price_cents, 1999);
  assert.equal(JSON.parse(pa.buildPriceActRow({ status: "applied", plan, notificationId: null, createdBy: "u" }).after_text).offers, undefined);
});

check("allow-list unchanged: still only update_offer / set_listing_ad / remove_listing_ad", () => {
  assert.deepEqual(Object.keys(pa.PRICE_EBAY_CALLS).sort(), ["ebay-manage-ads", "ebay-manage-listing"]);
  assert.deepEqual([...pa.PRICE_EBAY_CALLS["ebay-manage-listing"]], ["update_offer"]);
  assert.equal(pa.checkPriceEbayCall("ebay-manage-listing", "get_offers").ok, false);
});

check("index: confirm and undo resolve variants BEFORE any decision change / write, use runPriceWrites, never a bare callPriceWrite(plan.call)", () => {
  const C = fnBody(IDX, "handlePriceConfirm");
  const U = fnBody(IDX, "handlePriceUndo");
  assert.ok(/planPriceWrites\(service, product, plan\.call, plan\.lever, plan\.before\)/.test(C));
  assert.ok(C.indexOf("planPriceWrites(") < C.indexOf('"approved"'), "resolve before approving the decision");
  assert.ok(C.indexOf("planPriceWrites(") < C.indexOf("runPriceWrites("), "resolve before writing");
  assert.ok(/planPriceWrites\(service, product, plan\.call, plan\.lever, plan\.applied\)/.test(U));
  assert.ok(U.indexOf("planPriceWrites(") < U.indexOf("runPriceWrites("));
  assert.ok(/variants: writes\.variants/.test(C) && /variants: writes\.variants/.test(U));
  assert.ok(!/callPriceWrite\(ctx, plan\.call\)/.test(C + U));
  const P = fnBody(IDX, "planPriceWrites");
  assert.ok(/from\("ebay_listing_inventory_cache"\)/.test(P) && !/\.(insert|update|upsert|delete)\(/.test(P), "read-only cache lookup");
});

await new Promise((r) => setTimeout(r, 50));
console.log(passed + " passed, " + failed + " failed");
if (failed) process.exit(1);
console.log("VARIANTS_SELFTEST_PASSED");