#!/usr/bin/env node
// KK Brain site pod -- site sensor self-test (brain/17-site-pod phase 2).
// Run: node scripts/brain/17-site-pod-p2-selftest.mjs  (Node 24 runs the .ts module directly)
// Pure-module tests of supabase/functions/_shared/brainSiteSensors.ts with a fake read-only client,
// plus a source scan. No network, no DB, no secrets. Exits 1 on failure.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as s from "../../supabase/functions/_shared/brainSiteSensors.ts";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SRC_RAW = readFileSync(join(ROOT, "supabase", "functions", "_shared", "brainSiteSensors.ts"), "utf8");
const SRC = SRC_RAW.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\s\/\/.*$/gm, "");

let failed = 0, passed = 0;
async function check(name, fn) {
  try { await fn(); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}

const NOW = new Date("2026-12-09T12:00:00Z");
const ALLOWED = new Set(["v_order_summary_plus", "promotions", "reviews", "cta_label_scans", "products", "brain_experiments"]);

// Fake read-only client. tables: name -> {data, error} or (filters) => {data, error}. No write methods exist.
function fakeClient(tables, opts = {}) {
  const log = [];
  return {
    log,
    from(table) {
      const q = { table, filters: [], cols: null };
      log.push(q);
      const b = {
        select(c) { q.cols = c; return b; },
        eq(k, v) { q.filters.push(["eq", k, v]); return b; },
        gte(k, v) { q.filters.push(["gte", k, v]); return b; },
        lte(k, v) { q.filters.push(["lte", k, v]); return b; },
        in(k, v) { q.filters.push(["in", k, v]); return b; },
        order() { return b; },
        limit() { return b; },
        then(res, rej) {
          if (opts.throwOn && opts.throwOn(q)) return Promise.reject(new Error("boom")).then(res, rej);
          const t = tables[table];
          const out = typeof t === "function" ? t(q) : (t || { data: [], error: null });
          return Promise.resolve(out).then(res, rej);
        },
      };
      return b;
    },
  };
}

const MISSING_COL = { data: null, error: { code: "42703", message: "column products.site_only_backorder does not exist" } };

const products = (q) => {
  if (q.filters.some((f) => f[1] === "site_only_backorder")) return MISSING_COL;
  return { data: [
    { id: "u1", code: "KK-0100", name: "Big margin", price: 20, unit_cost: 5, weight_g: 10, is_active: true, product_variants: [{ stock: 9, is_active: true }] },
    { id: "u2", code: "KK-0101", name: "Thin margin", price: 6, unit_cost: 3, weight_g: 10, is_active: true, product_variants: [{ stock: 30, is_active: true }] },
    { id: "u3", code: "KK-0102", name: "No stock", price: 25, unit_cost: 4, weight_g: 10, is_active: true, product_variants: [{ stock: 0, is_active: true }] },
    { id: "u4", code: "KK-0103", name: "No cost", price: 25, unit_cost: null, weight_g: 10, is_active: true, product_variants: [{ stock: 5 }] },
  ], error: null };
};

const base = () => ({
  v_order_summary_plus: { data: [
    { stripe_checkout_session_id: "cs_live_1", profit_cents: 900, order_date: "2026-12-01T00:00:00Z" },
    { stripe_checkout_session_id: "cs_live_2", profit_cents: 150, order_date: "2026-12-02T00:00:00Z" },
    { stripe_checkout_session_id: "ebay_api_123", profit_cents: 99999, order_date: "2026-12-02T00:00:00Z" },
    { stripe_checkout_session_id: "amazon_abc", profit_cents: 88888, order_date: "2026-12-02T00:00:00Z" },
  ], error: null },
  promotions: { data: [
    { code: "WELCOME10", usage_count: 12, usage_limit: null, is_active: true, end_date: null },
    { code: "XMAS", usage_count: 3, usage_limit: 100, is_active: true, end_date: "2026-12-12T00:00:00Z" },
  ], error: null },
  reviews: { data: [
    { rating: 5, status: "pending", product_id: "KK-0100", created_at: "2026-12-05T00:00:00Z" },
    { rating: 2, status: "approved", product_id: "KK-0101", created_at: "2026-12-03T00:00:00Z" },
    { rating: 1, status: "approved", product_id: "KK-0109", created_at: "2026-01-03T00:00:00Z" },
  ], error: null },
  cta_label_scans: { data: [
    { order_source: "ebay", label_type: "channel_cta" },
    { order_source: "ebay", label_type: "channel_cta" },
    { order_source: "kk", label_type: "review_cta" },
  ], error: null },
  products,
});

await check("exports runSiteSensors + four site themes", () => {
  assert.equal(typeof s.runSiteSensors, "function");
  assert.deepEqual([...s.SITE_THEMES], ["site_profit", "site_coupon", "site_review", "site_cta"]);
});

await check("source: pure (no Deno, no URL import, no node: import, no edge-file import)", () => {
  assert.ok(!/\bDeno\b/.test(SRC), "Deno");
  assert.ok(!/from\s+["']https?:/.test(SRC), "URL import");
  assert.ok(!/["']node:/.test(SRC_RAW), "node: import");
  assert.ok(!/import\s+(?!type)[^;]*from\s+["']\.\.\//.test(SRC), "edge-file import");
});

await check("source: read-only, no insertDecision, does not create direct15", () => {
  for (const bad of ["insertDecision", ".insert(", ".update(", ".upsert(", ".delete(", ".rpc(", "fetch("]) {
    assert.ok(!SRC.includes(bad), bad);
  }
});

await check("runSiteSensors: every item proposeOnly, theme in site set, only allowed tables read", async () => {
  const c = fakeClient(base());
  const items = await s.runSiteSensors(c, NOW);
  assert.ok(items.length > 0);
  for (const i of items) {
    assert.equal(i.proposeOnly, true, i.id);
    assert.ok(s.SITE_THEMES.includes(i.theme), i.theme);
    assert.ok(i.title && i.propose, i.id);
  }
  for (const q of c.log) assert.ok(ALLOWED.has(q.table), q.table);
  const themes = new Set(items.map((i) => i.theme));
  for (const t of s.SITE_THEMES) assert.ok(themes.has(t), "missing " + t);
});

await check("site_profit: excludes ebay_api_ / amazon_ sessions; flags under ~$2", async () => {
  const items = await s.sensorSiteProfit(fakeClient(base()), NOW);
  assert.equal(items.length, 1);
  assert.equal(items[0].payload.orders, 2);
  assert.equal(items[0].payload.profit_cents, 1050);
  assert.equal(items[0].payload.low_profit_orders, 1);
  assert.equal(s.isSiteSession("ebay_api_1"), false);
  assert.equal(s.isSiteSession("amazon_1"), false);
  assert.equal(s.isSiteSession("cs_live_x"), true);
  assert.equal(s.isSiteSession(""), false);
});

await check("site_coupon: notes missing direct15; silent when present", async () => {
  const miss = await s.sensorSiteCoupon(fakeClient(base()), NOW);
  assert.ok(miss.some((i) => i.id === "site-coupon-direct15-missing"));
  const usage = miss.find((i) => i.id === "site-coupon-usage");
  assert.ok(usage.payload.expiring.includes("XMAS"));
  const t = base();
  t.promotions.data.push({ code: "DIRECT15", usage_count: 1, is_active: true });
  const has = await s.sensorSiteCoupon(fakeClient(t), NOW);
  assert.ok(!has.some((i) => i.id === "site-coupon-direct15-missing"));
});

await check("site_review: pending + rating <= 2 in 30d", async () => {
  const [i] = await s.sensorSiteReview(fakeClient(base()), NOW);
  assert.equal(i.payload.pending, 1);
  assert.equal(i.payload.low_rating, 1);
  assert.deepEqual(i.payload.low_codes, ["KK-0101"]);
});

await check("site_cta: 30d by source/label, proposes 15% rotation + packing-insert note", async () => {
  const c = fakeClient(base());
  const [i] = await s.sensorSiteCta(c, NOW);
  assert.equal(i.payload.scans, 3);
  assert.equal(i.payload.by_source_label["ebay/channel_cta"], 2);
  assert.match(i.propose, /15%/);
  assert.match(i.propose, /packing-insert/);
  assert.ok(c.log[0].filters.some((f) => f[0] === "gte" && f[1] === "scanned_at"));
});

await check("fire sale: only candidates clearing ~$2 after 20% / 14d, in stock, with cost", async () => {
  const items = await s.sensorSiteFireSale(fakeClient(base()));
  assert.deepEqual(items.map((i) => i.sku), ["KK-0100"]);
  assert.equal(items[0].payload.pct, 20);
  assert.equal(items[0].payload.days, 14);
  assert.ok(items[0].payload.est_profit_cents >= 200);
  assert.equal(s.clearsFireSaleBar(6, 3, 20, 4.85), false);
  assert.equal(s.clearsFireSaleBar(20, 5, 20, 4.85), true);
  assert.equal(s.fireSaleProfitCents(null, 5), null);
  // $20 -> 1600c sale, fee round(46.4)+30=76, cost 500, label 485 -> 539
  assert.equal(s.fireSaleProfitCents(20, 5), 1024);
  assert.equal(s.fireSaleProfitCents(20, 5, 20, 4.85), 539);
});

await check("fire sale: skips SKUs with an open experiment", async () => {
  const t = base();
  t.brain_experiments = { data: [{ sku: "KK-0100", status: "active", is_test: false }], error: null };
  const items = await s.sensorSiteFireSale(fakeClient(t));
  assert.deepEqual(items.map((i) => i.sku), []);
});

await check("backorder: missing column -> no items, no throw", async () => {
  const items = await s.sensorSiteBackorder(fakeClient(base()));
  assert.deepEqual(items, []);
  const all = await s.runSiteSensors(fakeClient(base()), NOW);
  assert.ok(!all.some((i) => i.id.startsWith("site-backorder")));
});

await check("backorder: client throw -> no items, no throw", async () => {
  const c = fakeClient(base(), { throwOn: (q) => q.filters.some((f) => f[1] === "site_only_backorder") });
  assert.deepEqual(await s.sensorSiteBackorder(c), []);
});

await check("backorder: flagged 0-stock SKUs ping with 4-6 week promise", async () => {
  const t = base();
  t.products = (q) => q.filters.some((f) => f[1] === "site_only_backorder")
    ? { data: [
        { id: "b1", code: "KK-0200", site_only_backorder: true, product_variants: [{ stock: 0 }] },
        { id: "b2", code: "KK-0201", site_only_backorder: true, product_variants: [{ stock: 4 }] },
      ], error: null }
    : products(q);
  const [i] = await s.sensorSiteBackorder(fakeClient(t));
  assert.deepEqual(i.payload.codes, ["KK-0200"]);
  assert.match(i.detail, /4-6 weeks/);
  assert.equal(i.proposeOnly, true);
});

await check("empty tables: no throw, zero noise beyond direct15 note", async () => {
  const items = await s.runSiteSensors(fakeClient({}), NOW);
  assert.deepEqual(items.map((i) => i.id).filter((id) => id !== "site-coupon-direct15-missing" && id !== "site-cta-rotation"), []);
});

await check("read errors become info gap items, never throw", async () => {
  const err = { data: null, error: { message: "denied" } };
  const items = await s.runSiteSensors(fakeClient({ v_order_summary_plus: err, promotions: err, reviews: err, cta_label_scans: err, products: err }), NOW);
  for (const i of items) assert.equal(i.severity, "info", i.id);
  assert.ok(items.some((i) => i.id === "site-profit-gap"));
});

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
