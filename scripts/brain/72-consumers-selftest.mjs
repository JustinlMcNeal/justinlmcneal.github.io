#!/usr/bin/env node
// KK Brain plan 72 phase 7 selftest: consumer hooks (plan 42 offer context, plan 54 winner ad gate + ad taper),
// all behind flags that ship off. Pure + in-memory mocks only: no DB, no network, no eBay call.
// Run: node scripts/brain/72-consumers-selftest.mjs
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SH = join(ROOT, "supabase", "functions", "_shared");
const imp = (f) => import(pathToFileURL(join(SH, f)).href);
const G = await imp("growthConsumerCore.ts");
const P = await imp("brainSellerOfferPolicy.ts");
const C = await imp("priceOfferOptimizeCore.ts");
const M = await imp("priceOfferOptimize.ts");

let pass = 0, fail = 0;
const ok = (name, cond, detail) => { if (cond) { pass++; console.log("PASS " + name); } else { fail++; console.log("FAIL " + name + (detail !== undefined ? " :: " + JSON.stringify(detail).slice(0, 400) : "")); } };
const J = JSON.stringify;
const NOW = Date.parse("2026-12-22T15:00:00Z");
const TODAY = "2026-12-22";

// ------------------------------------------------------------------ Plan 42
const floor = { landedUsd: 2, labelUsd: 1 };
const cand = (id, sku, over = {}) => ({ listingId: id, sku, ebayEligible: true, listPriceCents: 1100, markdownPct: 0, qty: 3, doNotList: false, backorder: false, openExperiment: false, floor, ...over });
const cands = () => [cand("L3", "KK-C"), cand("L1", "KK-A"), cand("L2", "KK-B", { listPriceCents: 880 }), cand("L4", "KK-D")];
const ctx = { nowMs: NOW, cap: 2, sentToday: 0, keysToday: new Set() };
const diags = [
  { listing_id: "L1", sku: "KK-A", cause: "low_conversion", evidence: { flags: ["ctr_ok"] }, priority_score: 5, diag_date: "2026-12-21" },
  { listing_id: "L2", sku: "KK-B", cause: "low_conversion", evidence: { flags: ["ctr_ok"] }, priority_score: 9, diag_date: "2026-12-21" },
  { listing_id: "L3", sku: "KK-C", cause: "low_conversion", evidence: { flags: ["ctr_ok"] }, priority_score: 20, diag_date: "2026-12-21" },
  { listing_id: "L4", sku: "KK-D", cause: "low_ctr", evidence: { flags: ["ctr_ok"] }, priority_score: 50, diag_date: "2026-12-21" },
];
const mrow = (sku, over = {}) => ({ sku, top10_median_landed: 1000, active_p25_landed: 900, our_landed_cents: null, thin_market: false, comps_age_days: 1, ...over });
const inputs = (cfgRow, markets, d = diags) => ({ cfg: G.offerContextConfigFrom(cfgRow, 7), diagnoses: G.diagnosisInputs(d), markets: G.marketBySku(markets, 7) });
function planWith(cs, inp, c = ctx) {
  const oc = G.applyOfferContext(cs, inp);
  const r = oc.applied && oc.chooser
    ? P.planOffers(oc.candidates, { ...c, contextOrder: true, contextChoose: oc.chooser })
    : P.planOffers(cs, c);
  return { r, applied: oc.applied };
}
const today = P.planOffers(cands(), ctx);
ok("p42 fixture: today plans L1, L2 at 15 (listing-id order, cap 2)", today.planned.map((p) => p.listingId + ":" + p.discountPct).join(",") === "L1:15,L2:15", today);

const offCases = [
  ["no config row", null],
  ["flag missing", {}],
  ["flag false", { offer_context_enabled: false }],
  ["flag 'true' string (not boolean)", { offer_context_enabled: "true" }],
];
for (const [name, row] of offCases) {
  const { r, applied } = planWith(cands(), row === null ? null : inputs(row, [mrow("KK-A"), mrow("KK-B"), mrow("KK-C")]));
  ok("p42 flags off (" + name + "): identical to today", !applied && J(r) === J(today), r);
}
{
  const { r, applied } = planWith(cands(), inputs({ offer_context_enabled: true }, [mrow("KK-A", { thin_market: true }), mrow("KK-B", { comps_age_days: 30 }), mrow("KK-C", { top10_median_landed: null })]));
  ok("p42 flag on but comps thin/stale/missing: identical to today", !applied && J(r) === J(today), r);
}
{
  const { r, applied } = planWith(cands(), inputs({ offer_context_enabled: true }, [mrow("KK_A"), mrow("KK-B"), mrow("KK-C")]));
  const ids = r.planned.map((p) => p.listingId + ":" + p.discountPct).join(",");
  ok("p42 flag on: new order by priority_score (L3 first), L4 (low_ctr) not a context candidate", applied && ids.startsWith("L3:"), ids);
  ok("p42 flag on: step sized by market (L3 1100 vs median 1000 -> 10%)", r.planned[0] && r.planned[0].discountPct === 10 && r.planned[0].offerPriceCents >= r.planned[0].floorCents, r.planned);
  ok("p42 flag on: at/below p25 skipped (L2 880 <= 900)", r.skipped.some((s) => s.listingId === "L2" && s.reasons.includes("context_at_or_below_p25")), r.skipped);
  ok("p42 flag on: cap still 2", r.planned.length <= 2, r.planned);
}
{
  const { r } = planWith(cands(), inputs({ offer_context_enabled: true }, [mrow("KK-A"), mrow("KK-B", { thin_market: true }), mrow("KK-C", { thin_market: true })]));
  const l3 = [...r.planned, ...r.skipped].find((x) => x.listingId === "L3");
  ok("p42 flag on: per-listing thin comps keep plan 42 step 15", r.planned.find((p) => p.listingId === "L3")?.discountPct === 15, { r, l3 });
}
{
  const hi = [cand("L1", "KK-A", { listPriceCents: 1100, floor: { landedUsd: 9.5, labelUsd: 1 } })];
  const base = P.planOffers(hi, ctx);
  const { r } = planWith(hi, inputs({ offer_context_enabled: true }, [mrow("KK-A")]));
  ok("p42 flag on: floor still holds (no step clears -> below_floor skip as today)", J(r.skipped.map((s) => s.reasons)) === J(base.skipped.map((s) => s.reasons)) && r.planned.length === 0, { base, r });
}

{
  const mk = G.marketBySku([mrow("KK_0064", { top10_median_landed: 1300, active_p25_landed: 1084, our_landed_cents: 1045 }), mrow("KK_0066", { active_p25_landed: 1274, our_landed_cents: 1235 })], 7);
  ok("variant SKU: baseSkuKey KK_0064-PURPLE -> KK-0064; KK-1013 / KK-0016B unchanged", G.baseSkuKey("KK_0064-PURPLE") === "KK-0064" && G.baseSkuKey("KK-1013") === "KK-1013" && G.baseSkuKey("KK-0016B") === "KK-0016B", [G.baseSkuKey("KK_0064-PURPLE"), G.baseSkuKey("KK-1013"), G.baseSkuKey("KK-0016B")]);
  ok("variant SKU: marketForSku(KK_0064-PURPLE) resolves base comps KK_0064 (p25 1084)", G.marketForSku(mk, "KK_0064-PURPLE")?.p25_landed === 1084 && !mk.has("KK-0064-PURPLE"), G.marketForSku(mk, "KK_0064-PURPLE"));
  const q = G.compsQuerySkus(["KK_0064-PURPLE", "KK_0066"]);
  ok("variant SKU: comps query SKUs include base KK_0064 and KK-0064 spellings", q.includes("KK_0064") && q.includes("KK-0064") && q.includes("KK_0066") && q.includes("KK_0064-PURPLE"), q);
  const vs = [cand("V1", "KK_0064-PURPLE", { listPriceCents: 1045 }), cand("V2", "KK_0066", { listPriceCents: 1235 })];
  const { r, applied } = planWith(vs, inputs({ offer_context_enabled: true }, [mrow("KK_0064", { top10_median_landed: 1300, active_p25_landed: 1084, our_landed_cents: 1045 }), mrow("KK_0066", { top10_median_landed: 1377, active_p25_landed: 1274, our_landed_cents: 1235 })], []));
  ok("variant SKU: KK_0064-PURPLE (1045 <= p25 1084 via base KK_0064) skipped context_at_or_below_p25", applied && r.planned.length === 0 && r.skipped.some((x) => x.listingId === "V1" && x.reasons.includes("context_at_or_below_p25")), r);
  ok("variant SKU: KK_0066 (1235 <= p25 1274) still skipped context_at_or_below_p25", r.skipped.some((x) => x.listingId === "V2" && x.reasons.includes("context_at_or_below_p25")), r.skipped);
  const ex = G.marketBySku([mrow("KK_0064-PURPLE", { active_p25_landed: 500 }), mrow("KK_0064", { active_p25_landed: 1084 })], 7);
  ok("variant SKU: exact comps row wins over base row", G.marketForSku(ex, "KK_0064-PURPLE")?.p25_landed === 500, G.marketForSku(ex, "KK_0064-PURPLE"));
}

// ------------------------------------------------------------------ Plan 54
const winnerRow = (over = {}) => ({ sku: "KK-0101", ebay_listing_id: "L1", smoothed_search_ctr: 0.05, p75_search_ctr: 0.03, sales_30d: 6, qty_available: 20, organic_rank: 8, organic_rank_date: "2026-12-21", ebay_ad_rate_pct: 4, demand_tier: null, ...over });
const wIn = (row, over = {}) => ({
  winnerRow: row,
  listing: {
    sku: "KK-0101", listing_id: "L1", ebay_do_not_list: false, backorder: false, ctr_usable: !!row,
    smoothed_search_ctr: row?.smoothed_search_ctr ?? null, p75_search_ctr: row?.p75_search_ctr ?? null, sales_30d: row?.sales_30d ?? null,
    qty_available: row?.qty_available ?? null, units_in_window: row?.sales_30d ?? null, organic_rank: row?.organic_rank ?? null,
    rank_observed_on: row?.organic_rank_date ?? null, price_cents: 2000, floor: { landedUsd: 3, labelUsd: 4, weightG: 100 }, campaign_id: null, ...over,
  },
  exposure: { exposureSumPct: 100, exposureBaselinePct: 215, protectedCampaignIds: [], now: TODAY },
});
const adIn = (cur, te) => ({ currentPct: cur, priceCents: 2000, profitPerUnit90: 5, trafficEvidence: te, exposureSumPct: 100, exposureBaselinePct: 215, floor: { landedUsd: 3, labelUsd: 4, weightG: 100 } });
const rerun = (cur) => (te) => C.adDecision(adIn(cur, te));
const hold = C.adDecision(adIn(4, false));
const raise = C.adDecision(adIn(4, true));
const lower = C.adDecision({ ...adIn(6, false), profitPerUnit90: 0.5 });
ok("p54 fixture: auto hold no_traffic_evidence; raise with evidence; lower on low profit", hold.reason === "no_traffic_evidence" && raise.reason === "raise" && lower.reason === "lower", { hold, raise, lower });
const cfgOff = G.adsGrowthConfigFrom({ winner_ad_enabled: false, ad_taper_enabled: false, winner_ad_max_rate_pct: null });
const cfgW = G.adsGrowthConfigFrom({ winner_ad_enabled: true, ad_taper_enabled: false, winner_ad_max_rate_pct: 8 });
const cfgWNoCeil = G.adsGrowthConfigFrom({ winner_ad_enabled: true, winner_ad_max_rate_pct: null });
const cfgT = G.adsGrowthConfigFrom({ winner_ad_enabled: false, ad_taper_enabled: true });
const taper = (over = {}) => ({ kind: "ad_taper", status: "queued", decided_by: "justin", dry_run: false, ebay_listing_id: "L1", payload: { action: "lower", proposed_rate_pct: 4 }, ...over });
const base = { lever: null, currentPct: 4, autoAd: hold, explicitTarget: null, listingId: "L1" };

for (const [name, a] of [["hold", hold], ["raise", raise], ["lower", lower]]) {
  const r = G.applyAdsConsumers({ ...base, autoAd: a, cfg: cfgOff, winner: wIn(winnerRow()), taperRows: [taper()] }, rerun(4));
  ok("p54 flags off: " + name + " unchanged (approved taper ignored)", r.autoAd === a && r.taperTarget === null && r.refused === null && !r.changed, r);
  const r2 = G.applyAdsConsumers({ ...base, autoAd: a, cfg: G.adsGrowthConfigFrom(null), winner: null }, rerun(4));
  ok("p54 no config row: " + name + " unchanged", r2.autoAd === a && !r2.changed, r2);
}
{
  const r = G.applyAdsConsumers({ ...base, cfg: cfgW, winner: wIn(winnerRow()) }, rerun(4));
  ok("p54 winner_ad on: proven converter passing guards -> plan 54 raise (reason raise)", r.autoAd.action === "set" && r.autoAd.reason === "raise" && r.autoAd.newPct === 6, r);
  const n = G.applyAdsConsumers({ ...base, cfg: cfgW, winner: wIn(null) }, rerun(4));
  ok("p54 winner_ad on: not in v_brain_growth_winners -> no raise", n.autoAd === hold, n);
  const s = G.applyAdsConsumers({ ...base, cfg: cfgW, winner: wIn(winnerRow({ qty_available: 2 })) }, rerun(4));
  ok("p54 winner_ad on: stock guard fails (qty 2 < 3) -> no raise", s.autoAd === hold, s);
  const s2 = G.applyAdsConsumers({ ...base, cfg: cfgW, winner: wIn(winnerRow({ qty_available: 3, sales_30d: 30 })) }, rerun(4));
  ok("p54 winner_ad on: stock guard fails (days of stock < 14) -> no raise", s2.autoAd === hold, s2);
  const t3 = G.applyAdsConsumers({ ...base, cfg: cfgW, winner: wIn(winnerRow({ organic_rank: 2 })) }, rerun(4));
  ok("p54 winner_ad on: organic-rank guard fails (rank 2 top3) -> no raise", t3.autoAd === hold, t3);
  const t4 = G.applyAdsConsumers({ ...base, cfg: cfgW, winner: wIn(winnerRow({ organic_rank: 30 })) }, rerun(4));
  ok("p54 winner_ad on: organic-rank guard fails (rank 30 > 25) -> no raise", t4.autoAd === hold, t4);
  const t5 = G.applyAdsConsumers({ ...base, cfg: cfgW, winner: wIn(winnerRow({ organic_rank_date: "2026-12-01" })) }, rerun(4));
  ok("p54 winner_ad on: organic-rank guard fails (stale rank) -> no raise", t5.autoAd === hold, t5);
  const c = G.applyAdsConsumers({ ...base, cfg: cfgWNoCeil, winner: wIn(winnerRow()) }, rerun(4));
  ok("p54 winner_ad on but ceiling NULL (ships NULL) -> no raise", c.autoAd === hold, c);
  const lo = G.applyAdsConsumers({ ...base, currentPct: 6, autoAd: lower, cfg: cfgW, winner: wIn(null) }, rerun(6));
  ok("p54 winner_ad on: existing lower untouched", lo.autoAd === lower && !lo.changed, lo);
  const rr = G.applyAdsConsumers({ ...base, autoAd: raise, cfg: cfgW, winner: wIn(null) }, rerun(4));
  ok("p54 winner_ad on: automatic raise for non-winner refused (hold)", rr.autoAd.action === "hold" && rr.autoAd.reason.startsWith("growth_winner_gate:not_in_growth_winners"), rr);
  const ex1 = G.applyAdsConsumers({ ...base, lever: "ebay_ads", explicitTarget: 6, cfg: cfgW, winner: wIn(null) }, rerun(4));
  ok("p54 winner_ad on: explicit raise for non-winner refused", ex1.refused && ex1.refused.code === "growth_winner_gate", ex1);
  const ex2 = G.applyAdsConsumers({ ...base, lever: "ebay_ads", explicitTarget: 6, cfg: cfgW, winner: wIn(winnerRow({ organic_rank: 1 })) }, rerun(4));
  ok("p54 winner_ad on: explicit raise refused on guard failure", ex2.refused && ex2.refused.reasons.some((x) => x.startsWith("rank_guard:")), ex2);
  const ex3 = G.applyAdsConsumers({ ...base, lever: "ebay_ads", explicitTarget: 6, cfg: cfgW, winner: wIn(winnerRow()) }, rerun(4));
  ok("p54 winner_ad on: explicit raise allowed for proven converter passing guards", ex3.refused === null, ex3);
  const ex4 = G.applyAdsConsumers({ ...base, lever: "ebay_ads", explicitTarget: 2, cfg: cfgW, winner: wIn(null) }, rerun(4));
  ok("p54 winner_ad on: explicit lower untouched", ex4.refused === null && !ex4.changed, ex4);
  const ex5 = G.applyAdsConsumers({ ...base, lever: "ebay_ads", explicitTarget: 6, cfg: cfgOff, winner: wIn(null) }, rerun(4));
  ok("p54 flags off: explicit raise untouched", ex5.refused === null && !ex5.changed, ex5);
}
{
  const t1 = G.applyAdsConsumers({ ...base, currentPct: 6, cfg: cfgT, taperRows: [taper({ payload: { action: "lower", proposed_rate_pct: 4 } })] }, rerun(6));
  ok("p54 taper on + approved: taper lower 6 -> 4 via existing lower path", t1.taperTarget === 4 && t1.autoAd === hold, t1);
  const t2 = G.applyAdsConsumers({ ...base, currentPct: 2, cfg: cfgT, taperRows: [taper({ payload: { action: "remove", proposed_rate_pct: 0 } })] }, rerun(2));
  ok("p54 taper on + approved: at 2% -> remove (0) as plan 54 allows", t2.taperTarget === 0, t2);
  for (const [name, row] of [["dry_run", taper({ dry_run: true })], ["other listing", taper({ ebay_listing_id: "L9" })], ["margin_recovery_price row", taper({ kind: "margin_recovery_price" })], ["fresh_relist row", taper({ kind: "fresh_relist" })]]) {
    const t = G.applyAdsConsumers({ ...base, currentPct: 6, cfg: cfgT, taperRows: [row] }, rerun(6));
    ok("p54 taper on: " + name + " -> no taper", t.taperTarget === null, t);
  }
  for (const [name, row] of [["proposed (auto, no approval needed)", taper({ status: "proposed" })], ["queued without decided_by (auto)", taper({ decided_by: null })], ["proposed without decided_by (auto)", taper({ status: "proposed", decided_by: null })]]) {
    const t = G.applyAdsConsumers({ ...base, currentPct: 6, cfg: cfgT, taperRows: [row] }, rerun(6));
    ok("p54 taper on: " + name + " -> taper lower 6 -> 4", t.taperTarget === 4, t);
  }
  for (const [name, row] of [["applied", taper({ status: "applied" })], ["dismissed", taper({ status: "dismissed" })], ["expired", taper({ status: "expired" })]]) {
    const t = G.applyAdsConsumers({ ...base, currentPct: 6, cfg: cfgT, taperRows: [row] }, rerun(6));
    ok("p54 taper on: " + name + " -> no taper", t.taperTarget === null, t);
  }
  const t3 = G.applyAdsConsumers({ ...base, currentPct: 6, autoAd: lower, cfg: cfgT, taperRows: [taper()] }, rerun(6));
  ok("p54 taper on: existing lower untouched (no taper override)", t3.taperTarget === null && t3.autoAd === lower, t3);
  const t4 = G.applyAdsConsumers({ ...base, currentPct: 6, lever: "ebay_ads", explicitTarget: 5, cfg: cfgT, taperRows: [taper()] }, rerun(6));
  ok("p54 taper on: explicit target untouched", t4.taperTarget === null, t4);
  const t5 = G.applyAdsConsumers({ ...base, currentPct: 6, cfg: cfgOff, taperRows: [taper()] }, rerun(6));
  ok("p54 taper off: approved taper ignored", t5.taperTarget === null, t5);
}

// ------------------------------------------------------------------ Integration: plan 54 runPriceAutoWrite with in-memory mock
let idSeq = 0;
const uuid = () => { idSeq++; return "00000000-0000-4000-8000-" + String(idSeq).padStart(12, "0"); };
function makeDb(seed) {
  const t = {};
  for (const [k, v] of Object.entries(seed)) t[k] = v.map((r) => ({ ...r }));
  function from(table) {
    if (!t[table]) t[table] = [];
    const st = { op: "select", filters: [], single: null, payload: null };
    const rows = () => t[table];
    const match = (r) => st.filters.every((f) => f(r));
    function exec() {
      if (st.op === "select") return finish(rows().filter(match).map((r) => ({ ...r })));
      if (st.op === "insert") { const list = (Array.isArray(st.payload) ? st.payload : [st.payload]).map((r) => ({ id: uuid(), ...r })); rows().push(...list); return finish(list); }
      if (st.op === "update") { const hit = rows().filter(match); for (const r of hit) Object.assign(r, st.payload); return finish(hit); }
      if (st.op === "upsert") { const r = { ...st.payload }; rows().push(r); return finish([r]); }
      return { data: null, error: { message: "bad op" } };
    }
    function finish(list) {
      if (st.single) return { data: list[0] ?? null, error: null };
      return { data: list, error: null, count: list.length };
    }
    const q = {
      select() { return q; }, insert(p) { st.op = "insert"; st.payload = p; return q; }, update(p) { st.op = "update"; st.payload = p; return q; }, upsert(p) { st.op = "upsert"; st.payload = p; return q; },
      eq(c, v) { st.filters.push((r) => r[c] === v); return q; }, neq(c, v) { st.filters.push((r) => r[c] !== v); return q; },
      in(c, vs) { st.filters.push((r) => vs.includes(r[c])); return q; }, is(c, v) { st.filters.push((r) => (r[c] ?? null) === v); return q; },
      not() { return q; }, gte(c, v) { st.filters.push((r) => r[c] != null && String(r[c]) >= String(v)); return q; }, lte() { return q; }, gt() { return q; }, lt() { return q; },
      order() { return q; }, limit() { return q; }, range() { return q; },
      maybeSingle() { st.single = "maybe"; return Promise.resolve(exec()); }, single() { st.single = "one"; return Promise.resolve(exec()); },
      then(res, rej) { return Promise.resolve(exec()).then(res, rej); },
    };
    return q;
  }
  return { from, t };
}
const PID = "11111111-1111-4111-8111-111111111111";
const FLAGS = { ebay_price_optimize_auto: true, ebay_ads_optimize_auto: true, ebay_best_offer_optimize_auto: true, site_price_optimize_auto: true };
function setup(growth, productOver = {}, extra = {}) {
  const db = makeDb({
    brain_settings: [{ id: 1, acts_enabled: true, act_type_enabled: FLAGS, daily_caps: { ebay_ads_optimize_auto: 8 }, away_mode: false, fail_streak_limit: 3, streak_reset_at: "2026-11-01T00:00:00Z" }],
    products: [{ id: PID, code: "KK-0101", name: "Wallet", ebay_sku: "KK-0101", ebay_offer_id: "OF1", ebay_listing_id: "L1", ebay_status: "active", ebay_price_cents: 2000, ebay_ad_rate_pct: 4, ebay_do_not_list: false, site_only_backorder: false, unit_cost: 3, weight_g: 100, price: 25, is_active: true, ...productOver }],
    product_variants: [{ product_id: PID, stock: 20, is_active: true }],
    v_inventory_channel_sync_candidates: [{ variant_id: "v1", product_id: PID, available_qty_nonneg: 20 }],
    brain_price_offer_config: [{ id: 1, ad_exposure_baseline_pct: 215, protected_campaign_ids: [], protected_promotion_ids: [] }],
    ...(growth ? { brain_growth_config: [growth] } : {}),
    ...extra,
  });
  const calls = [];
  const deps = {
    service: db,
    callPriceWrite: async (c) => { calls.push(c); return { httpStatus: 200, data: { success: true }, threw: null }; },
    readLiveOffer: async () => ({ httpStatus: 200, threw: null, data: { offerId: "OF1", status: "PUBLISHED", availableQuantity: 20, pricingSummary: { price: { value: "20.00", currency: "USD" } }, listingPolicies: { bestOfferTerms: { bestOfferEnabled: false } }, listing: { listingId: "L1", listingStatus: "ACTIVE" } } }),
    readProtected: async () => ({ ok: true, listingIds: [], inventoryRefs: [] }),
    now: () => NOW, sleep: async () => {},
  };
  return { db, deps, calls };
}
const summarize = (r, calls) => J({ status: r.status, ok: r.body.ok, error: r.body.error ?? null, written: r.body.written ?? null, after: r.body.after_value ?? null, calls: calls.map((c) => c.action + ":" + (c.body?.bidPercentage ?? "")) });
const scenarios = [
  ["auto lever null", { action: "write", product_id: PID }, {}],
  ["ads lever auto", { action: "write", product_id: PID, lever: "ebay_ads" }, {}],
  ["explicit raise 6", { action: "write", product_id: PID, lever: "ebay_ads", ad_pct: 6 }, {}],
  ["explicit lower 2", { action: "write", product_id: PID, lever: "ebay_ads", ad_pct: 2 }, {}],
  ["explicit remove 0", { action: "write", product_id: PID, lever: "ebay_ads", ad_pct: 0 }, {}],
  ["dry run explicit raise", { action: "write", product_id: PID, lever: "ebay_ads", ad_pct: 6, dry_run: true }, {}],
];
for (const [name, body, po] of scenarios) {
  const a = setup(null, po); const ra = await M.runPriceAutoWrite(a.deps, body);
  const b = setup({ id: 1, winner_ad_enabled: false, ad_taper_enabled: false, winner_ad_max_rate_pct: null }, po, { brain_growth_proposals: [taper()], v_brain_growth_winners: [winnerRow()] });
  const rb = await M.runPriceAutoWrite(b.deps, body);
  ok("p54 integration flags off (" + name + "): identical to no growth config", summarize(ra, a.calls) === summarize(rb, b.calls), { a: summarize(ra, a.calls), b: summarize(rb, b.calls) });
}
{
  const a = setup(null); const ra = await M.runPriceAutoWrite(a.deps, { action: "write", product_id: PID, lever: "ebay_ads", ad_pct: 6, dry_run: true });
  const b = setup({ id: 1, winner_ad_enabled: true, ad_taper_enabled: false, winner_ad_max_rate_pct: 8 }, {}, { v_brain_growth_winners: [] });
  const rb = await M.runPriceAutoWrite(b.deps, { action: "write", product_id: PID, lever: "ebay_ads", ad_pct: 6, dry_run: true });
  ok("p54 integration winner_ad on: explicit raise for non-winner refused, nothing written", rb.body.error === "growth_winner_gate" && b.calls.length === 0, rb.body);
  const c = setup({ id: 1, winner_ad_enabled: true, ad_taper_enabled: false, winner_ad_max_rate_pct: 8 }, {}, { v_brain_growth_winners: [winnerRow()] });
  const rc = await M.runPriceAutoWrite(c.deps, { action: "write", product_id: PID, lever: "ebay_ads", ad_pct: 6, dry_run: true });
  ok("p54 integration winner_ad on: explicit raise for proven converter same as today", summarize(rc, c.calls) === summarize(ra, a.calls), { a: summarize(ra, a.calls), c: summarize(rc, c.calls) });
  const d = setup({ id: 1, winner_ad_enabled: false, ad_taper_enabled: true }, { ebay_ad_rate_pct: 6 }, { brain_growth_proposals: [taper({ payload: { action: "lower", proposed_rate_pct: 4 } })] });
  const rd = await M.runPriceAutoWrite(d.deps, { action: "write", product_id: PID, lever: "ebay_ads", dry_run: true });
  ok("p54 integration taper on + approved: plans lower to 4 through existing path (dry run, no write)", rd.body.after_value && J(rd.body.after_value).includes("4") && d.calls.length === 0, rd.body);
  const e = setup({ id: 1, winner_ad_enabled: false, ad_taper_enabled: true }, { ebay_ad_rate_pct: 6 }, { brain_growth_proposals: [taper({ status: "proposed", payload: { action: "lower", proposed_rate_pct: 4 } })] });
  const re = await M.runPriceAutoWrite(e.deps, { action: "write", product_id: PID, lever: "ebay_ads", dry_run: true });
  ok("p54 integration taper on + proposed (auto): plans lower to 4 through existing path (dry run, no write)", re.body.after_value && J(re.body.after_value).includes("4") && e.calls.length === 0, re.body);
}

// ------------------------------------------------------------------ No consumer for margin_recovery_price / fresh_relist; flags ship off; no writers
const consumers = ["brainSellerOffer.ts", "brainSellerOfferPolicy.ts", "priceOfferOptimize.ts", "priceOfferOptimizeCore.ts", "priceOfferOptimizeNightly.ts", "growthConsumerCore.ts"];
for (const f of consumers) {
  const src = readFileSync(join(SH, f), "utf8");
  ok("no consumer: " + f + " never reads margin_recovery_price / fresh_relist", !/margin_recovery_price|fresh_relist|margin_recovery_enabled|fresh_relist_enabled/.test(src));
}
{
  const hits = [];
  const walk = (d) => { for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) walk(p); else if (/\.(ts|js|mjs)$/.test(n)) { const s = readFileSync(p, "utf8"); if (/margin_recovery_price|fresh_relist/.test(s) && !/growthLifecycleCore|growthScanMode/.test(n)) hits.push(p.slice(ROOT.length)); } } };
  walk(join(ROOT, "supabase", "functions"));
  ok("no consumer: only the proposal builders (growthLifecycleCore / growthScanMode) mention margin_recovery_price / fresh_relist", hits.length === 0, hits);
  const core = readFileSync(join(SH, "growthConsumerCore.ts"), "utf8");
  ok("consumer core: no price / end / relist writer, no eBay call", !/update_offer|end_listing|EndItem|ebay-manage|fetch\(|\.update\(|\.insert\(|\.upsert\(/.test(core));
  const mig = readFileSync(join(ROOT, "supabase", "migrations", "20270260_brain_growth.sql"), "utf8");
  ok("flags ship off in migration", /offer_context_enabled\s+boolean\s+NOT NULL DEFAULT false/.test(mig) && /winner_ad_enabled\s+boolean\s+NOT NULL DEFAULT false/.test(mig) && /ad_taper_enabled\s+boolean\s+NOT NULL DEFAULT false/.test(mig) && /winner_ad_max_rate_pct\s+numeric\(5,2\)\s+NULL DEFAULT NULL/.test(mig));
  ok("plan 54 limits unchanged", C.AD_MAX_PCT === 10 && C.AD_MIN_PCT === 2 && C.AD_RAISE_STEP_PCT === 2 && C.AD_LOWER_STEP_PCT === 2);
  const so = readFileSync(join(SH, "brainSellerOffer.ts"), "utf8");
  ok("p42 hook present and gated", /loadOfferContextInputs\(service, candidates\)/.test(so) && /offer_context_enabled !== true\) return null/.test(so));
}

console.log("\n72-consumers-selftest: " + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
