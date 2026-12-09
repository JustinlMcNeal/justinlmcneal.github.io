#!/usr/bin/env node
// KK Brain pricing and ads -- bounded auto (default off) self-test (brain/16-pricing-ads-acts phase 8).
// Run: node scripts/brain/16-pricing-ads-acts-p8-selftest.mjs  (Node 24 runs the .ts modules directly)
// Pure-module tests of _shared/brainPriceAuto.ts evaluatePriceAuto / priceAutoMilestone plus a source scan
// of brain-safe-act/index.ts (that edge file uses Deno, so it is read as text, never imported).
// No network, no DB, no eBay, no secrets. Exits 1 on any failure.

import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as au from "../../supabase/functions/_shared/brainPriceAuto.ts";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const read = (rel) => readFileSync(join(ROOT, rel), "utf8");
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
const IDX_SRC = read("supabase/functions/brain-safe-act/index.ts");
const IDX = stripComments(IDX_SRC);
const MOD_SRC = read("supabase/functions/_shared/brainPriceAuto.ts");
const MOD = stripComments(MOD_SRC);
const README = read("docs/plans/brain/16-pricing-ads-acts/README.md");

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
function refused(r, code) {
  assert.equal(r.ok, false, "expected a refusal, got ok");
  if (code) assert.equal(r.code, code, "code " + r.code + " (" + r.reason + ")");
  assert.ok(typeof r.reason === "string" && r.reason.trim().length > 0, "refusal " + r.code + " has no reason");
  return r;
}

// ---------------------------------------------------------------- fixtures
let n = 0;
const act = (over = {}) => ({ id: "act-" + (++n), act_type: "ebay_price_act", lever: "ebay_price", status: "applied", undo_of: null, ...over });
const clean = (k) => Array.from({ length: k }, () => act());
const run = (rows, over = {}) => au.evaluatePriceAuto({ requestBody: { mode: "price_auto" }, acts: { rows }, ...over });
const ON = (k = "price_auto_enabled") => ({ flagKey: k, settings: { [k]: true } });

// ---------------------------------------------------------------- pure module
check("module is pure: no Deno, no URL imports, no node: imports", () => {
  assert.ok(!/\bDeno\./.test(MOD), "Deno");
  assert.ok(!/from\s+["']https?:/.test(MOD_SRC), "URL import");
  assert.ok(!/from\s+["']node:/.test(MOD_SRC) && !/import\(\s*["']node:/.test(MOD_SRC), "node: import");
  assert.equal(au.PRICE_AUTO_MODE, "price_auto");
  assert.equal(au.PRICE_AUTO_MILESTONE, 20);
  assert.equal(au.PRICE_AUTO_LEVER, "ebay_price");
});
check("ships off: phase 1 found no settings flag, so the flag key is null", () => {
  assert.equal(au.PRICE_AUTO_SETTINGS_FLAG, null);
});
check("default (no flag): auto_not_configured even with 20+ clean acts", () => {
  refused(run(clean(25)), "auto_not_configured");
  refused(run([]), "auto_not_configured");
  const r = refused(run(clean(25), { settings: { price_auto_enabled: true, acts_enabled: true } }), "auto_not_configured");
  assert.equal(r.milestone.clean, 25);
});
check("milestone counts only applied ebay_price acts with no undo", () => {
  const rows = [
    ...clean(3),
    act({ status: "failed" }),
    act({ lever: "ebay_ads" }),
    act({ lever: "best_offer" }),
    act({ act_type: "ebay_qty_lower" }),
    act({ status: "undone" }),
  ];
  const undoneTarget = act();
  rows.push(undoneTarget, act({ undo_of: undoneTarget.id }));
  const m = au.priceAutoMilestone(rows);
  assert.equal(m.clean, 3);
  assert.equal(m.undone, 2);
  assert.equal(m.needed, 20);
  assert.equal(m.met, false);
  assert.equal(au.priceAutoMilestone(clean(20)).met, true);
  assert.equal(au.priceAutoMilestone(clean(19)).met, false);
  assert.equal(au.priceAutoMilestone(null).clean, 0);
});
check("with a hypothetical flag: off, unreadable settings and a short milestone all refuse", () => {
  refused(run(clean(25), { flagKey: "k", settings: { k: false } }), "auto_disabled");
  refused(run(clean(25), { flagKey: "k", settings: { k: "true" } }), "auto_disabled");
  refused(run(clean(25), { flagKey: "k", settings: {} }), "auto_disabled");
  refused(run(clean(25), { flagKey: "k", settings: null }), "settings_unavailable");
  refused(run(clean(25), { flagKey: "k", settings: { k: true }, settingsError: new Error("x") }), "settings_unavailable");
  refused(run(clean(19), ON("k")), "milestone_not_met");
  const undoneOne = clean(20); undoneOne.push(act({ undo_of: undoneOne[0].id }));
  refused(run(undoneOne, ON("k")), "milestone_not_met");
  const ok = run(clean(20), ON("k"));
  assert.equal(ok.ok, true);
  assert.equal(ok.eligible, true);
  assert.equal(ok.milestone.clean, 20);
});
check("act log lookup fails closed", () => {
  refused(au.evaluatePriceAuto({ requestBody: {}, acts: null }), "act_lookup_failed");
  refused(au.evaluatePriceAuto({ requestBody: {}, acts: { rows: null } }), "act_lookup_failed");
  refused(au.evaluatePriceAuto({ requestBody: {}, acts: { rows: [], error: new Error("timeout") } }), "act_lookup_failed");
});
check("price only: ads and Best Offer never enter this mode", () => {
  for (const lever of ["ebay_ads", "best_offer"]) {
    refused(run(clean(25), { ...ON("k"), requestBody: { mode: "price_auto", lever } }), "auto_price_only");
  }
  refused(run(clean(25), { ...ON("k"), requestBody: { mode: "price_auto", ad_pct: 5 } }), "auto_price_only");
  refused(run(clean(25), { ...ON("k"), requestBody: { mode: "price_auto", best_offer: {} } }), "auto_price_only");
  refused(run(clean(25), { ...ON("k"), requestBody: { mode: "price_auto", lever: "title" } }), "invalid_lever");
  refused(run(clean(25), { ...ON("k"), requestBody: { mode: "price_auto", action: "update_offer" } }), "ebay_action_not_allowed");
  assert.equal(run(clean(25), { ...ON("k"), requestBody: { mode: "price_auto", lever: "ebay_price" } }).ok, true);
});
check("every refusal code has a plain reason", () => {
  for (const [k, v] of Object.entries(au.PRICE_AUTO_REFUSAL_REASONS)) assert.ok(typeof v === "string" && v.trim(), k);
});

// ---------------------------------------------------------------- source scan (brain-safe-act)
const H = (() => { try { return fnBody(IDX, "handlePriceAuto"); } catch { return ""; } })();
check("handlePriceAuto exists, runs evaluatePriceAuto, reads brain_act_log, writes nothing", () => {
  assert.ok(H.length > 0, "handlePriceAuto missing");
  assert.ok(/evaluatePriceAuto\(/.test(H));
  assert.ok(/\.from\("brain_act_log"\)/.test(H));
  assert.ok(/checkPriceRequest\(body\)/.test(H));
  for (const bad of [".insert(", ".update(", ".upsert(", ".delete(", ".rpc(", "fetch(", "callPriceWrite", "callManageListing",
    "update_offer", "set_listing_ad", "remove_listing_ad", "get_listing_ad", "sync_listing_ad", "withdraw", "end_item", "delete_item",
    "insertDecision", "transitionDecision", "proposeExperiment"]) {
    assert.ok(!H.includes(bad), "handler mentions " + bad);
  }
  assert.ok(/auto_no_writer/.test(H), "eligible verdict still refuses (no auto writer)");
});
check("routing: price_auto mode parsed and routed after the admin-user check, with no eBay ctx", () => {
  assert.ok(/type Mode =[^;]*"price_auto"/.test(IDX), "Mode");
  assert.ok(/body\?\.mode === "price_auto"\s*\?\s*"price_auto"/.test(IDX), "parse");
  assert.ok(/mode === "price_auto"\)\s*\{\s*return await handlePriceAuto\(createClient\(supabaseUrl, supabaseServiceKey\), body\);/.test(IDX), "route (no ctx)");
  assert.ok(/"price_preview", "price_confirm", "price_undo", "price_auto"/.test(IDX), "invalid_mode message");
  const h = fnBody(IDX, "handle");
  const adminAt = h.indexOf("admin_user_required");
  assert.ok(adminAt > 0 && adminAt < h.indexOf('mode === "price_auto"'), "admin user check before price_auto");
});
check("no cron / schedule / settings ALTER added; no node: import under supabase/functions", () => {
  assert.ok(!/cron|schedule\(/i.test(MOD), "module mentions cron/schedule");
  assert.ok(!/cron\.schedule|pg_cron/i.test(H), "handler schedules");
  const migDir = join(ROOT, "supabase/migrations");
  for (const f of readdirSync(migDir)) {
    if (!f.startsWith("20270203")) continue;
    const s = readFileSync(join(migDir, f), "utf8");
    assert.ok(!/alter\s+table\s+(public\.)?brain_settings/i.test(s), f + " alters brain_settings");
    assert.ok(!/price_auto/i.test(s), f + " mentions price_auto");
  }
  assert.ok(!/from\s+["']node:/.test(IDX_SRC), "node: import in brain-safe-act");
});
check("README says bounded auto ships off", () => {
  assert.ok(/Phase 8 notes/.test(README), "Phase 8 notes section");
  assert.ok(/auto ships off/i.test(README), "README says auto ships off");
});
check("phase 7 self-test still passes", () => {
  const r = spawnSync(process.execPath, [join(ROOT, "scripts/brain/16-pricing-ads-acts-p7-selftest.mjs")], { encoding: "utf8" });
  assert.equal(r.status, 0, (r.stdout || "").split("\n").filter((l) => l.startsWith("FAIL")).join("; ") || r.stderr);
});

console.log("\n" + passed + " passed, " + failed + " failed");
if (!failed) console.log("P8_SELFTEST_PASSED");
process.exit(failed ? 1 : 0);
