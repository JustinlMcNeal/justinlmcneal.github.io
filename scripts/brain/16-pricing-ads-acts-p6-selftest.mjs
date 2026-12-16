#!/usr/bin/env node
// KK Brain pricing and ads -- preview / confirm self-test (brain/16-pricing-ads-acts phase 6).
// Run: node scripts/brain/16-pricing-ads-acts-p6-selftest.mjs  (Node 24 runs the .ts modules directly)
// Pure-module tests of _shared/brainPriceAct.ts (+ brainLogCore / brainExperimentCore) plus a source
// scan of brain-safe-act/index.ts (that edge file uses Deno, so it is read as text, never imported).
// No network, no DB, no eBay, no secrets. Exits 1 on any failure.

import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { stripTypeScriptTypes } from "node:module";
import * as pa from "../../supabase/functions/_shared/brainPriceAct.ts";
import { leverForTheme, THEME_LEVERS, canMove } from "../../supabase/functions/_shared/brainLogCore.ts";
import { canonicalLever, windowFor } from "../../supabase/functions/_shared/brainExperimentCore.ts";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const FN_DIR = join(ROOT, "supabase", "functions");
const read = (rel) => readFileSync(join(ROOT, rel), "utf8");
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");

const IDX_SRC = read("supabase/functions/brain-safe-act/index.ts");
const IDX = stripComments(IDX_SRC);
const MOD_SRC = read("supabase/functions/_shared/brainPriceAct.ts");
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

const PRICE_FNS = ["refusePrice", "callPriceWrite", "writePriceBell", "handlePricePreview", "handlePriceConfirm"];
const bodies = Object.fromEntries(PRICE_FNS.map((n) => { try { return [n, fnBody(IDX, n)]; } catch { return [n, ""]; } }));
const PRICE_CODE = PRICE_FNS.map((n) => bodies[n]).join("\n") + "\n" + MOD;

// ---------------------------------------------------------------- fixtures
const PID = "11111111-2222-4333-8444-555555555555";
const DEC = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const NID = "99999999-8888-4777-8666-555555555555";
const ET = "2026-12-09";
// $24.99 stored, 8% stored ad, unit cost $6.00, 100 g (landed ~ $8.17 with supplier ship), $4.85 label.
const product = (over = {}) => ({
  id: PID, code: "KK-TEST-1", ebay_sku: "KK-TEST-1", ebay_offer_id: "OFF1", ebay_listing_id: "L1",
  ebay_price_cents: 2499, ebay_ad_rate_pct: "8.00", ebay_do_not_list: false, unit_cost: 6, weight_g: 100, ...over,
});
const preview = (body, over = {}) => pa.planPricePreview({
  requestBody: { mode: "price_preview", product_id: PID, ...body },
  gate: { ok: true }, product: product(), etDate: ET, ...over,
});
function bellFrom(plan, over = {}) {
  return { id: NID, theme: plan.bell.theme, sku: plan.bell.sku, dismissed_at: null, acted_at: null, decision_id: DEC, payload: plan.bell.payload, ...over };
}
const confirm = (plan, over = {}) => pa.evaluatePriceConfirm({
  requestBody: { mode: "price_confirm", notification_id: NID },
  bell: bellFrom(plan), product: product(), gate: { ok: true },
  todayActs: [], openExperiments: { rows: [] }, decision: { status: "proposed" }, ...over,
});

// ---------------------------------------------------------------- prerequisites (do not recreate)
check("prereqs: brainLog.ts, brain_settings + brain_experiments + act_log price migration exist", () => {
  assert.ok(statSync(join(FN_DIR, "_shared", "brainLog.ts")).isFile());
  const migs = readdirSync(join(ROOT, "supabase", "migrations"));
  assert.ok(migs.some((f) => /brain_settings\.sql$/.test(f)), "brain_settings migration");
  assert.ok(migs.some((f) => /brain_experiments\.sql$/.test(f)), "brain_experiments migration");
  const price = read("supabase/migrations/20270203_brain_act_log_price.sql");
  for (const c of ["before_price_cents", "after_price_cents", "before_ad_pct", "after_ad_pct"]) assert.ok(price.includes(c), c);
});

// ---------------------------------------------------------------- theme wiring
check("theme: price_draft on PulseItem['theme'] (brainPulseUtils.ts)", () => assert.ok(/\|\s*"price_draft"/.test(PULSE)));
check("theme: THEME_LEVERS.price_draft = 'price' (brainLogCore.ts); earlier themes unchanged", () => {
  assert.ok(/price_draft:\s*"price"/.test(LOGCORE));
  assert.equal(THEME_LEVERS.price_draft, "price");
  assert.equal(leverForTheme("price_draft"), "price");
  assert.equal(canonicalLever(leverForTheme("price_draft")), "price");
  assert.equal(leverForTheme("listing_draft"), "title");
  assert.equal(leverForTheme("bundle_draft"), "bundle");
  assert.equal(leverForTheme("stock_sync"), "qty");
});

// ---------------------------------------------------------------- purity
check("module: no Deno, no URL imports, no node: imports, no I/O", () => {
  assert.ok(!/\bDeno\b/.test(MOD));
  assert.ok(!/from\s+["']https?:/.test(MOD) && !/import\(\s*["']https?:/.test(MOD));
  assert.ok(!/["']node:/.test(MOD_SRC));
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
check("syntax: brain-safe-act/index.ts and brainPriceAct.ts parse after type strip", () => {
  for (const [label, src] of [["index", IDX_SRC], ["brainPriceAct", MOD_SRC]]) {
    const js = stripTypeScriptTypes(src, { mode: "strip" });
    const dir = mkdtempSync(join(tmpdir(), "kk16p6-"));
    try {
      const f = join(dir, label + ".mjs");
      writeFileSync(f, js);
      const r = spawnSync(process.execPath, ["--check", f], { encoding: "utf8" });
      assert.equal(r.status, 0, label + ": " + (r.stderr || "").slice(0, 400));
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }
});

// ---------------------------------------------------------------- source: modes + dispatch
check("index: price_preview + price_confirm in Mode, parsed, dispatched; imports brainPriceAct.ts", () => {
  for (const m of ["price_preview", "price_confirm"]) {
    assert.ok(new RegExp('type Mode =[^;]*"' + m + '"').test(IDX), "Mode " + m);
    assert.ok(new RegExp('body\\?\\.mode === "' + m + '"\\s*\\?\\s*"' + m + '"').test(IDX), "parse " + m);
  }
  assert.ok(/mode === "price_preview"\)\s*\{\s*return await handlePricePreview\(createClient\(supabaseUrl, supabaseServiceKey\), body\);/.test(IDX), "preview gets no eBay ctx");
  assert.ok(/mode === "price_confirm"\)\s*\{\s*return await handlePriceConfirm\(/.test(IDX));
  assert.ok(/"price_preview", "price_confirm"/.test(IDX), "invalid_mode message lists price modes");
  assert.ok(/from "\.\.\/_shared\/brainPriceAct\.ts"/.test(IDX));
});
check("index: earlier modes still parsed and dispatched (listing_*, bundle_*, qty, settings, support)", () => {
  for (const m of ["preview", "confirm", "undo", "settings_update", "support_send", "listing_preview", "listing_confirm", "listing_undo", "bundle_preview", "bundle_confirm_discount", "bundle_undo_discount", "bundle_confirm_create"]) {
    assert.ok(new RegExp('type Mode =[^;]*"' + m + '"').test(IDX), "Mode " + m);
    assert.ok(new RegExp('body\\?\\.mode === "' + m + '"').test(IDX), "parse " + m);
  }
  for (const h of ["handleListingPreview", "handleListingConfirm", "handleListingUndo", "handleBundlePreview", "handleBundleConfirmDiscount", "handleBundleUndoDiscount", "handleBundleConfirmCreate", "handleUndo", "handleSettingsUpdate", "handleSupportSend"]) {
    assert.ok(new RegExp("return await " + h + "\\(").test(IDX), "dispatch " + h);
  }
});
check("index: preview is DB-only (no marketplace call, no get_listing_ad / sync_listing_ad / update_offer)", () => {
  const b = bodies.handlePricePreview;
  assert.ok(b.length > 300);
  assert.ok(!/callPriceWrite\(|callManageListing\(|fetch\(|ctx\b/.test(b), "no eBay route in preview");
  assert.ok(!/get_listing_ad|sync_listing_ad|update_offer|set_listing_ad|remove_listing_ad/.test(b));
  assert.ok(/\.select\(PRICE_PRODUCT_COLUMNS\)/.test(b) && /ebay_ad_rate_pct/.test(IDX.match(/PRICE_PRODUCT_COLUMNS =\s*"[^"]*"/)[0]), "reads stored ad rate");
  assert.ok(/loadActGate\(service, PRICE_ACT_TYPE\)/.test(b), "settings gate");
  assert.ok(/planPricePreview\(/.test(b) && /writePriceBell\(service, plan\.bell, plan\.decision\)/.test(b));
  assert.ok(/rows_written: 0/.test(b), "refusal reports zero rows");
  assert.ok(/marketplace_calls: 0/.test(b));
});
check("index: bell write stamps decision_id and upserts on dedupe_key (idempotent)", () => {
  const w = bodies.writePriceBell;
  assert.ok(w.indexOf("insertDecision(") > 0 && w.indexOf("insertDecision(") < w.indexOf('from("brain_notifications")'), "decision before bell");
  assert.ok(/\{ \.\.\.bell, decision_id: decisionId \}/.test(w));
  assert.ok(/onConflict: "dedupe_key", ignoreDuplicates: true/.test(w));
});
check("index: confirm re-reads everything before the one write, logs snapshot + decision + experiment", () => {
  const c = bodies.handlePriceConfirm;
  const iWrite = c.indexOf("callPriceWrite(");
  assert.ok(iWrite > 0);
  for (const pre of ['from("products")', "loadActGate(service, PRICE_ACT_TYPE)", 'from("brain_act_log")', "easternDayStartIso(", 'from("brain_experiments")', "PRICE_OPEN_EXPERIMENT_STATUSES", 'from("brain_decisions")', "evaluatePriceConfirm(", "if (!plan.ok) return refusePrice("]) {
    const i = c.indexOf(pre);
    assert.ok(i > 0 && i < iWrite, pre + " before write");
  }
  assert.equal((c.match(/callPriceWrite\(/g) || []).length, 1, "exactly one marketplace call");
  assert.ok(/transitionDecision\(service, plan\.decisionId, "approved"/.test(c) && /if \(plan\.needsApprove\)/.test(c), "approve only when needed (no self-transition)");
  assert.ok(/transitionDecision\(service, plan\.decisionId, "acted"/.test(c));
  assert.ok(/transitionDecision\(service, plan\.decisionId, "failed"/.test(c));
  assert.ok(/buildPriceActRow\(\{ status: "applied"/.test(c) && /buildPriceActRow\(\{ status: "failed"/.test(c));
  assert.ok(/buildPriceExperimentPlan\(\{ plan \}\)/.test(c) && /proposeOrMatchExperiment\(|proposeExperiment\(/.test(c) && /activateExperiment\(/.test(c));
  assert.ok(/window_days: ep\.windowDays/.test(c), "experiment days from the plan (windowFor)");
  assert.ok(/tripAfterWriteFailures\(/.test(c), "kill-switch streak after a real failure");
  assert.ok(/\.eq\("is_test", false\)/.test(c), "open experiment check ignores test rows");
  assert.ok(!/insertDecision\(/.test(c), "confirm does not insert a fresh decision");
});
check("index: only update_offer / set_listing_ad / remove_listing_ad routes; never withdraw / delete / live ad reads", () => {
  const w = bodies.callPriceWrite;
  assert.ok(/checkPriceEbayCall\(call\.fn, call\.action\)/.test(w));
  assert.ok(/callManageListing\(ctx, body, checkPriceListingAction\)/.test(w));
  assert.ok(!/withdraw|delete_item|delete_offer|end_item|get_listing_ad|sync_listing_ad/.test(PRICE_CODE), "forbidden action in price code");
  assert.ok(!/deleteAd|\.delete\(\)/.test(PRICE_CODE));
});
check("source: no literal 14 / 21 day constants in the new price code; windowFor(canonicalLever) used", () => {
  assert.ok(PRICE_CODE.length > 3000, "price code found");
  assert.ok(!/\b(14|21)\b/.test(PRICE_CODE), "literal 14 or 21 in price code");
  assert.ok(/windowFor\(canon\)/.test(MOD) && /canonicalLever\(i\.plan\.lever\)/.test(MOD));
  assert.ok(/windowFor\(canonical\)/.test(MOD));
});
check("source: do-not-list never uses loadEbayDoNotListProductIds; reads products directly", () => {
  assert.ok(!/loadEbayDoNotListProductIds|isEbayDoNotListProduct/.test(PRICE_CODE));
  assert.ok(/ebay_do_not_list !== false/.test(MOD));
});

// ---------------------------------------------------------------- pure: allow-list
check("allow-list: exactly update_offer, set_listing_ad, remove_listing_ad", () => {
  assert.equal(pa.checkPriceEbayCall("ebay-manage-listing", "update_offer").ok, true);
  assert.equal(pa.checkPriceEbayCall("ebay-manage-ads", "set_listing_ad").ok, true);
  assert.equal(pa.checkPriceEbayCall("ebay-manage-ads", "remove_listing_ad").ok, true);
  for (const [fn, a] of [["ebay-manage-listing", "withdraw"], ["ebay-manage-listing", "delete_item"], ["ebay-manage-listing", "delete_offer"], ["ebay-manage-listing", "update_item"], ["ebay-manage-ads", "get_listing_ad"], ["ebay-manage-ads", "sync_listing_ad"], ["ebay-manage-ads", "update_offer"], ["sync-ebay-inventory-quantity", "update_offer"]]) {
    const r = pa.checkPriceEbayCall(fn, a);
    assert.equal(r.ok, false, fn + " " + a);
    assert.ok(r.reason.length > 0);
  }
  assert.equal(pa.checkPriceListingAction("withdraw").ok, false);
  refused(pa.checkPriceRequest({ action: "withdraw" }), "ebay_action_not_allowed");
  refused(pa.checkPriceRequest({ ebay_action: "delete_item" }), "ebay_action_not_allowed");
  refused(pa.checkPriceRequest(null), "invalid_body");
});

// ---------------------------------------------------------------- pure: preview
check("preview ebay_price: price_draft bell + proposed decision with real lever, idempotent key", () => {
  const p = preview({ lever: "ebay_price", price_cents: 2299 });
  assert.equal(p.ok, true, p.reason);
  assert.equal(p.bell.theme, "price_draft");
  assert.equal(p.bell.payload.lever, "ebay_price");
  assert.equal(p.bell.payload.call.action, "update_offer");
  assert.equal(p.bell.payload.before.price_cents, 2499);
  assert.equal(p.bell.payload.before.ad_pct, 8, "stored ad rate read from products");
  assert.equal(p.bell.payload.after.price_cents, 2299);
  assert.equal(p.decision.status, "proposed");
  assert.equal(p.decision.lever, "ebay_price");
  assert.equal(p.decision.dedupe_key, p.dedupeKey);
  assert.equal(p.windowDays, windowFor(canonicalLever("ebay_price")));
  const again = preview({ lever: "ebay_price", price_cents: 2299 });
  assert.equal(again.dedupeKey, p.dedupeKey, "same draft same day = same key");
  assert.ok(p.dedupeKey.startsWith(ET + ":price_draft:ebay_price:" + PID + ":"));
  const t = preview({ lever: "ebay_price", price_cents: 2299 }, { isTest: true });
  assert.ok(t.dedupeKey.startsWith(ET + "-smoke:"));
  assert.equal(t.decision.is_test, true);
  assert.equal(t.bell.payload.is_test, true);
  assert.equal(p.decision.is_test, false);
});
check("preview ebay_ads: 0% becomes remove_listing_ad (never a 0 bid); 1% refused; 5% set_listing_ad", () => {
  const r = preview({ lever: "ebay_ads", ad_pct: 0 });
  assert.equal(r.ok, true, r.reason);
  assert.equal(r.bell.payload.call.action, "remove_listing_ad");
  const s = preview({ lever: "ebay_ads", ad_pct: 5 });
  assert.equal(s.bell.payload.call.action, "set_listing_ad");
  assert.equal(s.decision.lever, "ebay_ads");
  refused(preview({ lever: "ebay_ads", ad_pct: 1 }), "ad_below_min");
  refused(preview({ lever: "ebay_ads", ad_pct: 101 }), "ad_above_max");
});
check("preview best_offer: update_offer with terms; auto-accept below floor refused", () => {
  const ok = preview({ lever: "best_offer", best_offer: { enabled: true, auto_accept_cents: 2200 } });
  assert.equal(ok.ok, true, ok.reason);
  assert.equal(ok.bell.payload.call.action, "update_offer");
  assert.equal(ok.decision.lever, "best_offer");
  refused(preview({ lever: "best_offer", best_offer: { enabled: true, auto_accept_cents: 900 } }), "auto_accept_below_floor");
});
check("preview refusals: nothing found = refusal with reason (caller writes zero rows)", () => {
  refused(preview({ lever: "ebay_price" }), "nothing_to_propose");
  refused(preview({ lever: "ebay_price", price_cents: 2499 }), "no_change");
  refused(preview({ lever: "ebay_ads", ad_pct: 8 }), "no_change");
  refused(preview({ lever: "ebay_ad_rate", ad_pct: 5 }), "unknown_lever");
  refused(preview({ lever: "price", price_cents: 2299 }), "unknown_lever");
  refused(preview({ lever: "ebay_price", price_cents: 0 }), "invalid_price");
  refused(preview({ lever: "ebay_price", price_cents: 2299 }, { gate: { ok: false, code: "kill_switch_off", reason: "The Brain kill switch is off (acts_enabled = false)." } }), "kill_switch_off");
  refused(preview({ lever: "ebay_price", price_cents: 2299 }, { gate: null }), "settings_unavailable");
  refused(preview({ lever: "ebay_price", price_cents: 2299 }, { productError: { message: "boom" }, product: null }), "product_lookup_failed");
  refused(preview({ lever: "ebay_price", price_cents: 2299 }, { product: null }), "product_not_found");
  refused(preview({ lever: "ebay_price", price_cents: 2299 }, { product: product({ ebay_offer_id: null }) }), "missing_offer_id");
  refused(preview({ lever: "ebay_price", price_cents: 2299 }, { product: product({ unit_cost: null }) }), "floor_unknown");
  refused(preview({ lever: "ebay_price", price_cents: 2299, action: "withdraw" }), "ebay_action_not_allowed");
});
check("preview: negative profit is a refusal with a reason", () => {
  const r = refused(preview({ lever: "ebay_price", price_cents: 899 }), "negative_profit");
  assert.ok(/lose money/.test(r.reason));
  refused(preview({ lever: "ebay_ads", ad_pct: 60 }), "negative_profit");
});
check("preview: do-not-list fails closed (true / null / missing / string)", () => {
  refused(preview({ lever: "ebay_price", price_cents: 2299 }, { product: product({ ebay_do_not_list: true }) }), "ebay_do_not_list");
  for (const v of [null, undefined, "false", 0]) {
    refused(preview({ lever: "ebay_price", price_cents: 2299 }, { product: product({ ebay_do_not_list: v }) }), "do_not_list_unknown");
  }
});

// ---------------------------------------------------------------- pure: confirm
check("confirm ebay_price: plan with one update_offer call, needsApprove from proposed", () => {
  const p = preview({ lever: "ebay_price", price_cents: 2299 });
  const c = confirm(p);
  assert.equal(c.ok, true, c.reason);
  assert.equal(c.call.fn, "ebay-manage-listing");
  assert.equal(c.call.action, "update_offer");
  assert.equal(c.call.body.priceCents, 2299);
  assert.equal(c.call.body.offerId, "OFF1");
  assert.equal(c.needsApprove, true);
  assert.equal(c.priceDeltaCents, 200);
  assert.equal(c.windowDays, windowFor(canonicalLever("ebay_price")));
  assert.equal(confirm(p, { decision: { status: "approved" } }).needsApprove, false, "no approved -> approved self-transition");
  assert.ok(canMove("proposed", "approved") && canMove("approved", "acted"));
});
check("confirm ebay_ads 0%: remove_listing_ad, never a 0 bid; best_offer: update_offer bestOfferTerms", () => {
  const c = confirm(preview({ lever: "ebay_ads", ad_pct: 0 }));
  assert.equal(c.ok, true, c.reason);
  assert.equal(c.call.fn, "ebay-manage-ads");
  assert.equal(c.call.action, "remove_listing_ad");
  assert.equal(c.call.body.bidPercentage, undefined);
  const s = confirm(preview({ lever: "ebay_ads", ad_pct: 5 }));
  assert.equal(s.call.action, "set_listing_ad");
  assert.ok(s.call.body.bidPercentage >= 2 && s.call.body.bidPercentage <= 100);
  const o = confirm(preview({ lever: "best_offer", best_offer: { enabled: true, auto_accept_cents: 2200 } }));
  assert.equal(o.ok, true, o.reason);
  assert.equal(o.call.action, "update_offer");
  assert.equal(o.call.body.bestOfferTerms.bestOfferEnabled, true);
  assert.equal(o.call.body.bestOfferTerms.autoAcceptPrice, "22.00");
  assert.equal(o.call.body.priceCents, undefined, "Best Offer act does not touch price");
  assert.equal(o.priceDeltaCents, 0);
});
check("confirm: negative profit recomputed at confirm is refused (cost rose since preview)", () => {
  const p = preview({ lever: "ebay_price", price_cents: 1999 });
  assert.equal(p.ok, true, p.reason);
  const r = refused(confirm(p, { product: product({ unit_cost: 12 }) }), "negative_profit");
  assert.ok(r.reason.length > 0);
});
check("confirm: do-not-list fails closed (flag true, null, lookup error, missing row)", () => {
  const p = preview({ lever: "ebay_price", price_cents: 2299 });
  refused(confirm(p, { product: product({ ebay_do_not_list: true }) }), "ebay_do_not_list");
  refused(confirm(p, { product: product({ ebay_do_not_list: null }) }), "do_not_list_unknown");
  refused(confirm(p, { product: null, productError: { message: "timeout" } }), "do_not_list_lookup_failed");
  refused(confirm(p, { product: null }), "product_not_found");
});
check("confirm: settings fail closed (unreadable, kill switch off, act type disabled)", () => {
  const p = preview({ lever: "ebay_price", price_cents: 2299 });
  refused(confirm(p, { gate: null }), "settings_unavailable");
  refused(confirm(p, { gate: { ok: false, code: "settings_unavailable", reason: "Brain settings are unreadable, so every act is refused." } }), "settings_unavailable");
  refused(confirm(p, { gate: { ok: false, code: "kill_switch_off", reason: "The Brain kill switch is off (acts_enabled = false)." } }), "kill_switch_off");
  refused(confirm(p, { gate: { ok: false, code: "act_type_disabled", reason: "Act type ebay_price_act is not enabled." } }), "act_type_disabled");
  refused(confirm(p, { gate: { ok: false, code: "daily_cap_unconfigured", reason: "No valid daily cap is set for ebay_price_act." } }), "daily_cap_unconfigured");
});
check("confirm: $25 daily price movement cap and 5-listing cap", () => {
  assert.equal(pa.DAILY_PRICE_DELTA_CAP_CENTS, 2500);
  assert.equal(pa.DAILY_LISTING_CAP, 5);
  const p = preview({ lever: "ebay_price", price_cents: 2299 }); // 200c move
  const row = (pid, b, a, status = "applied") => ({ product_id: pid, lever: "ebay_price", status, before_price_cents: b, after_price_cents: a });
  assert.equal(confirm(p, { todayActs: [row("p1", 1000, 3300)] }).ok, true, "2300 + 200 = 2500 is not past $25");
  refused(confirm(p, { todayActs: [row("p1", 1000, 3301)] }), "daily_price_delta_cap");
  refused(confirm(p, { todayActs: [row("p1", 3000, 2000), row("p2", 2000, 2000 + 1400, "undone")] }), "daily_price_delta_cap");
  const five = ["a", "b", "c", "d", "e"].map((k) => ({ product_id: k, lever: "ebay_ads", status: "applied" }));
  refused(confirm(p, { todayActs: five }), "daily_listing_cap");
  assert.equal(confirm(p, { todayActs: five.slice(0, 4) }).ok, true, "5th listing allowed");
  assert.equal(confirm(p, { todayActs: [...five.slice(0, 4), { product_id: PID, lever: "ebay_ads", status: "applied" }] }).ok, true, "same listing again does not add a listing");
  assert.equal(confirm(p, { todayActs: [{ product_id: "x", status: "failed", before_price_cents: 0, after_price_cents: 9000 }] }).ok, true, "failed rows do not count");
  refused(confirm(p, { todayActs: null, todayActsError: { message: "boom" } }), "daily_activity_lookup_failed");
  refused(confirm(p, { todayActs: null }), "daily_activity_lookup_failed");
  const ads = preview({ lever: "ebay_ads", ad_pct: 5 });
  assert.equal(confirm(ads, { todayActs: [row("p1", 0, 2500)] }).ok, true, "ad act moves no price");
});
check("confirm: one open experiment per SKU; lookup error refuses", () => {
  const p = preview({ lever: "ebay_price", price_cents: 2299 });
  refused(confirm(p, { openExperiments: { rows: [{ id: "e1" }] } }), "open_experiment");
  refused(confirm(p, { openExperiments: { rows: null, error: { message: "x" } } }), "open_experiment_lookup_failed");
  refused(confirm(p, { openExperiments: null }), "open_experiment_lookup_failed");
});
check("confirm: bell / payload / decision / stored-value refusals", () => {
  const p = preview({ lever: "ebay_price", price_cents: 2299 });
  refused(confirm(p, { bell: null }), "bell_not_found");
  refused(confirm(p, { bellError: { message: "x" } }), "bell_lookup_failed");
  refused(confirm(p, { bell: bellFrom(p, { theme: "bundle_draft" }) }), "not_price_draft");
  refused(confirm(p, { bell: bellFrom(p, { dismissed_at: "2026-12-09T10:00:00Z" }) }), "bell_dismissed");
  refused(confirm(p, { bell: bellFrom(p, { acted_at: "2026-12-09T10:00:00Z" }) }), "bell_already_acted");
  refused(confirm(p, { bell: bellFrom(p, { decision_id: null }) }), "decision_unavailable");
  refused(confirm(p, { bell: bellFrom(p, { payload: { kind: "price_change", lever: "ebay_price" } }) }), "draft_payload_invalid");
  refused(confirm(p, { decision: null }), "decision_unavailable");
  refused(confirm(p, { decision: { error: { message: "x" } } }), "decision_unavailable");
  refused(confirm(p, { decision: { status: "acted" } }), "decision_unavailable");
  refused(confirm(p, { product: product({ ebay_price_cents: 2399 }) }), "stored_value_changed");
  refused(confirm(p, { product: product({ ebay_ad_rate_pct: 10 }) }), "stored_value_changed");
  refused(confirm(p, { requestBody: { notification_id: NID, action: "delete_offer" } }), "ebay_action_not_allowed");
});

// ---------------------------------------------------------------- pure: write outcome, act row, experiment
check("write outcome: success, http error, sale-lock skip, ad already absent", () => {
  const call = { action: "update_offer" };
  assert.equal(pa.priceWriteOutcome(call, "ebay_price", { httpStatus: 200, data: { success: true }, threw: null }).wrote, true);
  assert.equal(pa.priceWriteOutcome(call, "ebay_price", { httpStatus: 500, data: { success: false, error: "x" }, threw: null }).wrote, false);
  assert.equal(pa.priceWriteOutcome(call, "ebay_price", { httpStatus: 0, data: null, threw: "net" }).wrote, false);
  const lock = pa.priceWriteOutcome(call, "ebay_price", { httpStatus: 200, data: { success: true, priceUpdateSkipped: true }, threw: null });
  assert.equal(lock.wrote, false);
  assert.ok(/price_update_skipped/.test(lock.error));
  assert.equal(pa.priceWriteOutcome(call, "best_offer", { httpStatus: 200, data: { success: true, bestOfferUpdateSkipped: true }, threw: null }).wrote, false);
  const gone = pa.priceWriteOutcome({ action: "remove_listing_ad" }, "ebay_ads", { httpStatus: 200, data: { success: true, removed: false, reason: "ad_not_found" }, threw: null });
  assert.equal(gone.wrote, true);
  assert.ok(gone.note);
});
check("act row: snapshot columns before/after_price_cents + before/after_ad_pct (null = no ad)", () => {
  const c = confirm(preview({ lever: "ebay_price", price_cents: 2299 }));
  const row = pa.buildPriceActRow({ status: "applied", plan: c, notificationId: NID, createdBy: "u1" });
  assert.equal(row.act_type, "ebay_price_act");
  assert.equal(row.lever, "ebay_price");
  assert.equal(row.before_price_cents, 2499);
  assert.equal(row.after_price_cents, 2299);
  assert.equal(row.before_ad_pct, 8);
  assert.equal(row.after_ad_pct, 8);
  assert.equal(row.decision_id, DEC);
  assert.equal(row.status, "applied");
  assert.equal(row.error, null);
  const f = pa.buildPriceActRow({ status: "failed", plan: c, notificationId: NID, createdBy: "u1", error: "price_write_failed: x" });
  assert.equal(f.after_price_cents, 2499, "failed row keeps before value as after");
  assert.ok(f.error);
  const r = confirm(preview({ lever: "ebay_ads", ad_pct: 0 }));
  const rr = pa.buildPriceActRow({ status: "applied", plan: r, notificationId: NID, createdBy: "u1" });
  assert.equal(rr.before_ad_pct, 8);
  assert.equal(rr.after_ad_pct, null, "removed ad = null, not 0 bid");
  const none = pa.buildPriceActRow({ status: "applied", plan: confirm(preview({ lever: "ebay_ads", ad_pct: 5 }, { product: product({ ebay_ad_rate_pct: null }) }), { product: product({ ebay_ad_rate_pct: null }) }), notificationId: NID, createdBy: "u1" });
  assert.equal(none.before_ad_pct, null);
  assert.equal(none.after_ad_pct, 5);
});
check("experiment: lever = canonicalLever(token), days = windowFor(canonicalLever(token)) for all three levers", () => {
  const cases = [
    [preview({ lever: "ebay_price", price_cents: 2299 }), "ebay_price"],
    [preview({ lever: "ebay_ads", ad_pct: 5 }), "ebay_ads"],
    [preview({ lever: "best_offer", best_offer: { enabled: true, auto_accept_cents: 2200 } }), "best_offer"],
  ];
  for (const [p, tok] of cases) {
    const c = confirm(p);
    assert.equal(c.ok, true, tok + " " + c.reason);
    const ep = pa.buildPriceExperimentPlan({ plan: c });
    assert.equal(ep.ok, true);
    assert.equal(ep.input.lever, canonicalLever(tok));
    assert.equal(ep.windowDays, windowFor(canonicalLever(tok)));
    assert.equal(ep.input.window_days, windowFor(canonicalLever(tok)));
    assert.equal(ep.input.dedupe_key, "experiment:price:" + DEC);
    assert.equal(ep.input.policy_flags.lever_token, tok);
  }
  const t = pa.buildPriceExperimentPlan({ plan: { ...confirm(preview({ lever: "ebay_price", price_cents: 2299 }, { isTest: true })) } });
  assert.equal(t.input.is_test, true, "smoke rows stay is_test");
  refused(pa.buildPriceExperimentPlan({ plan: { lever: "title_x", decisionId: DEC, sku: "S", before: {}, after: {} } }), "experiment_lever_invalid");
});
check("landed CPI: unit_cost + supplier ship per unit; missing unit cost = null (floor_unknown)", () => {
  assert.equal(pa.landedFromProduct({ unit_cost: null, weight_g: 100 }), null);
  assert.equal(pa.landedFromProduct({ unit_cost: 2, weight_g: 0 }), 2);
  const v = pa.landedFromProduct({ unit_cost: 6, weight_g: 100 });
  assert.ok(v > 7.5 && v < 9, String(v)); // 100 g x 30 = 3000 g -> HK-UPS tier
});

check("every refusal seen has a reason; every PRICE_REFUSAL_REASONS entry is non-empty", () => {
  assert.ok(REFUSALS.length > 40, "saw " + REFUSALS.length);
  for (const [k, v] of Object.entries(pa.PRICE_REFUSAL_REASONS)) assert.ok(typeof v === "string" && v.trim(), k);
  for (const r of REFUSALS) assert.ok(r.reason.trim().length > 0, r.code);
  const unknown = pa.priceRefusal("some_new_code");
  assert.ok(unknown.reason.length > 0, "fallback reason");
});

console.log("\n" + passed + " passed, " + failed + " failed");
console.log("windowFor: price " + windowFor(canonicalLever("ebay_price")) + ", ads " + windowFor(canonicalLever("ebay_ads")) + ", ship_offer " + windowFor(canonicalLever("best_offer")));
process.exit(failed ? 1 : 0);
