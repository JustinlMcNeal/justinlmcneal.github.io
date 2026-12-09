#!/usr/bin/env node
// KK Brain bundles engine -- create confirm (no auto-undo) self-test (brain/15-bundles-engine phase 7).
// Run: node scripts/brain/15-bundles-engine-p7-selftest.mjs  (Node 24 runs the .ts modules directly)
// Pure-module tests of _shared/brainBundleCreate.ts (+ brainBundleAct / brainGovernorCore) plus a source
// scan of brain-safe-act/index.ts (that edge file uses Deno, so it is read as text, never imported) and
// the plan README. No network, no DB, no eBay, no secrets. Exits 1 on any failure.

import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { stripTypeScriptTypes } from "node:module";
import * as bc from "../../supabase/functions/_shared/brainBundleCreate.ts";
import * as ba from "../../supabase/functions/_shared/brainBundleAct.ts";
import { checkActGate, parseGovernorSettings } from "../../supabase/functions/_shared/brainGovernorCore.ts";
import { canonicalLever } from "../../supabase/functions/_shared/brainExperimentCore.ts";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const read = (rel) => readFileSync(join(ROOT, rel), "utf8");
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");

const IDX_SRC = read("supabase/functions/brain-safe-act/index.ts");
const IDX = stripComments(IDX_SRC);
const MOD_SRC = read("supabase/functions/_shared/brainBundleCreate.ts");
const MOD = stripComments(MOD_SRC);
const ACT_SRC = read("supabase/functions/_shared/brainBundleAct.ts");
const README = read("docs/plans/brain/15-bundles-engine/README.md");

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

const HANDLER = (() => { try { return fnBody(IDX, "handleBundleConfirmCreate"); } catch { return ""; } })();
const CALLER = (() => { try { return fnBody(IDX, "callBundleCreate"); } catch { return ""; } })();
const CREATE_CODE = HANDLER + "\n" + CALLER + "\n" + MOD;

// ---------------------------------------------------------------- purity
check("pure module: no Deno, no URL imports, no node: imports, no I/O", () => {
  assert.ok(!/\bDeno\b/.test(MOD) && !/\bDeno\s*\./.test(MOD_SRC), "Deno in brainBundleCreate.ts");
  assert.ok(!/from\s+["']https?:/.test(MOD_SRC) && !/import\(\s*["']https?:/.test(MOD_SRC), "URL import");
  assert.ok(!/["']node:/.test(MOD_SRC), "node: import");
  assert.ok(!/\bfetch\s*\(/.test(MOD), "fetch");
  assert.ok(!/createClient|\.from\(\s*["']|\.rpc\(/.test(MOD), "DB access");
  for (const m of MOD_SRC.matchAll(/from\s+["']([^"']+)["']/g)) assert.ok(/^\.\/[\w]+\.ts$/.test(m[1]), "import " + m[1]);
  assert.ok(!/brain-safe-act|index\.ts/.test(MOD_SRC.replace(/^\/\/.*$/gm, "")), "imports no edge file");
});
check("no node: import added under supabase/functions (index + both bundle modules)", () => {
  for (const src of [IDX_SRC, MOD_SRC, ACT_SRC]) assert.ok(!/from\s+["']node:|import\(\s*["']node:|require\(\s*["']node:/.test(src));
});

// ---------------------------------------------------------------- constants
check("act type ebay_bundle_create, mode bundle_confirm_create, lever new_bundle, qty RPC", () => {
  assert.equal(bc.BUNDLE_CREATE_ACT_TYPE, "ebay_bundle_create");
  assert.equal(bc.BUNDLE_CREATE_MODE, "bundle_confirm_create");
  assert.equal(bc.BUNDLE_CREATE_LEVER, "new_bundle");
  assert.equal(bc.BUNDLE_CREATE_QTY_RPC, "get_channel_sync_available_qty");
  assert.equal(ba.BUNDLE_CREATE_ACT_TYPE_REF, bc.BUNDLE_CREATE_ACT_TYPE);
  assert.equal(canonicalLever("new_bundle"), null, "new_bundle is not an experiment lever (no window)");
});
check("action allowlist: create_item / create_offer / publish only; withdraw, delete_item, delete_offer refused", () => {
  assert.deepEqual([...bc.BUNDLE_CREATE_EBAY_ACTIONS], ["create_item", "create_offer", "publish"]);
  for (const a of bc.BUNDLE_CREATE_EBAY_ACTIONS) assert.deepEqual(bc.checkBundleCreateEbayAction(a), { ok: true });
  for (const a of ["withdraw", "delete_item", "delete_offer", "end_item", "update_item", "get_item", "update_volume_discount", "", null]) {
    assert.equal(bc.checkBundleCreateEbayAction(a).ok, false, "allowed " + a);
  }
  refused(bc.checkBundleCreateRequest({ action: "withdraw" }), "ebay_action_not_allowed");
  refused(bc.checkBundleCreateRequest({ ebay_action: "delete_offer" }), "ebay_action_not_allowed");
  refused(bc.checkBundleCreateRequest(null), "invalid_body");
  assert.equal(bc.checkBundleCreateRequest({ notification_id: "x" }), null);
});

// ---------------------------------------------------------------- preview -> new_pack decision lever new_bundle
const crow = (id, code, price, cost, qty) => ({
  product_id: id, code, name: code, price, ebay_price_cents: Math.round(price * 100), unit_cost: cost,
  ebay_status: "active", sellable_qty: qty, is_virtual_bundle_parent: false, live_bundle_parent_count: 0,
});
const charmCodes = ["KK-0008", "KK_0066", "KK-0013", "KK-0059", "KK-0023", "KK_0064"];
const candidates = charmCodes.map((c, i) => crow("c" + i, c, 12.99, 1.5, 5));
const products = candidates.map((c) => ({ id: c.product_id, code: c.code, ebay_do_not_list: false, weight_g: 60 }));
let PACK = null;
check("preview prefer=pack: new_pack bell (confirm_mode bundle_confirm_create) + decision lever new_bundle", () => {
  const p = ba.planBundlePreview({ requestBody: { prefer: "pack" }, gate: { ok: true }, candidates, products, acts: [], etDate: "2026-12-09" });
  assert.equal(p.ok, true, p.reason);
  assert.equal(p.kind, "new_pack");
  assert.equal(p.bell.payload.confirm_mode, "bundle_confirm_create");
  assert.equal(p.bell.payload.act_type, "ebay_bundle_create");
  assert.equal(p.bell.payload.lever, "new_bundle");
  assert.equal(p.decision.lever, "new_bundle");
  assert.equal(p.decision.status, "proposed");
  assert.ok(/No undo/.test(p.bell.propose) && !/not built yet/.test(p.bell.propose));
  PACK = p;
  const disc = ba.planBundlePreview({ requestBody: {}, gate: { ok: true }, candidates, products, acts: [], etDate: "2026-12-09" });
  assert.equal(disc.decision.lever, "bundle", "discount decision lever unchanged");
});

// ---------------------------------------------------------------- pure: evaluate
const DEC = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const single = () => PACK.bell.payload.product_id;
const packCode = () => PACK.bell.payload.sku + "B";
const SHELL = () => ({ id: "shell-1", code: packCode(), name: "Charm 2-pack", ebay_title: "Charm 2-Pack Bundle", ebay_category_id: "261993",
  catalog_image_url: "https://example.invalid/a.jpg", ebay_listing_id: null, ebay_status: "not_listed", ebay_do_not_list: false });
const bellOf = (over = {}) => ({ id: "n1", theme: "bundle_draft", sku: PACK.sku, dismissed_at: null, acted_at: null, decision_id: DEC, payload: PACK.bell.payload, ...over });
const guardOk = () => ({ rows: [{ id: "shell-1", ebay_do_not_list: false }, { id: single(), ebay_do_not_list: false }], error: null });
const ev = (over = {}) => bc.evaluateBundleCreate({
  requestBody: { notification_id: "n1" },
  bell: bellOf(),
  shell: { row: SHELL(), error: null },
  variants: { rows: [{ id: "pv-1" }], error: null },
  rules: { rows: [{ component_variant_id: "cv-1", component_qty: 2, rule_type: "virtual_bundle", is_active: true }], error: null },
  componentVariants: { rows: [{ id: "cv-1", product_id: single() }], error: null },
  guard: guardOk(),
  gate: { ok: true },
  openExperiments: { rows: [], error: null },
  decision: { status: "proposed", lever: "new_bundle" },
  qty: { data: 3, error: null },
  ...over,
});
let PLAN = null;
check("evaluate: ok plan (pack <code>B, qty from RPC, price from draft, needs approve)", () => {
  const p = ev();
  assert.equal(p.ok, true, p.reason);
  assert.equal(p.packCode, packCode());
  assert.equal(p.qty, 3);
  assert.equal(p.priceCents, Math.round(PACK.bell.payload.pack_price * 100));
  assert.equal(p.needsApprove, true);
  assert.equal(p.needsLeverFix, false);
  assert.deepEqual(p.componentProductIds, [single()]);
  assert.equal(ev({ decision: { status: "proposed", lever: "bundle" } }).needsLeverFix, true, "older decision lever gets fixed to new_bundle");
  PLAN = p;
});
check("qty: get_channel_sync_available_qty null / error / NaN / 0 / negative all refuse with reasons", () => {
  refused(ev({ qty: { data: null, error: null } }), "qty_unknown");
  refused(ev({ qty: { data: null, error: { message: "rpc failed" } } }), "qty_lookup_failed");
  refused(ev({ qty: null }), "qty_lookup_failed");
  refused(ev({ qty: { data: "abc", error: null } }), "qty_unknown");
  refused(ev({ qty: { data: 0, error: null } }), "qty_zero");
  refused(ev({ qty: { data: -2, error: null } }), "qty_zero");
  assert.deepEqual(bc.checkChannelQty({ data: "4", error: null }), { ok: true, qty: 4 });
  refused(bc.checkChannelQty({ data: undefined }), "qty_unknown");
});
check("do-not-list fails closed for the shell and every component (error / missing / null / true)", () => {
  refused(ev({ guard: { rows: null, error: { message: "boom" } } }), "do_not_list_lookup_error");
  refused(ev({ guard: null }), "do_not_list_lookup_missing");
  refused(ev({ guard: { rows: [], error: null } }), "do_not_list_member_missing");
  refused(ev({ guard: { rows: [{ id: "shell-1", ebay_do_not_list: false }], error: null } }), "do_not_list_member_missing");
  refused(ev({ guard: { rows: [{ id: "shell-1", ebay_do_not_list: null }, { id: single(), ebay_do_not_list: false }], error: null } }), "do_not_list_unknown");
  refused(ev({ guard: { rows: [{ id: "shell-1", ebay_do_not_list: false }, { id: single(), ebay_do_not_list: true }], error: null } }), "ebay_do_not_list");
});
check("settings: unreadable / kill switch / act type off / cap unconfigured / cap reached refuse", () => {
  refused(ev({ gate: null }), "settings_unavailable");
  refused(ev({ gate: { ok: false, code: "settings_unavailable", reason: "Brain settings are unreadable." } }), "settings_unavailable");
  refused(ev({ gate: { ok: false, code: "kill_switch_off", reason: "Acts are off." } }), "kill_switch_off");
  refused(ev({ gate: { ok: false, code: "act_type_disabled", reason: "Act type ebay_bundle_create is not enabled." } }), "act_type_disabled");
  refused(ev({ gate: { ok: false, code: "daily_cap_reached", reason: "Daily cap reached for ebay_bundle_create (1/1)." } }), "daily_cap_reached");
});
check("governor: ebay_bundle_create fails closed until act_type_enabled + daily_caps carry it (no hard-coded cap)", () => {
  const rowOf = (over) => ({ id: 1, acts_enabled: true, act_type_enabled: { ebay_bundle_discount: true }, daily_caps: { ebay_bundle_discount: 3 },
    fail_streak_limit: 3, streak_reset_at: "2026-12-01T00:00:00Z", ...over });
  const g1 = checkActGate(parseGovernorSettings(rowOf({})), bc.BUNDLE_CREATE_ACT_TYPE, { used: 0, globalUsed: 0 });
  assert.equal(g1.ok, false); assert.equal(g1.code, "act_type_disabled");
  const g2 = checkActGate(parseGovernorSettings(rowOf({ act_type_enabled: { ebay_bundle_create: true } })), bc.BUNDLE_CREATE_ACT_TYPE, { used: 0, globalUsed: 0 });
  assert.equal(g2.ok, false); assert.equal(g2.code, "daily_cap_unconfigured");
  const g3 = checkActGate(parseGovernorSettings(rowOf({ act_type_enabled: { ebay_bundle_create: true }, daily_caps: { ebay_bundle_create: 1 } })), bc.BUNDLE_CREATE_ACT_TYPE, { used: 0, globalUsed: 0 });
  assert.equal(g3.ok, true); assert.equal(g3.family, "ebay_bundle_create");
  const g4 = checkActGate(parseGovernorSettings(null, { message: "down" }), bc.BUNDLE_CREATE_ACT_TYPE, null);
  assert.equal(g4.ok, false); assert.equal(g4.code, "settings_unavailable");
  assert.ok(!/DAILY_CAP\s*=|daily_caps\s*[:=]\s*\{?\s*\d/.test(MOD + HANDLER), "no hard-coded cap");
});
check("evaluate refusals: experiment / decision / bell / payload / shell / components / listing", () => {
  refused(ev({ openExperiments: { rows: [{ id: "e1" }], error: null } }), "open_experiment");
  refused(ev({ openExperiments: null }), "open_experiment_lookup_failed");
  refused(ev({ decision: { error: { message: "x" } } }), "decision_unavailable");
  refused(ev({ decision: { status: "acted" } }), "decision_unavailable");
  refused(ev({ bell: null }), "bell_not_found");
  refused(ev({ bellError: { message: "x" } }), "bell_lookup_failed");
  refused(ev({ bell: bellOf({ theme: "listing_draft" }) }), "not_bundle_draft");
  refused(ev({ bell: bellOf({ acted_at: "2026-12-09T12:00:00Z" }) }), "bell_already_acted");
  refused(ev({ bell: bellOf({ dismissed_at: "2026-12-09T12:00:00Z" }) }), "bell_dismissed");
  refused(ev({ bell: bellOf({ decision_id: null }) }), "decision_unavailable");
  refused(ev({ bell: bellOf({ payload: { ...PACK.bell.payload, kind: "buy2_discount" } }) }), "not_create_draft");
  refused(ev({ bell: bellOf({ payload: { ...PACK.bell.payload, lever: "bundle" } }) }), "draft_payload_invalid");
  refused(ev({ bell: bellOf({ payload: { ...PACK.bell.payload, pack_size: 3 } }) }), "draft_payload_invalid");
  refused(ev({ bell: bellOf({ payload: { ...PACK.bell.payload, pack_price: 0 } }) }), "draft_payload_invalid");
  for (const locked of ["KK-0017", "KK-0016", "KK-0059"]) {
    refused(ev({ bell: bellOf({ payload: { ...PACK.bell.payload, sku: locked } }) }), "locked_pack");
  }
  refused(ev({ shell: { row: null, error: null } }), "pack_shell_missing");
  refused(ev({ shell: { row: null, error: { message: "x" } } }), "pack_shell_lookup_failed");
  refused(ev({ shell: { row: { ...SHELL(), ebay_listing_id: "1234567890" }, error: null } }), "pack_already_listed");
  refused(ev({ shell: { row: { ...SHELL(), ebay_status: "active" }, error: null } }), "pack_already_listed");
  refused(ev({ variants: { rows: [], error: null } }), "pack_variant_missing");
  refused(ev({ variants: { rows: [{ id: "a", is_active: false }], error: null } }), "pack_variant_missing");
  assert.equal(ev({ variants: { rows: [{ id: "a", is_active: false }, { id: "pv-1", is_active: true }], error: null } }).packVariantId, "pv-1");
  const withGallery = ev({ shell: { row: { ...SHELL(), catalog_image_url: null }, error: null }, gallery: { rows: [{ url: "https://example.invalid/g.jpg", is_active: true }], error: null } });
  assert.equal(withGallery.ok, true, withGallery.reason);
  assert.deepEqual(withGallery.listing.pictureUrls, ["https://example.invalid/g.jpg"]);
  refused(ev({ variants: { rows: [{ id: "a" }, { id: "b" }], error: null } }), "pack_variant_ambiguous");
  refused(ev({ variants: { rows: null, error: { message: "x" } } }), "pack_variant_lookup_failed");
  refused(ev({ rules: { rows: [], error: null } }), "pack_not_virtual_bundle");
  refused(ev({ rules: { rows: null, error: { message: "x" } } }), "components_lookup_failed");
  refused(ev({ rules: { rows: [{ component_variant_id: "cv-1", component_qty: 1, rule_type: "virtual_bundle", is_active: true }], error: null } }), "pack_components_mismatch");
  refused(ev({ componentVariants: { rows: [{ id: "cv-1", product_id: "other" }], error: null } }), "pack_components_mismatch");
  refused(ev({ componentVariants: { rows: [], error: null } }), "component_missing");
  refused(ev({ shell: { row: { ...SHELL(), ebay_category_id: null }, error: null } }), "pack_listing_incomplete");
  refused(ev({ shell: { row: { ...SHELL(), catalog_image_url: null }, error: null } }), "pack_listing_incomplete");
  refused(ev({ shell: { row: { ...SHELL(), ebay_title: "x".repeat(81) }, error: null } }), "title_too_long");
  refused(ev({ requestBody: { action: "withdraw" } }), "ebay_action_not_allowed");
  refused(bc.evaluateBundleCreate(null), "invalid_body");
});

// ---------------------------------------------------------------- bodies + step results
check("bodies: create_item (qty = channel qty) -> create_offer (price) -> publish (needs offer id)", () => {
  const item = bc.buildCreateItemBody(PLAN);
  assert.equal(item.action, "create_item");
  assert.equal(item.sku, packCode());
  assert.equal(item.product.quantity, 3);
  assert.equal(item.product.title, "Charm 2-Pack Bundle");
  const offer = bc.buildCreateOfferBody(PLAN);
  assert.deepEqual(offer, { action: "create_offer", sku: packCode(), categoryId: "261993", priceCents: PLAN.priceCents, quantity: 3 });
  const pub = bc.buildPublishBody(PLAN, "off-1");
  assert.equal(pub.ok, true);
  assert.deepEqual(pub.body, { action: "publish", offerId: "off-1", sku: packCode(), priceCents: PLAN.priceCents, quantity: 3 });
  refused(bc.buildPublishBody(PLAN, ""), "offer_id_missing");
  for (const b of [item, offer, pub.body]) assert.equal(bc.checkBundleCreateEbayAction(b.action).ok, true);
});
check("step results: 2xx + success only; create_offer needs offerId", () => {
  assert.deepEqual(bc.readStepResult("create_item", { httpStatus: 200, data: { success: true }, threw: null }), { ok: true, offerId: null, listingId: null });
  assert.equal(bc.readStepResult("create_offer", { httpStatus: 200, data: { success: true }, threw: null }).ok, false);
  assert.equal(bc.readStepResult("create_offer", { httpStatus: 200, data: { success: true, offerId: "o1" }, threw: null }).offerId, "o1");
  assert.equal(bc.readStepResult("publish", { httpStatus: 500, data: { success: false, error: "x" }, threw: null }).ok, false);
  assert.equal(bc.readStepResult("publish", { httpStatus: 0, data: null, threw: "ebay_action_not_allowed:withdraw" }).ok, false);
  assert.equal(bc.readStepResult("publish", { httpStatus: 200, data: { success: true, listingId: "L1" }, threw: null }).listingId, "L1");
});

// ---------------------------------------------------------------- act row: no_undo note, lever new_bundle
check("act row: error/note says no_undo (applied and failed), lever new_bundle, undo none", () => {
  const applied = bc.buildBundleCreateActRow({ status: "applied", plan: { ...PLAN, decisionId: DEC }, notificationId: "n1", createdBy: "u1",
    stepsDone: ["create_item", "create_offer", "publish"], offerId: "o1", listingId: "L1" });
  assert.equal(applied.act_type, "ebay_bundle_create");
  assert.equal(applied.lever, "new_bundle");
  assert.equal(applied.status, "applied");
  assert.equal(applied.after_qty, 3);
  assert.equal(applied.decision_id, DEC);
  assert.ok(String(applied.error).includes("no_undo: create is not reversed by ending the listing"));
  const side = JSON.parse(applied.after_text);
  assert.equal(side.undo, "none");
  assert.equal(side.note, bc.NO_UNDO_NOTE);
  assert.equal(side.listing_id, "L1");
  const failedRow = bc.buildBundleCreateActRow({ status: "failed", plan: { ...PLAN, decisionId: DEC }, notificationId: "n1", createdBy: "u1",
    stepsDone: ["create_item"], error: "create_offer_failed: HTTP 500" });
  assert.equal(failedRow.status, "failed");
  assert.ok(String(failedRow.error).startsWith("create_offer_failed"), "real write failure prefix (kill-switch streak counts it)");
  assert.ok(String(failedRow.error).includes("no_undo: create is not reversed by ending the listing"));
  assert.ok(/nothing rolled back/.test(failedRow.error));
  const m = bc.buildCreateDecisionMetrics({ plan: PLAN, actLogId: "a1", offerId: "o1", listingId: "L1" });
  assert.equal(m.lever, "new_bundle");
  assert.equal(m.note, bc.NO_UNDO_NOTE);
});
check("undo of a create act refuses no_undo (create module + bundle_undo_discount rules)", () => {
  refused(bc.refuseCreateUndo(), "no_undo");
  assert.equal(bc.isCreateActRow({ act_type: "ebay_bundle_create" }), true);
  assert.equal(bc.isCreateActRow({ act_type: "ebay_bundle_discount" }), false);
  const u = ba.evaluateBundleUndo({ requestBody: { act_log_id: "a1" }, actRow: { id: "a1", act_type: "ebay_bundle_create", status: "applied", before_qty: 0, after_qty: 3 },
    priorUndos: { rows: [], error: null }, guard: { rows: [], error: null }, gate: { ok: true } });
  refused(u, "no_undo");
  assert.ok(/no_undo: create is not reversed by ending the listing/.test(u.reason));
});

// ---------------------------------------------------------------- source scan: index.ts
check("index: mode bundle_confirm_create in Mode, parsed, dispatched, listed in invalid_mode", () => {
  assert.ok(/type Mode =[^;]*"bundle_confirm_create"/.test(IDX), "Mode union");
  assert.ok(/body\?\.mode === "bundle_confirm_create"\s*\?\s*"bundle_confirm_create"/.test(IDX), "parse");
  assert.ok(/mode === "bundle_confirm_create"\)\s*\{\s*return await handleBundleConfirmCreate\(createClient\(supabaseUrl, supabaseServiceKey\), body, admin\.userId,/.test(IDX), "dispatch");
  assert.ok(/"bundle_undo_discount", "bundle_confirm_create"/.test(IDX), "invalid_mode message");
  assert.ok(/from "\.\.\/_shared\/brainBundleCreate\.ts"/.test(IDX));
});
check("index: create route = guarded callManageListing with checkBundleCreateEbayAction (still one route)", () => {
  assert.ok(/return await callManageListing\(ctx, body, checkBundleCreateEbayAction\)/.test(CALLER));
  assert.equal((IDX.match(/functions\/v1\/\$\{LISTING_FN\}/g) || []).length, 1);
  assert.ok(!/callManageListing\(|callBundleDiscount\(|fetch\(/.test(HANDLER), "handler only uses callBundleCreate");
});
check("index: every check + qty RPC before the first eBay call; create_item -> create_offer -> publish in order", () => {
  const b = HANDLER;
  assert.ok(b.length > 2000, "handler found");
  const first = b.indexOf("callBundleCreate(");
  assert.ok(first > 0);
  for (const needle of ["readCreatePayload(", '"products").select("*").eq("code", draft.packCode)', '"product_variants"', '"inventory_bundle_rules"',
    "service.rpc(BUNDLE_CREATE_QTY_RPC, { p_variant_id: packVariantId })", '"products").select("id, code, ebay_do_not_list")',
    "loadActGate(service, BUNDLE_CREATE_ACT_TYPE)", '"brain_experiments"', "BUNDLE_CREATE_OPEN_EXPERIMENT_STATUSES",
    "evaluateBundleCreate(", "if (!plan.ok) return refuseBundle(", 'transitionDecision(service, plan.decisionId, "approved"']) {
    const i = b.indexOf(needle);
    assert.ok(i >= 0 && i < first, needle + " must come before the first eBay call");
  }
  assert.ok(!/loadEbayDoNotListProductIds|isEbayDoNotListProduct/.test(b), "never the empty-on-error helper");
  const iItem = b.indexOf("buildCreateItemBody(plan)");
  const iOffer = b.indexOf("buildCreateOfferBody(plan)");
  const iPub = b.indexOf("buildPublishBody(plan, offerId)");
  assert.ok(iItem > 0 && iItem < iOffer && iOffer < iPub, "create_item -> create_offer -> publish order");
  assert.ok(/readStepResult\("create_item"/.test(b) && /readStepResult\("create_offer"/.test(b) && /readStepResult\("publish"/.test(b));
  assert.equal((b.match(/callBundleCreate\(/g) || []).length, 3, "exactly three eBay calls");
  assert.ok(/if \(!failure\) \{\s*const offerCall/.test(b) && /if \(!failure\) \{\s*const pub = /.test(b), "each step only after the previous one worked");
  assert.ok(!/\braw\b|\.stock\b|sellable_qty/.test(b), "qty never from raw stock");
});
check("index: no withdraw / delete_item / delete_offer / end path in the create handler or anywhere in index", () => {
  assert.ok(!/withdraw|delete_item|delete_offer|end_item|endItem|update_item_group/.test(HANDLER + CALLER));
  assert.ok(!/withdraw|delete_item|delete_offer|update_item_group/.test(IDX), "index stays free of end/delete actions");
  const actions = [...MOD.matchAll(/action: "([a-z_]+)"/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(actions)], ["create_item", "create_offer", "publish"]);
  assert.ok(!/\.delete\(/.test(HANDLER));
});
check("index: failure stops the chain and logs (failed act row + decision failed + kill-switch streak); success acted with new_bundle", () => {
  const b = HANDLER;
  assert.ok(/buildBundleCreateActRow\(\{ status: "failed"/.test(b) && /buildBundleCreateActRow\(\{ status: "applied"/.test(b));
  assert.ok(/transitionDecision\(service, plan\.decisionId, "failed"/.test(b));
  assert.ok(/transitionDecision\(service, plan\.decisionId, "acted"/.test(b));
  assert.ok(/tripAfterWriteFailures\(service, BUNDLE_CREATE_MODE/.test(b));
  assert.ok(/buildCreateDecisionMetrics\(/.test(b));
  assert.ok(/update\(\{ lever: BUNDLE_CREATE_LEVER \}\)/.test(b), "decision lever set to new_bundle");
  assert.ok(/\.update\(\{ acted_at: /.test(b));
  assert.ok(!/proposeExperiment\(|activateExperiment\(/.test(b), "a create opens no experiment");
});
check("index: no_undo comment present; mode undo refuses an ebay_bundle_create row before other undo paths", () => {
  assert.ok(/no_undo: create is not reversed by ending the listing/.test(IDX_SRC.split("\n").filter((l) => l.trim().startsWith("//") || l.trim().startsWith("*")).join("\n")), "no_undo in a code comment");
  assert.ok(/undoTypeRow\?\.act_type === BUNDLE_CREATE_ACT_TYPE\)\s*\{\s*const r = refuseCreateUndo\(\);\s*return refuse\(r\.code, r\.reason,/.test(IDX));
  const undoBlock = IDX.slice(IDX.indexOf('if (mode === "undo")'));
  assert.ok(undoBlock.indexOf("BUNDLE_CREATE_ACT_TYPE") < undoBlock.indexOf("handleBundleUndoDiscount("), "create refusal comes first");
  assert.ok(/no_undo/.test(MOD_SRC) && /NO_UNDO_NOTE/.test(HANDLER));
});
check("index: no hard-coded 14 / 21 day windows in the create code", () => {
  assert.ok(CREATE_CODE.length > 3000);
  assert.ok(!/\b(14|21)\b/.test(CREATE_CODE), "literal 14 or 21");
  assert.ok(!/windowFor\(|window_days/.test(CREATE_CODE), "a create names no window");
});
check("index: every refusal in the create handler carries a reason", () => {
  for (const m of HANDLER.matchAll(/\brefuse\(\s*([^,]+),\s*([^,)]+)/g)) {
    const reason = m[2].trim();
    assert.ok(/^"[^"]+/.test(reason), "refuse(" + m[1] + ") reason " + reason);
  }
  assert.ok((HANDLER.match(/refuseBundle\(/g) || []).length > 0);
});
check("locked pack prices untouched: no 24.99 / 19.99 price literal in the create code; locked packs refused", () => {
  assert.ok(!/24\.99|19\.99|\b2499\b|\b1999\b/.test(CREATE_CODE));
  for (const c of ["KK-0016B", "KK-0017B", "KK-0059B", "KK_0017B"]) assert.equal(bc.isLockedPackCode(c), true, c);
  assert.equal(bc.isLockedPackCode("KK-0042B"), false);
});
check("index + module parse after type stripping (node --check)", () => {
  for (const [label, src] of [["index", IDX_SRC], ["brainBundleCreate", MOD_SRC]]) {
    const js = stripTypeScriptTypes(src, { mode: "strip" });
    const dir = mkdtempSync(join(tmpdir(), "kk15p7-"));
    try {
      const f = join(dir, label + ".mjs");
      writeFileSync(f, js);
      const r = spawnSync(process.execPath, ["--check", f], { encoding: "utf8" });
      assert.equal(r.status, 0, label + ": " + (r.stderr || "").slice(0, 400));
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }
});

// ---------------------------------------------------------------- README
check("README: Phase 7 notes state the no-undo rule", () => {
  const i = README.indexOf("## Phase 7 notes");
  assert.ok(i >= 0, "Phase 7 notes section");
  const sec = README.slice(i, README.indexOf("\n## ", i + 5) > 0 ? README.indexOf("\n## ", i + 5) : README.length);
  assert.ok(/no_undo: create is not reversed by ending the listing/.test(sec));
  assert.ok(/bundle_confirm_create/.test(sec) && /new_bundle/.test(sec) && /get_channel_sync_available_qty/.test(sec));
  assert.ok(/ebay_bundle_create/.test(sec) && /act_type_enabled/.test(sec) && /daily_caps/.test(sec));
});

check("every refusal seen has a reason; every CREATE_REFUSAL_REASONS entry is non-empty", () => {
  assert.ok(REFUSALS.length > 50, "saw " + REFUSALS.length);
  for (const [k, v] of Object.entries(bc.CREATE_REFUSAL_REASONS)) assert.ok(typeof v === "string" && v.trim(), k);
  for (const r of REFUSALS) assert.ok(r.reason.trim().length > 0, r.code);
});

console.log("\n" + passed + " passed, " + failed + " failed");
console.log("act_type " + bc.BUNDLE_CREATE_ACT_TYPE + "; lever " + bc.BUNDLE_CREATE_LEVER + "; " + bc.NO_UNDO_NOTE);
process.exit(failed ? 1 : 0);
