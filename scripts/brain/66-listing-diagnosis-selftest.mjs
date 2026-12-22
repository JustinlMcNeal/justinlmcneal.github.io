#!/usr/bin/env node
// KK Brain plan 66 listing diagnosis -- phase 4-5 selftest (pure diagnosis, rank, fail-closed rules).
// Module: supabase/functions/_shared/listingDiagnosisCore.ts. Pure. No network, eBay, model, or DB.
// Run: node scripts/brain/66-listing-diagnosis-selftest.mjs
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const MOD_PATH = join(ROOT, "supabase", "functions", "_shared", "listingDiagnosisCore.ts");
const SRC = readFileSync(MOD_PATH, "utf8");
const D = await import(pathToFileURL(MOD_PATH).href);

let failed = 0, passed = 0;
const out = [];
function check(name, fn) {
  try { if (fn() === false) throw new Error("assertion false"); passed++; out.push("ok   " + name); }
  catch (e) { failed++; out.push("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m ? m + ": " : "") + JSON.stringify(a) + " != " + JSON.stringify(b)); };

// Healthy baseline: stock matches, price over floor with good profit, healthy funnel.
const base = (x = {}) => ({
  sku: "KK-1013", ebay_listing_id: "111", ebay_qty: 3, kk_stock: 3,
  price_usd: 20, floor_usd: 15, profit_per_unit_usd: 6, on_site: true,
  traffic: { impressions_30d: 900, impressions_low: 200, ctr: 0.012, cohort_ctr: 0.01, views_30d: 60, sales_30d: 2, clicks_30d: 11, min_clicks: 10 },
  ...x,
});
const dx = (x) => D.diagnoseListing(base(x));

check("purity: only pure local sibling imports; no node:, no Deno, no fetch", () => {
  for (const m of SRC.matchAll(/^\s*import\b[\s\S]*?from\s+["']([^"']+)["']/gm)) {
    if (!m[1].startsWith("./")) throw new Error("non-local import: " + m[1]);
  }
  if (/node:|Deno\.|\bfetch\(/.test(SRC)) throw new Error("node/Deno/fetch");
});
check("every CAUSES.md cause in contract list", () => {
  for (const c of ["under_floor","ad_cost","label_cost","fees","thin_profit_hold","low_ctr","low_impressions","category_or_specifics","stock_mismatch","open_experiment","label_pending","healthy","low_conversion","visibility_first"]) if (!D.CAUSES.includes(c)) throw new Error(c);
});
check("every cause lever inside locked lever set", () => {
  for (const c of D.CAUSES) for (const lv of D.CAUSE_LEVERS[c]) if (!D.LEVERS.includes(lv)) throw new Error(c + ":" + lv);
});
check("healthy listing -> healthy / none", () => { const d = dx(); eq([d.cause, d.lever], ["healthy", "none"]); });

// Cause and lever pick, funnel order.
check("low impressions -> title", () => { const d = dx({ traffic: { ...base().traffic, impressions_30d: 50 } }); eq([d.cause, d.lever], ["low_impressions", "title"]); });
check("low impressions + title frozen + profit ok -> ads", () => { const d = dx({ family_frozen_levers: ["title"], traffic: { ...base().traffic, impressions_30d: 50 } }); eq([d.cause, d.lever], ["low_impressions", "ads"]); });
check("low impressions + title frozen + profit thin -> none (no ads)", () => { const d = dx({ profit_per_unit_usd: 1, floor_usd: 10, family_frozen_levers: ["title"], newest_sale: { label_known: false }, traffic: { ...base().traffic, impressions_30d: 50 } }); eq([d.cause, d.lever], ["low_impressions", "none"]); });
check("category weak -> category", () => { const d = dx({ category_weak: true }); eq([d.cause, d.lever], ["category_or_specifics", "category"]); });
check("specifics missing (category frozen) -> item_specifics", () => { const d = dx({ specifics_missing: true, family_frozen_levers: ["category"] }); eq([d.cause, d.lever], ["category_or_specifics", "item_specifics"]); });
check("low CTR -> photos", () => { const d = dx({ traffic: { ...base().traffic, ctr: 0.004 } }); eq([d.cause, d.lever], ["low_ctr", "photos"]); });
check("low CTR on too few clicks is not judged", () => { const d = dx({ traffic: { ...base().traffic, ctr: 0.004, clicks_30d: 3 } }); eq(d.cause, "healthy"); });
check("200+ views, no sales -> conversion before click", () => { const d = dx({ traffic: { ...base().traffic, ctr: 0.004, views_30d: 250, sales_30d: 0 } }); eq([d.cause, d.lever], ["low_conversion", "description"]); });
check("strong CTR on low impressions -> conversion lever + visibility flag", () => { const d = dx({ traffic: { ...base().traffic, impressions_30d: 50, ctr: 0.03 } }); eq([d.cause, d.lever, d.flags], ["low_conversion", "description", ["visibility"]]); });
check("conversion price only when not best total cost", () => {
  const fz = ["description", "photos", "item_specifics", "best_offer"];
  const t = { ...base().traffic, views_30d: 250, sales_30d: 0 };
  eq(dx({ family_frozen_levers: fz, traffic: t }).lever, "none");
  eq(dx({ family_frozen_levers: fz, traffic: t, price_not_best_total: true }).lever, "price");
});
check("plan 67 refused lever -> visibility_first", () => { const d = dx({ plan67_refused_levers: ["photos"], traffic: { ...base().traffic, ctr: 0.004 } }); eq([d.cause, d.lever], ["visibility_first", "category"]); });

// Profit rules.
check("under floor -> price raise toward floor, capped at 10%", () => { const d = dx({ price_usd: 10, floor_usd: 15, profit_per_unit_usd: 0.5 }); eq([d.cause, d.lever, d.proposed_price_usd], ["under_floor", "price", 11]); });
check("under floor raise stops at floor", () => { const d = dx({ price_usd: 14.5, floor_usd: 15, profit_per_unit_usd: 1 }); eq(d.proposed_price_usd, 15); });
check("thin profit does not cut price", () => {
  const d = dx({ price_usd: 16, floor_usd: 15, profit_per_unit_usd: 1.2 });
  eq(d.cause, "thin_profit_hold"); if (d.lever === "price") throw new Error("price lever on thin profit");
  eq(d.lever, "ads");
  const d2 = dx({ price_usd: 16, floor_usd: 15, profit_per_unit_usd: 1.2, family_frozen_levers: ["ads"] });
  eq(d2.lever, "pack"); // plan 70: multi_buy is hygiene, never a diagnosis lever
  const d3 = dx({ price_usd: 16, floor_usd: 15, profit_per_unit_usd: 1.2, family_frozen_levers: ["ads", "multi_buy", "pack"] });
  eq(d3.lever, "none");
});
check("losing labeled sale is never healthy", () => {
  const d = dx({ newest_sale: { label_known: true, profit_usd: -1.5, ad_fee_usd: 0.4, label_cost_usd: 5.2, shipping_charged_usd: 1, fees_usd: 2.6 } });
  if (d.cause === "healthy") throw new Error("healthy"); eq([d.cause, d.lever, d.needs_me], ["label_cost", "price", true]);
});
check("losing labeled sale: ad fee biggest -> ad_cost / ads", () => { const d = dx({ newest_sale: { label_known: true, profit_usd: -0.8, ad_fee_usd: 3, label_cost_usd: 4, shipping_charged_usd: 4, fees_usd: 2 } }); eq([d.cause, d.lever], ["ad_cost", "ads"]); });
check("losing labeled sale: fees biggest -> fees / price", () => { const d = dx({ newest_sale: { label_known: true, profit_usd: -0.2, ad_fee_usd: 0, label_cost_usd: 4, shipping_charged_usd: 4, fees_usd: 2.7 } }); eq([d.cause, d.lever], ["fees", "price"]); });
check("losing labeled sale + open experiment -> cause kept, lever none, needs me", () => {
  const d = dx({ open_experiment: { lever: "title" }, newest_sale: { label_known: true, profit_usd: -1, ad_fee_usd: 2, fees_usd: 1 } });
  eq([d.cause, d.lever, d.needs_me, d.hold_notes.includes("open_experiment")], ["ad_cost", "none", true, true]);
});
check("unlabeled sale stays label_pending, not a loss", () => {
  const d = dx({ newest_sale: { label_known: false, profit_usd: -3 } });
  eq([d.cause, d.lever, d.needs_me], ["label_pending", "none", false]);
});
check("unlabeled sale: profit causes wait even when under floor", () => {
  const d = dx({ price_usd: 10, floor_usd: 15, newest_sale: { label_known: false, profit_usd: -3 } });
  eq([d.cause, d.lever], ["label_pending", "none"]);
});
check("unlabeled sale: funnel cause can still be named", () => {
  const d = dx({ newest_sale: { label_known: false }, traffic: { ...base().traffic, impressions_30d: 40 } });
  eq([d.cause, d.lever, d.hold_notes.includes("label_pending")], ["low_impressions", "title", true]);
});

// Holds.
check("stock mismatch -> hold, lever none", () => { eq([dx({ ebay_qty: 3, kk_stock: 1 }).cause, dx({ ebay_qty: 3, kk_stock: 1 }).lever], ["stock_mismatch", "none"]); });
check("stock zero -> stock_mismatch", () => { eq(dx({ ebay_qty: 0, kk_stock: 0 }).cause, "stock_mismatch"); });
check("open experiment holds", () => { const d = dx({ open_experiment: { lever: "photos" }, traffic: { ...base().traffic, impressions_30d: 40 } }); eq([d.cause, d.lever], ["open_experiment", "none"]); });
check("family freeze blocks that lever, next unfrozen lever named", () => { const d = dx({ family_frozen_levers: ["photos"], traffic: { ...base().traffic, ctr: 0.004 } }); eq([d.cause, d.lever], ["low_ctr", "title"]); });
check("family freeze on every lever of cause -> none", () => { const d = dx({ family_frozen_levers: ["photos", "title"], traffic: { ...base().traffic, ctr: 0.004 } }); eq(d.lever, "none"); });
check("teach_only family member gets lever none", () => { const d = dx({ sku: "KK-0067", family_role: "teach_only", traffic: { ...base().traffic, ctr: 0.004 } }); eq([d.cause, d.lever], ["low_ctr", "none"]); });

// Protected: DNL, backorder, coin freeze, doubt.
for (const [n, x] of [["ebay_do_not_list", { ebay_do_not_list: true }], ["site_only_backorder", { site_only_backorder: true }], ["coin_freeze", { sku: "KK-0034B" }], ["protection_unknown", { protection_unknown: true }]]) {
  check("protected " + n + " -> excluded, lever none", () => { const d = dx({ ...x, price_usd: 10, floor_usd: 15 }); eq([d.excluded, d.lever, d.hold_notes[0]], [true, "none", "protected:" + n]); });
}

// Group = one listing.
check("variation group collapses to one diagnosis", () => {
  const rows = ["KK-2001", "KK-2002", "KK-2003"].map((s) => base({ sku: s, item_group_key: "G1", ebay_listing_id: "222" }));
  rows.push(base({ sku: "KK-3000", ebay_listing_id: "333" }));
  const ds = D.diagnoseCatalog(rows); eq(ds.length, 2);
});
check("group with one DNL member is excluded", () => {
  const rows = [base({ sku: "KK-2001", item_group_key: "G1" }), base({ sku: "KK-2002", item_group_key: "G1", ebay_do_not_list: true })];
  const ds = D.diagnoseCatalog(rows); eq([ds.length, ds[0].excluded], [1, true]);
});
check("group with a frozen coin variation is excluded", () => {
  const ds = D.diagnoseCatalog([base({ sku: "KK-2001", item_group_key: "G2" }), base({ sku: "KK-0054", item_group_key: "G2" })]); eq(ds[0].excluded, true);
});

// Write gate.
check("write gate: named lever allowed", () => { const l = base({ traffic: { ...base().traffic, ctr: 0.004 } }); const d = D.diagnoseListing(l); eq(D.canWriteLever(d, l, "photos").allow, true); });
check("write gate: other lever refused", () => { const l = base({ traffic: { ...base().traffic, ctr: 0.004 } }); const d = D.diagnoseListing(l); eq(D.canWriteLever(d, l, "title").reason, "not_named_lever"); });
check("write gate: missing diagnosis holds", () => { eq(D.canWriteLever(null, base(), "title").reason, "missing_diagnosis"); });
check("write gate: DNL refuses even with a stale diagnosis", () => {
  const l = base({ traffic: { ...base().traffic, ctr: 0.004 } }); const d = D.diagnoseListing(l);
  eq(D.canWriteLever(d, { ...l, ebay_do_not_list: true }, "photos").reason, "protected:ebay_do_not_list");
});
check("write gate: coin freeze refuses", () => { const l = base({ sku: "KK-0025" }); eq(D.canWriteLever(D.diagnoseListing(l), l, "title").allow, false); });
check("write gate: family freeze refuses", () => {
  const l = base({ traffic: { ...base().traffic, ctr: 0.004 } }); const d = D.diagnoseListing(l);
  eq(D.canWriteLever(d, { ...l, family_frozen_levers: ["photos"] }, "photos").reason, "family_freeze");
});
check("write gate: open experiment refuses", () => {
  const l = base({ traffic: { ...base().traffic, ctr: 0.004 } }); const d = D.diagnoseListing(l);
  eq(D.canWriteLever(d, { ...l, open_experiment: { lever: "title" } }, "photos").reason, "open_experiment");
});
check("site mirror only for price/photos when on site", () => {
  eq(dx({ price_usd: 10, floor_usd: 15, profit_per_unit_usd: 0.5 }).site_mirror, true);
  eq(dx({ price_usd: 10, floor_usd: 15, profit_per_unit_usd: 0.5, on_site: false }).site_mirror, false);
  eq(dx({ traffic: { ...base().traffic, impressions_30d: 50 } }).site_mirror, false);
});

// ---- Phase 5: rank, cap, hold, skip ----
const lowCtr = (sku, profit, sales, x = {}) => base({ sku, ebay_listing_id: "L" + sku, profit_per_unit_usd: profit, traffic: { ...base().traffic, ctr: 0.004, sales_30d: sales }, ...x });
const cat = () => [lowCtr("KK-3001", 3, 1), lowCtr("KK-3002", 8, 2), lowCtr("KK-3003", 5, 1), base({ sku: "KK-3004" }), lowCtr("KK-3005", 9, 1, { ebay_do_not_list: true })];
const order = (rs) => rs.filter((x) => x.rank !== null).map((x) => x.sku);
check("rank: catalog by expected profit desc", () => { eq(order(D.rankCatalog(cat())), ["KK-3002", "KK-3003", "KK-3001"]); });
check("rank: healthy and DNL get rank null", () => { const r = D.rankCatalog(cat()); eq(r.filter((x) => x.rank === null).map((x) => x.sku).sort(), ["KK-3004", "KK-3005"]); });
check("rank: under-floor raise counts toward expected profit", () => {
  const r = D.rankCatalog([lowCtr("KK-3101", 2, 1), base({ sku: "KK-3102", price_usd: 10, floor_usd: 15, profit_per_unit_usd: 0.5 })]);
  eq(order(r)[0], "KK-3102");
});
check("rank: variation group ranks once", () => {
  const r = D.rankCatalog([lowCtr("KK-3201", 4, 1, { item_group_key: "G9" }), lowCtr("KK-3202", 4, 1, { item_group_key: "G9" })]); eq(r.length, 1);
});
check("cap: takes top of rank for that lever", () => {
  const r = D.rankCatalog(cat()); const g = D.nightGate(true, ["KK-3001","KK-3002","KK-3003","KK-3004"], r);
  eq(D.takeCap(r, "photos", 2, g).map((x) => x.sku), ["KK-3002", "KK-3003"]);
});
check("cap: zero cap writes nothing; other lever empty", () => {
  const r = D.rankCatalog(cat()); const g = D.nightGate(true, [], r);
  eq([D.takeCap(r, "photos", 0, g).length, D.takeCap(r, "title", 5, g).length], [0, 0]);
});
check("cap: open experiment skipped, next in rank fills", () => {
  const rows = cat(); rows[1] = { ...rows[1], open_experiment: { lever: "title" } };
  const r = D.rankCatalog(rows); eq(D.takeCap(r, "photos", 1, D.nightGate(true, [], r)).map((x) => x.sku), ["KK-3003"]);
});
check("agent reorder with data reason applies", () => {
  const res = D.applyAgentReview(D.rankCatalog(cat()), { order: [{ sku: "KK-3001", reason: "CTR 0.4% vs cohort 1.0% on 30d" }] }, { usage_pct: 20 });
  eq([res.status, order(res.ranked)], ["applied", ["KK-3001", "KK-3002", "KK-3003"]]);
  eq(res.ranked[0].rank_source, "agent");
});
check("agent reorder without reason ignored", () => {
  const res = D.applyAgentReview(D.rankCatalog(cat()), { order: [{ sku: "KK-3001" }, { sku: "KK-3003", reason: "  " }] }, {});
  eq(order(res.ranked), ["KK-3002", "KK-3003", "KK-3001"]); eq(res.ignored, ["order:KK-3001:no_reason", "order:KK-3003:no_reason"]);
});
check("agent cannot rank a DNL or healthy listing", () => {
  const res = D.applyAgentReview(D.rankCatalog(cat()), { order: [{ sku: "KK-3005", reason: "x" }, { sku: "KK-3004", reason: "x" }] }, {});
  eq(order(res.ranked), ["KK-3002", "KK-3003", "KK-3001"]);
});
check("agent lever change needs reason and stays in cause levers", () => {
  const r = D.rankCatalog(cat());
  const res = D.applyAgentReview(r, { lever_changes: [{ sku: "KK-3002", lever: "title", reason: "photos tested 14d ago" }, { sku: "KK-3003", lever: "price", reason: "x" }, { sku: "KK-3001", lever: "title" }] }, {});
  const by = Object.fromEntries(res.ranked.map((x) => [x.sku, x.lever]));
  eq([by["KK-3002"], by["KK-3003"], by["KK-3001"]], ["title", "photos", "photos"]);
});
check("agent lever change refused when family-frozen", () => {
  const rows = cat(); rows[1] = { ...rows[1], family_frozen_levers: ["title"] };
  const res = D.applyAgentReview(D.rankCatalog(rows), { lever_changes: [{ sku: "KK-3002", lever: "title", reason: "r" }] }, {});
  eq(res.ranked.find((x) => x.sku === "KK-3002").lever, "photos");
});
check("skip at 70% usage keeps diagnosis lever and rank", () => {
  const r = D.rankCatalog(cat());
  const res = D.applyAgentReview(r, { order: [{ sku: "KK-3001", reason: "r" }], lever_changes: [{ sku: "KK-3002", lever: "title", reason: "r" }] }, { usage_pct: 70 });
  eq([res.status, res.skip_reason], ["skipped", "usage_70"]);
  eq(res.ranked.map((x) => [x.sku, x.rank, x.lever]), r.map((x) => [x.sku, x.rank, x.lever]));
});
check("skip in away mode keeps diagnosis lever and rank", () => {
  const r = D.rankCatalog(cat()); const res = D.applyAgentReview(r, { order: [{ sku: "KK-3001", reason: "r" }] }, { away: true, usage_pct: 10 });
  eq([res.status, res.skip_reason, order(res.ranked)], ["skipped", "away", order(r)]);
});
check("skip: writes still use diagnosis lever under cap", () => {
  const r = D.rankCatalog(cat()); const res = D.applyAgentReview(r, { order: [{ sku: "KK-3001", reason: "r" }] }, { usage_pct: 85 });
  eq(D.takeCap(res.ranked, "photos", 1, D.nightGate(true, [], res.ranked)).map((x) => x.sku), ["KK-3002"]);
});
check("hold: failed pass holds every listing write kind", () => {
  const g = D.nightGate(false, [], D.rankCatalog(cat()));
  eq(g.hold_all, true); for (const k of D.HELD_WRITE_KINDS) eq(D.writeKindHeld(k, g), true, k);
  eq(D.takeCap(D.rankCatalog(cat()), "photos", 5, g).length, 0);
});
check("hold: null diagnosis set holds", () => { eq(D.nightGate(true, ["KK-3001"], null).reason, "diagnosis_pass_failed"); });
check("hold: active listing missing diagnosis holds", () => {
  const r = D.rankCatalog(cat()); const g = D.nightGate(true, ["KK-3001", "KK-9999"], r);
  eq([g.hold_all, g.reason, g.missing], [true, "missing_diagnosis", ["KK-9999"]]); eq(D.takeCap(r, "photos", 5, g).length, 0);
});
check("hold: group variation SKUs count as diagnosed", () => {
  const r = D.rankCatalog([lowCtr("KK-3201", 4, 1, { item_group_key: "G9" }), lowCtr("KK-3202", 4, 1, { item_group_key: "G9" })]);
  eq(D.nightGate(true, ["KK-3201", "KK-3202"], r).hold_all, false);
});
check("hold: qty sync, revive, seller offers, create not held", () => {
  const g = D.nightGate(false, [], null); for (const k of ["qty_sync", "revive", "seller_offer", "listing_create", "multi_buy"]) eq(D.writeKindHeld(k, g), false, k);
});

// Plan 71 phase 6: market comps add flags only (full cases in 71-diagnosis-market-selftest.mjs).
const mk71 = (x = {}) => ({ active_count: 30, active_median_landed: 1800, top10_n: 10, top10_median_landed: 2000, our_landed_cents: 2000, comps_age_days: 1, thin_market: false, sold_source: "none", ...x });
check("plan 71: no comps -> no evidence.market, low_ctr still photos", () => { const d = dx({ traffic: { ...base().traffic, ctr: 0.004 } }); eq([d.cause, d.lever, "market" in d.evidence], ["low_ctr", "photos", false]); });
check("plan 71: comps 10%+ above fresh Top-10 median -> priced_above_market, cause unchanged", () => { const d = dx({ market: mk71({ our_landed_cents: 2300 }) }); eq([d.cause, d.flags.includes("priced_above_market"), d.evidence.market.price_reference], ["healthy", true, "top10"]); });
check("plan 71: thin comps never set priced_above_market", () => { const d = dx({ market: mk71({ our_landed_cents: 2300, thin_market: true }) }); eq(d.flags.includes("priced_above_market"), false); });
check("plan 71: cause and lever lists unchanged", () => { eq([D.CAUSES.length, D.LEVERS.length, D.CAUSE_LEVERS.low_ctr], [14, 11, ["photos", "title"]]); });

// visibility_first fallback trap: variation groups skip category (category_auto always refuses them).
const vfLow = { plan67_refused_levers: ["photos"], traffic: { ...base().traffic, ctr: 0.004 } };
check("visibility_first on a variation group -> item_specifics, not category", () => {
  const d = dx({ ...vfLow, item_group_key: "KK-0014-GROUP" });
  eq([d.cause, d.lever], ["visibility_first", "item_specifics"]);
  if (!d.hold_notes.includes("variation_group_category_skipped")) throw new Error("missing note: " + JSON.stringify(d.hold_notes));
});
check("visibility_first on a single still -> category", () => {
  const d = dx(vfLow);
  eq([d.cause, d.lever], ["visibility_first", "category"]);
  if (d.hold_notes.includes("variation_group_category_skipped")) throw new Error("unexpected note");
});
check("visibility_first variation group with item_specifics frozen -> title", () => {
  const d = dx({ ...vfLow, item_group_key: "KK-0014-GROUP", family_frozen_levers: ["item_specifics"] });
  eq([d.cause, d.lever], ["visibility_first", "title"]);
});
check("category_or_specifics cause unchanged for variation groups", () => {
  const d = dx({ item_group_key: "KK-0014-GROUP", category_weak: true });
  eq([d.cause, d.lever], ["category_or_specifics", "category"]);
});

console.log(out.join("\n"));
console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);

