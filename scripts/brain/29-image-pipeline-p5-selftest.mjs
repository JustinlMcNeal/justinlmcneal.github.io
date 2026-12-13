#!/usr/bin/env node
// KK Brain image pipeline -- truth-rules self-test (brain/29-image-pipeline phase 5).
// Run: node scripts/brain/29-image-pipeline-p5-selftest.mjs
// Imports the pure module _shared/brainImageRules.ts (Node 24 type stripping). No network. Exits 1 on failure.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const FILE = join(ROOT, "supabase", "functions", "_shared", "brainImageRules.ts");
const strip = (t) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const SRC = strip(readFileSync(FILE, "utf8"));
const R = await import(pathToFileURL(FILE).href);

let failed = 0, passed = 0;
function check(name, fn) {
  try { const r = fn(); if (r === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}

// Source locks
check("exports checkImageJobRules", () => typeof R.checkImageJobRules === "function");
check("cap is 24", () => R.IMAGE_SET_MAX_URLS === 24);
check("no imports at all", () => !/^\s*import\s/m.test(SRC));
check("no node: / URL imports / Deno / fetch", () => !/node:|https?:\/\/|\bDeno\b|\bfetch\s*\(/.test(SRC));
check("does not use loadEbayDoNotListProductIds / isEbayDoNotListProductCode", () => !/loadEbayDoNotListProductIds|isEbayDoNotListProductCode/.test(SRC));
check("no eBay / model call words", () => !/update_item|ebay-manage-listing|generateImage|openai/i.test(SRC));

const urls = (n, p = "a") => Array.from({ length: n }, (_, i) => "https://x.test/" + p + i + ".jpg");
const base = () => ({ afterUrls: urls(3, "n"), beforeUrls: urls(4), originalUrls: urls(4), note: "lifestyle shot on a desk", ebayDoNotList: false });
const run = (over) => R.checkImageJobRules({ ...base(), ...over });
const has = (r, code) => !r.ok && r.refusals.includes(code);

check("clean job passes", () => { const r = run({}); return r.ok && r.refusals.length === 0; });
check("exactly 24 passes", () => run({ afterUrls: urls(24, "n") }).ok);
check("25 refuses over_24", () => has(run({ afterUrls: urls(25, "n") }), "after_urls_over_24"));
check("empty after refuses", () => has(run({ afterUrls: [] }), "after_urls_empty"));
check("null after refuses", () => has(run({ afterUrls: null }), "after_urls_empty"));
check("blank url in after refuses", () => has(run({ afterUrls: ["https://x.test/a.jpg", "  "] }), "after_urls_invalid"));

check("original missing from before refuses", () => has(run({ beforeUrls: urls(3) }), "before_urls_missing_original"));
check("before null with originals refuses", () => has(run({ beforeUrls: null }), "before_urls_missing_original"));
check("empty before with no originals refuses", () => has(run({ beforeUrls: [], originalUrls: undefined }), "before_urls_missing_original"));
check("before superset of originals passes", () => run({ beforeUrls: [...urls(4), "https://x.test/extra.jpg"] }).ok);

for (const n of ["recolor it to navy", "Re-colour the strap", "change the color to red", "different colour please", "make it blue", "resize the bag", "change size to look larger", "make it look bigger", "enlarge the charm", "shrink it"]) {
  check("note refuses recolor/resize: " + n, () => has(run({ note: n }), "note_recolor_or_resize"));
}
for (const n of ["add the Nike logo", "show brand name", "branded backdrop", "trademark tag visible", "add watermark", "Stanley\u2122 style"]) {
  check("note refuses brand/logo: " + n, () => has(run({ note: n }), "note_brand_or_logo"));
}
for (const n of ["scale shot next to a coin", "colorful lifestyle background", "true to size, natural light", "", null, undefined]) {
  check("benign note passes: " + JSON.stringify(n), () => run({ note: n }).ok);
}

check("do-not-list true refuses", () => has(run({ ebayDoNotList: true }), "do_not_list_true"));
check("do-not-list null refuses", () => has(run({ ebayDoNotList: null }), "do_not_list_unknown"));
check("do-not-list undefined refuses", () => has(run({ ebayDoNotList: undefined }), "do_not_list_unknown"));
check("do-not-list 'false' string refuses", () => has(run({ ebayDoNotList: "false" }), "do_not_list_unknown"));
check("do-not-list 0 refuses", () => has(run({ ebayDoNotList: 0 }), "do_not_list_unknown"));
check("lookup error refuses even with false", () => has(run({ ebayDoNotList: false, doNotListError: { message: "x" } }), "do_not_list_lookup_error"));
check("empty-set-on-error shape is not clearance", () => has(run({ ebayDoNotList: new Set() }), "do_not_list_unknown"));
check("doNotListRefusal(false) is null", () => R.doNotListRefusal(false) === null);

check("multiple refusals reported, no dupes", () => { const r = run({ afterUrls: [], ebayDoNotList: null, note: "resize and add logo" }); return !r.ok && new Set(r.refusals).size === r.refusals.length && r.refusals.length === 4; });
check("does not mutate input", () => { const i = base(); const s = JSON.stringify(i); R.checkImageJobRules(i); return JSON.stringify(i) === s; });

console.log("\n" + passed + " passed, " + failed + " failed");
if (failed) process.exit(1);
console.log("P5_SELFTEST_PASSED");
