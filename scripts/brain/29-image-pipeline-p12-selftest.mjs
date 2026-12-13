#!/usr/bin/env node
// KK Brain image pipeline -- rule fixtures self-test (brain/29-image-pipeline phase 12).
// Run: node scripts/brain/29-image-pipeline-p12-selftest.mjs
// Imports pure _shared modules (Node 24 type stripping). No network. Exits 1 on failure.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SH = join(ROOT, "supabase", "functions", "_shared");
const F = {
  rules: join(SH, "brainImageRules.ts"),
  exp: join(SH, "brainImageExperiment.ts"),
  act: join(SH, "brainImageAct.ts"),
  core: join(SH, "brainExperimentCore.ts"),
};
const strip = (t) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const SRC = Object.fromEntries(Object.entries(F).map(([k, p]) => [k, strip(readFileSync(p, "utf8"))]));
const R = await import(pathToFileURL(F.rules).href);
const X = await import(pathToFileURL(F.exp).href);
const A = await import(pathToFileURL(F.act).href);
const C = await import(pathToFileURL(F.core).href);

let failed = 0, passed = 0;
async function check(name, fn) {
  try { const r = await fn(); if (r === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
const urls = (n, p = "https://img.example/a") => Array.from({ length: n }, (_, i) => p + i + ".jpg");
const base = (o = {}) => ({ afterUrls: urls(3, "https://img.example/new"), beforeUrls: urls(2), originalUrls: urls(2), note: "", ebayDoNotList: false, ...o });
const refuses = (res, code) => res && res.ok === false && res.refusals.includes(code);
const code = (r) => (r && r.ok === false ? r.code : null);

// Source locks: pure modules under test
for (const k of ["rules", "exp", "act"]) {
  await check(k + ": no node: / URL imports / Deno / fetch", () => !/node:|from\s+["']https?:|\bDeno\b|\bfetch\s*\(/.test(SRC[k]));
}
await check("rules + exp: no hardcoded 7 or 10 window", () => !/\b(7|10)\b/.test(SRC.rules) && !/\b(7|10)\b/.test(SRC.exp));
await check("act: no window_days literal 7 or 10", () => !/window_?days\s*[:=]\s*(7|10)\b/i.test(SRC.act));

// Baseline passes
await check("baseline job passes rules", () => R.checkImageJobRules(base()).ok === true);

// Over 24
await check("24 URLs allowed", () => R.checkImageJobRules(base({ afterUrls: urls(24, "https://img.example/n") })).ok === true);
await check("25th URL refused (after_urls_over_24)", () => refuses(R.checkImageJobRules(base({ afterUrls: urls(25, "https://img.example/n") })), "after_urls_over_24"));
await check("IMAGE_SET_MAX_URLS is 24", () => R.IMAGE_SET_MAX_URLS === 24);
await check("buildImageUpdateBody refuses 25 URLs", () => code(A.buildImageUpdateBody({ sku: "KK-T", imageUrls: urls(25), quantity: 1 })) !== null);

// Recolor note
await check("recolor note refused", () => refuses(R.checkImageJobRules(base({ note: "please recolor it red" })), "note_recolor_or_resize"));
await check("change the color note refused", () => refuses(R.checkImageJobRules(base({ note: "change the color to blue" })), "note_recolor_or_resize"));
await check("resize note refused", () => refuses(R.checkImageJobRules(base({ note: "resize so it looks bigger" })), "note_recolor_or_resize"));
await check("plain lifestyle note allowed", () => R.checkImageJobRules(base({ note: "lifestyle shot on a desk" })).ok === true);

// Do-not-list fail closed
await check("do-not-list null refused (unknown)", () => refuses(R.checkImageJobRules(base({ ebayDoNotList: null })), "do_not_list_unknown"));
await check("do-not-list undefined refused", () => refuses(R.checkImageJobRules(base({ ebayDoNotList: undefined })), "do_not_list_unknown"));
await check("do-not-list true refused", () => refuses(R.checkImageJobRules(base({ ebayDoNotList: true })), "do_not_list_true"));
await check("do-not-list lookup error refused even when value false", () => refuses(R.checkImageJobRules(base({ ebayDoNotList: false, doNotListError: { message: "boom" } })), "do_not_list_lookup_error"));
await check("doNotListRefusal('false' string) refuses", () => R.doNotListRefusal("false") === "do_not_list_unknown");
await check("guard: null row value refuses", () => code(A.checkImageProductGuard({ row: { id: "p", ebay_do_not_list: null } })) === "do_not_list_unknown");
await check("guard: lookup error refuses", () => code(A.checkImageProductGuard({ row: { id: "p", ebay_do_not_list: false }, error: { message: "x" } })) === "do_not_list_lookup_error");
await check("guard: missing lookup refuses", () => code(A.checkImageProductGuard(null)) === "do_not_list_lookup_error");
await check("guard: exact false clears", () => A.checkImageProductGuard({ row: { id: "p", ebay_do_not_list: false } }) === null);
await check("guard: item group refused", () => code(A.checkImageProductGuard({ row: { id: "p", ebay_do_not_list: false, ebay_item_group_key: "G1" } })) === "variation_group_not_supported");

// Undo payload uses before_urls
const ACT = "11111111-1111-4111-8111-111111111111";
const JOB = "22222222-2222-4222-8222-222222222222";
const before = urls(3, "https://img.example/old");
const after = urls(4, "https://img.example/new");
const undoIn = (o = {}) => ({
  actLogId: ACT,
  actRow: { id: ACT, act_type: "ebay_image_set", status: "applied", sku: "KK-T", product_id: "p1", undo_of: null, decision_id: null },
  priorUndos: { rows: [] },
  job: { id: JOB, sku: "KK-T", product_id: "p1", before_urls: before, after_urls: after },
  guardLookup: { row: { id: "p1", ebay_do_not_list: false } },
  ...o,
});
await check("undo restoreUrls equals job.before_urls", () => {
  const u = A.evaluateImageUndo(undoIn());
  return u.ok === true && JSON.stringify(u.restoreUrls) === JSON.stringify(before);
});
await check("undo update body sends before_urls, not after_urls", () => {
  const u = A.evaluateImageUndo(undoIn());
  const b = A.buildImageUpdateBody({ sku: u.sku, imageUrls: u.restoreUrls, quantity: 2 });
  return b.ok === true && b.body.action === "update_item" && JSON.stringify(b.body.product.imageUrls) === JSON.stringify(before) && b.body.product.quantity === 2;
});
await check("undo not refused when do-not-list later flips true", () => A.evaluateImageUndo(undoIn({ guardLookup: { row: { id: "p1", ebay_do_not_list: true } } })).ok === true);
await check("undo refuses empty before_urls", () => code(A.evaluateImageUndo(undoIn({ job: { id: JOB, sku: "KK-T", before_urls: [], after_urls: after } }))) === "before_urls_empty");
await check("undo refuses when already undone", () => code(A.evaluateImageUndo(undoIn({ priorUndos: { rows: [{ id: "x" }] } }))) === "already_undone");
await check("undo refuses on undo lookup error", () => code(A.evaluateImageUndo(undoIn({ priorUndos: { rows: null, error: { message: "x" } } }))) === "undo_lookup_failed");

// Missing settings fail closed
const goodSettings = { acts_enabled: true, act_type_enabled: { ebay_image_set: true } };
await check("good settings pass", () => A.checkImageSettings(goodSettings) === null);
await check("null settings -> settings_unreadable", () => code(A.checkImageSettings(null)) === "settings_unreadable");
await check("settings read error -> settings_unreadable", () => code(A.checkImageSettings(goodSettings, { message: "x" })) === "settings_unreadable");
await check("acts_enabled missing -> acts_disabled", () => code(A.checkImageSettings({ act_type_enabled: { ebay_image_set: true } })) === "acts_disabled");
await check("act_type_enabled missing -> image_set_disabled", () => code(A.checkImageSettings({ acts_enabled: true })) === "image_set_disabled");
await check("ebay_image_set flag missing -> image_set_disabled", () => code(A.checkImageSettings({ acts_enabled: true, act_type_enabled: {} })) === "image_set_disabled");
await check("ebay_image_set 'true' string -> image_set_disabled", () => code(A.checkImageSettings({ acts_enabled: true, act_type_enabled: { ebay_image_set: "true" } })) === "image_set_disabled");

// Lever + window
await check("canonicalLever('images') is image", () => C.canonicalLever("images") === "image");
await check("canonicalLever('image') is image", () => C.canonicalLever("image") === "image");
await check("imageLever('images') is image", () => X.imageLever("images") === "image");
await check("window days come from windowFor('image')", () => typeof C.windowFor("image") === "number" && X.imageWindowDays() === C.windowFor("image"));
await check("planned payload window_days equals windowFor('image')", () => {
  const p = X.planImageExperiment({ sku: "KK-T", lever: "images", startedAt: "2026-12-01T00:00:00Z" });
  return p.ok === true && p.payload.lever === "image" && p.payload.window_days === C.windowFor("image");
});
await check("window_ends_at = start + windowFor('image') days", () => {
  const p = X.planImageExperiment({ sku: "KK-T", startedAt: "2026-12-01T00:00:00Z" });
  return p.ok === true && Date.parse(p.payload.window_ends_at) - Date.parse(p.payload.started_at) === C.windowFor("image") * 86400000;
});
await check("exp source uses windowFor, not a literal", () => /windowFor\(/.test(SRC.exp));
await check("missing brain_experiments -> blocked_no_experiments", () => {
  const p = X.planImageExperiment({ sku: "KK-T", experimentsMissing: true });
  return p.ok === false && p.reason === "blocked_no_experiments";
});
await check("second open image experiment refused", () => {
  const p = X.planImageExperiment({ sku: "KK-T", existing: [{ id: "e1", sku: "KK-T", lever: "images", status: "active" }] });
  return p.ok === false && p.reason === "open_image_experiment_exists";
});

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
