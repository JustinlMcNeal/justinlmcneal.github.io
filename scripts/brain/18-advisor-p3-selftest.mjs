#!/usr/bin/env node
// KK Brain Advisor -- input gather self-test (brain/18-advisor phase 3).
// Run: node scripts/brain/18-advisor-p3-selftest.mjs  (Node 24 runs the .ts module directly)
// Imports pure brainAdvisorInputs.ts with a fake reader. No network, no DB, no secrets. Exits 1 on failure.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SH = join(ROOT, "supabase", "functions", "_shared");
const SRC = readFileSync(join(SH, "brainAdvisorInputs.ts"), "utf8");
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\s\/\/.*$/gm, "");
const CODE = strip(SRC);
const A = await import("../../supabase/functions/_shared/brainAdvisorInputs.ts");

let failed = 0, passed = 0;
async function check(name, fn) {
  try { await fn(); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}

const NOW = new Date("2026-12-09T12:00:00Z");
const ok = (data) => Promise.resolve({ data, error: null });

function fakeReader(over = {}) {
  const calls = [];
  const base = {
    settings: () => (calls.push("settings"), ok({ id: 1, usage_week_pct: 40, usage_entered_at: "2026-12-08T00:00:00Z" })),
    decisionsSince: (s) => (calls.push("decisions:" + s), ok([
      { id: "d1", status: "acted", lever: "price", is_test: false },
      { id: "d2", status: "failed", lever: "relist", sku: "KK-1", status_note: "boom", is_test: false },
      { id: "d3", status: "proposed", lever: "price", is_test: true },
    ])),
    skuScores: () => (calls.push("scores"), ok([
      { sku: "KK-1", platform: "ebay", state: "hot", score: 80, delta_7d: 5 },
      { sku: "KK-2", platform: "overall", state: "cold", score: 20, delta_7d: -12 },
      { sku: "KK-3", platform: "ebay", score: 50, delta_7d: 0 },
      { sku: "KK-4", platform: "ebay", score: 50, delta_7d: null },
    ])),
    experimentsSince: (s) => (calls.push("experiments:" + s), ok([
      { id: "x1", outcome: "keep", closed_at: "2026-12-05T00:00:00Z", harm: false, is_test: false },
      { id: "x2", outcome: null, closed_at: null, harm: true, is_test: false },
      { id: "x3", outcome: "revert", closed_at: "2026-12-05T00:00:00Z", is_test: true },
    ])),
    ordersSince: (s) => (calls.push("orders:" + s), ok([
      { stripe_checkout_session_id: "cs_site_1", profit_cents: 3000 },
      { stripe_checkout_session_id: "ebay_api_1", profit_cents: 999 },
      { stripe_checkout_session_id: "ebay_api_2", profit_cents: 999 },
      { stripe_checkout_session_id: "ebay_api_3", profit_cents: 700 },
      { stripe_checkout_session_id: "amazon_1", profit_cents: 999 },
    ])),
    ebayFinance: (ids) => (calls.push("ebay:" + ids.join(",")), ok([
      { stripe_checkout_session_id: "ebay_api_1", finance_status: "complete", ebay_net_profit_cents: 4000 },
      { stripe_checkout_session_id: "ebay_api_2", finance_status: "estimated", ebay_net_profit_cents: null },
      { stripe_checkout_session_id: "ebay_api_3", finance_status: "pending_finances", ebay_net_profit_cents: null },
    ])),
    amazonFinance: (ids) => (calls.push("amazon:" + ids.join(",")), ok([
      { stripe_checkout_session_id: "amazon_1", finance_status: "partial", amazon_net_profit_cents: 2500 },
    ])),
  };
  return { reader: { ...base, ...over }, calls };
}

await check("pure: no Deno, no URL imports, no node: imports", () => {
  assert.ok(!/\bDeno\b/.test(CODE), "Deno used");
  assert.ok(!/from\s+["']https?:/.test(CODE), "URL import");
  assert.ok(!/from\s+["']node:/.test(CODE), "node: import");
  assert.ok(!/\bfetch\s*\(/.test(CODE), "network fetch");
  const imports = [...CODE.matchAll(/from\s+["']([^"']+)["']/g)].map((m) => m[1]).sort();
  assert.deepEqual(imports, ["./brainExperimentCore.ts", "./brainGovernorCore.ts"]);
});

await check("no model, no writes, no experiment, no 14/21 hardcode", () => {
  assert.ok(!/openai|anthropic|x\.ai|completions|GROK_API|OPENAI_API/i.test(CODE), "model reference");
  assert.ok(!/\.(insert|update|upsert|delete)\s*\(/.test(CODE), "write call");
  assert.ok(!/insertDecision|windowFor|loadEbayDoNotListProductIds/.test(CODE), "forbidden helper");
  assert.ok(!/\b(14|21)\b/.test(CODE), "hardcoded 14 or 21");
});

await check("phase 1 table + column names", () => {
  assert.deepEqual({ ...A.ADVISOR_TABLES }, {
    decisions: "brain_decisions", scores: "brain_sku_scores", experiments: "brain_experiments",
    settings: "brain_settings", orders: "v_order_summary_plus",
    ebayFinance: "v_ebay_order_profit", amazonFinance: "v_amazon_order_profit",
  });
  for (const c of ["status", "lever", "usage_class", "is_test"]) assert.ok(A.DECISION_COLUMNS.includes(c), c);
  for (const c of ["delta_7d", "state", "score"]) assert.ok(A.SCORE_COLUMNS.includes(c), c);
  for (const c of ["outcome", "closed_at", "harm", "is_test"]) assert.ok(A.EXPERIMENT_COLUMNS.includes(c), c);
  assert.ok(A.SETTINGS_COLUMNS.includes("usage_week_pct"));
  assert.deepEqual(A.ADVISOR_GATES.map((g) => g.cents), [10000, 15000, 20000]);
});

await check("happy path packet", async () => {
  const { reader, calls } = fakeReader();
  const p = await A.loadAdvisorInputs(reader, { now: NOW });
  assert.equal(p.usage.usage_week_pct, 40);
  assert.equal(p.usage.heavy_allowed, true);
  assert.equal(p.usage.skip_reason, null);
  assert.equal(p.decisions.total, 2, "is_test decision skipped");
  assert.equal(p.decisions.by_status.failed, 1);
  assert.equal(p.decisions.by_lever.price, 1);
  assert.equal(p.decisions.failed[0].id, "d2");
  assert.deepEqual(p.score_moves.map((m) => m.sku), ["KK-2", "KK-1"]);
  assert.equal(p.experiments.closed, 1, "is_test experiment skipped");
  assert.equal(p.experiments.by_outcome.keep, 1);
  assert.equal(p.experiments.open, 1);
  assert.equal(p.experiments.harm, 1);
  // 3000 site + 4000 eBay settled + 700 eBay pending_finances (view) + 2500 Amazon partial; eBay estimated = pending.
  assert.equal(p.profit.profit_cents, 10200);
  assert.equal(p.profit.orders_counted, 4);
  assert.equal(p.profit.orders_pending, 1);
  assert.deepEqual(p.profit.gates.map((g) => [g.key, g.cleared, g.gap_cents]), [
    ["grok_brain", true, 0], ["amazon_api", false, 4800], ["creative", false, 9800],
  ]);
  assert.equal(p.quiet_week, false);
  assert.ok(calls.includes("decisions:2026-12-02T12:00:00.000Z"), "7d lookback");
  assert.ok(calls.includes("orders:2026-11-09T12:00:00.000Z"), "30d profit window");
  assert.ok(calls.includes("ebay:ebay_api_1,ebay_api_2,ebay_api_3"));
});

await check("estimated_no_ad_fee counts as settled; estimated is null", () => {
  assert.equal(A.resolveOrderProfitCents({ stripe_checkout_session_id: "ebay_api_x", profit_cents: 1 },
    { finance_status: "estimated_no_ad_fee", ebay_net_profit_cents: 555 }), 555);
  assert.equal(A.resolveOrderProfitCents({ stripe_checkout_session_id: "ebay_api_x", profit_cents: 1 },
    { finance_status: "estimated", ebay_net_profit_cents: 555 }), null);
  assert.equal(A.resolveOrderProfitCents({ stripe_checkout_session_id: "ebay_api_x", profit_cents: 7 }, null), 7);
});

await check("usage skip: null and >= 70 (no throw, heavy off)", async () => {
  const a = await A.loadAdvisorInputs(fakeReader({ settings: () => ok({ id: 1, usage_week_pct: null }) }).reader, { now: NOW });
  assert.equal(a.usage.heavy_allowed, false);
  assert.equal(a.usage.skip_reason, "usage_week_pct_null");
  const b = await A.loadAdvisorInputs(fakeReader({ settings: () => ok({ id: 1, usage_week_pct: 70 }) }).reader, { now: NOW });
  assert.equal(b.usage.heavy_allowed, false);
  assert.equal(b.usage.skip_reason, "usage_week_pct_gte_70");
});

await check("quiet week: real empty arrays are not an error", async () => {
  const e = () => ok([]);
  const p = await A.loadAdvisorInputs(fakeReader({ decisionsSince: e, skuScores: e, experimentsSince: e, ordersSince: e }).reader, { now: NOW });
  assert.equal(p.quiet_week, true);
  assert.equal(p.profit.profit_cents, 0);
});

const missing = [
  ["settings", "brain_settings", () => ok(null)],
  ["settings", "brain_settings", () => Promise.resolve({ data: null, error: { message: "relation does not exist" } })],
  ["settings", "brain_settings", () => ok({ id: 1, usage_week_pct: "abc" })],
  ["settings", "brain_settings", () => Promise.reject(new Error("network down"))],
  ["decisionsSince", "brain_decisions", () => Promise.resolve({ data: null, error: { message: "relation \"brain_decisions\" does not exist" } })],
  ["decisionsSince", "brain_decisions", () => ok(null)],
  ["skuScores", "brain_sku_scores", () => Promise.resolve({ data: null, error: { message: "permission denied" } })],
  ["experimentsSince", "brain_experiments", () => ok(undefined)],
  ["ordersSince", "v_order_summary_plus", () => Promise.resolve({ data: null, error: "boom" })],
  ["ebayFinance", "v_ebay_order_profit", () => Promise.resolve({ data: null, error: { message: "missing view" } })],
  ["amazonFinance", "v_amazon_order_profit", () => ok({ not: "array" })],
];
for (const [fn, table, impl] of missing) {
  await check("throws on unreadable " + table + " (" + fn + ")", async () => {
    await assert.rejects(
      () => A.loadAdvisorInputs(fakeReader({ [fn]: impl }).reader, { now: NOW }),
      (e) => e instanceof A.AdvisorInputError && e.table === table,
    );
  });
}

await check("throws on missing reader", async () => {
  await assert.rejects(() => A.loadAdvisorInputs(null), A.AdvisorInputError);
});

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
