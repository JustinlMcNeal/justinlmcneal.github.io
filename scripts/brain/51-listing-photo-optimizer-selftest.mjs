#!/usr/bin/env node
// KK Brain plan 51 listing photo optimizer -- pure core self-test (phase 3).
// Run: node scripts/brain/51-listing-photo-optimizer-selftest.mjs
// Imports the pure core (Node 24 type stripping). No network, no eBay, no image generator.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const CORE_PATH = join(ROOT, "supabase", "functions", "_shared", "listingPhotoOptimizeCore.ts");
const SRC = readFileSync(CORE_PATH, "utf8").replace(/\r\n/g, "\n");
const C = await import(pathToFileURL(CORE_PATH).href);

let failed = 0, passed = 0;
function check(name, fn) {
  try { const r = fn(); if (r === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const rej = (r, reason) => r.ok === false && r.reason === reason;
const NOW = Date.parse("2026-12-14T09:00:00Z");
const DAY = 86400000;

// Purity
check("no imports at all", () => !SRC.split("\n").some((l) => /^\s*import\s/.test(l)));
check("no Deno, node:, URL imports, fetch, jsr or npm", () => !/Deno\.|from "node:|from "https?:|\bfetch\(|jsr:|npm:|require\(/.test(SRC));
check("no eBay, generator or db calls", () => !/api\.ebay|images\/generations|chat\/completions|supabase\.from|\.rpc\(|generateImage/i.test(SRC));

// Constants
check("constants", () => C.MAX_WRITES_PER_NIGHT === 3 && C.REST_DAYS === 14 && C.SAFE_ACT_MODE === "image_auto" && C.PULSE_MODE === "listing_photo_optimize" && C.OUTPUT_FORMAT === "jpeg");
check("allowed ops are exactly reorder/crop/brighten/append/resize/jpeg_encode (append: plan 62)", () => eq([...C.ALLOWED_OPS].sort(), ["append", "brighten", "crop", "jpeg_encode", "reorder", "resize"]));

// Flags
const ALL_ON = C.readFlags({ image_optimize_ebay: true, image_optimize_site: true, image_optimize_amazon: true, image_sync_site_from_ebay: true });
const SEED = C.readFlags({ image_optimize_ebay: false, image_optimize_site: false, image_optimize_amazon: false, image_sync_site_from_ebay: true });
const ARMED = { ...SEED, ebay: true };
check("missing flags fail closed", () => eq(C.readFlags({}), { ebay: false, site: false, amazon: false, siteFromEbay: false }) && eq(C.readFlags(null), C.readFlags(undefined)));
check("only literal true arms", () => C.readFlags({ image_optimize_ebay: 1 }).ebay === false && C.readFlags({ image_optimize_ebay: "true" }).ebay === true);
check("seed flags", () => eq(SEED, { ebay: false, site: false, amazon: false, siteFromEbay: true }));

// Channel skip
check("site-only skipped while site flag off", () => rej(C.channelAllowed("site", ARMED), "site_only_skip"));
check("amazon skipped while flag off", () => rej(C.channelAllowed("amazon", ARMED), "amazon_skip"));
check("ebay allowed when armed, off when seed", () => C.channelAllowed("ebay", ARMED).ok && rej(C.channelAllowed("ebay", SEED), "flag_off_ebay"));
check("unknown channel refused", () => rej(C.channelAllowed("tiktok", ALL_ON), "unknown_channel"));

// Frozen coins
check("frozen adult coin SKUs", () => C.isFrozenCoin("KK-0025") && C.isFrozenCoin("kk-0034") && C.isFrozenCoin(" KK-0034B ") && C.isFrozenCoin("KK-0054"));
check("sellable coins not frozen", () => !C.isFrozenCoin("KK-0067") && !C.isFrozenCoin("KK-0069") && !C.isFrozenCoin("KK-0067-0069B"));
check("frozen by listing id", () => C.isFrozenCoin("KK-0100", "123456", ["123456"]));
check("empty SKU fails closed", () => C.isFrozenCoin("") && C.isFrozenCoin(null));
check("normal SKU not frozen", () => !C.isFrozenCoin("KK-0100") && !C.isFrozenCoin("KK-00670"));

// Eligibility
const P = ["https://x.supabase.co/storage/v1/object/public/products/a/1.jpg", "https://x.supabase.co/storage/v1/object/public/products/a/2.jpg", "https://x.supabase.co/storage/v1/object/public/products/a/3.jpg"];
const ROW = { sku: "KK-0100", ebay_sku: "KK-0100", ebay_item_id: "999", ebay_status: "active", ebay_do_not_list: false, ebay_item_group_key: null, sellable_qty: 2, open_experiment: false, photo_urls: P };
check("eligible baseline", () => C.ebayEligible(ROW, ARMED).ok);
check("flag off", () => rej(C.ebayEligible(ROW, SEED), "flag_off_ebay"));
check("adult coin refused", () => rej(C.ebayEligible({ ...ROW, sku: "KK-0025", ebay_sku: "KK-0025" }, ARMED), "frozen_coin") && rej(C.ebayEligible({ ...ROW, sku: "KK-0034B" }, ARMED), "frozen_coin"));
check("sellable coin eligible", () => C.ebayEligible({ ...ROW, sku: "KK-0067", ebay_sku: "KK-0067" }, ARMED).ok);
check("coin refused by item id", () => rej(C.ebayEligible(ROW, ARMED, ["999"]), "frozen_coin"));
check("not active", () => rej(C.ebayEligible({ ...ROW, ebay_status: "ended" }, ARMED), "not_active"));
check("no ebay_sku and no sku", () => rej(C.ebayEligible({ ...ROW, ebay_sku: "", sku: "" }, ARMED), "no_ebay_sku"));
check("group with product code and no parent ebay_sku stays eligible", () => C.ebayEligible({ ...ROW, ebay_sku: "", sku: "KK-0016", ebay_item_group_key: "KK-0016-GROUP" }, ARMED).ok);
check("DO-NOT-LIST true or null refused", () => rej(C.ebayEligible({ ...ROW, ebay_do_not_list: true }, ARMED), "do_not_list") && rej(C.ebayEligible({ ...ROW, ebay_do_not_list: null }, ARMED), "do_not_list"));
check("backorder / hack-order refused", () => rej(C.ebayEligible({ ...ROW, is_backorder: true }, ARMED), "backorder_site_only") && rej(C.ebayEligible({ ...ROW, fulfillment_type: "hack_order" }, ARMED), "backorder_site_only"));
check("variation group stays eligible", () => C.ebayEligible({ ...ROW, ebay_item_group_key: "G1" }, ARMED).ok);
check("no stock refused", () => rej(C.ebayEligible({ ...ROW, sellable_qty: 0 }, ARMED), "no_stock") && rej(C.ebayEligible({ ...ROW, sellable_qty: null }, ARMED), "no_stock"));
check("open experiment refused", () => rej(C.ebayEligible({ ...ROW, open_experiment: true }, ARMED), "open_experiment"));
check("no photos refused", () => rej(C.ebayEligible({ ...ROW, photo_urls: [] }, ARMED), "no_photos"));

// Edit list
check("one brighten ok", () => { const r = C.validateEditList([{ op: "brighten", params: { factor: 1.1 } }, { op: "jpeg_encode" }], 3); return r.ok && r.primary === "brighten"; });
check("one crop + resize ok", () => C.validateEditList([{ op: "crop", params: { x: 0.05, y: 0.05, w: 0.9, h: 0.9 } }, { op: "resize", params: { max_px: 1600 } }, { op: "jpeg_encode" }], 3).ok);
check("reorder permutation ok", () => C.validateEditList([{ op: "reorder", params: { order: [1, 0, 2] } }], 3).ok);
check("two changes refused", () => rej(C.validateEditList([{ op: "crop", params: { x: 0, y: 0, w: 0.9, h: 0.9 } }, { op: "brighten", params: { factor: 1.1 } }], 3), "more_than_one_change"));
check("generation refused", () => rej(C.validateEditList([{ op: "generate" }], 3), "forbidden_op:generate"));
check("inpaint / background / recolor / watermark refused", () => ["inpaint", "background_replace", "recolor", "add_object", "remove_object", "watermark", "logo", "text"].every((op) => rej(C.validateEditList([{ op }, { op: "brighten", params: { factor: 1.1 } }], 3), "forbidden_op:" + op)));
check("unknown op refused", () => rej(C.validateEditList([{ op: "sharpen" }], 3), "unknown_op:sharpen"));
check("empty list refused", () => rej(C.validateEditList([], 3), "edit_list_empty") && rej(C.validateEditList(null, 3), "edit_list_empty"));
check("only resize/webp refused (no change)", () => rej(C.validateEditList([{ op: "resize", params: { max_px: 1200 } }, { op: "jpeg_encode" }], 3), "no_primary_edit"));
check("crop bounds", () => rej(C.validateEditList([{ op: "crop", params: { x: 0, y: 0, w: 0.4, h: 0.9 } }], 3), "crop_out_of_bounds") && rej(C.validateEditList([{ op: "crop", params: { x: 0.3, y: 0, w: 0.9, h: 0.9 } }], 3), "crop_out_of_bounds") && rej(C.validateEditList([{ op: "crop", params: { x: 0, y: 0, w: 1, h: 1 } }], 3), "crop_out_of_bounds"));
check("brighten bounds", () => rej(C.validateEditList([{ op: "brighten", params: { factor: 2 } }], 3), "brighten_out_of_bounds") && rej(C.validateEditList([{ op: "brighten", params: { factor: 1.0 } }], 3), "brighten_out_of_bounds"));
check("reorder invalid", () => rej(C.validateEditList([{ op: "reorder", params: { order: [0, 1, 2] } }], 3), "reorder_invalid") && rej(C.validateEditList([{ op: "reorder", params: { order: [0, 0, 1] } }], 3), "reorder_invalid") && rej(C.validateEditList([{ op: "reorder", params: { order: [0] } }], 1), "reorder_invalid"));

// Candidate check
const TRUTH = { color_changed: false, count_changed: false, size_changed: false, appearance_changed: false, logo_detected: false, watermark_detected: false, text_added: false };
const OUT = "https://x.supabase.co/storage/v1/object/public/products/a/opt/1-b.jpg";
const CAND = { provenance: "real_item_photo", source_url: P[0], edit_list: [{ op: "brighten", params: { factor: 1.12 } }, { op: "jpeg_encode" }], output_format: "jpeg", output_url: OUT, after_urls: [OUT, P[1], P[2]], truth: TRUTH };
const LIVE = { urls: P };
check("valid real-photo brighten passes", () => { const r = C.checkCandidate(CAND, LIVE); return r.ok && r.primary === "brighten"; });
check("valid reorder passes", () => C.checkCandidate({ ...CAND, source_url: P[1], edit_list: [{ op: "reorder", params: { order: [1, 0, 2] } }], output_format: null, output_url: null, after_urls: [P[1], P[0], P[2]] }, LIVE).ok);
check("unused real photo from pool passes", () => { const extra = "https://x.supabase.co/storage/v1/object/public/products/a/4.jpg"; return C.checkCandidate({ ...CAND, source_url: extra }, { urls: P, real_photo_pool: [extra] }).ok; });
check("generated flag rejected", () => rej(C.checkCandidate({ ...CAND, generated: true }, LIVE), "generated_content"));
check("provenance not real rejected", () => rej(C.checkCandidate({ ...CAND, provenance: "ai_generated" }, LIVE), "provenance_not_real") && rej(C.checkCandidate({ ...CAND, provenance: null }, LIVE), "provenance_not_real"));
check("missing source rejected", () => rej(C.checkCandidate({ ...CAND, source_url: "" }, LIVE), "provenance_missing_source"));
check("generator host rejected", () => rej(C.checkCandidate({ ...CAND, source_url: "https://oaidalleapiprodscus.blob.core.windows.net/x.png" }, { urls: [...P, "https://oaidalleapiprodscus.blob.core.windows.net/x.png"] }), "generator_source"));
check("source not this item's photo rejected", () => rej(C.checkCandidate({ ...CAND, source_url: "https://other.com/stock.jpg" }, LIVE), "source_not_item_photo"));
check("generation op in edit list rejected", () => rej(C.checkCandidate({ ...CAND, edit_list: [{ op: "background_replace" }] }, LIVE), "forbidden_op:background_replace"));
check("missing truth check rejected", () => rej(C.checkCandidate({ ...CAND, truth: null }, LIVE), "truth_check_missing"));
check("color / count / size / appearance change rejected", () => rej(C.checkCandidate({ ...CAND, truth: { ...TRUTH, color_changed: true } }, LIVE), "color_changed") && rej(C.checkCandidate({ ...CAND, truth: { ...TRUTH, count_changed: true } }, LIVE), "count_changed") && rej(C.checkCandidate({ ...CAND, truth: { ...TRUTH, size_changed: true } }, LIVE), "size_changed") && rej(C.checkCandidate({ ...CAND, truth: { ...TRUTH, appearance_changed: true } }, LIVE), "appearance_changed"));
check("unknown truth value fails closed", () => rej(C.checkCandidate({ ...CAND, truth: { ...TRUTH, color_changed: undefined } }, LIVE), "color_changed"));
check("logo / watermark / text rejected", () => rej(C.checkCandidate({ ...CAND, truth: { ...TRUTH, logo_detected: true } }, LIVE), "logo_or_watermark") && rej(C.checkCandidate({ ...CAND, truth: { ...TRUTH, watermark_detected: true } }, LIVE), "logo_or_watermark"));
check("not jpeg rejected", () => rej(C.checkCandidate({ ...CAND, output_format: "webp" }, LIVE), "not_jpeg") && rej(C.checkCandidate({ ...CAND, output_url: OUT.replace(".jpg", ".png") }, LIVE), "not_jpeg"));
check("repeat of live photo rejected", () => rej(C.checkCandidate(CAND, { urls: [P[0], OUT, P[2]] }), "repeats_live_photo") && rej(C.checkCandidate({ ...CAND, content_hash: "h1" }, { urls: P, live_hashes: ["h1"] }), "repeats_live_photo"));
check("repeat of live set rejected", () => rej(C.checkCandidate({ ...CAND, after_urls: P }, LIVE), "repeats_live_set"));

// Fingerprints and one change
check("set fingerprint is order-sensitive and query-insensitive", () => C.setFingerprint(P) === C.setFingerprint(P.map((u) => u + "?v=2")) && C.setFingerprint(P) !== C.setFingerprint([P[1], P[0], P[2]]));
check("edit fingerprint differs by op/params/source", () => { const a = C.editFingerprint({ op: "brighten", params: { factor: 1.12 } }, P[0]); return a === C.editFingerprint({ op: "brighten", params: { factor: 1.12 } }, P[0]) && a !== C.editFingerprint({ op: "brighten", params: { factor: 1.2 } }, P[0]) && a !== C.editFingerprint({ op: "brighten", params: { factor: 1.12 } }, P[1]); });
check("chooseEdit returns exactly one change (plan 62: reorder first)", () => { const c = C.chooseEdit(P); return c && c.edit.op === "reorder" && c.source_url === P[1] && eq(C.applyReorder(P, c.edit.params.order), [P[1], P[0], P[2]]) && C.validateEditList([c.edit], 3).ok; });
check("chooseEdit skips lost fingerprints", () => { const a = C.chooseEdit(P); const b = C.chooseEdit(P, [a.fingerprint]); const d = C.chooseEdit(P, [a.fingerprint, b.fingerprint]); return b.edit.op === "crop" && d === null; }); // plan 67: brighten retired
check("chooseEdit null when all lost or no photos", () => { const a = C.chooseEdit([P[0]]); const b = C.chooseEdit([P[0]], [a.fingerprint]); return a.edit.op === "crop" && b === null && C.chooseEdit([]) === null; }); // plan 67: single photo offers only the crop (brighten retired)

// Restore
const AFTER = [OUT, P[1], P[2]];
check("restore when live equals after", () => C.canRestore(AFTER, AFTER, P).ok);
check("no restore when edited elsewhere", () => rej(C.canRestore(P, AFTER, P), "edited_elsewhere"));
check("no restore without before", () => rej(C.canRestore(AFTER, AFTER, []), "no_before_urls"));

// Champion and lost
const WEND = NOW + 21 * DAY;
check("keep crowns and rests window + 14d", () => { const d = C.championDecision({ outcome: "keep", role: "initial", fingerprint: "f", beforeUrls: P, windowEndMs: WEND }); return d.action === "crown" && d.next_challenge_at === WEND + 14 * DAY && d.champion_outcome === "keep" && d.lost_fingerprint === null; });
check("inconclusive rests", () => { const d = C.championDecision({ outcome: "inconclusive", role: "initial", fingerprint: "f", beforeUrls: P, windowEndMs: WEND }); return d.action === "rest" && d.champion_outcome === "inconclusive"; });
check("losing challenger restores champion and records lost", () => { const d = C.championDecision({ outcome: "revert", role: "challenger", fingerprint: "f2", beforeUrls: AFTER, championUrls: P, windowEndMs: WEND }); return d.action === "restore_champion" && eq(d.restore_urls, P) && d.lost_fingerprint === "f2"; });
check("early harm on initial restores before", () => { const d = C.championDecision({ outcome: "early_harm", role: "initial", fingerprint: "f3", beforeUrls: P, windowEndMs: WEND }); return d.action === "restore_before" && eq(d.restore_urls, P) && d.lost_fingerprint === "f3"; });
check("cancelled does nothing", () => C.championDecision({ outcome: "cancelled", role: "initial", fingerprint: "f", beforeUrls: P, windowEndMs: WEND }).action === "none");
check("canChallenge respects rest", () => C.canChallenge(null, NOW) && !C.canChallenge({ next_challenge_at: new Date(NOW + DAY).toISOString() }, NOW) && C.canChallenge({ next_challenge_at: new Date(NOW - DAY).toISOString() }, NOW) && !C.canChallenge({ next_challenge_at: null }, NOW));
check("isLost", () => C.isLost("a", ["a", "b"]) && !C.isLost("c", ["a"]));

// Site copy
check("site copy when sync on and site-active", () => C.siteCopyAllowed(SEED, { sku: "KK-0100", site_active: true }).ok);
check("site copy refused when off / inactive / adult coin", () => rej(C.siteCopyAllowed({ ...SEED, siteFromEbay: false }, { sku: "KK-0100", site_active: true }), "site_sync_off") && rej(C.siteCopyAllowed(SEED, { sku: "KK-0100", site_active: false }), "not_site_active") && rej(C.siteCopyAllowed(SEED, { sku: "KK-0025", site_active: true }), "frozen_coin"));

// Cap and ranking
const ROWS = [
  { sku: "A", ebay_score: 50, trailing_profit_per_unit: 3 },
  { sku: "B", ebay_score: 20, trailing_profit_per_unit: 9 },
  { sku: "C", ebay_score: 20, trailing_profit_per_unit: 1 },
  { sku: "D", ebay_score: null, trailing_profit_per_unit: 0 },
  { sku: "E", ebay_score: 10, trailing_profit_per_unit: null },
];
check("rank lowest score then lowest profit, cap 3", () => eq(C.rankAndCap(ROWS).map((r) => r.sku), ["E", "C", "B"]));
check("requested cap is honored up to the scaled ceiling", () => C.rankAndCap(ROWS, 10).length === ROWS.length && C.rankAndCap(ROWS, 1).length === 1 && C.rankAndCap(ROWS, 0).length === 0);

// Health
check("health dedupe key", () => C.healthDedupeKey("2026-12-14") === "listing-photo-optimize-fail:2026-12-14");

{
  const P2 = await import("../../supabase/functions/_shared/listingPhotoOptimize.ts");
  check("JPEG fix: isWebpBytes detects RIFF/WEBP and rejects JPEG bytes", () => {
    const webp = new Uint8Array([0x52,0x49,0x46,0x46,0,0,0,0,0x57,0x45,0x42,0x50,0,0]);
    const jpeg = new Uint8Array([0xff,0xd8,0xff,0xe0,0,0,0,0,0,0,0,0]);
    return P2.isWebpBytes(webp) === true && P2.isWebpBytes(jpeg) === false;
  });
  check("JPEG fix: edit list records jpeg_encode, output .jpg accepted", () => {
    const el = P2.editListFor({ op: "brighten", params: { factor: 1.12 } });
    return el.some((e) => e.op === "jpeg_encode") && !el.some((e) => e.op === "webp_encode") && C.checkCandidate(CAND, LIVE).ok;
  });
}
// Crop guard (2026-12-14)
function synth(w, h, bg, rect) {
  const a = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    const inRect = rect && x >= rect[0] && x <= rect[2] && y >= rect[1] && y <= rect[3];
    const c = inRect ? [180, 20, 30] : bg;
    a[i] = c[0]; a[i + 1] = c[1]; a[i + 2] = c[2]; a[i + 3] = 255;
  }
  return a;
}
check("crop guard: centered subject on white border -> crop trims border only, keeps content + margin", () => {
  const W = 200, H = 200;
  const r = C.safeBorderCrop(synth(W, H, [255, 255, 255], [60, 50, 139, 149]), W, H);
  if (!r.ok) return false;
  return C.cropKeepsContent(r.crop, r.content, W, H) && r.crop.x > 0 && r.crop.y > 0 && r.crop.x + r.crop.w < 1 && r.crop.y + r.crop.h < 1;
});
check("crop guard: subject touches the top edge -> skipped", () => {
  const W = 200, H = 200;
  const r = C.safeBorderCrop(synth(W, H, [255, 255, 255], [60, 0, 139, 149]), W, H);
  return r.ok === false && (r.reason === "subject_touches_edge" || r.reason === "background_not_uniform");
});
check("crop guard: subject touches a side edge -> skipped", () => {
  const W = 200, H = 200;
  const r = C.safeBorderCrop(synth(W, H, [255, 255, 255], [0, 50, 139, 149]), W, H);
  return r.ok === false && (r.reason === "subject_touches_edge" || r.reason === "background_not_uniform");
});
check("crop guard: busy non-uniform background -> skipped", () => {
  const W = 100, H = 100;
  const a = synth(W, H, [255, 255, 255], [40, 40, 59, 59]);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (x < 2 || y < 2 || x >= W - 2 || y >= H - 2) { const i = (y * W + x) * 4; const v = (x + y) % 2 ? 20 : 230; a[i] = v; a[i + 1] = v; a[i + 2] = v; }
  const r = C.safeBorderCrop(a, W, H);
  return r.ok === false && r.reason === "background_not_uniform";
});
check("crop guard: subject fills the frame inside the margin -> no border to trim", () => {
  const W = 200, H = 200;
  const r = C.safeBorderCrop(synth(W, H, [255, 255, 255], [4, 4, 195, 195]), W, H);
  return r.ok === false && (r.reason === "subject_touches_edge" || r.reason === "no_border_to_trim");
});
check("crop guard: blind 5% crop that crosses the subject is rejected by cropKeepsContent", () => {
  const W = 200, H = 200;
  const r = C.safeBorderCrop(synth(W, H, [255, 255, 255], [8, 8, 139, 149]), W, H);
  return !C.cropKeepsContent({ x: 0.05, y: 0.05, w: 0.9, h: 0.9 }, { left: 8, top: 8, right: 139, bottom: 149 }, W, H) && (r.ok === false || C.cropKeepsContent(r.crop, r.content, W, H));
});

// Plan 67 phase 4 (old 8): brighten-only, secondary-photo reorder and unused-real append are retired as experiments.
check("plan 67: proposed experiment edits are reorder (main-image swap) and crop only", () => eq([...C.PROPOSED_EXPERIMENT_EDITS], ["reorder", "crop"]) && eq([...C.RETIRED_EXPERIMENT_EDITS], ["brighten", "append"]));
check("plan 67: chooseEdit never produces brighten, append or secondary reorder (all lost-set combinations, thin set, unused reals)", () => {
  const U = "https://x.supabase.co/storage/v1/object/public/products/a/unused.jpg";
  const seen = [];
  for (const urls of [P, [P[0]], [P[0], P[1]], [P[0], P[1], P[2], OUT, U]]) {
    let lost = [];
    for (let k = 0; k < 8; k++) {
      const c = C.chooseEdit(urls, lost, { unusedReals: [U, OUT], thinBar: 4 });
      if (!c) break;
      seen.push(c);
      lost = [...lost, c.fingerprint];
    }
  }
  return seen.length > 0 && seen.every((c) => (c.edit.op === "crop") || (c.edit.op === "reorder" && C.isMainImageSwap(c.edit.params.order)));
});
check("plan 67: isMainImageSwap false for a secondary-only reorder", () => C.isMainImageSwap([0, 2, 1]) === false && C.isMainImageSwap([1, 0, 2]) === true);
check("plan 67: append stays valid for the coverage plan to reuse (validation + candidate check unchanged)", () => C.validateEditList([{ op: "append", params: { url: OUT } }], 3).ok && C.ALLOWED_OPS.includes("append"));

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
