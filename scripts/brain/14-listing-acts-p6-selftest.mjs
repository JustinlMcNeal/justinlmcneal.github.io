#!/usr/bin/env node
// KK Brain listing acts — image-gap self-test (brain/14-listing-acts phase 6).
// Run: node scripts/brain/14-listing-acts-p6-selftest.mjs  (Node 24 runs the .ts module directly)
// No network, no DB, no secrets. Exits 1 on any failure.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { buildImageGap, EBAY_GALLERY_NOT_READ, DB_GALLERY_UNKNOWN } from "../../supabase/functions/_shared/brainImageGap.ts";

const SRC_PATH = fileURLToPath(new URL("../../supabase/functions/_shared/brainImageGap.ts", import.meta.url));
const src = readFileSync(SRC_PATH, "utf8");
const code = src.replace(/\/\/.*$/gm, "");

let failed = 0, passed = 0;
function check(name, fn) {
  try { fn(); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}

check("source: no Deno", () => assert.ok(!/\bDeno\b/.test(code)));
check("source: no URL imports", () => assert.ok(!/from\s+["']https?:/.test(code) && !/import\(\s*["']https?:/.test(code)));
check("source: no node: imports", () => assert.ok(!/["']node:/.test(code)));
check("source: no imports at all", () => assert.ok(!/^\s*import\s/m.test(code)));
check("source: no fetch / eBay / image API / model", () => {
  assert.ok(!/\bfetch\s*\(/.test(code));
  assert.ok(!/createClient|ebay-manage-listing|update_item|generateImage|openai|dall-?e|stability|replicate|gemini|grok/i.test(code));
});
check("source: never emits imageUrls", () => assert.ok(!/imageUrls/.test(code)));
check("source: only phase-1 image columns", () => {
  const cols = code.match(/"[a-z_]+\.[a-z_]+"/g) || [];
  const allowed = new Set(['"products.catalog_image_url"', '"products.primary_image_url"', '"products.catalog_hover_url"', '"product_variants.preview_image_url"', '"product_gallery_images.url"', '"v_ebay_listing_workspace.gallery_image_count"']);
  for (const c of cols) assert.ok(allowed.has(c), "unexpected column " + c);
});

const URLS = ["https://cdn.example/a.jpg", "https://cdn.example/b.jpg", "https://cdn.example/g.jpg"];
function noUrls(p) { const s = JSON.stringify(p); assert.ok(!/https?:|www\./.test(s), "output has a URL: " + s); }

check("missing catalog + primary -> propose-only gaps, no Apply", () => {
  const p = buildImageGap({ product: { code: "KK-0069", catalog_image_url: "", primary_image_url: null, catalog_hover_url: URLS[0] } });
  assert.equal(p.proposeOnly, true);
  assert.equal(p.apply, false);
  assert.equal(p.sku, "KK-0069");
  assert.deepEqual(p.gaps.map((g) => g.code).sort(), ["missing_catalog_image", "missing_primary_image"]);
  assert.ok(p.notes.includes(EBAY_GALLERY_NOT_READ));
  assert.ok(p.notes.includes(DB_GALLERY_UNKNOWN), "gallery not given -> unknown note");
  noUrls(p);
});

check("all images present -> no gap, still no URLs", () => {
  const p = buildImageGap({
    product: { ebay_sku: "KK-1", catalog_image_url: URLS[0], primary_image_url: URLS[1], catalog_hover_url: URLS[2] },
    variants: [{ sku: "KK-1-A", preview_image_url: URLS[0] }],
    gallery: [{ url: URLS[2], position: 1, is_active: true }],
  });
  assert.equal(p.gaps.length, 0);
  assert.match(p.reason, /no image gap/);
  assert.ok(!p.notes.includes(DB_GALLERY_UNKNOWN));
  noUrls(p);
});

check("variant missing preview flagged per sku", () => {
  const p = buildImageGap({ product: { code: "KK-2", catalog_image_url: URLS[0], primary_image_url: URLS[1], catalog_hover_url: URLS[2] }, variants: [{ sku: "KK-2-G", preview_image_url: "" }, { sku: "KK-2-S", preview_image_url: URLS[0] }] });
  assert.deepEqual(p.gaps, [{ code: "variant_missing_preview", column: "product_variants.preview_image_url", sku: "KK-2-G" }]);
});

check("gallery read but all inactive -> no_active_gallery_images", () => {
  const p = buildImageGap({ product: { code: "KK-3", catalog_image_url: URLS[0], primary_image_url: URLS[1], catalog_hover_url: URLS[2] }, gallery: [{ url: URLS[0], is_active: false }] });
  assert.deepEqual(p.gaps.map((g) => g.code), ["no_active_gallery_images"]);
  noUrls(p);
});

check("gallery_image_count 0 used when rows not read", () => {
  const p = buildImageGap({ product: { code: "KK-4", catalog_image_url: URLS[0], primary_image_url: URLS[1], catalog_hover_url: URLS[2] }, galleryImageCount: 0 });
  assert.deepEqual(p.gaps, [{ code: "no_active_gallery_images", column: "v_ebay_listing_workspace.gallery_image_count" }]);
  const q = buildImageGap({ product: { code: "KK-4", catalog_image_url: URLS[0], primary_image_url: URLS[1], catalog_hover_url: URLS[2] }, galleryImageCount: 3 });
  assert.equal(q.gaps.length, 0);
});

check("missing product -> no gap, reason, still propose-only", () => {
  const p = buildImageGap({ product: null });
  assert.equal(p.proposeOnly, true);
  assert.equal(p.apply, false);
  assert.equal(p.gaps.length, 0);
  assert.match(p.reason, /missing product/);
});

check("sku with URL wording is stripped", () => {
  const p = buildImageGap({ product: { code: "KK-5 https://evil.example/x.jpg" } });
  assert.equal(p.sku, "KK-5");
  noUrls(p);
});

check("output keys fixed; no imageUrls field", () => {
  const p = buildImageGap({ product: { code: "KK-6" } });
  assert.deepEqual(Object.keys(p).sort(), ["apply", "gaps", "notes", "proposeOnly", "reason", "sku"]);
  assert.ok(!("imageUrls" in p));
});

console.log((failed ? "FAILED" : "PASSED") + " " + passed + "/" + (passed + failed));
process.exitCode = failed ? 1 : 0;
