#!/usr/bin/env node
// Selftest for brain/71-ebay-market-comps phase 5 (marketCompsMode.ts).
// Pure fake deps: zero network calls, zero live DB calls, zero eBay/provider writes.
// Run: node scripts/brain/71-market-comps-mode-selftest.mjs

import assert from "node:assert/strict";
import { runMarketComps } from "../../supabase/functions/_shared/marketCompsMode.ts";

let passed = 0;
async function test(name, fn) {
  await fn();
  passed++;
  console.log("PASS:", name);
}

/** Minimal fake Supabase client supporting select/eq/in/order/maybeSingle + insert/upsert tracking. */
function makeFakeService(tables) {
  const writes = [];
  const data = structuredClone(tables);

  function from(table) {
    const state = { filters: [], orderBy: null };
    const q = {
      select() { return q; },
      eq(col, val) { state.filters.push((r) => r[col] === val); return q; },
      in(col, vals) { const s = new Set(vals); state.filters.push((r) => s.has(r[col])); return q; },
      order(col, opts) { state.orderBy = { col, asc: opts?.ascending !== false }; return q; },
      maybeSingle() {
        const rows = execSelect();
        return Promise.resolve({ data: rows[0] ?? null, error: null });
      },
      then(resolve, reject) {
        return Promise.resolve({ data: execSelect(), error: null }).then(resolve, reject);
      },
      insert(row) {
        const arr = Array.isArray(row) ? row : [row];
        writes.push({ op: "insert", table, rows: arr });
        data[table] = [...(data[table] ?? []), ...arr];
        return Promise.resolve({ data: arr, error: null });
      },
      upsert(row, opts) {
        const arr = Array.isArray(row) ? row : [row];
        writes.push({ op: "upsert", table, rows: arr, opts });
        data[table] = [...(data[table] ?? []), ...arr];
        return Promise.resolve({ data: arr, error: null });
      },
    };
    function execSelect() {
      let rows = [...(data[table] ?? [])];
      for (const f of state.filters) rows = rows.filter(f);
      if (state.orderBy) {
        const { col, asc } = state.orderBy;
        rows.sort((a, b) => {
          const av = String(a[col] ?? "");
          const bv = String(b[col] ?? "");
          return asc ? av.localeCompare(bv) : bv.localeCompare(av);
        });
      }
      return rows;
    }
    return q;
  }

  return { from, writes, data };
}

function makeBrowsePayload(titleBase = "Gold Cross Pendant Necklace") {
  const items = [];
  // 8 clean comps (rank 1..8) with free ship, photos, TRP
  for (let i = 0; i < 8; i++) {
    items.push({
      itemId: "v1|" + (1000 + i) + "|0",
      title: i < 5 ? titleBase + " Stainless Chain" : titleBase + " Gift Box",
      price: { value: String(12 + i), currency: "USD" },
      shippingOptions: [{ shippingCost: { value: i % 2 === 0 ? "0.00" : "3.99", currency: "USD" } }],
      seller: { username: "comp_seller_" + i },
      image: { imageUrl: "https://img/main.jpg" },
      additionalImages: [{ imageUrl: "https://img/2.jpg" }, { imageUrl: "https://img/3.jpg" }],
      topRatedBuyingExperience: i < 4,
    });
  }
  // 1 own-seller item (must be excluded)
  items.push({
    itemId: "v1|2001|0",
    title: titleBase + " Own",
    price: { value: "15.00", currency: "USD" },
    shippingOptions: [{ shippingCost: { value: "0.00", currency: "USD" } }],
    seller: { username: "karrykrazee" },
    image: { imageUrl: "https://img/own.jpg" },
  });
  // 2 junk items (lot + for parts; must be excluded and counted in junk_excluded_count)
  items.push({
    itemId: "v1|3001|0",
    title: "Lot of 10 " + titleBase + " Wholesale",
    price: { value: "45.00", currency: "USD" },
    shippingOptions: [{ shippingCost: { value: "0.00", currency: "USD" } }],
    seller: { username: "junk_seller_1" },
  });
  items.push({
    itemId: "v1|3002|0",
    title: titleBase + " Broken For Parts",
    price: { value: "4.00", currency: "USD" },
    shippingOptions: [{ shippingCost: { value: "0.00", currency: "USD" } }],
    seller: { username: "junk_seller_2" },
  });
  return { total: 420, itemSummaries: items };
}

function makeBaseTables(overrides = {}) {
  return {
    brain_market_comps_config: [{
      id: 1,
      browse_daily_cap: 40,
      sold_monthly_cap: 80,
      cache_days: 30,
      thin_market_min: 5,
      top10_min_rows: 5,
      top10_phrase_min_titles: 3,
      ebay_seller_username: "karrykrazee",
      default_condition: "NEW",
      our_free_shipping: true,
      ...(overrides.config ?? {}),
    }],
    products: overrides.products ?? [
      // Two siblings in same family (different colors -> must normalize to ONE sold query_key)
      { id: "p1", code: "KK-0010", name: "Black Beaded Bracelet Charm", ebay_listing_id: "111001", ebay_status: "active", is_active: true, ebay_category_id: "155101", ebay_price_cents: 1699, ebay_do_not_list: false, site_only_backorder: false },
      { id: "p2", code: "KK-0011", name: "Pink Beaded Bracelet Charm", ebay_listing_id: "111002", ebay_status: "active", is_active: true, ebay_category_id: "155101", ebay_price_cents: 1699, ebay_do_not_list: false, site_only_backorder: false },
      // Distinct product
      { id: "p3", code: "KK-0020", name: "Gold Cross Pendant Necklace", ebay_listing_id: "111003", ebay_status: "active", is_active: true, ebay_category_id: "155102", ebay_price_cents: 1999, ebay_do_not_list: false, site_only_backorder: false },
      // Blocked: do-not-list, backorder, frozen coin
      { id: "p4", code: "KK-0099", name: "Do Not List Item", ebay_listing_id: "111004", ebay_status: "active", is_active: true, ebay_category_id: "155102", ebay_price_cents: 1200, ebay_do_not_list: true, site_only_backorder: false },
      { id: "p5", code: "KK-0098", name: "Backorder Item", ebay_listing_id: "111005", ebay_status: "active", is_active: true, ebay_category_id: "155102", ebay_price_cents: 1200, ebay_do_not_list: false, site_only_backorder: true },
      { id: "p6", code: "KK-0067", name: "Frozen Coin Item", ebay_listing_id: "111006", ebay_status: "active", is_active: true, ebay_category_id: "155102", ebay_price_cents: 1200, ebay_do_not_list: false, site_only_backorder: false },
    ],
    brain_family_members: overrides.family ?? [
      { sku: "KK-0010", family_key: "beaded_bracelet", is_pack: false },
      { sku: "KK-0011", family_key: "beaded_bracelet", is_pack: false },
      { sku: "KK-0020", family_key: "cross_pendant", is_pack: false },
    ],
    brain_photo_coverage: overrides.photos ?? [
      { product_id: "p1", live_count: 5, checked_on: "2026-12-21" },
      { product_id: "p2", live_count: 4, checked_on: "2026-12-21" },
      { product_id: "p3", live_count: 6, checked_on: "2026-12-21" },
    ],
    brain_listing_diagnoses: overrides.diagnoses ?? [
      { sku: "KK-0010", cause: "low_conversion", lever: "price", reviewed_lever: null, diag_date: "2026-12-21" },
      { sku: "KK-0011", cause: "healthy", lever: null, reviewed_lever: null, diag_date: "2026-12-21" },
      { sku: "KK-0020", cause: "low_ctr", lever: "best_offer", reviewed_lever: null, diag_date: "2026-12-21" },
    ],
    brain_market_active_snapshots: overrides.snapshots ?? [],
    brain_market_sold_cache: overrides.soldCache ?? [],
    brain_market_provider_calls: overrides.ledger ?? [],
  };
}

const NOW = new Date("2026-12-21T15:00:00Z");

await test("1. dry_run writes nothing, makes 0 third-party calls, dedupes two siblings into one sold query_key, excludes blocked SKUs", async () => {
  const sb = makeFakeService(makeBaseTables());
  let fetchCalls = 0;
  const res = await runMarketComps(sb, {
    dryRun: true,
    apiBase: "https://api.ebay.com",
    getAppToken: async () => { throw new Error("must_not_call_token_on_dry_run"); },
    fetchFn: async () => { fetchCalls++; throw new Error("must_not_fetch_on_dry_run"); },
    providerKeys: { compsniper: "test-cs-key-1234" },
    now: NOW,
  });
  assert.equal(res.http, 200);
  assert.equal(res.body.ok, true);
  assert.equal(sb.writes.length, 0);
  assert.equal(fetchCalls, 0);
  assert.equal(res.body.snapshots_written, 0);
  assert.equal(res.body.sold_written, 0);
  assert.equal(res.body.browse_called, 0);
  assert.equal(res.body.sold_called, 0);

  // Blocked SKUs never searched
  const blockedSkus = res.body.skipped_blocked.map((b) => b.sku).sort();
  assert.deepEqual(blockedSkus, ["KK-0067", "KK-0098", "KK-0099"]);
  assert.equal(res.body.planned_searches.length, 3);
  for (const s of res.body.planned_searches) {
    assert.ok(!blockedSkus.includes(s.sku));
    assert.equal(s.filters.itemLocationCountry, "US");
    assert.equal(s.filters.buyingOptions, "FIXED_PRICE");
    assert.equal(s.filters.conditions, "NEW");
    assert.equal(s.filters.excludeSellers, "server+client");
  }

  // Two siblings (KK-0010, KK-0011) collapse into ONE sold lookup with priority 1 (best of siblings)
  assert.equal(res.body.planned_sold_lookups.length, 2);
  const sib = res.body.planned_sold_lookups.find((l) => l.family_key === "beaded_bracelet");
  assert.ok(sib, "sibling sold lookup should exist");
  assert.deepEqual(sib.skus.sort(), ["KK-0010", "KK-0011"]);
  assert.equal(sib.priority, 1);
  assert.equal(sib.decision, "call:compsniper");
});

await test("2. live run writes snapshot rows with top10_median_landed_cents, teardown, top10_mobile_phrases, junk_excluded_count", async () => {
  const sb = makeFakeService(makeBaseTables());
  const urls = [];
  const res = await runMarketComps(sb, {
    dryRun: false,
    apiBase: "https://api.ebay.com",
    getAppToken: async () => "fake-app-token",
    fetchFn: async (url) => {
      urls.push(url);
      if (url.includes("api.ebay.com")) {
        return { ok: true, status: 200, text: async () => JSON.stringify(makeBrowsePayload()) };
      }
      if (url.includes("compsniper")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            items: [
              { price: 14.0, shipping: 0, best_offer: true },
              { price: 15.0, shipping: 0, best_offer: false },
              { price: 16.0, shipping: 2.0, best_offer: false },
            ],
          }),
        };
      }
      throw new Error("unexpected url: " + url);
    },
    providerKeys: { compsniper: "test-cs-key-1234" },
    now: NOW,
  });
  assert.equal(res.http, 200);
  assert.equal(res.body.ok, true);
  assert.equal(res.body.browse_called, 3);
  assert.equal(res.body.snapshots_written, 3);
  // Two siblings -> only 2 sold calls total (not 3)
  assert.equal(res.body.sold_called, 2);
  assert.equal(res.body.sold_written, 2);

  // Verify Browse URL includes phase 1 filters
  const u0 = decodeURIComponent(urls[0]);
  assert.ok(u0.includes("itemLocationCountry:US"));
  assert.ok(u0.includes("buyingOptions:{FIXED_PRICE}"));
  assert.ok(u0.includes("conditions:{NEW}"));
  assert.ok(u0.includes("excludeSellers:{karrykrazee}"));
  assert.ok(u0.includes("category_ids=155101"));

  const snapWrites = sb.writes.filter((w) => w.table === "brain_market_active_snapshots");
  assert.equal(snapWrites.length, 3);
  const snap = snapWrites[0].rows[0];
  assert.equal(snap.top10_n, 8);
  assert.ok(typeof snap.top10_median_landed_cents === "number" && snap.top10_median_landed_cents > 0);
  assert.equal(snap.junk_excluded_count, 2);
  assert.equal(snap.active_count, 8);
  assert.ok(snap.teardown && snap.teardown.top10_n === 8);
  assert.ok(snap.teardown.top10_avg_photo_count === 3);
  assert.ok(Array.isArray(snap.top10_mobile_phrases) && snap.top10_mobile_phrases.length > 0);
});

await test("3. browse_daily_cap and sold_monthly_cap stop their loops", async () => {
  const sb = makeFakeService(makeBaseTables({
    config: { browse_daily_cap: 1, sold_monthly_cap: 1 },
  }));
  let browseCalls = 0;
  let soldCalls = 0;
  const res = await runMarketComps(sb, {
    dryRun: false,
    apiBase: "https://api.ebay.com",
    getAppToken: async () => "fake-app-token",
    fetchFn: async (url) => {
      if (url.includes("api.ebay.com")) {
        browseCalls++;
        return { ok: true, status: 200, text: async () => JSON.stringify(makeBrowsePayload()) };
      }
      soldCalls++;
      return { ok: true, status: 200, json: async () => ({ items: [{ price: 15, shipping: 0 }] }) };
    },
    providerKeys: { compsniper: "test-cs-key-1234" },
    now: NOW,
  });
  assert.equal(res.http, 200);
  assert.equal(browseCalls, 1);
  assert.equal(res.body.snapshots_written, 1);
  assert.equal(res.body.skipped_cap.length, 2);
  assert.equal(soldCalls, 1);
  assert.equal(res.body.sold_written, 1);
  assert.equal(res.body.sold_skipped_cap, 1);
});

await test("4. no provider key => 0 sold calls, no throw, active snapshots still written", async () => {
  const sb = makeFakeService(makeBaseTables());
  let soldCalls = 0;
  const res = await runMarketComps(sb, {
    dryRun: false,
    apiBase: "https://api.ebay.com",
    getAppToken: async () => "fake-app-token",
    fetchFn: async (url) => {
      if (url.includes("api.ebay.com")) {
        return { ok: true, status: 200, text: async () => JSON.stringify(makeBrowsePayload()) };
      }
      soldCalls++;
      throw new Error("must_not_call_sold_without_key");
    },
    providerKeys: {},
    now: NOW,
  });
  assert.equal(res.http, 200);
  assert.equal(res.body.ok, true);
  assert.equal(res.body.snapshots_written, 3);
  assert.equal(soldCalls, 0);
  assert.equal(res.body.sold_called, 0);
  assert.equal(res.body.sold_skipped_no_key, 2);
  assert.equal(res.body.sold_errors.length, 0);
});

await test("5. Browse error on one listing does not stop the rest", async () => {
  const sb = makeFakeService(makeBaseTables());
  let n = 0;
  const res = await runMarketComps(sb, {
    dryRun: false,
    apiBase: "https://api.ebay.com",
    getAppToken: async () => "fake-app-token",
    fetchFn: async () => {
      n++;
      if (n === 1) return { ok: false, status: 503, text: async () => "Service Unavailable" };
      if (n === 2) throw new Error("network timeout");
      return { ok: true, status: 200, text: async () => JSON.stringify(makeBrowsePayload()) };
    },
    providerKeys: {},
    now: NOW,
  });
  assert.equal(res.http, 200);
  assert.equal(res.body.ok, true);
  assert.equal(res.body.browse_called, 2); // n=2 threw before increment, n=1 and n=3 returned
  assert.equal(res.body.browse_ok, 1);
  assert.equal(res.body.browse_errors.length, 2);
  assert.equal(res.body.snapshots_written, 1);
});

await test("6. dry_run + dry_run_read performs read-only Browse GETs with 0 DB writes and 0 sold calls", async () => {
  const sb = makeFakeService(makeBaseTables());
  let browseCalls = 0;
  let soldCalls = 0;
  const res = await runMarketComps(sb, {
    dryRun: true,
    dryRunRead: true,
    apiBase: "https://api.ebay.com",
    getAppToken: async () => "fake-app-token",
    fetchFn: async (url) => {
      if (url.includes("api.ebay.com")) {
        browseCalls++;
        return { ok: true, status: 200, text: async () => JSON.stringify(makeBrowsePayload()) };
      }
      soldCalls++;
      throw new Error("must_not_call_sold_on_dry_run_read");
    },
    providerKeys: { compsniper: "test-cs-key-1234" },
    now: NOW,
  });
  assert.equal(res.http, 200);
  assert.equal(browseCalls, 3);
  assert.equal(res.body.browse_ok, 3);
  assert.equal(soldCalls, 0);
  assert.equal(sb.writes.length, 0);
  assert.equal(res.body.snapshots_written, 0);
  assert.equal(res.body.sold_written, 0);
});

console.log("\nALL_PASSED:", passed, "tests");
