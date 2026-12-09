#!/usr/bin/env node
// KK Brain listing acts -- listing guard self-test (brain/14-listing-acts phase 4).
// Run: node scripts/brain/14-listing-acts-p4-selftest.mjs   (Node 24+ runs the .ts directly)
// No network, no DB, no secrets. Prints one line per check; exits 1 on any failure.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  LISTING_LEVERS,
  FORBIDDEN_EBAY_ACTIONS,
  findDenyPhrase,
  checkDenyWording,
  checkLever,
  checkEbayAction,
  checkDoNotList,
  checkNotGrouped,
  guardListingAct,
  loadListingGuardRow,
} from "../../supabase/functions/_shared/brainListingGuard.ts";

const SRC_PATH = new URL("../../supabase/functions/_shared/brainListingGuard.ts", import.meta.url);
let failed = 0;
async function check(name, fn) {
  try {
    await fn();
    console.log("ok   " + name);
  } catch (e) {
    failed++;
    console.log("FAIL " + name + ": " + (e && e.message ? e.message : e));
  }
}
const clear = { row: { id: "p1", code: "KK-0067", ebay_do_not_list: false, ebay_item_group_key: null } };

await check("source: no Deno / https / node: imports, no eBay client, no fail-open helper", () => {
  const src = readFileSync(SRC_PATH, "utf8");
  assert.ok(!/\bDeno\./.test(src), "Deno usage");
  assert.ok(!/from\s+["']https?:/.test(src), "URL import");
  assert.ok(!/from\s+["']node:/.test(src) && !/import\(\s*["']node:/.test(src), "node: import");
  assert.ok(!/^\s*import\s/m.test(src), "any import");
  assert.ok(!/\bfetch\s*\(/.test(src), "fetch call");
  assert.ok(!/ebay-manage-listing|api\.ebay\.com/.test(src), "eBay client");
  assert.ok(!/import[^;]*loadEbayDoNotListProductIds/.test(src), "fail-open helper import");
});

await check("levers are exactly the three text levers", () => {
  assert.deepEqual([...LISTING_LEVERS], ["ebay_title", "ebay_description", "ebay_aspects"]);
});

await check("do-not-list: only === false passes", () => {
  assert.equal(checkDoNotList(clear).ok, true);
  assert.equal(checkDoNotList({ row: { ...clear.row, ebay_do_not_list: true } }).ok, false);
  assert.equal(checkDoNotList({ row: { ...clear.row, ebay_do_not_list: null } }).ok, false);
  assert.equal(checkDoNotList({ row: { id: "p1", code: "KK-0067" } }).ok, false);
  assert.equal(checkDoNotList({ row: { ...clear.row, ebay_do_not_list: "false" } }).ok, false);
  assert.equal(checkDoNotList({ row: { ...clear.row, ebay_do_not_list: 0 } }).ok, false);
});

await check("do-not-list: lookup error / missing row refuses (empty-on-error is not clearance)", () => {
  const r1 = checkDoNotList({ row: clear.row, error: { message: "boom" } });
  assert.equal(r1.ok, false); assert.equal(r1.reason, "do_not_list_lookup_error");
  assert.equal(checkDoNotList({ row: null }).ok, false);
  assert.equal(checkDoNotList(null).ok, false);
  assert.equal(checkDoNotList(undefined).ok, false);
});

await check("do-not-list codes refuse even if flag reads false", () => {
  for (const code of ["KK-0025", "KK-0034", "KK-0034B", "KK-0054", "KK-0033", "kk-0033"]) {
    assert.equal(checkDoNotList({ row: { ...clear.row, code } }).ok, false, code);
  }
  assert.equal(checkDoNotList({ row: { ...clear.row, code: "KK-0069" } }).ok, true);
});

await check("variation group refuses", () => {
  assert.equal(checkNotGrouped({ ...clear.row, ebay_item_group_key: "GRP1" }).ok, false);
  assert.equal(checkNotGrouped(clear.row).ok, true);
  assert.equal(checkNotGrouped(null).ok, false);
});

await check("lever: exactly one allowed lever", () => {
  for (const l of LISTING_LEVERS) assert.equal(checkLever(l).ok, true, l);
  assert.equal(checkLever(["ebay_title"]).ok, true);
  assert.equal(checkLever(["ebay_title", "ebay_description"]).ok, false);
  assert.equal(checkLever([]).ok, false);
  for (const bad of ["", null, undefined, "price", "ebay_images", "imageUrls", "title", 5]) {
    assert.equal(checkLever(bad).ok, false, String(bad));
  }
});

await check("eBay actions: end/delete/group refused; only get_item/update_item allowed", () => {
  for (const a of ["withdraw", "delete_item", "delete_offer", "delete_item_group", "withdraw_group", "update_item_group"]) {
    const r = checkEbayAction(a);
    assert.equal(r.ok, false, a); assert.match(r.reason, /forbidden/);
  }
  for (const a of FORBIDDEN_EBAY_ACTIONS) assert.equal(checkEbayAction(a).ok, false, a);
  assert.equal(checkEbayAction("update_item").ok, true);
  assert.equal(checkEbayAction("get_item").ok, true);
  assert.equal(checkEbayAction("publish").ok, false);
  assert.equal(checkEbayAction("").ok, false);
});

await check("deny-list wording from DO-NOT-LIST.md", () => {
  assert.equal(findDenyPhrase("Heads I Get Tail... Silver coin"), "heads i get tail");
  assert.equal(findDenyPhrase("HEADS-I-GET-TAILS novelty"), "heads i get tail");
  assert.equal(findDenyPhrase("Trader Joe\u2019s Mini Pastel Canvas Bag"), "trader joe");
  assert.equal(findDenyPhrase("TraderJoes tote"), "trader joe");
  assert.equal(findDenyPhrase("Koi fish novelty coin"), null);
  assert.equal(checkDenyWording({ Brand: "Trader Joe's" }).ok, false);
  assert.equal(checkDenyWording(["ok", "heads i get tail"]).ok, false);
  assert.equal(checkDenyWording("Elephant lucky coin").ok, true);
  assert.equal(checkDenyWording(null).ok, true);
});

await check("guardListingAct: happy path and first refusal wins", () => {
  assert.deepEqual(guardListingAct({ lookup: clear, lever: "ebay_title", value: "Lucky Elephant Coin" }), { ok: true });
  assert.equal(guardListingAct({ lookup: { row: null, error: "x" }, lever: "ebay_title" }).reason, "do_not_list_lookup_error");
  assert.equal(guardListingAct({ lookup: clear, lever: "ebay_title", ebayAction: "withdraw" }).ok, false);
  assert.equal(guardListingAct({ lookup: clear, lever: "ebay_title", value: "Trader Joe's bag" }).ok, false);
  assert.equal(guardListingAct({ lookup: clear, lever: ["ebay_title", "ebay_aspects"] }).ok, false);
  assert.equal(guardListingAct(null).ok, false);
});

function fakeClient(result, { throws = false } = {}) {
  return {
    from(t) { assert.equal(t, "products"); return this; },
    select() { return this; },
    eq() { return this; },
    async maybeSingle() { if (throws) throw new Error("network"); return result; },
  };
}

await check("loadListingGuardRow: errors become refusals", async () => {
  const good = await loadListingGuardRow(fakeClient({ data: clear.row, error: null }), "p1");
  assert.equal(checkDoNotList(good).ok, true);
  const err = await loadListingGuardRow(fakeClient({ data: null, error: { message: "denied" } }), "p1");
  assert.equal(checkDoNotList(err).ok, false);
  const thrown = await loadListingGuardRow(fakeClient(null, { throws: true }), "p1");
  assert.equal(checkDoNotList(thrown).ok, false);
  const none = await loadListingGuardRow(fakeClient({ data: null, error: null }), "p1");
  assert.equal(checkDoNotList(none).reason, "product_not_found");
  const noId = await loadListingGuardRow(fakeClient({ data: clear.row, error: null }), "");
  assert.equal(checkDoNotList(noId).ok, false);
});

if (failed) { console.log("\n" + failed + " check(s) FAILED"); process.exit(1); }
console.log("\nall listing-guard checks passed");
