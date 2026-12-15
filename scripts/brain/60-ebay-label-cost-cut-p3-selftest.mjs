#!/usr/bin/env node
// KK Brain plan 60 phase 3 -- weight backfill + pulse label_cost mode source-scan self-test.
// Run: node scripts/brain/60-ebay-label-cost-cut-p3-selftest.mjs
// Pure: imports _shared/brainLabelCost.ts with a fake client; reads files as text. No network, no DB.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const FN = join(ROOT, "supabase", "functions");
const rd = (p) => readFileSync(p, "utf8").replace(/\r\n/g, "\n");
const M = await import(pathToFileURL(join(FN, "_shared", "brainLabelCost.ts")).href);
const MOD = rd(join(FN, "_shared", "brainLabelCost.ts"));
const IDX = rd(join(FN, "brain-ebay-pulse", "index.ts"));
const BF = rd(join(ROOT, "supabase", "migrations", "20270245b_fulfillment_weight_backfill.sql"));
const SQL = BF.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
const MODCODE = MOD.split("\n").filter((l) => !l.trim().startsWith("//")).join("\n");

let failed = 0, passed = 0;
const pending = [];
function check(name, fn) {
  try { const r = fn(); if (r && typeof r.then === "function") { pending.push(r.then((v) => { if (v === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }).catch((e) => { failed++; console.log("FAIL " + name + " -- " + (e && e.message)); })); return; }
    if (r === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + " -- " + (e && e.message)); }
}

// --- backfill SQL
check("backfill updates fulfillment_shipments.package_weight_g_final", () => /UPDATE\s+public\.fulfillment_shipments/i.test(SQL) && /SET\s+package_weight_g_final\s*=/i.test(SQL));
check("backfill only where null (never overwrite)", () => /package_weight_g_final\s+IS\s+NULL/i.test(SQL) && !/package_weight_g_final\s+IS\s+NOT\s+NULL/i.test(SQL));
check("backfill source is products.weight_g", () => /p\.weight_g/.test(SQL) && /public\.products/i.test(SQL));
check("backfill skips partial-weight orders", () => /n_weighted\s*=\s*w\.n_lines/.test(SQL));
check("backfill has no DELETE / DROP / INSERT / other tables written", () => !/\b(DELETE|DROP|INSERT|TRUNCATE|ALTER)\b/i.test(SQL) && (SQL.match(/\bUPDATE\b/gi) || []).length === 1);

// --- index wiring
const iMode = IDX.indexOf('if (mode === "label_cost")');
const iScore = IDX.indexOf('if (mode === "score")');
const iSensors = IDX.indexOf("items = await runAllSensors(service)");
check("Mode type has label_cost", () => /type Mode = [^\n]*"label_cost"/.test(IDX));
check("mode chain parses label_cost", () => /body\?\.mode === "label_cost"\s*\n\s*\? "label_cost"/.test(IDX));
check("imports runLabelCost from _shared/brainLabelCost.ts", () => /import \{[^}]*runLabelCost[^}]*\} from "\.\.\/_shared\/brainLabelCost\.ts"/.test(IDX));
check("label_cost dispatches before score and runAllSensors", () => iMode > 0 && iMode < iScore && iMode < iSensors);
const block = IDX.slice(iMode, IDX.indexOf("\n  }\n", iMode));
check("handler passes dryRun + insertDecision, no bell / listing / label", () => /runLabelCost\(service, \{ dryRun, insertDecision \}\)/.test(block) && !/brain_notifications|ebay-manage-listing|transactions/.test(block));
check("other plan pulse modes intact", () => ["traffic_import", "review_quality", "price_offer_optimize", "listing_text_optimize", "season_scan", "qty_raise_scan", "score", "evaluate"].every((m) => IDX.includes('if (mode === "' + m + '")')));

// --- module purity / locks
check("module never inserts bells, buys labels or writes listings", () => !/brain_notifications|ebay-manage-listing|fetch\(|\/transactions|shippo/i.test(MODCODE));
check("module only reads the view", () => (MODCODE.match(/\.from\(/g) || []).length === 1 && /\.from\(LABEL_COST_VIEW\)\.select/.test(MODCODE) && !/\.(insert|upsert|update|delete)\(/.test(MODCODE));
check("cap is 10", () => M.LABEL_PICK_MAX_PER_RUN === 10);

const row = (sku, o = {}) => ({ sku, product_weight_g: 38, item_price_cents: 899, avg_label_cents: 552, labels_paid: 3, label_spend_cents: 1656, net_profit_cents: 400, light_tier: true, blocked: false, blocked_reason: null, saving_total_cents: 0, ...o });
check("likely flat unconfirmed -> needs_check proposal", () => { const r = M.selectLabelProposals([row("KK-0019")]); return r.proposals.length === 1 && r.proposals[0].pick.verdict === "needs_check"; });
check("confirmed flat -> switch to envelope", () => { const r = M.selectLabelProposals([row("KK-0018")], ["KK-0018"]); return r.proposals[0].pick.verdict === "switch" && r.proposals[0].pick.service === "eBay Standard Envelope"; });
check("blocked / frozen / null weight never proposed", () => { const r = M.selectLabelProposals([row("KK-0025", { blocked: true, blocked_reason: "do_not_list" }), row("KK-0067", { blocked: true, blocked_reason: "frozen_coin" }), row("KK-0067"), row("KK-0018", { product_weight_g: null })], ["KK-0067", "KK-0018"]); return r.proposals.length === 0; });
check("210 g keeps Ground Advantage (no proposal)", () => M.selectLabelProposals([row("KK-0018", { product_weight_g: 210 })], ["KK-0018"]).proposals.length === 0);
check("dedupe per SKU (underscore variant)", () => { const r = M.selectLabelProposals([row("KK-0018"), row("kk_0018")], ["KK-0018"]); return r.proposals.length === 1 && r.skipped.some((s) => s.reason === "duplicate_sku"); });
check("cap 10 per run", () => { const many = Array.from({ length: 14 }, (_, i) => row("KK-9" + String(i).padStart(3, "0"))); const r = M.selectLabelProposals(many, many.map((x) => x.sku)); return r.proposals.length === 10 && r.skipped.filter((s) => s.reason === "cap").length === 4; });
check("decision row is propose-only shipping lever, keyed per SKU", () => { const d = M.buildLabelPickDecision(M.selectLabelProposals([row("KK-0018")], ["KK-0018"]).proposals[0]); return d.status === "proposed" && d.lever === "shipping" && d.dedupe_key === "label_service_pick:KK-0018" && d.policy_flags.buys_label === false && d.policy_flags.listing_write === false; });

const fake = (data, error = null) => ({ from: (t) => ({ select: () => Promise.resolve(t === "v_brain_label_cost" ? { data, error } : { data: null, error: { message: "wrong table" } }) }) });
check("dry_run => zero writes, report returned", async () => { let calls = 0; const res = await M.runLabelCost(fake([row("KK-0018"), row("KK-0019")]), { dryRun: true, confirmedFlat: ["KK-0018"], insertDecision: async () => { calls++; return { id: "x", created: true }; } }); return calls === 0 && res.http === 200 && res.body.written === 0 && res.body.proposed.length === 2 && res.body.report.skus === 2; });
check("non-dry inserts decisions only (<= cap)", async () => { const rows = []; const res = await M.runLabelCost(fake(Array.from({ length: 12 }, (_, i) => row("KK-8" + String(i).padStart(3, "0")))), { dryRun: false, confirmedFlat: Array.from({ length: 12 }, (_, i) => "KK-8" + String(i).padStart(3, "0")), insertDecision: async (_sb, d) => { rows.push(d); return { id: "id" + rows.length, created: true }; } }); return rows.length === 10 && res.body.written === 10 && rows.every((d) => d.status === "proposed"); });
check("view error => ok false, zero writes", async () => { let calls = 0; const res = await M.runLabelCost(fake(null, { message: "boom" }), { dryRun: false, insertDecision: async () => { calls++; return { id: "x", created: true }; } }); return res.http === 500 && res.body.ok === false && calls === 0; });

await Promise.all(pending);
console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
