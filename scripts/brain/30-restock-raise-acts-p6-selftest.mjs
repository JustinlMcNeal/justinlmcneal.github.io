#!/usr/bin/env node
// KK Brain restock raise acts -- raise preview / confirm / undo self-test (brain/30-restock-raise-acts phase 6).
// Run: node scripts/brain/30-restock-raise-acts-p6-selftest.mjs  (Node 24 runs the pure .ts modules directly)
// No network, no DB, no secrets. The Deno edge file (brain-safe-act) is only READ as source, never imported.
// Imports only pure modules: brainQtyRaise.ts, brainLogCore.ts, brainGovernorCore.ts. Exits 1 on any failure.

import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as mod from "node:module";
import * as Q from "../../supabase/functions/_shared/brainQtyRaise.ts";
import { THEME_LEVERS, leverForTheme } from "../../supabase/functions/_shared/brainLogCore.ts";
import { ACT_FAMILY_OF, GATE_CODES, actFamilyOf, actTypesForFamily } from "../../supabase/functions/_shared/brainGovernorCore.ts";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const rel = (p) => join(ROOT, p);
const read = (p) => readFileSync(rel(p), "utf8").replace(/\r\n/g, "\n");
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'\\])\/\/.*$/gm, "$1");

const EDGE = "supabase/functions/brain-safe-act/index.ts";
const edge = read(EDGE), edgeCode = strip(edge);
const readme = read("docs/plans/brain/30-restock-raise-acts/README.md");
const pulseUtils = strip(read("supabase/functions/_shared/brainPulseUtils.ts"));
const policySrc = strip(read("supabase/functions/_shared/brainPolicy.ts"));
const govSrc = strip(read("supabase/functions/_shared/brainGovernorCore.ts"));
const syncUtils = read("supabase/functions/_shared/inventoryEbaySyncUtils.ts");

let failed = 0, passed = 0;
function check(name, fn) {
  try { fn(); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
function fnBody(code, name) {
  const start = code.indexOf("async function " + name + "(");
  assert.ok(start >= 0, name + " missing");
  const end = code.indexOf("\n}\n", start);
  assert.ok(end > start, name + " end missing");
  return code.slice(start, end);
}
function order(body, tokens, label) {
  let at = -1;
  for (const t of tokens) {
    const i = body.indexOf(t, at + 1);
    assert.ok(i > at, label + ": '" + t + "' missing or out of order");
    at = i;
  }
}

// Raise section: from its divider to the support_send divider (comments stripped for code checks).
const secStart = edge.indexOf("// brain/30-restock-raise-acts phase 6: raise_preview / raise_confirm / raise_undo / relist_preview.");
const secEnd = edge.indexOf("// support_send (brain/12-support-drafts phase 10)");
const sectionRaw = secStart > 0 && secEnd > secStart ? edge.slice(secStart, secEnd) : "";
const section = strip(sectionRaw);
const handleBody = edgeCode.slice(edgeCode.indexOf("async function handle(req: Request)"));
const MODES = ["raise_preview", "raise_confirm", "raise_undo", "relist_preview"];

// ---------------- hygiene ----------------
check("section found and substantial", () => assert.ok(section.length > 20000, "section " + section.length));
check("edge: parses as erasable TypeScript (stripTypeScriptTypes)", () => {
  assert.equal(typeof mod.stripTypeScriptTypes, "function");
  const out = mod.stripTypeScriptTypes(edge);
  assert.ok(out.length > 1000);
});
check("no node: import anywhere under supabase/functions", () => {
  const bad = [];
  const walk = (d) => {
    for (const n of readdirSync(d)) {
      const p = join(d, n);
      const st = statSync(p);
      if (st.isDirectory()) { if (n !== "node_modules") walk(p); continue; }
      if (!/\.(ts|js|mjs|tsx)$/.test(n)) continue;
      const s = readFileSync(p, "utf8");
      if (/from\s+["']node:|import\s*\(\s*["']node:|require\s*\(\s*["']node:|^\s*import\s+["']node:/m.test(s)) bad.push(p);
    }
  };
  walk(rel("supabase/functions"));
  assert.deepEqual(bad, []);
});
check("pure brainQtyRaise: zero Deno, zero URL imports, zero node: imports", () => {
  const s = read("supabase/functions/_shared/brainQtyRaise.ts");
  assert.ok(!/\bDeno\b/.test(strip(s)) && !/from\s+["']https?:/.test(s) && !/["']node:/.test(s));
});
check("self-test imports no edge file", () => {
  const me = readFileSync(fileURLToPath(import.meta.url), "utf8");
  const imports = [...me.matchAll(/^import[^;]*from\s+"([^"]+)"/gm)].map((m) => m[1]);
  assert.ok(imports.every((p) => p.startsWith("node:") || p.includes("/_shared/")), imports.join(","));
  assert.ok(!imports.some((p) => /brain-safe-act|brainGovernor\.ts|brainLog\.ts|brainPolicy\.ts/.test(p)));
});

// ---------------- edge wiring ----------------
check("edge: Mode union, parsing, routing and invalid_mode message for the four raise modes", () => {
  for (const m of MODES) {
    assert.ok(new RegExp('type Mode = [^;]*"' + m + '"').test(edgeCode), "union " + m);
    assert.ok(new RegExp('body\\?\\.mode === "' + m + '"').test(edgeCode), "parse " + m);
    assert.ok(new RegExp('if \\(mode === "' + m + '"\\)').test(edgeCode), "route " + m);
  }
  assert.ok(/"raise_preview", "raise_confirm", "raise_undo", "relist_preview"/.test(edgeCode), "invalid_mode message");
});
check("edge: imports the phase 4 pure module and the backorder guard", () => {
  assert.ok(/from "\.\.\/_shared\/brainQtyRaise\.ts"/.test(edgeCode));
  assert.ok(/import \{ checkSiteBackorderGuard \} from "\.\.\/_shared\/siteBackorderGuard\.ts"/.test(edgeCode));
});
check("edge: no away gate on raise modes or the raise undo route", () => {
  for (const m of MODES) {
    const i = handleBody.indexOf('if (mode === "' + m + '")');
    assert.ok(i > 0, m);
    const end = handleBody.indexOf("\n  }\n", i);
    assert.ok(end > i, m + " block end");
    assert.ok(!/awayGate\(|checkAwayGate\(/.test(handleBody.slice(i, end)), "away gate in route " + m);
  }
  const u = handleBody.indexOf("undoTypeRow?.act_type === RAISE_ACT_TYPE");
  assert.ok(u > 0, "undo router branch");
  const chunk = handleBody.slice(u, u + 200);
  assert.ok(/handleRaiseUndo\(/.test(chunk) && !/awayGate\(/.test(chunk));
  assert.ok(!/awayGate\(|checkAwayGate\(/.test(section), "away gate in raise section");
});
check("edge: previews get no eBay context", () => {
  assert.ok(/handleRaisePreview\(createClient\(supabaseUrl, supabaseServiceKey\), body\)/.test(handleBody));
  assert.ok(/handleRelistPreview\(createClient\(supabaseUrl, supabaseServiceKey\), body\)/.test(handleBody));
});

// ---------------- old lower path untouched ----------------
check("lower confirm still returns raise_not_allowed (cache and variation child)", () => {
  const b = fnBody(edgeCode, "buildLines");
  assert.ok(/if \(afterQty > childQty\) \{\s*lines\.push\(\{ \.\.\.line, reason: "raise_not_allowed/.test(b), "child");
  assert.ok(/if \(afterQty > cacheQty\) \{\s*lines\.push\(\{ \.\.\.base, reason: "raise_not_allowed/.test(b), "cache");
  assert.ok(/note\.theme !== "stock_sync"/.test(handleBody), "lower confirm still stock_sync only");
  assert.ok(/const ACT_TYPE = "ebay_qty_lower";/.test(edgeCode) && /const UNDO_ACT_TYPE = "ebay_qty_undo";/.test(edgeCode));
  assert.ok(/act\.act_type !== ACT_TYPE \|\| act\.undo_of/.test(fnBody(edgeCode, "handleUndo")), "lower undo only takes ebay_qty_lower");
});
check("raise never reuses ebay_qty_undo", () => {
  assert.ok(!/ebay_qty_undo|UNDO_ACT_TYPE\b(?<!RAISE_UNDO_ACT_TYPE)/.test(section.replace(/RAISE_UNDO_ACT_TYPE/g, "")), "ebay_qty_undo in raise section");
  assert.ok(!/["']ebay_qty_lower["']|\bACT_TYPE\b/.test(section.replace(/RAISE_(UNDO_)?ACT_TYPE|IMAGE_ACT_TYPE/g, "")), "lower act type in raise section");
});

// ---------------- recompute + rules ----------------
check("loadRaiseLine: do-not-list from products, fail closed; never the empty-on-error helper", () => {
  const b = fnBody(section, "loadRaiseLine");
  order(b, ['.from("products")', 'select("id, code, ebay_do_not_list")', "do_not_list_lookup_failed", "checkDoNotList("], "dnl");
  assert.ok(!/loadEbayDoNotListProductIds|isEbayDoNotListProductCode/.test(section));
});
check("loadRaiseLine: sellable from the candidates view by product_id + variant_id, no code / rule_type column", () => {
  const b = fnBody(section, "loadRaiseLine");
  order(b, ['.from("v_inventory_channel_sync_candidates")', ".select(CHANNEL_COLUMNS)", '.eq("product_id", productId)', '.eq("variant_id", variantId)'], "view");
  assert.ok(/sellable_unknown/.test(b) && /available_qty_nonneg/.test(b));
  assert.ok(!/\.eq\("code"|\.eq\("rule_type", "virtual_bundle"\)[\s\S]*v_inventory_channel_sync_candidates/.test(b.split("inventory_bundle_rules")[0]));
});
check("loadRaiseLine: virtual bundle + live deduction off refuses (lookup error fails closed)", () => {
  const b = fnBody(section, "loadRaiseLine");
  order(b, ['.from("inventory_bundle_rules")', '"is_bundle_live_deduction_enabled"', "liveDeductionEnabled = ded === true"], "bundle");
  assert.ok((b.match(/code: "live_deduction_off"/g) || []).length >= 2);
});
check("loadRaiseLine: backorder guard qty_set/relist with currentQty + targetQty, then decideQtyRaise", () => {
  const b = fnBody(section, "loadRaiseLine");
  order(b, ["expectedBackorderAction(status)", "checkSiteBackorderGuard(service, {", "action: backorderAction", "currentQty: liveQty", "targetQty: sellableQty", "decideQtyRaise({"], "guard");
  assert.ok(/backorderDecision: \{ allowed: guard\.allowed, flag: guard\.flag, reason: guard\.reason \}/.test(b));
});
check("loadRaiseLine: route update_qty (one variant) or variation_child_update_qty; ended uses the copied set", () => {
  const b = fnBody(section, "loadRaiseLine");
  assert.ok(/loadEbaySyncCandidates\(service, \{ variantIds: \[variantId\], limit: 1 \}\)/.test(b));
  assert.ok(/route = "variation_child_update_qty"/.test(b) && /route = "update_qty"/.test(b));
  assert.ok(/validation\.state !== "variation_update_qty"/.test(b));
  assert.ok(/isEndedStatus\(status\)/.test(b));
});
check("ENDED_STATUSES copy matches the private sync-utils set", () => {
  const m = syncUtils.match(/const ENDED_STATUSES = new Set\(\[([^\]]*)\]\)/);
  assert.ok(m, "sync utils set");
  const src = [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]).sort();
  assert.deepEqual([...Q.ENDED_STATUSES].sort(), src);
});

// ---------------- raise_preview ----------------
check("raise_preview: policy -> gate -> recompute -> decision + qty_raise bell; DB-only", () => {
  const b = fnBody(section, "handleRaisePreview");
  order(b, ["policyGuard(service, { mode: \"raise_preview\", actType: RAISE_ACT_TYPE", "loadActGate(service, RAISE_ACT_TYPE)", "loadRaiseLine(", "writeRaiseBell("], "preview");
  assert.ok(/theme: "qty_raise"/.test(b) && /before_qty: beforeQty/.test(b) && /after_qty: afterQty/.test(b));
  assert.ok(/dedupe_key: dedupeKey/.test(b) && /:qty-raise-\$\{variantId\}-to-\$\{afterQty\}/.test(b), "idempotent dedupe key");
  assert.ok(/lever: leverForTheme\("qty_raise"\)/.test(b));
  assert.ok(!/fetch\(|getAccessToken|readLiveOfferQty|SYNC_FN|processEbayQuantityPatches|callManageListing/.test(b), "preview calls eBay");
});
check("writeRaiseBell: decision first, bell carries decision_id, failed decision writes no bell", () => {
  const b = fnBody(section, "writeRaiseBell");
  order(b, ["insertDecision(service, decision)", 'code: "decision_log_failed"', '.from("brain_notifications")', ".upsert({ ...bell, decision_id: decisionId }, { onConflict: \"dedupe_key\", ignoreDuplicates: true })"], "bell");
});

// ---------------- raise_confirm ----------------
check("raise_confirm: every check re-runs in order, failed decision write -> no patch, then ONE sync call", () => {
  const b = fnBody(section, "handleRaiseConfirm");
  order(b, [
    'note.theme !== "qty_raise"',
    "readRaiseIds(note.payload)",
    'policyGuard(service, { mode: "raise_confirm", actType: RAISE_ACT_TYPE',
    "loadActGate(service, RAISE_ACT_TYPE)",
    "loadRaiseLine(service, productId, variantId)",
    'l.decision.outcome !== "raise"',
    'Deno.env.get("EBAY_ENABLE_LIVE_QUANTITY_PATCH") !== "true"',
    "getAccessToken(",
    "readLiveOfferQty(accessToken, l.offerId)",
    "target <= live.qty",
    '"already_matched"',
    "decisionCanApprove(",
    'transitionDecision(service, decisionId, "approved"',
    '"decision_log_failed"',
    "fetch(`${ctx.supabaseUrl}/functions/v1/${SYNC_FN}`",
    'act_type: RAISE_ACT_TYPE',
    "settleDecisionAfterConfirm(",
  ], "confirm");
  assert.equal((b.match(/fetch\(/g) || []).length, 1, "exactly one sync fetch");
  assert.ok(/\{ mode: "update_qty", variantIds: \[variantId\], limit: 1, preview: false, syncContext \}/.test(b), "update_qty one variant limit 1");
  assert.ok(/\{ mode: "variation_child_update_qty", productId, variantId, quantity: target, preview: false, syncContext \}/.test(b), "variation child explicit quantity");
  const sb = b.slice(b.indexOf("const syncBody"), b.indexOf(";", b.indexOf("const syncBody")));
  assert.ok(sb.length > 50 && !/productIds/.test(sb), "sync body never sends productIds (siblings)");
  assert.ok(!/body\?\.(before_qty|after_qty|quantity)|payload\.(before_qty|after_qty)|note\.payload\.(before|after)/.test(b), "trusts bell qty");
});
check("raise_confirm: target never above sellable (pure rule)", () => {
  const ok = { allowed: true, flag: "clear" };
  const r = Q.decideQtyRaise({ listingStatus: "active", liveQty: 2, sellableQty: 7, ebayDoNotList: false, backorderAction: "qty_set", backorderDecision: ok });
  assert.equal(r.outcome, "raise"); assert.equal(r.targetQty, 7); assert.equal(r.beforeQty, 2);
  assert.equal(Q.decideQtyRaise({ listingStatus: "active", liveQty: 7, sellableQty: 7, ebayDoNotList: false, backorderAction: "qty_set", backorderDecision: ok }).code, "already_matched");
  assert.equal(Q.decideQtyRaise({ listingStatus: "ended", liveQty: 0, sellableQty: 3, ebayDoNotList: false, backorderAction: "relist", backorderDecision: ok }).code, "ended_relist_proposal");
  for (const f of [true, null, undefined, "false", 0]) assert.notEqual(Q.decideQtyRaise({ listingStatus: "active", liveQty: 1, sellableQty: 5, ebayDoNotList: f, backorderAction: "qty_set", backorderDecision: ok }).outcome, "raise");
});

// ---------------- raise_undo ----------------
check("raise_undo: own act type, gate on the raise family, live == after_qty, decision before the patch", () => {
  const b = fnBody(section, "handleRaiseUndo");
  order(b, [
    "act.act_type !== RAISE_ACT_TYPE || act.undo_of",
    "UNDO_WINDOW_MS",
    '.eq("undo_of", actLogId)',
    "loadActGate(service, RAISE_UNDO_ACT_TYPE)",
    "resolveUndoTarget(",
    'Deno.env.get("EBAY_ENABLE_LIVE_QUANTITY_PATCH") !== "true"',
    "readLiveOfferQty(accessToken, target.offerId)",
    "live.qty !== afterQty",
    '"live_qty_changed"',
    "insertDecision(service, {",
    '"decision_log_failed"',
    "processEbayQuantityPatches(",
    "act_type: RAISE_UNDO_ACT_TYPE",
    "undo_of: actLogId",
  ], "undo");
  assert.ok(/targetQty: beforeQty/.test(b), "patch back to before_qty");
  assert.ok(!/fetch\(|SYNC_FN/.test(b), "undo must not call the sync function (it would push sellable)");
});

// ---------------- relist_preview ----------------
check("relist_preview: policy, settings fail closed, proposal only, never calls a relist function", () => {
  const b = fnBody(section, "handleRelistPreview");
  order(b, ['policyGuard(service, { mode: "relist_preview", actType: RAISE_ACT_TYPE', "loadGovernorState(", "settings_unavailable", "kill_switch_off", "loadRaiseLine(", 'outcome !== "relist_proposal"', "writeRaiseBell("], "relist");
  assert.ok(/can_confirm: false/.test(b) && /relist_allowed: false/.test(b));
  assert.ok(!/fetch\(|getAccessToken|callManageListing|SYNC_FN|processEbayQuantityPatches/.test(b), "relist preview calls out");
  assert.ok(!/relist-ebay-from-product|relist-ebay-variation-group/.test(section), "relist function referenced in raise code");
});

// ---------------- seatbelts / no experiment ----------------
check("raise code: no windowFor, no brain_experiments, no experiment helpers", () => {
  assert.ok(!/windowFor|brain_experiments|proposeExperiment|activateExperiment|planImageExperimentForSku|buildExperimentPlan/.test(section));
});
check("raise code: never assigns acts_enabled, never deletes, never ends a listing", () => {
  assert.ok(!/acts_enabled\s*[:=](?!=)/.test(section.replace(/acts_enabled !== true/g, "")));
  assert.ok(!/\.delete\(|end_item|withdraw|EndItem/.test(section));
});
check("live patch env is only compared, never printed or returned", () => {
  const uses = section.match(/Deno\.env\.get\("EBAY_ENABLE_LIVE_QUANTITY_PATCH"\)[^\n]*/g) || [];
  assert.equal(uses.length, 2, "confirm + undo");
  for (const u of uses) assert.ok(/^Deno\.env\.get\("EBAY_ENABLE_LIVE_QUANTITY_PATCH"\) !== "true"\) \{$/.test(u.trim()), u);
  assert.ok(!/console\.[a-z]+\([^)]*Deno\.env/.test(section));
});
check("policy: raise is not exempt and checkBrainPolicy runs on raise_preview, raise_confirm, relist_preview", () => {
  const m = policySrc.match(/POLICY_EXEMPT_ACT_TYPES[^=]*=\s*Object\.freeze\(\[([^\]]*)\]\)/);
  assert.ok(m, "exempt list");
  assert.ok(!/ebay_qty_raise/.test(m[1]));
  for (const md of ["raise_preview", "raise_confirm", "relist_preview"]) {
    assert.ok(new RegExp('policyGuard\\(service, \\{ mode: "' + md + '", actType: RAISE_ACT_TYPE').test(section), md);
  }
  assert.ok(/checkBrainPolicy\(\{ sb: service/.test(fnBody(edgeCode, "policyGuard")));
});

// ---------------- shared maps ----------------
check("ACT_FAMILY_OF: ebay_qty_raise_undo -> ebay_qty_raise; ebay_qty_undo unchanged", () => {
  assert.equal(ACT_FAMILY_OF.ebay_qty_raise_undo, "ebay_qty_raise");
  assert.equal(ACT_FAMILY_OF.ebay_qty_undo, "ebay_qty_lower");
  assert.equal(actFamilyOf(Q.RAISE_UNDO_ACT_TYPE), Q.RAISE_ACT_TYPE);
  assert.deepEqual(actTypesForFamily("ebay_qty_raise").sort(), ["ebay_qty_raise", "ebay_qty_raise_undo"]);
  assert.deepEqual(actTypesForFamily("ebay_qty_lower").sort(), ["ebay_qty_lower", "ebay_qty_undo"]);
  assert.equal(Object.keys(ACT_FAMILY_OF).length, 2);
  assert.ok(/ebay_qty_raise_undo: "ebay_qty_raise"/.test(govSrc));
});
check("THEME_LEVERS: qty_raise = qty, parcel_not_received = restock_parcel, stock_sync unchanged", () => {
  assert.equal(THEME_LEVERS.qty_raise, "qty");
  assert.equal(THEME_LEVERS.parcel_not_received, "restock_parcel");
  assert.equal(THEME_LEVERS.stock_sync, "qty");
  assert.equal(leverForTheme("qty_raise"), "qty");
});
check("PulseItem theme union has qty_raise and parcel_not_received", () => {
  const m = pulseUtils.match(/theme:\s*((?:\s*\|\s*"[a-z_]+")+);/);
  assert.ok(m, "union");
  assert.ok(/"qty_raise"/.test(m[1]) && /"parcel_not_received"/.test(m[1]) && /"stock_sync"/.test(m[1]));
});
check("pure constants", () => {
  assert.equal(Q.RAISE_ACT_TYPE, "ebay_qty_raise");
  assert.equal(Q.RAISE_UNDO_ACT_TYPE, "ebay_qty_raise_undo");
});

// ---------------- refusal codes: code <-> README ----------------
function readmeCodes() {
  const i = readme.indexOf("## Refusal codes");
  const j = readme.indexOf("\n## ", i + 5);
  assert.ok(i > 0 && j > i, "README refusal section");
  const out = new Set();
  for (const line of readme.slice(i, j).split("\n")) {
    if (!line.startsWith("| `")) continue;
    const cell = line.split("|")[1];
    for (const m of cell.matchAll(/`([a-z0-9_]+)`/g)) out.add(m[1]);
  }
  return out;
}
function requestCodes() {
  const m = edgeCode.match(/const RAISE_REQUEST_REFUSAL_CODES = \{([\s\S]*?)\n\} as const;/);
  assert.ok(m, "RAISE_REQUEST_REFUSAL_CODES");
  return new Set([...m[1].matchAll(/^\s*([a-z0-9_]+):/gm)].map((x) => x[1]));
}
function usedCodes() {
  const used = new Set();
  for (const m of section.matchAll(/refuseRaise\("([a-z0-9_]+)"/g)) used.add(m[1]);
  for (const m of section.matchAll(/code: "([a-z0-9_]+)"/g)) used.add(m[1]);
  for (const m of section.matchAll(/error: "([a-z0-9_]+)"/g)) used.add(m[1]);
  if (/raiseGateCode\(gate\.code\)/.test(section)) for (const c of GATE_CODES) used.add(c);
  if (/policyGuard\(/.test(section)) used.add("policy_blocked");
  // Codes the pure rules return; the section forwards them (decision.code / dnl.code) through refuseRaise.
  if (/decideQtyRaise\(/.test(section) && /refuseRaise\(d\.code|refuseRaise\(l\.decision\.code/.test(section) && /code: dnl\.code/.test(section)) {
    const pure = strip(read("supabase/functions/_shared/brainQtyRaise.ts"));
    for (const m of pure.matchAll(/refuse\("([a-z0-9_]+)"/g)) used.add(m[1]);
    for (const m of pure.matchAll(/code: "([a-z0-9_]+)"/g)) used.add(m[1]);
  }
  return used;
}
check("README refusal codes == QTY_RAISE_REFUSAL_CODES + RAISE_REQUEST_REFUSAL_CODES", () => {
  const want = new Set([...Object.keys(Q.QTY_RAISE_REFUSAL_CODES), ...requestCodes()]);
  const got = readmeCodes();
  const missing = [...want].filter((c) => !got.has(c));
  const extra = [...got].filter((c) => !want.has(c));
  assert.deepEqual({ missing, extra }, { missing: [], extra: [] });
});
check("every raise refusal emitted by code is in the README", () => {
  const got = readmeCodes();
  const used = usedCodes();
  const unknown = [...used].filter((c) => !got.has(c));
  assert.deepEqual(unknown, []);
  assert.ok(used.size >= 30, "used " + used.size);
});
check("every README code is emitted (raise_not_allowed by the old lower confirm)", () => {
  const used = usedCodes();
  for (const c of readmeCodes()) {
    if (c === "raise_not_allowed") { assert.ok(/reason: "raise_not_allowed/.test(fnBody(edgeCode, "buildLines"))); continue; }
    assert.ok(used.has(c), "unused README code " + c);
  }
});
check("gate codes are all README codes", () => {
  const got = readmeCodes();
  for (const c of GATE_CODES) assert.ok(got.has(c), c);
});

console.log("\n" + passed + " passed, " + failed + " failed");
if (failed) process.exit(1);
console.log("P6_SELFTEST_PASSED");
