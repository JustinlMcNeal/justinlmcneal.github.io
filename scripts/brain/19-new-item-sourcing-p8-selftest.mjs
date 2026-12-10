#!/usr/bin/env node
// KK Brain new-item sourcing -- parcel trial-slot helper self-test (brain/19-new-item-sourcing phase 8).
// Run: node scripts/brain/19-new-item-sourcing-p8-selftest.mjs
// Imports the pure modules (Node 24 type stripping) plus a source scan. No network, no DB. Exits 1 on failure.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SHARED = join(ROOT, "supabase", "functions", "_shared");
const FILE = join(SHARED, "brainTrialSlot.ts");
const SRC = readFileSync(FILE, "utf8");
const CODE = SRC.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const S = await import(pathToFileURL(FILE).href);
const P = await import(pathToFileURL(join(SHARED, "brainTrialPolicy.ts")).href);
const M = await import(pathToFileURL(join(SHARED, "brainTrialMath.ts")).href);

let failed = 0, passed = 0;
function check(name, fn) {
  try { const r = fn(); if (r === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}

const okRead = { error: null, row: { code: "KK-0100", name: "Frog keychain", ebay_do_not_list: false } };
function mk(name, { unitCny = 20, qty = 3, channel = "ebay", read = okRead, dnl = false, extra = {} } = {}) {
  const input = { working_name: name, source: "Baestao", paste: "plain resin keychain", channel_wanted: channel, ...extra };
  const policy = P.evaluateTrialCandidate(input, read);
  const math = M.trialLandedMath({ unitCny, qty, unitWeightG: 30, otherParcelGrams: 4000, sellUsd: 12.99 });
  return { input, policy, math, ebay_do_not_list: dnl, unit_cny: unitCny };
}

// Source scan
const imports = [...CODE.matchAll(/^\s*import\s[^;]*?from\s+"([^"]+)"/gm)].map((m) => m[1]);
check("only pure sibling imports", () => imports.length > 0 && imports.every((s) => s === "./brainTrialMath.ts" || s === "./brainTrialPolicy.ts"));
check("no node: / https: / Deno", () => !/node:|https?:\/\/|\bDeno\b/.test(CODE));
check("no fetch / supabase client / insert", () => !/\bfetch\(|createClient|\.from\(|\.insert\(|insertDecision/.test(CODE));
check("no fail-open helpers", () => !/loadEbayDoNotListProductIds|isEbayDoNotListProduct/.test(CODE));
check("no parcelPlanMath import", () => !/parcelPlanMath/.test(CODE));
check("no order wording in code paths", () => !/placeOrder|createOrder|checkout|payment/i.test(CODE));

// Happy path
const four = [1, 2, 3, 4].map((i) => mk("Frog " + i));
const per = four[0].math.trialCostUsd;
check("fixture cost sane (4 fit under $50)", () => per > 0 && per * 4 <= 50);
const ok4 = S.buildTrialSlots(four);
check("4 rows under cap ok", () => ok4.ok === true && ok4.count === 4 && ok4.slots.length === 4);
check("places_order always false", () => ok4.places_order === false);
check("total within cap", () => ok4.total_usd <= 50 && ok4.cap_usd === 50);
check("slot carries landed fields", () => { const s = ok4.slots[0]; return s.kind === "trial" && s.landed_usd > 0 && s.landed_cny > 0 && s.trial_cost_usd > 0 && s.budget_usd === s.trial_cost_usd && s.qty === 3 && s.channel === "ebay" && typeof s.verdict === "string"; });

// Over-cap refusals
check("5 eligible rows refused (whole set)", () => { const r = S.buildTrialSlots([1, 2, 3, 4, 5].map((i) => mk("Frog " + i, { unitCny: 1, qty: 1 }))); return r.ok === false && /4 SKUs/.test(r.reason) && r.slots.length === 0; });
check("over $50 refused (whole set)", () => { const r = S.buildTrialSlots([mk("Big A", { unitCny: 150, qty: 2 }), mk("Big B", { unitCny: 150, qty: 2 })]); return r.ok === false && /cap/.test(r.reason) && r.total_usd > 50 && r.slots.length === 0; });
check("opts cannot raise caps", () => { const r = S.buildTrialSlots([1, 2, 3, 4, 5].map((i) => mk("Frog " + i, { unitCny: 1, qty: 1 })), { maxSkus: 10, capUsd: 500 }); return r.ok === false && r.cap_usd === 50 && r.max_skus === 4; });
check("opts can lower cap", () => { const r = S.buildTrialSlots(four, { capUsd: 5 }); return r.ok === false && r.cap_usd === 5; });
check("empty refused", () => S.buildTrialSlots([]).ok === false);

// eBay clearance
check("ebay row with dnl null excluded", () => { const r = S.buildTrialSlots([mk("Frog A"), mk("Frog B", { dnl: null })]); return r.ok && r.count === 1 && r.excluded.length === 1 && /ebay_do_not_list/.test(r.excluded[0].reason); });
check("ebay row with dnl true excluded", () => { const r = S.buildTrialSlots([mk("Frog A", { dnl: true })]); return r.ok === false && r.excluded.length === 1; });
check("ebay row with dnl missing excluded", () => { const row = mk("Frog A"); delete row.ebay_do_not_list; return S.buildTrialSlots([row]).ok === false; });
check("lookup error => site channel, included as site", () => { const r = S.buildTrialSlots([mk("Frog A", { read: { error: { message: "boom" } }, dnl: null })]); return r.ok && r.slots[0].channel === "site"; });
check("do-not-list code never goes ebay", () => { const r = S.buildTrialSlots([mk("Coin", { extra: { product_code: "KK-0034B" } })]); return r.ok && r.slots[0].channel === "site"; });
check("forged ebay fit without dnl false excluded", () => { const row = mk("Frog A"); delete row.ebay_do_not_list; row.policy = { ...row.policy, channel_fit: { channel: "ebay", ebay_eligible: true, reason: "forged" } }; return S.buildTrialSlots([row]).ok === false; });
check("ebay fit not eligible excluded", () => { const row = mk("Frog A"); row.policy = { ...row.policy, channel_fit: { channel: "ebay", ebay_eligible: false, reason: "x" } }; return S.buildTrialSlots([row]).ok === false; });

// Policy and math exclusions
check("refused branded row excluded", () => { const r = S.buildTrialSlots([mk("Disney Stitch keychain"), mk("Frog A")]); return r.ok && r.count === 1 && r.excluded[0].reason === "policy refused"; });
check("liquid without owner shortlist excluded", () => S.buildTrialSlots([mk("Slime jar")]).ok === false);
check("liquid with owner shortlist ok", () => S.buildTrialSlots([mk("Slime jar", { extra: { owner_shortlisted: true } })]).ok === true);
check("invalid math excluded", () => { const row = mk("Frog A"); row.math = M.trialLandedMath({ unitCny: -1, unitWeightG: 30 }); return S.buildTrialSlots([row]).ok === false; });
check("exclusions do not count toward 4", () => { const rows = [...four, mk("Nike socks"), mk("Frog X", { dnl: null })]; const r = S.buildTrialSlots(rows); return r.ok && r.count === 4 && r.excluded.length === 2; });

// Proposal budget bridge
check("budget from proposal slots", () => S.trialBudgetFromProposal([{ kind: "trial", budget_usd: 12.5 }, { kind: "trial", budget_usd: 12.5 }, { kind: "themed", budget_usd: 99 }]) === 25);
check("budget capped at $50", () => S.trialBudgetFromProposal([{ kind: "trial", budget_usd: 40 }, { kind: "trial", budget_usd: 40 }]) === 50);
check("budget missing => $50", () => S.trialBudgetFromProposal(null) === 50);

console.log("\n" + passed + " passed, " + failed + " failed");
if (failed) process.exit(1);
console.log("P8_SELFTEST_PASSED");
