#!/usr/bin/env node
// KK Brain plan 44 (traffic-impressions) phase 8: traffic score self-test.
// Pure core math + loadTrafficCounts against an in-memory fake client.
// No network, no DB, no secrets. One line per check; exits 1 on any failure.
import assert from "node:assert/strict";
import {
  COEFFICIENTS_VERSION, WEIGHTS, TRAFFIC_MIN_SAMPLE,
  computeSkuScores, trafficListing, validateScoreRow,
} from "../../supabase/functions/_shared/brainScoreCore.ts";
import { loadTrafficCounts } from "../../supabase/functions/_shared/brainScore.ts";

const NOW = "2026-12-14T17:00:00.000Z";
const DAY = 86400000;
const daysAgo = (d) => new Date(Date.parse(NOW) - d * DAY).toISOString();
let passed = 0, failed = 0;
const pending = [];
function check(name, fn) {
  pending.push((async () => {
    try { await fn(); passed++; console.log("ok   " + name); }
    catch (e) { failed++; console.log("FAIL " + name + " :: " + (e && e.message)); }
  })());
}
const product = (code, extra = {}) => ({
  id: "id-" + code, code, name: "A long enough product title for listing health " + code,
  is_active: true, created_at: daysAgo(200), ebay_status: "active", ebay_do_not_list: false,
  ebay_offer_id: "o", ebay_category_id: "c", ebay_price_cents: 1500, gallery_count: 4,
  ebay_cache_created_at: daysAgo(200), ...extra,
});
const salesFor = (code, n) => Array.from({ length: n }, (_, i) => ({
  product_code: code, kk_order_id: code + "-o" + i, sold_at: daysAgo(1 + (i % 80)), quantity: 1, variant_title: null,
}));
const row = (rows, sku, plat) => rows.find((r) => r.sku === sku && r.platform === plat);

check("version 2026-12-v3, weights unchanged", () => {
  assert.equal(COEFFICIENTS_VERSION, "2026-12-v3");
  assert.deepEqual({ ...WEIGHTS }, { profit: 40, velocity: 25, listing: 15, stock: 15, cross: 5 });
  assert.equal(TRAFFIC_MIN_SAMPLE, 50);
});

check("conversion math: 1000 impressions, 25 units -> rate .025, cs 50, listing 0.5*80+0.5*50", () => {
  const t = trafficListing(80, { count: 1000 }, 25, 100, "ebay");
  assert.equal(t.why.conv, 0.025);
  assert.equal(t.why.conversion_score, 50);
  assert.equal(t.listing, 65);
  const capped = trafficListing(80, { count: 60 }, 500, 100, "ebay");
  assert.equal(capped.why.conv, 1); // min(1, units/count)
  assert.equal(capped.listing, 90);
});

check("10k impressions / 0 sales listing subscore below 200 impressions / 100 sales (same completeness)", () => {
  const weak = trafficListing(80, { count: 10000 }, 0, 200, "ebay");
  const strong = trafficListing(80, { count: 200 }, 100, 200, "ebay");
  assert.ok(weak.listing < strong.listing, weak.listing + " !< " + strong.listing);
  assert.equal(weak.why.traffic_issue, "weak_conversion");
  assert.equal(strong.why.traffic_issue, null);
});

check("full score: KK-WEAK (10k impr, 0 sales) scores below KK-STRONG (200 impr, 100 sales)", () => {
  const rows = computeSkuScores({
    nowIso: NOW,
    products: [product("KK-WEAK"), product("KK-STRONG")],
    salesLines: salesFor("KK-STRONG", 100),
    traffic: { ebay: { "KK-WEAK": { impressions: 10000, views: 300 }, "KK-STRONG": { impressions: 200, views: 40 } }, site: null },
  });
  const w = row(rows, "KK-WEAK", "ebay"), s = row(rows, "KK-STRONG", "ebay");
  assert.equal(w.state, "scored"); assert.equal(s.state, "scored");
  assert.ok(w.score < s.score, w.score + " !< " + s.score);
  assert.ok(w.subscores.listing < s.subscores.listing);
  assert.equal(w.why.traffic_issue, "weak_conversion");
  assert.equal(w.why.ctr, 0.03);
  assert.equal(s.why.conv, 0.5);
  for (const r of rows) { assert.equal(validateScoreRow(r), null); assert.equal(r.coefficients_version, "2026-12-v3"); }
});

check("thin sample (< 50): listing = completeness, conv thin_sample", () => {
  const base = computeSkuScores({ nowIso: NOW, products: [product("KK-T")], salesLines: salesFor("KK-T", 3) });
  const thin = computeSkuScores({ nowIso: NOW, products: [product("KK-T")], salesLines: salesFor("KK-T", 3),
    traffic: { ebay: { "KK-T": { impressions: 49, views: 5 } } } });
  const b = row(base, "KK-T", "ebay"), t = row(thin, "KK-T", "ebay");
  assert.equal(t.why.conv, "thin_sample");
  assert.equal(t.subscores.listing, b.subscores.listing);
  assert.equal(t.score, b.score);
  assert.equal(t.why.traffic_count_90d, 49);
});

check("missing data: no traffic / sku absent -> ctr+conv unwired, no counts invented", () => {
  for (const traffic of [undefined, { ebay: null, site: null }, { ebay: { "KK-OTHER": { impressions: 5000 } } }]) {
    const rows = computeSkuScores({ nowIso: NOW, products: [product("KK-M")], salesLines: [], traffic });
    const e = row(rows, "KK-M", "ebay");
    assert.equal(e.why.ctr, "unwired"); assert.equal(e.why.conv, "unwired");
    assert.equal(e.why.traffic_count_90d, undefined);
    assert.equal(e.why.traffic_issue ?? null, null);
  }
});

check("weak_conversion at >= 1000 with 0 units; not at 999", () => {
  assert.equal(trafficListing(70, { count: 1000 }, 0, 100, "ebay").why.traffic_issue, "weak_conversion");
  assert.equal(trafficListing(70, { count: 999 }, 0, 100, "ebay").why.traffic_issue, null);
  assert.equal(trafficListing(70, { count: 5000 }, 1, 100, "ebay").why.traffic_issue, null);
});

check("low_visibility: < 200, 0 units, age >= 14d only", () => {
  assert.equal(trafficListing(70, { count: 150 }, 0, 30, "ebay").why.traffic_issue, "low_visibility");
  assert.equal(trafficListing(70, { count: 150 }, 0, 5, "ebay").why.traffic_issue, null);
  assert.equal(trafficListing(70, { count: 150 }, 0, null, "ebay").why.traffic_issue, null);
  assert.equal(trafficListing(70, { count: 200 }, 0, 30, "ebay").why.traffic_issue, null);
  assert.equal(trafficListing(70, { count: 150 }, 2, 30, "ebay").why.traffic_issue, null);
  const rows = computeSkuScores({ nowIso: NOW, products: [product("KK-L")], salesLines: [],
    traffic: { ebay: { "KK-L": { impressions: 120, views: 4 } } } });
  assert.equal(row(rows, "KK-L", "ebay").why.traffic_issue, "low_visibility");
});

check("site: product views wire the site row; no-order SKU gets weak_conversion label", () => {
  const rows = computeSkuScores({ nowIso: NOW, products: [product("KK-S")], salesLines: [],
    siteSalesLines: [], siteOrders: [], traffic: { site: { "KK-S": 4000 } } });
  const s = row(rows, "KK-S", "site");
  assert.equal(s.why.traffic_issue, "weak_conversion");
  assert.equal(s.why.traffic_source, "site_product_views_90d");
  const un = computeSkuScores({ nowIso: NOW, products: [product("KK-S")], salesLines: [], siteSalesLines: [], siteOrders: [] });
  assert.equal(row(un, "KK-S", "site").why.conv, "unwired");
});

function fakeSb(tables, opts = {}) {
  const from = (t) => {
    const st = { filters: [], range: null };
    const b = {
      select() { return b; },
      gte(k, v) { st.filters.push((r) => r[k] >= v); return b; },
      order() { return b; },
      range(a, z) { st.range = [a, z]; return b; },
      then(res, rej) {
        return Promise.resolve().then(() => {
          if (opts.missing?.includes(t)) return { data: null, error: { message: "relation public." + t + " does not exist" } };
          let out = (tables[t] ?? []).filter((r) => st.filters.every((f) => f(r)));
          if (st.range) out = out.slice(st.range[0], st.range[1] + 1);
          return { data: out.map((r) => ({ ...r })), error: null };
        }).then(res, rej);
      },
    };
    return b;
  };
  return { from };
}
const ALL = ["brain_traffic_import_status", "brain_ebay_listing_traffic", "brain_site_traffic_daily"];

check("loader: tables missing -> both unwired", async () => {
  const r = await loadTrafficCounts(fakeSb({}, { missing: ALL }), "2026-12-14");
  assert.equal(r.traffic.ebay, null); assert.equal(r.traffic.site, null);
  assert.equal(r.counts.traffic_ebay_wired, 0); assert.equal(r.counts.traffic_site_wired, 0);
});

check("loader: empty tables -> both unwired", async () => {
  const r = await loadTrafficCounts(fakeSb({}), "2026-12-14");
  assert.equal(r.traffic.ebay, null); assert.equal(r.traffic.site, null);
});

check("loader: latest status scope_missing -> eBay unwired even with stale rows", async () => {
  const r = await loadTrafficCounts(fakeSb({
    brain_traffic_import_status: [{ metric_date: "2026-12-12", status: "ok" }, { metric_date: "2026-12-13", status: "scope_missing" }],
    brain_ebay_listing_traffic: [{ listing_id: "1", product_code: "KK-A", metric_date: "2026-12-10", impressions: 900, views: 20 }],
  }), "2026-12-14");
  assert.equal(r.traffic.ebay, null);
  assert.equal(r.ebay_status, "scope_missing");
  assert.equal(r.counts.traffic_ebay_scope_missing, 1);
});

check("loader: sums trailing 90 days only (eBay impressions + site product views)", async () => {
  const r = await loadTrafficCounts(fakeSb({
    brain_traffic_import_status: [{ metric_date: "2026-12-13", status: "ok" }],
    brain_ebay_listing_traffic: [
      { listing_id: "1", product_code: "KK-A", metric_date: "2026-12-13", impressions: 300, views: 10 },
      { listing_id: "1", product_code: "KK-A", metric_date: "2026-12-12", impressions: 200, views: 5 },
      { listing_id: "1", product_code: "KK-A", metric_date: "2026-09-01", impressions: 99999, views: 1 },
      { listing_id: "2", product_code: null, metric_date: "2026-12-13", impressions: 50, views: 1 },
    ],
    brain_site_traffic_daily: [
      { metric_date: "2026-12-13", path: "/pages/product.html", product_code: "KK-A", page_views: 7 },
      { metric_date: "2026-12-12", path: "/pages/product.html", product_code: "KK-A", page_views: 3 },
      { metric_date: "2026-12-13", path: "/index.html", product_code: null, page_views: 40 },
    ],
  }), "2026-12-14");
  assert.deepEqual(r.traffic.ebay, { "KK-A": { impressions: 500, views: 15 } });
  assert.deepEqual(r.traffic.site, { "KK-A": 10 });
});

await Promise.all(pending);
console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
