#!/usr/bin/env node
// KK Brain image pipeline — Pulse gap scan self-test (brain/29-image-pipeline phase 7).
// Run: node scripts/brain/29-image-pipeline-p7-selftest.mjs  (Node 24 runs the .ts modules directly)
// No network, no DB, no secrets. The Deno edge file is only read as source. Exits 1 on any failure.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import * as scan from "../../supabase/functions/_shared/brainImageGapScan.ts";
import * as gap from "../../supabase/functions/_shared/brainImageGap.ts";
import { THEME_LEVERS, leverForTheme, validateDecisionInsert } from "../../supabase/functions/_shared/brainLogCore.ts";

const rel = (p) => fileURLToPath(new URL("../../" + p, import.meta.url));
const read = (p) => readFileSync(rel(p), "utf8").replace(/\r\n/g, "\n");
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'])\/\/.*$/gm, "$1");

const PULSE = "supabase/functions/brain-ebay-pulse/index.ts";
const SCAN = "supabase/functions/_shared/brainImageGapScan.ts";
const GAP = "supabase/functions/_shared/brainImageGap.ts";
const UTILS = "supabase/functions/_shared/brainPulseUtils.ts";
const CORE = "supabase/functions/_shared/brainLogCore.ts";
const pulse = read(PULSE), pulseCode = strip(pulse);
const scanSrc = read(SCAN), scanCode = strip(scanSrc);

let failed = 0, passed = 0;
function check(name, fn) {
  try { fn(); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}

// ---------------- source checks: edge file ----------------
check("pulse: image_gap_scan branch exists", () => assert.ok(/if\s*\(\s*mode\s*===\s*"image_gap_scan"\s*\)/.test(pulseCode)));
check("pulse: image_gap_scan parsed from body.mode", () => assert.ok(/body\?\.mode\s*===\s*"image_gap_scan"/.test(pulseCode)));
check("pulse: Mode union has image_gap_scan", () => assert.ok(/type Mode = [^;]*"image_gap_scan"/.test(pulseCode)));
check("pulse: image_gap_scan branch before runAllSensors call", () => {
  const b = pulseCode.search(/if\s*\(\s*mode\s*===\s*"image_gap_scan"\s*\)/);
  const r = pulseCode.indexOf("await runAllSensors(");
  assert.ok(b > 0 && r > 0 && b < r, "branch=" + b + " sensors=" + r);
});
check("pulse: preview/send/store modes still present", () => {
  for (const m of ["preview", "send", "store"]) assert.ok(new RegExp('mode\\s*===\\s*"' + m + '"').test(pulseCode), m);
  assert.ok(/"preview" \| "send" \| "store"/.test(pulseCode));
});
check("pulse: theme image_draft used (via IMAGE_DRAFT_THEME)", () => {
  assert.ok(/IMAGE_DRAFT_THEME/.test(pulseCode));
  assert.equal(scan.IMAGE_DRAFT_THEME, "image_draft");
  assert.ok(/\.eq\("theme",\s*IMAGE_DRAFT_THEME\)/.test(pulseCode));
});
check("no 'image_gap' theme string inserted anywhere", () => {
  for (const s of [pulseCode, scanCode, strip(read(UTILS)), strip(read(CORE))]) {
    assert.ok(!/theme\s*:\s*["']image_gap["']/.test(s));
    assert.ok(!/["']image_gap["']/.test(s), "bare \"image_gap\" string");
  }
});
check("pulse: checkBrainPolicy called before do-not-list check in runImageGapScan", () => {
  const start = pulseCode.indexOf("async function runImageGapScan(");
  assert.ok(start > 0, "runImageGapScan missing");
  const end = pulseCode.indexOf("\n}\n", start);
  const body = pulseCode.slice(start, end);
  const pol = body.indexOf("checkBrainPolicy(");
  const dnlLookup = body.indexOf('select("id, ebay_do_not_list")');
  const dnlGate = body.indexOf("doNotListCleared(");
  assert.ok(pol > 0 && dnlLookup > 0 && dnlGate > 0, `pol=${pol} lookup=${dnlLookup} gate=${dnlGate}`);
  assert.ok(pol < dnlLookup && pol < dnlGate, "policy must come first");
  assert.ok(/if\s*\(\s*!policy\.allowed\s*\)\s*\{[\s\S]{0,200}?continue;\s*\}/.test(body), "policy block => skip");
  assert.ok(!/loadEbayDoNotListProductIds/.test(body), "never uses empty-on-error helper as clearance");
  // decision before bell; decision failure => continue (no bell)
  const dec = body.indexOf("insertDecision(");
  const bell = body.indexOf('.from("brain_notifications")\n      .upsert');
  assert.ok(dec > dnlGate && bell > dec, `dec=${dec} bell=${bell}`);
  assert.ok(/catch \(e\) \{\s*skipped\.push\(\{ sku: c\.sku, reason: "decision_failed"[^}]*\}\);\s*continue;/.test(body), "decision fail => no bell");
  assert.ok(/decision_id:\s*decisionId/.test(body), "bell carries decision_id");
  assert.ok(/remainingImageDraftSlots\(/.test(body) && /if \(slots <= 0\) break;/.test(body), "daily cap enforced");
  assert.ok(/onConflict:\s*"dedupe_key",\s*ignoreDuplicates:\s*true/.test(body), "idempotent bell");
});
check("pulse: no eBay call / push / fetch inside runImageGapScan", () => {
  const start = pulseCode.indexOf("async function runImageGapScan(");
  const body = pulseCode.slice(start, pulseCode.indexOf("\n}\n", start));
  assert.ok(!/getAccessToken|EBAY_API|fetch\(|sendPulseEmail|sendActionDigest|brain-safe-act|sendPush|web-push|brain-push|push_subscriptions/i.test(body));
});

// ---------------- source checks: no node:/Deno/https in touched supabase files ----------------
for (const p of [PULSE, SCAN, GAP, UTILS, CORE]) {
  check("no node: imports in " + p, () => assert.ok(!/(from|import)\s*\(?\s*["']node:/.test(read(p))));
}
check("scan module pure: no Deno, no https imports, no client", () => {
  assert.ok(!/\bDeno\b/.test(scanCode));
  assert.ok(!/from\s+["']https?:/.test(scanCode) && !/import\(\s*["']https?:/.test(scanCode));
  assert.ok(!/createClient|fetch\s*\(/.test(scanCode));
  const imports = [...scanCode.matchAll(/^\s*import[^;]*from\s+["']([^"']+)["']/gm)].map((m) => m[1]);
  assert.deepEqual(imports, ["./brainImageGap.ts"]);
});
check("brainImageGap.ts exports kept (p6)", () => {
  for (const k of ["buildImageGap", "buildImageGapFromViewRow", "EBAY_GALLERY_NOT_READ", "DB_GALLERY_UNKNOWN", "VIEW_DO_NOT_LIST_BLOCKED", "VIEW_DO_NOT_LIST_UNKNOWN"]) assert.ok(k in gap, k);
});

// ---------------- theme / lever wiring ----------------
check("THEME_LEVERS.image_draft = image", () => {
  assert.equal(THEME_LEVERS.image_draft, "image");
  assert.equal(leverForTheme("image_draft"), "image");
  assert.ok(/image_draft:\s*"image"/.test(read(CORE)));
});
check("PulseItem theme union includes image_draft", () => {
  const u = read(UTILS);
  const m = u.match(/export type PulseItem = \{[\s\S]*?theme:([\s\S]*?);/);
  assert.ok(m && /\|\s*"image_draft"/.test(m[1]));
});

// ---------------- pure logic ----------------
const ET = "2026-12-10";
const row = (id, o = {}) => ({ product_id: id, missing_primary: false, missing_catalog: false, missing_hover: false, active_variant_count: 1, variants_missing_preview: 0, missing_variant_preview: false, active_gallery_count: 3, ebay_do_not_list: false, ebay_status: "active", ...o });

check("max 3 cap constant + slots", () => {
  assert.equal(scan.IMAGE_DRAFT_DAILY_CAP, 3);
  assert.equal(scan.remainingImageDraftSlots(0), 3);
  assert.equal(scan.remainingImageDraftSlots(2), 1);
  assert.equal(scan.remainingImageDraftSlots(3), 0);
  assert.equal(scan.remainingImageDraftSlots(9), 0);
  assert.equal(scan.remainingImageDraftSlots(null), 0, "unknown count fails closed");
  assert.equal(scan.remainingImageDraftSlots("x"), 0);
  assert.equal(scan.remainingImageDraftSlots(0, 10), 3, "cap can't be raised above 3");
});
check("dedupe key per SKU per day", () => {
  assert.equal(scan.imageDraftDedupeKey("KK-0001", ET), "image_draft:KK-0001:2026-12-10");
  assert.notEqual(scan.imageDraftDedupeKey("KK-0001", ET), scan.imageDraftDedupeKey("KK-0001", "2026-12-11"));
});
check("do-not-list clearance: only === false with no error", () => {
  assert.equal(scan.doNotListCleared({ data: { ebay_do_not_list: false }, error: null }), true);
  assert.equal(scan.doNotListCleared({ data: { ebay_do_not_list: null }, error: null }), false);
  assert.equal(scan.doNotListCleared({ data: { ebay_do_not_list: true }, error: null }), false);
  assert.equal(scan.doNotListCleared({ data: {}, error: null }), false);
  assert.equal(scan.doNotListCleared({ data: null, error: null }), false);
  assert.equal(scan.doNotListCleared({ data: { ebay_do_not_list: false }, error: { message: "boom" } }), false);
  assert.equal(scan.doNotListCleared(null), false);
});
check("nothing found => zero candidates", () => {
  assert.deepEqual(scan.rankImageGapCandidates({ gapRows: [], products: [] }), []);
  assert.deepEqual(scan.rankImageGapCandidates({ gapRows: [row("p1")], products: [{ id: "p1", code: "KK-1" }] }), [], "no gaps => none");
  assert.deepEqual(scan.rankImageGapCandidates({ gapRows: null, products: null }), []);
});
check("rank: ebay_score, then overall_score, then sold_qty_30d; no SKU => dropped", () => {
  const gapRows = [row("a", { missing_primary: true }), row("b", { missing_hover: true }), row("c", { active_gallery_count: 0 }), row("d", { missing_catalog: true }), row("e", { missing_primary: true }), row("f", { missing_primary: true })];
  const products = [{ id: "a", code: "KK-A" }, { id: "b", ebay_sku: "EB-B", code: "KK-B" }, { id: "c", code: "KK-C" }, { id: "d", code: "KK-D" }, { id: "e", code: "KK-E" }, { id: "f", code: null }];
  const heat = [{ sku: "KK-A", ebay_score: 40, overall_score: 90 }, { product_id: "b", sku: "EB-B", ebay_score: null, overall_score: 70 }, { sku: "KK-C", ebay_score: "80" }];
  const workspace = [{ product_id: "d", sold_qty_30d: 5 }, { product_id: "e", sold_qty_30d: "9" }];
  const r = scan.rankImageGapCandidates({ gapRows, products, heat, workspace });
  assert.deepEqual(r.map((c) => c.sku), ["KK-C", "EB-B", "KK-A", "KK-E", "KK-D"]);
  assert.equal(r[0].score_source, "ebay_score");
  assert.equal(r[1].score_source, "overall_score");
  assert.equal(r[3].sold_qty_30d, 9);
});
check("filterNewCandidates drops today's existing keys (idempotent)", () => {
  const r = scan.rankImageGapCandidates({ gapRows: [row("a", { missing_primary: true }), row("b", { missing_primary: true })], products: [{ id: "a", code: "KK-A" }, { id: "b", code: "KK-B" }] });
  const f = scan.filterNewCandidates(r, ["image_draft:KK-A:" + ET], ET);
  assert.deepEqual(f.map((c) => c.sku), ["KK-B"]);
});
check("decision proposed lever image + bell image_draft propose_only", () => {
  const [c] = scan.rankImageGapCandidates({ gapRows: [row("a", { missing_primary: true, variants_missing_preview: 2 })], products: [{ id: "a", code: "KK-A" }] });
  const { decision, bell } = scan.buildImageDraftRows(c, ET);
  assert.equal(decision.status, "proposed");
  assert.equal(decision.lever, "image");
  assert.equal(decision.usage_class, "light");
  assert.equal(decision.dedupe_key, "image_draft:KK-A:" + ET);
  validateDecisionInsert(decision);
  assert.equal(bell.theme, "image_draft");
  assert.equal(bell.dedupe_key, decision.dedupe_key);
  assert.equal(bell.created_for_date, ET);
  assert.equal(bell.payload.propose_only, true);
  assert.equal(bell.payload.apply, false);
  assert.ok(!/https?:|www\./.test(JSON.stringify({ decision, bell })), "no URLs");
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
