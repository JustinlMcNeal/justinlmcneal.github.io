#!/usr/bin/env node
// KK Brain listing creation pipeline -- listing_create_preview self-test (brain/28-listing-creation-pipeline phase 7).
// Run: node scripts/brain/28-listing-creation-pipeline-p7-selftest.mjs
// Reads the brain-safe-act source (does NOT import the edge file). Imports the pure modules
// _shared/brainListingCreateDraft.ts and _shared/brainLogCore.ts (Node 24 type stripping). No network. Exits 1 on failure.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const FN = join(ROOT, "supabase", "functions");
const read = (...p) => readFileSync(join(FN, ...p), "utf8");
const strip = (t) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\s\/\/ .*$/gm, "");

const SA_RAW = read("brain-safe-act", "index.ts");
const SA = strip(SA_RAW);
const DRAFT_RAW = read("_shared", "brainListingCreateDraft.ts");
const CORE_RAW = read("_shared", "brainLogCore.ts");
const PULSE_RAW = read("_shared", "brainPulseUtils.ts");
const GUARD_RAW = read("_shared", "siteBackorderGuard.ts");

let failed = 0, passed = 0;
function check(name, fn) {
  try { const r = fn(); if (r === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}

// The preview handler body (comments stripped).
function sliceFn(src, name) {
  const start = src.indexOf("async function " + name + "(");
  if (start < 0) return "";
  const next = src.indexOf("\nasync function ", start + 10);
  const nextFn = src.indexOf("\nfunction ", start + 10);
  const ends = [next, nextFn, src.indexOf("\nconst ", start + 10)].filter((i) => i > 0);
  return src.slice(start, ends.length ? Math.min(...ends) : undefined);
}
const BODY = sliceFn(SA, "handleListingCreatePreview");
const ROUTE = (() => {
  const i = SA.indexOf('if (mode === "listing_create_preview")');
  return i < 0 ? "" : SA.slice(i, SA.indexOf("\n  }\n", i) + 4);
})();

// Mode wiring
check("preview handler exists", () => BODY.length > 500);
check("Mode type has listing_create_preview", () => /type Mode =[^;]*"listing_create_preview"/.test(SA));
check("mode parsed from body", () => /body\?\.mode === "listing_create_preview"\s*\?\s*"listing_create_preview"/.test(SA));
check("route calls the preview handler", () => /handleListingCreatePreview\(createClient\(supabaseUrl, supabaseServiceKey\), body\)/.test(ROUTE));
check("route passes no eBay / auth context", () => !/authHeader|supabaseAnonKey|admin\.userId/.test(ROUTE));
check("route sits after the admin JWT check", () => {
  const h = SA.indexOf("async function handle(req: Request)");
  const adm = SA.indexOf("requireAdminJson(", h);
  const userReq = SA.indexOf("admin_user_required", h);
  const r = SA.indexOf('if (mode === "listing_create_preview")', h);
  return h > 0 && adm > h && userReq > adm && r > userReq;
});
check("no cron secret path for the mode", () => !/CRON_SECRET|x-cron-secret|cronSecret/i.test(BODY + ROUTE));

// Guards
check("kill switch (acts_enabled) checked", () => /loadGovernorState\(/.test(BODY) && /acts_enabled !== true/.test(BODY) && /settings_unavailable/.test(BODY));
check("act-type flag NOT checked (no checkActGate / act_type_enabled)", () => !/checkActGate|act_type_enabled|countActWritesToday/.test(BODY));
check("policy guard runs (checkBrainPolicy via policyGuard)", () => /policyGuard\(service,/.test(BODY) && /actType:\s*LISTING_CREATE_ACT_TYPE/.test(BODY));
check("do-not-list exactly false", () => /\.ebay_do_not_list === false/.test(BODY));
check("no fail-open do-not-list helper", () => !/loadEbayDoNotListProductIds|isEbayDoNotListProductCode/.test(BODY));
check("siteBackorderGuard called with action relist", () => /checkSiteBackorderGuard\(service,\s*\{\s*productId,\s*action:\s*"relist"\s*\}\)/.test(BODY));
check("backorder clear only when allowed && flag clear", () => /backorderBlocked = !\(bo\.allowed === true && bo\.flag === "clear"\)/.test(BODY));
check("backorder read error refuses (catch -> blocked)", () => /catch \(e\) \{\s*backorderBlocked = true;/.test(BODY) && /let backorderBlocked = true;/.test(BODY));
check("backorderBlocked passed into the builder", () => /buildListingDraft\(\{[\s\S]*?backorderBlocked,[\s\S]*?\}\)/.test(BODY));
check("policy result passed into the builder", () => /policy:\s*policy\.result/.test(BODY));
check("refused when backorder / do-not-list / builder refuses", () => /const refused = built\.refused \|\| !doNotListClear \|\| backorderBlocked/.test(BODY));

// Decision + bell
check("decision status proposed only", () => (BODY.match(/status:\s*"proposed"/g) || []).length >= 2 && !/status:\s*"(approved|acted|failed|reverted)"/.test(BODY));
check("lever relaunch via LISTING_CREATE_LEVER", () => (BODY.match(/lever:\s*LISTING_CREATE_LEVER/g) || []).length >= 2);
check("usage_class light", () => (BODY.match(/usage_class:\s*"light"/g) || []).length >= 2 && !/usage_class:\s*"heavy"/.test(BODY));
check("insertDecision used (no raw brain_decisions write)", () => /insertDecision\(service,/.test(BODY) && !/from\("brain_decisions"\)/.test(BODY));
check("bell theme listing_create", () => /theme:\s*LISTING_CREATE_THEME/.test(BODY));
check("bell severity action", () => /severity:\s*"action"/.test(BODY));
check("bell row stamps decision_id", () => /created_for_date: etDate,\s*decision_id: decisionId,/.test(BODY));
check("bell payload has decision_id, dedupe_key, before, after", () => {
  const m = BODY.match(/payload:\s*\{([\s\S]*?)\n    \},/);
  return !!m && /decision_id: decisionId/.test(m[1]) && /dedupe_key: dedupeKey/.test(m[1]) && /\bbefore,/.test(m[1]) && /\bafter,/.test(m[1]);
});
check("bell upsert idempotent on dedupe_key", () => /\.from\("brain_notifications"\)\s*\.upsert\(bell, \{ onConflict: "dedupe_key", ignoreDuplicates: true \}\)/.test(BODY));
check("dedupe keys carry the ET date", () => /`\$\{etDate\}\$\{smoke\}:listing-create-\$\{target\}`/.test(BODY) && /listing-create-refused-/.test(BODY));
check("refusal writes the refusal decision (no bell)", () => {
  const i = BODY.indexOf("if (refused) {");
  const j = BODY.indexOf("const d = built.draft!");
  const seg = i > 0 && j > i ? BODY.slice(i, j) : "";
  return /insertDecision\(service,/.test(seg) && !/brain_notifications/.test(seg) && /bell_created: false/.test(seg);
});
check("exactly one bell write path", () => (BODY.match(/\.upsert\(/g) || []).length === 1);

// No eBay, no experiment, no windowFor
const EBAY_RE = /getAccessToken|EBAY_API|INV_API|ebayInventoryFetch|callManageListing|callBundleCreate|callImageListing|callPriceWrite|ebay-manage-listing|functions\.invoke|\bfetch\s*\(|create_item|create_offer|publish|withdraw|discard_draft|relist-ebay-from-product|processEbayQuantityPatches|SYNC_FN/;
check("preview makes no eBay call / no create_item", () => !EBAY_RE.test(BODY));
check("route makes no eBay call", () => !EBAY_RE.test(ROUTE));
check("no windowFor", () => !/windowFor/.test(BODY));
check("no canonicalLever(listing_create)", () => !/canonicalLever/.test(BODY) && !/canonicalLever\([^)]*listing_create/.test(SA));
check("no brain_experiments / experiment helpers", () => !/brain_experiments|proposeExperiment|activateExperiment|planImageExperimentForSku/.test(BODY));
check("act type not turned on", () => !/act_type_enabled|settings_update|from\("brain_settings"\)/.test(BODY));
check("no brain_act_log write in preview", () => !/brain_act_log/.test(BODY));

// Imports
const imports = (SA_RAW.match(/^import[\s\S]*?from\s+"[^"]+";/gm) || []).map((l) => l.match(/from\s+"([^"]+)"/)[1]);
const EBAY_MODS_BASELINE = ["../_shared/ebayUtils.ts", "../_shared/inventoryEbayCacheUtils.ts", "../_shared/inventoryEbaySyncUtils.ts", "../_shared/ebayVariationChildCandidateLoaders.ts"];
check("no new eBay client import (only the pre-plan-28 baseline)", () => imports.filter((m) => /ebay/i.test(m)).every((m) => EBAY_MODS_BASELINE.includes(m)));
check("imports buildListingDraft from brainListingCreateDraft.ts", () => /import \{[^}]*buildListingDraft[^}]*\} from "\.\.\/_shared\/brainListingCreateDraft\.ts";/.test(SA_RAW));
check("no node: imports in edited supabase files", () => [SA_RAW, CORE_RAW, PULSE_RAW, DRAFT_RAW].every((t) => !/from\s+["']node:|import\s*\(\s*["']node:|require\(["']node:/.test(t)));
check("brainListingCreateDraft.ts does not import siteBackorderGuard", () => !/siteBackorderGuard/.test(strip(DRAFT_RAW)) && !/import[^\n]*siteBackorderGuard/.test(DRAFT_RAW));
check("siteBackorderGuard has the relist action", () => /export async function checkSiteBackorderGuard/.test(GUARD_RAW) && /action === "relist"/.test(GUARD_RAW));
check("BELL_THEME_PAGES not edited for listing_create", () => !/BELL_THEME_PAGES[\s\S]{0,4000}listing_create/.test(PULSE_RAW + CORE_RAW));

// Theme + lever
check('PulseItem["theme"] includes listing_create', () => {
  const m = PULSE_RAW.match(/export type PulseItem = \{[\s\S]*?theme:([\s\S]*?);/);
  return !!m && /\|\s*"listing_create"/.test(m[1]);
});
const CORE = await import(pathToFileURL(join(FN, "_shared", "brainLogCore.ts")).href);
check('THEME_LEVERS.listing_create === "relaunch"', () => CORE.THEME_LEVERS.listing_create === "relaunch");
check('leverForTheme("listing_create") === "relaunch"', () => CORE.leverForTheme("listing_create") === "relaunch");
check("validateDecisionInsert accepts proposed/relaunch/light", () => !!CORE.validateDecisionInsert({ actor: "safe-act", lever: "relaunch", usage_class: "light", status: "proposed" }));
check("validateDecisionInsert rejects a new acted decision", () => { try { CORE.validateDecisionInsert({ actor: "x", lever: "relaunch", usage_class: "light", status: "acted" }); return false; } catch { return true; } });

// Builder behavior the preview relies on
const D = await import(pathToFileURL(join(FN, "_shared", "brainListingCreateDraft.ts")).href);
check("builder theme/lever constants", () => D.LISTING_CREATE_THEME === "listing_create" && D.LISTING_CREATE_LEVER === "relaunch");
const POLICY_OK = { allowed: true, blocks: [], warns: [], refusal: null };
const input = (o = {}) => ({
  product: { id: "p1", code: "KK-0067", name: "Elephant coin", unit_cost: 1.5, weight_g: 30, ebay_do_not_list: false, primary_image_url: "P.jpg" },
  gallery: [], bundleRules: [], priceCents: 1499, policy: POLICY_OK, backorderBlocked: false, ...o,
});
check("builder: clear input drafts", () => D.buildListingDraft(input()).ok === true);
check("builder: backorderBlocked true refuses", () => D.buildListingDraft(input({ backorderBlocked: true })).refusals.includes("backorder_blocked"));
check("builder: do-not-list null refuses", () => D.buildListingDraft(input({ product: { ...input().product, ebay_do_not_list: null } })).refusals.includes("do_not_list"));

console.log("\n" + passed + " passed, " + failed + " failed");
process.exitCode = failed ? 1 : 0;
