#!/usr/bin/env node
// KK Brain listing acts -- undo self-test (brain/14-listing-acts phase 8).
// Run: node scripts/brain/14-listing-acts-p8-selftest.mjs  (Node 24 runs the .ts modules directly)
// Pure-module tests of evaluateListingUndo / checkLiveMatchesApplied / buildUndoActRow in
// _shared/brainListingAct.ts plus a source scan of brain-safe-act/index.ts (that edge file uses
// Deno, so it is read as text and syntax-checked after type stripping, never imported).
// No network, no DB, no secrets. Exits 1 on any failure.

import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { stripTypeScriptTypes } from "node:module";
import { fileURLToPath } from "node:url";
import * as act from "../../supabase/functions/_shared/brainListingAct.ts";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const FN_DIR = join(ROOT, "supabase", "functions");
const read = (rel) => readFileSync(join(ROOT, rel), "utf8");
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");

const MOD = stripComments(read("supabase/functions/_shared/brainListingAct.ts"));
const IDX_SRC = read("supabase/functions/brain-safe-act/index.ts");
const IDX = stripComments(IDX_SRC);

let failed = 0, passed = 0;
function check(name, fn) {
  try { fn(); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
function fnBody(src, name) {
  const start = src.search(new RegExp("(async\\s+)?function\\s+" + name + "\\s*\\("));
  assert.ok(start >= 0, "function " + name + " not found");
  const rest = src.slice(start + 10);
  const next = rest.search(/\n(async\s+)?function\s+\w+\s*\(|\nDeno\.serve\(/);
  return src.slice(start, next >= 0 ? start + 10 + next : src.length);
}
const REFUSALS = [];
function refused(r, code) {
  assert.equal(r.ok, false, "expected a refusal, got ok");
  if (code) assert.equal(r.code, code, "code " + r.code + " (" + r.reason + ")");
  assert.ok(typeof r.reason === "string" && r.reason.trim().length > 0, "refusal " + r.code + " has no reason");
  REFUSALS.push(r);
  return r;
}

// ---------------------------------------------------------------- fixtures
const NOW = new Date("2026-12-09T12:00:00Z");
const PID = "11111111-1111-4111-8111-111111111111";
const ACT = "22222222-2222-4222-8222-222222222222";
const DEC = "33333333-3333-4333-8333-333333333333";
const NOTE = "44444444-4444-4444-8444-444444444444";
const baseAct = () => ({
  id: ACT, notification_id: NOTE, act_type: act.LISTING_ACT_TYPE, status: "applied", lever: "ebay_title",
  sku: "KK-0100", product_id: PID, before_text: "Old Title Keychain", after_text: "Cute Cat Keychain Charm Gift",
  undo_of: null, created_at: "2026-12-08T12:00:00Z", decision_id: DEC,
});
const okLookup = () => ({ row: { id: PID, code: "KK-0100", ebay_do_not_list: false, ebay_item_group_key: null }, error: null });
const okInput = (over = {}) => ({
  requestBody: { mode: "listing_undo", act_log_id: ACT },
  actRow: baseAct(), actRowError: null, priorUndos: { rows: [], error: null },
  guardLookup: okLookup(), gate: { ok: true }, now: NOW, ...over,
});

// ---------------------------------------------------------------- source: pure module
check("module: still pure (no Deno / URL / node: / fetch / client)", () => {
  assert.ok(!/\bDeno\b/.test(MOD));
  assert.ok(!/from\s+["']https?:/.test(MOD) && !/["']node:/.test(MOD));
  assert.ok(!/\bfetch\s*\(/.test(MOD) && !/createClient|\.from\(\s*["']/.test(MOD));
});
check("module: never names an end/delete action as a value", () => assert.ok(!/["'](withdraw|withdraw_group|delete_item|delete_offer|delete_item_group)["']/.test(MOD)));
check("module: exports undo API; p7 LISTING_MODES unchanged", () => {
  assert.equal(act.LISTING_UNDO_MODE, "listing_undo");
  assert.equal(act.LISTING_UNDO_WINDOW_MS, 7 * 24 * 60 * 60 * 1000);
  for (const f of ["evaluateListingUndo", "checkLiveMatchesApplied", "buildUndoActRow"]) assert.equal(typeof act[f], "function", f);
  assert.deepEqual([...act.LISTING_MODES], ["listing_preview", "listing_confirm"]);
});
check("no node: import anywhere under supabase/functions", () => {
  const walk = (d) => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
  for (const f of walk(FN_DIR).filter((f) => f.endsWith(".ts"))) {
    assert.ok(!/from\s+["']node:|import\(\s*["']node:/.test(readFileSync(f, "utf8")), "node: import in " + f);
  }
});

// ---------------------------------------------------------------- evaluateListingUndo
check("undo: happy path plans the restore", () => {
  const p = act.evaluateListingUndo(okInput());
  assert.equal(p.ok, true, JSON.stringify(p));
  assert.equal(p.actLogId, ACT); assert.equal(p.lever, "ebay_title"); assert.equal(p.field, "title");
  assert.equal(p.sku, "KK-0100"); assert.equal(p.productId, PID); assert.equal(p.decisionId, DEC);
  assert.equal(p.notificationId, NOTE);
  assert.equal(p.appliedText, "Cute Cat Keychain Charm Gift"); assert.equal(p.restoreText, "Old Title Keychain");
});
check("undo: refuses image keys and end-listing actions in the request", () => {
  refused(act.evaluateListingUndo(okInput({ requestBody: { mode: "listing_undo", act_log_id: ACT, imageUrls: ["x"] } })), "image_urls_not_allowed");
  refused(act.evaluateListingUndo(okInput({ requestBody: { mode: "listing_undo", act_log_id: ACT, action: "withdraw" } })), "end_listing_not_allowed");
  refused(act.evaluateListingUndo(okInput({ requestBody: { mode: "listing_undo", act_log_id: ACT, action: "delete_item" } })), "end_listing_not_allowed");
});
check("undo: act row lookup error / missing fail closed", () => {
  refused(act.evaluateListingUndo(okInput({ actRowError: { message: "boom" } })), "act_lookup_failed");
  refused(act.evaluateListingUndo(okInput({ actRow: null })), "act_not_found");
});
check("undo: only applied, non-undo listing text acts", () => {
  refused(act.evaluateListingUndo(okInput({ actRow: { ...baseAct(), act_type: "ebay_qty_lower" } })), "not_listing_act");
  refused(act.evaluateListingUndo(okInput({ actRow: { ...baseAct(), undo_of: ACT.replace("2222", "9999") } })), "undo_of_undo");
  refused(act.evaluateListingUndo(okInput({ actRow: { ...baseAct(), status: "undone" } })), "already_undone");
  for (const s of ["previewed", "failed", null]) refused(act.evaluateListingUndo(okInput({ actRow: { ...baseAct(), status: s } })), "not_applied");
});
check("undo: 7 days or older refuses", () => {
  refused(act.evaluateListingUndo(okInput({ actRow: { ...baseAct(), created_at: "2026-12-02T12:00:00Z" } })), "undo_window_expired");
  refused(act.evaluateListingUndo(okInput({ actRow: { ...baseAct(), created_at: "2026-11-20T12:00:00Z" } })), "undo_window_expired");
});
check("undo: just inside 7 days is allowed", () => {
  const p = act.evaluateListingUndo(okInput({ actRow: { ...baseAct(), created_at: "2026-12-02T12:00:01Z" } }));
  assert.equal(p.ok, true, JSON.stringify(p));
  refused(act.evaluateListingUndo(okInput({ actRow: { ...baseAct(), created_at: "not a date" } })), "act_date_unknown");
  refused(act.evaluateListingUndo(okInput({ actRow: { ...baseAct(), created_at: null } })), "act_date_unknown");
});
check("undo: lever / texts / sku / product must be usable", () => {
  refused(act.evaluateListingUndo(okInput({ actRow: { ...baseAct(), lever: "price" } })));
  refused(act.evaluateListingUndo(okInput({ actRow: { ...baseAct(), after_text: "  " } })), "empty_text");
  refused(act.evaluateListingUndo(okInput({ actRow: { ...baseAct(), before_text: null } })), "nothing_to_restore");
  refused(act.evaluateListingUndo(okInput({ actRow: { ...baseAct(), before_text: "" } })), "nothing_to_restore");
  refused(act.evaluateListingUndo(okInput({ actRow: { ...baseAct(), lever: "ebay_aspects", after_text: '{"Color":["Red"]}', before_text: "not json" } })), "nothing_to_restore");
  refused(act.evaluateListingUndo(okInput({ actRow: { ...baseAct(), sku: " " } })), "no_ebay_sku");
  refused(act.evaluateListingUndo(okInput({ actRow: { ...baseAct(), product_id: null } })), "product_not_found");
});
check("undo: earlier undo / unread undo lookup refuse", () => {
  refused(act.evaluateListingUndo(okInput({ priorUndos: { rows: [{ id: "x" }], error: null } })), "already_undone");
  refused(act.evaluateListingUndo(okInput({ priorUndos: { rows: null, error: { message: "boom" } } })), "undo_lookup_failed");
  refused(act.evaluateListingUndo(okInput({ priorUndos: null })), "undo_lookup_failed");
});
check("undo: do-not-list fails closed (true, null, lookup error, missing)", () => {
  refused(act.evaluateListingUndo(okInput({ guardLookup: { row: { ...okLookup().row, ebay_do_not_list: true }, error: null } })));
  refused(act.evaluateListingUndo(okInput({ guardLookup: { row: { ...okLookup().row, ebay_do_not_list: null }, error: null } })));
  refused(act.evaluateListingUndo(okInput({ guardLookup: { row: null, error: "db down" } })));
  refused(act.evaluateListingUndo(okInput({ guardLookup: null })));
  refused(act.evaluateListingUndo(okInput({ guardLookup: { row: { ...okLookup().row, code: "KK-0025" }, error: null } })));
});
check("undo: variation group and deny-list restore text refuse", () => {
  refused(act.evaluateListingUndo(okInput({ guardLookup: { row: { ...okLookup().row, ebay_item_group_key: "G1" }, error: null } })));
  refused(act.evaluateListingUndo(okInput({ actRow: { ...baseAct(), before_text: "Trader Joe's Mini Tote" } })), "deny_list_wording");
  refused(act.evaluateListingUndo(okInput({ guardLookup: { row: { ...okLookup().row, id: "55555555-5555-4555-8555-555555555555" }, error: null } })), "preview_mismatch");
});
check("undo: settings / cap gate fails closed", () => {
  refused(act.evaluateListingUndo(okInput({ gate: null })), "settings_unavailable");
  refused(act.evaluateListingUndo(okInput({ gate: { ok: false, code: "kill_switch_off", reason: "off" } })), "kill_switch_off");
  refused(act.evaluateListingUndo(okInput({ gate: { ok: false, code: "act_type_disabled", reason: "disabled" } })), "act_type_disabled");
  refused(act.evaluateListingUndo(okInput({ gate: { ok: false, code: "daily_cap_reached", reason: "cap" } })), "daily_cap_reached");
});

// ---------------------------------------------------------------- live text + update body + rows
check("live text must still equal after_text", () => {
  assert.equal(act.checkLiveMatchesApplied("ebay_title", "Cute  Cat Keychain Charm Gift ", "Cute Cat Keychain Charm Gift"), null);
  refused(act.checkLiveMatchesApplied("ebay_title", "Someone Edited This", "Cute Cat Keychain Charm Gift"), "live_text_changed");
  refused(act.checkLiveMatchesApplied("ebay_title", null, "Cute Cat Keychain Charm Gift"), "live_text_unknown");
  assert.equal(act.checkLiveMatchesApplied("ebay_aspects", '{"Color":["Red"],"Brand":["KK"]}', '{"Brand":["KK"],"Color":["Red"]}'), null);
  refused(act.checkLiveMatchesApplied("ebay_aspects", '{"Color":["Blue"]}', '{"Color":["Red"]}'), "live_text_changed");
});
check("live read: readLiveListing gives live text + qty; failure refuses", () => {
  const ok = act.readLiveListing({ success: true, item: { product: { title: "Cute Cat Keychain Charm Gift" }, availability: { shipToLocationAvailability: { quantity: 3 } } } }, "ebay_title");
  assert.equal(ok.ok, true); assert.equal(ok.beforeText, "Cute Cat Keychain Charm Gift"); assert.equal(ok.quantity, 3);
  refused(act.readLiveListing({ success: false, error: "x" }, "ebay_title"), "get_item_failed");
});
check("restore body: exactly one text field (before_text) + live qty, no images", () => {
  const p = act.evaluateListingUndo(okInput());
  const b = act.buildUpdateItemBody({ sku: p.sku, lever: p.lever, afterText: p.restoreText, quantity: 3 });
  assert.equal(b.ok, true);
  assert.deepEqual(b.body, { action: "update_item", sku: "KK-0100", product: { title: "Old Title Keychain", quantity: 3 } });
  assert.equal(act.assertSafeUpdateBody(b.body), null);
});
check("undo act rows: undo_of, before = live text, after = restored text", () => {
  const p = act.evaluateListingUndo(okInput());
  const ok = act.buildUndoActRow({ status: "applied", plan: p, liveText: "Cute Cat Keychain Charm Gift", createdBy: "u1" });
  assert.equal(ok.undo_of, ACT); assert.equal(ok.status, "applied"); assert.equal(ok.act_type, act.LISTING_ACT_TYPE);
  assert.equal(ok.before_text, "Cute Cat Keychain Charm Gift"); assert.equal(ok.after_text, "Old Title Keychain");
  assert.equal(ok.lever, "ebay_title"); assert.equal(ok.decision_id, DEC); assert.equal(ok.error, null);
  assert.equal(ok.notification_id, NOTE); assert.equal(ok.product_id, PID);
  const bad = act.buildUndoActRow({ status: "failed", plan: p, liveText: "Cute Cat Keychain Charm Gift", createdBy: "u1", error: "undo_failed: HTTP 500" });
  assert.equal(bad.status, "failed"); assert.equal(bad.after_text, "Cute Cat Keychain Charm Gift"); assert.equal(bad.error, "undo_failed: HTTP 500");
  assert.ok(!("before_qty" in ok) && !("after_qty" in ok));
});

// ---------------------------------------------------------------- source: brain-safe-act
check("index: listing_undo in Mode, dispatch, and invalid_mode message", () => {
  assert.ok(/type Mode = [^;]*"listing_undo"/.test(IDX));
  assert.ok(/body\?\.mode === "listing_undo"\s*\?\s*"listing_undo"/.test(IDX));
  assert.ok(/mode === "listing_undo"\)\s*\{\s*return await handleListingUndo\(/.test(IDX));
  assert.ok(/"listing_confirm" or "listing_undo"/.test(IDX));
});
const UNDO = (() => { try { return fnBody(IDX, "handleListingUndo"); } catch { return ""; } })();
check("index: handleListingUndo exists and uses the pure rules", () => {
  assert.ok(UNDO.length > 0);
  assert.ok(/checkListingRequest\(body\)/.test(UNDO));
  assert.ok(/evaluateListingUndo\(/.test(UNDO) && /checkLiveMatchesApplied\(/.test(UNDO) && /buildUndoActRow\(/.test(UNDO));
  assert.ok(/UUID_RE\.test\(actLogId\)/.test(UNDO));
});
check("index: undo re-reads do-not-list, settings/cap, and earlier undos (fail closed)", () => {
  assert.ok(/loadListingGuardRow\(service, productId\)/.test(UNDO));
  assert.ok(/loadActGate\(service, LISTING_ACT_TYPE\)/.test(UNDO));
  assert.ok(/\.eq\("undo_of", actLogId\)/.test(UNDO));
  assert.ok(UNDO.indexOf("evaluateListingUndo(") < UNDO.indexOf("callManageListing("), "eBay call before checks");
});
check("index: get_item before update_item; live drift check before the write", () => {
  const getAt = UNDO.indexOf('action: "get_item"');
  const driftAt = UNDO.indexOf("checkLiveMatchesApplied(");
  const buildAt = UNDO.indexOf("buildUpdateItemBody(");
  const putAt = UNDO.indexOf("callManageListing(ctx, built.body)");
  assert.ok(getAt > 0 && driftAt > getAt && buildAt > driftAt && putAt > buildAt, [getAt, driftAt, buildAt, putAt].join(","));
  assert.ok(/afterText: plan\.restoreText/.test(UNDO), "restore must send before_text");
  assert.equal((UNDO.match(/callManageListing\(/g) || []).length, 2, "exactly get_item + one update_item");
});
check("index: new act row with undo_of; original marked undone only from applied", () => {
  assert.ok(/\.update\(\{ status: "undone" \}\)\s*\.eq\("id", plan\.actLogId\)\s*\.eq\("status", "applied"\)/.test(UNDO));
  assert.ok(/buildUndoActRow\(\{ status: "applied"/.test(UNDO) && /buildUndoActRow\(\{ status: "failed"/.test(UNDO));
  assert.ok(/tripAfterWriteFailures\(service, "listing_undo"/.test(UNDO));
});
check("index: decision acted -> reverted only via transitionDecision; experiment reverted", () => {
  assert.ok(/transitionDecision\(service, plan\.decisionId, "reverted"/.test(UNDO));
  assert.ok(/canMove\(current, "reverted"\)/.test(UNDO));
  assert.ok(!/from\("brain_decisions"\)\s*\.(delete|update)\(/.test(UNDO), "no direct decision delete/update");
  assert.ok(/from\("brain_experiments"\)[\s\S]*status: "reverted"[\s\S]*\.eq\("status", "active"\)/.test(UNDO));
});
check("index: undo never ends a listing and never sends images", () => {
  assert.ok(!/withdraw|delete_item|delete_offer|update_item_group|imageUrls|image_urls/i.test(UNDO));
  assert.ok(!/withdraw|delete_item|delete_offer|update_item_group/.test(IDX));
  assert.ok(!/imageUrls|image_urls/i.test(IDX));
});
check("index: still one guard-checked route to ebay-manage-listing; no node: import", () => {
  assert.equal((IDX.match(/functions\/v1\/\$\{LISTING_FN\}/g) || []).length, 1);
  assert.ok(!/from\s+["']node:/.test(IDX_SRC));
});
check("index: parses after type stripping (node --check)", () => {
  const js = stripTypeScriptTypes(IDX_SRC, { mode: "strip" });
  const dir = mkdtempSync(join(tmpdir(), "kk14p8-"));
  try {
    const f = join(dir, "index.mjs");
    writeFileSync(f, js);
    const r = spawnSync(process.execPath, ["--check", f], { encoding: "utf8" });
    assert.equal(r.status, 0, (r.stderr || "").slice(0, 400));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
check("pure module parses after type stripping (node --check)", () => {
  const js = stripTypeScriptTypes(read("supabase/functions/_shared/brainListingAct.ts"), { mode: "strip" });
  const dir = mkdtempSync(join(tmpdir(), "kk14p8-"));
  try {
    const f = join(dir, "m.mjs"); writeFileSync(f, js);
    const r = spawnSync(process.execPath, ["--check", f], { encoding: "utf8" });
    assert.equal(r.status, 0, (r.stderr || "").slice(0, 400));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
check("every refusal seen has a reason; every undo code is in REFUSAL_REASONS", () => {
  assert.ok(REFUSALS.length > 20);
  for (const c of ["invalid_act_log_id", "act_lookup_failed", "act_not_found", "not_listing_act", "undo_of_undo", "already_undone", "not_applied",
    "act_date_unknown", "undo_window_expired", "nothing_to_restore", "undo_lookup_failed", "live_text_unknown", "live_text_changed"]) {
    assert.ok(typeof act.REFUSAL_REASONS[c] === "string" && act.REFUSAL_REASONS[c].trim(), c);
  }
});

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
