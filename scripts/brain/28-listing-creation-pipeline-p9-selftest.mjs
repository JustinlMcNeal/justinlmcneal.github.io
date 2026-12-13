#!/usr/bin/env node
// KK Brain listing creation pipeline -- listing_create_publish self-test
// (brain/28-listing-creation-pipeline phase 9).
// Run: node scripts/brain/28-listing-creation-pipeline-p9-selftest.mjs
// Reads the brain-safe-act source (does NOT import the edge file). Imports only the pure governor core
// (_shared/brainGovernorCore.ts) via Node 24 type stripping. No network. Exits 1 on failure.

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

let failed = 0, passed = 0;
function check(name, fn) {
  try { const r = fn(); if (r === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
function sliceFn(src, name) {
  const start = src.indexOf("async function " + name + "(");
  if (start < 0) return "";
  const ends = ["\nasync function ", "\nfunction ", "\nconst ", "\ntype "].map((k) => src.indexOf(k, start + 10)).filter((i) => i > 0);
  return src.slice(start, ends.length ? Math.min(...ends) : undefined);
}
function route(modeName) {
  const i = SA.indexOf("if (mode === \"" + modeName + "\")");
  return i < 0 ? "" : SA.slice(i, SA.indexOf("\n  }\n", i) + 4);
}
const PUB = sliceFn(SA, "handleListingCreatePublish");
const CONFIRM = sliceFn(SA, "handleListingCreateConfirm");
const R_PUB = route("listing_create_publish");
const constArray = (name) => {
  const m = SA.match(new RegExp("const " + name + ": readonly string\\[\\] = Object\\.freeze\\(\\[([^\\]]*)\\]\\)"));
  return m ? [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]) : null;
};
const PUB_ACTIONS = constArray("LISTING_CREATE_PUBLISH_ACTIONS");
const actionsSent = (body) => [...body.replace(/checkSiteBackorderGuard\([^)]*\)/g, "").matchAll(/action:\s*"([a-z_]+)"/g)].map((m) => m[1]);

// Wiring
check("publish handler exists", () => PUB.length > 2000);
check("Mode type has listing_create_publish", () => /type Mode =[^;]*"listing_create_publish"/.test(SA));
check("mode parsed from body", () => /body\?\.mode === "listing_create_publish"\s*\?\s*"listing_create_publish"/.test(SA));
check("invalid_mode message names listing_create_publish", () => /invalid_mode[^\n]*listing_create_publish/.test(SA_RAW));
check("route calls the handler with the admin user + ctx", () => /handleListingCreatePublish\(createClient\(supabaseUrl, supabaseServiceKey\), body, admin\.userId, \{/.test(R_PUB));
check("route sits after the admin JWT check", () => {
  const h = SA.indexOf("async function handle(req: Request)");
  const userReq = SA.indexOf("admin_user_required", h);
  return h > 0 && userReq > h && SA.indexOf("if (mode === \"listing_create_publish\")", h) > userReq;
});
check("no cron secret path", () => !/CRON_SECRET|x-cron-secret|cronSecret/i.test(PUB + R_PUB));

// Away gate (same gate as phase 8)
check("publish route runs awayGate FIRST", () => {
  const a = R_PUB.indexOf("awayGate(");
  const h = R_PUB.indexOf("handleListingCreatePublish(");
  return a > 0 && h > a && /if \(awayPublishRefusal\) return awayPublishRefusal;/.test(R_PUB);
});
const GC = await import(pathToFileURL(join(FN, "_shared", "brainGovernorCore.ts")).href);
check("AWAY_PRICE_ACTS has listing_create_publish", () => GC.AWAY_PRICE_ACTS.includes("listing_create_publish"));
const readable = (away) => ({ settingsReadable: true, settings: { acts_enabled: true }, awayModeKnown: true, away_mode: away, error: null });
check("away on refuses publish", () => { const g = GC.checkAwayGate(readable(true), "listing_create_publish", null); return g.ok === false && g.code === "away_mode_price_refused"; });
check("away unreadable refuses publish", () => { const g = GC.checkAwayGate({ ...readable(false), awayModeKnown: false }, "listing_create_publish", null); return g.ok === false && g.code === "away_mode_unreadable"; });

// Act flag exactly true
check("publish: act gate listing_create (refuses unless the flag is exactly true)", () => /loadActGate\(service, LISTING_CREATE_ACT_TYPE\)/.test(PUB) && /if \(!gate\.ok\) return refuse\(gate\.code/.test(PUB));
check("checkActGate: listing_create false / 'true' / missing refuse; true + cap passes", () => {
  const st = (flag) => ({ settingsReadable: true, settings: { acts_enabled: true, act_type_enabled: flag === undefined ? {} : { listing_create: flag }, daily_caps: { listing_create: 1 }, fail_streak_limit: 3 }, awayModeKnown: true, away_mode: false, error: null });
  const c = { used: 0, globalUsed: null };
  return GC.checkActGate(st(false), "listing_create", c).ok === false &&
    GC.checkActGate(st("true"), "listing_create", c).ok === false &&
    GC.checkActGate(st(undefined), "listing_create", c).ok === false &&
    GC.checkActGate(st(1), "listing_create", c).ok === false &&
    GC.checkActGate(st(true), "listing_create", c).ok === true;
});
check("checkActGate: kill switch off refuses publish", () => GC.checkActGate({ settingsReadable: true, settings: { acts_enabled: false, act_type_enabled: { listing_create: true }, daily_caps: { listing_create: 1 }, fail_streak_limit: 3 }, awayModeKnown: true, away_mode: false, error: null }, "listing_create", { used: 0, globalUsed: null }).ok === false);

// Confirm row + guard re-check, all before the eBay call
check("publish reads the applied confirm row (create path, offer id stored)", () =>
  /act\.act_type !== LISTING_CREATE_ACT_TYPE \|\| act\.undo_of \|\| act\.status !== "applied"/.test(PUB) &&
  /after\?\.route !== "create"/.test(PUB) && /after\.offer_id/.test(PUB) && /"offer_missing"/.test(PUB));
check("publish refuses a second publish / active listing", () => /"route":"publish"/.test(PUB) && /product\.ebay_status === "active"\) return refuseListingCreatePublish\("already_published"/.test(PUB));
check("publish: policy guard", () => /policyGuard\(service, \{[\s\S]*?mode: LISTING_CREATE_PUBLISH_MODE,/.test(PUB) && /if \(policy\.refusal\) return policy\.refusal;/.test(PUB));
check("publish: do-not-list refuses unless exactly false", () => /product\.ebay_do_not_list !== false\) return refuseListingCreatePublish\("do_not_list"/.test(PUB));
check("no fail-open do-not-list helper", () => !/loadEbayDoNotListProductIds|isEbayDoNotListProductCode/.test(PUB));
check("publish: backorder guard; flagged or unreadable refuses", () =>
  /checkSiteBackorderGuard\(service,\s*\{\s*productId,\s*action:\s*"relist"\s*\}\)/.test(PUB) &&
  /catch \(e\) \{\s*backorderBlocked = true;/.test(PUB) && /if \(backorderBlocked\) return refuseListingCreatePublish\("backorder_blocked"/.test(PUB));
check("publish: landed cost + evaluatePriceFloor via buildListingDraft", () => /buildListingDraft\(\{[\s\S]*?backorderBlocked,[\s\S]*?\}\)/.test(PUB) && /"floor_refused"/.test(PUB) && /"missing_landed_cost"/.test(PUB));
check("publish: decision logged (approved, lever relaunch, light) before the call", () => {
  const d = PUB.indexOf("insertDecision(");
  const c = PUB.indexOf("callListingCreateEbay(");
  return d > 0 && c > d && /lever: LISTING_CREATE_LEVER/.test(PUB) && /usage_class: "light"/.test(PUB) && /status: "approved"/.test(PUB);
});
check("all guards run before the eBay call", () => {
  const call = PUB.indexOf("callListingCreateEbay(");
  return ["loadActGate(", "policyGuard(", "ebay_do_not_list !== false", "checkSiteBackorderGuard(", "buildListingDraft(", "insertDecision("].every((k) => { const i = PUB.indexOf(k); return i > 0 && i < call; });
});

// eBay calls: publish only, never withdraw / delete_item / end
// Phase 14 (2026-12-13): update_item (description before a single-SKU publish) and publish_group (variation listing).
check("publish allowlist is exactly [update_item, publish, publish_group]", () => JSON.stringify(PUB_ACTIONS) === JSON.stringify(["update_item", "publish", "publish_group"]));
check("publish sends publish and publish_group once each, plus at most one update_item", () => { const a = actionsSent(PUB); return a.filter((x) => x === "publish").length === 1 && a.filter((x) => x === "publish_group").length === 1 && a.filter((x) => x === "update_item").length <= 1 && a.every((x) => ["update_item", "publish", "publish_group"].includes(x)); });
check("publish call uses the publish allowlist and the stored offer", () => /callListingCreateEbay\(ctx, \{\s*action: "publish",\s*offerId,/.test(PUB) && /\}, LISTING_CREATE_PUBLISH_ACTIONS\)/.test(PUB));
check("withdraw is absent from this mode", () => !/withdraw["'\x60]|"withdraw|action:\s*"withdraw"|delete_item|end_item|endItem/.test(PUB.replace(/LISTING_CREATE_PUBLISH_UNDO_NOTE/g, "")) && !/"withdraw"/.test(R_PUB));
check("no ebay-manage-listing call outside the allowlisted caller", () => !/functions\/v1\/ebay-manage-listing|fetch\(/.test(PUB));
check("confirm still never publishes", () => !/action:\s*"publish"/.test(CONFIRM));

// Decision note: undo after publish is human
const NOTE = (SA_RAW.match(/const LISTING_CREATE_PUBLISH_UNDO_NOTE =\s*"([^"]+)"/) || [])[1] || "";
check("undo note says undo after publish is a human withdraw", () => /human withdraw/i.test(NOTE) && /never calls withdraw/i.test(NOTE));
check("decision rationale and acted note carry the undo note", () => (PUB.match(/LISTING_CREATE_PUBLISH_UNDO_NOTE/g) || []).length >= 2 && /rationale:[^\n]*LISTING_CREATE_PUBLISH_UNDO_NOTE/.test(PUB));
check("decision moves approved -> acted/failed via transitionDecision (no self status writes)", () => /transitionDecision\(\s*service,\s*pubDecisionId,/.test(PUB) && !/from\("brain_decisions"\)\s*\.(update|delete)\(/.test(PUB));
check("lever stays relaunch (act row + decision)", () => (PUB.match(/lever: LISTING_CREATE_LEVER/g) || []).length >= 2 && !/lever: "listing_create"/.test(PUB));

// Hygiene
check("no windowFor / experiment rows / canonicalLever", () => !/windowFor|brain_experiments|proposeExperiment|activateExperiment|canonicalLever/.test(PUB));
check("no fee constants copied", () => !/0\.1325|EBAY_FVF_RATE|\b0\.40\b/.test(PUB));
check("no settings write (flag is phase 13 / 14)", () => !/from\("brain_settings"\)|settings_update/.test(PUB));
check("no node: imports in supabase files read here", () => [SA_RAW, GC_RAW].every((t) => !/from\s+["']node:|import\s*\(\s*["']node:|require\(["']node:/.test(t)));
check("governor core unchanged by phase 9 (listing_create appears only in AWAY_PRICE_ACTS)", () => (GC_RAW.match(/listing_create/g) || []).length === 2);

console.log("\n" + passed + " passed, " + failed + " failed");
process.exitCode = failed ? 1 : 0;
