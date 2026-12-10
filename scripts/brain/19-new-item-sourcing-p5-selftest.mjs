#!/usr/bin/env node
// KK Brain new-item sourcing -- hard-no and channel-fit self-test (brain/19-new-item-sourcing phase 5).
// Run: node scripts/brain/19-new-item-sourcing-p5-selftest.mjs
// Imports the pure module (Node 24 type stripping) plus a source scan. No network, no DB. Exits 1 on failure.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const FILE = join(ROOT, "supabase", "functions", "_shared", "brainTrialPolicy.ts");
const SRC = readFileSync(FILE, "utf8");
const CODE = SRC.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const P = await import(pathToFileURL(FILE).href);

let failed = 0, passed = 0;
function check(name, fn) {
  try { const r = fn(); if (r === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
const clean = { working_name: "Ceramic frog keychain", paste: "plain resin keychain", channel_wanted: "ebay", estimated_cost_usd: 8 };
const okRead = { error: null, row: { code: "KK-0100", name: "Frog keychain", ebay_do_not_list: false } };

// Source scan
check("no import statements at all (pure)", () => !/^\s*import\s/m.test(CODE) && !/\bimport\(/.test(CODE));
check("no node: / https: / Deno", () => !/node:|https?:\/\/|\bDeno\b/.test(CODE));
check("no fail-open helpers referenced", () => !/loadEbayDoNotListProductIds|isEbayDoNotListProduct(Code)?|ebayDoNotList/.test(CODE));
check("no fetch / supabase client", () => !/\bfetch\(|createClient|\.from\(/.test(CODE));
check("caps are 4 SKUs and $50", () => P.TRIAL_MAX_SKUS === 4 && P.TRIAL_CAP_USD === 50);
check("doc codes present", () => ["KK-0025","KK-0033","KK-0034","KK-0034B","KK-0054"].every((c) => P.DO_NOT_LIST_CODES.includes(c)));

// Channel fit (fail closed)
check("clean + direct read false => ebay", () => P.channelFit(clean, okRead).channel === "ebay");
check("null flag => site", () => P.channelFit(clean, { error: null, row: { code: "KK-0100", ebay_do_not_list: null } }).channel === "site");
check("missing flag => site", () => P.channelFit(clean, { error: null, row: { code: "KK-0100" } }).channel === "site");
check("flag true => site", () => P.channelFit(clean, { error: null, row: { code: "KK-0100", ebay_do_not_list: true } }).channel === "site");
check("lookup error => site", () => P.channelFit(clean, { error: { message: "boom" }, row: { ebay_do_not_list: false } }).channel === "site");
check("missing row => site", () => P.channelFit(clean, { error: null, row: null }).channel === "site");
check("no read => site", () => P.channelFit(clean, undefined).channel === "site");
check("empty id-set style read => site", () => P.channelFit(clean, {}).channel === "site");
check("do-not-list code on input => site", () => P.channelFit({ ...clean, product_code: "kk-0034b" }, okRead).channel === "site");
check("do-not-list code on row => site even if flag false", () => P.channelFit(clean, { error: null, row: { code: "KK-0025", ebay_do_not_list: false } }).channel === "site");
check("do-not-list name => site", () => P.channelFit({ ...clean, working_name: "Heads I Get Tails coin gold" }, okRead).channel === "site");
check("do-not-list name on row => site", () => P.channelFit(clean, { error: null, row: { name: "Trader Joe's Mini bag", ebay_do_not_list: false } }).channel === "site");
check("site requested => site", () => P.channelFit({ ...clean, channel_wanted: "site" }, okRead).channel === "site");

// Hard nos
check("clean candidate proposed + auto ok", () => { const r = P.evaluateTrialCandidate(clean, okRead); return r.status === "proposed" && r.auto_shortlist_ok && r.channel_fit.channel === "ebay"; });
check("branded refused", () => { const r = P.evaluateTrialCandidate({ ...clean, working_name: "Disney Stitch keychain" }, okRead); return r.refused && r.status === "refused" && r.hard_no_flags.includes("branded_ip"); });
check("branded allowed only with clear allowance", () => { const r = P.evaluateTrialCandidate({ ...clean, working_name: "Licensed Sanrio pin", paste: "Authorized reseller; eBay clearly allows this listing." }, okRead); return !r.refused && r.hard_no_flags.includes("branded_ip_allowed"); });
check("liquid flagged, proposed, not auto", () => { const r = P.evaluateTrialCandidate({ ...clean, working_name: "Mini perfume oil" }, okRead); return r.status === "proposed" && r.hard_no_flags.includes("liquid") && !r.auto_shortlist_ok; });
check("electronic flagged, proposed, not auto", () => { const r = P.evaluateTrialCandidate({ ...clean, working_name: "LED night light USB" }, okRead); return r.status === "proposed" && r.hard_no_flags.includes("electronic") && !r.auto_shortlist_ok; });
check("ebay wanted but null => site + flag", () => { const r = P.evaluateTrialCandidate(clean, { error: null, row: { ebay_do_not_list: null } }); return r.channel_fit.channel === "site" && r.hard_no_flags.includes("ebay_blocked_site_only"); });

// Shortlist
const row = (inp, read = okRead) => ({ input: inp, policy: P.evaluateTrialCandidate(inp, read) });
check("4 SKUs at $50 ok", () => P.shortlistTrial([1,2,3,4].map((i) => row({ ...clean, working_name: "Frog " + i, estimated_cost_usd: 12.5 }))).ok === true);
check("5 SKUs refused", () => P.shortlistTrial([1,2,3,4,5].map((i) => row({ ...clean, working_name: "Frog " + i, estimated_cost_usd: 1 }))).ok === false);
check("over $50 refused", () => P.shortlistTrial([row({ ...clean, estimated_cost_usd: 30 }), row({ ...clean, estimated_cost_usd: 20.01 })]).ok === false);
check("opts cannot raise caps", () => P.shortlistTrial([1,2,3,4,5].map(() => row({ ...clean, estimated_cost_usd: 1 })), { maxSkus: 10, capUsd: 500 }).ok === false);
check("missing cost refused", () => P.shortlistTrial([row({ ...clean, estimated_cost_usd: null })]).ok === false);
check("empty refused", () => P.shortlistTrial([]).ok === false);
check("refused row refused", () => P.shortlistTrial([row({ ...clean, working_name: "Nike socks" })]).ok === false);
check("flagged liquid not auto-shortlisted", () => P.shortlistTrial([row({ ...clean, working_name: "Slime jar" })]).ok === false);
check("flagged liquid ok only with owner shortlist", () => P.shortlistTrial([row({ ...clean, working_name: "Slime jar", owner_shortlisted: true })]).ok === true);

console.log("\n" + passed + " passed, " + failed + " failed");
if (failed) process.exit(1);
console.log("P5_SELFTEST_PASSED");
