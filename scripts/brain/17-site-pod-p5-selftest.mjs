#!/usr/bin/env node
// KK Brain site pod -- backorder guard self-test (brain/17-site-pod phase 5).
// Run: node scripts/brain/17-site-pod-p5-selftest.mjs  (Node 24 runs the .ts module directly)
// Pure-module tests of supabase/functions/_shared/siteBackorderGuard.ts with a fake read-only client,
// plus a source scan. No network, no DB, no secrets. Exits 1 on failure.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as g from "../../supabase/functions/_shared/siteBackorderGuard.ts";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SRC_RAW = readFileSync(join(ROOT, "supabase", "functions", "_shared", "siteBackorderGuard.ts"), "utf8");
const SRC = SRC_RAW.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\s\/\/.*$/gm, "");

let failed = 0, passed = 0;
async function check(name, fn) {
  try { await fn(); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}

function fakeClient(result, opts = {}) {
  const log = [];
  return {
    log,
    from(table) {
      const q = { table, filters: [], cols: null };
      log.push(q);
      const b = {
        select(c) { q.cols = c; return b; },
        in(k, v) { q.filters.push(["in", k, v]); return b; },
        eq(k, v) { q.filters.push(["eq", k, v]); return b; },
        then(res, rej) {
          if (opts.throws) return Promise.reject(new Error("boom")).then(res, rej);
          return Promise.resolve(typeof result === "function" ? result(q) : result).then(res, rej);
        },
      };
      return b;
    },
  };
}
const ROWS = { data: [{ id: "f1", site_only_backorder: true }, { id: "c1", site_only_backorder: false }, { id: "n1", site_only_backorder: null }], error: null };
const MISSING_COL = { data: null, error: { code: "42703", message: "column products.site_only_backorder does not exist" } };
const quiet = () => { const w = console.warn; console.warn = () => {}; return () => { console.warn = w; }; };

await check("source: no Deno, no URL imports, no node: imports", () => {
  assert.ok(!/\bDeno\b/.test(SRC), "Deno found");
  assert.ok(!/from\s+["']https?:/.test(SRC) && !/import\(\s*["']https?:/.test(SRC), "URL import found");
  assert.ok(!/["']node:/.test(SRC), "node: import found");
});
await check("source: read-only (no insert/update/upsert/delete) and no marketplace calls", () => {
  assert.ok(!/\.(insert|update|upsert|delete)\s*\(/.test(SRC), "write method found");
  assert.ok(!/fetch\s*\(|ebay\.com|amazon\.com|sellingpartnerapi|functions\.invoke/i.test(SRC), "network call found");
  assert.ok(!/endItem|EndFixedPriceItem|withdraw/i.test(SRC), "end-listing call found");
});

await check("pure: flagged refuses relist explicitly", () => {
  const d = g.decideSiteBackorder({ flag: "flagged", action: "relist" });
  assert.equal(d.allowed, false); assert.equal(d.refused, true);
  assert.equal(d.reason, "refuse_relist_site_only_backorder"); assert.match(d.message, /Refused/);
});
await check("pure: flagged refuses qty raise", () => {
  const d = g.decideSiteBackorder({ flag: "flagged", action: "qty_set", currentQty: 0, targetQty: 3 });
  assert.equal(d.allowed, false); assert.equal(d.reason, "refuse_qty_raise_site_only_backorder");
});
await check("pure: flagged allows lower toward 0 and set to 0", () => {
  assert.equal(g.decideSiteBackorder({ flag: "flagged", action: "qty_set", currentQty: 5, targetQty: 2 }).allowed, true);
  const z = g.decideSiteBackorder({ flag: "flagged", action: "qty_set", currentQty: null, targetQty: 0 });
  assert.equal(z.allowed, true); assert.equal(z.reason, "qty_lower_allowed");
});
await check("pure: unknown current qty with target > 0 counts as raise (fail closed)", () => {
  const d = g.decideSiteBackorder({ flag: "flagged", action: "qty_set", targetQty: 1 });
  assert.equal(d.allowed, false);
  assert.equal(g.isQtyLowerOrZero(undefined, 1), false);
  assert.equal(g.isQtyLowerOrZero(3, -1), false);
});
await check("pure: unreadable refuses relist and raise", () => {
  assert.equal(g.decideSiteBackorder({ flag: "unreadable", action: "relist" }).reason, "refuse_relist_flag_unreadable");
  assert.equal(g.decideSiteBackorder({ flag: "unreadable", action: "qty_set", currentQty: 1, targetQty: 4 }).reason, "refuse_qty_raise_flag_unreadable");
  assert.equal(g.decideSiteBackorder({ flag: "bogus", action: "relist" }).allowed, false);
});
await check("pure: clear allows relist and raise", () => {
  assert.equal(g.decideSiteBackorder({ flag: "clear", action: "relist" }).allowed, true);
  assert.equal(g.decideSiteBackorder({ flag: "clear", action: "qty_set", currentQty: 1, targetQty: 9 }).allowed, true);
});
await check("pure: never ends a listing; unknown action refused", () => {
  for (const flag of ["clear", "flagged", "unreadable"]) {
    const d = g.decideSiteBackorder({ flag, action: "end" });
    assert.equal(d.allowed, false); assert.equal(d.reason, "refuse_end_listing_never_auto");
  }
  assert.equal(g.decideSiteBackorder({ flag: "clear", action: "delete" }).reason, "refuse_unknown_action");
});

await check("load: reads products.site_only_backorder by id, splits flagged/clear", async () => {
  const c = fakeClient(ROWS);
  const l = await g.loadSiteOnlyBackorderFlags(c, ["f1", "c1", "n1", "f1", ""]);
  assert.equal(l.ok, true);
  assert.deepEqual([...l.flagged], ["f1"]); assert.deepEqual([...l.clear], ["c1"]);
  assert.equal(c.log.length, 1); assert.equal(c.log[0].table, "products");
  assert.match(c.log[0].cols, /site_only_backorder/);
  assert.deepEqual(c.log[0].filters[0][2], ["f1", "c1", "n1"]);
  assert.equal(g.flagStateFor(l, "f1"), "flagged");
  assert.equal(g.flagStateFor(l, "c1"), "clear");
  assert.equal(g.flagStateFor(l, "n1"), "unreadable");
  assert.equal(g.flagStateFor(l, "missing"), "unreadable");
});
await check("load: empty ids -> no query", async () => {
  const c = fakeClient(ROWS);
  const l = await g.loadSiteOnlyBackorderFlags(c, []);
  assert.equal(l.ok, true); assert.equal(c.log.length, 0);
});
await check("load: missing column / error / throw -> ok false (fail closed)", async () => {
  const restore = quiet();
  try {
    const a = await g.loadSiteOnlyBackorderFlags(fakeClient(MISSING_COL), ["f1"]);
    assert.equal(a.ok, false); assert.match(a.error, /site_only_backorder/);
    assert.equal(g.flagStateFor(a, "f1"), "unreadable");
    const b = await g.loadSiteOnlyBackorderFlags(fakeClient(null, { throws: true }), ["f1"]);
    assert.equal(b.ok, false);
  } finally { restore(); }
});

await check("check: flagged relist refused, clear relist allowed", async () => {
  const c = fakeClient(ROWS);
  assert.equal((await g.checkSiteBackorderGuard(c, { productId: "f1", action: "relist" })).reason, "refuse_relist_site_only_backorder");
  assert.equal((await g.checkSiteBackorderGuard(c, { productId: "c1", action: "relist" })).allowed, true);
});
await check("check: missing column refuses relist and raise", async () => {
  const restore = quiet();
  try {
    const c = fakeClient(MISSING_COL);
    assert.equal((await g.checkSiteBackorderGuard(c, { productId: "c1", action: "relist" })).reason, "refuse_relist_flag_unreadable");
    assert.equal((await g.checkSiteBackorderGuard(c, { productId: "c1", action: "qty_set", currentQty: 0, targetQty: 2 })).reason, "refuse_qty_raise_flag_unreadable");
  } finally { restore(); }
});
await check("check: blank product id refuses (fail closed) without querying", async () => {
  const c = fakeClient(ROWS);
  const d = await g.checkSiteBackorderGuard(c, { productId: "", action: "relist" });
  assert.equal(d.allowed, false); assert.equal(c.log.length, 0);
});
await check("check: lower toward 0 allowed even when DB errors, and skips the read", async () => {
  const c = fakeClient(null, { throws: true });
  const d = await g.checkSiteBackorderGuard(c, { productId: "f1", action: "qty_set", currentQty: 4, targetQty: 0 });
  assert.equal(d.allowed, true); assert.equal(d.reason, "qty_lower_allowed"); assert.equal(c.log.length, 0);
});
await check("check: end never allowed and never queries", async () => {
  const c = fakeClient(ROWS);
  const d = await g.checkSiteBackorderGuard(c, { productId: "c1", action: "end" });
  assert.equal(d.allowed, false); assert.equal(c.log.length, 0);
});

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
