#!/usr/bin/env node
// KK Brain listing acts -- preview / confirm self-test (brain/14-listing-acts phase 7).
// Run: node scripts/brain/14-listing-acts-p7-selftest.mjs  (Node 24 runs the .ts modules directly)
// Pure-module tests of _shared/brainListingAct.ts plus a source scan of brain-safe-act/index.ts
// (that edge file uses Deno, so it is read as text, never imported). No network, no DB, no secrets.
// Exits 1 on any failure.

import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as act from "../../supabase/functions/_shared/brainListingAct.ts";
import { leverForTheme, THEME_LEVERS, isTestKey } from "../../supabase/functions/_shared/brainLogCore.ts";
import { windowFor } from "../../supabase/functions/_shared/brainExperimentCore.ts";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const FN_DIR = join(ROOT, "supabase", "functions");
const read = (rel) => readFileSync(join(ROOT, rel), "utf8");
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");

const MOD_SRC = read("supabase/functions/_shared/brainListingAct.ts");
const MOD = stripComments(MOD_SRC);
const IDX_SRC = read("supabase/functions/brain-safe-act/index.ts");
const IDX = stripComments(IDX_SRC);
const PULSE = read("supabase/functions/_shared/brainPulseUtils.ts");
const LOGCORE = read("supabase/functions/_shared/brainLogCore.ts");

let failed = 0, passed = 0;
function check(name, fn) {
  try { fn(); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}

/** Body of `function <name>(` up to the next top-level function. */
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
  assert.equal(typeof r.reason, "string");
  assert.ok(r.reason.trim().length > 0, "refusal " + r.code + " has no reason");
  REFUSALS.push(r);
  return r;
}

// ---------------------------------------------------------------- source: pure module
check("module: no Deno", () => assert.ok(!/\bDeno\b/.test(MOD)));
check("module: no URL imports", () => assert.ok(!/from\s+["']https?:/.test(MOD) && !/import\(\s*["']https?:/.test(MOD)));
check("module: no node: imports", () => assert.ok(!/["']node:/.test(MOD)));
check("module: imports only pure ./ siblings", () => {
  const froms = [...MOD.matchAll(/from\s+["']([^"']+)["']/g)].map((m) => m[1]);
  const allowed = new Set(["./brainListingGuard.ts", "./brainListingDraft.ts", "./brainImageGap.ts", "./brainExperimentCore.ts", "./brainLogCore.ts", "./ebayDescriptionTheme.ts"]);
  assert.ok(froms.length > 0);
  for (const f of froms) assert.ok(allowed.has(f), "unexpected import " + f);
});
check("module: no fetch / client / network", () => {
  assert.ok(!/\bfetch\s*\(/.test(MOD));
  assert.ok(!/createClient|\.from\(\s*["']|XMLHttpRequest|WebSocket/.test(MOD));
});
check("module: never names an end/delete action as a value", () => assert.ok(!/["'](withdraw|withdraw_group|delete_item|delete_offer|delete_item_group)["']/.test(MOD)));
check("module: experiment window comes only from windowFor('title')", () => {
  assert.ok(/windowFor\(LISTING_EXPERIMENT_LEVER\)/.test(MOD));
  assert.ok(!/window_?[dD]ays\s*[:=]\s*1[04]\b/.test(MOD), "hardcoded 10/14 window");
  assert.equal(act.LISTING_EXPERIMENT_LEVER, "title");
});
check("no node: import anywhere under supabase/functions", () => {
  const walk = (d) => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
  for (const f of walk(FN_DIR).filter((f) => f.endsWith(".ts"))) {
    assert.ok(!/from\s+["']node:|import\(\s*["']node:/.test(readFileSync(f, "utf8")), "node: import in " + f);
  }
});

// ---------------------------------------------------------------- theme wiring
check("theme: listing_draft on PulseItem['theme']", () => assert.ok(/\|\s*"listing_draft"/.test(PULSE)));
check("theme: THEME_LEVERS.listing_draft in brainLogCore", () => {
  assert.ok(/listing_draft:\s*"title"/.test(LOGCORE));
  assert.equal(THEME_LEVERS.listing_draft, "title");
  assert.equal(leverForTheme("listing_draft"), "title");
  assert.equal(act.LISTING_THEME, "listing_draft");
});
check("theme: earlier themes unchanged", () => {
  const map = { stock_sync: "qty", multi_buy: "promo", listing_health: "listing", ads: "ads", soft_profit: "price", velocity: "price",
    revive: "relist", support: "support", gates: "gates", experiment: "learning", health: "health", restock: "restock_parcel" };
  for (const [t, l] of Object.entries(map)) assert.equal(leverForTheme(t), l, t);
  // +1 = listing_draft (this plan). bundle_draft (brain/15 phase 6) and price_draft (brain/16 phase 6) are added later.
  assert.equal(Object.keys(THEME_LEVERS).filter((k) => k !== "bundle_draft" && k !== "price_draft").length, Object.keys(map).length + 1);
});

// ---------------------------------------------------------------- source: brain-safe-act
check("index: modes listing_preview + listing_confirm in Mode and dispatch", () => {
  assert.ok(/type Mode = [^;]*"listing_preview"[^;]*"listing_confirm"/.test(IDX));
  assert.ok(/body\?\.mode === "listing_preview"/.test(IDX) && /body\?\.mode === "listing_confirm"/.test(IDX));
  assert.ok(/mode === "listing_preview"\)\s*\{\s*return await handleListingPreview\(/.test(IDX));
  assert.ok(/mode === "listing_confirm"\)\s*\{\s*return await handleListingConfirm\(/.test(IDX));
});
check("index: imports the pure module (no recreated settings/log modules)", () => {
  assert.ok(/from "\.\.\/_shared\/brainListingAct\.ts"/.test(IDX));
  assert.ok(/from "\.\.\/_shared\/brainLog\.ts"/.test(IDX) && /from "\.\.\/_shared\/brainGovernor\.ts"/.test(IDX));
  assert.ok(/from "\.\.\/_shared\/brainExperiment\.ts"/.test(IDX));
  assert.ok(!/from\s+["']node:/.test(IDX));
});
check("index: never sends images, never ends or deletes a listing", () => {
  assert.ok(!/imageUrls|image_urls/i.test(IDX), "image key in brain-safe-act");
  assert.ok(!/withdraw|delete_item|delete_offer|update_item_group/.test(IDX), "end/delete action in brain-safe-act");
});
check("index: only route to ebay-manage-listing is guard-checked callManageListing", () => {
  const calls = IDX.match(/functions\/v1\/\$\{LISTING_FN\}/g) || [];
  assert.equal(calls.length, 1);
  const body = fnBody(IDX, "callManageListing");
  assert.ok(/checkEbayAction\(body\.action\)/.test(body));
  assert.ok(body.indexOf("checkEbayAction") < body.indexOf("fetch("));
  assert.ok(/const LISTING_FN = "ebay-manage-listing"/.test(IDX));
});
check("index: preview writes are DB-only; only eBay call is a read-only get_item via callManageListing", () => {
  const body = fnBody(IDX, "handleListingPreview");
  assert.ok(!/fetch\(|getAccessToken|ebayInventoryFetch|EBAY_API|INV_API/.test(body));
  const calls = body.match(/callManageListing\([^;]*\)/g) || [];
  assert.equal(calls.length, 1, "preview makes at most one eBay call");
  assert.ok(/action: "get_item"/.test(calls[0]), "preview eBay call is get_item");
  assert.ok(!/update_item|create_item|publish|withdraw|delete_item/.test(body), "preview never writes to eBay");
  assert.ok(/planTextPreview\(/.test(body) && /planImageGapPreview\(/.test(body));
  assert.ok(/loadListingGuardRow\(/.test(body) && /loadActGate\(service, LISTING_ACT_TYPE\)/.test(body));
  assert.ok(/status", "previewed"/.test(body), "re-uses one previewed row per bell");
  assert.ok(/writeListingBell\(/.test(body));
});
check("index: bell carries decision_id + idempotent dedupe_key", () => {
  const body = fnBody(IDX, "writeListingBell");
  assert.ok(body.indexOf("insertDecision(") < body.indexOf(".upsert("), "decision before bell");
  assert.ok(/\{ \.\.\.bell, decision_id: decisionId \}/.test(body));
  assert.ok(/onConflict: "dedupe_key", ignoreDuplicates: true/.test(body));
});
check("index: confirm runs every check before the first eBay call", () => {
  const body = fnBody(IDX, "handleListingConfirm");
  const firstCall = body.indexOf("callManageListing(");
  assert.ok(firstCall > 0);
  for (const needle of ["loadListingGuardRow(", "loadActGate(service, LISTING_ACT_TYPE)", "\"brain_experiments\"", "OPEN_EXPERIMENT_STATUSES", "evaluateListingConfirm(", "if (!plan.ok) return refuseListing("]) {
    const i = body.indexOf(needle);
    assert.ok(i >= 0 && i < firstCall, needle + " must come before the eBay call");
  }
  const getIdx = body.indexOf('action: "get_item"');
  const buildIdx = body.indexOf("buildUpdateItemBody(");
  const putIdx = body.indexOf("callManageListing(ctx, built.body)");
  assert.ok(getIdx > 0 && getIdx < buildIdx && buildIdx < putIdx, "get_item -> build -> update_item");
  assert.ok(/if \(!live\.ok\) return refuseListing\(/.test(body), "abort unless get_item worked");
  assert.ok(/isNoChange\(/.test(body));
  assert.equal((body.match(/callManageListing\(/g) || []).length, 2, "exactly get_item + update_item");
});
check("index: confirm logs text act row, decision, experiment, kill-switch streak", () => {
  const body = fnBody(IDX, "handleListingConfirm");
  assert.ok(/buildConfirmActRow\(\{ status: "applied"/.test(body) && /buildConfirmActRow\(\{ status: "failed"/.test(body));
  assert.ok(/transitionDecision\(service, plan\.decisionId, "acted"/.test(body));
  assert.ok(/transitionDecision\(service, plan\.decisionId, "failed"/.test(body));
  assert.ok(/buildExperimentPlan\(/.test(body) && /proposeExperiment\(/.test(body) && /activateExperiment\(/.test(body));
  assert.ok(/window_days: ep\.windowDays/.test(body));
  assert.ok(/tripAfterWriteFailures\(service, "listing_confirm"/.test(body));
});
check("index: every refusal in the listing handlers carries a reason", () => {
  for (const name of ["handleListingPreview", "handleListingConfirm"]) {
    const body = fnBody(IDX, name);
    const raw = [...body.matchAll(/\brefuse\(\s*([^,]+),\s*([^,)]+)/g)];
    for (const m of raw) {
      const reason = m[2].trim();
      assert.ok(/^"[^"]+/.test(reason) || /^w\.reason$/.test(reason), name + ": refuse(" + m[1] + ") reason " + reason);
    }
    const viaListing = (body.match(/refuseListing\(/g) || []).length;
    assert.ok(viaListing > 0);
  }
  assert.ok(/return refuse\(r\.code, r\.reason,/.test(fnBody(IDX, "refuseListing")));
});

// ---------------------------------------------------------------- pure: fixtures
const PID = "11111111-2222-4333-8444-555555555555";
const OK_LOOKUP = { row: { id: PID, code: "KK-0069", ebay_do_not_list: false, ebay_item_group_key: null } };
const PRODUCT = { id: PID, code: "KK-0069", name: "Cute Frog Plush Keychain", ebay_sku: "KK-0069", ebay_category_id: "1" };
const VARIANTS = [{ title: "Green", sku: "KK-0069-G", option_name: "Color", option_value: "Green" }];
const GATE_OK = { ok: true };
const DATE = "2026-12-08";
const textIn = (over = {}) => ({ requestBody: {}, lever: "ebay_title", guardLookup: OK_LOOKUP, gate: GATE_OK, product: PRODUCT, variants: VARIANTS, etDate: DATE, ...over });

// ---------------------------------------------------------------- pure: preview
check("preview: template title -> previewed act row + listing_draft bell + proposed decision", () => {
  const p = act.planTextPreview(textIn());
  assert.equal(p.ok, true, p.reason);
  assert.equal(p.kind, "text");
  assert.equal(p.bell.theme, "listing_draft");
  assert.ok(p.dedupeKey.startsWith(DATE + ":listing-draft-ebay_title-KK-0069-"));
  assert.equal(p.bell.dedupe_key, p.dedupeKey);
  assert.equal(p.decision.dedupe_key, p.dedupeKey, "decision keyed by the bell key");
  assert.equal(p.decision.status, "proposed");
  assert.equal(p.decision.lever, "title");
  assert.equal(p.decision.is_test, false);
  assert.deepEqual(p.actRow, { act_type: "ebay_listing_text", status: "previewed", product_id: PID, sku: "KK-0069", lever: "ebay_title", before_text: null, after_text: p.afterText });
  assert.ok(p.afterText.includes("Frog"));
  assert.equal(p.bell.payload.propose_only, false);
  assert.ok(!/imageUrls/i.test(JSON.stringify(p)));
});
check("preview: idempotent dedupe_key (same text same key, new text new key)", () => {
  const a = act.planTextPreview(textIn()), b = act.planTextPreview(textIn());
  assert.equal(a.dedupeKey, b.dedupeKey);
  const c = act.planTextPreview(textIn({ afterText: "Frog Plush Keychain Bag Charm Green" }));
  assert.equal(c.ok, true);
  assert.notEqual(c.dedupeKey, a.dedupeKey);
  assert.equal(c.draftSource, "owner_edit");
});
check("preview: is_test -> smoke key and test decision", () => {
  const p = act.planTextPreview(textIn({ isTest: true }));
  assert.ok(isTestKey(p.dedupeKey));
  assert.equal(p.decision.is_test, true);
  assert.equal(p.bell.payload.is_test, true);
});
check("preview: description and aspects levers", () => {
  const d = act.planTextPreview(textIn({ lever: "ebay_description" }));
  assert.equal(d.ok, true, d.reason); assert.equal(d.field, "description");
  const a = act.planTextPreview(textIn({ lever: "ebay_aspects" }));
  assert.equal(a.ok, true, a.reason); assert.equal(a.field, "aspects");
  assert.deepEqual(JSON.parse(a.afterText), { Color: ["Green"] });
  const e = act.planTextPreview(textIn({ lever: "ebay_aspects", afterText: { Color: "Blue", Material: ["Plush"] } }));
  assert.equal(e.ok, true); assert.deepEqual(JSON.parse(e.afterText), { Color: ["Blue"], Material: ["Plush"] });
});
check("preview refusals: settings gate fails closed", () => {
  refused(act.planTextPreview(textIn({ gate: null })), "settings_unavailable");
  refused(act.planTextPreview(textIn({ gate: { ok: false, code: "settings_unavailable", reason: "Brain settings are unreadable." } })), "settings_unavailable");
  refused(act.planTextPreview(textIn({ gate: { ok: false, code: "kill_switch_off", reason: "" } })), "kill_switch_off");
  refused(act.planTextPreview(textIn({ gate: { ok: false, code: "act_type_disabled", reason: "Act type ebay_listing_text is not enabled." } })), "act_type_disabled");
  refused(act.planTextPreview(textIn({ gate: { ok: false, code: "daily_cap_reached", reason: "Daily cap reached (3/3)." } })), "daily_cap_reached");
});
check("preview refusals: do-not-list fails closed", () => {
  refused(act.planTextPreview(textIn({ guardLookup: { row: null, error: { message: "boom" } } })), "do_not_list_lookup_error");
  refused(act.planTextPreview(textIn({ guardLookup: { row: { ...OK_LOOKUP.row, ebay_do_not_list: true } } })), "ebay_do_not_list");
  refused(act.planTextPreview(textIn({ guardLookup: { row: { ...OK_LOOKUP.row, ebay_do_not_list: null } } })), "do_not_list_unknown");
  refused(act.planTextPreview(textIn({ guardLookup: { row: { ...OK_LOOKUP.row, code: "KK-0034" } } })), "do_not_list_code");
  refused(act.planTextPreview(textIn({ guardLookup: null })), "do_not_list_lookup_missing");
  refused(act.planTextPreview(textIn({ guardLookup: { row: { ...OK_LOOKUP.row, ebay_item_group_key: "G1" } } })), "variation_group_not_supported");
});
check("preview refusals: lever, images, end-listing, wording, length, sku", () => {
  refused(act.planTextPreview(textIn({ lever: "ebay_price" })), "lever_not_allowed");
  refused(act.planTextPreview(textIn({ lever: ["ebay_title", "ebay_description"] })), "lever_must_be_exactly_one");
  refused(act.planTextPreview(textIn({ lever: undefined })), "lever_missing");
  refused(act.planTextPreview(textIn({ requestBody: { imageUrls: ["https://x/a.jpg"] } })), "image_urls_not_allowed");
  refused(act.planTextPreview(textIn({ requestBody: { product: { images: ["a"] } } })), "image_urls_not_allowed");
  refused(act.planTextPreview(textIn({ requestBody: { action: "withdraw" } })), "end_listing_not_allowed");
  refused(act.planTextPreview(textIn({ requestBody: { ebay_action: "delete_item" } })), "end_listing_not_allowed");
  refused(act.planTextPreview(textIn({ afterText: "Heads I Get Tails coin" })), "deny_list_wording");
  refused(act.planTextPreview(textIn({ afterText: "Trader Joe's mini tote" })), "deny_list_wording");
  refused(act.planTextPreview(textIn({ afterText: "x".repeat(81) })), "title_too_long");
  refused(act.planTextPreview(textIn({ product: { ...PRODUCT, ebay_sku: null } })), "no_ebay_sku");
  refused(act.planTextPreview(textIn({ product: null })), "product_not_found");
  refused(act.planTextPreview(textIn({ lever: "ebay_aspects", afterText: "[1,2]" })), "aspects_invalid");
  refused(act.planTextPreview(textIn({ product: { ...PRODUCT, name: "" } })), "draft_refused");
  refused(act.planTextPreview(textIn({ etDate: "12/08/2026" })), "invalid_date");
});
check("preview: owner text strips URLs, never stores image links", () => {
  const p = act.planTextPreview(textIn({ lever: "ebay_description", afterText: "Soft frog. See https://evil.example/x.jpg now" }));
  assert.equal(p.ok, true);
  assert.ok(!/https?:/.test(p.afterText));
});

// ---------------------------------------------------------------- pure: image gap
const GAP_PRODUCT = { id: PID, code: "KK-0069", ebay_sku: "KK-0069", catalog_image_url: "", primary_image_url: null, catalog_hover_url: "https://cdn.example/h.jpg" };
check("image gap: propose-only bell, no act row, no Apply, no URLs", () => {
  const p = act.planImageGapPreview({ requestBody: {}, guardLookup: OK_LOOKUP, product: GAP_PRODUCT, variants: [], gallery: [], etDate: DATE });
  assert.equal(p.ok, true, p.reason);
  assert.equal(p.kind, "image_gap");
  assert.equal(p.actRow, null);
  assert.equal(p.bell.theme, "listing_draft");
  assert.equal(p.bell.payload.propose_only, true);
  assert.equal(p.bell.payload.apply, false);
  assert.equal(p.bell.payload.act_type, null);
  assert.equal(p.decision.dedupe_key, p.dedupeKey);
  assert.ok(p.dedupeKey.startsWith(DATE + ":listing-image-gap-KK-0069"));
  assert.ok(!/https?:|imageUrls/i.test(JSON.stringify(p)), "URL leaked into proposal");
  assert.ok(p.gaps.length >= 2);
});
check("image gap refusals", () => {
  const full = { ...GAP_PRODUCT, catalog_image_url: "a", primary_image_url: "b", catalog_hover_url: "c" };
  refused(act.planImageGapPreview({ guardLookup: OK_LOOKUP, product: full, variants: [], gallery: [{ url: "g", is_active: true }], etDate: DATE }), "no_image_gap");
  refused(act.planImageGapPreview({ guardLookup: { row: { ...OK_LOOKUP.row, ebay_do_not_list: true } }, product: GAP_PRODUCT, etDate: DATE }), "ebay_do_not_list");
  refused(act.planImageGapPreview({ guardLookup: { row: null, error: "x" }, product: GAP_PRODUCT, etDate: DATE }), "do_not_list_lookup_error");
  refused(act.planImageGapPreview({ requestBody: { imageUrls: ["u"] }, guardLookup: OK_LOOKUP, product: GAP_PRODUCT, etDate: DATE }), "image_urls_not_allowed");
});

// ---------------------------------------------------------------- pure: confirm
const DEC = "99999999-8888-4777-8666-555555555555";
const BELL = { id: "b1", theme: "listing_draft", sku: "KK-0069", dismissed_at: null, acted_at: null, decision_id: DEC, payload: { kind: "text", lever: "ebay_title", propose_only: false } };
const ROW = { id: "a1", act_type: "ebay_listing_text", status: "previewed", lever: "ebay_title", sku: "KK-0069", product_id: PID, after_text: "Cute Frog Plush Keychain Green" };
const confIn = (over = {}) => ({ requestBody: { notification_id: "b1" }, bell: BELL, actRow: ROW, guardLookup: OK_LOOKUP, gate: GATE_OK, openExperiments: { rows: [], error: null }, decision: { status: "proposed" }, ...over });

check("confirm: all checks pass -> plan (needsApprove from proposed)", () => {
  const p = act.evaluateListingConfirm(confIn());
  assert.equal(p.ok, true, p.reason);
  assert.equal(p.lever, "ebay_title"); assert.equal(p.field, "title"); assert.equal(p.sku, "KK-0069");
  assert.equal(p.decisionId, DEC); assert.equal(p.needsApprove, true);
  assert.equal(act.evaluateListingConfirm(confIn({ decision: { status: "approved" } })).needsApprove, false);
});
check("confirm refusals: bell + previewed row", () => {
  refused(act.evaluateListingConfirm(confIn({ bellError: { message: "db down" } })), "bell_lookup_failed");
  refused(act.evaluateListingConfirm(confIn({ bell: null })), "bell_not_found");
  refused(act.evaluateListingConfirm(confIn({ bell: { ...BELL, theme: "stock_sync" } })), "not_listing_draft");
  refused(act.evaluateListingConfirm(confIn({ bell: { ...BELL, payload: { kind: "image_gap", propose_only: true } } })), "image_gap_propose_only");
  refused(act.evaluateListingConfirm(confIn({ bell: { ...BELL, dismissed_at: "2026-12-08T10:00:00Z" } })), "bell_dismissed");
  refused(act.evaluateListingConfirm(confIn({ bell: { ...BELL, acted_at: "2026-12-08T10:00:00Z" } })), "bell_already_acted");
  refused(act.evaluateListingConfirm(confIn({ bell: { ...BELL, decision_id: null } })), "decision_unavailable");
  refused(act.evaluateListingConfirm(confIn({ actRowError: { message: "x" } })), "preview_lookup_failed");
  refused(act.evaluateListingConfirm(confIn({ actRow: null })), "preview_row_missing");
  refused(act.evaluateListingConfirm(confIn({ actRow: { ...ROW, status: "applied" } })), "preview_row_missing");
  refused(act.evaluateListingConfirm(confIn({ actRow: { ...ROW, act_type: "ebay_qty_lower" } })), "preview_row_missing");
  refused(act.evaluateListingConfirm(confIn({ actRow: { ...ROW, sku: "KK-0070" } })), "preview_mismatch");
  refused(act.evaluateListingConfirm(confIn({ actRow: { ...ROW, after_text: "  " } })), "empty_text");
  refused(act.evaluateListingConfirm(confIn({ actRow: { ...ROW, lever: "ebay_price" } })), "lever_not_allowed");
});
check("confirm refusals: request carries images or end/delete action", () => {
  refused(act.evaluateListingConfirm(confIn({ requestBody: { imageUrls: ["u"] } })), "image_urls_not_allowed");
  refused(act.evaluateListingConfirm(confIn({ requestBody: { product: { imageUrls: ["u"] } } })), "image_urls_not_allowed");
  for (const a of ["withdraw", "withdraw_group", "delete_item", "delete_offer", "delete_item_group", "update_item_group"]) {
    refused(act.evaluateListingConfirm(confIn({ requestBody: { action: a } })), "end_listing_not_allowed");
  }
});
check("confirm refusals: do-not-list re-read fails closed", () => {
  refused(act.evaluateListingConfirm(confIn({ guardLookup: { row: null, error: "product_id_missing" } })), "do_not_list_lookup_error");
  refused(act.evaluateListingConfirm(confIn({ guardLookup: { row: { ...OK_LOOKUP.row, ebay_do_not_list: true } } })), "ebay_do_not_list");
  refused(act.evaluateListingConfirm(confIn({ guardLookup: { row: { ...OK_LOOKUP.row, ebay_do_not_list: undefined } } })), "do_not_list_unknown");
  refused(act.evaluateListingConfirm(confIn({ guardLookup: { row: null } })), "product_not_found");
  refused(act.evaluateListingConfirm(confIn({ guardLookup: { row: { ...OK_LOOKUP.row, id: "other" } } })), "preview_mismatch");
  refused(act.evaluateListingConfirm(confIn({ actRow: { ...ROW, after_text: "Trader Joes tote" } })), "deny_list_wording");
});
check("confirm refusals: settings gate fails closed (acts_enabled, flag, cap)", () => {
  refused(act.evaluateListingConfirm(confIn({ gate: null })), "settings_unavailable");
  refused(act.evaluateListingConfirm(confIn({ gate: { ok: false, code: "kill_switch_off", reason: "The Brain kill switch is off (acts_enabled = false)." } })), "kill_switch_off");
  refused(act.evaluateListingConfirm(confIn({ gate: { ok: false, code: "act_type_disabled", reason: "" } })), "act_type_disabled");
  refused(act.evaluateListingConfirm(confIn({ gate: { ok: false, code: "daily_cap_unconfigured", reason: "No cap." } })), "daily_cap_unconfigured");
  refused(act.evaluateListingConfirm(confIn({ gate: { ok: false, code: "daily_cap_reached", reason: "Daily cap reached (2/2)." } })), "daily_cap_reached");
});
check("confirm refusals: one open experiment per SKU (unread = refuse)", () => {
  refused(act.evaluateListingConfirm(confIn({ openExperiments: null })), "open_experiment_lookup_failed");
  refused(act.evaluateListingConfirm(confIn({ openExperiments: { rows: null, error: { message: "x" } } })), "open_experiment_lookup_failed");
  refused(act.evaluateListingConfirm(confIn({ openExperiments: { rows: null, error: null } })), "open_experiment_lookup_failed");
  refused(act.evaluateListingConfirm(confIn({ openExperiments: { rows: [{ id: "e1" }], error: null } })), "open_experiment");
});
check("confirm refusals: decision must be approvable", () => {
  refused(act.evaluateListingConfirm(confIn({ decision: null })), "decision_unavailable");
  refused(act.evaluateListingConfirm(confIn({ decision: { error: { message: "x" } } })), "decision_unavailable");
  for (const s of ["dismissed", "expired", "acted", "inconclusive", "bogus"]) {
    refused(act.evaluateListingConfirm(confIn({ decision: { status: s } })), "decision_unavailable");
  }
});

// ---------------------------------------------------------------- pure: live read + update body
const LIVE = { success: true, item: { availability: { shipToLocationAvailability: { quantity: 3 } }, product: { title: "Frog Keychain", description: "Old desc", aspects: { Color: ["Green"] }, imageUrls: ["https://i.ebayimg.com/a.jpg"] } } };
check("live read: before text + live quantity from get_item", () => {
  const r = act.readLiveListing(LIVE, "ebay_title");
  assert.deepEqual(r, { ok: true, beforeText: "Frog Keychain", quantity: 3 });
  assert.equal(act.readLiveListing(LIVE, "ebay_aspects").beforeText, JSON.stringify({ Color: ["Green"] }));
  assert.equal(act.readLiveListing(LIVE, "ebay_description").beforeText, "Old desc");
});
check("live read refusals: get_item failed / no qty / no product", () => {
  refused(act.readLiveListing({ success: false, error: "Get item failed (500)" }, "ebay_title"), "get_item_failed");
  refused(act.readLiveListing(null, "ebay_title"), "get_item_failed");
  refused(act.readLiveListing({ success: true, item: { product: { title: "x" } } }, "ebay_title"), "quantity_unreadable");
  refused(act.readLiveListing({ success: true, item: { availability: { shipToLocationAvailability: { quantity: -1 } }, product: {} } }, "ebay_title"), "quantity_unreadable");
  refused(act.readLiveListing({ success: true, item: { availability: { shipToLocationAvailability: { quantity: 2 } } } }, "ebay_title"), "live_item_unreadable");
});
check("no-change detection", () => {
  assert.equal(act.isNoChange("ebay_title", "Frog  Keychain", "Frog Keychain"), true);
  assert.equal(act.isNoChange("ebay_title", "Frog Keychain", "Frog Keychain Green"), false);
  assert.equal(act.isNoChange("ebay_title", null, "x"), false);
  assert.equal(act.isNoChange("ebay_aspects", '{"Color":["Green"]}', JSON.stringify({ Color: ["Green"] })), true);
});
check("update_item body: exactly one text field + live qty, never images", () => {
  for (const [lever, field, after] of [["ebay_title", "title", "New Frog Title"], ["ebay_description", "description", "New desc"], ["ebay_aspects", "aspects", '{"Color":["Blue"]}']]) {
    const r = act.buildUpdateItemBody({ sku: "KK-0069", lever, afterText: after, quantity: 3 });
    assert.equal(r.ok, true, r.reason);
    assert.deepEqual(Object.keys(r.body).sort(), ["action", "product", "sku"]);
    assert.equal(r.body.action, "update_item");
    assert.deepEqual(Object.keys(r.body.product).sort(), [field, "quantity"].sort());
    assert.equal(r.body.product.quantity, 3);
    assert.ok(!/image/i.test(JSON.stringify(r.body)));
  }
  assert.deepEqual(act.buildUpdateItemBody({ sku: "S", lever: "ebay_aspects", afterText: '{"Color":["Blue"]}', quantity: 0 }).body.product.aspects, { Color: ["Blue"] });
});
check("update_item body refusals", () => {
  refused(act.buildUpdateItemBody({ sku: "S", lever: "ebay_price", afterText: "x", quantity: 1 }), "lever_not_allowed");
  refused(act.buildUpdateItemBody({ sku: "S", lever: "ebay_title", afterText: "", quantity: 1 }), "empty_text");
  refused(act.buildUpdateItemBody({ sku: "S", lever: "ebay_aspects", afterText: "nope", quantity: 1 }), "aspects_invalid");
  refused(act.buildUpdateItemBody({ sku: "S", lever: "ebay_title", afterText: "x", quantity: null }), "quantity_unreadable");
  refused(act.buildUpdateItemBody({ sku: "", lever: "ebay_title", afterText: "x", quantity: 1 }), "unsafe_update_body");
});
check("assertSafeUpdateBody rejects images, extra fields, other actions", () => {
  assert.equal(act.assertSafeUpdateBody({ action: "update_item", sku: "S", product: { title: "t", quantity: 1 } }), null);
  refused(act.assertSafeUpdateBody({ action: "update_item", sku: "S", product: { title: "t", quantity: 1, imageUrls: ["u"] } }), "image_urls_not_allowed");
  refused(act.assertSafeUpdateBody({ action: "update_item", sku: "S", product: { title: "t", description: "d", quantity: 1 } }), "unsafe_update_body");
  refused(act.assertSafeUpdateBody({ action: "update_item", sku: "S", product: { title: "t" } }), "unsafe_update_body");
  refused(act.assertSafeUpdateBody({ action: "withdraw", sku: "S", product: { title: "t", quantity: 1 } }), "unsafe_update_body");
  refused(act.assertSafeUpdateBody({ action: "update_item", sku: "S", product: { title: "t", quantity: 1 }, imageUrls: [] }), "unsafe_update_body");
  refused(act.assertSafeUpdateBody(null), "unsafe_update_body");
});

// ---------------------------------------------------------------- pure: act row + experiment
check("confirm act row logs before_text, after_text, lever, decision", () => {
  const plan = { lever: "ebay_title", sku: "KK-0069", productId: PID, afterText: "New", decisionId: DEC };
  const r = act.buildConfirmActRow({ status: "applied", plan, beforeText: "Old", notificationId: "b1", createdBy: "u1" });
  assert.equal(r.act_type, "ebay_listing_text"); assert.equal(r.status, "applied");
  assert.equal(r.before_text, "Old"); assert.equal(r.after_text, "New"); assert.equal(r.lever, "ebay_title");
  assert.equal(r.decision_id, DEC); assert.equal(r.error, null);
  const f = act.buildConfirmActRow({ status: "failed", plan, beforeText: "Old", notificationId: "b1", createdBy: "u1", error: "update_failed: HTTP 500" });
  assert.equal(f.status, "failed"); assert.equal(f.error, "update_failed: HTTP 500");
});
check("experiment: canonicalLever title + windowFor('title') for every text lever", () => {
  const days = windowFor("title");
  assert.ok(typeof days === "number" && days > 0);
  for (const lever of ["ebay_title", "ebay_description", "ebay_aspects"]) {
    const e = act.buildExperimentPlan({ sku: "KK-0069", lever, beforeText: "a", afterText: "b", decisionId: DEC });
    assert.equal(e.ok, true);
    assert.equal(e.input.lever, "title");
    assert.equal(e.input.window_days, days);
    assert.equal(e.windowDays, days);
    assert.deepEqual(e.input.before_patch, { [lever]: "a" });
    assert.deepEqual(e.input.after_patch, { [lever]: "b" });
  }
  refused(act.buildExperimentPlan({ sku: "S", lever: "price", beforeText: null, afterText: "b", decisionId: DEC }), "experiment_lever_invalid");
});

// ---------------------------------------------------------------- every refusal has a reason
check("every refusal seen has a non-empty reason; every known code has a reason", () => {
  assert.ok(REFUSALS.length >= 60, "only " + REFUSALS.length + " refusals exercised");
  for (const r of REFUSALS) assert.ok(r.reason && r.reason.trim(), r.code);
  for (const [k, v] of Object.entries(act.REFUSAL_REASONS)) assert.ok(typeof v === "string" && v.trim(), k);
  const r = act.listingRefusal("some_new_code");
  assert.ok(r.reason.trim().length > 0);
  assert.equal(act.listingRefusal("", "").reason.length > 0, true);
});
check("modes exported", () => assert.deepEqual([...act.LISTING_MODES], ["listing_preview", "listing_confirm"]));

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);