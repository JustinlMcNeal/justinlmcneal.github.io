// KK Brain plan 72 phase 5 selftest: growthLifecycleCore (ad taper, margin recovery, fresh relist). Pure, no DB.
import { planAdTaper, planMarginRecovery, planFreshRelist } from "../../supabase/functions/_shared/growthLifecycleCore.ts";

let pass = 0, fail = 0;
function ok(name, cond, detail) {
  if (cond) { pass++; console.log("PASS " + name); }
  else { fail++; console.log("FAIL " + name + (detail ? " :: " + detail : "")); }
}
const LAST = "2026-12-29";
const dayAgo = (n) => new Date(Date.parse(LAST + "T00:00:00Z") - n * 86400000).toISOString().slice(0, 10);
const hist = (n, rank = 2, skip = []) => Array.from({ length: n }, (_, i) => i).filter((i) => !skip.includes(i)).map((i) => ({ observed_on: dayAgo(i), rank: typeof rank === "function" ? rank(i) : rank }));

const taperL = (over = {}) => ({ sku: "KK-0016", listing_id: "L1", ebay_do_not_list: false, applied_ad_boost: true, ...over });

const t14 = planAdTaper(taperL(), hist(14, 3), 6, {});
ok("taper: top 3 for 14 days -> -2 points", t14.ok && t14.payload.action === "lower" && t14.payload.proposed_rate_pct === 4 && t14.payload.hold_days_observed === 14, JSON.stringify(t14));
const t13 = planAdTaper(taperL(), hist(13), 6, {});
ok("taper: 13 days no proposal", !t13.ok && t13.payload.hold_days_observed === 13, JSON.stringify(t13));
const t5 = planAdTaper(taperL(), hist(16, (i) => (i === 5 ? 5 : 2)), 6, {});
ok("taper: one day at rank 5 breaks the run", !t5.ok && t5.payload.run_break === "rank_above_top" && t5.payload.hold_days_observed === 5, JSON.stringify(t5));
const tm = planAdTaper(taperL(), hist(16, 2, [6]), 6, {});
ok("taper: a missing day breaks the run", !tm.ok && tm.payload.run_break === "missing_day", JSON.stringify(tm));
const ta = planAdTaper(taperL(), hist(16, (i) => (i === 4 ? null : 2)), 6, {});
ok("taper: absent rank breaks the run", !ta.ok, JSON.stringify(ta));
const tmin = planAdTaper(taperL(), hist(14), 2, {});
ok("taper: already at AD_MIN_PCT -> remove (finding m allows)", tmin.ok && tmin.payload.action === "remove" && tmin.payload.route === "remove_listing_ad", JSON.stringify(tmin));
const t3 = planAdTaper(taperL(), hist(14), 3, {});
ok("taper: 3% lowers to AD_MIN_PCT 2, not below", t3.ok && t3.payload.proposed_rate_pct === 2, JSON.stringify(t3));
const tp = planAdTaper(taperL({ campaign_protected: true }), hist(14), 6, {});
ok("taper: protected campaign excluded", !tp.ok && tp.reasons.includes("protected_campaign"), JSON.stringify(tp.reasons));
const tpc = planAdTaper(taperL({ campaign_id: "C9" }), hist(14), 6, {}, { protectedCampaignIds: ["C9"] });
ok("taper: protected campaign id excluded", !tpc.ok && tpc.reasons.includes("protected_campaign"));
const tnb = planAdTaper(taperL({ applied_ad_boost: false }), hist(14), 6, {});
ok("taper: not boosted by plan 72 refuses", !tnb.ok && tnb.reasons.includes("not_boosted_by_plan72"));
ok("taper: do-not-list refuses", !planAdTaper(taperL({ ebay_do_not_list: true }), hist(14), 6, {}).ok);

// margin recovery
const mcfg = { margin_recovery_enabled: true };
const ml = (over = {}) => ({
  sku: "KK-0017", listing_id: "L2", ctr_usable: true, smoothed_search_ctr: 0.02, p75_search_ctr: 0.016, sales_30d: 3,
  qty_available: 5, ebay_do_not_list: false, price_cents: 840, floor: { landedUsd: 2, labelUsd: 1 }, ...over,
});
const mk = (over = {}) => ({ top10_median_landed: 1000, priced_below_market: true, thin_market: false, comps_age_days: 0, ...over });
const m1 = planMarginRecovery(ml(), mk(), mcfg);
ok("margin: 16% under -> step within 5-10%", m1.ok && m1.payload.step_pct >= 5 && m1.payload.step_pct <= 10, JSON.stringify(m1));
ok("margin: capped by 10% move cap", m1.ok && m1.payload.proposed_price_cents <= 840 + 84, JSON.stringify(m1.payload));
const m2 = planMarginRecovery(ml(), mk({ top10_median_landed: 905 }), mcfg);
ok("margin: capped at top10_median_landed", m2.ok && m2.payload.proposed_price_cents === 905, JSON.stringify(m2));
const m3 = planMarginRecovery(ml(), mk({ top10_median_landed: 870 }), mcfg);
ok("margin: median below +5% -> no proposal", !m3.ok && m3.reasons.includes("no_step_within_limits"), JSON.stringify(m3.reasons));
const mf = planMarginRecovery(ml({ price_cents: 1000, floor: { landedUsd: 9, labelUsd: 3 } }), mk({ top10_median_landed: 1300 }), mcfg);
ok("margin: step that would breach the floor refused", !mf.ok && mf.reasons.some((r) => r.startsWith("floor_breach")), JSON.stringify(mf));
const mfa = planMarginRecovery(ml(), mk(), {});
ok("margin: flag absent = no proposal", !mfa.ok && mfa.reasons.includes("margin_recovery_disabled"), JSON.stringify(mfa.reasons));
const ms = planMarginRecovery(ml(), mk({ comps_age_days: 10 }), mcfg);
ok("margin: stale comps refused", !ms.ok && ms.reasons.includes("comps_stale"), JSON.stringify(ms.reasons));
ok("margin: thin comps refused", !planMarginRecovery(ml(), mk({ thin_market: true }), mcfg).ok);
ok("margin: not priced_below_market refused", !planMarginRecovery(ml(), mk({ priced_below_market: false }), mcfg).ok);
ok("margin: open price experiment refused", !planMarginRecovery(ml({ open_price_experiment: true }), mk(), mcfg).ok);
ok("margin: 14-day price churn refused", !planMarginRecovery(ml({ days_since_price_change: 5 }), mk(), mcfg).ok);
ok("margin: non-winner refused", !planMarginRecovery(ml({ sales_30d: 0 }), mk(), mcfg).ok);

// fresh relist
const rl = (over = {}) => ({ sku: "KK-0020", listing_id: "L3", ebay_do_not_list: false, backorder: false, qty_available: 5, sales_60d: 0, days_since_last_sale: 75, ctr_exhausted: false, search_impressions_30d: 10, open_experiment: false, ...over });
const rm = (over = {}) => ({ demand_tier: "high_demand", ...over });
const f1 = planFreshRelist(rl(), rm(), {});
ok("fresh relist: all conditions pass", f1.ok && f1.payload.proposal_only === true, JSON.stringify(f1));
ok("fresh relist: ctr_exhausted alone passes", planFreshRelist(rl({ ctr_exhausted: true, search_impressions_30d: 500 }), rm(), {}).ok);
const fails = {
  "not high_demand": [rl(), rm({ demand_tier: "balanced" })],
  "demand tier null": [rl(), rm({ demand_tier: null })],
  "stock 2": [rl({ qty_available: 2 }), rm()],
  "sold within 60 days": [rl({ sales_60d: 1, days_since_last_sale: 20 }), rm()],
  "not exhausted or stalled": [rl({ search_impressions_30d: 40 }), rm()],
  "open experiment": [rl({ open_experiment: true }), rm()],
};
for (const [name, [l, mm]] of Object.entries(fails)) {
  const r = planFreshRelist(l, mm, {});
  ok("fresh relist: single condition failing refuses (" + name + ")", !r.ok, JSON.stringify(r.reasons));
}
const f59 = planFreshRelist(rl({ days_since_last_sale: 59 }), rm(), {});
ok("fresh relist: 59 days refuses", !f59.ok, JSON.stringify(f59.reasons));
ok("fresh relist: 60 days passes", planFreshRelist(rl({ days_since_last_sale: 60 }), rm(), {}).ok);
ok("fresh relist: DNL refuses", !planFreshRelist(rl({ ebay_do_not_list: true }), rm(), {}).ok);
ok("fresh relist: DNL sku refuses", !planFreshRelist(rl({ sku: "KK-0033" }), rm(), {}).ok);
ok("fresh relist: backorder refuses", !planFreshRelist(rl({ backorder: true }), rm(), {}).ok);
ok("fresh relist: frozen refuses", !planFreshRelist(rl({ sku: "KK-0069" }), rm(), {}).ok);

console.log("\n72-growth-lifecycle-selftest: " + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
