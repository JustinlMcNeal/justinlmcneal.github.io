#!/usr/bin/env node
// Standard Envelope label rule (Justin approved 2026-12-29) selftest.
// Run: node scripts/brain/standard-envelope-label-selftest.mjs
// Pure checks on brainPriceFloor / priceOfferOptimizeCore / brainSellerOfferPolicy + fake-DB checks of the policy cache loader.

import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const load = (f) => import(pathToFileURL(join(ROOT, "supabase", "functions", "_shared", f)).href);
const F = await load("brainPriceFloor.ts");
const C = await load("priceOfferOptimizeCore.ts");
const S = await load("brainSellerOfferPolicy.ts");
const E = await load("brainEnvelopeLabel.ts");

let failed = 0, passed = 0;
function check(name, fn) {
  try { const r = fn(); if (r === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
const near = (a, b) => a !== null && Math.abs(a - b) < 0.006;

// KK-1056: 33 g, $11.99, 5% ad, landed $2.66
const kk = { priceCents: 1199, adPct: 5, landed: 2.66, weightG: 33 };

check("envelope rate constant is 1.10", () => F.ENVELOPE_LABEL_USD === 1.10);
check("SE single, 33 g -> envelope 1.10", () => F.conservativeLabelUsd(33, null, null, { standardEnvelope: true }) === 1.10);
check("SE single, quantity 1 -> envelope", () => F.conservativeLabelUsd(33, null, null, { standardEnvelope: true, quantity: 1 }) === 1.10);
check("SE qty 4 -> package 4.85", () => F.conservativeLabelUsd(33, null, null, { standardEnvelope: true, quantity: 4 }) === 4.85);
check("non-SE -> package 4.85", () => F.conservativeLabelUsd(33, null, null, { standardEnvelope: false }) === 4.85);
check("no context -> package 4.85 (unchanged)", () => F.conservativeLabelUsd(33, null, null) === 4.85);
check("SE but > 3 oz (90 g) -> package", () => F.conservativeLabelUsd(90, null, null, { standardEnvelope: true }) === F.estimateLabelCost(90));
check("SE but weight unknown -> not envelope", () => F.envelopeLabelApplies(null, { standardEnvelope: true }) === false);
check("SE single ignores multi-coin USPS paid labels (5.95 / 6.03)", () => F.conservativeLabelUsd(26, 5.95, 6.03, { standardEnvelope: true }) === 1.10);
check("SE single uses higher paid envelope label (1.25)", () => F.conservativeLabelUsd(33, null, null, { standardEnvelope: true, envelopePaidUsd: 1.25 }) === 1.25);
check("SE single keeps 1.10 over lower paid envelope label (0.78)", () => F.conservativeLabelUsd(33, null, null, { standardEnvelope: true, envelopePaidUsd: 0.78 }) === 1.10);
check("non-SE still uses paid package labels", () => F.conservativeLabelUsd(33, 5.95, null, { standardEnvelope: false }) === 5.95);

const before = F.evaluatePriceFloor({ ...kk, label: 4.85 });
const after = F.evaluatePriceFloor({ ...kk, label: 4.85, standardEnvelope: true, envelopePaidUsd: 1.07 });
check("KK-1056 before: label 4.85, profit about 1.89", () => before.label === 4.85 && near(before.profit, 1.89));
check("KK-1056 after: label 1.10, profit about 5.64", () => after.label === 1.10 && near(after.profit, 5.64));
check("KK-1056 SE qty 4 stays package", () => F.evaluatePriceFloor({ ...kk, label: 4.85, standardEnvelope: true, quantity: 4 }).label === 4.85);
const hardBefore = F.minPriceForHardFloor({ adPct: 5, landed: 2.66, label: 4.85, weightG: 33 });
const hardAfter = F.minPriceForHardFloor({ adPct: 5, landed: 2.66, label: 4.85, weightG: 33, standardEnvelope: true });
check("hard floor drops with envelope label", () => hardBefore !== null && hardAfter !== null && hardAfter < hardBefore);

const coreBefore = C.hardFloorCents({ channel: "ebay", landedUsd: 2.66, labelUsd: 4.85, weightG: 33, adPct: 5 });
const coreAfter = C.hardFloorCents({ channel: "ebay", landedUsd: 2.66, labelUsd: 4.85, weightG: 33, adPct: 5, standardEnvelope: true });
check("core hardFloorCents eBay SE single lower", () => coreAfter !== null && coreBefore !== null && coreAfter < coreBefore && coreAfter === Math.round(hardAfter * 100));
const siteBefore = C.hardFloorCents({ channel: "site", landedUsd: 2.66, labelUsd: 4.85, weightG: 33 });
const siteAfter = C.hardFloorCents({ channel: "site", landedUsd: 2.66, labelUsd: 4.85, weightG: 33, standardEnvelope: true });
check("core site channel ignores envelope flag", () => siteBefore === siteAfter);
const ck = C.checkFloor(1199, { channel: "ebay", landedUsd: 2.66, labelUsd: 4.85, weightG: 33, adPct: 5, standardEnvelope: true });
check("core checkFloor profit uses envelope label", () => ck.ok && near(ck.profitUsd, 5.64));

check("seller offer KK-1056 before: no discount clears the floor (below_floor)", () => { const d = S.chooseDiscount(1199, { landedUsd: 2.66, labelUsd: 4.85, weightG: 33, adPct: 5 }); console.log("   before:", JSON.stringify(d)); return d.ok === false && d.reason === "below_floor"; });
check("seller offer KK-1056 after (SE single): a discount clears the floor", () => { const d = S.chooseDiscount(1199, { landedUsd: 2.66, labelUsd: 1.10, weightG: 33, adPct: 5, standardEnvelope: true, envelopePaidUsd: 1.07 }); console.log("   after:", JSON.stringify(d)); return d.ok === true; });

// Fake DB for the cache loader
function fakeDb(tables) {
  return {
    from(table) {
      const rows = tables[table] ?? [];
      const q = { _rows: rows.slice(), select() { return q; }, eq(k, v) { q._rows = q._rows.filter((r) => r[k] === v); return q; }, gt(k, v) { q._rows = q._rows.filter((r) => Number(r[k]) > v); return q; }, limit() { return Promise.resolve({ data: q._rows, error: tables.__err === table ? { message: "boom" } : null }); } };
      return q;
    },
  };
}
const fresh = new Date().toISOString();
const cache = await E.loadEnvelopePolicyCache(fakeDb({
  brain_ebay_shipping_policy: [
    { ebay_listing_id: "377759757856", sku: "KK-1056", ebay_sku: "KK-1056", standard_envelope: true, synced_at: fresh },
    { ebay_listing_id: "377764412445", sku: "KK-0013", ebay_sku: "KK-0013", standard_envelope: false, synced_at: fresh },
  ],
  fulfillment_shipments: [
    { carrier: "eBay Standard Delivery", label_cost_cents: 107 },
    { carrier: "eBay Standard Delivery", label_cost_cents: 78 },
    { carrier: "USPS", label_cost_cents: 603 },
  ],
}), { refresh: false });
check("cache: KK-1056 listing is envelope", () => E.isEnvelopeListing(cache, { ebay_listing_id: "377759757856", code: "KK-1056" }));
check("cache: KK-0013 listing is not envelope", () => !E.isEnvelopeListing(cache, { ebay_listing_id: "377764412445", code: "KK-0013" }));
check("cache: unknown listing is not envelope", () => !E.isEnvelopeListing(cache, { ebay_listing_id: "1", code: "KK-9999" }));
check("cache: envelope paid max is 1.07 (USPS 6.03 ignored)", () => cache.envelopePaidUsd === 1.07);
const broken = await E.loadEnvelopePolicyCache(fakeDb({ __err: "brain_ebay_shipping_policy" }), { refresh: false });
check("cache unreadable -> no envelope listings (package estimate)", () => !E.isEnvelopeListing(broken, { ebay_listing_id: "377759757856", code: "KK-1056" }));

console.log(passed + " passed, " + failed + " failed");
if (failed) process.exit(1);

