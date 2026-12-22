// KK Brain plan 72 winner cloning and impression growth -- phase 5.
// Lifecycle proposal builders: ad taper, margin recovery, fresh relist.
// Pure: no I/O, no DB, no network, no Deno, no node:* imports. Proposal builders only:
// nothing here lowers an ad, changes a price, ends or relists a listing.

import { AD_MIN_PCT, checkFloor, LEVER_CHURN_DAYS, maxMoveCents, type FloorArgs } from "./priceOfferOptimizeCore.ts";
import { dayNumber, isNum, isProvenConverter, normSku, protectionReason, r2, type GrowthConfig, type WinnerListing } from "./growthWinnerCore.ts";

/** Phase 1 finding (m): plan 54 allows remove_listing_ad as the step below AD_MIN_PCT. */
export const TAPER_REMOVAL_ALLOWED = true;

export interface LifecycleConfig extends GrowthConfig {
  ad_taper_enabled?: boolean;
  ad_taper_top_rank?: number;
  ad_taper_hold_days?: number;
  ad_taper_step_points?: number;
  margin_recovery_enabled?: boolean;
  margin_recovery_step_min_pct?: number;
  margin_recovery_step_max_pct?: number;
  fresh_relist_enabled?: boolean;
  fresh_relist_min_stock?: number;
  fresh_relist_zero_sales_days?: number;
  fresh_relist_stalled_impressions?: number;
  fresh_relist_min_sell_through?: number | null;
}

export const DEFAULT_LIFECYCLE_CONFIG = {
  ad_taper_top_rank: 3,
  ad_taper_hold_days: 14,
  ad_taper_step_points: 2,
  margin_recovery_step_min_pct: 5,
  margin_recovery_step_max_pct: 10,
  fresh_relist_min_stock: 3,
  fresh_relist_zero_sales_days: 60,
  fresh_relist_stalled_impressions: 25,
  fresh_relist_min_sell_through: null as number | null,
  max_comps_age_days: 7,
};

const cn = (v: unknown, d: number): number => (isNum(v) ? v : d);

export interface ProposalResult {
  ok: boolean;
  kind: string;
  sku: string | null;
  listing_id?: string | null;
  reasons: string[];
  payload: Record<string, unknown>;
}

export interface RankObservation { observed_on?: string | null; rank?: number | null; position?: number | null; }

export interface TaperListing extends WinnerListing {
  /** Applied plan 72 ad_boost on this listing (finding m: only these count as boosted). */
  applied_ad_boost?: boolean | null;
  campaign_id?: string | null;
  campaign_protected?: boolean | null;
}

/**
 * Ad taper: rank <= top on every observed day for hold_days consecutive days ending at the latest
 * observation; a missing day, an absent rank, or a rank above top breaks the run.
 */
export function planAdTaper(l: TaperListing, rankHistory: readonly RankObservation[] | null | undefined, currentRatePct: unknown, cfg: LifecycleConfig = {}, opts: { protectedCampaignIds?: readonly string[] | null } = {}): ProposalResult {
  const reasons: string[] = [];
  const top = cn(cfg.ad_taper_top_rank, DEFAULT_LIFECYCLE_CONFIG.ad_taper_top_rank);
  const hold = cn(cfg.ad_taper_hold_days, DEFAULT_LIFECYCLE_CONFIG.ad_taper_hold_days);
  const step = cn(cfg.ad_taper_step_points, DEFAULT_LIFECYCLE_CONFIG.ad_taper_step_points);
  const res: ProposalResult = { ok: false, kind: "ad_taper", sku: l.sku ?? null, listing_id: l.listing_id ?? null, reasons, payload: {} };

  const prot = protectionReason(l);
  if (prot) reasons.push(prot);
  if (l.applied_ad_boost !== true) reasons.push("not_boosted_by_plan72");
  const protIds = (opts.protectedCampaignIds ?? []).map(String);
  if (l.campaign_protected === true || (l.campaign_id != null && protIds.includes(String(l.campaign_id)))) reasons.push("protected_campaign");

  // One observation per day; conflicting duplicates keep the worst (highest / absent) rank.
  const byDay = new Map<number, number | null>();
  for (const o of rankHistory ?? []) {
    const d = dayNumber(o.observed_on);
    if (d == null) continue;
    const rk = isNum(o.rank) ? o.rank : isNum(o.position) ? o.position : null;
    if (!byDay.has(d)) byDay.set(d, rk);
    else {
      const prev = byDay.get(d) ?? null;
      byDay.set(d, prev == null || rk == null ? null : Math.max(prev, rk));
    }
  }
  const days = [...byDay.keys()].sort((a, b) => b - a);
  let run = 0;
  let breakReason: string | null = null;
  const runRanks: { day: number; rank: number | null }[] = [];
  if (days.length === 0) breakReason = "no_rank_history";
  for (let i = 0; i < days.length; i++) {
    if (i > 0 && days[i - 1] - days[i] !== 1) { breakReason = "missing_day"; break; }
    const rk = byDay.get(days[i]) ?? null;
    if (rk == null) { breakReason = "rank_absent"; break; }
    if (rk > top) { breakReason = "rank_above_top"; break; }
    run++;
    runRanks.push({ day: days[i], rank: rk });
    if (run >= hold) break;
  }
  if (run < hold) reasons.push("hold_not_met" + (breakReason ? ":" + breakReason : ""));

  const cur = isNum(currentRatePct) ? currentRatePct : null;
  let action: "lower" | "remove" | null = null;
  let next: number | null = null;
  if (cur == null || cur <= 0) reasons.push("no_ad_rate");
  else if (cur <= AD_MIN_PCT) {
    if (TAPER_REMOVAL_ALLOWED) { action = "remove"; next = 0; }
    else reasons.push("at_ad_min");
  } else {
    action = "lower";
    next = Math.max(r2(cur - step), AD_MIN_PCT);
  }

  res.payload = {
    action,
    route: action === "remove" ? "remove_listing_ad" : action === "lower" ? "set_listing_ad" : null,
    current_rate_pct: cur,
    proposed_rate_pct: next,
    hold_days_required: hold,
    hold_days_observed: run,
    run_break: run >= hold ? null : breakReason,
    top_rank: top,
    ranks: runRanks.map((x) => x.rank),
    latest_observed_day: days.length ? new Date(days[0] * 86_400_000).toISOString().slice(0, 10) : null,
    proposal_only: true,
  };
  res.ok = reasons.length === 0 && action != null;
  return res;
}

export interface MarketContext {
  top10_median_landed?: number | null;
  /** Unit of top10_median_landed; plan 71 view value is treated as cents unless "usd". */
  median_unit?: "cents" | "usd" | null;
  priced_below_market?: boolean | null;
  thin_market?: boolean | null;
  comps_age_days?: number | null;
  fresh?: boolean | null;
  demand_tier?: string | null;
  sell_through_rate?: number | null;
}

function medianCents(m: MarketContext): number | null {
  const v = m.top10_median_landed;
  if (!isNum(v) || v <= 0) return null;
  return m.median_unit === "usd" ? Math.round(v * 100) : Math.round(v);
}

function compsProblem(m: MarketContext | null | undefined, cfg: LifecycleConfig): string | null {
  if (!m) return "comps_missing";
  if (m.thin_market === true) return "comps_thin";
  const maxAge = cn(cfg.max_comps_age_days, DEFAULT_LIFECYCLE_CONFIG.max_comps_age_days);
  if (m.fresh === false) return "comps_stale";
  if (!isNum(m.comps_age_days)) return m.fresh === true ? null : "comps_freshness_unknown";
  if (m.comps_age_days > maxAge) return "comps_stale";
  return null;
}

export interface MarginListing extends WinnerListing {
  our_landed_cents?: number | null;
  days_since_price_change?: number | null;
}

/** Margin-recovery price proposal for a priced_below_market proven converter. Proposal only; no price writer. */
export function planMarginRecovery(l: MarginListing, market: MarketContext | null | undefined, cfg: LifecycleConfig = {}): ProposalResult {
  const reasons: string[] = [];
  const res: ProposalResult = { ok: false, kind: "margin_recovery_price", sku: l.sku ?? null, listing_id: l.listing_id ?? null, reasons, payload: {} };
  if (cfg.margin_recovery_enabled !== true) reasons.push("margin_recovery_disabled");
  const proven = isProvenConverter(l, cfg, null);
  if (!proven.ok) reasons.push("not_proven_converter", ...proven.reasons.map((x) => "winner:" + x));
  if (l.open_price_experiment === true) reasons.push("open_price_experiment");
  if (isNum(l.days_since_price_change) && l.days_since_price_change < LEVER_CHURN_DAYS) reasons.push("price_churn");
  const cp = compsProblem(market, cfg);
  if (cp) reasons.push(cp);
  const m = market ?? {};
  const median = medianCents(m);
  const cur = isNum(l.price_cents) ? l.price_cents : null;
  if (median == null) reasons.push("median_missing");
  if (cur == null || cur <= 0) reasons.push("price_unknown");

  const minStep = cn(cfg.margin_recovery_step_min_pct, DEFAULT_LIFECYCLE_CONFIG.margin_recovery_step_min_pct);
  const maxStep = cn(cfg.margin_recovery_step_max_pct, DEFAULT_LIFECYCLE_CONFIG.margin_recovery_step_max_pct);
  let belowMarket = m.priced_below_market === true;
  if (m.priced_below_market == null && median != null && cur != null) belowMarket = cur <= median * 0.85;
  if (!belowMarket) reasons.push("not_priced_below_market");

  let proposed: number | null = null;
  let stepPct: number | null = null;
  if (cur != null && cur > 0 && median != null) {
    const cap = maxMoveCents(cur);
    const upper = Math.min(cur + cap, median, Math.floor(cur * (1 + maxStep / 100) + 1e-9));
    const lower = Math.ceil(cur * (1 + minStep / 100) - 1e-9);
    if (upper < lower) reasons.push("no_step_within_limits");
    else {
      proposed = upper;
      stepPct = r2(((proposed - cur) / cur) * 100);
      if (l.floor) {
        const fc = checkFloor(proposed, { ...l.floor, channel: "ebay", adPct: 0 });
        if (!fc.ok) { reasons.push("floor_breach:" + fc.reason); }
      } else reasons.push("missing_cost");
      if (proposed < cur) reasons.push("floor_breach");
    }
  }
  res.payload = {
    current_price_cents: cur,
    proposed_price_cents: proposed,
    step_pct: stepPct,
    top10_median_landed_cents: median,
    comps_age_days: m.comps_age_days ?? null,
    thin_market: m.thin_market ?? null,
    smoothed_search_ctr: l.smoothed_search_ctr ?? null,
    p75_search_ctr: l.p75_search_ctr ?? null,
    sales_30d: l.sales_30d ?? null,
    proposal_only: true,
  };
  res.ok = reasons.length === 0 && proposed != null;
  if (!res.ok) { res.payload.proposed_price_cents = null; res.payload.step_pct = null; }
  return res;
}

export interface RelistListing extends WinnerListing {
  sales_60d?: number | null;
  days_since_last_sale?: number | null;
  days_listed?: number | null;
  ctr_exhausted?: boolean | null;
  impressions_30d?: number | null;
  search_impressions_30d?: number | null;
  open_experiment?: boolean | null;
}

/** Fresh-relist ("End & Sell Similar" candidate) proposal. Proposal only; never ends or relists. */
export function planFreshRelist(l: RelistListing, market: MarketContext | null | undefined, cfg: LifecycleConfig = {}): ProposalResult {
  const reasons: string[] = [];
  const res: ProposalResult = { ok: false, kind: "fresh_relist", sku: l.sku ?? null, listing_id: l.listing_id ?? null, reasons, payload: {} };
  const prot = protectionReason(l);
  if (prot) reasons.push(prot);

  const m = market ?? {};
  const minSt = cfg.fresh_relist_min_sell_through;
  const tier = String(m.demand_tier ?? "").trim().toLowerCase();
  const demandOk = tier === "high_demand" || (isNum(minSt) && isNum(m.sell_through_rate) && m.sell_through_rate >= minSt);
  if (!demandOk) reasons.push("not_high_demand");

  const minStock = cn(cfg.fresh_relist_min_stock, DEFAULT_LIFECYCLE_CONFIG.fresh_relist_min_stock);
  if (!isNum(l.qty_available) || l.qty_available < minStock) reasons.push("stock_low");

  const zeroDays = cn(cfg.fresh_relist_zero_sales_days, DEFAULT_LIFECYCLE_CONFIG.fresh_relist_zero_sales_days);
  const sinceSale = isNum(l.days_since_last_sale) ? l.days_since_last_sale : isNum(l.days_listed) ? l.days_listed : null;
  const noSales = (l.sales_60d == null || l.sales_60d === 0) && sinceSale != null && sinceSale >= zeroDays;
  if (!noSales) reasons.push("sold_within_window_or_unknown");

  const stalledAt = cn(cfg.fresh_relist_stalled_impressions, DEFAULT_LIFECYCLE_CONFIG.fresh_relist_stalled_impressions);
  const impr = isNum(l.search_impressions_30d) ? l.search_impressions_30d : isNum(l.impressions_30d) ? l.impressions_30d : null;
  const exhausted = l.ctr_exhausted === true;
  const stalled = impr != null && impr < stalledAt;
  if (!exhausted && !stalled) reasons.push("not_exhausted_or_stalled");

  if (l.open_experiment === true || l.open_price_experiment === true || l.open_ads_experiment === true || l.open_best_offer_experiment === true) reasons.push("open_experiment");

  res.payload = {
    demand_tier: m.demand_tier ?? null,
    sell_through_rate: m.sell_through_rate ?? null,
    qty_available: l.qty_available ?? null,
    days_since_last_sale: sinceSale,
    zero_sales_days_required: zeroDays,
    ctr_exhausted: exhausted,
    search_impressions_30d: impr,
    stalled,
    note: "Candidate for Justin's explicit approval (decided_by must be Justin). No claim of a Newly Listed boost.",
    requires_owner_approval: true,
    proposal_only: true,
    sku_norm: normSku(l.sku),
  };
  res.ok = reasons.length === 0;
  return res;
}
