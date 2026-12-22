#!/usr/bin/env node
// KK Brain plan 66 listing diagnosis -- phase 6 selftest (pulse mode listing_diagnose writer).
// Module: supabase/functions/_shared/listingDiagnosisMode.ts (+ pure listingDiagnosisCore.ts).
// Fake facts + fake writer only. No network, eBay, model, or DB.
// Run: node scripts/brain/66-listing-diagnosis-writer-selftest.mjs
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const MOD_PATH = join(ROOT, "supabase", "functions", "_shared", "listingDiagnosisMode.ts");
const SRC = readFileSync(MOD_PATH, "utf8");
const PULSE = readFileSync(join(ROOT, "supabase", "functions", "brain-ebay-pulse", "index.ts"), "utf8");
const M = await import(pathToFileURL(MOD_PATH).href);
const D2 = await import(pathToFileURL(join(ROOT, "supabase", "functions", "_shared", "listingDiagnosisCore.ts")).href);

let failed = 0, passed = 0;
const out = [];
async function check(name, fn) {
  try { if ((await fn()) === false) throw new Error("assertion false"); passed++; out.push("ok   " + name); }
  catch (e) { failed++; out.push("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m ? m + ": " : "") + JSON.stringify(a) + " != " + JSON.stringify(b)); };

const NOW = new Date("2026-12-20T08:15:00Z"); // 3:15 AM ET
const day = (n) => { const d = new Date(Date.UTC(2026, 11, 19) - n * 86400000); return d.toISOString().slice(0, 10); };

// Catalog: 3 single listings + 1 variation group (one product row) + 1 do-not-list + 1 inactive.
const prod = (id, code, lid, x = {}) => ({
  id, code, ebay_sku: code, ebay_status: "active", ebay_listing_id: lid, ebay_item_group_key: null,
  ebay_do_not_list: false, site_only_backorder: false, ebay_price_cents: 2000, price: 20, ebay_ad_rate_pct: 0,
  unit_cost: 3, weight_g: 100, is_active: true, ...x,
});
function sources() {
  const products = [
    prod("p1", "KK-1001", "L1"),
    prod("p2", "KK-1002", "L2", { ebay_price_cents: 900 }), // under floor
    prod("p3", "KK-1003", "L3"),
    prod("p4", "KK-2001", "L4", { ebay_item_group_key: "GRP-4" }), // variation group = one listing
    prod("p5", "KK-0025", "L5", { ebay_do_not_list: true }), // protected
    prod("p6", "KK-1006", "L6", { ebay_status: "ended" }), // not active
  ];
  const variants = products.flatMap((p) => [
    { product_id: p.id, is_active: true, stock: 3, unit_cost_override_cents: null, weight_g_override: null },
    ...(p.id === "p4" ? [{ product_id: "p4", is_active: true, stock: 2, unit_cost_override_cents: null, weight_g_override: null }] : []),
  ]);
  const listing_health = products.map((p) => ({ sku: p.code, ebay_status: p.ebay_status, ebay_listing_id: p.ebay_listing_id, cache_available_qty: p.id === "p4" ? 5 : 3, ebay_units_30d: 2 }));
  const visibility = products.map((p) => ({
    sku: p.code, listing_id: p.ebay_listing_id, impressions_30d: 900, views_30d: 12, ctr_30d: 0.0133, transactions_30d: 2,
    units_30d: 2, cohort: "A", best_quartile_ctr: 0.012, site_stock: p.id === "p4" ? 5 : 3,
  }));
  const traffic_days = [];
  for (const p of products) for (let n = 0; n < 16; n++) traffic_days.push({ listing_id: p.ebay_listing_id, product_code: p.code, metric_date: day(n), impressions: 60, views: 8, search_impressions: 60, search_views: 8, click_through_rate: 0.13, transactions: 1 });
  return {
    products, variants, listing_health, visibility,
    visibility_findings: [],
    traffic_summary: products.map((p) => ({ scope: "product", product_code: p.code, ebay_impressions_30d: 900, ebay_views_30d: 12 })),
    traffic_days,
    scores: products.map((p) => ({ sku: p.code, platform: "ebay", state: "scored", score: 55 })),
    label_cost: products.map((p) => ({ sku: p.code, avg_label_cents: 450, product_weight_g: 100 })),
    profit_unit: products.map((p) => ({ sku: p.code, channel: "ebay", profit_per_unit_cents: 600, settled_units: 2 })),
    order_parts: [],
    experiments: [],
    family_members: [],
    family_refusals: [],
  };
}

function harness(src = sources()) {
  const h = { writes: [], calls: [], loads: 0, marketplace: 0 };
  h.io = {
    loadSources: async () => { h.loads++; return src; },
    writeDiagnoses: async (rows) => { h.calls.push(rows.length); h.writes.push(...rows); return rows.length; },
  };
  return h;
}

const LEVERS = ["price", "ads", "best_offer", "title", "description", "photos", "category", "item_specifics", "multi_buy", "pack"];
let live = null;

await check("write: one diagnosis row per active listing; protected + inactive get none", async () => {
  const h = harness();
  const res = await M.runListingDiagnose(h.io, { dryRun: false, now: NOW });
  live = { h, res };
  eq(res.http, 200);
  eq(res.body.ok, true);
  eq(h.writes.map((r) => r.sku).sort(), ["KK-1001", "KK-1002", "KK-1003", "KK-2001"]);
  eq(h.writes.length, 4);
  eq(res.body.written, 4);
  eq(res.body.excluded, ["KK-0025"]);
});

await check("write: variation group is one row", () => {
  const g = live.h.writes.filter((r) => r.ebay_listing_id === "L4");
  eq(g.length, 1); eq(g[0].is_variation_group, true); eq(g[0].ebay_item_group_key, "GRP-4");
});

await check("write: rows match the 20270256 columns and constraints", () => {
  const rows = live.h.writes;
  eq(new Set(rows.map((r) => r.diag_date + "|" + r.ebay_listing_id)).size, rows.length, "unique day+listing");
  for (const r of rows) {
    eq(r.diag_date, "2026-12-20", "ET day");
    eq(r.source, "listing_diagnose");
    if (!/^[a-z][a-z0-9_]*$/.test(r.cause)) throw new Error("cause " + r.cause);
    if (!(r.lever === null || LEVERS.includes(r.lever))) throw new Error("lever " + r.lever);
    if (r.cause === "healthy" && r.lever !== null) throw new Error("healthy with lever");
    if (r.site_price_match && !(r.on_site && r.lever === "price")) throw new Error("site_price_match");
    if (!["labeled", "pending", "no_sale"].includes(r.label_status)) throw new Error("label_status");
    if (!(Number.isInteger(r.rank) && r.rank >= 1)) throw new Error("rank " + r.rank);
    if (!r.evidence || typeof r.evidence !== "object" || Array.isArray(r.evidence)) throw new Error("evidence");
  }
  eq(rows.map((r) => r.rank).sort((a, b) => a - b), [1, 2, 3, 4]);
});

await check("facts: under-floor listing names under_floor / price", () => {
  const r = live.h.writes.find((x) => x.sku === "KK-1002");
  eq([r.cause, r.lever], ["under_floor", "price"]);
  if (!(r.evidence.floor_usd > r.evidence.price_usd)) throw new Error("floor not above price: " + JSON.stringify([r.evidence.price_usd, r.evidence.floor_usd]));
});

await check("facts: open experiment holds; labeled losing sale names a profit cause", async () => {
  const s = sources();
  s.experiments.push({ id: "e1", sku: "KK-1001", lever: "title", status: "active", is_test: false });
  s.order_parts.push({ order_date: "2026-12-18", channel: "ebay", profit_cents: -250, sale_fee_cents: 300, per_order_ad_fee_cents: 0, label_cost_cents: 500, label_status: "purchased", refund_status: null, product_codes: ["KK-1003"] });
  const h = harness(s);
  await M.runListingDiagnose(h.io, { dryRun: false, now: NOW });
  const a = h.writes.find((x) => x.sku === "KK-1001");
  eq([a.cause, a.lever], ["open_experiment", null]);
  const b = h.writes.find((x) => x.sku === "KK-1003");
  if (!["under_floor", "ad_cost", "label_cost", "fees"].includes(b.cause)) throw new Error("loss cause " + b.cause);
  eq(b.label_status, "labeled");
});

await check("facts: unlabeled newest sale is pending, never a loss", async () => {
  const s = sources();
  s.order_parts.push({ order_date: "2026-12-18", channel: "ebay", profit_cents: -250, sale_fee_cents: 300, per_order_ad_fee_cents: 0, label_cost_cents: null, label_status: "pending", refund_status: null, product_codes: ["KK-1003"] });
  const h = harness(s);
  await M.runListingDiagnose(h.io, { dryRun: false, now: NOW });
  const b = h.writes.find((x) => x.sku === "KK-1003");
  eq(b.label_status, "pending");
  if (["under_floor", "ad_cost", "label_cost", "fees"].includes(b.cause)) throw new Error("unlabeled treated as loss: " + b.cause);
});

await check("dry run: 0 rows written, rows still computed", async () => {
  const h = harness();
  const res = await M.runListingDiagnose(h.io, { dryRun: true, now: NOW });
  eq(res.http, 200); eq(res.body.dry_run, true);
  eq(h.calls.length, 0); eq(h.writes.length, 0); eq(res.body.written, 0);
  eq(res.body.diagnoses.length, 4);
});

await check("marketplace write count 0 (write and dry run)", async () => {
  eq(live.res.body.marketplace_writes, 0);
  const h = harness();
  const res = await M.runListingDiagnose(h.io, { dryRun: true, now: NOW });
  eq(res.body.marketplace_writes, 0);
});

await check("fail closed: unreadable facts write nothing", async () => {
  const h = harness();
  h.io.loadSources = async () => { throw new Error("products: boom"); };
  const res = await M.runListingDiagnose(h.io, { dryRun: false, now: NOW });
  eq(res.http, 500); eq(res.body.written, 0); eq(h.writes.length, 0);
});

await check("module: no Deno, node:*, network, or marketplace call", () => {
  if (/Deno\.|from\s+["']node:|fetch\(|ebay\.com|brain-safe-act/.test(SRC)) throw new Error("forbidden token in module");
  const tables = [...SRC.matchAll(/\.from\("([^"]+)"\)/g)].map((m) => m[1]);
  const writes = [...SRC.matchAll(/\.(insert|upsert|update|delete)\(/g)].map((m) => m[1]);
  eq(writes, ["upsert", "delete"]); // delete = prune of stale diagnosis rows for ended listings only
  if (!SRC.includes("sb.from(DIAGNOSIS_TABLE).delete()")) throw new Error("delete must target the diagnosis table");
  if (!SRC.includes("sb.from(DIAGNOSIS_TABLE).upsert") || !SRC.includes('brain_listing_diagnoses')) throw new Error("diagnosis table missing");
});

await check("pulse: mode listing_diagnose wired before sensors dispatch", () => {
  if (!PULSE.includes('body?.mode === "listing_diagnose"')) throw new Error("mode parse missing");
  if (!PULSE.includes('"listing_diagnose" |')) throw new Error("Mode union missing");
  const at = PULSE.indexOf("if (mode === LISTING_DIAGNOSE_MODE)");
  if (at < 0) throw new Error("dispatch missing");
  const sensors = PULSE.indexOf("runAllSensors(", PULSE.indexOf("const service = createClient"));
  if (sensors > 0 && at > sensors) throw new Error("dispatch after sensors");
});


// Pack/bundle stock false positive: virtual bundle variants hold own stock 0; makeable packs come from channel qty.
function packSources(ebayQty, channel) {
  const src = sources();
  src.products = [prod("pb", "KK-9001B", "LB")];
  src.variants = [
    { id: "vb1", product_id: "pb", is_active: true, stock: 0, unit_cost_override_cents: null, weight_g_override: null },
    { id: "vb2", product_id: "pb", is_active: true, stock: 0, unit_cost_override_cents: null, weight_g_override: null },
    { id: "vn1", product_id: "other", is_active: true, stock: 4, unit_cost_override_cents: null, weight_g_override: null },
  ];
  src.listing_health = [{ sku: "KK-9001B", ebay_status: "active", ebay_listing_id: "LB", cache_available_qty: ebayQty, ebay_units_30d: 0 }];
  src.visibility = [{ sku: "KK-9001B", listing_id: "LB", impressions_30d: 900, views_30d: 12, ctr_30d: 0.0133, transactions_30d: 2, units_30d: 2, cohort: "A", best_quartile_ctr: 0.012, site_stock: 0 }];
  const chan = channel.map((q, i) => ({ variant_id: "vb" + (i + 1), available_qty_nonneg: q })).concat([{ variant_id: "vn1", available_qty_nonneg: 99 }]);
  src.variants = M.applyBundleChannelStock(src.variants, ["vb1", "vb2"], chan);
  return src;
}
const packFact = (src) => M.buildListingFacts(src, NOW).find((f) => f.sku === "KK-9001B");

await check("pack: own stock 0, components make 3 = eBay 3 -> not stock_mismatch", () => {
  const f = packFact(packSources(3, [1, 2]));
  eq(f.kk_stock, 3);
  const d = D2.diagnoseListing(f);
  if (d.cause === "stock_mismatch") throw new Error("false positive: " + d.cause);
});
await check("pack: own stock 0, components make 3 != eBay 5 -> still stock_mismatch", () => {
  const f = packFact(packSources(5, [1, 2]));
  eq(f.kk_stock, 3);
  eq(D2.diagnoseListing(f).cause, "stock_mismatch");
});
await check("pack: without channel qty the old own-stock 0 still flags; non-bundle variants untouched", () => {
  const src = packSources(3, [1, 2]);
  src.variants = src.variants.map((v) => { const { bundle_channel_qty, ...rest } = v; return rest; });
  eq(D2.diagnoseListing(packFact(src)).cause, "stock_mismatch");
  const only = M.applyBundleChannelStock([{ id: "vn1", stock: 4 }], ["vb1"], [{ variant_id: "vn1", available_qty_nonneg: 99 }]);
  if ("bundle_channel_qty" in only[0]) throw new Error("non-bundle overridden");
});
await check("pack: loader reads inventory_bundle_rules + v_inventory_channel_sync_candidates", () => {
  if (!SRC.includes("v_inventory_channel_sync_candidates")) throw new Error("loader missing");
});

// Reserve-buffer + stale ended-row fix (2026-12-22).
const reserveSources = (stock, reserved, ebayQty) => {
  const src = sources();
  src.products = [prod("pr", "KK-9046", "LR")];
  src.variants = M.applyChannelSellableStock(
    [{ id: "vr", product_id: "pr", is_active: true, stock, unit_cost_override_cents: null, weight_g_override: null }],
    [{ variant_id: "vr", available_qty_nonneg: Math.max(0, stock - reserved) }],
  );
  src.listing_health = [{ sku: "KK-9046", ebay_status: "active", ebay_listing_id: "LR", cache_available_qty: ebayQty, ebay_units_30d: 0 }];
  src.visibility = [{ sku: "KK-9046", listing_id: "LR", impressions_30d: 900, views_30d: 12, ctr_30d: 0.0133, transactions_30d: 2, units_30d: 2, cohort: "A", best_quartile_ctr: 0.012, site_stock: stock }];
  return M.buildListingFacts(src, NOW).find((f) => f.sku === "KK-9046");
};
await check("reserve: site 3, 2 reserved, eBay 1 -> expected 1 = eBay 1, not stock_mismatch", () => {
  const f = reserveSources(3, 2, 1);
  eq(f.kk_stock, 1);
  if (D2.diagnoseListing(f).cause === "stock_mismatch") throw new Error("false positive");
});
await check("reserve: site 6, 2 reserved, eBay 4 -> not stock_mismatch", () => {
  const f = reserveSources(6, 2, 4);
  eq(f.kk_stock, 4);
  if (D2.diagnoseListing(f).cause === "stock_mismatch") throw new Error("false positive");
});
await check("reserve: site 6, 2 reserved, eBay 6 (reserve not applied on eBay) -> still stock_mismatch", () => {
  eq(D2.diagnoseListing(reserveSources(6, 2, 6)).cause, "stock_mismatch");
});
await check("reserve: site 6, 2 reserved, eBay 3 (genuine mismatch) -> still stock_mismatch", () => {
  eq(D2.diagnoseListing(reserveSources(6, 2, 3)).cause, "stock_mismatch");
});
await check("stale rows: live run prunes diag_date rows whose listing id is not an active product listing", async () => {
  const h = harness();
  const calls = [];
  h.io.pruneStaleDiagnoses = async (d, keep) => { calls.push([d, keep]); return 3; };
  const res = await M.runListingDiagnose(h.io, { dryRun: false, now: NOW });
  eq(calls.length, 1);
  eq(calls[0][1].slice().sort(), ["L1", "L2", "L3", "L4", "L5"]);
  eq(res.body.pruned, 3);
});
await check("stale rows: dry run prunes nothing", async () => {
  const h = harness();
  let n = 0;
  h.io.pruneStaleDiagnoses = async () => { n++; return 0; };
  await M.runListingDiagnose(h.io, { dryRun: true, now: NOW });
  eq(n, 0);
});
await check("stale rows: prune deletes only from brain_listing_diagnoses for the diag_date", () => {
  if (!/\.delete\(\)\.eq\("diag_date", diagDate\)\.not\("ebay_listing_id", "in", keep\)/.test(SRC)) throw new Error("prune shape");
});

console.log(out.join("\n"));
console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
