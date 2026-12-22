// KK Brain plan 72 phase 5 selftest: growthWinnerCore (proven converter, stock / rank guards, ad boost). Pure, no DB.
import { isProvenConverter, stockGuard, rankGuard, planAdBoost, rankAdBoosts, growthRankScore } from "../../supabase/functions/_shared/growthWinnerCore.ts";

let pass = 0, fail = 0;
function ok(name, cond, detail) {
  if (cond) { pass++; console.log("PASS " + name); }
  else { fail++; console.log("FAIL " + name + (detail ? " :: " + detail : "")); }
}
const NOW = "2026-12-22";
const dayAgo = (n) => new Date(Date.parse(NOW + "T00:00:00Z") - n * 86400000).toISOString().slice(0, 10);

const cfgOn = { winner_ad_enabled: true, winner_ad_max_rate_pct: 8 };
const exposure = { exposureSumPct: 228, exposureBaselinePct: 215, now: NOW };
const winner = (over = {}) => ({
  sku: "KK-0016", listing_id: "L1", ctr_usable: true, smoothed_search_ctr: 0.02, p75_search_ctr: 0.016,
  sales_30d: 3, qty_available: 10, units_30d: 3, ebay_do_not_list: false, backorder: false,
  price_cents: 2500, floor: { landedUsd: 5, labelUsd: 4 },
  organic_rank: 8, rank_observed_on: dayAgo(0), priority_score: 10, demand_tier: "balanced", ...over,
});

// proven converter
ok("proven converter qualifies", isProvenConverter(winner(), {}).ok, JSON.stringify(isProvenConverter(winner(), {})));
ok("dead listing (0 sales) not proven", !isProvenConverter(winner({ sales_30d: 0 }), {}).ok);
ok("ctr below p75 not proven", !isProvenConverter(winner({ smoothed_search_ctr: 0.01 }), {}).ok);
ok("unusable ctr not proven", !isProvenConverter(winner({ ctr_usable: false }), {}).ok);
ok("do-not-list not proven", !isProvenConverter(winner({ ebay_do_not_list: true }), {}).ok);
ok("unknown do-not-list fails closed", !isProvenConverter(winner({ ebay_do_not_list: null }), {}).ok);
ok("frozen coin sku not proven", !isProvenConverter(winner({ sku: "KK-0067" }), {}).ok);
ok("open ads experiment not proven", !isProvenConverter(winner({ open_ads_experiment: true }), {}).ok);
ok("missing cost not proven", !isProvenConverter(winner({ floor: null }), {}).ok);

// stock guard
const s2 = stockGuard(2, 0, {}); ok("stock 2 units refused", !s2.ok && s2.reason === "stock_low", JSON.stringify(s2));
const s3 = stockGuard(3, 1, {}); ok("stock 3 units pass", s3.ok, JSON.stringify(s3));
const s10 = stockGuard(10, 30, {}); ok("stock 10 units but 10 days of stock refused", !s10.ok && s10.reason === "days_of_stock_low", JSON.stringify(s10));
const s0 = stockGuard(3, 0, {}); ok("stock zero velocity passes", s0.ok, JSON.stringify(s0));
const su = stockGuard(null, 0, {}); ok("stock unknown quantity refused", !su.ok && su.reason === "qty_unknown", JSON.stringify(su));
ok("stock unknown velocity refused", !stockGuard(10, null, {}).ok);

// rank guard
const r2g = rankGuard(2, dayAgo(0), NOW, {}); ok("rank 2 refused organic_top3", !r2g.ok && r2g.reason === "organic_top3", JSON.stringify(r2g));
ok("rank 4 passes", rankGuard(4, dayAgo(0), NOW, {}).ok);
ok("rank 25 passes", rankGuard(25, dayAgo(1), NOW, {}).ok);
ok("rank 3 refused", !rankGuard(3, dayAgo(0), NOW, {}).ok);
const r26 = rankGuard(26, dayAgo(0), NOW, {}); ok("rank 26 refused", !r26.ok && r26.reason === "rank_beyond_max", JSON.stringify(r26));
const ra = rankGuard(null, dayAgo(0), NOW, {}); ok("rank absent refused", !ra.ok && ra.reason === "rank_absent", JSON.stringify(ra));
const ro = rankGuard(10, dayAgo(10), NOW, {}); ok("rank 10 days old refused", !ro.ok && ro.reason === "rank_stale", JSON.stringify(ro));
ok("rank 7 days old passes", rankGuard(10, dayAgo(7), NOW, {}).ok);

// ad boost
const b = planAdBoost(winner(), 4, cfgOn, exposure);
ok("boost proposed for proven converter", b.ok && b.proposed_rate_pct === 6, JSON.stringify(b));
ok("boost carries evidence", b.ok && b.evidence.smoothed_search_ctr === 0.02 && b.evidence.sales_30d === 3 && b.evidence.organic_rank === 8 && b.evidence.qty_available === 10, JSON.stringify(b.evidence));
const boff = planAdBoost(winner(), 4, { winner_ad_max_rate_pct: 8 }, exposure);
ok("flag off refuses", !boff.ok && boff.reasons.includes("winner_ad_disabled"), JSON.stringify(boff.reasons));
const bnull = planAdBoost(winner(), 4, { winner_ad_enabled: true, winner_ad_max_rate_pct: null }, exposure);
ok("ceiling NULL refuses", !bnull.ok && bnull.reasons.includes("ceiling_null"), JSON.stringify(bnull.reasons));
const bdead = planAdBoost(winner({ sales_30d: 0 }), 4, cfgOn, exposure);
ok("dead listing never boosted", !bdead.ok && bdead.proposed_rate_pct === null, JSON.stringify(bdead.reasons));
const bfloor = planAdBoost(winner({ price_cents: 1300, floor: { landedUsd: 5, labelUsd: 4 } }), 4, cfgOn, exposure);
ok("profit below floor after fee refused", !bfloor.ok && bfloor.reasons.includes("winner:profit_below_floor"), JSON.stringify(bfloor.reasons));
const bexp = planAdBoost(winner(), 4, cfgOn, { ...exposure, exposureSumPct: 236.5 });
ok("exposure at limit refuses", !bexp.ok && bexp.reasons.includes("exposure_cap"), JSON.stringify(bexp.reasons));
const bexpOk = planAdBoost(winner(), 4, cfgOn, { ...exposure, exposureSumPct: 234.5 });
ok("exposure with exactly 2 points headroom passes", bexpOk.ok, JSON.stringify(bexpOk.reasons));
ok("no exposure baseline refuses", !planAdBoost(winner(), 4, cfgOn, { ...exposure, exposureBaselinePct: null }).ok);
const bceil = planAdBoost(winner(), 4, { winner_ad_enabled: true, winner_ad_max_rate_pct: 5 }, exposure);
ok("ceiling caps raise at 5", bceil.ok && bceil.proposed_rate_pct === 5, JSON.stringify(bceil));
ok("already at ceiling refuses", !planAdBoost(winner(), 8, cfgOn, exposure).ok);
ok("plan 54 10% max respected", !planAdBoost(winner(), 9, { winner_ad_enabled: true, winner_ad_max_rate_pct: 10 }, exposure).ok);
ok("stock guard blocks boost (2 units)", !planAdBoost(winner({ qty_available: 2 }), 4, cfgOn, exposure).ok);
ok("rank guard blocks boost (rank 2)", planAdBoost(winner({ organic_rank: 2 }), 4, cfgOn, exposure).reasons.includes("rank_guard:organic_top3"));
ok("protected campaign refuses", !planAdBoost(winner({ campaign_protected: true }), 4, cfgOn, exposure).ok);
ok("do-not-list never boosted", !planAdBoost(winner({ ebay_do_not_list: true }), 4, cfgOn, exposure).ok);

// ranking
const hi = planAdBoost(winner({ sku: "KK-A", demand_tier: "high_demand" }), 4, cfgOn, exposure);
const cr = planAdBoost(winner({ sku: "KK-B", demand_tier: "crowded" }), 4, cfgOn, exposure);
const ranked = rankAdBoosts([cr, hi]);
ok("crowded ranked after high_demand", ranked[0].sku === "KK-A" && ranked[1].sku === "KK-B", JSON.stringify(ranked.map((x) => [x.sku, x.growth_rank_score])));
ok("growth_rank_score weights 1.5 / 1.0 / 0.5", growthRankScore(10, "high_demand") === 15 && growthRankScore(10, "balanced") === 10 && growthRankScore(10, "crowded") === 5);
ok("missing / stale demand tier neutral 1.0", growthRankScore(10, null) === 10 && growthRankScore(10, "high_demand", {}, true) === 10);

console.log("\n72-growth-winner-selftest: " + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
