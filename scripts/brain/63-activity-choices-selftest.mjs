#!/usr/bin/env node
// Plan brain/63-activity-choices phase 1 selftest: activityBucket + experiment recast (pure, no network).
import assert from "node:assert/strict";
import { activityBucket, experimentOccupancy, experimentTitle, experimentSummary, filterByBucket, BUCKETS } from "../../js/admin/brain/activityBucket.js";
import { activityBucket as reExported, describe } from "../../js/admin/brain/activityCopy.js";

let pass = 0, fail = 0;
function check(name, fn) {
  try { fn(); pass++; console.log("ok   " + name); } catch (e) { fail++; console.log("FAIL " + name + " :: " + e.message); }
}
const P = (o) => ({ kind: "proposal", status: "proposed", is_test: false, ...o });

const exp = P({ lever: "title", sku: "KK-0059", title_raw: "Experiment title on KK-0059: title: Heart Carabiner Keychain Silver Zinc Alloy" });
const expPrice = P({ lever: "price", sku: "KK-0059", title_raw: "Experiment price on KK-0059: ebay_price: $14.99 -> $14.25" });

check("buckets list", () => assert.deepEqual(BUCKETS, ["needs_me", "happened", "blocked", "notes"]));
check("KK-0059 experiment title -> happened", () => assert.equal(activityBucket(exp), "happened"));
check("KK-0059 experiment occupancy parsed", () => assert.deepEqual(experimentOccupancy(exp).sku, "KK-0059"));
check("experiment title reads as happened event", () => {
  const t = experimentTitle(exp);
  assert.equal(t, "Started a title experiment on KK-0059");
  assert.ok(!/suggest|nothing to approve/i.test(t));
});
check("experiment price summary shows before → after, no suggestion copy", () => {
  const s = experimentSummary(expPrice);
  assert.ok(s.includes("$14.99 → $14.25"), s);
  assert.ok(!/suggest|nothing to approve|info only/i.test(s), s);
});
check("describe() recasts experiment row title + bucket", () => {
  const d = describe(exp);
  assert.equal(d.title, "Started a title experiment on KK-0059");
  assert.equal(d.bucket, "happened");
  assert.ok(!/suggest/i.test(d.title + d.summary));
});
const expOffer = P({ lever: "ship_offer", sku: "KK-0067B", title_raw: "Experiment ship_offer on KK-0067B: ebay_best_offer: offers off -> offers on, accept $20.69, decline $14.99" });
check("KK-0067B ship_offer experiment -> happened, Best Offer wording", () => {
  const d = describe(expOffer);
  assert.equal(d.bucket, "happened");
  assert.equal(d.title, "Started a Best Offer experiment on KK-0067B");
  assert.ok(d.summary.includes("offers off → offers on, accept $20.69, decline $14.99"), d.summary);
  assert.ok(!/suggest|ship offer|ebay_best_offer/i.test(d.title + d.summary), d.title + " | " + d.summary);
});
check("bundle experiment -> happened", () => assert.equal(activityBucket(P({ lever: "bundle", sku: "KK-0008", title_raw: "Experiment bundle on KK-0008: charms buy-2 percent 10 -> 15" })), "happened"));
check("KK_0066 underscore sku normalizes", () => assert.equal(experimentOccupancy(P({ lever: "price", title_raw: "Experiment price on KK_0066: ebay_price: $12.99 -> $12.35" })).sku, "KK-0066"));
check("visibility hint -> notes", () => assert.equal(activityBucket(P({ lever: "visibility_hint", sku: "KK-0071", title_raw: "Hint for plan 51: photo on KK-0071" })), "notes"));
check("bundle hold (new_bundle fix the missing piece) -> blocked", () => assert.equal(activityBucket(P({ lever: "new_bundle", sku: "KK-0013", title_raw: "Fix the missing piece (real photos, stock, category, weight or price) …" })), "blocked"));
check("bundle hold via before_data kind -> blocked", () => assert.equal(activityBucket(P({ lever: "bundle", before_data: { kind: "bundle_listing_hold", reason: "no_stock" } })), "blocked"));
check("listing-create hold (relaunch) -> blocked", () => assert.equal(activityBucket(P({ lever: "relaunch", sku: "KK-0009", title_raw: "Fix the product (cost, weight, photo, specifics or name), or leave it off" })), "blocked"));
check("fire-sale candidate -> notes (fire sale is auto)", () => assert.equal(activityBucket(P({ lever: "price", sku: "KK-0046", title_raw: "Fire-sale candidate: KK-0046 Heart Clasp Hook" })), "notes"));
check("fire sale act -> happened", () => assert.equal(activityBucket({ kind: "write", status: "applied", action_type: "site_fire_sale" }), "happened"));
check("under-$2 shop-wide note -> notes", () => assert.equal(activityBucket(P({ lever: "price", title_raw: "3 eBay order(s) under ~$2 net profit (14d, finance complete)" })), "notes"));
check("under-$2 per-SKU proposal -> needs_me", () => assert.equal(activityBucket(P({ lever: "price", sku: "KK-0020", title_raw: "KK-0020 nets under ~$2 per sale", before_data: { kind: "under_2_sku", profit_cents: 140 } })), "needs_me"));
check("under-$2 per-SKU by title+sku -> needs_me", () => assert.equal(activityBucket(P({ lever: "price", sku: "KK-0020", title_raw: "KK-0020 under $2 profit: raise price or cut ads" })), "needs_me"));
check("season tilt -> needs_me; calendar save -> happened", () => {
  assert.equal(activityBucket(P({ lever: "season", title_raw: "Season tilt: Christmas titles and bundles" })), "needs_me");
  assert.equal(activityBucket(P({ lever: "season", title_raw: "Season calendar save: christmas" })), "happened");
});
check("restock nothing fillable -> happened; unreceived -> needs_me", () => {
  assert.equal(activityBucket(P({ lever: "restock_parcel", title_raw: "Restock parcel: nothing fillable" })), "happened");
  assert.equal(activityBucket(P({ lever: "restock_parcel", title_raw: "Approved over 2d ago but stock not received in admin (187d)." })), "needs_me");
});
check("relist quiet note -> happened; propose_end -> needs_me", () => {
  assert.equal(activityBucket(P({ lever: "relist", title_raw: "No eBay sales in 30d (active)" })), "happened");
  assert.equal(activityBucket(P({ lever: "propose_end", sku: "KK-0030" })), "needs_me");
});
check("coupon counts / multi-buy rate / qty mismatch / ads-at-0 notes", () => {
  assert.equal(activityBucket(P({ lever: "promo", title_raw: "Site coupons: 780 active, 5 near usage limit" })), "notes");
  assert.equal(activityBucket(P({ lever: "promo", title_raw: "Multi-buy rate low last 30d (0%)" })), "notes");
  assert.equal(activityBucket(P({ lever: "qty", title_raw: "eBay qty above sellable qty" })), "notes");
  assert.equal(activityBucket(P({ lever: "ads", title_raw: "Promoted while sellable qty is 0" })), "notes");
});
check("advisor digest -> notes; per-item -> needs_me", () => {
  assert.equal(activityBucket(P({ lever: "advisor", title_raw: "Weekly advisor digest for week of 2026-12-06: 7 suggestions" })), "notes");
  assert.equal(activityBucket(P({ lever: "advisor", before_data: { item_key: "advisor:2026-12-06:3" } })), "needs_me");
});
check("health -> notes; decided proposal -> happened; writes/approvals -> happened", () => {
  assert.equal(activityBucket(P({ lever: "health" })), "notes");
  assert.equal(activityBucket(P({ lever: "price", status: "dismissed" })), "happened");
  assert.equal(activityBucket({ kind: "write", status: "applied", action_type: "ebay_qty_lower_auto" }), "happened");
  assert.equal(activityBucket({ kind: "approval", status: "approved" }), "happened");
});
check("unknown proposed suggestion defaults to needs_me (lock 3)", () => assert.equal(activityBucket(P({ lever: "bundle", title_raw: "Try a 2-pack" })), "needs_me"));
check("filterByBucket", () => assert.equal(filterByBucket([exp, P({ lever: "health" })], "notes").length, 1));
check("activityCopy re-exports activityBucket", () => assert.equal(reExported, activityBucket));

check("multiline description and category experiments -> happened", () => {
  assert.equal(activityBucket(P({ lever: "title", sku: "KK-0043", title_raw: "Experiment title on KK-0043: description: <h2>Floral</h2>\n<h3>Features</h3>" })), "happened");
  assert.equal(activityBucket(P({ lever: "category", sku: "KK-0029", title_raw: "Experiment category on KK-0029: 3003 -> 169291" })), "happened");
});
console.log(`\n63-activity-choices selftest: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
