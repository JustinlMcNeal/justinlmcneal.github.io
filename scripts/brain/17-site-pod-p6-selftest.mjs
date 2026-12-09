#!/usr/bin/env node
// KK Brain site pod -- guard wiring self-test (brain/17-site-pod phase 6).
// Run: node scripts/brain/17-site-pod-p6-selftest.mjs
// Source-scan proof that the eBay relist, eBay qty push, and Amazon qty push paths call
// supabase/functions/_shared/siteBackorderGuard.ts beside the existing refuses. Does not import
// any edge file that uses Deno. No network, no DB, no secrets. Exits 1 on failure.

import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import * as g from "../../supabase/functions/_shared/siteBackorderGuard.ts";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const FN = join(ROOT, "supabase", "functions");
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\s\/\/.*$/gm, "");
const src = (rel) => strip(readFileSync(join(FN, rel), "utf8"));

const FILES = {
  relist: "_shared/ebayRelistFromProduct.ts",
  ebaySale: "_shared/saleChannelSyncEbayTarget.ts",
  amazonSale: "_shared/saleChannelSyncAmazonTarget.ts",
  ebaySync: "sync-ebay-inventory-quantity/index.ts",
  amazonSync: "sync-amazon-inventory-quantity/index.ts",
};

let failed = 0, passed = 0;
async function check(name, fn) {
  try { await fn(); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
const idx = (s, needle) => { const i = s.indexOf(needle); assert.ok(i >= 0, "missing " + needle); return i; };
const before = (s, a, b) => assert.ok(idx(s, a) < idx(s, b), a + " must come before " + b);

await check("all five files import siteBackorderGuard.ts", () => {
  for (const rel of Object.values(FILES)) {
    const s = src(rel);
    assert.match(s, /from\s+["'](\.\/|\.\.\/_shared\/)siteBackorderGuard\.ts["']/, rel);
  }
});

await check("eBay relist: guard (relist) after do-not-list refuse, before publish", () => {
  const s = src(FILES.relist);
  assert.match(s, /checkSiteBackorderGuard\(client,\s*\{\s*productId,\s*action:\s*"relist"\s*\}\)/);
  before(s, "product.ebay_do_not_list === true", "checkSiteBackorderGuard(");
  before(s, "checkSiteBackorderGuard(", "publishEbayOffer(");
  assert.match(s, /if \(!siteBackorder\.allowed\)[\s\S]{0,80}status: "skipped"/);
});

await check("eBay sale qty push: guard (qty_set) after do-not-list, before variation/single paths", () => {
  const s = src(FILES.ebaySale);
  before(s, "isEbayDoNotListProduct(input.supabase", "checkSiteBackorderGuard(");
  const body = s.slice(s.indexOf("export async function runSaleEbayTarget"));
  before(body, "checkSiteBackorderGuard(", "runVariationChildPath(input)");
  before(body, "checkSiteBackorderGuard(", "runSingleSkuPath(input)");
  assert.match(body, /action:\s*"qty_set"/);
  assert.match(body, /currentQty:\s*row\?\.ebay_current_qty/);
  assert.match(s, /ebay_sync_action, ebay_current_qty"/);
});

await check("Amazon sale qty push: guard (qty_set) before run + SP-API patch", () => {
  const s = src(FILES.amazonSale);
  before(s, "checkSiteBackorderGuard(", "createInventorySyncRun(input.supabase");
  before(s, "checkSiteBackorderGuard(", "processPerListingQuantityPatches(");
  assert.match(s, /action:\s*"qty_set"/);
  assert.match(s, /path:\s*"site_only_backorder"/);
});

await check("sync-ebay-inventory-quantity: variation mode guarded; bulk candidates filtered before patch", () => {
  const s = src(FILES.ebaySync);
  before(s, "checkSiteBackorderGuard(serviceClient", "syncEbayVariationChildQuantity({");
  before(s, "loadSiteOnlyBackorderFlags(", "processEbayQuantityPatches(");
  assert.match(s, /const candidates = loadedCandidates\.filter/);
  assert.match(s, /decideSiteBackorder\(\{[\s\S]{0,200}currentQty:\s*c\.ebay_current_qty/);
});

await check("sync-amazon-inventory-quantity: inactive_restock guarded; bulk candidates filtered before patch", () => {
  const s = src(FILES.amazonSync);
  before(s, "checkSiteBackorderGuard(serviceClient", "handleAmazonInactiveRestockSync({");
  before(s, "loadSiteOnlyBackorderFlags(", "processPerListingQuantityPatches({");
  assert.match(s, /const candidates = loadedCandidates\.filter/);
  assert.match(s, /currentQty:\s*c\.amazon_current_qty/);
});

await check("no end-listing call added by the guard wiring", () => {
  for (const rel of Object.values(FILES)) {
    const s = src(rel);
    const near = s.split("siteBackorder").slice(1).map((p) => p.slice(0, 400)).join("\n");
    assert.ok(!/endItem|EndFixedPriceItem|withdraw|end_listing/i.test(near), rel);
  }
});

await check("no node: import anywhere under supabase/functions", () => {
  const bad = [];
  const walk = (d) => {
    for (const n of readdirSync(d)) {
      const p = join(d, n);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(ts|js|mjs|tsx)$/.test(n) && /from\s+["']node:|import\(\s*["']node:/.test(readFileSync(p, "utf8"))) bad.push(p);
    }
  };
  walk(FN);
  assert.deepEqual(bad, []);
});

await check("guard module stays pure (no Deno, URL, or node: imports)", () => {
  const s = src("_shared/siteBackorderGuard.ts");
  assert.ok(!/\bDeno\b/.test(s) && !/from\s+["']https?:/.test(s) && !/["']node:/.test(s));
});

await check("virtualBundleChannelQty.ts untouched", () => {
  const out = execFileSync("git", ["status", "--porcelain", "--", "supabase/functions/_shared/virtualBundleChannelQty.ts"], { cwd: ROOT, encoding: "utf8" });
  assert.equal(out.trim(), "");
});

await check("edited files parse (node --check, type stripping)", () => {
  for (const rel of Object.values(FILES)) {
    execFileSync(process.execPath, ["--check", join(FN, rel)], { stdio: "pipe" });
  }
});

await check("guard semantics used by callers: sale decrement allowed, raise refused when flagged/unreadable", () => {
  assert.equal(g.decideSiteBackorder({ flag: "unreadable", action: "qty_set", currentQty: 5, targetQty: 4 }).allowed, true);
  assert.equal(g.decideSiteBackorder({ flag: "flagged", action: "qty_set", currentQty: 0, targetQty: 3 }).allowed, false);
  assert.equal(g.decideSiteBackorder({ flag: "unreadable", action: "qty_set", currentQty: null, targetQty: 3 }).allowed, false);
  assert.equal(g.decideSiteBackorder({ flag: "clear", action: "relist" }).allowed, true);
  assert.equal(g.decideSiteBackorder({ flag: "flagged", action: "relist" }).allowed, false);
});

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
