#!/usr/bin/env node
// KK Brain pricing and ads -- ads/offer draft self-test (brain/16-pricing-ads-acts phase 5).
// Run: node scripts/brain/16-pricing-ads-acts-p5-selftest.mjs  (Node 24 runs the .ts module directly)
// Pure-module tests of supabase/functions/_shared/brainAdsOfferDraft.ts plus a source scan.
// No network, no DB, no eBay, no secrets. Exits 1 on failure.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as d from "../../supabase/functions/_shared/brainAdsOfferDraft.ts";
import { canonicalLever, windowFor } from "../../supabase/functions/_shared/brainExperimentCore.ts";
import { minPriceForHardFloor } from "../../supabase/functions/_shared/brainPriceFloor.ts";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SRC_RAW = readFileSync(join(ROOT, "supabase", "functions", "_shared", "brainAdsOfferDraft.ts"), "utf8");
const SRC = SRC_RAW.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\s\/\/.*$/gm, "");

let failed = 0, passed = 0;
function check(name, fn) {
  try { fn(); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}

// $24.99 list, 8% ad, label $6.20, landed $8.60 (healthy single).
const base = () => ({
  ebayDoNotList: false, productCode: "KK-TEST-1", sku: "KK-TEST-1", offerId: "OFF1", listingId: "L1",
  current: { priceCents: 2499, adPct: 8, bestOffer: { enabled: false } },
  landed: 8.60, label: 6.20,
});

check("levers: exactly ebay_price / ebay_ads / best_offer, all mapped by live canonicalLever", () => {
  assert.deepEqual([...d.DRAFT_LEVERS], ["ebay_price", "ebay_ads", "best_offer"]);
  assert.equal(canonicalLever("ebay_price"), "price");
  assert.equal(canonicalLever("ebay_ads"), "ads");
  assert.equal(canonicalLever("best_offer"), "ship_offer");
});

check("unmapped / invented lever tokens refused", () => {
  for (const t of ["ebay_ad_rate", "ebay_best_offer", "price", "ads", "title", "", null]) {
    const r = d.draftLeverChange({ ...base(), lever: t, priceCents: 2299 });
    assert.equal(r.refused, true, String(t));
    assert.equal(r.reason, "unknown_lever");
    assert.equal(r.call, null);
  }
});

check("window days come from windowFor, not hardcoded", () => {
  const p = d.draftLeverChange({ ...base(), lever: "ebay_price", priceCents: 2299 });
  const a = d.draftLeverChange({ ...base(), lever: "ebay_ads", adPct: 5 });
  const o = d.draftLeverChange({ ...base(), lever: "best_offer", bestOffer: { enabled: true } });
  assert.equal(p.windowDays, windowFor("ebay_price"));
  assert.equal(a.windowDays, windowFor("ebay_ads"));
  assert.equal(o.windowDays, windowFor("best_offer"));
  assert.equal(p.canonical, "price"); assert.equal(a.canonical, "ads"); assert.equal(o.canonical, "ship_offer");
});

check("do-not-list fails closed unless exactly false", () => {
  for (const v of [true, null, undefined, "false", 0]) {
    const r = d.draftLeverChange({ ...base(), ebayDoNotList: v, lever: "ebay_price", priceCents: 2299 });
    assert.equal(r.reason, "do_not_list", String(v));
    assert.equal(r.call, null);
  }
});

check("ebay_price: one update_offer call with priceCents only", () => {
  const r = d.draftLeverChange({ ...base(), lever: "ebay_price", priceCents: 2299 });
  assert.equal(r.ok, true, r.reason);
  assert.equal(r.call.fn, "ebay-manage-listing");
  assert.equal(r.call.action, "update_offer");
  assert.equal(r.call.body.priceCents, 2299);
  assert.equal(r.call.body.offerId, "OFF1");
  assert.equal("bestOfferTerms" in r.call.body, false, "price draft must not touch Best Offer");
  assert.equal(r.before.priceCents, 2499);
  assert.equal(r.after.priceCents, 2299);
});

check("ebay_price: negative profit refused, invalid/no-change refused", () => {
  const neg = d.draftLeverChange({ ...base(), lever: "ebay_price", priceCents: 1299 });
  assert.equal(neg.reason, "negative_profit"); assert.equal(neg.call, null);
  assert.equal(d.draftLeverChange({ ...base(), lever: "ebay_price", priceCents: 0 }).reason, "invalid_price");
  assert.equal(d.draftLeverChange({ ...base(), lever: "ebay_price", priceCents: 22.5 }).reason, "invalid_price");
  assert.equal(d.draftLeverChange({ ...base(), lever: "ebay_price", priceCents: 2499 }).reason, "no_change");
  assert.equal(d.draftLeverChange({ ...base(), offerId: null, lever: "ebay_price", priceCents: 2299 }).reason, "missing_offer_id");
});

check("ebay_price: missing landed fails closed (floor_unknown)", () => {
  const r = d.draftLeverChange({ ...base(), landed: null, lever: "ebay_price", priceCents: 2299 });
  assert.equal(r.reason, "floor_unknown"); assert.equal(r.call, null);
});

check("ebay_ads: 0% becomes remove_listing_ad, never a 0 bid", () => {
  const r = d.draftLeverChange({ ...base(), lever: "ebay_ads", adPct: 0 });
  assert.equal(r.ok, true, r.reason);
  assert.equal(r.call.fn, "ebay-manage-ads");
  assert.equal(r.call.action, "remove_listing_ad");
  assert.equal("bidPercentage" in r.call.body, false);
  assert.equal(r.call.body.listingId, "L1");
  assert.equal(r.after.adPct, 0);
});

check("ebay_ads: set_listing_ad with bid in 2-100, one decimal", () => {
  const r = d.draftLeverChange({ ...base(), lever: "ebay_ads", adPct: 5.04 });
  assert.equal(r.ok, true, r.reason);
  assert.equal(r.call.action, "set_listing_ad");
  assert.equal(r.call.body.bidPercentage, 5);
  assert.equal(r.call.body.productCode, "KK-TEST-1");
  assert.equal(d.draftLeverChange({ ...base(), lever: "ebay_ads", adPct: 1.5 }).reason, "ad_below_min");
  assert.equal(d.draftLeverChange({ ...base(), lever: "ebay_ads", adPct: 101 }).reason, "ad_above_max");
  assert.equal(d.draftLeverChange({ ...base(), lever: "ebay_ads", adPct: -1 }).reason, "invalid_ad_pct");
  assert.equal(d.draftLeverChange({ ...base(), lever: "ebay_ads", adPct: 8 }).reason, "no_change");
  assert.equal(d.draftLeverChange({ ...base(), listingId: null, lever: "ebay_ads", adPct: 5 }).reason, "missing_listing_id");
});

check("ebay_ads: an ad rate that makes the sale negative is refused", () => {
  const r = d.draftLeverChange({ ...base(), lever: "ebay_ads", adPct: 60 });
  assert.equal(r.reason, "negative_profit"); assert.equal(r.call, null);
});

check("ebay_ads: removing an ad when no ad stored is no_change", () => {
  const r = d.draftLeverChange({ ...base(), current: { priceCents: 2499, adPct: null }, lever: "ebay_ads", adPct: 0 });
  assert.equal(r.reason, "no_change");
});

check("best_offer: auto-accept on or above floor -> update_offer bestOfferTerms", () => {
  const r = d.draftLeverChange({ ...base(), lever: "best_offer", bestOffer: { enabled: true, autoAcceptCents: 2199, autoDeclineCents: 1899 } });
  assert.equal(r.ok, true, r.reason);
  assert.equal(r.call.action, "update_offer");
  assert.deepEqual(r.call.body.bestOfferTerms, { bestOfferEnabled: true, autoAcceptPrice: "21.99", autoDeclinePrice: "18.99" });
  assert.equal("priceCents" in r.call.body, false, "offer draft must not touch price");
  assert.ok(2199 >= Math.round(r.floorPrice * 100));
});

check("best_offer: auto-accept below floor refused", () => {
  const r = d.draftLeverChange({ ...base(), lever: "best_offer", bestOffer: { enabled: true, autoAcceptCents: 1500 } });
  assert.equal(r.reason, "auto_accept_below_floor"); assert.equal(r.call, null);
  const hard = minPriceForHardFloor({ adPct: 8, landed: 8.60, label: 6.20 });
  const atFloor = Math.round(hard * 100);
  assert.equal(d.draftLeverChange({ ...base(), lever: "best_offer", bestOffer: { enabled: true, autoAcceptCents: atFloor } }).ok, true, "exactly at hard floor ok");
});

check("best_offer: accept must be under list; decline under accept; bad terms refused", () => {
  assert.equal(d.draftLeverChange({ ...base(), lever: "best_offer", bestOffer: { enabled: true, autoAcceptCents: 2499 } }).reason, "auto_accept_not_below_price");
  assert.equal(d.draftLeverChange({ ...base(), lever: "best_offer", bestOffer: { enabled: true, autoAcceptCents: 2199, autoDeclineCents: 2199 } }).reason, "auto_decline_not_below_accept");
  assert.equal(d.draftLeverChange({ ...base(), lever: "best_offer", bestOffer: { enabled: true, autoDeclineCents: 1899 } }).reason, "auto_decline_not_below_accept");
  assert.equal(d.draftLeverChange({ ...base(), lever: "best_offer", bestOffer: { enabled: true, autoAcceptCents: -5 } }).reason, "invalid_best_offer");
  assert.equal(d.draftLeverChange({ ...base(), lever: "best_offer", bestOffer: null }).reason, "invalid_best_offer");
});

check("best_offer: turning it off is a plain disable; same terms is no_change", () => {
  const cur = { priceCents: 2499, adPct: 8, bestOffer: { enabled: true, autoAcceptCents: 2199 } };
  const off = d.draftLeverChange({ ...base(), current: cur, lever: "best_offer", bestOffer: { enabled: false } });
  assert.equal(off.ok, true, off.reason);
  assert.deepEqual(off.call.body.bestOfferTerms, { bestOfferEnabled: false });
  assert.equal(d.draftLeverChange({ ...base(), current: cur, lever: "best_offer", bestOffer: { enabled: true, autoAcceptCents: 2199 } }).reason, "no_change");
});

check("one lever per call: price draft leaves ad + offer snapshots unchanged", () => {
  const r = d.draftLeverChange({ ...base(), lever: "ebay_price", priceCents: 2299, adPct: 0, bestOffer: { enabled: true } });
  assert.equal(r.ok, true);
  assert.equal(r.after.adPct, r.before.adPct);
  assert.deepEqual(r.after.bestOffer, r.before.bestOffer);
  assert.equal(Object.keys(r.call.body).sort().join(","), "listingId,offerId,priceCents,sku");
});

check("source scan: pure (no Deno, URL, node:, fetch; only the two pure relative imports)", () => {
  assert.ok(!/\bDeno\b/.test(SRC), "Deno reference");
  assert.ok(!/from\s+["']https?:/.test(SRC), "URL import");
  assert.ok(!/["']node:/.test(SRC), "node: import");
  assert.ok(!/\bfetch\s*\(/.test(SRC), "fetch call");
  const imports = [...SRC.matchAll(/^\s*import\s[^;]*?from\s+["']([^"']+)["']/gm)].map((m) => m[1]);
  for (const p of imports) assert.ok(p === "./brainPriceFloor.ts" || p === "./brainExperimentCore.ts", "import " + p);
  for (const f of ["brainPriceFloor.ts", "brainExperimentCore.ts"]) {
    const s = readFileSync(join(ROOT, "supabase", "functions", "_shared", f), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    assert.ok(!/^\s*import\s/m.test(s), f + " must stay import-free");
  }
});

check("source scan: no ad reads, no 0 bid, no invented tokens, no end-listing actions", () => {
  for (const bad of ["get_listing_ad", "sync_listing_ad", "withdraw", "delete_item", "delete_offer", "ebay_ad_rate", "ebay_best_offer", "normalizeBidPct"]) {
    assert.ok(!SRC.includes(bad), "found " + bad);
  }
  assert.ok(!/bidPercentage\s*:\s*0\b/.test(SRC), "0 bid literal");
});

console.log("\n" + passed + " passed, " + failed + " failed");
if (failed) { console.log("P5_SELFTEST_FAILED"); process.exit(1); }
console.log("P5_SELFTEST_PASSED");
