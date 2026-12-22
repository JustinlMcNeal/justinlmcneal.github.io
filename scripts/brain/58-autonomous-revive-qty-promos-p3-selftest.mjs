#!/usr/bin/env node
// KK Brain plan 58 phase 3 -- qty lower + multi-buy self-test (pure; no network/DB/eBay).
// Run: node scripts/brain/58-autonomous-revive-qty-promos-p3-selftest.mjs
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SH = join(ROOT, "supabase", "functions", "_shared");
const M = await import(pathToFileURL(join(SH, "brainQtyMultiBuyCore.ts")).href);
const SRC = readFileSync(join(SH, "brainQtyMultiBuyCore.ts"), "utf8");
let failed = 0, passed = 0;
function check(name, fn) { try { if (fn() === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); } catch (e) { failed++; console.log("FAIL " + name + ": " + (e?.message ?? e)); } }
const qrow = (o = {}) => ({ sku: "KK-T1", product_code: "KK-T1", sellable: 1, ebay_qty: 3, sync_action: "update_qty", ebay_do_not_list: false, site_only_backorder: false, ...o });
const mb = (o = {}) => ({ sku: "KK-T1", ebay_do_not_list: false, site_only_backorder: false, is_variation: false, ebay_price_cents: 2000, cpi_usd: 5, weight_g: 50, ad_rate_pct: 3, sellable: 4, sold_30d: 0, ...o });
// find a SKU outside / inside the holdback for deterministic tests
const outs = [], ins = [];
for (let i = 1; i < 200 && (outs.length < 3 || ins.length < 3); i++) { const s = "KK-H" + i; (M.isHoldback(s) ? ins : outs).push(s); }

// qty lower
check("ebay>sellable lowers to sellable", () => { const r = M.planQtyLowers([qrow()]); return r.lowers.length === 1 && r.lowers[0].target === 1 && r.lowers[0].ebay_qty === 3; });
check("sellable 0 lowers to 0", () => M.planQtyLowers([qrow({ sellable: 0 })]).lowers[0].target === 0);
check("never raises (ebay<sellable)", () => M.planQtyLowers([qrow({ sellable: 9, ebay_qty: 2 })]).lowers.length === 0);
check("equal => nothing", () => M.planQtyLowers([qrow({ sellable: 3, ebay_qty: 3 })]).lowers.length === 0);
check("every plan target <= sellable < ebay", () => M.planQtyLowers([qrow(), qrow({ sellable: 0 }), qrow({ sellable: 2, ebay_qty: 5 })]).lowers.every((l) => l.target <= l.sellable && l.target < l.ebay_qty));
check("unknown qty skipped", () => M.planQtyLowers([qrow({ ebay_qty: null })]).skips[0].reason === "qty_unknown");
check("do-not-list / unknown flag skipped", () => M.planQtyLowers([qrow({ ebay_do_not_list: true }), qrow({ ebay_do_not_list: null })]).lowers.length === 0);
check("backorder skipped", () => M.planQtyLowers([qrow({ site_only_backorder: true })]).skips[0].reason === "backorder_site_only");
check("non-lower sync action skipped", () => M.planQtyLowers([qrow({ sync_action: "none" })]).lowers.length === 0);
check("variation_update_qty route kept", () => M.planQtyLowers([qrow({ sync_action: "variation_update_qty" })]).lowers[0].route === "variation_update_qty");
check("core has no raise path", () => !/raise_qty|ebay_qty_raise/.test(SRC.replace(/never raise|never raises|A raise/gi, "")));

// holdback
check("holdback deterministic", () => M.isHoldback("KK-0001") === M.isHoldback("kk-0001"));
check("holdback ~20% of 1000 synthetic SKUs", () => { let c = 0; for (let i = 0; i < 1000; i++) if (M.isHoldback("KK-" + i)) c++; return c > 150 && c < 250; });
// Plan 70 phase 6: multi-buy is hygiene, so a holdback-bucket SKU is planned like any other (no control group).
check("plan 70: holdback-bucket SKU is planned, not control", () => { const p = M.pickMultiBuy(mb({ sku: ins[0] })); return p.status === "plan" && p.pct >= 5; });

// multi-buy
check("eligible SKU planned with tier, pct 5..10", () => { const p = M.pickMultiBuy(mb({ sku: outs[0] })); return p.status === "plan" && [2, 3].includes(p.tier) && p.pct >= 5 && p.pct <= 10; });
check("per-unit price after discount clears floor", () => { const p = M.pickMultiBuy(mb({ sku: outs[0] })); return p.floor_ok === true && p.unit_profit_usd >= 2; });
check("thin margin => skip floor_no_room", () => M.pickMultiBuy(mb({ sku: outs[0], cpi_usd: 12 })).reason === "floor_no_room_at_5pct");
check("pct steps down to clear floor", () => { const hi = M.pickMultiBuy(mb({ sku: outs[0], sellable: 8, ebay_price_cents: 1600, cpi_usd: 6.2 })); return hi.status !== "plan" || M.unitFloor(mb({ ebay_price_cents: 1600, cpi_usd: 6.2 }), hi.pct).ok; });
check("fast seller gets smallest nudge (5%)", () => M.pickMultiBuy(mb({ sku: outs[0], sold_30d: 5 })).pct === 5);
check("slow + deep stock gets larger pct", () => M.pickMultiBuy(mb({ sku: outs[0], sellable: 8, sold_30d: 0 })).pct >= 8);
check("competitor above-median lifts pct (cap 10)", () => { const p = M.pickMultiBuy(mb({ sku: outs[0], sold_30d: 5, comp_median_cents: 1800, comp_count: 3 })); return p.pct >= 10 || p.pct === 10; });
check("no comp data noted", () => M.pickMultiBuy(mb({ sku: outs[0] })).data.comp === "no_comp_data");
check("tier 3 only deep stock + slow + cheap", () => M.pickMultiBuy(mb({ sku: outs[0], sellable: 8, ebay_price_cents: 1200, cpi_usd: 2 })).tier === 3 && M.pickMultiBuy(mb({ sku: outs[0], sellable: 3 })).tier === 2);
check("stock <2 skipped", () => M.pickMultiBuy(mb({ sku: outs[0], sellable: 1 })).reason === "stock_below_2");
for (const s of ["KK-0025", "KK-0034"]) check("frozen adult coin " + s + " skipped", () => M.pickMultiBuy(mb({ sku: s })).reason === "frozen_coin");
check("sellable elephant not frozen for multi-buy", () => M.pickMultiBuy(mb({ sku: "KK-0067" })).reason !== "frozen_coin");
check("do-not-list / unknown skipped", () => M.pickMultiBuy(mb({ ebay_do_not_list: true })).reason === "ebay_do_not_list" && M.pickMultiBuy(mb({ ebay_do_not_list: null })).reason === "ebay_do_not_list");
check("backorder skipped", () => M.pickMultiBuy(mb({ site_only_backorder: true })).reason === "backorder_site_only");
check("multi-variation clean skip", () => M.pickMultiBuy(mb({ is_variation: true })).reason === "multi_variation_skip");
check("one active change: open experiment / revive / price lever / existing promo skip", () => ["open_experiment", "open_revive", "open_price_lever", "has_volume_promo"].every((k) => M.pickMultiBuy(mb({ [k]: true })).status === "skip"));
// plan 58 fix: existing eBay group discount (charms buy 2+) covers a listing even when ebay_volume_promo_id is null
check("existing eBay group discount (charms buy 2+, KK-0023) counts as already has multi-buy", () => {
  const charms = { status: "applied", created_at: "2026-12-09T00:00:00Z",
    after_text: JSON.stringify({ group_key: "charms", promotion_id: "1116564059707@EBAY_US", member_product_ids: ["p-kk-0023", "p-kk-0059"],
      snapshot: { inventoryCriterion: { listingIds: ["377590225264", "377300355552"] } } }) };
  const cov = M.groupDiscountCoverage([charms]);
  const hit = M.coveredByGroupDiscount(cov, "p-kk-0023", null) && M.coveredByGroupDiscount(cov, "other-id", "377300355552") && !M.coveredByGroupDiscount(cov, "p-other", "111");
  return hit && M.pickMultiBuy(mb({ sku: "KK-0023", has_volume_promo: M.coveredByGroupDiscount(cov, "p-kk-0023", "377590225264") })).reason === "already_has_multi_buy";
});
check("undone group discount still covers its members (prior promotion restored)", () => {
  const cov = M.groupDiscountCoverage([
    { status: "applied", created_at: "2026-12-09T00:00:00Z", after_text: JSON.stringify({ group_key: "g2", member_product_ids: ["px"] }) },
    { status: "undone", undo_of: "x", created_at: "2026-12-10T00:00:00Z", before_text: JSON.stringify({ group_key: "g2", member_product_ids: ["px"] }) }]);
  return M.coveredByGroupDiscount(cov, "px", null);
});
check("dry run reads group discounts for the skip", () => readFileSync(join(ROOT, "scripts/brain/58-qty-multibuy-p3-dry-run.mjs"), "utf8").includes("groupDiscountCoverage(groupActs)"));
check("cost unknown skipped", () => M.pickMultiBuy(mb({ cpi_usd: null })).reason === "cost_unknown");
check("volumeTiers shape", () => { const t = M.volumeTiers({ tier: 3, pct: 8 }); return t[0].minQuantity === 3 && t[0].percentOff === 8; });
check("act record uses plan 15 act + hygiene (plan 70: no experiment) + undo", () => { const r = M.multiBuyActRecord({ sku: "KK-T1", tier: 2, pct: 5 }); return r.act_type === "ebay_bundle_discount" && r.experiment === false && r.hygiene === true && /restores/.test(r.undo); });
// wiring facts
const SAFE = readFileSync(join(ROOT, "supabase/functions/brain-safe-act/index.ts"), "utf8");
check("existing ebay_qty_lower path + bundle volume actions present", () => SAFE.includes('"ebay_qty_lower"') && readFileSync(join(SH, "brainBundleAct.ts"), "utf8").includes("update_volume_discount"));
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

