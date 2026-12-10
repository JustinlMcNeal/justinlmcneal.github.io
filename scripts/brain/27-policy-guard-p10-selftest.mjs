#!/usr/bin/env node
// KK Brain policy guard -- policy_ingest mode self-test (brain/27-policy-guard phase 10).
// Run: node scripts/brain/27-policy-guard-p10-selftest.mjs
// Imports the pure module _shared/brainPolicy.ts (Node 24 type stripping) and reads (never imports)
// brain-ebay-pulse/index.ts source. No network, no DB, never invokes the mode.

import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const FN = join(ROOT, "supabase", "functions");
const POLICY = join(FN, "_shared", "brainPolicy.ts");
const strip = (t) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const read = (p) => readFileSync(p, "utf8").replace(/\r\n/g, "\n");
const PULSE = strip(read(join(FN, "brain-ebay-pulse", "index.ts")));
const POL = strip(read(POLICY));
const INGEST = read(join(ROOT, "docs", "plans", "brain", "27-policy-guard", "INGEST.md"));
const P = await import(pathToFileURL(POLICY).href);

let failed = 0, passed = 0;
async function check(name, fn) {
  try { const r = await fn(); if (r === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
const DATE = "2026-12-10";
const rd = (key, ok, summary, error = null, http = ok ? 200 : 403) => ({ key, path: "/x", http, ok, error, summary });

// ---- INGEST.md line drives the branch
const lines = INGEST.split("\n").filter((l) => /^(TOKEN_HELPER: \S+|NO_TOKEN_HELPER)\s*$/.test(l.trim()));
await check("INGEST.md has exactly one token line", () => lines.length === 1);
await check("module token line matches INGEST.md", () =>
  (lines[0].trim().startsWith("TOKEN_HELPER:") ? "TOKEN_HELPER" : "NO_TOKEN_HELPER") === P.POLICY_INGEST_TOKEN_LINE);
await check("TOKEN_HELPER path exists", () => !lines[0].startsWith("TOKEN_HELPER:") || existsSync(join(ROOT, lines[0].trim().slice(14).trim())));
await check("NO_TOKEN_HELPER status constant is ingest_not_configured", () => P.POLICY_INGEST_NOT_CONFIGURED === "ingest_not_configured");

// ---- only the seller standards GET (Sell Compliance API decommissioned 2026-03-30)
await check("only seller_standards_profile is called, GET, no compliance path", () =>
  P.POLICY_INGEST_GETS.length === 1 && P.POLICY_INGEST_GETS.every((g) => g.method === "GET") &&
  P.POLICY_INGEST_GETS[0].path === "/sell/analytics/v1/seller_standards_profile");
await check("decommissioned compliance read is recorded as skipped, not a failure", () => {
  const c = P.complianceDecommissionedRead();
  const onlySkipped = P.buildPolicyIngestRows([c, rd("seller_standards_profile", true, { profiles: [], below_standard: false })], DATE);
  return c.skipped === true && c.error === "decommissioned_2026_03_30" && c.http === null &&
    onlySkipped.bell.severity === "info" && !/: read failed/.test(onlySkipped.bell.title) &&
    onlySkipped.decision.policy_flags.failed_reads.length === 0 &&
    onlySkipped.decision.policy_flags.compliance_api === "decommissioned_2026_03_30" &&
    /Seller Hub > Performance/.test(onlySkipped.bell.detail);
});
await check("pulse records the skipped compliance read and fetches only POLICY_INGEST_GETS", () =>
  /reads\.push\(complianceDecommissionedRead\(\)\);/.test(PULSE) && !/fetch\([^)]*compliance/.test(PULSE));
await check("endpoint list is frozen", () => Object.isFrozen(P.POLICY_INGEST_GETS));

// ---- pure summaries (counts only)
await check("violation summary counts by type", () => {
  const s = P.summarizeViolationSummary({ violationSummaries: [
    { complianceType: "ASPECTS_ADOPTION", marketplaceId: "EBAY_US", listingCount: 3 },
    { complianceType: "PRODUCT_ADOPTION", marketplaceId: "EBAY_US", listingCount: 2 }] });
  return s.total_listings === 5 && s.by_type.ASPECTS_ADOPTION === 3;
});
await check("empty / bad violation body => zero", () => P.summarizeViolationSummary(null).total_listings === 0 && P.summarizeViolationSummary({}).total_listings === 0);
await check("seller standards below_standard detected", () =>
  P.summarizeSellerStandards({ standardsProfiles: [{ program: "PROGRAM_US", cycle: { cycleType: "CURRENT" }, standardsLevel: "BELOW_STANDARD" }] }).below_standard === true &&
  P.summarizeSellerStandards({ standardsProfiles: [{ program: "PROGRAM_US", standardsLevel: "TOP_RATED" }] }).below_standard === false);
await check("scope error is a recorded label", () => /scope_or_access/.test(P.ingestErrorLabel(403, { errors: [{ errorId: 1100, message: "Access denied" }] })));

// ---- one decision + one bell
const clean = P.buildPolicyIngestRows([rd("listing_violation_summary", true, { total_listings: 0, by_type: {} }), rd("seller_standards_profile", true, { profiles: [], below_standard: false })], DATE);
const flagged = P.buildPolicyIngestRows([rd("listing_violation_summary", true, { total_listings: 4, by_type: { X: 4 } }), rd("seller_standards_profile", false, {}, "http_403: scope_or_access")], DATE);
await check("one bell + one decision, lever policy, proposed, light", () => [clean, flagged].every((r) =>
  r.bell.theme === "policy_warning" && r.decision.lever === "policy" && r.decision.status === "proposed" &&
  r.decision.usage_class === "light" && r.bell.dedupe_key === r.decision.dedupe_key && r.bell.dedupe_key === DATE + ":policy-ingest"));
await check("flagged => action bell; clean => info bell", () => flagged.bell.severity === "action" && clean.bell.severity === "info");
await check("scope error recorded, not dropped", () => flagged.decision.policy_flags.failed_reads.join(",") === "seller_standards_profile");
await check("rows never mention acts_enabled", () => !/acts_enabled/.test(JSON.stringify([clean, flagged])));
await check("brainPolicy.ts stays pure (no imports, no Deno, no node:, no fetch)", () =>
  !/^\s*import\s/m.test(POL) && !/Deno\.|node:|https:\/\/|fetch\(/.test(POL));

// ---- pulse source
await check("mode union includes policy_ingest and keeps every existing mode", () => {
  const m = PULSE.match(/type Mode = ([^;]+);/);
  return m && /"policy_ingest"/.test(m[1]) &&
    ["preview", "send", "store", "score", "evaluate", "heartbeat", "chat", "support", "restock", "profit_drift"].every((x) => m[1].includes('"' + x + '"'));
});
await check("body parser maps policy_ingest", () => /body\?\.mode === "policy_ingest"\s*\?\s*"policy_ingest"/.test(PULSE));
const branchAt = PULSE.indexOf('if (mode === "policy_ingest") {');
const sensorsAt = PULSE.indexOf("await runAllSensors(service)");
await check("policy_ingest branch returns before runAllSensors", () =>
  branchAt > 0 && sensorsAt > branchAt && /return json\(res\.body, res\.http\);/.test(PULSE.slice(branchAt, branchAt + 200)));
const fAt = PULSE.indexOf("async function runPolicyIngest(");
const FNSRC = fAt > 0 ? PULSE.slice(fAt, PULSE.indexOf("Deno.serve(", fAt)) : "";
await check("ingest fn: NO_TOKEN_HELPER returns ingest_not_configured with written 0 before any token/fetch", () => {
  const nt = FNSRC.indexOf('POLICY_INGEST_TOKEN_LINE !== "TOKEN_HELPER"');
  const tk = FNSRC.indexOf("getAccessToken(service)");
  return nt > 0 && tk > nt && /POLICY_INGEST_NOT_CONFIGURED[^}]*written: 0/.test(FNSRC.slice(nt, tk));
});
await check("ingest fn: fetch only over POLICY_INGEST_GETS with method GET", () => {
  const fetches = FNSRC.match(/fetch\(/g) || [];
  return fetches.length === 1 && /for \(const g of POLICY_INGEST_GETS\)/.test(FNSRC) &&
    /fetch\(EBAY_API \+ g\.path, \{\s*method: "GET"/.test(FNSRC) && !/method:\s*"(POST|PUT|DELETE|PATCH)"/.test(FNSRC);
});
await check("ingest fn: no eBay write path / no hard-coded endpoint", () =>
  !/\/sell\/(inventory|marketing|fulfillment|account)|bulk_|withdraw|publish|\/end|api\.ebay\.com/i.test(FNSRC));
await check("ingest fn: dry_run returns written 0 before any write", () => {
  const d = FNSRC.indexOf("if (opts.dryRun)"), w = FNSRC.indexOf("writePulsePolicyWarning(");
  return d > 0 && w > d && /written: 0/.test(FNSRC.slice(d, w));
});
await check("ingest fn: one writer call (decision first, then bell)", () =>
  (FNSRC.match(/writePulsePolicyWarning\(/g) || []).length === 1 && /buildPolicyIngestRows\(reads, etDate\)/.test(FNSRC));
await check("ingest fn never assigns acts_enabled, transitions, or deletes", () =>
  !/acts_enabled|transitionDecision|\.delete\(|\.insert\(|\.update\(/.test(FNSRC));
await check("no ebay-compliance-check function", () => !existsSync(join(FN, "ebay-compliance-check")));
await check("no node: imports in pulse or policy", () => !/from\s+["']node:/.test(PULSE) && !/from\s+["']node:/.test(POL));

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
