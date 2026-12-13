#!/usr/bin/env node
// KK Brain listing creation pipeline -- listing_create_confirm / listing_create_undo self-test
// (brain/28-listing-creation-pipeline phase 8).
// Run: node scripts/brain/28-listing-creation-pipeline-p8-selftest.mjs
// Reads the brain-safe-act source (does NOT import the edge file). Imports only pure modules
// (_shared/brainGovernorCore.ts, _shared/brainListingCreateDraft.ts) via Node 24 type stripping. No network. Exits 1 on failure.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const FN = join(ROOT, "supabase", "functions");
const read = (...p) => readFileSync(join(FN, ...p), "utf8");
const strip = (t) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\s\/\/ .*$/gm, "");

const SA_RAW = read("brain-safe-act", "index.ts").replace(/\r\n/g, "\n");
const SA = strip(SA_RAW);
const GC_RAW = read("_shared", "brainGovernorCore.ts").replace(/\r\n/g, "\n");
const DRAFT_RAW = read("_shared", "brainListingCreateDraft.ts");

let failed = 0, passed = 0;
function check(name, fn) {
  try { const r = fn(); if (r === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}

// One handler body (comments stripped): from its declaration to the next top-level declaration.
function sliceFn(src, name) {
  const start = src.indexOf("async function " + name + "(");
  if (start < 0) return "";
  const ends = ["\nasync function ", "\nfunction ", "\nconst ", "\ntype "]
    .map((k) => src.indexOf(k, start + 10))
    .filter((i) => i > 0);
  return src.slice(start, ends.length ? Math.min(...ends) : undefined);
}
function route(modeName) {
  const i = SA.indexOf(`if (mode === "${modeName}")`);
  return i < 0 ? "" : SA.slice(i, SA.indexOf("\n  }\n", i) + 4);
}
const CONFIRM = sliceFn(SA, "handleListingCreateConfirm");
const UNDO = sliceFn(SA, "handleListingCreateUndo");
const EBAY_CALLER = sliceFn(SA, "callListingCreateEbay");
const RELIST_CALLER = sliceFn(SA, "callListingCreateRelist");
const R_CONFIRM = route("listing_create_confirm");
const R_UNDO = route("listing_create_undo");
const R_PREVIEW = route("listing_create_preview");
const constArray = (name) => {
  const m = SA.match(new RegExp("const " + name + ": readonly string\\[\\] = Object\\.freeze\\(\\[([^\\]]*)\\]\\)"));
  return m ? [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]) : null;
};
const CONFIRM_ACTIONS = constArray("LISTING_CREATE_CONFIRM_ACTIONS");
const UNDO_ACTIONS = constArray("LISTING_CREATE_UNDO_ACTIONS");
// eBay actions a body sends (the backorder guard's own action: "relist" argument is not an eBay call).
const actionsSent = (body) => [...body.replace(/checkSiteBackorderGuard\([^)]*\)/g, "").matchAll(/action:\s*"([a-z_]+)"/g)].map((m) => m[1]);

// Wiring
check("confirm handler exists", () => CONFIRM.length > 2000);
check("undo handler exists", () => UNDO.length > 1500);
check("Mode type has listing_create_confirm and listing_create_undo", () => /type Mode =[^;]*"listing_create_confirm"[^;]*"listing_create_undo"/.test(SA));
check("modes parsed from body", () => /body\?\.mode === "listing_create_confirm"\s*\?\s*"listing_create_confirm"/.test(SA) && /body\?\.mode === "listing_create_undo"\s*\?\s*"listing_create_undo"/.test(SA));
check("routes call the handlers with the admin user + ctx", () =>
  /handleListingCreateConfirm\(createClient\(supabaseUrl, supabaseServiceKey\), body, admin\.userId, \{/.test(R_CONFIRM) &&
  /handleListingCreateUndo\(createClient\(supabaseUrl, supabaseServiceKey\), body, admin\.userId, \{/.test(R_UNDO));
check("routes sit after the admin JWT check", () => {
  const h = SA.indexOf("async function handle(req: Request)");
  const userReq = SA.indexOf("admin_user_required", h);
  return h > 0 && userReq > h && SA.indexOf('if (mode === "listing_create_confirm")', h) > userReq && SA.indexOf('if (mode === "listing_create_undo")', h) > userReq;
});
check("no cron secret path", () => !/CRON_SECRET|x-cron-secret|cronSecret/i.test(CONFIRM + UNDO + R_CONFIRM + R_UNDO));

// Away gate
check("confirm route runs awayGate FIRST (before the handler)", () => {
  const a = R_CONFIRM.indexOf("awayGate(");
  const h = R_CONFIRM.indexOf("handleListingCreateConfirm(");
  return a > 0 && h > a && /if \(awayCreateRefusal\) return awayCreateRefusal;/.test(R_CONFIRM);
});
check("preview and undo routes are not away-gated", () => !/awayGate\(/.test(R_PREVIEW) && !/awayGate\(/.test(R_UNDO) && !/awayGate\(|checkAwayGate/.test(UNDO));
const AWAY_LINE = GC_RAW.match(/export const AWAY_PRICE_ACTS: readonly string\[\] = Object\.freeze\(\[([^\]]*)\]\);/);
check("AWAY_PRICE_ACTS (source) contains listing_create_confirm and listing_create_publish", () => !!AWAY_LINE && /"listing_create_confirm"/.test(AWAY_LINE[1]) && /"listing_create_publish"/.test(AWAY_LINE[1]));
const GC = await import(pathToFileURL(join(FN, "_shared", "brainGovernorCore.ts")).href);
check("AWAY_PRICE_ACTS keeps the plan 38 entries", () => ["price_preview", "price_confirm", "price_undo", "price_auto", "ebay_price_act"].every((x) => GC.AWAY_PRICE_ACTS.includes(x)));
check("AWAY_PRICE_ACTS has both new acts (import)", () => GC.AWAY_PRICE_ACTS.includes("listing_create_confirm") && GC.AWAY_PRICE_ACTS.includes("listing_create_publish"));
const readable = (away) => ({ settingsReadable: true, settings: { acts_enabled: true }, awayModeKnown: true, away_mode: away, error: null });
check("away on refuses confirm (away_mode_price_refused)", () => { const g = GC.checkAwayGate(readable(true), "listing_create_confirm", null); return g.ok === false && g.code === "away_mode_price_refused"; });
check("away on refuses publish (away_mode_price_refused)", () => { const g = GC.checkAwayGate(readable(true), "listing_create_publish", null); return g.ok === false && g.code === "away_mode_price_refused"; });
check("away unreadable refuses confirm (away_mode_unreadable)", () => { const g = GC.checkAwayGate({ ...readable(false), awayModeKnown: false }, "listing_create_confirm", null); return g.ok === false && g.code === "away_mode_unreadable"; });
check("settings unreadable refuses confirm", () => { const g = GC.checkAwayGate({ settingsReadable: false, settings: null, error: "x" }, "listing_create_confirm", null); return g.ok === false; });
check("away off lets confirm through to its own checks", () => GC.checkAwayGate(readable(false), "listing_create_confirm", null).ok === true);
check("away on still allows preview and undo", () => GC.checkAwayGate(readable(true), "listing_create_preview", null).ok === true && GC.checkAwayGate(readable(true), "listing_create_undo", null).ok === true);

// Confirm guards
check("confirm: act gate listing_create (settings / kill switch / act flag / caps; unreadable refuses)", () => /loadActGate\(service, LISTING_CREATE_ACT_TYPE\)/.test(CONFIRM) && /if \(!gate\.ok\) return refuse\(gate\.code/.test(CONFIRM));
check("checkActGate refuses unless act_type_enabled is exactly true and caps are configured", () => {
  const CORE = GC;
  const st = (flag, caps) => ({ settingsReadable: true, settings: { acts_enabled: true, act_type_enabled: { listing_create: flag }, daily_caps: caps, fail_streak_limit: 3 }, awayModeKnown: true, away_mode: false, error: null });
  const a = CORE.checkActGate(st("true", { listing_create: 1 }), "listing_create", { used: 0, globalUsed: null });
  const b = CORE.checkActGate(st(true, {}), "listing_create", { used: 0, globalUsed: null });
  const c = CORE.checkActGate(st(true, { listing_create: 1 }), "listing_create", { used: 0, globalUsed: null });
  const k = CORE.checkActGate({ ...st(true, { listing_create: 1 }), settings: { ...st(true, { listing_create: 1 }).settings, acts_enabled: false } }, "listing_create", { used: 0, globalUsed: null });
  return a.ok === false && b.ok === false && b.code === "daily_cap_unconfigured" && c.ok === true && k.ok === false;
});
check("confirm: policy guard (checkBrainPolicy) refuses on block", () => /policyGuard\(service, \{[\s\S]*?mode: LISTING_CREATE_CONFIRM_MODE,[\s\S]*?actType: LISTING_CREATE_ACT_TYPE/.test(CONFIRM) && /if \(policy\.refusal\) return policy\.refusal;/.test(CONFIRM));
check("confirm: do-not-list refuses unless exactly false", () => /product\.ebay_do_not_list !== false\) return refuseListingCreateAct\("do_not_list"/.test(CONFIRM));
check("no fail-open do-not-list helper", () => !/loadEbayDoNotListProductIds|isEbayDoNotListProductCode/.test(CONFIRM + UNDO));
check("confirm: backorder guard (relist); flagged or unreadable refuses", () =>
  /checkSiteBackorderGuard\(service,\s*\{\s*productId,\s*action:\s*"relist"\s*\}\)/.test(CONFIRM) &&
  /backorderBlocked = !\(bo\.allowed === true && bo\.flag === "clear"\)/.test(CONFIRM) &&
  /catch \(e\) \{\s*backorderBlocked = true;/.test(CONFIRM) &&
  /if \(backorderBlocked\) return refuseListingCreateAct\("backorder_blocked"/.test(CONFIRM));
check("confirm: landed cost + evaluatePriceFloor via buildListingDraft; refusal blocks", () =>
  /buildListingDraft\(\{[\s\S]*?backorderBlocked,[\s\S]*?\}\)/.test(CONFIRM) &&
  /if \(built\.refused \|\| !built\.draft\)/.test(CONFIRM) && /"missing_landed_cost"/.test(CONFIRM) && /"floor_refused"/.test(CONFIRM));
check("confirm: decision lever relaunch and approvable", () => /dec\.lever !== LISTING_CREATE_LEVER/.test(CONFIRM) && /decisionCanApprove\(/.test(CONFIRM));
check("confirm: guards run before the first eBay call", () => {
  const firstCall = Math.min(...["callListingCreateEbay(", "callListingCreateRelist("].map((k) => CONFIRM.indexOf(k)).filter((i) => i > 0));
  return ["loadActGate(", "policyGuard(", "ebay_do_not_list !== false", "checkSiteBackorderGuard(", "buildListingDraft(", "transitionDecision(service, decisionId, \"approved\""]
    .every((k) => { const i = CONFIRM.indexOf(k); return i > 0 && i < firstCall; });
});

// Confirm calls: create_item + create_offer, never publish / withdraw / delete_item
// Phase 14 (2026-12-13): variation listings add create_item_group + create_group_offer (still offline, no publish).
check("confirm allowlist is exactly create_item + create_offer + create_item_group + create_group_offer", () => JSON.stringify(CONFIRM_ACTIONS) === JSON.stringify(["create_item", "create_offer", "create_item_group", "create_group_offer"]));
check("confirm sends create_item then create_offer", () => {
  const a = CONFIRM.indexOf('action: "create_item"');
  const b = CONFIRM.indexOf('action: "create_offer"');
  return a > 0 && b > a && actionsSent(CONFIRM).every((x) => ["create_item", "create_offer", "create_item_group", "create_group_offer"].includes(x));
});
check("confirm calls go through the allowlisted caller", () => (CONFIRM.match(/callListingCreateEbay\(ctx, \{[\s\S]*?\}, LISTING_CREATE_CONFIRM_ACTIONS\)/g) || []).length === 5);
check("confirm never calls publish", () => !/"publish"|publish_group|buildPublishBody|callBundleCreate|checkBundleCreateEbayAction/.test(CONFIRM));
check("confirm / undo never call withdraw, delete_item, delete_offer, end", () => !/withdraw|delete_item|delete_offer|end_item|withdraw_group/.test(CONFIRM + UNDO + EBAY_CALLER + RELIST_CALLER));
check("confirm does not use the unguarded caller directly", () => !/callManageListing\(/.test(CONFIRM + UNDO));
check("allowlisted caller wraps callManageListing with the passed list", () => /callManageListing\(ctx, body, \(action: unknown\) =>/.test(EBAY_CALLER) && /allowed\.includes\(a\)/.test(EBAY_CALLER));
check("relist path only for ready_to_relist", () =>
  /v_inventory_ebay_relist_candidates/.test(CONFIRM) && /relist_action !== LISTING_CREATE_RELIST_READY/.test(CONFIRM) &&
  /const LISTING_CREATE_RELIST_READY = "ready_to_relist";/.test(SA) && /const LISTING_CREATE_RELIST_FN = "relist-ebay-from-product";/.test(SA));
check("relist path is opt-in and after the do-not-list + backorder refusals", () => {
  const rl = CONFIRM.indexOf("callListingCreateRelist(");
  return /const wantRelist = b\.relist === true;/.test(CONFIRM) && rl > CONFIRM.indexOf("ebay_do_not_list !== false") && rl > CONFIRM.indexOf('"backorder_blocked", base');
});
check("relist caller only targets relist-ebay-from-product", () => /functions\/v1\/\$\{LISTING_CREATE_RELIST_FN\}/.test(RELIST_CALLER) && !/ebay-manage-listing|LISTING_FN/.test(RELIST_CALLER));

// Decisions + transitions
check("confirm: approved -> acted via transitionDecision after the call; failed on failure", () =>
  /transitionDecision\(service, decisionId, "approved"/.test(CONFIRM) && /transitionDecision\(service, decisionId, "acted"/.test(CONFIRM) && /transitionDecision\(service, decisionId, "failed"/.test(CONFIRM) &&
  CONFIRM.indexOf('transitionDecision(service, decisionId, "acted"') > CONFIRM.indexOf('action: "create_offer"'));
check("no insertDecision with a status other than proposed/approved", () => !/status:\s*"(acted|failed|reverted)"[\s\S]{0,40}\}\)\)?\.id/.test(CONFIRM + UNDO) && (UNDO.match(/insertDecision\(service, \{[\s\S]*?status: "approved"/g) || []).length === 1);
check("undo: decision lever relaunch, usage light", () => /lever: LISTING_CREATE_LEVER,\s*usage_class: "light",\s*status: "approved"/.test(UNDO));
check("confirm decision is the relaunch preview decision; act rows stamp lever relaunch", () => (CONFIRM.match(/lever: LISTING_CREATE_LEVER/g) || []).length >= 2);
check("undo: acted -> reverted only after discard_draft succeeds", () => {
  const rv = UNDO.indexOf('"reverted"');
  const gate = UNDO.indexOf("if (!discarded)");
  return rv > gate && gate > UNDO.indexOf('action: "discard_draft"') && /originalStatus === "acted"/.test(UNDO);
});
check("never DELETE brain_decisions", () => !/from\("brain_decisions"\)\s*\.delete\(/.test(CONFIRM + UNDO));
check("no new bell row in confirm / undo (only acted_at update)", () => !/brain_notifications"\)\s*\.(insert|upsert)\(/.test(CONFIRM + UNDO));

// Undo: discard_draft only, kill switch only
check("undo allowlist is exactly discard_draft", () => JSON.stringify(UNDO_ACTIONS) === JSON.stringify(["discard_draft"]));
check("undo sends discard_draft only", () => { const a = actionsSent(UNDO); return a.length === 1 && a[0] === "discard_draft"; });
check("undo uses the discard allowlist", () => /\}, LISTING_CREATE_UNDO_ACTIONS\)/.test(UNDO));
check("undo checks the kill switch only (no act flag, no cap)", () => /loadGovernorState\(service/.test(UNDO) && /acts_enabled !== true/.test(UNDO) && /settings_unavailable/.test(UNDO) && !/loadActGate|checkActGate|act_type_enabled|countActWritesToday/.test(UNDO));
check("undo refuses an active listing", () => /product\.ebay_status === "active"\) return refuseListingCreateAct\("undo_active_listing"/.test(UNDO));
check("undo refuses a relist row (live)", () => /after\?\.route !== "create"/.test(UNDO));
check("undo act type is its own family (not counted on the cap)", () => /const LISTING_CREATE_UNDO_ACT_TYPE = "listing_create_undo";/.test(SA) && /act_type: LISTING_CREATE_UNDO_ACT_TYPE/.test(UNDO));

// Hygiene
check("no windowFor / experiment rows / canonicalLever", () => !/windowFor|brain_experiments|proposeExperiment|activateExperiment|canonicalLever/.test(CONFIRM + UNDO));
check("no fee constants copied", () => !/0\.1325|EBAY_FVF_RATE|\b0\.40\b/.test(CONFIRM + UNDO + EBAY_CALLER + RELIST_CALLER));
check("act type listing_create stays false here (no settings write)", () => !/from\("brain_settings"\)|settings_update/.test(CONFIRM + UNDO));
const imports = (SA_RAW.match(/^import[\s\S]*?from\s+"[^"]+";/gm) || []).map((l) => l.match(/from\s+"([^"]+)"/)[1]);
const EBAY_MODS_BASELINE = ["../_shared/ebayUtils.ts", "../_shared/inventoryEbayCacheUtils.ts", "../_shared/inventoryEbaySyncUtils.ts", "../_shared/ebayVariationChildCandidateLoaders.ts"];
check("no new eBay client import", () => imports.filter((m) => /ebay/i.test(m)).every((m) => EBAY_MODS_BASELINE.includes(m)));
check("no node: imports in edited supabase files", () => [SA_RAW, GC_RAW, DRAFT_RAW].every((t) => !/from\s+["']node:|import\s*\(\s*["']node:|require\(["']node:/.test(t)));
check("only AWAY_PRICE_ACTS changed meaning in governor core (listing_create appears only there)", () => (GC_RAW.match(/listing_create/g) || []).length === 2);

// Builder still refuses what confirm relies on
const D = await import(pathToFileURL(join(FN, "_shared", "brainListingCreateDraft.ts")).href);
const POLICY_OK = { allowed: true, blocks: [], warns: [], refusal: null };
const input = (o = {}) => ({
  product: { id: "p1", code: "KK-0067", name: "Elephant coin", unit_cost: 1.5, weight_g: 30, ebay_do_not_list: false, primary_image_url: "P.jpg" },
  gallery: [], bundleRules: [], priceCents: 1499, policy: POLICY_OK, backorderBlocked: false, ...o,
});
check("builder: missing landed cost refuses", () => D.buildListingDraft(input({ product: { ...input().product, unit_cost: null } })).refusals.includes("missing_landed_cost"));
check("builder: variant override cents is the landed cost", () => D.resolveLandedCost({ unit_cost: 9 }, { unit_cost_override_cents: 250 }) === 2.5);
check("builder: floor refusal blocks (price 1 cent)", () => D.buildListingDraft(input({ priceCents: 1 })).refusals.includes("floor_refused"));
check("builder: do-not-list true refuses", () => D.buildListingDraft(input({ product: { ...input().product, ebay_do_not_list: true } })).refusals.includes("do_not_list"));

console.log("\n" + passed + " passed, " + failed + " failed");
process.exitCode = failed ? 1 : 0;
