#!/usr/bin/env node
// KK Brain plan 58 phase 5 -- promo merge + automatic fire sales + Activity copy self-test (no network, no DB).
// Run: node scripts/brain/58-autonomous-revive-qty-promos-p5-selftest.mjs
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const SH = join(ROOT, "supabase/functions/_shared");
const F = await import(pathToFileURL(join(SH, "brainFireSaleAutoCore.ts")).href);
const S = await import(pathToFileURL(join(SH, "brainSiteActCore.ts")).href);
const A = await import(pathToFileURL(join(ROOT, "js/admin/brain/activityCopy.js")).href);
let pass = 0, fail = 0;
async function check(name, fn) { try { await fn(); pass++; console.log("ok  ", name); } catch (e) { fail++; console.log("FAIL", name, "--", e?.message ?? e); } }
const NOW = new Date("2026-12-15T12:00:00Z");
const day = (n) => new Date(NOW.getTime() + n * 86400000).toISOString();
const prod = (id, code, stock, extra = {}) => ({ id, code, name: code + " thing", price: 20, unit_cost: 4, weight_g: 10, is_active: true, category_id: "cat1", product_variants: [{ stock, is_active: true }], ...extra });
const cand = (p, extra = {}) => ({ product: p, site_units_30d: 0, units_90d: 0, open_experiment: false, last_fire_at: null, ...extra });

await check("constants: max 2 active, 20% for 14 days, campaign tag", () => {
  assert.equal(F.AUTO_FIRE_MAX_ACTIVE, 2); assert.equal(F.AUTO_FIRE_PCT, 20); assert.equal(F.AUTO_FIRE_DAYS, 14);
  assert.equal(F.FIRE_CAMPAIGN_TAG, "brain_fire_sale"); assert.equal(F.AUTO_FIRE_FLAG, "site_fire_sale_auto");
});
await check("plan 17 buildFireSalePromotion is auto-applied (requires_code false) and keeps the FIRE- code", () => {
  const r = S.buildFireSalePromotion({ product: { id: "p1", code: "KK-0100" }, pct: 20, days: 14, now: NOW, adminUserId: null });
  assert.equal(r.requires_code, false); assert.ok(String(r.code).startsWith("FIRE-KK0100-"));
});
await check("buildAutoFireSaleRow: product scope, 20%, 14 days, campaign cols only when present", () => {
  const p = prod("p1", "KK-0100", 9);
  const r = F.buildAutoFireSaleRow(p, NOW, { campaignCols: true });
  assert.equal(r.type, "percentage"); assert.equal(r.value, 20); assert.equal(r.scope_type, "product"); assert.deepEqual(r.scope_data, ["p1"]);
  assert.equal(r.requires_code, false); assert.equal(r.is_active, true); assert.ok(String(r.code).startsWith("FIRE-"));
  assert.equal(Date.parse(r.end_date) - Date.parse(r.start_date), 14 * 86400000);
  assert.equal(r.campaign_tag, "brain_fire_sale"); assert.equal(r.campaign_id, null);
  const r2 = F.buildAutoFireSaleRow(p, NOW, { campaignCols: false });
  assert.ok(!("campaign_tag" in r2) && !("campaign_id" in r2));
});
await check("isBrainFireSale by code, name or tag; SMS coupons are not", () => {
  assert.ok(F.isBrainFireSale({ code: "FIRE-KK0099-1" })); assert.ok(F.isBrainFireSale({ name: "FIRE-KK-0099 20% off" }));
  assert.ok(F.isBrainFireSale({ campaign_tag: "brain_fire_sale" })); assert.ok(!F.isBrainFireSale({ code: "SMS15-ABC", name: "SMS 15%" }));
});
await check("stackingPromos: auto promo any scope blocks; site-wide code coupon does not; product code row blocks; expired ignored", () => {
  const p = { id: "p1", category_id: "cat1" };
  const promos = [
    { id: "a", name: "site auto", scope_type: "all", requires_code: false, is_active: true },
    { id: "b", name: "sms", scope_type: "all", code: "SMS15", requires_code: true, is_active: true },
    { id: "c", name: "cat expired", scope_type: "category", scope_data: ["cat1"], requires_code: false, is_active: true, end_date: day(-1) },
    { id: "d", name: "manual product code", scope_type: "product", scope_data: ["p1"], code: "X1", requires_code: true, is_active: true },
    { id: "e", name: "other product", scope_type: "product", scope_data: ["p2"], requires_code: false, is_active: true },
  ];
  assert.deepEqual(F.stackingPromos(promos, p, NOW).map((x) => x.id), ["a", "d"]);
  assert.ok(F.promoCoversProduct({ scope_type: "category", scope_data: ["cat1"] }, p));
});
await check("coverDays: none in 90d => null; 10 units/90d with 5 stock => 45d", () => {
  assert.equal(F.coverDays(5, 0), null); assert.equal(F.coverDays(5, 10), 45);
});
await check("plan: every skip reason", () => {
  const promos = [{ id: "s1", name: "manual prod", scope_type: "product", scope_data: ["p9"], requires_code: false, is_active: true }];
  const plan = F.planAutoFireSales({ now: NOW, promos, candidates: [
    cand(prod("p1", "KK-0001", 9, { is_active: false })),
    cand(prod("p2", "KK-0067", 9)),
    cand(prod("p3", "KK-0003", 9), { site_units_30d: 1 }),
    cand(prod("p4", "KK-0004", 4)),
    cand(prod("p5", "KK-0005", 6), { units_90d: 20 }),
    cand(prod("p6", "KK-0006", 9, { price: 5 })),
    cand(prod("p7", "KK-0007", 9, { unit_cost: null })),
    cand(prod("p8", "KK-0008", 9), { last_fire_at: day(-10) }),
    cand(prod("p9", "KK-0009", 9)),
    cand(prod("pa", "KK-0010", 9), { open_experiment: true }),
  ] });
  const r = Object.fromEntries(plan.skips.map((s) => [s.code, s.reason]));
  assert.deepEqual(r, { "KK-0001": "product_inactive", "KK-0067": "frozen_coin", "KK-0003": "site_sales_30d", "KK-0004": "stock_below_min",
    "KK-0005": "cover_too_short", "KK-0006": "soft_bar_not_cleared", "KK-0007": "profit_unknown", "KK-0008": "fire_sale_cooldown",
    "KK-0009": "stacked_promo", "KK-0010": "open_experiment" });
  assert.equal(plan.picks.length, 0);
});
await check("plan: cap 2, most stock first, rest over_cap; reason is plain English", () => {
  const plan = F.planAutoFireSales({ now: NOW, promos: [], candidates: [cand(prod("p1", "KK-0001", 6)), cand(prod("p2", "KK-0002", 30)), cand(prod("p3", "KK-0003", 12))] });
  assert.equal(plan.slots, 2); assert.deepEqual(plan.picks.map((p) => p.code), ["KK-0002", "KK-0003"]);
  assert.deepEqual(plan.skips, [{ code: "KK-0001", reason: "over_cap", detail: "eligible; cap 2 active" }]);
  assert.match(plan.picks[0].reason, /^20% off KK-0002 on the site for 14 days: no site sales in 30 days, 30 in stock/);
});
await check("plan: live Brain fire sales use the slots; 2 live => 0 picks; live one on product => fire_sale_already_active", () => {
  const live = (id, pid) => ({ id, code: "FIRE-X-" + id, scope_type: "product", scope_data: [pid], requires_code: false, is_active: true, end_date: day(5) });
  const c = [cand(prod("p1", "KK-0001", 9)), cand(prod("p2", "KK-0002", 9))];
  const one = F.planAutoFireSales({ now: NOW, promos: [live("f1", "p1")], candidates: c });
  assert.equal(one.active_brain_fire_sales, 1); assert.equal(one.slots, 1); assert.deepEqual(one.picks.map((p) => p.code), ["KK-0002"]);
  assert.equal(one.skips.find((s) => s.code === "KK-0001").reason, "fire_sale_already_active");
  const two = F.planAutoFireSales({ now: NOW, promos: [live("f1", "px"), live("f2", "py")], candidates: c });
  assert.equal(two.slots, 0); assert.equal(two.picks.length, 0); assert.ok(two.skips.every((s) => s.reason === "over_cap"));
  const expired = F.planAutoFireSales({ now: NOW, promos: [{ ...live("f1", "px"), end_date: day(-1) }], candidates: c });
  assert.equal(expired.slots, 2);
});
await check("autoFireDecision: site_fire_sale decision with undo hook (promotion_id) and campaign fields", () => {
  const pick = F.planAutoFireSales({ now: NOW, promos: [], candidates: [cand(prod("p1", "KK-0001", 9))] }).picks[0];
  const d = F.autoFireDecision(pick, { code: "FIRE-KK0001-X" }, "promo-1", false);
  assert.equal(d.actor, "site_pod"); assert.equal(d.lever, "promo"); assert.equal(d.platform, "site"); assert.equal(d.status, "approved");
  assert.equal(d.policy_flags.site_act, "site_fire_sale"); assert.equal(d.policy_flags.promotion_id, "promo-1"); assert.equal(d.policy_flags.auto, true);
  assert.equal(d.policy_flags.campaign_tag, "brain_fire_sale"); assert.equal(d.policy_flags.campaign_id, null);
  assert.equal(d.metrics_before.site_units_30d, 0); assert.equal(d.metrics_before.stock, 9);
});
await check("isMissingCampaignCol / autoFlagOn fail closed", () => {
  assert.ok(F.isMissingCampaignCol({ code: "PGRST204", message: "Could not find the 'campaign_tag' column of 'promotions'" }));
  assert.ok(!F.isMissingCampaignCol({ code: "23505", message: "duplicate key" }));
  const st = (ate) => ({ settingsReadable: true, settings: { acts_enabled: true, act_type_enabled: ate, daily_caps: { site_fire_sale: 3 } } });
  assert.ok(F.autoFlagOn(st({ site_fire_sale: true, site_fire_sale_auto: true })));
  assert.ok(!F.autoFlagOn(st({ site_fire_sale: true })));
  assert.ok(!F.autoFlagOn({ settingsReadable: false, settings: null }));
});

// ---------- runner with a fake client ----------
function fakeDb(tables, opts = {}) {
  const writes = []; let n = 0;
  const from = (table) => {
    const st = { table, op: "select", row: null, head: false };
    const rows = () => tables[table] ?? [];
    const b = {
      select(_c, o) { if (o?.head) st.head = true; return b; },
      eq() { return b; }, in() { return b; }, gte() { return b; }, ilike() { return b; }, or() { return b; }, contains() { return b; }, limit() { return b; },
      insert(row) { st.op = "insert"; st.row = row; return b; },
      update(row) { st.op = "update"; st.row = row; return b; },
      single() { return b.then((x) => x); }, maybeSingle() { return b.then((x) => x); },
      then(res, rej) {
        let out;
        if (st.op === "insert") {
          if (opts.noCampaignCols && "campaign_tag" in st.row) out = { data: null, error: { code: "PGRST204", message: "Could not find the 'campaign_tag' column of 'promotions' in the schema cache" } };
          else { const id = "new-" + (++n); writes.push({ table, op: "insert", row: st.row }); out = { data: { id, code: st.row.code }, error: null }; }
        } else if (st.op === "update") { writes.push({ table, op: "update", row: st.row }); out = { data: [{ id: "x" }], error: null }; }
        else out = st.head ? { count: 0, error: null } : { data: rows(), error: null };
        return Promise.resolve(out).then(res, rej);
      },
    };
    return b;
  };
  return { from, writes };
}
const settings = (ate) => ({ settingsReadable: true, settings: { acts_enabled: true, act_type_enabled: ate, daily_caps: { site_fire_sale: 3 } } });
const tables = () => ({
  products: [prod("p1", "KK-0001", 30), prod("p2", "KK-0002", 12), prod("p3", "KK-0003", 8), prod("p4", "KK-0004", 9)],
  line_items_raw: [{ product_id: "KK-0004", quantity: 1, order_date: day(-3), stripe_checkout_session_id: "cs_live_abc" }, { product_id: "KK-0003", quantity: 1, order_date: day(-3), stripe_checkout_session_id: "ebay_api_1" }],
  promotions: [], brain_experiments: [],
});
const deps = (state, log, failDecision = false) => ({
  loadGovernorState: async () => state,
  insertDecision: async (_sb, d) => { if (failDecision) throw new Error("boom"); log.push(d); return { id: "d" + log.length, created: true }; },
  transitionDecision: async (_sb, id, to) => { log.push({ id, to }); },
});
await check("runner dry run: plans 2 (site sale + marketplace sale handled), writes nothing", async () => {
  const db = fakeDb(tables()); const log = [];
  const r = await F.runAutoFireSales(db, deps(settings({ site_fire_sale: true, site_fire_sale_auto: true }), log), { dryRun: true, now: NOW });
  assert.equal(r.ok, true); assert.equal(r.scanned, 4); assert.deepEqual(r.plan.picks.map((p) => p.code), ["KK-0001", "KK-0002"]);
  assert.equal(r.plan.skips.find((s) => s.code === "KK-0004").reason, "site_sales_30d");
  assert.equal(r.plan.skips.find((s) => s.code === "KK-0003").reason, "over_cap");
  assert.equal(db.writes.length, 0); assert.equal(log.length, 0); assert.equal(r.rows_written, 0);
});
await check("runner live but auto flag off => writes nothing (fail closed)", async () => {
  const db = fakeDb(tables()); const log = [];
  const r = await F.runAutoFireSales(db, deps(settings({ site_fire_sale: true }), log), { dryRun: false, now: NOW });
  assert.equal(r.enabled, false); assert.equal(db.writes.length, 0); assert.equal(log.length, 0);
});
await check("runner live, flags on: 2 promotions + 2 decisions (acted); missing campaign cols retried without", async () => {
  const db = fakeDb(tables(), { noCampaignCols: true }); const log = [];
  const r = await F.runAutoFireSales(db, deps(settings({ site_fire_sale: true, site_fire_sale_auto: true }), log), { dryRun: false, now: NOW });
  assert.equal(r.ok, true, JSON.stringify(r.errors)); assert.equal(r.written.length, 2); assert.equal(r.rows_written, 4);
  assert.equal(db.writes.filter((w) => w.op === "insert").length, 2); assert.ok(db.writes.every((w) => !("campaign_tag" in w.row)));
  assert.equal(log.filter((x) => x.to === "acted").length, 2); assert.equal(log[0].policy_flags.site_act, "site_fire_sale");
});
await check("runner: decision failure switches the promo off (update is_active false), never deletes", async () => {
  const db = fakeDb(tables()); const log = [];
  const r = await F.runAutoFireSales(db, deps(settings({ site_fire_sale: true, site_fire_sale_auto: true }), log, true), { dryRun: false, now: NOW });
  assert.equal(r.ok, false); assert.ok(r.errors[0].includes("rolled back"));
  assert.ok(db.writes.some((w) => w.op === "update" && w.row.is_active === false)); assert.equal(r.written.length, 0);
});

// ---------- Activity copy ----------
await check("activityCopy: revive auto_handoff reason + title", () => {
  const row = { kind: "proposal", status: "approved", lever: "title", sku: "KK-0032", title_raw: "Revive KK-0032 step 2 (title): handed to plan49_listing_auto (title)" };
  assert.equal(A.autoKind(row), "handoff");
  assert.match(A.autoReason(row), /no eBay sale in 90 days.*listing text optimizer \(plan 49\)/);
  assert.equal(A.titleFor(row), "Revive step handed to an optimizer for KK-0032");
  assert.equal(A.describe(row).summary, A.autoReason(row));
});
await check("activityCopy: ebay_qty_lower reason keeps the qty arrow", () => {
  const row = { kind: "write", status: "applied", action_type: "ebay_qty_lower", lever: "qty", sku: "KK-0010", before_data: { qty: 5 }, after_data: { qty: 3 } };
  const s = A.summaryFor(row);
  assert.match(s, /^Qty 5 → 3\. eBay showed 5 but only 3 can ship from stock.*never raises/);
  assert.equal(A.titleFor(row), "Lowered stock on KK-0010");
});
await check("activityCopy: multi-buy (ebay_bundle_discount / lever multi_buy) reason", () => {
  const row = { kind: "write", status: "applied", action_type: "ebay_bundle_discount", lever: "bundle", sku: "KK-0070", detail_raw: "volume pricing buy 2 save 10%" };
  assert.equal(A.autoKind(row), "multi_buy");
  assert.match(A.summaryFor(row), /^Multi-buy: buy 2\+ and save 10% on KK-0070.*plan 54 profit floor/);
  assert.equal(A.autoKind({ kind: "experiment", lever: "multi_buy" }), "multi_buy");
});
await check("activityCopy: site_fire_sale reason + started/ended titles", () => {
  const row = { kind: "proposal", status: "acted", lever: "promo", sku: "KK-0099", title_raw: "Site-only fire sale 20% for 14 days on KK-0099 (promotions FIRE-KK0099-1).",
    before_data: { site_act: "site_fire_sale", stock: 12, site_units_30d: 0, profit_after_cents: 640 } };
  assert.match(A.autoReason(row), /^Site fire sale: 20% off KK-0099 on karrykraze\.com for 14 days because it had no site sales in 30 days and 12 in stock; still nets ~\$6\.40 per sale/);
  assert.equal(A.titleFor(row), "Started a site fire sale on KK-0099");
  assert.equal(A.titleFor({ ...row, status: "reverted" }), "Ended a site fire sale on KK-0099");
  assert.equal(A.describe(row).reason, A.autoReason(row));
  assert.equal(A.autoReason({ kind: "write", action_type: "ebay_price_optimize_auto", lever: "price" }), null);
});
await check("activityCopy.js stays under 500 lines (js-file-structure)", () => {
  assert.ok(readFileSync(join(ROOT, "js/admin/brain/activityCopy.js"), "utf8").split(/\r?\n/).length <= 500);
});

// ---------- text scans ----------
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
await check("core is pure: no Deno, node:, fetch, delete, stripe, email/push", () => {
  const c = strip(readFileSync(join(SH, "brainFireSaleAutoCore.ts"), "utf8"));
  for (const [re, w] of [[/\bDeno\./, "Deno"], [/from\s+["']node:/, "node:"], [/\bfetch\s*\(/, "fetch"], [/\.delete\s*\(/, "delete"], [/stripe(?!_checkout_session_id)/i, "stripe"], [/send-push|sendPulseEmail|send-email|sms/i, "send"], [/https?:\/\//, "url import"]]) assert.ok(!re.test(c), w);
});
await check("promotions page shows Brain fire sales read-only (no Edit button for FIRE- rows)", () => {
  const t = readFileSync(join(ROOT, "js/admin/promotions/renderTable.js"), "utf8");
  assert.ok(/function isBrainFireSale/.test(t) && /Brain fire sale · read-only/.test(t) && /editCell\(p, (true|false)\)/.test(t));
  assert.ok(/if \(isBrainFireSale\(p\)\) \{\s*return mobile/.test(t));
});
await check("pulse evaluate hooks runAutoFireSales (fail-open, skip_fire_sale, not on include_test)", () => {
  const t = readFileSync(join(ROOT, "supabase/functions/brain-ebay-pulse/index.ts"), "utf8");
  assert.ok(t.includes('import { runAutoFireSales } from "../_shared/brainFireSaleAutoCore.ts"'));
  assert.ok(/!includeTest && reqBody\?\.skip_fire_sale !== true/.test(t) && /fire_sale_auto: fireSaleAuto/.test(t));
});
await check("migration 20270243 is additive (nullable campaign_tag + campaign_id, no drop/delete)", () => {
  const f = join(ROOT, "supabase/migrations/20270243_promotions_campaign_tag.sql"); assert.ok(existsSync(f));
  const t = readFileSync(f, "utf8");
  assert.ok(/ADD COLUMN IF NOT EXISTS campaign_tag text/.test(t) && /ADD COLUMN IF NOT EXISTS campaign_id uuid/.test(t));
  assert.ok(!/\bDROP\b|\bDELETE\b|NOT NULL/i.test(t.replace(/IS NOT NULL/g, "")));
});

console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
