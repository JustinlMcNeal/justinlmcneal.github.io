#!/usr/bin/env node
// KK Brain policy guard -- guard module self-test (brain/27-policy-guard phase 5).
// Run: node scripts/brain/27-policy-guard-p5-selftest.mjs
// Imports the pure module _shared/brainPolicy.ts (Node 24 type stripping) with a fake Supabase client.
// No network, no DB. Exits 1 on failure.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const FILE = join(ROOT, "supabase", "functions", "_shared", "brainPolicy.ts");
const strip = (t) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const SRC = strip(readFileSync(FILE, "utf8"));
const P = await import(pathToFileURL(FILE).href);

let failed = 0, passed = 0;
async function check(name, fn) {
  try { const r = await fn(); if (r === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}

// Fake client: tables = { products: {data,error} | throws, brain_policy_rules: {data,error} }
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
const rules = [
  { id: "r1", channel: "any", kind: "off_platform", severity: "block", pattern: "\\m(whats\\s?app|telegram)\\M" },
  { id: "r2", channel: "any", kind: "prohibited_claim", severity: "warn", pattern: "\\mguaranteed\\s+authentic\\M" },
  { id: "r3", channel: "site", kind: "category_liquids", severity: "warn", pattern: "\\mperfumes?\\M" },
  { id: "r4", channel: "ebay", kind: "category_liquids", severity: "block", pattern: "\\mperfumes?\\M" },
];

// Source locks
await check("exports checkBrainPolicy", () => typeof P.checkBrainPolicy === "function");
await check("no imports at all", () => !/^\s*import\s/m.test(SRC));
await check("no node: / https: / Deno / fetch", () => !/node:|https?:\/\/|\bDeno\b|\bfetch\(/.test(SRC));
await check("does not reference ebayDoNotList helpers or siteBackorderGuard", () => !/ebayDoNotList|loadEbayDoNotListProductIds|isEbayDoNotListProductCode|siteBackorderGuard/.test(SRC));
await check("never assigns acts_enabled", () => !/acts_enabled/.test(SRC));
await check("no hard-coded seed patterns", () => !/whats|telegram|perfume|lithium|venmo/i.test(SRC));
await check("reads brain_policy_rules enabled + products.ebay_do_not_list", () => /brain_policy_rules/.test(SRC) && /ebay_do_not_list/.test(SRC) && /"enabled", true/.test(SRC));

const run = (cfg, extra = {}) => P.checkBrainPolicy({ sb: fakeSb(cfg), channel: "ebay", productId: "p1", ...extra });
const shape = (r) => typeof r.allowed === "boolean" && Array.isArray(r.blocks) && Array.isArray(r.warns) && "refusal" in r;

// Do-not-list column
await check("exact false + zero rules passes", async () => { const r = await run({ products: ok({ id: "p1", ebay_do_not_list: false }), brain_policy_rules: ok([]) }); return shape(r) && r.allowed && r.refusal === null && r.blocks.length === 0; });
await check("true refuses", async () => { const r = await run({ products: ok({ id: "p1", ebay_do_not_list: true }), brain_policy_rules: ok([]) }); return !r.allowed && r.blocks[0].rule_id === P.BUILTIN_DO_NOT_LIST_RULE && typeof r.refusal === "string"; });
await check("null refuses", async () => !(await run({ products: ok({ id: "p1", ebay_do_not_list: null }), brain_policy_rules: ok([]) })).allowed);
await check("missing row refuses", async () => !(await run({ products: ok(null), brain_policy_rules: ok([]) })).allowed);
await check("lookup error refuses", async () => !(await run({ products: err, brain_policy_rules: ok([]) })).allowed);
await check("lookup throw refuses", async () => !(await run({ products: "throw", brain_policy_rules: ok([]) })).allowed);
await check("missing productId refuses on ebay", async () => !(await run({ products: ok(null), brain_policy_rules: ok([]) }, { productId: null })).allowed);
await check("zero rule rows still runs the column check", async () => !(await run({ products: ok({ id: "p1", ebay_do_not_list: true }), brain_policy_rules: ok([]) })).allowed);

// Rules table
await check("rules read error refuses", async () => { const r = await run({ products: ok({ id: "p1", ebay_do_not_list: false }), brain_policy_rules: err }); return !r.allowed && r.blocks.some((b) => b.rule_id === P.BUILTIN_RULES_READ_RULE); });
await check("rules read throw refuses", async () => !(await run({ products: ok({ id: "p1", ebay_do_not_list: false }), brain_policy_rules: "throw" })).allowed);
const good = { products: ok({ id: "p1", ebay_do_not_list: false }), brain_policy_rules: ok(rules) };
await check("block rule refuses with rule id + propose", async () => { const r = await run(good, { text: "Message me on WhatsApp" }); return !r.allowed && r.blocks.length === 1 && r.blocks[0].rule_id === "r1" && /WhatsApp/.test(r.blocks[0].propose); });
await check("warn rule allows with propose string", async () => { const r = await run(good, { text: "Guaranteed authentic coin" }); return r.allowed && r.warns.length === 1 && r.warns[0].rule_id === "r2" && r.warns[0].propose.length > 0 && r.refusal === null; });
await check("PG \\m\\M word bounds: no partial match", async () => (await run(good, { text: "whatsappening" })).allowed && (await run(good, { text: "whatsappening" })).blocks.length === 0);
await check("channel scoping: ebay liquids block", async () => !(await run(good, { text: "mini perfume" })).allowed);
await check("channel scoping: site liquids warn only, no do-not-list gate", async () => { const r = await P.checkBrainPolicy({ sb: fakeSb({ products: err, brain_policy_rules: ok(rules) }), channel: "site", productId: "p1", text: "mini perfume" }); return r.allowed && r.warns.some((w) => w.rule_id === "r3") && !r.blocks.length; });
await check("no text: rules skipped, column still checked", async () => { const r = await run(good); return r.allowed && !r.warns.length; });
await check("invalid pattern becomes a warn, not a crash", async () => { const r = await run({ products: ok({ id: "p1", ebay_do_not_list: false }), brain_policy_rules: ok([{ id: "bad", channel: "any", kind: "x", severity: "block", pattern: "(" }]) }, { text: "hi" }); return r.allowed && r.warns[0].rule_id === "bad"; });
await check("result has no global freeze flag", async () => { const r = await run(good, { text: "WhatsApp" }); return Object.keys(r).sort().join(",") === "allowed,blocks,refusal,warns"; });

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
