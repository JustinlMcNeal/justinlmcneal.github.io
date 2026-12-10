#!/usr/bin/env node
// KK Brain policy guard -- fail-closed fixture (brain/27-policy-guard phase 14).
// Run: node scripts/brain/27-policy-guard-p14-selftest.mjs
// Imports the pure module _shared/brainPolicy.ts (Node 24 type stripping) with a fake Supabase client.
// Proves: a lookup error refuses; a block never assigns acts_enabled; a warn returns a propose string;
// the source never imports ebayDoNotList.ts. No network, no DB. Exits 1 on failure.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const FILE = join(ROOT, "supabase", "functions", "_shared", "brainPolicy.ts");
const RAW = readFileSync(FILE, "utf8");
const strip = (t) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const SRC = strip(RAW);

// Block any network during the run.
globalThis.fetch = () => { throw new Error("network blocked in p14 selftest"); };

const P = await import(pathToFileURL(FILE).href);

let failed = 0, passed = 0;
async function check(name, fn) {
  try { const r = await fn(); if (r === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}

// Fake client. cfg[table] = { data, error } | "throw". Records every write call.
function fakeSb(cfg) {
  const writes = [];
  const sb = {
    writes,
    from(table) {
      const res = cfg[table];
      const q = {
        select() { return q; }, eq() { return q; }, in() { return q; }, limit() { return q; },
        maybeSingle() { return run(); }, single() { return run(); },
        then(ok, bad) { return run().then(ok, bad); },
        update(v) { writes.push({ table, op: "update", v }); return q; },
        upsert(v) { writes.push({ table, op: "upsert", v }); return q; },
        insert(v) { writes.push({ table, op: "insert", v }); return q; },
        delete() { writes.push({ table, op: "delete" }); return q; },
      };
      function run() {
        if (res === "throw") return Promise.reject(new Error("boom"));
        return Promise.resolve(res ?? { data: null, error: null });
      }
      return q;
    },
    rpc(name, args) { writes.push({ table: "rpc:" + name, op: "rpc", v: args }); return Promise.resolve({ data: null, error: null }); },
  };
  return sb;
}

const okProduct = { data: { id: "p1", ebay_do_not_list: false }, error: null };
const blockRule = { id: "r-block", channel: "ebay", kind: "off_platform", severity: "block", pattern: "\\mvenmo\\M", source_url: null, note: "No off-platform payment" };
const warnRule = { id: "r-warn", channel: "any", kind: "claim", severity: "warn", pattern: "\\mcure\\M", source_url: null, note: "Health claim" };
const rules = (rows) => ({ data: rows, error: null });
const touchesActs = (w) => JSON.stringify(w ?? "").includes("acts_enabled");

// 1) Lookup errors refuse (fail closed).
await check("do-not-list lookup error refuses", async () => {
  const r = await P.checkBrainPolicy({ sb: fakeSb({ products: { data: null, error: { message: "db down" } }, brain_policy_rules: rules([]) }), channel: "ebay", productId: "p1" });
  return r.allowed === false && r.blocks.some((b) => b.rule_id === P.BUILTIN_DO_NOT_LIST_RULE) && typeof r.refusal === "string" && r.refusal.length > 0;
});
await check("do-not-list lookup throw refuses", async () => {
  const r = await P.checkBrainPolicy({ sb: fakeSb({ products: "throw", brain_policy_rules: rules([]) }), channel: "ebay", productId: "p1" });
  return r.allowed === false && r.blocks.some((b) => b.rule_id === P.BUILTIN_DO_NOT_LIST_RULE);
});
await check("rules table read error refuses", async () => {
  const r = await P.checkBrainPolicy({ sb: fakeSb({ products: okProduct, brain_policy_rules: { data: null, error: { message: "rls" } } }), channel: "ebay", productId: "p1" });
  return r.allowed === false && r.blocks.some((b) => b.rule_id === P.BUILTIN_RULES_READ_RULE);
});
await check("rules table read throw refuses", async () => {
  const r = await P.checkBrainPolicy({ sb: fakeSb({ products: okProduct, brain_policy_rules: "throw" }), channel: "site", productId: "p1" });
  return r.allowed === false && r.blocks.some((b) => b.rule_id === P.BUILTIN_RULES_READ_RULE);
});
await check("missing product row refuses", async () => {
  const r = await P.checkBrainPolicy({ sb: fakeSb({ products: { data: null, error: null }, brain_policy_rules: rules([]) }), channel: "ebay", productId: "p1" });
  return r.allowed === false;
});
await check("null ebay_do_not_list refuses", async () => {
  const r = await P.checkBrainPolicy({ sb: fakeSb({ products: { data: { id: "p1", ebay_do_not_list: null }, error: null }, brain_policy_rules: rules([]) }), channel: "ebay", productId: "p1" });
  return r.allowed === false;
});
await check("missing product id refuses on ebay", async () => {
  const r = await P.checkBrainPolicy({ sb: fakeSb({ brain_policy_rules: rules([]) }), channel: "ebay" });
  return r.allowed === false;
});
await check("exact false with zero rules passes (control)", async () => {
  const r = await P.checkBrainPolicy({ sb: fakeSb({ products: okProduct, brain_policy_rules: rules([]) }), channel: "ebay", productId: "p1" });
  return r.allowed === true && r.blocks.length === 0 && r.refusal === null;
});
await check("pulse filter: missing guard result fails closed (drops SKU)", () => {
  const plan = P.planPulsePolicyFilter([{ dedupe_key: "k1", theme: "price_drop", sku: "SKU1" }], new Map(), "2026-12-10");
  return plan.kept.length === 0 && plan.dropped.length === 1;
});

// 2) A block does not assign acts_enabled.
await check("block refuses but writes nothing (no acts_enabled)", async () => {
  const sb = fakeSb({ products: okProduct, brain_policy_rules: rules([blockRule]) });
  const r = await P.checkBrainPolicy({ sb, channel: "ebay", productId: "p1", text: "pay me on venmo please" });
  return r.allowed === false && r.blocks.some((b) => b.rule_id === "r-block") && sb.writes.length === 0 && !("acts_enabled" in r);
});
await check("do-not-list true block writes nothing", async () => {
  const sb = fakeSb({ products: { data: { id: "p1", ebay_do_not_list: true }, error: null }, brain_policy_rules: rules([]) });
  const r = await P.checkBrainPolicy({ sb, channel: "ebay", productId: "p1" });
  return r.allowed === false && sb.writes.length === 0;
});
await check("block result object has no acts_enabled key", async () => {
  const r = await P.checkBrainPolicy({ sb: fakeSb({ products: okProduct, brain_policy_rules: rules([blockRule]) }), channel: "ebay", productId: "p1", text: "venmo" });
  return !touchesActs(r);
});
await check("exemption/merge/pulse plan rows never carry acts_enabled", async () => {
  const r = await P.checkBrainPolicy({ sb: fakeSb({ products: okProduct, brain_policy_rules: rules([blockRule, warnRule]) }), channel: "ebay", productId: "p1", text: "venmo cure" });
  const ex = P.applyPolicyExemption(r, "ebay_qty_lower");
  const merged = P.mergePolicyResults([P.applyPolicyExemption(r, "ebay_relist")]);
  const warnRows = P.buildPolicyWarnRows({ mode: "confirm", actType: "ebay_relist", channel: "ebay", productIds: ["p1"], sku: "S1", warns: r.warns, etDate: "2026-12-10" });
  const pulse = P.planPulsePolicyFilter([{ dedupe_key: "k", theme: "price_drop", sku: "S1" }], new Map([[P.pulsePolicyKey("ebay", "S1"), r]]), "2026-12-10");
  return ex.allowed === true && merged.allowed === false && ![ex, merged, warnRows, pulse].some(touchesActs);
});
await check("source never assigns acts_enabled", () => !/acts_enabled\s*[:=]/.test(SRC) && !/["']acts_enabled["']/.test(SRC));

// 3) A warn returns a propose string.
await check("warn allows and returns a propose string", async () => {
  const r = await P.checkBrainPolicy({ sb: fakeSb({ products: okProduct, brain_policy_rules: rules([warnRule]) }), channel: "ebay", productId: "p1", text: "this will cure boredom" });
  const w = r.warns.find((x) => x.rule_id === "r-warn");
  return r.allowed === true && r.blocks.length === 0 && !!w && typeof w.propose === "string" && w.propose.length > 0 && w.severity === "warn";
});
await check("warn on site channel (no do-not-list lookup) has propose", async () => {
  const r = await P.checkBrainPolicy({ sb: fakeSb({ brain_policy_rules: rules([warnRule]) }), channel: "site", text: "cure" });
  return r.allowed === true && r.warns.length === 1 && r.warns[0].propose.length > 0;
});
await check("exempt act demotes lookup-error block to warn with propose", async () => {
  const r = await P.checkBrainPolicy({ sb: fakeSb({ products: "throw", brain_policy_rules: rules([]) }), channel: "ebay", productId: "p1" });
  const ex = P.applyPolicyExemption(r, "ebay_qty_undo");
  return r.allowed === false && ex.allowed === true && ex.warns.length >= 1 && ex.warns.every((w) => typeof w.propose === "string" && w.propose.length > 0);
});

// 4) Source purity: no ebayDoNotList.ts import, no Deno, no URL/node: imports, no fetch.
await check("source does not import ebayDoNotList", () => !/ebayDoNotList/.test(SRC) && !/ebayDoNotList/.test(RAW.replace(/^\s*\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "")));
await check("source does not import siteBackorderGuard", () => !/siteBackorderGuard/.test(SRC));
await check("source has no import statements", () => !/^\s*import\s/m.test(SRC) && !/\bimport\s*\(/.test(SRC) && !/\brequire\s*\(/.test(SRC));
await check("source has no Deno, node:, URL imports or fetch", () => !/\bDeno\./.test(SRC) && !/["']node:/.test(SRC) && !/from\s+["']https?:/.test(SRC) && !/\bfetch\s*\(/.test(SRC));

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
