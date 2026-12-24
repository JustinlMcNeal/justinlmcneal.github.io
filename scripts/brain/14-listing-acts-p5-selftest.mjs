#!/usr/bin/env node
// KK Brain listing acts — text draft self-test (brain/14-listing-acts phase 5).
// Run: node scripts/brain/14-listing-acts-p5-selftest.mjs  (Node 24 runs the .ts module directly)
// No network, no DB, no secrets. Exits 1 on any failure.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  EBAY_TITLE_MAX,
  LISTING_LEVERS,
  buildListingDraft,
  collectAspects,
  trimToWords,
} from "../../supabase/functions/_shared/brainListingDraft.ts";

const SRC_PATH = fileURLToPath(new URL("../../supabase/functions/_shared/brainListingDraft.ts", import.meta.url));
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
check("source: no imports except the shared Karry Kraze description theme (2026-12-23)", () => { const imps = [...code.matchAll(/^\s*import\s[^;]*from\s+["']([^"']+)["']/gm)].map((m) => m[1]); assert.ok(imps.every((p) => p === "./ebayDescriptionTheme.ts"), imps.join(", ")); });
check("source: no fetch / model / eBay client", () => {
  assert.ok(!/\bfetch\s*\(/.test(code));
  assert.ok(!/openai|anthropic|xai|grok|gemini|createClient|ebay-manage-listing|update_item/i.test(code));
});
check("source: never emits imageUrls", () => assert.ok(!/imageUrls|image_url|preview_image_url/.test(code)));

const product = { name: "Koi Fish Novelty Coin", code: "KK-0069", ebay_sku: "KK-0069", catalog_image_url: "https://x/img.jpg", primary_image_url: "https://x/p.jpg" };
const variants = [
  { title: "Gold", sku: "KK-0069-G", option_name: "color", option_value: "Gold" },
  { title: "Silver", sku: "KK-0069-S", option_name: "color", option_value: "Silver" },
  { title: "Gold", sku: "KK-0069-G2", option_values: { Color: "gold", Size: "Small" } },
];

check("levers are the three text levers", () => assert.deepEqual([...LISTING_LEVERS], ["ebay_title", "ebay_description", "ebay_aspects"]));

check("title draft shape + before null", () => {
  const d = buildListingDraft({ product, lever: "ebay_title", variants });
  assert.equal(d.lever, "ebay_title");
  assert.equal(d.before, null);
  assert.equal(typeof d.after, "string");
  assert.ok(d.after.startsWith("Koi Fish Novelty Coin"));
  assert.ok(d.after.includes("Small"), "single-value option appended");
  assert.ok(!d.after.includes("Gold"), "multi-value option not in title");
  assert.ok(d.after.length <= EBAY_TITLE_MAX);
  assert.ok(d.reason.length > 0);
  assert.deepEqual(Object.keys(d).sort(), ["after", "before", "lever", "reason"]);
});

check("title trimmed to 80 on a word boundary", () => {
  const long = { name: "Super ".repeat(30) + "Coin" };
  const d = buildListingDraft({ product: long, lever: "ebay_title" });
  assert.ok(d.after.length <= 80 && !d.after.endsWith(" "));
  assert.equal(trimToWords("abc", 80), "abc");
});

check("description draft lists options and sku, no URLs", () => {
  const d = buildListingDraft({ product: { ...product, name: "Koi coin https://evil.example/x.jpg" }, lever: "ebay_description", variants });
  assert.equal(d.before, null);
  assert.ok(d.after.includes("Options:"));
  assert.ok(d.after.includes("Color: Gold, Silver"));
  assert.ok(d.after.includes("SKU: KK-0069"));
  assert.ok(!/https?:|www\./.test(d.after));
});

check("aspects draft is JSON Record<string,string[]>", () => {
  const d = buildListingDraft({ product, lever: "ebay_aspects", variants });
  const a = JSON.parse(d.after);
  assert.deepEqual(a.Color, ["Gold", "Silver"]);
  assert.deepEqual(a.Size, ["Small"]);
  assert.deepEqual(collectAspects(null), {});
});

check("aspects with no options refuses", () => {
  const d = buildListingDraft({ product, lever: "ebay_aspects", variants: [] });
  assert.equal(d.after, null);
  assert.match(d.reason, /no variant options/);
});

check("one lever only: bad / multi / image levers refuse", () => {
  for (const lv of ["ebay_images", "price", "", "ebay_title,ebay_description", undefined]) {
    const d = buildListingDraft({ product, lever: lv });
    assert.equal(d.lever, null);
    assert.equal(d.after, null);
  }
});

check("missing product / name refuses", () => {
  assert.equal(buildListingDraft({ product: null, lever: "ebay_title" }).after, null);
  assert.equal(buildListingDraft({ product: { name: "  " }, lever: "ebay_title" }).after, null);
});

check("deny-list wording refuses", () => {
  assert.equal(buildListingDraft({ product: { name: "Heads I Get Tail Coin Silver" }, lever: "ebay_title" }).after, null);
  assert.equal(buildListingDraft({ product: { name: "Trader Joe's Mini Canvas Bag" }, lever: "ebay_description" }).after, null);
});

check("no output field carries image data", () => {
  for (const lv of LISTING_LEVERS) {
    const d = buildListingDraft({ product, lever: lv, variants });
    assert.ok(!JSON.stringify(d).includes("img.jpg") && !JSON.stringify(d).includes("p.jpg"));
  }
});

console.log((failed ? "FAILED" : "PASSED") + " " + passed + "/" + (passed + failed));
process.exitCode = failed ? 1 : 0;
