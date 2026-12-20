#!/usr/bin/env node
import assert from "node:assert/strict";
import {
  SHOT_TYPES,
  productTypeForCategory,
  requiredShotsFor,
  computeCoverage,
  checkUsedRealOnly,
  insertPositionForShot,
  buildAfterUrls,
  shouldCloseNeedsImage,
  rankNeedsImageCandidates,
} from "../../supabase/functions/_shared/photoCoverageCore.ts";

let pass = 0;
function test(name, fn) {
  fn();
  pass++;
}

test("13 shot types", () => assert.equal(SHOT_TYPES.length, 13));

test("category -> product type mapping + fallback", () => {
  assert.equal(productTypeForCategory("45237"), "charms_keychains");
  assert.equal(productTypeForCategory("45230"), "hats_headwear");
  assert.equal(productTypeForCategory("169291"), "bags_belts");
  assert.equal(productTypeForCategory("155101"), "jewelry_pins");
  assert.equal(productTypeForCategory("175662"), "coins_collectibles");
  assert.equal(productTypeForCategory("230"), "plush_novelty");
  assert.equal(productTypeForCategory("999999"), "general");
});

test("full coverage score = 1 and closes item", () => {
  const req = requiredShotsFor("charms_keychains", "NEW");
  const urls = req.map((s) => `https://cdn.test/${s}.jpg`);
  const labels = req.map((s, i) => ({ live_url: urls[i], shot_type: s }));
  const cov = computeCoverage({ product_id: "p1", category_id: "45237", condition: "NEW", live_urls: urls, labels });
  assert.equal(cov.required, 7);
  assert.equal(cov.present, 7);
  assert.equal(cov.missing.length, 0);
  assert.equal(cov.score, 1);
  assert.equal(cov.free_slots, 17);
  assert.equal(shouldCloseNeedsImage(cov), true);
});

test("gap + unlabeled photo", () => {
  const cov = computeCoverage({
    product_id: "p2",
    category_id: "45237",
    condition: "NEW",
    live_urls: ["https://cdn.test/1.jpg", "https://cdn.test/2.jpg"],
    labels: [{ live_url: "https://cdn.test/1.jpg", shot_type: "main" }],
  });
  assert.equal(cov.present, 1);
  assert.equal(cov.unlabeled, 1);
  assert.equal(cov.missing.length, 6);
  assert.equal(shouldCloseNeedsImage(cov), false);
});

test("not_applicable override reduces denominator and closes when all missing overridden", () => {
  const req = requiredShotsFor("general", "NEW");
  const cov = computeCoverage({
    product_id: "p3",
    category_id: "999",
    condition: "NEW",
    live_urls: ["https://cdn.test/m.jpg"],
    labels: [{ live_url: "https://cdn.test/m.jpg", shot_type: "main" }],
    overrides: req.filter((s) => s !== "main").map((s) => ({ shot_type: s, not_applicable: true })),
  });
  assert.equal(cov.required, 1);
  assert.equal(cov.present, 1);
  assert.equal(cov.score, 1);
  assert.equal(shouldCloseNeedsImage(cov), true);
});

test("used item refuses generated main and condition, allows generated back", () => {
  assert.equal(checkUsedRealOnly("USED_EXCELLENT", "main", "generated").ok, false);
  assert.equal(checkUsedRealOnly("OPEN_BOX", "condition", "generated").ok, false);
  assert.equal(checkUsedRealOnly("USED_EXCELLENT", "main", "real").ok, true);
  assert.equal(checkUsedRealOnly("USED_EXCELLENT", "back", "generated").ok, true);
  assert.equal(checkUsedRealOnly("NEW", "main", "generated").ok, true);
  assert.ok(requiredShotsFor("charms_keychains", "USED_EXCELLENT").includes("condition"));
});

test("placement after main by shot order (main never moves)", () => {
  const live = ["https://cdn.test/main.jpg", "https://cdn.test/detail.jpg", "https://cdn.test/lifestyle.jpg"];
  const map = {
    "https://cdn.test/main.jpg": "main",
    "https://cdn.test/detail.jpg": "detail_primary",
    "https://cdn.test/lifestyle.jpg": "lifestyle",
  };
  assert.equal(insertPositionForShot(live, map, "back"), 1);
  assert.equal(insertPositionForShot(live, map, "scale"), 2);
  const after = buildAfterUrls(live, map, "https://cdn.test/back.jpg", "back");
  assert.deepEqual(after, [
    "https://cdn.test/main.jpg",
    "https://cdn.test/back.jpg",
    "https://cdn.test/detail.jpg",
    "https://cdn.test/lifestyle.jpg",
  ]);
});

test("ranking by 30d impressions then gap, cap 5, skips frozen/DNL/snoozed", () => {
  const mk = (sku, imp, missCount, extra = {}) => ({
    product_id: sku,
    sku,
    impressions_30d: imp,
    coverage: {
      product_id: sku, product_type: "general", live_count: 1, slot_max: 24, free_slots: 23,
      required: 5, present: 5 - missCount, missing: ["angle_3_4", "back", "detail_primary", "included_items"].slice(0, missCount),
      present_shots: ["main"], not_applicable_shots: [], unlabeled: 0, score: 0.2, queued: 0,
    },
    ...extra,
  });
  const ranked = rankNeedsImageCandidates([
    mk("KK-0067", 9999, 4), // frozen coin -> skipped
    mk("KK-0005", 8000, 4, { ebay_do_not_list: true }), // DNL -> skipped
    mk("KK-SNOOZE", 7000, 4, { snoozed: true }), // snoozed -> skipped
    mk("KK-A", 1000, 2),
    mk("KK-B", 1000, 4), // tie on imp, bigger gap wins
    mk("KK-C", 3000, 1),
    mk("KK-D", 500, 3),
    mk("KK-E", 400, 3),
    mk("KK-F", 300, 3),
  ]);
  assert.equal(ranked.length, 5);
  assert.deepEqual(ranked.map((r) => r.sku), ["KK-C", "KK-B", "KK-A", "KK-D", "KK-E"]);
});

console.log(`68-photo-coverage-selftest: ${pass}/${pass} passed`);
