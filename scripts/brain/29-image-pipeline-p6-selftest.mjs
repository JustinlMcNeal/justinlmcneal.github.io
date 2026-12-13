#!/usr/bin/env node
// KK Brain image pipeline — gap detector self-test (brain/29-image-pipeline phase 6).
// Run: node scripts/brain/29-image-pipeline-p6-selftest.mjs  (Node 24 runs the .ts module directly)
// No network, no DB, no secrets. Exits 1 on any failure.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import * as mod from "../../supabase/functions/_shared/brainImageGap.ts";

const { buildImageGap, buildImageGapFromViewRow, EBAY_GALLERY_NOT_READ, DB_GALLERY_UNKNOWN, VIEW_DO_NOT_LIST_BLOCKED, VIEW_DO_NOT_LIST_UNKNOWN } = mod;
const SRC_PATH = fileURLToPath(new URL("../../supabase/functions/_shared/brainImageGap.ts", import.meta.url));
const VIEW_PATH = fileURLToPath(new URL("../../supabase/migrations/20270216_v_brain_image_gaps.sql", import.meta.url));
const src = readFileSync(SRC_PATH, "utf8");
const code = src.replace(/\/\/.*$/gm, "");
const viewSql = readFileSync(VIEW_PATH, "utf8");

let failed = 0, passed = 0;
function check(name, fn) {
  try { fn(); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
function noUrls(p) { const s = JSON.stringify(p); assert.ok(!/https?:|www\./.test(s), "output has a URL: " + s); assert.ok(!/imageUrls/i.test(s), "output has imageUrls"); }

// --- source scan ---
check("source: no Deno", () => assert.ok(!/\bDeno\b/.test(code)));
check("source: no URL imports", () => assert.ok(!/from\s+["']https?:/.test(code) && !/import\(\s*["']https?:/.test(code)));
check("source: no node: imports", () => assert.ok(!/["']node:/.test(code)));
check("source: no imports at all", () => assert.ok(!/^\s*import\s/m.test(code)));
check("source: no fetch / eBay / image API / model", () => {
  assert.ok(!/\bfetch\s*\(/.test(code));
  assert.ok(!/createClient|ebay-manage-listing|update_item|generateImage|openai|dall-?e|stability|replicate|gemini|grok/i.test(code));
});
check("source: never emits imageUrls", () => assert.ok(!/imageUrls/.test(code)));

// --- plan 14 exports kept ---
check("plan 14 exports kept", () => {
  assert.equal(typeof buildImageGap, "function");
  assert.equal(typeof EBAY_GALLERY_NOT_READ, "string");
  assert.equal(typeof DB_GALLERY_UNKNOWN, "string");
  const p = buildImageGap({ product: { code: "KK-0069", catalog_image_url: "", primary_image_url: "x", catalog_hover_url: "y" }, galleryImageCount: 2 });
  assert.equal(p.proposeOnly, true); assert.equal(p.apply, false);
  assert.deepEqual(p.gaps.map((g) => g.code), ["missing_catalog_image"]);
});
check("new exports present", () => {
  assert.equal(typeof buildImageGapFromViewRow, "function");
  assert.equal(typeof VIEW_DO_NOT_LIST_BLOCKED, "string");
  assert.equal(typeof VIEW_DO_NOT_LIST_UNKNOWN, "string");
});

// --- view columns are confirmed (no invented column) ---
const VIEW_FIELDS = ["product_id", "missing_primary", "missing_catalog", "missing_hover", "active_variant_count", "variants_missing_preview", "missing_variant_preview", "active_gallery_count", "ebay_do_not_list", "ebay_status"];
check("every row field read exists in the phase 3 view", () => {
  const reads = new Set([...code.matchAll(/row(?:\.|\[")([a-z_]+)/g)].map((m) => m[1]));
  const flagFields = [...code.matchAll(/flag\("([a-z_]+)"/g)].map((m) => m[1]);
  for (const f of flagFields) reads.add(f);
  assert.ok(reads.size > 0);
  for (const f of reads) {
    assert.ok(VIEW_FIELDS.includes(f), "unknown view field " + f);
    assert.ok(new RegExp("AS\\s+" + f + "\\b|p\\." + f + "\\b").test(viewSql), "field not in view SQL: " + f);
  }
});
check("no role column invented", () => assert.ok(!/\brow\.(?:role|shot|shot_role|requested_role)\b/.test(code)));

const FULL = { product_id: "11111111-2222-3333-4444-555555555555", missing_primary: false, missing_catalog: false, missing_hover: false, active_variant_count: 2, variants_missing_preview: 0, missing_variant_preview: false, active_gallery_count: 3, ebay_do_not_list: false, ebay_status: "active" };

check("complete row -> no gaps, eligible", () => {
  const p = buildImageGapFromViewRow(FULL);
  assert.equal(p.proposeOnly, true); assert.equal(p.apply, false);
  assert.equal(p.gaps.length, 0); assert.equal(p.ebay_eligible, true);
  assert.equal(p.requested_role, null); assert.equal(p.product_id, FULL.product_id);
  assert.match(p.reason, /no image gap/); noUrls(p);
});
check("each missing field -> one gap with the view field, role null", () => {
  const p = buildImageGapFromViewRow({ ...FULL, missing_primary: true, missing_catalog: true, missing_hover: true, missing_variant_preview: true, variants_missing_preview: 1, active_gallery_count: 0 });
  assert.deepEqual(p.gaps.map((g) => g.field).sort(), ["active_gallery_count", "missing_catalog", "missing_hover", "missing_primary", "missing_variant_preview"]);
  assert.deepEqual(p.gaps.map((g) => g.code).sort(), ["missing_catalog_image", "missing_hover_image", "missing_primary_image", "no_active_gallery_images", "variant_missing_preview"]);
  for (const g of p.gaps) assert.equal(g.requested_role, null);
  assert.equal(p.gaps.find((g) => g.field === "missing_variant_preview").count, 1);
  assert.equal(p.requested_role, null); assert.equal(p.apply, false); noUrls(p);
});
check("bigint counts as strings handled", () => {
  const p = buildImageGapFromViewRow({ ...FULL, active_gallery_count: "0", variants_missing_preview: "2", missing_variant_preview: true });
  assert.ok(p.gaps.some((g) => g.code === "no_active_gallery_images"));
  assert.equal(p.gaps.find((g) => g.code === "variant_missing_preview").count, 2);
});
check("do-not-list true -> not eligible, blocked note, still propose-only", () => {
  const p = buildImageGapFromViewRow({ ...FULL, missing_primary: true, ebay_do_not_list: true });
  assert.equal(p.ebay_eligible, false); assert.equal(p.ebay_do_not_list, true);
  assert.ok(p.notes.includes(VIEW_DO_NOT_LIST_BLOCKED)); assert.match(p.reason, /not eligible for eBay/);
});
check("do-not-list null/undefined/non-boolean -> fail closed", () => {
  for (const v of [null, undefined, "false", 0]) {
    const p = buildImageGapFromViewRow({ ...FULL, ebay_do_not_list: v });
    assert.equal(p.ebay_eligible, false, "eligible for " + String(v));
    assert.equal(p.ebay_do_not_list, null);
    assert.ok(p.notes.includes(VIEW_DO_NOT_LIST_UNKNOWN));
  }
});
check("missing / non-object row -> no gaps, not eligible", () => {
  for (const r of [null, undefined, 42, "row"]) {
    const p = buildImageGapFromViewRow(r);
    assert.equal(p.gaps.length, 0); assert.equal(p.ebay_eligible, false); assert.equal(p.apply, false); assert.equal(p.requested_role, null);
  }
});
check("unknown booleans/count -> noted, not guessed as gaps", () => {
  const p = buildImageGapFromViewRow({ product_id: "x", ebay_do_not_list: false });
  assert.equal(p.gaps.length, 0);
  assert.ok(p.notes.some((n) => /missing_primary unknown/.test(n)));
  assert.ok(p.notes.some((n) => /active_gallery_count unknown/.test(n)));
});
check("URLs in id/status are stripped; output has no URL or imageUrls", () => {
  const p = buildImageGapFromViewRow({ ...FULL, product_id: "abc https://evil.example/x.jpg", ebay_status: "www.evil.example <b>", missing_primary: true, imageUrls: ["https://cdn.example/a.jpg"] });
  noUrls(p); assert.equal(p.product_id, "abc");
  assert.ok(!("imageUrls" in p));
});
check("no extra keys beyond the proposal shape", () => {
  const p = buildImageGapFromViewRow({ ...FULL, missing_hover: true });
  assert.deepEqual(Object.keys(p).sort(), ["apply", "ebay_do_not_list", "ebay_eligible", "ebay_status", "gaps", "notes", "product_id", "proposeOnly", "reason", "requested_role"]);
});

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
