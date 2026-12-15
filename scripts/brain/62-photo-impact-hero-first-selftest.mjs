#!/usr/bin/env node
// KK Brain plan 62 photo impact / hero-first -- pure core self-test (phase 2).
// Run: node scripts/brain/62-photo-impact-hero-first-selftest.mjs
// Imports the pure core (Node 24 type stripping). No network, no eBay, no image generator.

import { fileURLToPath, pathToFileURL } from "node:url";
import { join } from "node:path";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const C = await import(pathToFileURL(join(ROOT, "supabase", "functions", "_shared", "listingPhotoOptimizeCore.ts")).href);

let failed = 0, passed = 0;
function check(name, fn) {
  try { const r = fn(); if (r === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const rej = (r, reason) => r.ok === false && r.reason === reason;
const DAY = 86400000;
const WEND = Date.parse("2027-01-05T09:00:00Z");
const base = "https://x.supabase.co/storage/v1/object/public/products/a/";
const P3 = [base + "1.jpg", base + "2.jpg", base + "3.jpg"];
const P5 = [...P3, base + "4.jpg", base + "5.jpg"];
const U = base + "unused-6.jpg";

// Constants
check("thin bar 4, impression floor 100, cap still 3", () => C.THIN_BAR === 4 && C.IMPRESSION_FLOOR === 100 && C.MAX_WRITES_PER_NIGHT === 3);

// Edit order
check("reorder preferred over crop and brighten", () => { const c = C.chooseEdit(P3); return c.edit.op === "reorder" && c.source_url === P3[1]; });
check("order reorder -> crop -> brighten", () => {
  const a = C.chooseEdit(P5), b = C.chooseEdit(P5, [a.fingerprint]), d = C.chooseEdit(P5, [a.fingerprint, b.fingerprint]);
  return a.edit.op === "reorder" && b.edit.op === "crop" && d.edit.op === "brighten";
});
check("tried fingerprints skip like lost", () => { const a = C.chooseEdit(P3); return C.chooseEdit(P3, [], { triedFingerprints: [a.fingerprint] }).edit.op === "crop"; });
check("single photo: crop first (no reorder)", () => C.chooseEdit([P3[0]]).edit.op === "crop");

// Thin append
check("thin append when unused real exists (after reorder/crop/brighten tried)", () => {
  const a = C.chooseEdit(P3, [], { unusedReals: [U] }), b = C.chooseEdit(P3, [a.fingerprint], { unusedReals: [U] }), d = C.chooseEdit(P3, [a.fingerprint, b.fingerprint], { unusedReals: [U] });
  const e = C.chooseEdit(P3, [a.fingerprint, b.fingerprint, d.fingerprint], { unusedReals: [U] });
  return e && e.edit.op === "append" && e.edit.params.url === U && e.source_url === U && C.validateEditList([e.edit], 3).ok;
});
check("no append when already thick (>= 4 live)", () => {
  const P4 = P5.slice(0, 4);
  const a = C.chooseEdit(P4, [], { unusedReals: [U] }), b = C.chooseEdit(P4, [a.fingerprint], { unusedReals: [U] }), d = C.chooseEdit(P4, [a.fingerprint, b.fingerprint], { unusedReals: [U] });
  return C.chooseEdit(P4, [a.fingerprint, b.fingerprint, d.fingerprint], { unusedReals: [U] }) === null;
});
check("no append of a photo already live", () => {
  const a = C.chooseEdit(P3, [], { unusedReals: [P3[2]] }), b = C.chooseEdit(P3, [a.fingerprint], { unusedReals: [P3[2]] }), d = C.chooseEdit(P3, [a.fingerprint, b.fingerprint], { unusedReals: [P3[2]] });
  return C.chooseEdit(P3, [a.fingerprint, b.fingerprint, d.fingerprint], { unusedReals: [P3[2] + "?v=2"] }) === null;
});
check("lost fingerprint skip: lost append is not retried", () => {
  const lostApp = C.editFingerprint({ op: "append", params: { url: U } }, U);
  const a = C.chooseEdit(P3), b = C.chooseEdit(P3, [a.fingerprint]), d = C.chooseEdit(P3, [a.fingerprint, b.fingerprint]);
  return C.chooseEdit(P3, [a.fingerprint, b.fingerprint, d.fingerprint, lostApp], { unusedReals: [U] }) === null && C.isLost(lostApp, [lostApp]);
});
const TRUTH = { color_changed: false, count_changed: false, size_changed: false, appearance_changed: false };
const APP = { provenance: "real_item_photo", source_url: U, edit_list: [{ op: "append", params: { url: U } }], after_urls: [...P3, U], truth: TRUTH };
check("append candidate from real pool passes", () => { const r = C.checkCandidate(APP, { urls: P3, real_photo_pool: [U] }); return r.ok && r.primary === "append"; });
check("append not in pool refused", () => rej(C.checkCandidate(APP, { urls: P3, real_photo_pool: [] }), "source_not_item_photo"));
check("append already live refused", () => rej(C.checkCandidate({ ...APP, source_url: P3[2], edit_list: [{ op: "append", params: { url: P3[2] } }] }, { urls: P3, real_photo_pool: [P3[2]] }), "append_already_live"));
check("append combined with another change refused", () => rej(C.validateEditList([{ op: "append", params: { url: U } }, { op: "brighten", params: { factor: 1.1 } }], 3), "more_than_one_change"));
check("append generator url refused", () => rej(C.checkCandidate({ ...APP, source_url: "https://cdn.openai.com/x.jpg", edit_list: [{ op: "append", params: { url: "https://cdn.openai.com/x.jpg" } }] }, { urls: P3, real_photo_pool: ["https://cdn.openai.com/x.jpg"] }), "generator_source"));

// Rest rules
check("brighten keep leaves challengable at window end", () => { const d = C.championDecision({ outcome: "keep", role: "initial", fingerprint: "f", beforeUrls: P3, windowEndMs: WEND, primary: "brighten" }); return d.action === "crown" && d.next_challenge_at === WEND && C.canChallenge({ next_challenge_at: d.next_challenge_at }, WEND + 1); });
check("brighten inconclusive leaves challengable", () => { const d = C.championDecision({ outcome: "inconclusive", role: "initial", fingerprint: "f", beforeUrls: P3, windowEndMs: WEND, primary: "brighten" }); return d.action === "rest" && d.next_challenge_at === WEND; });
check("reorder keep still rests 14d", () => { const d = C.championDecision({ outcome: "keep", role: "initial", fingerprint: "f", beforeUrls: P3, windowEndMs: WEND, primary: "reorder" }); return d.next_challenge_at === WEND + 14 * DAY && !C.canChallenge({ next_challenge_at: d.next_challenge_at }, WEND + DAY); });
check("crop / append inconclusive still rest 14d", () => ["crop", "append"].every((p) => C.championDecision({ outcome: "inconclusive", role: "initial", fingerprint: "f", beforeUrls: P3, windowEndMs: WEND, primary: p }).next_challenge_at === WEND + 14 * DAY));
check("brighten revert still records lost fingerprint", () => { const d = C.championDecision({ outcome: "revert", role: "initial", fingerprint: "fb", beforeUrls: P3, windowEndMs: WEND, primary: "brighten" }); return d.action === "restore_before" && d.lost_fingerprint === "fb"; });
check("no primary given keeps plan 51 14d rest", () => C.championDecision({ outcome: "keep", role: "initial", fingerprint: "f", beforeUrls: P3, windowEndMs: WEND }).next_challenge_at === WEND + 14 * DAY);

// Pick rank
const R = [
  { sku: "A", impressions: 500, views: 10, live_photo_count: 8, ebay_score: 10 },
  { sku: "B", impressions: 400, views: 0, live_photo_count: 8, ebay_score: 90 },
  { sku: "C", impressions: 50, views: 0, live_photo_count: 1, ebay_score: 1, photo_cause: true },
  { sku: "D", impressions: 300, views: 3, live_photo_count: 2, ebay_score: 80 },
  { sku: "E", impressions: 300, views: 3, live_photo_count: 2, ebay_score: 80, photo_cause: true },
  { sku: "F", live_photo_count: 1, ebay_score: 0 },
];
check("lowest CTR first, thin + cause break ties, cap 3", () => eq(C.rankAndCap(R).map((r) => r.sku), ["B", "E", "D"]));
check("rows under impression floor sort after measured CTR rows", () => { const all = C.rankAndCap(R, 3, { impressionFloor: 100 }); const full = [...R].sort(() => 0); return !all.some((r) => r.sku === "C" || r.sku === "F") && C.ctrOf(R[2]) === null && C.ctrOf(R[5]) === null; });
check("unmeasured rows: fewest photos, then cause, then score", () => eq(C.rankAndCap([R[5], R[2], { sku: "G", live_photo_count: 1, ebay_score: 5, photo_cause: true }]).map((r) => r.sku), ["C", "G", "F"]));
check("missing traffic is unmeasured, not zero CTR", () => C.ctrOf({ views: 0 }) === null && C.ctrOf({ impressions: 100, views: 0 }) === 0);
check("no traffic fields falls back to score order", () => eq(C.rankAndCap([{ sku: "X", ebay_score: 50 }, { sku: "Y", ebay_score: 20 }]).map((r) => r.sku), ["Y", "X"]));
check("cap never exceeds 3", () => C.rankAndCap(R, 10).length === 3);

// Frozen / DNL / backorder still refused
const FLAGS = C.readFlags({ image_optimize_ebay: true });
const ROW = { sku: "KK-0100", ebay_sku: "KK-0100", ebay_item_id: "9", ebay_status: "active", ebay_do_not_list: false, sellable_qty: 2, open_experiment: false, photo_urls: P3 };
check("eligible baseline", () => C.ebayEligible(ROW, FLAGS).ok);
check("frozen coins refused", () => rej(C.ebayEligible({ ...ROW, sku: "KK-0067", ebay_sku: "KK-0067" }, FLAGS), "frozen_coin") && rej(C.ebayEligible({ ...ROW, sku: "KK-0069", ebay_sku: "KK-0069" }, FLAGS), "frozen_coin"));
check("DO-NOT-LIST refused", () => rej(C.ebayEligible({ ...ROW, ebay_do_not_list: true }, FLAGS), "do_not_list"));
check("backorder refused", () => rej(C.ebayEligible({ ...ROW, is_backorder: true }, FLAGS), "backorder_site_only"));

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
