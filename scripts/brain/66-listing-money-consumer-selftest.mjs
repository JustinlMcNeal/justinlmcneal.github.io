#!/usr/bin/env node
// KK Brain plan 66 listing diagnosis -- phase 10 selftest (price_offer_optimize consumes the reviewed money lever).
// Modules: supabase/functions/_shared/listingDiagnosisMoneyConsumer.ts (+ phase 8 text consumer rules, plan 54 nightly picker).
// Fake rows only. No network, eBay, model, or DB. Run: node scripts/brain/66-listing-money-consumer-selftest.mjs
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const MOD_PATH = join(ROOT, "supabase", "functions", "_shared", "listingDiagnosisMoneyConsumer.ts");
const SRC = readFileSync(MOD_PATH, "utf8");
const PULSE = readFileSync(join(ROOT, "supabase", "functions", "brain-ebay-pulse", "index.ts"), "utf8");
const M = await import(pathToFileURL(MOD_PATH).href);
const N = await import(pathToFileURL(join(ROOT, "supabase", "functions", "_shared", "priceOfferOptimizeNightly.ts")).href);
const POOL = N.NIGHTLY_CANDIDATE_POOL;

let failed = 0, passed = 0;
function check(name, fn) {
  try { if (fn() === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m ? m + ": " : "") + JSON.stringify(a) + " != " + JSON.stringify(b)); };

const P = (id, sku, extra = {}) => ({ id, code: sku, ebay_sku: sku, ebay_status: "active", ebay_do_not_list: false, site_only_backorder: false, ebay_item_group_key: null, is_active: false, ...extra });
const PRODUCTS = [
  P("p1", "KK-1001", { is_active: true }), P("p2", "KK-1002"), P("p3", "KK-1003", { is_active: true }),
  P("p4", "KK-1004"), P("p5", "KK-1005"), P("p6", "KK-1006"), P("p7", "KK-1007"),
  P("p8", "KK-2001", { ebay_status: null, ebay_sku: null, is_active: true }), // site-only product
  P("p9", "KK-0025", { ebay_do_not_list: true }),
];
// plan 54 nightly picks: lever null = price_auto_apply chooses among open levers.
const pk = (product_id, sku, channel, lever = null) => ({ product_id, sku, channel, lever, role: "initial", score: null, profit_per_unit_90d: null });
const PICKS = () => [
  pk("p2", "KK-1002", "ebay"), pk("p1", "KK-1001", "ebay"), pk("p1", "KK-1001", "site", "site_price"),
  pk("p3", "KK-1003", "ebay"), pk("p3", "KK-1003", "site", "site_price"), pk("p4", "KK-1004", "ebay"),
  pk("p5", "KK-1005", "ebay"), pk("p6", "KK-1006", "ebay"), pk("p7", "KK-1007", "ebay"),
  pk("p8", "KK-2001", "site", "site_price"),
];
const D = (sku, cause, lever, rank, extra = {}) => ({ sku, cause, lever, rank, review_status: "confirmed", reviewed_lever: null, reviewed_rank: null, ebay_item_group_key: null, on_site: false, label_status: "labeled", hold_reason: null, evidence: {}, ...extra });
// KK-1001 under_floor price rank 1, on site; KK-1002 ad_cost ads rank 2; KK-1003 ads rank 3, on site (site price must not run);
// KK-1004 price rank 4, not on site; KK-1005 thin_profit_hold ads rank 5; KK-1006 label_pending none rank null;
// KK-1007 low_ctr photos rank 6.
const ROWS = () => [
  D("KK-1001", "under_floor", "price", 1, { on_site: true }),
  D("KK-1002", "ad_cost", "ads", 2),
  D("KK-1003", "low_impressions", "ads", 3, { on_site: true }),
  D("KK-1004", "fees", "price", 4),
  D("KK-1005", "thin_profit_hold", "ads", 5),
  D("KK-1006", "label_pending", "none", null, { label_status: "pending" }),
  D("KK-1007", "low_ctr", "photos", 6),
];
const key = (p) => p.sku + ":" + p.channel + ":" + p.lever;

function run(rows, pool = POOL, picks = PICKS()) {
  const hold = M.moneyDiagnosisHold(rows, PRODUCTS);
  if (hold) return { held: hold, picks: [] };
  const dx = M.applyMoneyDiagnosis(picks, rows, PRODUCTS, pool);
  return { held: null, picks: dx.picks, skipped: dx.skipped };
}

check("consumer module: no Deno, node:, URL imports, fetch", () => !/Deno\.|from "node:|from "https?:|\bfetch\(|jsr:|npm:|require\(/.test(SRC));
check("consumer module: sibling .ts imports only", () => !/from "(?!\.\/)[^"]*"/.test(SRC));

check("named price: eBay pick kept with lever forced to ebay_price", () => {
  const r = run(ROWS());
  eq(r.held, null);
  const a = r.picks.find((p) => p.sku === "KK-1001" && p.channel === "ebay");
  if (!a) throw new Error("KK-1001 ebay not picked");
  eq([a.lever, a.reviewed_lever], ["ebay_price", "price"]);
  const f = r.picks.find((p) => p.sku === "KK-1004");
  eq(f && f.lever, "ebay_price");
});

check("named ads: eBay pick kept with lever forced to ebay_ads; thin_profit_hold ads kept (plan 65 path decides)", () => {
  const r = run(ROWS());
  eq(r.picks.find((p) => p.sku === "KK-1002")?.lever, "ebay_ads");
  eq(r.picks.find((p) => p.sku === "KK-1005")?.lever, "ebay_ads");
});

check("named best_offer forces ebay_best_offer; review change to ads is honored, skipped review is not", () => {
  const rows = ROWS();
  rows[1] = D("KK-1002", "fees", "best_offer", 2);
  eq(run(rows).picks.find((p) => p.sku === "KK-1002")?.lever, "ebay_best_offer");
  rows[3].review_status = "changed"; rows[3].reviewed_lever = "ads";
  eq(run(rows).picks.find((p) => p.sku === "KK-1004")?.lever, "ebay_ads");
  rows[3].review_status = "skipped";
  eq(run(rows).picks.find((p) => p.sku === "KK-1004")?.lever, "ebay_price");
});

check("non-money reviewed lever (photos) is skipped", () => {
  const r = run(ROWS());
  if (r.picks.some((p) => p.sku === "KK-1007")) throw new Error("photos listing picked");
  eq(r.skipped.lever_photos, 1);
});

check("site price only when on site: on-site price lever gets matching site_price; not-on-site price lever does not", () => {
  const r = run(ROWS());
  const s1 = r.picks.find((p) => p.sku === "KK-1001" && p.channel === "site");
  eq(s1 && s1.lever, "site_price");
  if (r.picks.some((p) => p.sku === "KK-1004" && p.channel === "site")) throw new Error("site price for not-on-site listing");
});

check("site price skipped when on site but reviewed lever is ads", () => {
  const r = run(ROWS());
  if (r.picks.some((p) => p.sku === "KK-1003" && p.channel === "site")) throw new Error("site price on ads lever");
  eq(r.skipped.site_price_lever_ads, 1);
  eq(r.picks.find((p) => p.sku === "KK-1003" && p.channel === "ebay")?.lever, "ebay_ads");
});

check("site-only product (no active eBay listing) never gets site price", () => {
  const r = run(ROWS());
  if (r.picks.some((p) => p.sku === "KK-2001")) throw new Error("site-only picked");
  eq(r.skipped.no_diagnosis_row, 1);
});

check("label-pending hold: label_pending cause opens no money write", () => {
  const r = run(ROWS());
  if (r.picks.some((p) => p.sku === "KK-1006")) throw new Error("label_pending listing picked");
});

check("label-pending hold: unlabeled profit with a profit cause opens no profit-cause money write", () => {
  const rows = ROWS();
  rows[1] = D("KK-1002", "ad_cost", "ads", 2, { label_status: "pending" });
  rows[3] = D("KK-1004", "under_floor", "price", 4, { hold_reason: "label_pending" });
  const r = run(rows);
  if (r.picks.some((p) => p.sku === "KK-1002" || p.sku === "KK-1004")) throw new Error("profit-cause money write opened on unlabeled profit");
  eq(r.skipped.label_pending_profit, 2);
});

check("label-pending note does not block a non-profit (funnel) money lever", () => {
  const rows = ROWS();
  rows[2] = D("KK-1003", "low_impressions", "ads", 3, { on_site: true, label_status: "pending", hold_reason: "label_pending" });
  eq(run(rows).picks.find((p) => p.sku === "KK-1003" && p.channel === "ebay")?.lever, "ebay_ads");
});

check("order follows reviewed diagnosis rank (eBay before its matching site price), inside the existing pool", () => {
  const r = run(ROWS());
  eq(r.picks.map(key), ["KK-1001:ebay:ebay_price", "KK-1001:site:site_price", "KK-1002:ebay:ebay_ads", "KK-1003:ebay:ebay_ads", "KK-1004:ebay:ebay_price", "KK-1005:ebay:ebay_ads"]);
  const rows = ROWS();
  rows[4].review_status = "changed"; rows[4].reviewed_rank = 0;
  eq(run(rows).picks.map((p) => p.sku)[0], "KK-1005");
  eq(run(ROWS(), 2).picks.length, 2);
});

check("missing diagnosis (no rows today) holds the money run", () => {
  const r = run([]);
  eq(r.held && r.held.reason, "no_diagnosis_today"); eq(r.picks.length, 0);
});

check("unreadable diagnosis holds the money run", () => {
  const r = run(null);
  eq(r.held && r.held.reason, "diagnosis_unreadable"); eq(r.picks.length, 0);
});

check("one active listing without today's diagnosis holds the money run", () => {
  const r = run(ROWS().filter((d) => d.sku !== "KK-1004"));
  eq(r.held && r.held.reason, "missing_diagnosis"); eq(r.held.missing, ["KK-1004"]); eq(r.picks.length, 0);
});

check("protected do-not-list listing and site-only product without a row are not 'missing'", () => {
  eq(M.moneyDiagnosisHold(ROWS(), PRODUCTS), null);
});

check("family freeze on the money lever and one open experiment still hold", () => {
  const rows = ROWS();
  rows[0].evidence = { family_frozen_levers: ["price"] };
  rows[1].evidence = { open_experiment: { lever: "ads" } };
  const r = run(rows);
  if (r.picks.some((p) => p.sku === "KK-1001" || p.sku === "KK-1002")) throw new Error("frozen / open experiment picked");
  eq([r.skipped.family_freeze, r.skipped.open_experiment], [2, 1]);
});

check("plan 54 nightly picker still builds picks the consumer can read (shape check)", () => {
  eq(typeof N.buildPriceNightlyCandidates, "function");
  if (!(POOL >= 3)) throw new Error("pool");
});

check("pulse: money run loads diagnosis, holds before settle, builds full pick list, filters to reviewed money lever", () => {
  const start = PULSE.indexOf("async function runPriceOfferOptimize(");
  const end = PULSE.indexOf("// END brain/54-price-ads-offer-optimizer phase 5", start);
  const body = PULSE.slice(start, end);
  const iHold = body.indexOf("if (diagHold)");
  const iSettle = body.indexOf('action: "settle"');
  if (!(iHold > 0 && iSettle > iHold)) throw new Error("hold must come before settle");
  if (!/loadMoneyDiagnoses\(service, diagDate\)/.test(body)) throw new Error("diagnosis not loaded");
  if (!/moneyDiagnosisHold\(/.test(body)) throw new Error("hold not checked");
  if (!/applyMoneyDiagnosis\(/.test(body)) throw new Error("picks not filtered");
  if (!/moneyProducts, PRICE_NIGHTLY_CANDIDATE_POOL\);/.test(body)) throw new Error("existing candidate pool not passed");
  if (!/written: 0, items: \[\], failures: runFailures,/.test(body)) throw new Error("hold response");
  if (!/diagnosis_skipped: diagnosisSkipped,/.test(body)) throw new Error("diagnosis_skipped missing");
});

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
