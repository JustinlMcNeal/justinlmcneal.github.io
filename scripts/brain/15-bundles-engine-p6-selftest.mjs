#!/usr/bin/env node
// KK Brain bundles engine -- discount preview / confirm / undo self-test (brain/15-bundles-engine phase 6).
// Run: node scripts/brain/15-bundles-engine-p6-selftest.mjs  (Node 24 runs the .ts modules directly)
// Pure-module tests of _shared/brainBundleAct.ts (+ brainLogCore / brainExperimentCore) plus a source
// scan of brain-safe-act/index.ts (that edge file uses Deno, so it is read as text, never imported).
// No network, no DB, no eBay, no secrets. Exits 1 on any failure.

import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { stripTypeScriptTypes } from "node:module";
import * as ba from "../../supabase/functions/_shared/brainBundleAct.ts";
import * as rp from "../../supabase/functions/_shared/ebayPromoReplace.ts";
import { leverForTheme, THEME_LEVERS, canMove } from "../../supabase/functions/_shared/brainLogCore.ts";
import { canonicalLever, windowFor } from "../../supabase/functions/_shared/brainExperimentCore.ts";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const FN_DIR = join(ROOT, "supabase", "functions");
const read = (rel) => readFileSync(join(ROOT, rel), "utf8");
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");

const IDX_SRC = read("supabase/functions/brain-safe-act/index.ts");
const IDX = stripComments(IDX_SRC);
const MOD_SRC = read("supabase/functions/_shared/brainBundleAct.ts");
const MOD = stripComments(MOD_SRC);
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

const BUNDLE_FNS = ["callBundleDiscount", "writeBundleBell", "handleBundlePreview", "handleBundleConfirmDiscount", "handleBundleUndoDiscount"];
const bodies = Object.fromEntries(BUNDLE_FNS.map((n) => { try { return [n, fnBody(IDX, n)]; } catch { return [n, ""]; } }));
const BUNDLE_CODE = BUNDLE_FNS.map((n) => bodies[n]).join("\n") + "\n" + MOD;

// ---------------------------------------------------------------- prerequisites (do not recreate)
check("prereqs: brainLog.ts, brain_settings + brain_experiments migrations exist", () => {
  assert.ok(statSync(join(FN_DIR, "_shared", "brainLog.ts")).isFile());
  const migs = readdirSync(join(ROOT, "supabase", "migrations"));
  assert.ok(migs.some((f) => /brain_settings\.sql$/.test(f)), "brain_settings migration");
  assert.ok(migs.some((f) => /brain_experiments\.sql$/.test(f)), "brain_experiments migration");
});

// ---------------------------------------------------------------- lever + window
check("lever: canonicalLever(token) === 'bundle' (token bundle_discount)", () => {
  assert.equal(ba.BUNDLE_LEVER_TOKEN, "bundle_discount");
  assert.equal(canonicalLever(ba.BUNDLE_LEVER_TOKEN), "bundle");
  assert.equal(canonicalLever("bundle"), "bundle");
});
check("window: experiment days come from windowFor('bundle')", () => {
  const ep = ba.buildBundleExperimentPlan({ sku: "KK-0001", previousPercent: 10, newPercent: 15, promotionId: "P1", groupKey: "beanies", decisionId: "d1" });
  assert.equal(ep.ok, true);
  assert.equal(ep.windowDays, windowFor("bundle"));
  assert.equal(ep.input.window_days, windowFor("bundle"));
  assert.equal(ep.input.lever, "bundle");
  assert.ok(/windowFor\(BUNDLE_CANONICAL_LEVER\)/.test(MOD));
});
check("source: no literal 14 / 21 day constants in the bundle code", () => {
  assert.ok(BUNDLE_CODE.length > 1000, "bundle code found");
  assert.ok(!/\b(14|21)\b/.test(BUNDLE_CODE), "literal 14 or 21 in bundle code");
});

// ---------------------------------------------------------------- theme wiring
check("theme: bundle_draft on PulseItem['theme'] (brainPulseUtils.ts)", () => assert.ok(/\|\s*"bundle_draft"/.test(PULSE)));
check("theme: THEME_LEVERS.bundle_draft = 'bundle' (brainLogCore.ts)", () => {
  assert.ok(/bundle_draft:\s*"bundle"/.test(LOGCORE));
  assert.equal(THEME_LEVERS.bundle_draft, "bundle");
  assert.equal(leverForTheme("bundle_draft"), "bundle");
  assert.equal(canonicalLever(leverForTheme("bundle_draft")), "bundle");
  assert.equal(leverForTheme("listing_draft"), "title", "plan 14 wiring unchanged");
});

// ---------------------------------------------------------------- purity
check("module: no Deno, no URL imports, no node: imports, no I/O", () => {
  assert.ok(!/\bDeno\b/.test(MOD));
  assert.ok(!/from\s+["']https?:/.test(MOD) && !/import\(\s*["']https?:/.test(MOD));
  assert.ok(!/["']node:/.test(MOD));
  assert.ok(!/\bfetch\s*\(/.test(MOD));
  assert.ok(!/createClient|\.from\(\s*["']|\.rpc\(/.test(MOD));
});
check("zero node: imports anywhere under supabase/functions/", () => {
  const walk = (d) => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
  const files = walk(FN_DIR).filter((f) => /\.(ts|js|mjs|tsx)$/.test(f));
  assert.ok(files.length > 10);
  for (const f of files) {
    assert.ok(!/from\s+["']node:|import\(\s*["']node:|require\(\s*["']node:/.test(readFileSync(f, "utf8")), "node: import in " + f);
  }
});

// ---------------------------------------------------------------- source: modes + dispatch
check("index: three modes in Mode, parsed, and dispatched", () => {
  for (const m of ["bundle_preview", "bundle_confirm_discount", "bundle_undo_discount"]) {
    assert.ok(new RegExp('type Mode =[^;]*"' + m + '"').test(IDX), "Mode " + m);
    assert.ok(new RegExp('body\\?\\.mode === "' + m + '"\\s*\\?\\s*"' + m + '"').test(IDX), "parse " + m);
  }
  assert.ok(/mode === "bundle_preview"\)\s*\{\s*return await handleBundlePreview\(createClient\(supabaseUrl, supabaseServiceKey\), body\);/.test(IDX));
  assert.ok(/mode === "bundle_confirm_discount"\)\s*\{\s*return await handleBundleConfirmDiscount\(/.test(IDX));
  assert.ok(/mode === "bundle_undo_discount"\)\s*\{\s*return await handleBundleUndoDiscount\(/.test(IDX));
  assert.ok(/"bundle_preview", "bundle_confirm_discount", "bundle_undo_discount"/.test(IDX), "invalid_mode message lists bundle modes");
  assert.ok(/from "\.\.\/_shared\/brainBundleAct\.ts"/.test(IDX));
  assert.ok(/undoTypeRow\?\.act_type === BUNDLE_ACT_TYPE\)\s*\{\s*return await handleBundleUndoDiscount\(/.test(IDX), "mode undo routes bundle acts");
});
check("index: preview is DB-only (no ebay-manage-listing call, no eBay context)", () => {
  const b = bodies.handleBundlePreview;
  assert.ok(b.length > 200);
  assert.ok(!/callManageListing|callBundleDiscount|fetch\(|LISTING_FN|ebay-manage-listing|getAccessToken|EBAY_API|INV_API|ctx/.test(b));
  assert.ok(!/_volume_discount/.test(b));
  assert.ok(/loadActGate\(service, BUNDLE_ACT_TYPE\)/.test(b));
  assert.ok(/rpc\("brain_bundle_candidates"\)/.test(b));
  assert.ok(/"products"\)\.select\("id, code, ebay_do_not_list, weight_g"\)/.test(b), "do-not-list read straight from products");
  assert.ok(!/loadEbayDoNotListProductIds|isEbayDoNotListProduct/.test(IDX), "never the empty-on-error helper");
  assert.ok(/planBundlePreview\(/.test(b) && /writeBundleBell\(/.test(b));
  assert.ok(b.indexOf("if (!plan.ok)") < b.indexOf("writeBundleBell("), "refusal before any write");
  assert.ok(/rows_written: 0/.test(b));
});
check("index: bell insert stamps decision_id + idempotent dedupe_key (decision first)", () => {
  const b = bodies.writeBundleBell;
  assert.ok(b.indexOf("insertDecision(") >= 0 && b.indexOf("insertDecision(") < b.indexOf(".upsert("));
  assert.ok(/\{ \.\.\.bell, decision_id: decisionId \}/.test(b));
  assert.ok(/onConflict: "dedupe_key", ignoreDuplicates: true/.test(b));
});
check("index: bundle eBay route = guarded callManageListing with checkBundleEbayAction", () => {
  assert.equal((IDX.match(/functions\/v1\/\$\{LISTING_FN\}/g) || []).length, 1, "still one route");
  assert.ok(/return await callManageListing\(ctx, body, checkBundleEbayAction\)/.test(bodies.callBundleDiscount));
  const cm = fnBody(IDX, "callManageListing");
  assert.ok(/actionCheck \? actionCheck\(body\.action\) : checkEbayAction\(body\.action\)/.test(cm));
  assert.ok(cm.indexOf("actionCheck(body.action)") < cm.indexOf("fetch("));
  for (const n of ["handleBundleConfirmDiscount", "handleBundleUndoDiscount"]) {
    assert.ok(!/callManageListing\(/.test(bodies[n]), n + " must use callBundleDiscount");
  }
});
check("index: confirm runs every check before the first eBay call; update/create_volume_discount only", () => {
  const b = bodies.handleBundleConfirmDiscount;
  const first = b.indexOf("callBundleDiscount(");
  assert.ok(first > 0);
  for (const needle of ['"products").select("id, code, ebay_do_not_list")', "loadActGate(service, BUNDLE_ACT_TYPE)", '"brain_experiments"',
    "BUNDLE_OPEN_EXPERIMENT_STATUSES", "evaluateBundleConfirm(", "if (!plan.ok) return refuseBundle("]) {
    const i = b.indexOf(needle);
    assert.ok(i >= 0 && i < first, needle + " must come before the eBay call");
  }
  assert.ok(/action: "get_volume_discount"/.test(b), "reads current percent with get_volume_discount");
  assert.ok(b.indexOf('action: "get_volume_discount"') < b.indexOf("buildDiscountWriteBody("));
  assert.ok(/if \(!live\.ok\) return refuseBundle\(/.test(b), "abort unless get_volume_discount worked");
  assert.ok(/live_percent_changed/.test(b) && /"no_change"/.test(b));
  assert.equal((b.match(/callBundleDiscount\(/g) || []).length, 2, "exactly get + one write");
  const actions = [...MOD.matchAll(/action: "([a-z_]+)"/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(actions)].sort(), ["create_volume_discount", "replace_promotion_discount", "update_volume_discount"]);
  assert.deepEqual([...ba.BUNDLE_EBAY_ACTIONS].sort(), ["create_volume_discount", "get_volume_discount", "replace_promotion_discount", "update_volume_discount"]);
});
check("index: no publish / end / delete action anywhere in the bundle code", () => {
  assert.ok(!/withdraw|delete_item|delete_offer|publish|create_item|create_offer|update_item_group|delete_volume_discount/.test(BUNDLE_CODE));
  // Stale-scan fix 2026-12-14: later plans (28/52) added "never withdraw" notes in comments and undo strings.
  // Scan for the ACTIONS themselves (quoted action names / call bodies), not prose that says Brain never withdraws.
  assert.ok(!/["'`](withdraw|withdraw_group|delete_item|delete_offer|update_item_group)["'`]|action:\s*["'`](withdraw|delete_item|delete_offer)/.test(IDX), "plan 14 scan still clean");
});
check("index: confirm stores previous percent on the act row; decision via transitionDecision", () => {
  const b = bodies.handleBundleConfirmDiscount;
  assert.ok(/buildBundleActRow\(\{\s*status: "applied"/.test(b) && /buildBundleActRow\(\{\s*status: "failed"/.test(b));
  assert.ok(/previousPercent,/.test(b));
  assert.ok(/transitionDecision\(service, plan\.decisionId, "approved"/.test(b));
  assert.ok(/transitionDecision\(service, plan\.decisionId, "acted"/.test(b));
  assert.ok(/transitionDecision\(service, plan\.decisionId, "failed"/.test(b));
  // Plan 45 (4b5beea) routes the proposal through proposeOrMatchExperiment, which calls proposeExperiment when nothing matches.
  assert.ok(/buildBundleExperimentPlan\(/.test(b) && /propose(OrMatch)?Experiment\(/.test(b) && /activateExperiment\(/.test(b));
  assert.ok(/window_days: ep\.windowDays/.test(b));
  assert.ok(/tripAfterWriteFailures\(service, "bundle_confirm_discount"/.test(b));
  assert.ok(/before_qty: i\.previousPercent/.test(MOD), "act row before_qty = previous percent");
});
check("index: undo restores before_qty via update_volume_discount; acted -> reverted", () => {
  const b = bodies.handleBundleUndoDiscount;
  assert.ok(/evaluateBundleUndo\(/.test(b));
  assert.ok(b.indexOf("evaluateBundleUndo(") < b.indexOf("callBundleDiscount("));
  assert.ok(b.indexOf('action: "get_volume_discount"') < b.indexOf("checkLivePercentMatches(") &&
    b.indexOf("checkLivePercentMatches(") < b.indexOf("buildDiscountWriteBody("));
  assert.ok(/buildDiscountWriteBody\(\{ promotionId: plan\.promotionId, percent: plan\.restorePercent, mode: wm\.mode, expectPercent: plan\.appliedPercent \}\)/.test(b));
  assert.ok(/const restore = asInt\(act\.before_qty\)/.test(MOD) && /restorePercent: restore/.test(MOD));
  assert.ok(/\.update\(\{ status: "undone" \}\)/.test(b) && /\.eq\("status", "applied"\)/.test(b));
  assert.ok(/transitionDecision\(service, plan\.decisionId, "reverted"/.test(b) && /canMove\(current, "reverted"\)/.test(b));
  assert.ok(/status: "reverted", outcome: "revert"/.test(b));
});
check("index: never DELETE brain_decisions / any delete() in bundle code", () => {
  assert.ok(!/\.delete\(/.test(BUNDLE_CODE));
  assert.ok(!/from\("brain_decisions"\)\s*\.delete/.test(IDX));
});
check("index: insertDecision only with proposed/approved (preview decision is proposed)", () => {
  assert.ok(!/insertDecision\([^)]*status:\s*"(acted|reverted|failed|inconclusive|dismissed|expired)"/.test(IDX));
  assert.ok(/buildProposalRow\(bell, BUNDLE_ACTOR\)/.test(MOD));
});
check("index: every refusal in the bundle handlers carries a reason", () => {
  for (const name of ["handleBundlePreview", "handleBundleConfirmDiscount", "handleBundleUndoDiscount"]) {
    const b = bodies[name];
    for (const m of b.matchAll(/\brefuse\(\s*([^,]+),\s*([^,)]+)/g)) {
      const reason = m[2].trim();
      assert.ok(/^"[^"]+/.test(reason) || /^(w|gate)\.reason$/.test(reason) || /^(failReason|undoReason)$/.test(reason), name + ": refuse(" + m[1] + ") reason " + reason);
    }
    assert.ok((b.match(/refuseBundle\(/g) || []).length > 0);
  }
  assert.ok(/return refuse\(r\.code, r\.reason,/.test(fnBody(IDX, "refuseBundle")));
});
check("index: smoke rows honor is_test (bell key -smoke, payload.is_test, experiment is_test)", () => {
  assert.ok(/const isTest = body\.is_test === true;/.test(bodies.handleBundlePreview));
  assert.ok(/"-smoke"/.test(MOD) && /is_test: isTest/.test(MOD) && /isTest: payload\.is_test === true/.test(MOD));
});
check("index: parses after type stripping (node --check)", () => {
  for (const [label, src] of [["index", IDX_SRC], ["brainBundleAct", MOD_SRC]]) {
    const js = stripTypeScriptTypes(src, { mode: "strip" });
    const dir = mkdtempSync(join(tmpdir(), "kk15p6-"));
    try {
      const f = join(dir, label + ".mjs");
      writeFileSync(f, js);
      const r = spawnSync(process.execPath, ["--check", f], { encoding: "utf8" });
      assert.equal(r.status, 0, label + ": " + (r.stderr || "").slice(0, 400));
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }
});

// ---------------------------------------------------------------- pure: preview
const row = (id, code, price, cost, qty, extra = {}) => ({
  product_id: id, code, name: code, price, ebay_price_cents: Math.round(price * 100), unit_cost: cost,
  ebay_status: "active", sellable_qty: qty, is_virtual_bundle_parent: false, live_bundle_parent_count: 0, ...extra,
});
const charmCodes = ["KK-0008", "KK_0066", "KK-0013", "KK-0059", "KK-0023", "KK_0064"];
const candidates = charmCodes.map((c, i) => row("c" + i, c, 12.99, 1.5, 5));
const products = candidates.map((c) => ({ id: c.product_id, code: c.code, ebay_do_not_list: false, weight_g: 60 }));
const OK_GATE = { ok: true };
const ET = "2026-12-09";
const pv = (over = {}) => ba.planBundlePreview({ requestBody: {}, gate: OK_GATE, candidates, products, acts: [], etDate: ET, ...over });

let PREVIEW = null;
check("preview: one charms buy-2 draft 10 -> 15, bundle_draft bell + proposed decision lever bundle", () => {
  const p = pv();
  assert.equal(p.ok, true, p.reason);
  PREVIEW = p;
  assert.equal(p.kind, "buy2_discount");
  assert.equal(p.bell.theme, "bundle_draft");
  assert.equal(p.bell.payload.lever, "bundle_discount");
  assert.equal(p.bell.payload.promotion_id, "1116296193607@EBAY_US");
  assert.equal(p.bell.payload.previous_percent, 10);
  assert.equal(p.bell.payload.proposed_percent, 15);
  assert.equal(p.bell.payload.member_product_ids.length, 6);
  assert.equal(p.decision.status, "proposed");
  assert.equal(p.decision.lever, "bundle");
  assert.equal(p.decision.dedupe_key, p.bell.dedupe_key);
  assert.ok(p.bell.dedupe_key.startsWith(ET + ":bundle_draft:discount:charms:"));
  assert.equal(p.decision.is_test, false);
});
check("preview: same input -> same dedupe_key (idempotent); is_test -> -smoke key + test decision", () => {
  assert.equal(pv().dedupeKey, PREVIEW.dedupeKey);
  const t = pv({ isTest: true, requestBody: { is_test: true } });
  assert.ok(t.dedupeKey.startsWith(ET + "-smoke:"));
  assert.equal(t.decision.is_test, true);
  assert.equal(t.bell.payload.is_test, true);
});
check("preview: current percent follows the latest applied act (15 -> 20)", () => {
  const acts = [{ after_qty: 15, after_text: ba.discountSideText({ promotionId: "1116296193607@EBAY_US", percent: 15 }) },
    { after_qty: 10, after_text: ba.discountSideText({ promotionId: "1116296193607@EBAY_US", percent: 10 }) }];
  const p = pv({ acts });
  assert.equal(p.ok, true, p.reason);
  assert.equal(p.bell.payload.previous_percent, 15);
  assert.equal(p.bell.payload.proposed_percent, 20);
});
check("preview refusals: gate / candidates / do-not-list / acts errors / nothing clears / bad body", () => {
  refused(pv({ gate: { ok: false, code: "kill_switch_off", reason: "Acts are off." } }), "kill_switch_off");
  refused(pv({ gate: null }), "settings_unavailable");
  refused(pv({ candidates: null, candidatesError: { message: "function missing" } }), "candidates_lookup_failed");
  refused(pv({ products: null, productsError: { message: "boom" } }), "do_not_list_lookup_failed");
  refused(pv({ acts: null, actsError: { message: "boom" } }), "act_log_lookup_failed");
  refused(pv({ candidates: [] }), "nothing_clears");
  const flagged = products.map((p, i) => (i === 0 ? { ...p, ebay_do_not_list: null } : p));
  const r = refused(pv({ products: flagged }), "nothing_clears");
  assert.ok(Array.isArray(r.refusals) && r.refusals.some((x) => /do_not_list_not_clear/.test(x.reason)));
  refused(pv({ requestBody: { ad_rate: 1.5 } }), "invalid_ad_rate");
  refused(pv({ requestBody: { prefer: "mix" } }), "invalid_prefer");
  refused(pv({ requestBody: { action: "publish" } }), "ebay_action_not_allowed");
  refused(pv({ etDate: "bad" }), "invalid_date");
  refused(ba.planBundlePreview(null), "invalid_body");
});

// ---------------------------------------------------------------- pure: confirm
const DEC = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const bellOf = (over = {}) => ({ id: "n1", theme: "bundle_draft", sku: PREVIEW.sku, dismissed_at: null, acted_at: null, decision_id: DEC, payload: PREVIEW.bell.payload, ...over });
const guardOk = { rows: products.map((p) => ({ id: p.id, code: p.code, ebay_do_not_list: false })), error: null };
const cf = (over = {}) => ba.evaluateBundleConfirm({ requestBody: { notification_id: "n1" }, bell: bellOf(), guard: guardOk, gate: OK_GATE,
  openExperiments: { rows: [], error: null }, decision: { status: "proposed" }, ...over });
check("confirm: ok plan from a proposed decision (needs approve), member SKUs for the experiment check", () => {
  const p = cf();
  assert.equal(p.ok, true, p.reason);
  assert.equal(p.needsApprove, true);
  assert.equal(p.previousPercent, 10);
  assert.equal(p.proposedPercent, 15);
  assert.equal(p.promotionId, "1116296193607@EBAY_US");
  assert.equal(p.memberSkus.length, 6);
  assert.ok(canMove("proposed", "approved") && canMove("approved", "acted") && canMove("acted", "reverted"));
});
check("confirm refusals: do-not-list fail closed (error / missing member / null / true)", () => {
  refused(cf({ guard: { rows: null, error: { message: "boom" } } }), "do_not_list_lookup_error");
  refused(cf({ guard: null }), "do_not_list_lookup_missing");
  refused(cf({ guard: { rows: guardOk.rows.slice(1), error: null } }), "do_not_list_member_missing");
  refused(cf({ guard: { rows: guardOk.rows.map((r, i) => (i === 2 ? { ...r, ebay_do_not_list: null } : r)), error: null } }), "do_not_list_unknown");
  refused(cf({ guard: { rows: guardOk.rows.map((r, i) => (i === 2 ? { ...r, ebay_do_not_list: true } : r)), error: null } }), "ebay_do_not_list");
  // An empty set (what the empty-on-error helper returns) is never clearance.
  refused(cf({ guard: { rows: [], error: null } }), "do_not_list_member_missing");
});
check("confirm refusals: settings / cap / experiment / decision / bell", () => {
  refused(cf({ gate: { ok: false, code: "settings_unavailable", reason: "Brain settings are unreadable." } }), "settings_unavailable");
  refused(cf({ gate: { ok: false, code: "daily_cap_reached", reason: "Daily cap reached for ebay_bundle_discount (3/3)." } }), "daily_cap_reached");
  refused(cf({ gate: { ok: false, code: "act_type_disabled", reason: "Act type ebay_bundle_discount is not enabled." } }), "act_type_disabled");
  refused(cf({ openExperiments: { rows: [{ id: "e1" }], error: null } }), "open_experiment");
  refused(cf({ openExperiments: null }), "open_experiment_lookup_failed");
  refused(cf({ openExperiments: { rows: null, error: { message: "x" } } }), "open_experiment_lookup_failed");
  refused(cf({ decision: { status: "dismissed" } }), "decision_unavailable");
  refused(cf({ decision: { error: { message: "x" } } }), "decision_unavailable");
  refused(cf({ bell: null }), "bell_not_found");
  refused(cf({ bellError: { message: "x" } }), "bell_lookup_failed");
  refused(cf({ bell: bellOf({ theme: "listing_draft" }) }), "not_bundle_draft");
  refused(cf({ bell: bellOf({ acted_at: "2026-12-09T12:00:00Z" }) }), "bell_already_acted");
  refused(cf({ bell: bellOf({ dismissed_at: "2026-12-09T12:00:00Z" }) }), "bell_dismissed");
  refused(cf({ bell: bellOf({ decision_id: null }) }), "decision_unavailable");
  refused(cf({ bell: bellOf({ payload: { ...PREVIEW.bell.payload, kind: "new_pack" } }) }), "not_discount_draft");
  refused(cf({ bell: bellOf({ payload: { ...PREVIEW.bell.payload, promotion_id: null } }) }), "draft_payload_invalid");
  refused(cf({ bell: bellOf({ payload: { ...PREVIEW.bell.payload, proposed_percent: 40 } }) }), "percent_out_of_range");
  refused(cf({ requestBody: { notification_id: "n1", action: "delete_volume_discount" } }), "ebay_action_not_allowed");
});
const liveResp = (pct, extra = []) => ({ success: true, promotion: { discountRules: [
  { discountSpecification: { minQuantity: 2 }, discountBenefit: { percentageOffOrder: String(pct) } }, ...extra] } });
check("live read: get_volume_discount -> percent; fails closed", () => {
  assert.deepEqual(ba.readLivePercent(liveResp(10)), { ok: true, percent: 10 });
  assert.deepEqual(ba.readLivePercent({ success: true, promotion: { discountRules: [
    { discountSpecification: { minQuantity: 1 }, discountBenefit: { percentageOffOrder: "0" } },
    { discountSpecification: { minQuantity: 2 }, discountBenefit: { percentageOffOrder: "15" } }] } }), { ok: true, percent: 15 });
  refused(ba.readLivePercent({ success: false, error: "HTTP 500" }), "live_read_failed");
  refused(ba.readLivePercent(null), "live_read_failed");
  refused(ba.readLivePercent({ success: true, promotion: {} }), "live_percent_unknown");
  refused(ba.readLivePercent(liveResp(10, [{ discountSpecification: { minQuantity: 3 }, discountBenefit: { percentageOffOrder: "20" } }])), "multi_tier_promotion");
});
check("write body: update_volume_discount on a promotion; create only when none exists", () => {
  const u = ba.buildDiscountWriteBody({ promotionId: "P1", percent: 15 });
  assert.deepEqual(u.body, { action: "update_volume_discount", promotionId: "P1", tiers: [{ minQuantity: 2, percentOff: 15 }] });
  const c = ba.buildDiscountWriteBody({ promotionId: null, listingId: "377", productCode: "KK-0001", percent: 15 });
  assert.equal(c.body.action, "create_volume_discount");
  refused(ba.buildDiscountWriteBody({ promotionId: null, percent: 15 }), "draft_payload_invalid");
  refused(ba.buildDiscountWriteBody({ promotionId: "P1", percent: 99 }), "percent_out_of_range");
  for (const a of ["get_volume_discount", "update_volume_discount", "create_volume_discount"]) assert.equal(ba.checkBundleEbayAction(a).ok, true);
  for (const a of ["publish", "withdraw", "delete_item", "delete_volume_discount", "update_item", ""]) assert.equal(ba.checkBundleEbayAction(a).ok, false, a);
});
let APPLIED = null;
check("act row: previous percent stored in before_qty (+ before_text JSON), lever bundle_discount", () => {
  const plan = cf();
  const r = ba.buildBundleActRow({ status: "applied", plan, promotionId: plan.promotionId, previousPercent: 10, newPercent: 15, notificationId: "n1", createdBy: "u1" });
  assert.equal(r.act_type, "ebay_bundle_discount");
  assert.equal(r.lever, "bundle_discount");
  assert.equal(canonicalLever(r.lever), "bundle");
  assert.equal(r.before_qty, 10);
  assert.equal(r.after_qty, 15);
  assert.equal(JSON.parse(r.before_text).percent, 10);
  assert.equal(JSON.parse(r.after_text).promotion_id, plan.promotionId);
  assert.equal(r.decision_id, DEC);
  APPLIED = { ...r, id: "act-1" };
  const f = ba.buildBundleActRow({ status: "failed", plan, promotionId: plan.promotionId, previousPercent: 10, newPercent: 15, notificationId: "n1", createdBy: "u1", error: "HTTP 500" });
  assert.equal(f.after_qty, 10);
  assert.equal(f.error, "HTTP 500");
});

// ---------------------------------------------------------------- pure: undo
const ud = (over = {}) => ba.evaluateBundleUndo({ requestBody: { act_log_id: "act-1" }, actRow: APPLIED, priorUndos: { rows: [], error: null },
  guard: guardOk, gate: OK_GATE, ...over });
check("undo: restores the stored previous percent (before_qty) on the same promotion", () => {
  const p = ud();
  assert.equal(p.ok, true, p.reason);
  assert.equal(p.restorePercent, 10);
  assert.equal(p.appliedPercent, 15);
  assert.equal(p.promotionId, "1116296193607@EBAY_US");
  assert.equal(p.memberProductIds.length, 6);
  const body = ba.buildDiscountWriteBody({ promotionId: p.promotionId, percent: p.restorePercent }).body;
  assert.deepEqual(body, { action: "update_volume_discount", promotionId: p.promotionId, tiers: [{ minQuantity: 2, percentOff: 10 }] });
  assert.equal(ba.checkLivePercentMatches(15, p.appliedPercent), null);
  refused(ba.checkLivePercentMatches(20, p.appliedPercent), "live_percent_drift");
  refused(ba.checkLivePercentMatches(null, p.appliedPercent), "live_percent_unknown");
  const row = ba.buildBundleUndoActRow({ status: "applied", plan: p, createdBy: "u1" });
  assert.equal(row.undo_of, "act-1");
  assert.equal(row.before_qty, 15);
  assert.equal(row.after_qty, 10);
  assert.deepEqual(ba.currentPercentsFromActs([row, APPLIED]), { "1116296193607@EBAY_US": 10 }, "after undo the preview sees 10% again");
});
check("undo refusals: act state / earlier undo / missing percent / do-not-list / settings", () => {
  refused(ud({ actRow: null }), "act_not_found");
  refused(ud({ actRowError: { message: "x" } }), "act_lookup_failed");
  refused(ud({ actRow: { ...APPLIED, act_type: "ebay_listing_text" } }), "not_bundle_act");
  refused(ud({ actRow: { ...APPLIED, undo_of: "act-0" } }), "undo_of_undo");
  refused(ud({ actRow: { ...APPLIED, status: "undone" } }), "already_undone");
  refused(ud({ actRow: { ...APPLIED, status: "failed" } }), "not_applied");
  refused(ud({ priorUndos: { rows: [{ id: "u" }], error: null } }), "already_undone");
  refused(ud({ priorUndos: null }), "undo_lookup_failed");
  refused(ud({ actRow: { ...APPLIED, before_qty: null } }), "nothing_to_restore");
  refused(ud({ guard: { rows: null, error: { message: "x" } } }), "do_not_list_lookup_error");
  refused(ud({ gate: { ok: false, code: "settings_unavailable", reason: "Brain settings are unreadable." } }), "settings_unavailable");
});

// ---------------------------------------------------------------- end-and-recreate (2026-12-09, eBay 38232)
async function checkAsync(name, fn) {
  try { await fn(); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
const CHARMS = "1116296193607@EBAY_US";
const LIVE_CHARMS = () => ({
  name: "Charms - buy 2+ save 10%", description: "Mix & match charms: buy 2+, save 10%",
  startDate: "2026-10-24T04:01:22.000Z", endDate: "2027-10-24T04:00:22.000Z", marketplaceId: "EBAY_US",
  promotionStatus: "RUNNING", promotionImageUrl: "https://img/x.png", priority: "PRIORITY_2",
  inventoryCriterion: { inventoryCriterionType: "INVENTORY_BY_VALUE", inventoryItems: null, listingIds: ["377636426744", "377134702047"], ruleCriteria: null },
  discountRules: [{ discountSpecification: { minQuantity: 2 }, discountBenefit: { percentageOffOrder: "10" }, ruleOrder: -1 }],
  promotionType: "ORDER_DISCOUNT", promotionId: CHARMS,
});
/** Mocked eBay Marketing API. opts: failCreatePct (Set of percents whose create fails), failCreateTimes, storePct (override stored percent), failAll. */
function mockEbay(opts = {}) {
  const promos = new Map([[CHARMS, LIVE_CHARMS()]]);
  const calls = [];
  let n = 0, createFails = 0;
  const pctOf = (body) => Number(body?.discountRules?.find((r) => r.discountSpecification?.minQuantity === 2)?.discountBenefit?.percentageOffOrder);
  const call = async (method, path, body) => {
    calls.push(method + " " + path);
    if (opts.failAll) return { ok: false, status: 500, data: { errors: [{ errorId: 1 }] } };
    let m;
    if (method === "GET" && (m = path.match(/^\/item_promotion\/(.+)$/))) {
      const pr = promos.get(m[1]);
      return pr ? { ok: true, status: 200, data: JSON.parse(JSON.stringify(pr)) } : { ok: false, status: 404, data: { errors: [{ errorId: 38200 }] } };
    }
    if (method === "POST" && (m = path.match(/^\/promotion\/(.+)\/(pause|resume)$/))) {
      const pr = promos.get(decodeURIComponent(m[1]));
      if (!pr) return { ok: false, status: 404, data: {} };
      if (m[2] === "pause" && pr.promotionStatus === "RUNNING") pr.promotionStatus = "PAUSED";
      else if (m[2] === "resume" && pr.promotionStatus === "PAUSED") pr.promotionStatus = "RUNNING";
      else return { ok: false, status: 409, data: { errors: [{ message: "bad state " + pr.promotionStatus }] } };
      return { ok: true, status: 204, data: null };
    }
    if (method === "DELETE" && (m = path.match(/^\/item_promotion\/(.+)$/))) {
      const pr = promos.get(m[1]);
      if (!pr) return { ok: false, status: 404, data: {} };
      if (pr.promotionStatus === "RUNNING") return { ok: false, status: 400, data: { errors: [{ errorId: 38216 }] } };
      promos.delete(m[1]);
      return { ok: true, status: 204, data: null };
    }
    if (method === "POST" && path === "/item_promotion") {
      const pct = pctOf(body);
      if ((opts.failCreatePct && opts.failCreatePct.has(pct)) || (opts.failCreateTimes && createFails < opts.failCreateTimes)) {
        createFails++;
        return { ok: false, status: 400, data: { errors: [{ errorId: 38999, message: "create refused" }] } };
      }
      assert.equal(body.promotionStatus, "SCHEDULED");
      assert.ok(!("promotionId" in body), "create body carries no promotionId");
      const id = "NEW-" + (++n) + "@EBAY_US";
      const stored = JSON.parse(JSON.stringify(body));
      if (opts.storePct !== undefined && pct !== 10) stored.discountRules[0].discountBenefit.percentageOffOrder = String(opts.storePct);
      promos.set(id, { ...stored, promotionId: id, promotionStatus: "RUNNING" });
      return { ok: true, status: 201, data: null, location: "https://api.ebay.com/sell/marketing/v1/item_promotion/" + id };
    }
    return { ok: false, status: 400, data: { error: "unmocked " + method + " " + path } };
  };
  return { promos, calls, call };
}
const RUN = (eb, over = {}) => rp.replacePromotionDiscount({ promotionId: CHARMS, minQuantity: 2, percentOff: 15, expectPercent: 10, call: eb.call,
  sleep: async () => {}, now: () => new Date("2026-12-09T17:00:00.000Z"), verifyTries: 3, ...over });

await checkAsync("replace (mock eBay): happy path pause -> create copy -> verify RUNNING 15% -> delete old", async () => {
  const eb = mockEbay();
  const r = await RUN(eb);
  assert.equal(r.success, true, r.error);
  assert.equal(r.code, "replaced");
  assert.equal(r.oldPromotionId, CHARMS);
  assert.equal(r.newPromotionId, "NEW-1@EBAY_US");
  assert.equal(r.livePromotionId, "NEW-1@EBAY_US");
  assert.equal(r.livePercent, 15);
  assert.equal(r.previousPercent, 10);
  assert.equal(r.verifiedStatus, "RUNNING");
  assert.ok(!eb.promos.has(CHARMS), "old promo deleted");
  const nw = eb.promos.get("NEW-1@EBAY_US");
  assert.equal(nw.name, "Charms - buy 2+ save 15%");
  assert.equal(nw.description, "Mix & match charms: buy 2+, save 15%");
  assert.equal(nw.promotionType, "ORDER_DISCOUNT");
  assert.equal(nw.priority, "PRIORITY_2");
  assert.equal(nw.promotionImageUrl, "https://img/x.png");
  assert.equal(nw.endDate, "2027-10-24T04:00:22.000Z");
  assert.equal(nw.startDate, "2026-12-09T17:00:05.000Z");
  assert.deepEqual(nw.inventoryCriterion, { inventoryCriterionType: "INVENTORY_BY_VALUE", listingIds: ["377636426744", "377134702047"] });
  assert.equal(nw.discountRules.length, 1, "one rule, no qty-1 baseline");
  assert.equal(nw.discountRules[0].ruleOrder, 1);
  assert.equal(nw.discountRules[0].discountBenefit.percentageOffOrder, "15");
  assert.deepEqual(r.steps.map((s) => s.step.replace(/#\d+$/, "")), ["read_original", "pause_original", "create_new", "verify_new", "delete_original"]);
  assert.equal(r.snapshot.name, "Charms - buy 2+ save 10%", "snapshot is the original");
  assert.ok(eb.calls.indexOf("POST /promotion/" + encodeURIComponent(CHARMS) + "/pause") < eb.calls.indexOf("POST /item_promotion"), "pause before create");
});
await checkAsync("replace (mock eBay): create refused while old exists -> delete paused old -> retry create OK", async () => {
  const eb = mockEbay({ failCreateTimes: 1 });
  const r = await RUN(eb);
  assert.equal(r.success, true, r.error);
  assert.equal(r.livePromotionId, "NEW-1@EBAY_US");
  assert.ok(r.steps.some((s) => s.step === "delete_original_before_retry" && s.ok));
  assert.ok(r.steps.some((s) => s.step === "create_new_retry" && s.ok));
  assert.ok(!eb.promos.has(CHARMS));
});
await checkAsync("replace (mock eBay): create fails -> original recreated from snapshot and verified 10% RUNNING", async () => {
  const eb = mockEbay({ failCreatePct: new Set([15]) });
  const r = await RUN(eb);
  assert.equal(r.success, false);
  assert.equal(r.code, "create_failed_restored");
  assert.equal(r.restored, true);
  assert.equal(r.restoreMode, "recreate");
  assert.equal(r.livePromotionId, "NEW-1@EBAY_US", "restored copy has a new id");
  assert.equal(r.livePercent, 10);
  const back = eb.promos.get(r.livePromotionId);
  assert.equal(back.name, "Charms - buy 2+ save 10%");
  assert.equal(back.discountRules[0].discountBenefit.percentageOffOrder, "10");
  assert.equal(back.promotionStatus, "RUNNING");
  assert.deepEqual(back.inventoryCriterion.listingIds, ["377636426744", "377134702047"]);
  assert.equal(eb.promos.size, 1, "exactly one Charms promo live");
});
await checkAsync("replace (mock eBay): verify fails (eBay stored 14%) -> unverified copy deleted, original resumed + verified", async () => {
  const eb = mockEbay({ storePct: 14 });
  const r = await RUN(eb);
  assert.equal(r.success, false);
  assert.equal(r.code, "verify_failed_restored");
  assert.equal(r.restoreMode, "resume");
  assert.equal(r.livePromotionId, CHARMS, "original id back");
  assert.equal(r.newPromotionId, "NEW-1@EBAY_US");
  assert.ok(!eb.promos.has("NEW-1@EBAY_US"), "unverified copy deleted");
  assert.equal(eb.promos.get(CHARMS).promotionStatus, "RUNNING");
  assert.equal(eb.promos.size, 1);
});
await checkAsync("replace (mock eBay): nothing comes back -> restore_failed, live id null (check Seller Hub)", async () => {
  const eb = mockEbay({ failCreatePct: new Set([10, 15]) });
  const r = await RUN(eb);
  assert.equal(r.success, false);
  assert.equal(r.code, "restore_failed");
  assert.equal(r.livePromotionId, null);
  const o = ba.discountWriteOutcome({ action: "replace_promotion_discount", promotionId: CHARMS }, { httpStatus: 200, data: { ...r }, threw: null });
  assert.equal(o.wrote, false);
  assert.equal(o.afterPromotionId, "", "unknown -> group fails closed");
});
await checkAsync("replace (mock eBay): read-only refusals make no writes (SCHEDULED / percent moved / no change)", async () => {
  for (const [mut, over, code] of [
    [(p) => { p.promotionStatus = "SCHEDULED"; }, {}, "not_replaceable"],
    [(p) => { p.promotionType = "MARKDOWN_SALE"; }, {}, "not_replaceable"],
    [() => {}, { expectPercent: 12 }, "live_percent_changed"],
    [() => {}, { percentOff: 10 }, "no_change"],
  ]) {
    const eb = mockEbay();
    mut(eb.promos.get(CHARMS));
    const r = await RUN(eb, over);
    assert.equal(r.success, false);
    assert.equal(r.code, code);
    assert.equal(r.livePromotionId, CHARMS);
    assert.deepEqual(eb.calls, ["GET /item_promotion/" + CHARMS], code + ": read only");
  }
  const eb = mockEbay({ failAll: true });
  const r = await RUN(eb);
  assert.equal(r.code, "read_failed");
  assert.equal(r.livePromotionId, CHARMS);
});
check("replace: write mode from the live promo (RUNNING/PAUSED -> replace, SCHEDULED/DRAFT -> update)", () => {
  const resp = (status, type = "ORDER_DISCOUNT") => ({ success: true, promotion: { ...LIVE_CHARMS(), promotionStatus: status, promotionType: type } });
  assert.equal(ba.discountWriteMode(resp("RUNNING")).mode, "replace");
  assert.equal(ba.discountWriteMode(resp("PAUSED", "VOLUME_DISCOUNT")).mode, "replace");
  assert.equal(ba.discountWriteMode(resp("SCHEDULED")).mode, "update");
  refused(ba.discountWriteMode(resp("ENDED")), "promotion_not_editable");
  refused(ba.discountWriteMode(resp("RUNNING", "CODED_COUPON")), "promotion_not_editable");
  refused(ba.discountWriteMode({ success: false }), "live_read_failed");
  const b = ba.buildDiscountWriteBody({ promotionId: CHARMS, percent: 15, mode: "replace", expectPercent: 10 }).body;
  assert.deepEqual(b, { action: "replace_promotion_discount", promotionId: CHARMS, minQuantity: 2, percentOff: 15, expectPercent: 10 });
  assert.equal(ba.checkBundleEbayAction("replace_promotion_discount").ok, true);
  assert.equal(ba.checkBundleEbayAction("delete_volume_discount").ok, false);
});
check("replace: outcome -> act row promotion ids (new id on success; restored id / '' on failure)", () => {
  const body = { action: "replace_promotion_discount", promotionId: CHARMS };
  const ok = ba.discountWriteOutcome(body, { httpStatus: 200, threw: null, data: { success: true, code: "replaced", oldPromotionId: CHARMS, newPromotionId: "N2", livePromotionId: "N2", steps: [{ step: "x", ok: true }], snapshot: { name: "s" } } });
  assert.equal(ok.wrote, true); assert.equal(ok.afterPromotionId, "N2"); assert.equal(ok.replace.new_promotion_id, "N2"); assert.deepEqual(ok.snapshot, { name: "s" });
  const rs = ba.discountWriteOutcome(body, { httpStatus: 200, threw: null, data: { success: false, code: "create_failed_restored", restored: true, oldPromotionId: CHARMS, livePromotionId: "R1", steps: [] } });
  assert.equal(rs.wrote, false); assert.equal(rs.restored, true); assert.equal(rs.afterPromotionId, "R1");
  assert.equal(ba.discountWriteOutcome(body, { httpStatus: 0, threw: "timeout", data: null }).afterPromotionId, "", "threw = unknown");
  assert.equal(ba.discountWriteOutcome(body, { httpStatus: 500, threw: null, data: { error: "token" } }).afterPromotionId, CHARMS, "refused before eBay = old id");
  const up = ba.discountWriteOutcome({ action: "update_volume_discount", promotionId: "P1" }, { httpStatus: 200, threw: null, data: { success: true } });
  assert.equal(up.wrote, true); assert.equal(up.afterPromotionId, "P1"); assert.equal(up.replaced, false);
  const plan = cf();
  const row = ba.buildBundleActRow({ status: "applied", plan, promotionId: CHARMS, previousPercent: 10, newPercent: 15, notificationId: "n1", createdBy: "u1",
    afterPromotionId: "N2", beforeExtra: { snapshot: { name: "s" } }, afterExtra: { replace: ok.replace } });
  assert.equal(JSON.parse(row.before_text).promotion_id, CHARMS);
  assert.equal(JSON.parse(row.before_text).snapshot.name, "s");
  assert.equal(JSON.parse(row.after_text).promotion_id, "N2");
  assert.equal(JSON.parse(row.after_text).replace.code, "replaced");
  const ep = ba.buildBundleExperimentPlan({ sku: "KK-0008", previousPercent: 10, newPercent: 15, promotionId: CHARMS, afterPromotionId: "N2", groupKey: "charms", decisionId: DEC });
  assert.equal(ep.input.before_patch.promotion_id, CHARMS); assert.equal(ep.input.after_patch.promotion_id, "N2");
  // Undo of that row targets N2 and the undo row records the newer id.
  const u = ba.evaluateBundleUndo({ requestBody: { act_log_id: "act-9" }, actRow: { ...row, id: "act-9" }, priorUndos: { rows: [], error: null }, guard: guardOk, gate: OK_GATE });
  assert.equal(u.ok, true, u.reason); assert.equal(u.promotionId, "N2");
  const urow = ba.buildBundleUndoActRow({ status: "applied", plan: u, createdBy: "u1", afterPromotionId: "N3" });
  assert.equal(JSON.parse(urow.before_text).promotion_id, "N2"); assert.equal(JSON.parse(urow.after_text).promotion_id, "N3");
  globalThis.__ROWS = { row: { ...row, status: "undone", created_at: "2026-12-09T17:00:00Z" }, urow: { ...urow, created_at: "2026-12-09T17:05:00Z" } };
});
check("replace: group's live promotion id comes from the newest act row (preview + confirm + undo)", () => {
  const { row, urow } = globalThis.__ROWS;
  const st = ba.groupPromotionsFromActs([row, urow]);
  assert.deepEqual(st.charms, { promotionId: "N3", percent: 10 });
  const g = ba.buildGroupsInput(ba.currentPercentsFromActs([urow, row]), st).find((x) => x.key === "charms");
  assert.equal(g.promotionId, "N3"); assert.equal(g.currentPercent, 10);
  assert.equal(ba.buildGroupsInput({}, {}).find((x) => x.key === "charms").promotionId, CHARMS, "untouched group keeps BUNDLE_GROUPS id");
  const r = ba.resolveGroupPromotion(st, "charms", CHARMS);
  assert.equal(r.ok, true); assert.equal(r.promotionId, "N3"); assert.equal(r.fromActs, true);
  assert.equal(ba.resolveGroupPromotion({}, "charms", CHARMS).promotionId, CHARMS);
  const failedUnknown = { ...urow, status: "failed", created_at: "2026-12-09T17:10:00Z", after_text: JSON.stringify({ promotion_id: "", percent: 10, group_key: "charms" }) };
  refused(ba.resolveGroupPromotion(ba.groupPromotionsFromActs([row, urow, failedUnknown]), "charms", CHARMS), "group_promotion_unknown");
  const previewed = { ...urow, status: "previewed", created_at: "2026-12-09T18:00:00Z", after_text: JSON.stringify({ promotion_id: "ZZ", group_key: "charms" }) };
  assert.equal(ba.groupPromotionsFromActs([row, urow, previewed]).charms.promotionId, "N3", "previewed rows ignored");
});
check("replace: wiring (ebay-manage-listing action, brain-safe-act confirm/undo order, pure module)", () => {
  const EML = read("supabase/functions/ebay-manage-listing/index.ts");
  assert.ok(/import \{ replacePromotionDiscount \} from "\.\.\/_shared\/ebayPromoReplace\.ts";/.test(EML));
  assert.ok(/action === "replace_promotion_discount"/.test(EML));
  const RP = stripComments(read("supabase/functions/_shared/ebayPromoReplace.ts"));
  assert.ok(!/from\s+["'](node:|https?:|npm:|jsr:)/.test(RP) && !/\bDeno\./.test(RP), "pure module");
  assert.ok(!/inventory_item|\/offer|withdraw|publish/.test(RP), "never touches listings/offers");
  const c = bodies.handleBundleConfirmDiscount;
  assert.ok(c.indexOf("resolveGroupPromotion(") > 0 && c.indexOf("resolveGroupPromotion(") < c.indexOf("callBundleDiscount("), "resolve live id before eBay");
  assert.ok(c.indexOf("discountWriteMode(") < c.indexOf("buildDiscountWriteBody("));
  assert.ok(/mode: writeMode,\s*expectPercent: previousPercent/.test(c));
  assert.ok(/discountWriteOutcome\(/.test(c) && /afterPromotionId: newPromotionId/.test(c));
  const u = bodies.handleBundleUndoDiscount;
  assert.ok(u.indexOf("promotion_replaced") > 0 && u.indexOf("promotion_replaced") < u.indexOf("callBundleDiscount("));
  assert.ok(/afterPromotionId: outcome\.afterPromotionId/.test(u));
  assert.ok(/\.in\("status", \["applied", "undone", "failed"\]\)/.test(bodies.handleBundlePreview), "preview reads failed/undone rows for the live id");
});

check("every refusal seen has a reason; every REFUSAL_REASONS entry is non-empty", () => {
  assert.ok(REFUSALS.length > 40, "saw " + REFUSALS.length);
  for (const [k, v] of Object.entries(ba.REFUSAL_REASONS)) assert.ok(typeof v === "string" && v.trim(), k);
  for (const r of REFUSALS) assert.ok(r.reason.trim().length > 0, r.code);
});

console.log("\n" + passed + " passed, " + failed + " failed");
console.log("canonicalLever('" + ba.BUNDLE_LEVER_TOKEN + "') = " + canonicalLever(ba.BUNDLE_LEVER_TOKEN) + "; windowFor('bundle') = " + windowFor("bundle"));
process.exit(failed ? 1 : 0);
