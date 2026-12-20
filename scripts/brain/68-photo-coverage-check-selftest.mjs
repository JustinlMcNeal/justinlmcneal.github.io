#!/usr/bin/env node
import assert from "node:assert/strict";
import { runPhotoCoverageCheck } from "../../supabase/functions/_shared/photoCoverageLoad.ts";

// Minimal in-memory Supabase query mock
function makeMockService(state) {
  const writes = { coverage: [], decisions_inserted: [], decisions_updated: [] };
  function builder(table) {
    const filters = [];
    const chain = {
      select() { return chain; },
      eq(col, val) { filters.push((r) => r[col] === val); return chain; },
      in(col, vals) { filters.push((r) => vals.includes(r[col])); return chain; },
      gte(col, val) { filters.push((r) => String(r[col]) >= String(val)); return chain; },
      gt(col, val) { filters.push((r) => String(r[col]) > String(val)); return chain; },
      then(resolve) {
        const rows = (state[table] || []).filter((r) => filters.every((f) => f(r)));
        resolve({ data: rows, error: null });
      },
      upsert(rows) {
        if (table === "brain_photo_coverage") writes.coverage.push(...(Array.isArray(rows) ? rows : [rows]));
        if (table === "brain_decisions") writes.decisions_inserted.push(...(Array.isArray(rows) ? rows : [rows]));
        return Promise.resolve({ data: rows, error: null });
      },
          insert(row) {
        if (table === "brain_decisions") writes.decisions_inserted.push(row);
        return Promise.resolve({ data: row, error: null });
      },
      update(patch) {
        return {
          eq(col, val) {
            if (table === "brain_decisions") writes.decisions_updated.push({ col, val, patch });
            return Promise.resolve({ data: null, error: null });
          },
        };
      },
    };
    return chain;
  }
  return { service: { from: builder }, writes };
}

const state = {
  products: [
    { id: "p-1", code: "KK_0066", name: "8-Ball Keychain", ebay_sku: "KK_0066", ebay_listing_id: "L1", ebay_item_group_key: null, ebay_category_id: "45237", ebay_do_not_list: false, site_only_backorder: false, ebay_status: "active" },
    { id: "p-2", code: "KK-0067", name: "Frozen Coin", ebay_sku: "KK-0067", ebay_listing_id: "L2", ebay_item_group_key: null, ebay_category_id: "175662", ebay_do_not_list: false, site_only_backorder: false, ebay_status: "active" },
    { id: "p-3", code: "KK-0070", name: "Knit Balaclava", ebay_sku: null, ebay_listing_id: "L3", ebay_item_group_key: "KK-0070-GROUP", ebay_category_id: "45230", ebay_do_not_list: false, site_only_backorder: false, ebay_status: "active" },
  ],
  brain_photo_labels: [
    { product_id: "p-1", live_url: "https://cdn.test/k1.jpg", shot_type: "main", origin: "real", confirmed_at: "2026-12-20T00:00:00Z", queued_for_add: false },
  ],
  brain_photo_shot_overrides: [],
  brain_ebay_listing_traffic: [
    { listing_id: "L1", impressions: 3500, metric_date: "2026-12-19" },
    { listing_id: "L2", impressions: 9000, metric_date: "2026-12-19" },
    { listing_id: "L3", impressions: 3600, metric_date: "2026-12-19" },
  ],
  brain_choice_snoozes: [],
  brain_decisions: [],
};

const callManageListing = async (b) => {
  if (b.action === "get_item_group") return { itemGroup: { title: "Knit Balaclava", imageUrls: ["https://cdn.test/b1.jpg"], variantSKUs: ["KK-0070-BLK"] } };
  if (b.sku === "KK_0066") return { item: { condition: "NEW", product: { title: "8-Ball Keychain", imageUrls: ["https://cdn.test/k1.jpg"], aspects: { Color: ["Black"] } } } };
  return { item: { condition: "NEW", product: { title: b.sku, imageUrls: ["https://cdn.test/c1.jpg"] } } };
};

// Dry run writes nothing
const dry = makeMockService(state);
const rDry = await runPhotoCoverageCheck(dry.service, { dryRun: true, checkedOn: "2026-12-20" }, { callManageListing });
assert.equal(rDry.http, 200);
assert.equal(rDry.body.checked_listings, 3);
assert.equal(rDry.body.needs_image_count, 2); // Frozen KK-0067 skipped!
assert.equal(rDry.body.needs_image_items[0].sku, "KK-0070"); // 3600 > 3500
assert.equal(dry.writes.coverage.length, 0);
assert.equal(dry.writes.decisions_inserted.length, 0);

// Live run writes 3 coverage rows + 2 Needs image decisions (no eBay write)
const live = makeMockService(state);
const rLive = await runPhotoCoverageCheck(live.service, { dryRun: false, checkedOn: "2026-12-20" }, { callManageListing });
assert.equal(rLive.http, 200);
assert.equal(live.writes.coverage.length, 3);
assert.equal(live.writes.decisions_inserted.length, 2);
assert.equal(live.writes.decisions_inserted[0].dedupe_key, "photo-coverage:p-3");

console.log("68-photo-coverage-check-selftest: 2/2 passed");
