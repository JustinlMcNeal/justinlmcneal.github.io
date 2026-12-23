// KK Brain plan 72 winner cloning and impression growth -- phase 5.
// Offer-context ordering and step choice for plan 42's existing seller-offer flow.
// Pure: no I/O, no DB, no network, no Deno, no node:* imports. Never sends an offer.
// Plan 42 floor / discount rules are reused read-only (DISCOUNT_STEPS, chooseDiscount).

import { DISCOUNT_STEPS, chooseDiscount, offerPriceCents, type DiscountResult, type FloorInputs } from "./brainSellerOfferPolicy.ts";
import { isNum } from "./growthWinnerCore.ts";

export interface OfferContextConfig {
  offer_context_enabled?: boolean;
  offer_above_median_pct?: number;
  max_comps_age_days?: number;
}
export const DEFAULT_OFFER_CONTEXT_CONFIG = { offer_context_enabled: false, offer_above_median_pct: 5, max_comps_age_days: 7 };

export interface OfferCandInput {
  listingId?: string | null;
  listing_id?: string | null;
  sku?: string | null;
  ebayEligible?: boolean | null;
  ebay_eligible?: boolean | null;
  [k: string]: unknown;
}

export interface DiagnosisInput {
  listing_id?: string | null;
  listingId?: string | null;
  sku?: string | null;
  cause?: string | null;
  primary_cause?: string | null;
  flags?: readonly string[] | Record<string, unknown> | null;
  evidence?: Record<string, unknown> | null;
  priority_score?: number | null;
}

const lid = (x: { listingId?: string | null; listing_id?: string | null }): string => String(x.listingId ?? x.listing_id ?? "").trim();

function hasFlag(d: DiagnosisInput, flag: string): boolean {
  const f = d.flags;
  if (Array.isArray(f) && f.includes(flag)) return true;
  if (f && !Array.isArray(f) && (f as Record<string, unknown>)[flag] === true) return true;
  const ev = d.evidence;
  if (ev) {
    const ef = ev.flags;
    if (Array.isArray(ef) && ef.includes(flag)) return true;
    if (ef && typeof ef === "object" && !Array.isArray(ef) && (ef as Record<string, unknown>)[flag] === true) return true;
    if (ev[flag] === true) return true;
  }
  return false;
}

function isLowConversionCtrOk(d: DiagnosisInput): boolean {
  const cause = String(d.cause ?? d.primary_cause ?? "").trim();
  return cause === "low_conversion" && hasFlag(d, "ctr_ok");
}

export interface OrderedOfferCandidate extends OfferCandInput { priority_score: number; context_rank: number; }

/**
 * Prioritize, never drop: every candidate is kept so plan 42 planOffers still reports it in planned or skipped.
 * Order: tier 0 = eBay-eligible and diagnosed low_conversion + ctr_ok, tier 1 = other eBay-eligible listings
 * (any other cause, or no diagnosis), tier 2 = not eBay-eligible (plan 42 marks not_ebay_eligible); then plan 70
 * priority_score desc, then listingId (plan 42 tie order). Plan 42 skips are applied by plan 42 itself.
 */
export function orderOfferCandidates(candidates: readonly OfferCandInput[], diagnoses: readonly DiagnosisInput[] | null | undefined): OrderedOfferCandidate[] {
  const byListing = new Map<string, DiagnosisInput>();
  const bySku = new Map<string, DiagnosisInput>();
  for (const d of diagnoses ?? []) {
    const id = lid(d);
    if (id) byListing.set(id, d);
    if (d.sku) bySku.set(String(d.sku).trim().toUpperCase().replace(/_/g, "-"), d);
  }
  const out: Array<OrderedOfferCandidate & { tier: number }> = [];
  for (const c of candidates ?? []) {
    const eligible = (c.ebayEligible ?? c.ebay_eligible) === true;
    const id = lid(c);
    const d = (id && byListing.get(id)) || (c.sku ? bySku.get(String(c.sku).trim().toUpperCase().replace(/_/g, "-")) : undefined);
    const tier = !eligible ? 2 : d && isLowConversionCtrOk(d) ? 0 : 1;
    out.push({ ...c, priority_score: d && isNum(d.priority_score) ? d.priority_score : 0, context_rank: 0, tier });
  }
  out.sort((a, b) => a.tier - b.tier || b.priority_score - a.priority_score || lid(a).localeCompare(lid(b)));
  return out.map(({ tier: _tier, ...c }, i) => ({ ...c, context_rank: i + 1 }));
}

export interface OfferMarket {
  median_landed?: number | null;
  p25_landed?: number | null;
  thin_market?: boolean | null;
  comps_age_days?: number | null;
  fresh?: boolean | null;
}

export type FloorOk = ((stepPct: number) => boolean) | readonly number[] | null | undefined;

export interface OfferStepChoice {
  action: "offer" | "skip" | "none";
  discountPct: number | null;
  source: "plan42" | "context" | "context_skip";
  reason: string;
}

function compsUsable(m: OfferMarket | null | undefined, cfg: OfferContextConfig): string | null {
  if (!m) return "comps_missing";
  if (!isNum(m.median_landed) || m.median_landed <= 0) return "comps_missing";
  if (m.thin_market === true) return "comps_thin";
  if (m.fresh === false) return "comps_stale";
  const maxAge = isNum(cfg.max_comps_age_days) ? cfg.max_comps_age_days : DEFAULT_OFFER_CONTEXT_CONFIG.max_comps_age_days;
  if (isNum(m.comps_age_days)) return m.comps_age_days > maxAge ? "comps_stale" : null;
  return m.fresh === true ? null : "comps_freshness_unknown";
}

/**
 * Choose the offer discount step.
 * landed: our landed price (same units as market median / p25).
 * steps: plan 42 steps (default DISCOUNT_STEPS 15/10/5).
 * floorOk: predicate step -> clears plan 42 floor, or the list of steps that clear it.
 * plan42: optional plan 42 inputs; when given, the unchanged choice is computed with chooseDiscount.
 */
export function chooseOfferStep(
  landed: number,
  market: OfferMarket | null | undefined,
  steps: readonly number[] | null | undefined,
  floorOk: FloorOk,
  cfg: OfferContextConfig = {},
  plan42?: { listPriceCents: number; floor: FloorInputs; markdownPct?: number } | null,
): OfferStepChoice {
  const st = (steps && steps.length ? [...steps] : [...DISCOUNT_STEPS]).filter(isNum);
  const clears = (s: number): boolean => {
    if (typeof floorOk === "function") return floorOk(s) === true;
    if (Array.isArray(floorOk)) return floorOk.includes(s);
    if (plan42) return offerPriceCents(plan42.listPriceCents, s, plan42.markdownPct ?? 0) >= ((chooseDiscount(plan42.listPriceCents, plan42.floor, plan42.markdownPct ?? 0) as { floorCents: number | null }).floorCents ?? Infinity);
    return false;
  };
  const plan42Choice = (): OfferStepChoice => {
    if (plan42) {
      const r: DiscountResult = chooseDiscount(plan42.listPriceCents, plan42.floor, plan42.markdownPct ?? 0);
      return r.ok
        ? { action: "offer", discountPct: r.discountPct, source: "plan42", reason: "plan42_largest_step" }
        : { action: "none", discountPct: null, source: "plan42", reason: "plan42_" + r.reason };
    }
    const clearing = st.filter(clears).sort((a, b) => b - a);
    return clearing.length
      ? { action: "offer", discountPct: clearing[0], source: "plan42", reason: "plan42_largest_step" }
      : { action: "none", discountPct: null, source: "plan42", reason: "plan42_no_step_clears_floor" };
  };

  if (cfg.offer_context_enabled !== true) return { ...plan42Choice(), reason: "flag_off_" + plan42Choice().reason };
  const cu = compsUsable(market, cfg);
  if (cu) return { ...plan42Choice(), reason: cu + "_unchanged" };
  const m = market as OfferMarket;
  if (!isNum(landed) || landed <= 0) return plan42Choice();
  if (isNum(m.p25_landed) && landed <= m.p25_landed) return { action: "skip", discountPct: null, source: "context_skip", reason: "at_or_below_p25" };
  const median = m.median_landed as number;
  const abovePct = isNum(cfg.offer_above_median_pct) ? cfg.offer_above_median_pct : DEFAULT_OFFER_CONTEXT_CONFIG.offer_above_median_pct;
  if (landed < median * (1 + abovePct / 100) - 1e-9) return { ...plan42Choice(), reason: "not_above_median_threshold_unchanged" };

  const asc = st.filter(clears).sort((a, b) => a - b);
  for (const s of asc) {
    if (landed * (1 - s / 100) <= median + 1e-9) return { action: "offer", discountPct: s, source: "context", reason: "smallest_step_to_median" };
  }
  return { ...plan42Choice(), reason: "no_floor_clearing_step_reaches_median" };
}
