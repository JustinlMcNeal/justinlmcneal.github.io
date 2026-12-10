#!/usr/bin/env node
// KK Brain policy guard -- safe-act wiring + policy_paste self-test (brain/27-policy-guard phase 6).
// Run: node scripts/brain/27-policy-guard-p6-selftest.mjs
// Imports the pure module _shared/brainPolicy.ts (Node 24 type stripping) with a fake Supabase client,
// and reads (never imports) brain-safe-act/index.ts, brainPulseUtils.ts and brainLogCore.ts source.
// No network, no DB. Exits 1 on failure.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const FN = join(ROOT, "supabase", "functions");
const POLICY = join(FN, "_shared", "brainPolicy.ts");
const strip = (t) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const read = (p) => readFileSync(p, "utf8").replace(/\r\n/g, "\n");
const SA_RAW = read(join(FN, "brain-safe-act", "index.ts"));
const SA = strip(SA_RAW);
const PU = strip(read(join(FN, "_shared", "brainPulseUtils.ts")));
const LC = strip(read(join(FN, "_shared", "brainLogCore.ts")));
const POL = strip(read(POLICY));
const P = await import(pathToFileURL(POLICY).href);

let failed = 0, passed = 0;
async function check(name, fn) {
  try { const r = await fn(); if (r === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
function fakeSb(cfg) {
  return {
    from(table) {
      const res = cfg[table];
      const q = {
        select() { return q; }, eq() { return q; }, in() { return q; },
        maybeSingle() { if (res === "throw") throw new Error("boom"); return Promise.resolve(res); },
        then(ok, bad) { if (res === "throw") return Promise.reject(new Error("boom")).then(ok, bad); return Promise.resolve(res).then(ok, bad); },
      };
      return q;
    },
  };
}
const ok = (data) => ({ data, error: null });
const err = { data: null, error: { message: "x" } };
const PID = "11111111-1111-4111-8111-111111111111";

// New paths: the phase 6 helper section plus every "brain/27 phase 6" block in brain-safe-act.
const helperStart = SA_RAW.indexOf("brain/27-policy-guard phase 6: policy guard (checkBrainPolicy)");
const helperEnd = SA_RAW.indexOf("async function handle(req: Request)");
const HELPERS = helperStart > 0 && helperEnd > helperStart ? SA_RAW.slice(helperStart, helperEnd) : "";
const blocks = [];
{
  const lines = SA_RAW.split("\n");
  for (let i = 0; i < lines.length; i++) {
    if (/brain\/27 phase 6/.test(lines[i])) blocks.push(lines.slice(i, i + 12).join("\n"));
  }
}
const NEW_PATHS = HELPERS + "\n" + blocks.join("\n");

// ---- pure module ----
await check("p5 locks still hold on brainPolicy.ts (no imports, no acts flag, no seed patterns)", () =>
  !/^\s*import\s/m.test(POL) && !/node:|https?:\/\/|\bDeno\b|\bfetch\(/.test(POL) && !/acts_enabled/.test(POL) &&
  !/whats|telegram|perfume|lithium|venmo/i.test(POL) && !/windowFor|LEVER_ALIASES|away_mode/.test(POL));
await check("exempt act types are exactly ebay_qty_lower and ebay_qty_undo", () =>
  JSON.stringify([...P.POLICY_EXEMPT_ACT_TYPES].sort()) === JSON.stringify(["ebay_qty_lower", "ebay_qty_undo"]) &&
  P.isPolicyExemptActType("ebay_qty_lower") && P.isPolicyExemptActType("ebay_qty_undo") &&
  !P.isPolicyExemptActType("ebay_listing_text") && !P.isPolicyExemptActType("ebay_price_act") && !P.isPolicyExemptActType(""));
await check("lookup error on qty_lower: allowed, block demoted to warn", async () => {
  const r = await P.checkBrainPolicy({ sb: fakeSb({ products: err, brain_policy_rules: ok([]) }), channel: "ebay", productId: PID });
  if (r.allowed) return false;
  const g = P.applyPolicyExemption(r, "ebay_qty_lower");
  return g.allowed === true && g.blocks.length === 0 && g.warns.length >= 1 && g.exempt === true && g.refusal === null;
});
await check("do-not-list true on qty_undo: allowed with warn", async () => {
  const r = await P.checkBrainPolicy({ sb: fakeSb({ products: ok({ id: PID, ebay_do_not_list: true }), brain_policy_rules: ok([]) }), channel: "ebay", productId: PID });
  const g = P.applyPolicyExemption(r, "ebay_qty_undo");
  return g.allowed && g.warns.some((w) => w.rule_id === "builtin:ebay_do_not_list");
});
await check("full guard on price / listing / bundle / create acts: block refuses", async () => {
  const r = await P.checkBrainPolicy({ sb: fakeSb({ products: "throw", brain_policy_rules: ok([]) }), channel: "ebay", productId: PID });
  for (const t of ["ebay_price_act", "ebay_listing_text", "ebay_bundle_discount", "ebay_bundle_create"]) {
    const g = P.applyPolicyExemption(r, t);
    if (g.allowed || !g.refusal || g.exempt) return false;
  }
  return true;
});
await check("rules read error refuses a non-exempt act", async () => {
  const r = await P.checkBrainPolicy({ sb: fakeSb({ products: ok({ id: PID, ebay_do_not_list: false }), brain_policy_rules: err }), channel: "ebay", productId: PID });
  return !P.applyPolicyExemption(r, "ebay_price_act").allowed;
});
await check("mergePolicyResults: any block refuses; warns kept", () => {
  const a = { allowed: true, blocks: [], warns: [{ rule_id: "w", kind: "k", severity: "warn", channel: "any", match: "x", propose: "p" }], refusal: null, exempt: false };
  const b = { allowed: false, blocks: [{ rule_id: "b", kind: "k", severity: "block", channel: "any", match: "y", propose: "q" }], warns: [], refusal: "q", exempt: false };
  const m = P.mergePolicyResults([a, b]);
  return !m.allowed && m.blocks.length === 1 && m.warns.length === 1 && m.refusal === "q";
});
await check("warn rows: policy_warning bell, action severity, proposed decision lever policy, same dedupe_key, policy_flags", () => {
  const warns = [{ rule_id: "r9", kind: "category_electronics", severity: "warn", channel: "any", match: "usb", propose: "Review usb" }];
  const rows = P.buildPolicyWarnRows({ mode: "price_preview", actType: "ebay_price_act", channel: "ebay", productIds: [PID], sku: "KK-0001", warns, etDate: "2026-12-10" });
  const again = P.buildPolicyWarnRows({ mode: "price_confirm", actType: "ebay_price_act", channel: "ebay", productIds: [PID], sku: "KK-0001", warns, etDate: "2026-12-10" });
  return rows.bell.theme === "policy_warning" && rows.bell.severity === "action" && rows.decision.lever === "policy" &&
    rows.decision.status === "proposed" && rows.decision.usage_class === "light" && rows.bell.dedupe_key === rows.decision.dedupe_key &&
    rows.bell.dedupe_key.startsWith("2026-12-10:") && rows.decision.policy_flags.rule_ids[0] === "r9" &&
    again.bell.dedupe_key === rows.bell.dedupe_key && P.buildPolicyWarnRows({ mode: "x", actType: "y", channel: "ebay", productIds: [], warns: [], etDate: "2026-12-10" }) === null;
});
await check("policy_paste plan: required text, proposed lever policy, one bell, test: prefix, idempotent", () => {
  const bad = P.planPolicyPaste({ body: { text: "  " }, etDate: "2026-12-10" });
  const badCh = P.planPolicyPaste({ body: { text: "x", channel: "mars" }, etDate: "2026-12-10" });
  const long = P.planPolicyPaste({ body: { text: "a".repeat(P.POLICY_PASTE_MAX_CHARS + 1) }, etDate: "2026-12-10" });
  const p1 = P.planPolicyPaste({ body: { text: "Your listing was removed for VeRO.", sku: "KK-0010", is_test: true }, etDate: "2026-12-10" });
  const p2 = P.planPolicyPaste({ body: { text: "Your listing was removed for VeRO.", sku: "KK-0010", is_test: true }, etDate: "2026-12-10" });
  return !bad.ok && !badCh.ok && !long.ok && p1.ok && p1.decision.status === "proposed" && p1.decision.lever === "policy" &&
    p1.bell.theme === "policy_warning" && p1.bell.severity === "action" && p1.dedupeKey.startsWith("test:") &&
    p1.bell.payload.is_test === true && p1.dedupeKey === p2.dedupeKey && p1.decision.platform === "ebay";
});

// ---- theme ----
await check("PulseItem theme union has policy_warning", () => /\|\s*"policy_warning"/.test(PU));
await check("THEME_LEVERS.policy_warning = policy in brainLogCore.ts", () => /THEME_LEVERS[\s\S]*?policy_warning:\s*"policy"[\s\S]*?\}\);/.test(LC));

// ---- brain-safe-act source ----
await check("brain-safe-act imports checkBrainPolicy from _shared/brainPolicy.ts", () =>
  /import\s*\{[\s\S]*?\bcheckBrainPolicy\b[\s\S]*?\}\s*from\s*"\.\.\/_shared\/brainPolicy\.ts"/.test(SA));
await check("no node: imports in brain-safe-act or brainPolicy", () => !/from\s*["']node:/.test(SA) && !/from\s*["']node:/.test(POL));
await check("policy_paste is a Mode, parsed and dispatched to handlePolicyPaste", () =>
  /type Mode = [^;]*"policy_paste"/.test(SA) && /body\?\.mode === "policy_paste"\s*\?\s*"policy_paste"/.test(SA) &&
  /if \(mode === "policy_paste"\)\s*\{\s*return await handlePolicyPaste\(/.test(SA));
await check("policy_paste dispatch sits after requireAdminJson and before the away gate", () => {
  const a = SA.indexOf("requireAdminJson(createClient"), d = SA.indexOf('if (mode === "policy_paste")'), w = SA.indexOf("await awayGate(");
  return a > 0 && d > a && w > d;
});
await check("no cron secret anywhere in brain-safe-act", () => !/x-cron-secret|cron_secret|CRON_SECRET/i.test(SA));
await check("guard is called before every preview and confirm handler body", () => {
  const want = { handleListingPreview: "listing_preview", handleListingConfirm: "listing_confirm", handleBundlePreview: "bundle_preview",
    handleBundleConfirmDiscount: "bundle_confirm_discount", handleBundleConfirmCreate: "bundle_confirm_create",
    handlePricePreview: "price_preview", handlePriceConfirm: "price_confirm" };
  for (const [fn, mode] of Object.entries(want)) {
    const s = SA.indexOf("async function " + fn + "(");
    const next = SA.indexOf("\nasync function ", s + 10);
    const body = SA.slice(s, next > 0 ? next : undefined);
    if (s < 0 || !new RegExp("policyGuard\\(service, \\{\\s*mode: \"" + mode + "\"").test(body)) throw new Error(fn + " missing guard");
    if (!/if \(policy\.refusal\) return policy\.refusal;/.test(body)) throw new Error(fn + " does not return the refusal");
  }
  return true;
});
await check("guard runs before the bell write / eBay call in each handler", () => {
  const order = [["handleListingPreview", "planTextPreview("], ["handleBundlePreview", "writeBundleBell("], ["handlePricePreview", "writePriceBell("],
    ["handleListingConfirm", "callManageListing("], ["handleBundleConfirmDiscount", "callManageListing("], ["handleBundleConfirmCreate", "callBundleCreate("], ["handlePriceConfirm", "evaluatePriceConfirm("]];
  for (const [fn, later] of order) {
    const s = SA.indexOf("async function " + fn + "(");
    const next = SA.indexOf("\nasync function ", s + 10);
    const body = SA.slice(s, next > 0 ? next : undefined);
    const g = body.indexOf("policyGuard("), l = body.indexOf(later);
    if (g < 0 || (l >= 0 && l < g)) throw new Error(fn + ": guard not before " + later);
  }
  return true;
});
await check("qty preview/confirm path guards with ACT_TYPE ebay_qty_lower (exempt) before recompute", () => {
  const h = SA.indexOf("async function handle(req: Request)");
  const body = SA.slice(h);
  const g = body.indexOf("policyGuard(service, { mode, actType: ACT_TYPE");
  const rc = body.indexOf("lines = await buildLines(");
  return /const ACT_TYPE = "ebay_qty_lower";/.test(SA) && g > 0 && rc > g && /policy: policySummary\(policy\.result\)/.test(body);
});
await check("policyGuard applies the exemption and fails closed on a guard throw", () =>
  /applyPolicyExemption\(r, input\.actType\)/.test(HELPERS) && /builtin:guard_error/.test(HELPERS) && /policy_blocked/.test(HELPERS));
await check("warn path: decision first, then bell with decision_id + dedupe_key upsert", () => {
  const i = HELPERS.indexOf("insertDecision(service, rows.decision"), u = HELPERS.indexOf('.upsert({ ...rows.bell, decision_id: decisionId }, { onConflict: "dedupe_key"');
  return i > 0 && u > i && /buildPolicyWarnRows\(/.test(HELPERS);
});
await check("new paths never assign acts_enabled", () => NEW_PATHS.length > 1000 && !/acts_enabled\s*[:=]/.test(strip(NEW_PATHS)) && !/acts_enabled/.test(strip(HELPERS)));
await check("new paths do not call windowFor, touch LEVER_ALIASES, away_mode or AWAY_PRICE_ACTS", () =>
  !/windowFor|LEVER_ALIASES|away_mode|AWAY_PRICE_ACTS/.test(strip(NEW_PATHS)));
await check("new paths make no eBay or marketplace call", () => !/EBAY_API|getAccessToken|fetch\(|callManageListing|ebay-manage/.test(strip(NEW_PATHS)));
await check("new paths never transition or delete decisions", () => !/transitionDecision|\.delete\(/.test(strip(NEW_PATHS)));

// ---- phone test toggle (2026-12-10): "This is a test" checkbox on the Policy notice form ----
const FORM = strip(read(join(ROOT, "js", "admin", "brain", "policyPaste.js")));
await check("policyPaste.js has a checked 'This is a test' checkbox (text-base label) and sends is_test true only when checked", () =>
  /id="policyIsTest"[^>]*type="checkbox"[^>]*checked/.test(FORM) &&
  /text-base[^>]*>\s*<input id="policyIsTest"/.test(FORM) &&
  FORM.includes(">This is a test</label>") &&
  /if \(fields\?\.is_test === true\) body\.is_test = true;/.test(FORM) &&
  /is_test: Boolean\(form\.querySelector\("#policyIsTest"\)\?\.checked\)/.test(FORM));

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
