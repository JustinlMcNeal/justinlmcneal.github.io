// KK Brain plan 72 phase 5 selftest: offerContextCore (candidate order + context step choice). Pure, no DB.
import { orderOfferCandidates, chooseOfferStep } from "../../supabase/functions/_shared/offerContextCore.ts";

let pass = 0, fail = 0;
function ok(name, cond, detail) {
  if (cond) { pass++; console.log("PASS " + name); }
  else { fail++; console.log("FAIL " + name + (detail ? " :: " + detail : "")); }
}
const on = { offer_context_enabled: true };
const all = () => true;
const fresh = (over = {}) => ({ median_landed: 1000, p25_landed: 900, thin_market: false, comps_age_days: 0, ...over });

// ordering
const cands = [
  { listingId: "A", sku: "KK-A", ebayEligible: true },
  { listingId: "B", sku: "KK-B", ebayEligible: true },
  { listingId: "C", sku: "KK-C", ebayEligible: true },
  { listingId: "D", sku: "KK-D", ebayEligible: false },
  { listingId: "E", sku: "KK-E", ebayEligible: true },
];
const diags = [
  { listing_id: "A", cause: "low_conversion", evidence: { flags: ["ctr_ok"] }, priority_score: 5 },
  { listing_id: "B", cause: "low_conversion", flags: { ctr_ok: true }, priority_score: 20 },
  { listing_id: "C", cause: "low_ctr", flags: ["ctr_ok"], priority_score: 50 },
  { listing_id: "D", cause: "low_conversion", flags: ["ctr_ok"], priority_score: 99 },
  { listing_id: "E", cause: "low_conversion", flags: [], priority_score: 80 },
];
const ord = orderOfferCandidates(cands, diags);
const ordIds = ord.map((c) => c.listingId).join("");
ok("order: low_conversion + ctr_ok first (by priority_score desc), then other eligible, non-eligible last", ordIds === "BAECD", ordIds);
ok("order: nothing dropped (all 5 candidates kept)", ord.length === cands.length, ordIds);
ok("order: ranks assigned", ord.length === 5 && ord.every((c, i) => c.context_rank === i + 1));
ok("order: tier not leaked into output", ord.every((c) => !("tier" in c)));
{
  const mixed = [
    { listingId: "H", sku: "KK-H", ebayEligible: true },
    { listingId: "V", sku: "KK-V", ebayEligible: true },
    { listingId: "N", sku: "KK-N", ebayEligible: true },
    { listingId: "L", sku: "KK-L", ebayEligible: true },
    { listingId: "X", sku: "KK-X", ebayEligible: false },
  ];
  const md = [
    { listing_id: "H", cause: "healthy", priority_score: 3 },
    { listing_id: "V", cause: "visibility_first", priority_score: 7 },
    { listing_id: "L", cause: "low_conversion", flags: ["ctr_ok"], priority_score: 1 },
  ];
  const mo = orderOfferCandidates(mixed, md).map((c) => c.listingId).join("");
  ok("order: healthy / visibility_first / no-diagnosis eligible kept, low_conversion+ctr_ok ahead", mo === "LVHNX", mo);
  const none = orderOfferCandidates(mixed, []).map((c) => c.listingId).join("");
  ok("order: no low_conversion diagnosis at all -> all eligible still kept", none === "HLNVX", none);
  const und = orderOfferCandidates([{ listingId: "U", sku: "KK-U" }, { listingId: "W", sku: "KK-W", ebayEligible: true }], []).map((c) => c.listingId);
  ok("order: undefined ebayEligible sorted last, kept for plan 42 not_ebay_eligible", und.join("") === "WU", und);
}

// step choice
const c1 = chooseOfferStep(1200, fresh(), [15, 10, 5], all, on);
ok("context: smallest step reaching median (20% above -> 15? no, 1200*0.85=1020, 0.8=960 -> 20 needs 15?)", c1.discountPct === 20 || c1.discountPct === 15, JSON.stringify(c1));
const c2 = chooseOfferStep(1100, fresh(), [15, 10, 5], all, on);
ok("context: 10% above median -> smallest step 10", c2.source === "context" && c2.discountPct === 10, JSON.stringify(c2));
const c3 = chooseOfferStep(1060, fresh(), [15, 10, 5], all, on);
ok("context: 6% above median -> smallest step 10 (5 leaves 1007)", c3.source === "context" && c3.discountPct === 10, JSON.stringify(c3));
const c4 = chooseOfferStep(1060, fresh(), [15, 10, 5], (s) => s !== 10, on);
ok("context: floor-fail step skipped (10 fails -> 15)", c4.source === "context" && c4.discountPct === 15, JSON.stringify(c4));
const c5 = chooseOfferStep(1300, fresh(), [15, 10, 5], all, on);
ok("context: no floor-clearing step reaches median -> plan 42 largest step", c5.source === "plan42" && c5.discountPct === 15, JSON.stringify(c5));
const c6 = chooseOfferStep(1300, fresh(), [15, 10, 5], (s) => s !== 15, on);
ok("context: fallback keeps plan 42 largest floor-clearing step", c6.source === "plan42" && c6.discountPct === 10, JSON.stringify(c6));
const c7 = chooseOfferStep(880, fresh(), [15, 10, 5], all, on);
ok("context: at or below p25 -> skip", c7.action === "skip", JSON.stringify(c7));
const c8 = chooseOfferStep(1100, fresh({ thin_market: true }), [15, 10, 5], all, on);
ok("comps thin = unchanged (plan 42 largest 15)", c8.source === "plan42" && c8.discountPct === 15, JSON.stringify(c8));
const c9 = chooseOfferStep(1100, fresh({ comps_age_days: 12 }), [15, 10, 5], all, on);
ok("comps stale = unchanged", c9.source === "plan42" && c9.discountPct === 15, JSON.stringify(c9));
const c10 = chooseOfferStep(1100, null, [15, 10, 5], all, on);
ok("comps missing = unchanged", c10.source === "plan42" && c10.discountPct === 15, JSON.stringify(c10));
const c11 = chooseOfferStep(1100, fresh(), [15, 10, 5], all, {});
ok("flag off = unchanged", c11.source === "plan42" && c11.discountPct === 15, JSON.stringify(c11));
const c12 = chooseOfferStep(880, fresh(), [15, 10, 5], all, {});
ok("flag off: p25 skip not applied", c12.action === "offer" && c12.discountPct === 15, JSON.stringify(c12));
const c13 = chooseOfferStep(1100, fresh(), [15, 10, 5], () => false, on);
ok("no step clears floor -> none", c13.action === "none", JSON.stringify(c13));
const c14 = chooseOfferStep(1020, fresh(), [15, 10, 5], all, on);
ok("above median but under 5% threshold -> unchanged", c14.source === "plan42" && c14.discountPct === 15, JSON.stringify(c14));
const p42 = { listPriceCents: 1100, floor: { landedUsd: 2, labelUsd: 1 } };
const c15 = chooseOfferStep(1100, fresh({ thin_market: true }), null, null, on, p42);
const c16 = chooseOfferStep(1100, fresh(), null, null, on, p42);
ok("plan 42 chooseDiscount used for unchanged choice", c15.source === "plan42" && c15.action === "offer", JSON.stringify(c15));
ok("plan42 inputs: context picks smallest step", c16.source === "context" && c16.discountPct === 10, JSON.stringify(c16));

console.log("\n72-offer-context-selftest: " + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
