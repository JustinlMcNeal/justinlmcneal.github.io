// KK Brain plan 72 winner cloning and impression growth -- phase 5.
// Proven-converter test, stock guard, organic-rank guard, ad-boost proposal builder.
// Pure: no I/O, no DB, no network, no Deno, no node:* imports. Proposals only; nothing here writes or spends.
// Imports plan 54 floor / ad constants (read-only, pure) so the plan 65 floor semantics are the real ones.

import { AD_MAX_PCT, AD_MIN_PCT, AD_RAISE_STEP_PCT, checkFloor, exposureCapPct, type FloorArgs } from "./priceOfferOptimizeCore.ts";

export const GROWTH_FROZEN_SKUS: readonly string[] = ["KK-0025", "KK-0034", "KK-0034B", "KK-0054", "KK-0067", "KK-0069", "KK-0067-0069B"];
export const GROWTH_DNL_SKUS: readonly string[] = ["KK-0025", "KK-0034", "KK-0034B", "KK-0054", "KK-0033", "KK-0005"];

export interface GrowthConfig {
  winner_min_sales_30d?: number;
  winner_ad_enabled?: boolean;
  winner_ad_max_rate_pct?: number | null;
  winner_ad_raise_points?: number;
  min_ad_boost_stock?: number;
  min_ad_boost_days_of_stock?: number;
  velocity_window_days?: number;
  ad_boost_organic_skip_top?: number;
  ad_boost_rank_max?: number;
  rank_max_age_days?: number;
  demand_weight_high?: number;
  demand_weight_balanced?: number;
  demand_weight_crowded?: number;
  /** Plan 71 max_comps_age_days (7). */
  max_comps_age_days?: number;
}

export const DEFAULT_GROWTH_CONFIG = {
  winner_min_sales_30d: 2,
  winner_ad_enabled: false,
  winner_ad_max_rate_pct: null as number | null,
  winner_ad_raise_points: 2,
  min_ad_boost_stock: 3,
  min_ad_boost_days_of_stock: 14,
  velocity_window_days: 30,
  ad_boost_organic_skip_top: 3,
  ad_boost_rank_max: 25,
  rank_max_age_days: 7,
  demand_weight_high: 1.5,
  demand_weight_balanced: 1.0,
  demand_weight_crowded: 0.5,
  max_comps_age_days: 7,
};

export const isNum = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
export const r2 = (n: number): number => Math.round(n * 100) / 100;
const cfgNum = (v: unknown, d: number): number => (isNum(v) ? v : d);

/** Probe SKUs use KK-0064 while products.code uses KK_0064 (finding l / detail 6). */
export function normSku(sku: unknown): string {
  return String(sku ?? "").trim().toUpperCase().replace(/_/g, "-");
}

export interface ProtectionLike {
  sku?: string | null;
  ebay_do_not_list?: boolean | null;
  backorder?: boolean | null;
  hack_order?: boolean | null;
  site_only?: boolean | null;
  frozen?: boolean | null;
}

/** Do-not-list / backorder / hack-order / frozen: never proposed. do_not_list other than explicit false fails closed. */
export function protectionReason(l: ProtectionLike): string | null {
  const sku = normSku(l.sku);
  if (l.ebay_do_not_list !== false || GROWTH_DNL_SKUS.includes(sku)) return "do_not_list";
  if (l.backorder === true || l.hack_order === true || l.site_only === true) return "backorder";
  if (l.frozen === true || GROWTH_FROZEN_SKUS.includes(sku)) return "frozen";
  return null;
}

export function demandWeight(tier: unknown, cfg: GrowthConfig = {}, staleOrThin = false): number {
  if (staleOrThin) return 1.0;
  const t = String(tier ?? "").trim().toLowerCase();
  if (t === "high_demand") return cfgNum(cfg.demand_weight_high, DEFAULT_GROWTH_CONFIG.demand_weight_high);
  if (t === "crowded") return cfgNum(cfg.demand_weight_crowded, DEFAULT_GROWTH_CONFIG.demand_weight_crowded);
  if (t === "balanced") return cfgNum(cfg.demand_weight_balanced, DEFAULT_GROWTH_CONFIG.demand_weight_balanced);
  return 1.0;
}

export function growthRankScore(priorityScore: unknown, tier: unknown, cfg: GrowthConfig = {}, staleOrThin = false): number {
  const p = isNum(priorityScore) ? priorityScore : 0;
  return r2(p * demandWeight(tier, cfg, staleOrThin) * 1000) / 1000;
}

export interface WinnerListing extends ProtectionLike {
  listing_id?: string | null;
  ctr_usable?: boolean | null;
  smoothed_search_ctr?: number | null;
  p75_search_ctr?: number | null;
  sales_30d?: number | null;
  qty_available?: number | null;
  open_price_experiment?: boolean | null;
  open_ads_experiment?: boolean | null;
  open_best_offer_experiment?: boolean | null;
  price_cents?: number | null;
  floor?: Omit<FloorArgs, "channel" | "adPct"> | null;
}

export interface ProvenResult { ok: boolean; reasons: string[]; profit_after_fee_usd: number | null; floor_cents: number | null; }

/**
 * Proven converter (README Pillar 2). proposedAdPct = the ad rate the profit is judged at
 * (null = without the ad-fee term, used by margin recovery).
 */
export function isProvenConverter(l: WinnerListing, cfg: GrowthConfig = {}, proposedAdPct: number | null = null): ProvenResult {
  const reasons: string[] = [];
  const minSales = cfgNum(cfg.winner_min_sales_30d, DEFAULT_GROWTH_CONFIG.winner_min_sales_30d);
  if (l.ctr_usable !== true) reasons.push("ctr_not_usable");
  if (!isNum(l.smoothed_search_ctr) || !isNum(l.p75_search_ctr)) reasons.push("ctr_missing");
  else if (l.smoothed_search_ctr < l.p75_search_ctr) reasons.push("ctr_below_p75");
  if (!isNum(l.sales_30d) || l.sales_30d < minSales) reasons.push("sales_below_min");
  if (!isNum(l.qty_available) || l.qty_available <= 0) reasons.push("not_in_stock");
  if (l.open_price_experiment === true || l.open_ads_experiment === true || l.open_best_offer_experiment === true) reasons.push("open_experiment");
  const prot = protectionReason(l);
  if (prot) reasons.push(prot);
  let profit: number | null = null;
  let floorCents: number | null = null;
  if (!l.floor || !isNum(l.price_cents)) reasons.push("missing_cost");
  else {
    const fc = checkFloor(l.price_cents, { ...l.floor, channel: "ebay", adPct: isNum(proposedAdPct) ? proposedAdPct : 0 });
    profit = fc.profitUsd;
    floorCents = fc.floorCents;
    if (!fc.ok) reasons.push(fc.reason === "below_floor" ? "profit_below_floor" : "missing_cost");
  }
  return { ok: reasons.length === 0, reasons, profit_after_fee_usd: profit, floor_cents: floorCents };
}

export interface GuardResult { ok: boolean; reason: string | null; days_of_stock?: number | null; age_days?: number | null; }

/** Stock guard: refuse qty < min stock OR days of stock < min days; zero velocity = unlimited; unknown qty refuses. */
export function stockGuard(qtyAvailable: unknown, unitsInWindow: unknown, cfg: GrowthConfig = {}): GuardResult {
  if (!isNum(qtyAvailable)) return { ok: false, reason: "qty_unknown", days_of_stock: null };
  const minStock = cfgNum(cfg.min_ad_boost_stock, DEFAULT_GROWTH_CONFIG.min_ad_boost_stock);
  const minDays = cfgNum(cfg.min_ad_boost_days_of_stock, DEFAULT_GROWTH_CONFIG.min_ad_boost_days_of_stock);
  const windowDays = cfgNum(cfg.velocity_window_days, DEFAULT_GROWTH_CONFIG.velocity_window_days);
  if (qtyAvailable < minStock) return { ok: false, reason: "stock_low", days_of_stock: null };
  if (!isNum(unitsInWindow) || unitsInWindow < 0) return { ok: false, reason: "velocity_unknown", days_of_stock: null };
  if (unitsInWindow === 0) return { ok: true, reason: null, days_of_stock: null };
  const days = qtyAvailable / (unitsInWindow / windowDays);
  if (days < minDays) return { ok: false, reason: "days_of_stock_low", days_of_stock: r2(days) };
  return { ok: true, reason: null, days_of_stock: r2(days) };
}

const DAY_MS = 86_400_000;
/** Day number for an ET date string (YYYY-MM-DD) or ISO timestamp / ms. */
export function dayNumber(v: unknown): number | null {
  if (v == null) return null;
  if (typeof v === "number") return Number.isFinite(v) ? Math.floor(v / DAY_MS) : null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : Math.floor(v.getTime() / DAY_MS);
  const s = String(v).trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (!m) return null;
  return Math.floor(Date.UTC(+m[1], +m[2] - 1, +m[3]) / DAY_MS);
}

/** Organic-rank guard: <= skip_top refuses organic_top3; 4..rank_max passes; beyond / absent / stale refuses. */
export function rankGuard(rank: unknown, observedAt: unknown, now: unknown, cfg: GrowthConfig = {}): GuardResult {
  const skipTop = cfgNum(cfg.ad_boost_organic_skip_top, DEFAULT_GROWTH_CONFIG.ad_boost_organic_skip_top);
  const rankMax = cfgNum(cfg.ad_boost_rank_max, DEFAULT_GROWTH_CONFIG.ad_boost_rank_max);
  const maxAge = cfgNum(cfg.rank_max_age_days, DEFAULT_GROWTH_CONFIG.rank_max_age_days);
  if (!isNum(rank) || rank < 1) return { ok: false, reason: "rank_absent" };
  const dObs = dayNumber(observedAt);
  const dNow = dayNumber(now);
  if (dObs == null || dNow == null) return { ok: false, reason: "rank_date_missing", age_days: null };
  const age = dNow - dObs;
  if (age < 0 || age > maxAge) return { ok: false, reason: "rank_stale", age_days: age };
  if (rank <= skipTop) return { ok: false, reason: "organic_top3", age_days: age };
  if (rank > rankMax) return { ok: false, reason: "rank_beyond_max", age_days: age };
  return { ok: true, reason: null, age_days: age };
}

export interface BoostListing extends WinnerListing {
  units_in_window?: number | null;
  units_30d?: number | null;
  organic_rank?: number | null;
  rank_observed_on?: string | null;
  campaign_id?: string | null;
  campaign_protected?: boolean | null;
  ad_changed_within_churn?: boolean | null;
  priority_score?: number | null;
  demand_tier?: string | null;
  demand_stale?: boolean | null;
  thin_market?: boolean | null;
}

export interface ExposureInput {
  exposureSumPct?: number | null;
  exposureBaselinePct?: number | null;
  protectedCampaignIds?: readonly string[] | null;
  now?: string | number | Date | null;
}

export interface AdBoostResult {
  ok: boolean;
  kind: "ad_boost";
  sku: string | null;
  listing_id: string | null;
  reasons: string[];
  current_rate_pct: number | null;
  proposed_rate_pct: number | null;
  growth_rank_score: number;
  demand_weight: number;
  evidence: Record<string, unknown>;
  dry_run_only: boolean;
}

/** Ad-boost proposal builder (plan 54 ads lever only). Refuses unless every gate and both guards pass. */
export function planAdBoost(l: BoostListing, currentRatePct: unknown, cfg: GrowthConfig = {}, exposure: ExposureInput = {}): AdBoostResult {
  const reasons: string[] = [];
  const staleOrThin = l.demand_stale === true || l.thin_market === true;
  const weight = demandWeight(l.demand_tier, cfg, staleOrThin);
  const out: AdBoostResult = {
    ok: false, kind: "ad_boost", sku: l.sku ?? null, listing_id: l.listing_id ?? null, reasons,
    current_rate_pct: isNum(currentRatePct) ? currentRatePct : null, proposed_rate_pct: null,
    growth_rank_score: growthRankScore(l.priority_score, l.demand_tier, cfg, staleOrThin), demand_weight: weight,
    evidence: {}, dry_run_only: cfg.winner_ad_enabled !== true,
  };
  if (cfg.winner_ad_enabled !== true) reasons.push("winner_ad_disabled");
  const ceiling = cfg.winner_ad_max_rate_pct;
  if (!isNum(ceiling)) reasons.push("ceiling_null");

  const cur = isNum(currentRatePct) ? currentRatePct : null;
  if (cur == null || cur < 0) reasons.push("current_rate_unknown");
  const step = Math.min(cfgNum(cfg.winner_ad_raise_points, DEFAULT_GROWTH_CONFIG.winner_ad_raise_points), AD_RAISE_STEP_PCT);
  let next: number | null = null;
  if (cur != null && cur >= 0) {
    if (cur > 0 && cur < AD_MIN_PCT) reasons.push("current_rate_below_ad_min");
    if (cur > AD_MAX_PCT - AD_RAISE_STEP_PCT) reasons.push("at_ad_max");
    next = cur <= 0 ? AD_MIN_PCT : r2(cur + step);
    if (isNum(ceiling)) next = Math.min(next, ceiling);
    next = Math.min(next, AD_MAX_PCT);
    if (next <= cur) reasons.push("at_ad_ceiling");
  }
  out.proposed_rate_pct = next;

  const proven = isProvenConverter(l, cfg, next);
  if (!proven.ok) reasons.push("not_proven_converter", ...proven.reasons.map((x) => "winner:" + x));

  const units = l.units_in_window ?? l.units_30d;
  const sg = stockGuard(l.qty_available, units, cfg);
  if (!sg.ok) reasons.push("stock_guard:" + sg.reason);
  const rg = rankGuard(l.organic_rank, l.rank_observed_on, exposure.now, cfg);
  if (!rg.ok) reasons.push("rank_guard:" + rg.reason);

  const protIds = (exposure.protectedCampaignIds ?? []).map(String);
  if (l.campaign_protected === true || (l.campaign_id != null && protIds.includes(String(l.campaign_id)))) reasons.push("protected_campaign");
  if (l.ad_changed_within_churn === true) reasons.push("lever_churn");

  const capPct = exposureCapPct(isNum(exposure.exposureBaselinePct) ? exposure.exposureBaselinePct : null);
  if (capPct == null) reasons.push("no_exposure_baseline");
  else if (!isNum(exposure.exposureSumPct)) reasons.push("exposure_unknown");
  else if (cur != null && next != null && exposure.exposureSumPct + (next - cur) > capPct + 1e-9) reasons.push("exposure_cap");

  out.evidence = {
    smoothed_search_ctr: l.smoothed_search_ctr ?? null,
    p75_search_ctr: l.p75_search_ctr ?? null,
    sales_30d: l.sales_30d ?? null,
    profit_after_fee_usd: proven.profit_after_fee_usd,
    floor_cents: proven.floor_cents,
    qty_available: l.qty_available ?? null,
    days_of_stock: sg.days_of_stock ?? (sg.ok ? "unlimited" : null),
    organic_rank: l.organic_rank ?? null,
    rank_observed_on: l.rank_observed_on ?? null,
    current_rate_pct: cur,
    proposed_rate_pct: next,
    ceiling_pct: isNum(ceiling) ? ceiling : null,
    exposure_sum_pct: exposure.exposureSumPct ?? null,
    exposure_cap_pct: capPct,
    demand_tier: l.demand_tier ?? null,
  };
  out.ok = reasons.length === 0;
  if (!out.ok) out.proposed_rate_pct = null;
  return out;
}

/** Rank boost results by growth_rank_score desc (high_demand first, crowded last), then sku. */
export function rankAdBoosts<T extends { growth_rank_score: number; sku?: string | null }>(rows: readonly T[]): T[] {
  return [...rows].sort((a, b) => b.growth_rank_score - a.growth_rank_score || String(a.sku ?? "").localeCompare(String(b.sku ?? "")));
}
