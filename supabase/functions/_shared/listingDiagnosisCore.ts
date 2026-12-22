// KK Brain plan 66 / plan 70 listing diagnosis -- pure rules.
// Contracts: docs/plans/brain/66-listing-diagnosis-agent/CAUSES.md,
//            docs/plans/brain/70-smart-ctr-and-nonblocking-multibuy/README.md.
// Pure: only pure sibling imports; no Deno, no Node builtins, no network, no model, no SQL.
// Floor numbers come from _shared/brainPriceFloor.ts (plan 65); family freeze from plan 64.

import {
  CTR_LOW_FACTOR, CTR_STRONG_FACTOR, DEFAULT_CTR_CONFIG, ctrThreshold,
} from "./listingCtrBenchmarkCore.ts";
import { priorityScore, comparePriority, DEFAULT_THIN_MARGIN_USD } from "./listingPriorityCore.ts";

export type Lever =
  | "price" | "ads" | "best_offer" | "title" | "description" | "photos"
  | "category" | "item_specifics" | "multi_buy" | "pack" | "none";

export type Cause =
  | "under_floor" | "ad_cost" | "label_cost" | "fees" | "thin_profit_hold"
  | "low_impressions" | "category_or_specifics" | "low_ctr" | "low_conversion"
  | "visibility_first" | "stock_mismatch" | "open_experiment" | "label_pending" | "healthy";

export const LEVERS: readonly Lever[] = [
  "price", "ads", "best_offer", "title", "description", "photos",
  "category", "item_specifics", "multi_buy", "pack", "none",
];

export const CAUSES: readonly Cause[] = [
  "under_floor", "ad_cost", "label_cost", "fees", "thin_profit_hold",
  "low_impressions", "category_or_specifics", "low_ctr", "low_conversion",
  "visibility_first", "stock_mismatch", "open_experiment", "label_pending", "healthy",
];

export const PROFIT_CAUSES: readonly Cause[] = ["under_floor", "ad_cost", "label_cost", "fees", "thin_profit_hold"];

// Levers each cause may name, in preference order (CAUSES.md table). Plan 70: multi_buy is store hygiene, never a lever.
export const CAUSE_LEVERS: Record<Cause, readonly Lever[]> = {
  under_floor: ["price"], ad_cost: ["ads"], label_cost: ["price", "pack"],
  fees: ["price", "best_offer"], thin_profit_hold: ["ads", "pack"],
  low_impressions: ["title", "ads"], category_or_specifics: ["category", "item_specifics"],
  low_ctr: ["photos", "title"], low_conversion: ["description", "photos", "item_specifics", "best_offer", "price"],
  visibility_first: ["category", "item_specifics", "title"],
  stock_mismatch: [], open_experiment: [], label_pending: [], healthy: [],
};

// Operating adult-coin freeze (DO-NOT-LIST.md; brainReviveCore FROZEN_COIN_SKUS).
export const FROZEN_COIN_CODES: readonly string[] = ["KK-0025", "KK-0034", "KK-0034B", "KK-0054"];

export const PRICE_MOVE_CAP = 0.10; // plan 65 / plan 54 existing 10% move cap
export const HIGH_VIEWS_30D = 200;
export const ALMOST_NO_SALES_30D = 1;

export interface SaleFacts {
  label_known: boolean; profit_usd?: number | null; ad_fee_usd?: number | null;
  label_cost_usd?: number | null; shipping_charged_usd?: number | null; fees_usd?: number | null;
}

export interface TrafficFacts {
  impressions_30d?: number | null; impressions_low?: number | null; ctr?: number | null; cohort_ctr?: number | null;
  views_30d?: number | null; sales_30d?: number | null; clicks_30d?: number | null; min_clicks?: number | null;
  // Plan 70 search-CTR benchmark, smoothing, exhaustion, and priority inputs:
  search_ctr?: number | null; smoothed_search_ctr?: number | null; prior_ctr?: number | null;
  bayes_prior_impressions?: number | null; search_impressions_30d?: number | null; search_views_30d?: number | null;
  search_days?: number | null; imported_days?: number | null; ctr_benchmark?: number | null; ctr_floor?: number | null;
  ctr_basis?: string | null; ctr_thin?: boolean | null; ctr_exhausted?: boolean | null;
  failed_ctr_levers?: string[] | null; ctr_exhaust_reasons?: string[] | null; ctr_exhaust_experiment_ids?: string[] | null;
  zero_sales_min_views?: number | null; priority_funnel_weight?: number | null;
}

export interface ListingFacts {
  sku: string; ebay_listing_id?: string | null; item_group_key?: string | null; variation_skus?: string[] | null;
  ebay_do_not_list?: boolean | null; site_only_backorder?: boolean | null; protection_unknown?: boolean | null;
  family_role?: "member" | "teach_only" | "excluded" | null; family_frozen_levers?: string[] | null;
  ebay_qty?: number | null; kk_stock?: number | null; open_experiment?: { lever?: string | null } | null;
  price_usd?: number | null; floor_usd?: number | null; profit_per_unit_usd?: number | null; thin_margin_usd?: number | null;
  newest_sale?: SaleFacts | null; traffic?: TrafficFacts | null; category_weak?: boolean | null;
  specifics_missing?: boolean | null; price_not_best_total?: boolean | null; plan67_refused_levers?: string[] | null;
  on_site?: boolean | null;
  // Plan 71: optional market comps context (v_brain_market_comps_context) and our title (products.name).
  market?: MarketFacts | null;
  title?: string | null;
}

export interface Diagnosis {
  sku: string; ebay_listing_id: string | null; excluded: boolean; cause: Cause | null; lever: Lever;
  proposed_price_usd: number | null; priority_score: number; hold_notes: string[]; flags: string[];
  needs_me: boolean; site_mirror: boolean; evidence: Record<string, unknown>;
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const r2 = (v: number): number => Math.round(v * 100) / 100;

export function normSku(s: unknown): string {
  return String(s ?? "").trim().toUpperCase();
}

export function protectedReason(l: ListingFacts): string | null {
  if (l.ebay_do_not_list) return "ebay_do_not_list";
  if (l.site_only_backorder) return "site_only_backorder";
  if (FROZEN_COIN_CODES.includes(normSku(l.sku))) return "coin_freeze";
  for (const v of l.variation_skus ?? []) if (FROZEN_COIN_CODES.includes(normSku(v))) return "coin_freeze";
  if (l.protection_unknown) return "protection_unknown";
  return null;
}

export function stockMismatch(l: ListingFacts): boolean {
  const q = num(l.ebay_qty), s = num(l.kk_stock);
  if (s !== null && s <= 0) return true;
  if (q !== null && q <= 0) return true;
  return q !== null && s !== null && q !== s;
}

// Labeled losing sale: returns the biggest profit cause, or null. Unlabeled sale is never a loss.
export function labeledLossCause(l: ListingFacts): { cause: Cause; parts: Record<string, number> } | null {
  const s = l.newest_sale;
  if (!s || !s.label_known) return null;
  const p = num(s.profit_usd);
  if (p === null || p >= 0) return null;
  const price = num(l.price_usd), floor = num(l.floor_usd);
  const parts: Record<string, number> = {
    under_floor: price !== null && floor !== null && price < floor ? floor - price : 0,
    ad_cost: Math.max(0, num(s.ad_fee_usd) ?? 0),
    label_cost: Math.max(0, (num(s.label_cost_usd) ?? 0) - (num(s.shipping_charged_usd) ?? 0)),
    fees: Math.max(0, num(s.fees_usd) ?? 0),
  };
  let best: Cause = "fees", bestV = -1;
  for (const c of ["under_floor", "ad_cost", "label_cost", "fees"] as Cause[]) {
    if (parts[c] > bestV) { best = c; bestV = parts[c]; }
  }
  return { cause: best, parts };
}

function failedCtrSet(l: ListingFacts): Set<string> {
  return new Set((l.traffic?.failed_ctr_levers ?? []).map((x) => String(x).trim().toLowerCase()));
}

// Same-target rule (plan 70): failed title blocks title; failed hero photo blocks hero edits only
// (low_ctr / unspecified cause), never gallery photo edits on low_conversion.
export function leverBlocked(l: ListingFacts, lever: Lever, cause?: Cause | null): string | null {
  if (lever === "none") return null;
  if ((l.family_frozen_levers ?? []).includes(lever)) return "family_freeze";
  if ((l.plan67_refused_levers ?? []).includes(lever)) return "plan67_refused";
  const failed = failedCtrSet(l);
  const exh = l.traffic?.ctr_exhausted === true;
  if (lever === "title" && (failed.has("title") || (exh && cause === "low_ctr"))) return "ctr_exhausted";
  if (lever === "photos" && cause !== "low_conversion") {
    if (failed.has("hero_photo") || failed.has("hero") || failed.has("photos") || (exh && cause === "low_ctr")) {
      return "ctr_exhausted";
    }
  }
  return null;
}

function pickLever(l: ListingFacts, cause: Cause, notes: string[], skip: Lever[] = []): Lever {
  // Plan 71: low_ctr with a title keyword gap tries title before photos (same allowed levers, new order only).
  const order: readonly Lever[] = cause === "low_ctr" && marketSignals(l)?.title_keyword_gap ? ["title", "photos"] : CAUSE_LEVERS[cause];
  for (const lv of order) {
    if (skip.includes(lv)) continue;
    if (lv === "price" && cause === "low_conversion" && !l.price_not_best_total) continue;
    const b = leverBlocked(l, lv, cause);
    if (b) { notes.push(b + ":" + lv); continue; }
    return lv;
  }
  return "none";
}

function profitOk(l: ListingFacts): boolean {
  const p = num(l.profit_per_unit_usd);
  const thin = num(l.thin_margin_usd) ?? 2;
  return p !== null && p > thin;
}

function underFloor(l: ListingFacts): boolean {
  const price = num(l.price_usd), floor = num(l.floor_usd);
  return price !== null && floor !== null && price < floor;
}

function thinProfit(l: ListingFacts): boolean {
  const p = num(l.profit_per_unit_usd);
  const thin = num(l.thin_margin_usd) ?? 2;
  return p !== null && p >= 0 && p <= thin;
}

// Under-floor raise: toward the floor, never more than the 10% move cap, never a cut.
export function raiseTowardFloor(price: number, floor: number): number {
  if (!(price > 0) || !(floor > price)) return price;
  return r2(Math.min(floor, price * (1 + PRICE_MOVE_CAP)));
}

// Funnel step (visibility -> click -> conversion). Returns null when every step is healthy.
// Plan 70: judges CTR on smoothed_search_ctr against max(0.7 x benchmark, floor) when search basis
// is available; falls back to the old total-CTR rule when ctr_basis is total_fallback or absent.
export function funnelCause(l: ListingFacts): { cause: Cause; flags: string[] } | null {
  const t = l.traffic ?? {};
  const imp = num(t.impressions_30d), impLow = num(t.impressions_low);
  const ctr = num(t.ctr), cohort = num(t.cohort_ctr);
  const views = num(t.views_30d), sales = num(t.sales_30d) ?? 0;
  const clicks = num(t.clicks_30d), minClicks = num(t.min_clicks) ?? 0;
  const lowImp = imp !== null && impLow !== null && imp < impLow;
  const highViewsNoSales = views !== null && views >= HIGH_VIEWS_30D && sales <= ALMOST_NO_SALES_30D;

  const sm = num(t.smoothed_search_ctr);
  const bench = num(t.ctr_benchmark);
  const useSearch = !!t.ctr_basis && t.ctr_basis !== "total_fallback" && sm !== null && bench !== null;
  let strongCtr = false, isLowCtr = false, ctrOk = false;
  if (useSearch) {
    const floor = num(t.ctr_floor) ?? DEFAULT_CTR_CONFIG.ctr_floor_start;
    const thr = ctrThreshold(bench, floor);
    strongCtr = sm >= CTR_STRONG_FACTOR * bench;
    isLowCtr = sm < thr;
    ctrOk = sm >= thr;
  } else {
    const enoughClicks = clicks === null ? true : clicks >= minClicks;
    strongCtr = ctr !== null && cohort !== null && cohort > 0 && ctr >= cohort * CTR_STRONG_FACTOR;
    isLowCtr = ctr !== null && cohort !== null && cohort > 0 && ctr < cohort * CTR_LOW_FACTOR && enoughClicks;
    ctrOk = ctr !== null && cohort !== null && cohort > 0 && ctr >= cohort * CTR_LOW_FACTOR && enoughClicks;
  }

  if (lowImp && strongCtr) return { cause: "low_conversion", flags: ["visibility"] };
  if (lowImp) return { cause: "low_impressions", flags: [] };
  if (l.category_weak || l.specifics_missing) return { cause: "category_or_specifics", flags: [] };
  if (highViewsNoSales) return { cause: "low_conversion", flags: [] };
  if (isLowCtr) return t.ctr_exhausted ? { cause: "low_conversion", flags: ["ctr_exhausted"] } : { cause: "low_ctr", flags: [] };
  const minViews = num(t.zero_sales_min_views) ?? DEFAULT_CTR_CONFIG.zero_sales_min_views;
  const impDays = num(t.imported_days);
  if (ctrOk && sales === 0 && impDays !== null && impDays >= 14 && views !== null && views >= minViews) {
    return { cause: "low_conversion", flags: ["ctr_ok"] };
  }
  return null;
}

function photoTargetFor(cause: Cause | null): "hero" | "gallery" | null {
  return cause === "low_ctr" ? "hero" : cause === "low_conversion" ? "gallery" : null;
}

function buildPriorityEvidence(l: ListingFacts, cause: Cause, ep: number, ps: number): Record<string, unknown> {
  const t = l.traffic ?? {};
  const weight = num(t.priority_funnel_weight) ?? DEFAULT_CTR_CONFIG.priority_funnel_weight;
  if (cause === "low_ctr") {
    const b = num(t.ctr_benchmark), fl = num(t.ctr_floor);
    return {
      score: ps, basis: "missed_clicks", weight, expected_profit_usd: ep,
      search_impressions_30d: num(t.search_impressions_30d),
      smoothed_search_ctr: num(t.smoothed_search_ctr),
      target_ctr: b !== null || fl !== null ? Math.max(b ?? 0, fl ?? 0) : null,
    };
  }
  if (cause === "low_conversion") {
    const p = num(l.profit_per_unit_usd);
    return {
      score: ps, basis: "warm_views_value", weight, expected_profit_usd: ep,
      warm_views: num(t.search_views_30d) ?? num(t.views_30d),
      unit_value_usd: p !== null && p > 0 ? p : (num(l.thin_margin_usd) ?? DEFAULT_THIN_MARGIN_USD),
    };
  }
  return { score: ps, basis: "expected_profit", weight, expected_profit_usd: ep };
}

// ---- Plan 71: market comps context (flags + price signal only; no new cause, lever, or write kind) ----
// Money fields are landed-price cents, as v_brain_market_comps_context returns them.
export interface MarketFacts {
  active_count?: number | null; active_median_landed?: number | null;
  top10_n?: number | null; top10_median_landed?: number | null;
  our_landed_cents?: number | null; our_vs_active_pct?: number | null; our_vs_top10_pct?: number | null;
  sold_count?: number | null; sold_median_landed?: number | null; sold_window_days?: number | null;
  sell_through_rate?: number | null; sold_source?: string | null;
  top_competitor_keywords?: unknown; top10_mobile_phrases?: unknown;
  top10_free_shipping_pct?: number | null; top10_avg_photo_count?: number | null; top10_top_rated_pct?: number | null;
  our_photo_count?: number | null; our_free_shipping?: boolean | null;
  teardown?: unknown; junk_excluded_count?: number | null; comps_age_days?: number | null; thin_market?: boolean | null;
  market_query?: string | null; snapshot_et_date?: string | null;
  // Catalog-relative: active_count at or above the 90th percentile of our listings' active counts (attachMarketSaturation).
  saturated?: boolean | null;
  // Thresholds from brain_market_comps_config (defaults below when absent).
  price_gap_pct?: number | null; price_below_pct?: number | null; max_comps_age_days?: number | null;
  sell_through_high_pct?: number | null; sell_through_low_pct?: number | null;
  top10_min_rows?: number | null; thin_market_min?: number | null; top10_phrase_min_titles?: number | null;
}

export const DEFAULT_MARKET_RULES = {
  price_gap_pct: 10, price_below_pct: 15, max_comps_age_days: 7,
  sell_through_high_pct: 50, sell_through_low_pct: 20, top10_min_rows: 5, thin_market_min: 5, top10_phrase_min_titles: 3,
} as const;
export const MARKET_FLAGS: readonly string[] = [
  "priced_above_market", "priced_below_market", "title_keyword_gap", "thin_market", "saturated",
];

export interface MarketSignals {
  has_comps: boolean; thin_market: boolean; fresh: boolean;
  price_reference: "top10" | "active" | null; reference_landed_cents: number | null; our_landed_cents: number | null;
  price_not_best_total: boolean; priced_above_market: boolean; priced_below_market: boolean;
  title_keyword_gap: boolean; title_gap_basis: "top10_mobile_phrases" | "top_competitor_keywords" | null;
  missing_phrases: string[]; missing_keywords: string[]; mobile_fold_gaps: string[];
  teardown_gaps: string[]; demand_tier: "high_demand" | "balanced" | "crowded" | null;
  saturated: boolean; sell_through_rate: number | null;
}

const thr = (v: unknown, d: number): number => num(v) ?? d;
const titleWords = (s: unknown): Set<string> =>
  new Set(String(s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").split(/\s+/).filter(Boolean));
const allWordsIn = (phrase: unknown, have: Set<string>): boolean => {
  const w = [...titleWords(phrase)];
  return w.length > 0 && w.every((x) => have.has(x));
};

// Catalog pass: mark saturated on listings that have comps. Evidence only.
export function attachMarketSaturation(rows: ListingFacts[]): ListingFacts[] {
  const counts = rows.map((r) => num(r.market?.active_count)).filter((n): n is number => n !== null).sort((a, b) => a - b);
  if (!counts.length) return rows;
  const p90 = counts[Math.min(counts.length - 1, Math.max(0, Math.ceil(0.9 * counts.length) - 1))];
  return rows.map((r) => {
    const c = num(r.market?.active_count);
    return r.market && c !== null ? { ...r, market: { ...r.market, saturated: c >= p90 } } : r;
  });
}

// Pure market read for one listing. cause = the cause the rules picked (priced_below_market needs "not low_conversion").
export function marketSignals(l: ListingFacts, cause?: Cause | null): MarketSignals | null {
  const m = l.market;
  if (!m) return null;
  const top10Min = thr(m.top10_min_rows, DEFAULT_MARKET_RULES.top10_min_rows);
  const active = num(m.active_count);
  const thin = m.thin_market === true || (active !== null && active < thr(m.thin_market_min, DEFAULT_MARKET_RULES.thin_market_min));
  const age = num(m.comps_age_days);
  const fresh = age !== null && age <= thr(m.max_comps_age_days, DEFAULT_MARKET_RULES.max_comps_age_days);
  const top10n = num(m.top10_n) ?? 0;
  const top10 = num(m.top10_median_landed);
  const top10Ok = top10n >= top10Min && top10 !== null && top10 > 0;
  const actMed = num(m.active_median_landed);
  const ref = top10Ok ? top10 : actMed !== null && actMed > 0 ? actMed : null;
  const priceReference: MarketSignals["price_reference"] = ref === null ? null : top10Ok ? "top10" : "active";
  const ourLanded = num(m.our_landed_cents) ?? (num(l.price_usd) !== null ? Math.round((l.price_usd as number) * 100) : null);
  const soldMed = num(m.sold_median_landed);
  const usable = !thin && fresh && ref !== null && ourLanded !== null;

  const above = usable && ourLanded! >= ref! * (1 + thr(m.price_gap_pct, DEFAULT_MARKET_RULES.price_gap_pct) / 100) - 1e-9
    && (soldMed === null || ourLanded! > soldMed);
  const sales = num(l.traffic?.sales_30d) ?? 0;
  const below = !above && usable && top10Ok && cause !== "low_conversion" && sales > 0
    && ourLanded! <= top10! * (1 - thr(m.price_below_pct, DEFAULT_MARKET_RULES.price_below_pct) / 100) + 1e-9
    && (soldMed === null || ourLanded! < soldMed);

  // Title signal.
  const have = titleWords(l.title);
  const hasTitle = have.size > 0;
  const minTitles = thr(m.top10_phrase_min_titles, DEFAULT_MARKET_RULES.top10_phrase_min_titles);
  const phrases = (Array.isArray(m.top10_mobile_phrases) ? m.top10_mobile_phrases : [])
    .map((x) => (typeof x === "string" ? { phrase: x, titles_seen: minTitles, in_first_40: 0 } : (x ?? {}) as Record<string, unknown>))
    .filter((x) => typeof x.phrase === "string" && (x.phrase as string).trim() && (num(x.titles_seen) ?? minTitles) >= minTitles);
  const kws = (Array.isArray(m.top_competitor_keywords) ? m.top_competitor_keywords : [])
    .map((x) => (typeof x === "string" ? { keyword: x, titles_seen: minTitles } : (x && typeof x === "object" ? { keyword: String((x as Record<string, unknown>).keyword ?? (x as Record<string, unknown>).word ?? ""), titles_seen: num((x as Record<string, unknown>).titles_seen) ?? minTitles } : { keyword: "", titles_seen: 0 })))
    .filter((x) => x.keyword.trim() && x.titles_seen >= minTitles);
  let basis: MarketSignals["title_gap_basis"] = null;
  let missingPhrases: string[] = [], missingKws: string[] = [], foldGaps: string[] = [], gap = false;
  if (hasTitle && top10n >= top10Min && phrases.length) {
    basis = "top10_mobile_phrases";
    const miss = phrases.filter((x) => !allWordsIn(x.phrase, have));
    missingPhrases = miss.map((x) => String(x.phrase));
    foldGaps = miss.filter((x) => (num(x.in_first_40) ?? 0) >= minTitles).map((x) => String(x.phrase));
    gap = missingPhrases.length >= 3;
  } else if (hasTitle && kws.length) {
    basis = "top_competitor_keywords";
    missingKws = kws.filter((x) => !allWordsIn(x.keyword, have)).map((x) => x.keyword);
    gap = missingKws.length >= 3;
  }

  // Teardown gaps (same rule as the view): our photos under the Top-10 average; we charge shipping while >= 50% of Top-10 ship free.
  const gaps: string[] = [];
  const ourPhotos = num(m.our_photo_count), top10Photos = num(m.top10_avg_photo_count), top10Free = num(m.top10_free_shipping_pct);
  if (ourPhotos !== null && top10Photos !== null && ourPhotos < top10Photos) gaps.push("photo_count_below_top10");
  if (m.our_free_shipping === false && top10Free !== null && top10Free >= 50) gaps.push("shipping_paid_vs_top10_free");

  const str = num(m.sell_through_rate);
  let tier: MarketSignals["demand_tier"] = null;
  if (str !== null && !thin) {
    tier = str * 100 >= thr(m.sell_through_high_pct, DEFAULT_MARKET_RULES.sell_through_high_pct) ? "high_demand"
      : str * 100 < thr(m.sell_through_low_pct, DEFAULT_MARKET_RULES.sell_through_low_pct) ? "crowded" : "balanced";
  }

  return {
    has_comps: true, thin_market: thin, fresh, price_reference: priceReference, reference_landed_cents: ref, our_landed_cents: ourLanded,
    price_not_best_total: above, priced_above_market: above, priced_below_market: below,
    title_keyword_gap: gap, title_gap_basis: basis, missing_phrases: missingPhrases, missing_keywords: missingKws, mobile_fold_gaps: foldGaps,
    teardown_gaps: gaps, demand_tier: tier, saturated: m.saturated === true, sell_through_rate: str,
  };
}

export function marketEvidence(l: ListingFacts, s: MarketSignals): Record<string, unknown> {
  const m = l.market ?? {};
  return {
    market_query: m.market_query ?? null, snapshot_et_date: m.snapshot_et_date ?? null, comps_age_days: num(m.comps_age_days), fresh: s.fresh,
    active_count: num(m.active_count), active_median_landed: num(m.active_median_landed),
    top10_n: num(m.top10_n), top10_median_landed: num(m.top10_median_landed),
    our_landed_cents: s.our_landed_cents, our_vs_active_pct: num(m.our_vs_active_pct), our_vs_top10_pct: num(m.our_vs_top10_pct),
    price_reference: s.price_reference, reference_landed_cents: s.reference_landed_cents, price_not_best_total: s.price_not_best_total,
    sold_source: m.sold_source ?? "none", sold_count: num(m.sold_count), sold_median_landed: num(m.sold_median_landed),
    sold_window_days: num(m.sold_window_days), sell_through_rate: s.sell_through_rate, demand_tier: s.demand_tier,
    top_competitor_keywords: m.top_competitor_keywords ?? [], top10_mobile_phrases: m.top10_mobile_phrases ?? [],
    top10_free_shipping_pct: num(m.top10_free_shipping_pct), top10_avg_photo_count: num(m.top10_avg_photo_count),
    top10_top_rated_pct: num(m.top10_top_rated_pct), our_photo_count: num(m.our_photo_count), our_free_shipping: m.our_free_shipping ?? null,
    teardown: m.teardown ?? null, teardown_gaps: s.teardown_gaps, junk_excluded_count: num(m.junk_excluded_count),
    thin_market: s.thin_market, saturated: s.saturated,
    title_keyword_gap: s.title_keyword_gap, title_gap_basis: s.title_gap_basis,
    missing_phrases: s.missing_phrases, missing_keywords: s.missing_keywords, mobile_fold_gaps: s.mobile_fold_gaps,
    priced_above_market: s.priced_above_market, priced_below_market: s.priced_below_market,
  };
}

export function diagnoseListing(l: ListingFacts): Diagnosis {
  const notes: string[] = [];
  const t = l.traffic ?? {};
  const base = {
    sku: l.sku, ebay_listing_id: l.ebay_listing_id ?? null,
    proposed_price_usd: null as number | null, priority_score: 0, site_mirror: false,
    evidence: {} as Record<string, unknown>,
  };
  const prot = protectedReason(l);
  if (prot) {
    return { ...base, excluded: true, cause: null, lever: "none", hold_notes: ["protected:" + prot], flags: [], needs_me: false };
  }
  const loss = labeledLossCause(l);
  const labelPending = !!(l.newest_sale && !l.newest_sale.label_known);
  const teachOnly = l.family_role === "teach_only" || l.family_role === "excluded";
  // Plan 71: market comps may set price_not_best_total; with no comps row the input fact is kept unchanged.
  const mk0 = marketSignals(l);
  if (mk0) l = { ...l, price_not_best_total: mk0.price_not_best_total };
  const finish = (cause: Cause, lever: Lever, flags: string[] = [], needs = false): Diagnosis => {
    const mk = mk0 ? marketSignals(l, cause) : null;
    if (mk) {
      const mf = MARKET_FLAGS.filter((f) => (mk as unknown as Record<string, boolean>)[f] === true);
      flags = [...flags, ...mf.filter((f) => !flags.includes(f))];
    }
    if (teachOnly && lever !== "none") { notes.push("family_" + l.family_role); lever = "none"; }
    const d: Diagnosis = { ...base, excluded: false, cause, lever, hold_notes: notes, flags, needs_me: needs };
    if (lever === "price" && num(l.price_usd) !== null && num(l.floor_usd) !== null && underFloor(l)) {
      d.proposed_price_usd = raiseTowardFloor(l.price_usd as number, l.floor_usd as number);
    }
    d.site_mirror = !!l.on_site && (lever === "price" || lever === "photos");
    const ep = expectedProfit(l, d);
    const ps = priorityScore(cause, {
      search_impressions_30d: t.search_impressions_30d, smoothed_search_ctr: t.smoothed_search_ctr,
      ctr_benchmark: t.ctr_benchmark, ctr_floor: t.ctr_floor,
      search_views_30d: t.search_views_30d, views_30d: t.views_30d,
      profit_per_unit_usd: l.profit_per_unit_usd, thin_margin_usd: l.thin_margin_usd,
      expected_profit_usd: ep,
    }, { priority_funnel_weight: t.priority_funnel_weight, thin_margin_usd: l.thin_margin_usd });
    d.priority_score = ps;
    const basis = t.ctr_basis ?? "total_fallback";
    Object.assign(d.evidence, {
      search_ctr: num(t.search_ctr), smoothed_search_ctr: num(t.smoothed_search_ctr),
      prior_ctr: num(t.prior_ctr), bayes_prior_impressions: num(t.bayes_prior_impressions),
      search_impressions_30d: num(t.search_impressions_30d), search_views_30d: num(t.search_views_30d),
      search_days: num(t.search_days), ctr_basis: basis, ctr_thin: t.ctr_thin ?? (basis === "total_fallback"),
      ctr_benchmark: num(t.ctr_benchmark), ctr_floor: num(t.ctr_floor),
      exhaustion: { exhausted: t.ctr_exhausted === true, failed_levers: t.failed_ctr_levers ?? [], reasons: t.ctr_exhaust_reasons ?? [], experiment_ids: t.ctr_exhaust_experiment_ids ?? [] },
      photo_target: photoTargetFor(cause), priority: buildPriorityEvidence(l, cause, ep, ps),
    });
    if (loss) d.evidence.loss_parts = loss.parts;
    if (mk) d.evidence.market = marketEvidence(l, mk);
    return d;
  };

  // Holds. A labeled losing sale still records its profit cause; the lever is none.
  const hold: Cause | null = stockMismatch(l) ? "stock_mismatch" : l.open_experiment ? "open_experiment" : null;
  if (hold) {
    if (loss) { notes.push(hold); return finish(loss.cause, "none", [], true); }
    return finish(hold, "none");
  }

  // Profit (labeled loss first). Unlabeled sale: profit causes wait.
  if (loss) {
    const lv = pickLever(l, loss.cause, notes);
    return finish(loss.cause, lv, [], true);
  }
  if (labelPending) notes.push("label_pending");
  else {
    if (underFloor(l)) return finish("under_floor", pickLever(l, "under_floor", notes));
    if (thinProfit(l)) return finish("thin_profit_hold", pickLever(l, "thin_profit_hold", notes));
  }

  // Funnel.
  const f = funnelCause(l);
  if (f) {
    const skip: Lever[] = [];
    if (f.cause === "low_impressions" && !profitOk(l)) skip.push("ads");
    // First unfrozen / non-exhausted lever for the funnel cause; if plan 67 would refuse its experiment,
    // name visibility_first instead (amendment 2026-12-20).
    const refused = l.plan67_refused_levers ?? [];
    const want = pickLever({ ...l, plan67_refused_levers: [] }, f.cause, notes, skip);
    if (want !== "none" && refused.includes(want)) {
      notes.push("plan67_refused:" + want);
      // Variation groups: category_auto always skips them (variation_group_skipped), so category is not an
      // applicable lever there; fall through to item_specifics (then title) instead.
      const vfSkip: Lever[] = String(l.item_group_key ?? "").trim() ? ["category"] : [];
      if (vfSkip.length) notes.push("variation_group_category_skipped");
      return finish("visibility_first", pickLever(l, "visibility_first", notes, vfSkip), f.flags);
    }
    return finish(f.cause, want, f.flags);
  }
  if (labelPending) return finish("label_pending", "none");
  return finish("healthy", "none");
}

// Variation group = one listing. Rows sharing item_group_key (or ebay_listing_id) collapse to one.
export function groupListings(rows: ListingFacts[]): ListingFacts[] {
  const byKey = new Map<string, ListingFacts>();
  for (const r of rows) {
    const key = String(r.item_group_key || r.ebay_listing_id || r.sku);
    const prev = byKey.get(key);
    if (!prev) { byKey.set(key, { ...r, variation_skus: [...(r.variation_skus ?? []), r.sku] }); continue; }
    prev.variation_skus = [...(prev.variation_skus ?? []), r.sku];
    prev.ebay_do_not_list = !!(prev.ebay_do_not_list || r.ebay_do_not_list);
    prev.site_only_backorder = !!(prev.site_only_backorder || r.site_only_backorder);
    prev.family_frozen_levers = [...new Set([...(prev.family_frozen_levers ?? []), ...(r.family_frozen_levers ?? [])])];
    if (!prev.open_experiment && r.open_experiment) prev.open_experiment = r.open_experiment;
    if (r.traffic?.ctr_exhausted || (r.traffic?.failed_ctr_levers?.length ?? 0) > 0) {
      prev.traffic = {
        ...(prev.traffic ?? {}),
        ctr_exhausted: !!(prev.traffic?.ctr_exhausted || r.traffic?.ctr_exhausted),
        failed_ctr_levers: [...new Set([...(prev.traffic?.failed_ctr_levers ?? []), ...(r.traffic?.failed_ctr_levers ?? [])])],
      };
    }
  }
  return [...byKey.values()];
}

export function diagnoseCatalog(rows: ListingFacts[]): Diagnosis[] {
  return attachMarketSaturation(groupListings(rows)).map(diagnoseListing);
}

// Write gate: the optimizer may write only the diagnosed lever, never for protected, frozen,
// teach-only, or open-experiment listings, and never with a missing diagnosis.
export function canWriteLever(d: Diagnosis | null | undefined, l: ListingFacts, lever: Lever): { allow: boolean; reason: string | null } {
  if (!d) return { allow: false, reason: "missing_diagnosis" };
  const prot = protectedReason(l);
  if (prot || d.excluded) return { allow: false, reason: "protected:" + (prot ?? "excluded") };
  if (lever === "none" || d.lever === "none") return { allow: false, reason: "lever_none" };
  if (lever !== d.lever) return { allow: false, reason: "not_named_lever" };
  if (l.open_experiment) return { allow: false, reason: "open_experiment" };
  if ((l.family_frozen_levers ?? []).includes(lever)) return { allow: false, reason: "family_freeze" };
  if (l.family_role === "teach_only" || l.family_role === "excluded") return { allow: false, reason: "family_" + l.family_role };
  if (lever === "price" && num(l.price_usd) !== null && d.proposed_price_usd !== null && d.proposed_price_usd < (l.price_usd as number) && (d.cause === "thin_profit_hold" || PROFIT_CAUSES.includes(d.cause as Cause))) {
    return { allow: false, reason: "no_price_cut_on_profit_cause" };
  }
  return { allow: true, reason: null };
}

// ---- Phase 5: rank and fail-closed rules ----
export const HELD_WRITE_KINDS: readonly string[] = [
  "title", "description", "photos", "price", "ads", "best_offer", "site_price",
  "category", "item_specifics", "pack",
];
// Plan 70 phase 6: multi_buy is hygiene (no experiment row, no lever), so a failed diagnosis never holds it.
export const UNHELD_WRITE_KINDS: readonly string[] = ["qty_sync", "revive", "seller_offer", "listing_create", "multi_buy"];
export const USAGE_SKIP_PCT = 70;

export interface RankedDiagnosis extends Diagnosis {
  rank: number | null; expected_profit_usd: number; rank_source: "diagnosis" | "agent";
  rank_reason: string | null; lever_source: "diagnosis" | "agent"; listing: ListingFacts;
}

// Expected profit of acting on the named lever. Caller may pass expected_profit_usd; else
// per-unit profit (plus the under-floor raise) times 30-day units, at least 1.
export function expectedProfit(l: ListingFacts & { expected_profit_usd?: number | null }, d: Diagnosis): number {
  const given = num(l.expected_profit_usd);
  if (given !== null) return r2(given);
  const unit = Math.max(0, num(l.profit_per_unit_usd) ?? 0);
  const price = num(l.price_usd);
  const raise = d.proposed_price_usd !== null && price !== null && d.proposed_price_usd > price ? d.proposed_price_usd - price : 0;
  const units = Math.max(1, num(l.traffic?.sales_30d) ?? 0);
  return r2((unit + raise) * units);
}

// Catalog rank by priority_score DESC, expected_profit_usd DESC, sku ASC. Excluded or lever-none rows get rank null.
export function rankCatalog(rows: ListingFacts[]): RankedDiagnosis[] {
  const facts = attachMarketSaturation(groupListings(rows));
  const all = facts.map((l) => {
    const d = diagnoseListing(l);
    return { ...d, rank: null as number | null, expected_profit_usd: expectedProfit(l, d), rank_source: "diagnosis" as const, rank_reason: null, lever_source: "diagnosis" as const, listing: l };
  });
  const act = all.filter((x) => !x.excluded && x.lever !== "none").sort(comparePriority);
  act.forEach((x, i) => { x.rank = i + 1; });
  const rest = all.filter((x) => x.rank === null);
  return [...act, ...rest];
}

export interface AgentReview {
  order?: { sku: string; reason?: string | null }[] | null;
  lever_changes?: { sku: string; lever: Lever; reason?: string | null }[] | null;
}
export interface ReviewContext { usage_pct?: number | null; away?: boolean | null; }

export function agentSkips(ctx: ReviewContext | null | undefined): string | null {
  if (ctx?.away) return "away";
  const u = num(ctx?.usage_pct);
  if (u !== null && u >= USAGE_SKIP_PCT) return "usage_70";
  return null;
}

// Apply KK Listings (or Smojo) review. Skip keeps the diagnosis lever and rank. A reorder or lever
// change without a data reason is ignored. A lever change must stay inside the cause's levers and
// not be family-frozen, plan 67 refused, or CTR-exhausted.
export function applyAgentReview(ranked: RankedDiagnosis[], review: AgentReview | null | undefined, ctx?: ReviewContext | null):
  { ranked: RankedDiagnosis[]; status: "applied" | "skipped" | "none"; skip_reason: string | null; ignored: string[] } {
  const copy = ranked.map((x) => ({ ...x, hold_notes: [...x.hold_notes] }));
  const skip = agentSkips(ctx);
  if (skip) return { ranked: copy, status: "skipped", skip_reason: skip, ignored: [] };
  if (!review) return { ranked: copy, status: "none", skip_reason: null, ignored: [] };
  const ignored: string[] = [];
  const has = (r: unknown) => typeof r === "string" && r.trim().length > 0;
  const by = new Map(copy.map((x) => [normSku(x.sku), x]));
  for (const c of review.lever_changes ?? []) {
    const x = by.get(normSku(c.sku));
    if (!x) { ignored.push("lever:" + c.sku + ":unknown"); continue; }
    if (!has(c.reason)) { ignored.push("lever:" + c.sku + ":no_reason"); continue; }
    if (x.excluded || !x.cause || !CAUSE_LEVERS[x.cause].includes(c.lever)) { ignored.push("lever:" + c.sku + ":outside_cause"); continue; }
    const b = leverBlocked(x.listing, c.lever, x.cause);
    if (b) { ignored.push("lever:" + c.sku + ":" + b); continue; }
    x.lever = c.lever; x.lever_source = "agent"; x.rank_reason = x.rank_reason ?? (c.reason as string);
  }
  const act = copy.filter((x) => x.rank !== null).sort((a, b) => (a.rank as number) - (b.rank as number));
  const front: RankedDiagnosis[] = [];
  for (const o of review.order ?? []) {
    const x = by.get(normSku(o.sku));
    if (!x || x.rank === null) { ignored.push("order:" + o.sku + ":not_actionable"); continue; }
    if (!has(o.reason)) { ignored.push("order:" + o.sku + ":no_reason"); continue; }
    if (front.includes(x)) continue;
    x.rank_source = "agent"; x.rank_reason = o.reason as string; front.push(x);
  }
  const ordered = [...front, ...act.filter((x) => !front.includes(x))];
  ordered.forEach((x, i) => { x.rank = i + 1; });
  return { ranked: [...ordered, ...copy.filter((x) => x.rank === null)], status: "applied", skip_reason: null, ignored };
}

export interface NightGate { hold_all: boolean; reason: string | null; missing: string[]; }

// Fail closed: a failed pass, or an active listing without today's diagnosis, holds listing writes.
export function nightGate(passOk: boolean, activeSkus: string[], ranked: RankedDiagnosis[] | null | undefined): NightGate {
  if (!passOk || !ranked) return { hold_all: true, reason: "diagnosis_pass_failed", missing: [] };
  const have = new Set<string>();
  for (const d of ranked) { have.add(normSku(d.sku)); for (const v of d.listing.variation_skus ?? []) have.add(normSku(v)); }
  const missing = activeSkus.map(normSku).filter((s) => !have.has(s));
  return missing.length ? { hold_all: true, reason: "missing_diagnosis", missing } : { hold_all: false, reason: null, missing: [] };
}

export function writeKindHeld(kind: string, gate: NightGate): boolean {
  if (UNHELD_WRITE_KINDS.includes(kind)) return false;
  return gate.hold_all && HELD_WRITE_KINDS.includes(kind);
}

// Existing caps take the top of the rank: listings whose lever is this lever, in rank order,
// passing the write gate, up to cap. Holds return nothing.
export function takeCap(ranked: RankedDiagnosis[], lever: Lever, cap: number, gate: NightGate): RankedDiagnosis[] {
  if (gate.hold_all || !(cap > 0)) return [];
  return ranked.filter((x) => x.rank !== null && x.lever === lever && canWriteLever(x, x.listing, lever).allow)
    .sort((a, b) => (a.rank as number) - (b.rank as number)).slice(0, Math.floor(cap));
}
