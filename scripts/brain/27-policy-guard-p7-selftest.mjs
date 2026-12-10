#!/usr/bin/env node
// KK Brain policy guard -- pulse store insert filter self-test (brain/27-policy-guard phase 7).
// Run: node scripts/brain/27-policy-guard-p7-selftest.mjs
// Imports the pure module _shared/brainPolicy.ts (Node 24 type stripping) and reads (never imports)
// brain-ebay-pulse/index.ts source. Checks brainPulseSensors.ts is unchanged via git. No network, no DB.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const FN = join(ROOT, "supabase", "functions");
const POLICY = join(FN, "_shared", "brainPolicy.ts");
const strip = (t) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const read = (p) => readFileSync(p, "utf8").replace(/\r\n/g, "\n");
const PULSE_RAW = read(join(FN, "brain-ebay-pulse", "index.ts"));
const PULSE = strip(PULSE_RAW);
const POL = strip(read(POLICY));
const P = await import(pathToFileURL(POLICY).href);

let failed = 0, passed = 0;
async function check(name, fn) {
  try { const r = await fn(); if (r === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
const DATE = "2026-12-10";
const row = (id, theme, sku) => ({ dedupe_key: DATE + ":" + id, theme, sku, severity: "action", title: id });
const allow = { allowed: true, blocks: [], warns: [], refusal: null };
const hit = (sev, id) => ({ rule_id: id, kind: "k_" + id, severity: sev, channel: "ebay", match: "m", propose: "fix " + id });
const blockR = (id) => ({ allowed: false, blocks: [hit("block", id)], warns: [], refusal: "fix " + id });
const warnR = (id) => ({ allowed: true, blocks: [], warns: [hit("warn", id)], refusal: null });
const K = (c, s) => P.pulsePolicyKey(c, s);

// ---- pure planner
await check("blocked SKU is dropped, allowed SKU kept, SKU-less row kept", () => {
  const rows = [row("a", "listing_health", "KK-0025"), row("b", "ads", "KK-0067"), row("c", "health", null)];
  const res = new Map([[K("ebay", "KK-0025"), blockR("builtin:ebay_do_not_list")], [K("ebay", "KK-0067"), allow]]);
  const p = P.planPulsePolicyFilter(rows, res, DATE);
  return p.kept.length === 2 && p.kept.every((r) => r.sku !== "KK-0025") && p.dropped.length === 1 &&
    p.dropped[0].sku === "KK-0025" && p.dropped[0].rule_ids[0] === "builtin:ebay_do_not_list" && p.warnRows === null;
});
await check("missing guard result fails closed (row dropped)", () => {
  const p = P.planPulsePolicyFilter([row("a", "ads", "KK-1")], new Map(), DATE);
  return p.kept.length === 0 && p.dropped[0].rule_ids[0] === "builtin:guard_missing";
});
await check("protective stock_sync/restock rows are kept on a block and become warns", () => {
  const rows = [row("s", "stock_sync", "KK-0025"), row("r", "restock", "KK-0025")];
  const res = new Map([[K("ebay", "KK-0025"), blockR("builtin:rules_read")]]);
  const p = P.planPulsePolicyFilter(rows, res, DATE);
  return p.kept.length === 2 && p.dropped.length === 0 && p.warnRows && p.warnRows.bell.theme === "policy_warning" &&
    /Protective stock bell kept/.test(p.warnRows.bell.propose);
});
await check("site_* themes use channel site", () => P.pulseChannelForTheme("site_profit") === "site" && P.pulseChannelForTheme("ads") === "ebay");
await check("warns across SKUs make exactly ONE policy_warning bell + one proposed decision", () => {
  const rows = [row("a", "ads", "KK-1"), row("b", "listing_health", "KK-2"), row("c", "velocity", "KK-1")];
  const res = new Map([[K("ebay", "KK-1"), warnR("r1")], [K("ebay", "KK-2"), warnR("r2")]]);
  const p = P.planPulsePolicyFilter(rows, res, DATE);
  const w = p.warnRows;
  return p.kept.length === 3 && w && w.bell.severity === "action" && w.bell.dedupe_key === w.decision.dedupe_key &&
    w.bell.dedupe_key.startsWith(DATE + ":policy-warn-pulse-") && w.decision.status === "proposed" && w.decision.lever === "policy" &&
    w.bell.sku === null && p.warned_skus.join(",") === "KK-1,KK-2" && w.decision.policy_flags.warns.length === 2;
});
await check("warn bell dedupe_key is stable across re-runs", () => {
  const rows = [row("a", "ads", "KK-1")];
  const res = new Map([[K("ebay", "KK-1"), warnR("r1")]]);
  const a = P.planPulsePolicyFilter(rows, res, DATE).warnRows.bell.dedupe_key;
  const b = P.planPulsePolicyFilter(rows, res, DATE).warnRows.bell.dedupe_key;
  return a === b;
});
await check("existing policy_warning rows pass untouched", () => {
  const p = P.planPulsePolicyFilter([row("p", "policy_warning", "KK-9")], new Map(), DATE);
  return p.kept.length === 1 && p.dropped.length === 0;
});
await check("brainPolicy.ts stays pure (no imports, no Deno, no node:)", () => !/^\s*import\s/m.test(POL) && !/Deno\.|node:|https:\/\//.test(POL));

// ---- pulse source
const storeAt = PULSE.indexOf('if (mode === "store") {');
const STORE = storeAt > 0 ? PULSE.slice(storeAt, PULSE.indexOf("const text = formatPulseText(pkg);", storeAt)) : "";
await check("pulse imports checkBrainPolicy + planPulsePolicyFilter from _shared/brainPolicy.ts", () =>
  /import\s*\{[^}]*checkBrainPolicy[^}]*planPulsePolicyFilter[^}]*\}\s*from\s*"\.\.\/_shared\/brainPolicy\.ts"/.test(PULSE));
await check("runPulsePolicyFilter calls checkBrainPolicy and fails closed on a throw", () => {
  const f = PULSE.slice(PULSE.indexOf("async function runPulsePolicyFilter"), PULSE.indexOf("function pulsePolicySummary"));
  return f.length > 200 && /checkBrainPolicy\(\{ sb: service/.test(f) && /builtin:guard_error/.test(f) && /planPulsePolicyFilter\(/.test(f);
});
await check("store guards rows before the dry-run branch and before any upsert", () => {
  const g = STORE.indexOf("runPulsePolicyFilter(service");
  const kept = STORE.indexOf("const rows = policyStep.kept;");
  const dry = STORE.indexOf("if (dryRun)");
  const up = STORE.indexOf('.from("brain_notifications")\n      .upsert(');
  const logp = STORE.indexOf("logStoreProposals(service, rows)");
  return g > 0 && kept > g && dry > kept && up > dry && logp > kept;
});
await check("store writes the one policy_warning bell after the dry-run return", () => {
  const dryEnd = STORE.indexOf("rows,\n      });");
  const w = STORE.indexOf("writePulsePolicyWarning(service, policyStep)");
  return dryEnd > 0 && w > dryEnd;
});
await check("policy warning writer: decision first, then bell with decision_id + dedupe_key", () => {
  const f = PULSE.slice(PULSE.indexOf("async function writePulsePolicyWarning"));
  const i = f.indexOf("insertDecision(service, rows.decision"), u = f.indexOf('.upsert({ ...rows.bell, decision_id: decisionId }, { onConflict: "dedupe_key"');
  return i > 0 && u > i;
});
const NEW = PULSE_RAW.slice(PULSE_RAW.indexOf("brain/27-policy-guard phase 7: policy filter"), PULSE_RAW.indexOf("// Expiry (brain/05-decision-log phase 8)"));
await check("new pulse code never assigns acts_enabled, calls eBay, or transitions/deletes decisions", () =>
  NEW.length > 500 && !/acts_enabled\s*[:=]|getAccessToken|fetch\(|transitionDecision|\.delete\(/.test(strip(NEW)));
await check("policy_ingest is not part of the phase 7 store filter (added in phase 10)", () => !/policy_ingest/.test(NEW));
await check("existing modes preserved", () => ["preview", "send", "store", "score", "evaluate", "heartbeat", "chat", "support", "restock"]
  .every((m) => PULSE.includes('"' + m + '"')));
await check("no node: imports under supabase/functions edit set", () => !/from\s+["']node:/.test(PULSE) && !/from\s+["']node:/.test(POL));
await check("brainPulseSensors.ts is unchanged (git)", () => {
  const out = execFileSync("git", ["status", "--porcelain", "--", "supabase/functions/_shared/brainPulseSensors.ts"], { cwd: ROOT, encoding: "utf8" });
  return out.trim() === "";
});

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
