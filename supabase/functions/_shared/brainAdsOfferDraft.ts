// KK Brain pricing and ads -- ads and offer draft module (brain/16-pricing-ads-acts phase 5).
// Pure module: no Deno, no URL imports, no node: imports, no I/O, no network, no eBay client.
// Builds ONE proposed change for ONE lever on one listing and returns the exact call body a later
// confirm step (brain-safe-act price_confirm, phase 6) would send. It never sends anything.
//
// Levers (tokens the live canonicalLever already maps -- no new aliases):
//   ebay_price -> price       ebay-manage-listing update_offer { priceCents }
//   ebay_ads   -> ads         ebay-manage-ads set_listing_ad { bidPercentage } (2.0-100.0, 1 decimal)
//                             or remove_listing_ad when the proposal is 0% (never a 0 bid)
//   best_offer -> ship_offer  ebay-manage-listing update_offer { bestOfferTerms }
// Best Offer auto-accept must sit on or above the break-even floor (brainPriceFloor.ts).
// Do-not-list fails closed: anything but ebayDoNotList === false is refused.

import { evaluatePriceFloor, minPriceForHardFloor, minPriceForProfit } from "./brainPriceFloor.ts";
import type { FloorResult } from "./brainPriceFloor.ts";
import { canonicalLever, windowFor } from "./brainExperimentCore.ts";

export const DRAFT_LEVERS = ["ebay_price", "ebay_ads", "best_offer"] as const;
export type DraftLever = (typeof DRAFT_LEVERS)[number];

/** Same bounds ebay-manage-ads normalizeBidPct clamps to. We refuse instead of silently clamping. */
export const AD_BID_MIN_PCT = 2;
export const AD_BID_MAX_PCT = 100;

export type DraftReason =
  | "ok"
  | "unknown_lever"
  | "do_not_list"
  | "no_change"
  | "missing_offer_id"
  | "missing_listing_id"
  | "missing_current_price"
  | "invalid_price"
  | "invalid_ad_pct"
  | "ad_below_min"
  | "ad_above_max"
  | "invalid_best_offer"
  | "auto_accept_below_floor"
  | "auto_accept_not_below_price"
  | "auto_decline_not_below_accept"
  | "floor_unknown"
  | "negative_profit"
  | "below_floor";

export interface BestOfferTerms {
  enabled: boolean;
  /** Auto-accept price in cents (optional). */
  autoAcceptCents?: number | null;
  /** Auto-decline price in cents (optional). */
  autoDeclineCents?: number | null;
}

export interface DraftCurrent {
  /** Live (stored) list price in cents. */
  priceCents?: number | null;
  /** Stored ad rate percent (products.ebay_ad_rate_pct); null/0 = no ad. Never read via get_listing_ad. */
  adPct?: number | null;
  bestOffer?: BestOfferTerms | null;
}

export interface DraftInput {
  lever: string;
  /** Must be exactly false to pass (fail closed: null/undefined/true/lookup error = refuse). */
  ebayDoNotList: boolean | null | undefined;
  productCode?: string | null;
  sku?: string | null;
  offerId?: string | null;
  listingId?: string | null;
  current: DraftCurrent;
  /** New price in cents (ebay_price). */
  priceCents?: number | null;
  /** New ad percent (ebay_ads). 0 = remove the ad. */
  adPct?: number | null;
  /** New Best Offer terms (best_offer). */
  bestOffer?: BestOfferTerms | null;
  /** Floor inputs (brainPriceFloor.ts). */
  landed?: number | null;
  label?: number | null;
  weightG?: number | null;
  bundleProfit?: number | null;
  /** Standard Envelope rule (brainPriceFloor LabelShipContext), eBay only. */
  standardEnvelope?: boolean | null;
  envelopePaidUsd?: number | null;
}

export interface DraftCall {
  fn: "ebay-manage-listing" | "ebay-manage-ads";
  action: "update_offer" | "set_listing_ad" | "remove_listing_ad";
  body: Record<string, unknown>;
}

export interface DraftSnapshot {
  priceCents: number | null;
  adPct: number | null;
  bestOffer: BestOfferTerms | null;
}

export interface DraftResult {
  ok: boolean;
  refused: boolean;
  reason: DraftReason;
  lever: DraftLever | null;
  canonical: string | null;
  windowDays: number | null;
  call: DraftCall | null;
  before: DraftSnapshot | null;
  after: DraftSnapshot | null;
  floor: FloorResult | null;
  /** Break-even price (USD) at the ad rate in effect after the change, when computable. */
  floorPrice: number | null;
  flags: string[];
}

const isNum = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
const isPosInt = (n: unknown): n is number => isNum(n) && Number.isInteger(n) && n > 0;
const usd = (cents: number): string => (cents / 100).toFixed(2);
const nz = (s: unknown): string | null => (typeof s === "string" && s.trim() ? s.trim() : null);

export function isDraftLever(token: unknown): token is DraftLever {
  return typeof token === "string" && (DRAFT_LEVERS as readonly string[]).includes(token);
}

function normBestOffer(b: BestOfferTerms | null | undefined): BestOfferTerms | null {
  if (!b) return null;
  return {
    enabled: b.enabled === true,
    autoAcceptCents: isNum(b.autoAcceptCents) ? b.autoAcceptCents : null,
    autoDeclineCents: isNum(b.autoDeclineCents) ? b.autoDeclineCents : null,
  };
}

function snapshot(c: DraftCurrent): DraftSnapshot {
  return {
    priceCents: isNum(c.priceCents) ? c.priceCents : null,
    adPct: isNum(c.adPct) ? c.adPct : 0,
    bestOffer: normBestOffer(c.bestOffer) ?? { enabled: false, autoAcceptCents: null, autoDeclineCents: null },
  };
}

function sameBestOffer(a: BestOfferTerms | null, b: BestOfferTerms | null): boolean {
  if (!a || !b) return a === b;
  if (a.enabled !== b.enabled) return false;
  if (!a.enabled) return true;
  return (a.autoAcceptCents ?? null) === (b.autoAcceptCents ?? null) &&
    (a.autoDeclineCents ?? null) === (b.autoDeclineCents ?? null);
}

function result(
  reason: DraftReason,
  parts: Partial<DraftResult> & { lever?: DraftLever | null },
): DraftResult {
  const ok = reason === "ok";
  const lever = parts.lever ?? null;
  return {
    ok,
    refused: !ok,
    reason,
    lever,
    canonical: lever ? canonicalLever(lever) : null,
    windowDays: lever ? windowFor(lever) : null,
    call: ok ? parts.call ?? null : null,
    before: parts.before ?? null,
    after: ok ? parts.after ?? null : parts.after ?? null,
    floor: parts.floor ?? null,
    floorPrice: parts.floorPrice ?? null,
    flags: ok ? parts.flags ?? [] : [reason, ...(parts.flags ?? [])],
  };
}

function floorAt(input: DraftInput, priceCents: number, adPct: number): FloorResult {
  return evaluatePriceFloor({
    priceCents,
    adPct,
    landed: input.landed ?? null,
    label: input.label ?? null,
    weightG: input.weightG ?? null,
    standardEnvelope: input.standardEnvelope ?? null, envelopePaidUsd: input.envelopePaidUsd ?? null,
    bundleProfit: input.bundleProfit ?? null,
  });
}

function breakEven(input: DraftInput, adPct: number): number | null {
  return minPriceForProfit({
    adPct,
    landed: input.landed ?? null,
    label: input.label ?? null,
    weightG: input.weightG ?? null,
    standardEnvelope: input.standardEnvelope ?? null, envelopePaidUsd: input.envelopePaidUsd ?? null,
  });
}

/** Map a floor refusal to a draft reason (negative profit vs. missing/invalid floor inputs). */
function floorRefusal(f: FloorResult): DraftReason {
  return f.reason === "negative_profit" ? "negative_profit" : "floor_unknown";
}

function belowHardFloor(input: DraftInput, priceCents: number, adPct: number): boolean {
  const min = minPriceForHardFloor({
    adPct,
    landed: input.landed ?? null,
    label: input.label ?? null,
    weightG: input.weightG ?? null,
    standardEnvelope: input.standardEnvelope ?? null, envelopePaidUsd: input.envelopePaidUsd ?? null,
  });
  return min == null || priceCents < Math.round(min * 100);
}

/** Build one draft for one lever. Pure: never calls eBay, never touches the DB. */
export function draftLeverChange(input: DraftInput): DraftResult {
  const lever = isDraftLever(input.lever) ? input.lever : null;
  if (!lever || canonicalLever(lever) == null) return result("unknown_lever", { lever: null });
  if (input.ebayDoNotList !== false) return result("do_not_list", { lever });

  const before = snapshot(input.current || {});
  const productCode = nz(input.productCode);
  const sku = nz(input.sku);
  const offerId = nz(input.offerId);
  const listingId = nz(input.listingId);

  if (lever === "ebay_price") {
    const p = input.priceCents;
    if (!isPosInt(p)) return result("invalid_price", { lever, before });
    const after: DraftSnapshot = { ...before, priceCents: p };
    if (before.priceCents === p) return result("no_change", { lever, before, after });
    if (!offerId) return result("missing_offer_id", { lever, before, after });
    const adPct = before.adPct ?? 0;
    const floor = floorAt(input, p, adPct);
    const floorPrice = breakEven(input, adPct);
    if (floor.refused) return result(floorRefusal(floor), { lever, before, after, floor, floorPrice });
    if (belowHardFloor(input, p, adPct)) return result("below_floor", { lever, before, after, floor, floorPrice });
    const body: Record<string, unknown> = { offerId, priceCents: p };
    if (sku) body.sku = sku;
    if (listingId) body.listingId = listingId;
    return result("ok", {
      lever, before, after, floor, floorPrice, flags: floor.flags,
      call: { fn: "ebay-manage-listing", action: "update_offer", body },
    });
  }

  if (lever === "ebay_ads") {
    const a = input.adPct;
    if (!isNum(a) || a < 0) return result("invalid_ad_pct", { lever, before });
    const pct = a === 0 ? 0 : Math.round(a * 10) / 10;
    if (pct > 0 && pct < AD_BID_MIN_PCT) return result("ad_below_min", { lever, before });
    if (pct > AD_BID_MAX_PCT) return result("ad_above_max", { lever, before });
    const after: DraftSnapshot = { ...before, adPct: pct };
    if ((before.adPct ?? 0) === pct) return result("no_change", { lever, before, after });
    if (!listingId) return result("missing_listing_id", { lever, before, after });
    if (!isPosInt(before.priceCents)) return result("missing_current_price", { lever, before, after });
    const floor = floorAt(input, before.priceCents, pct);
    const floorPrice = breakEven(input, pct);
    // Removing the ad only raises profit, but a floor we cannot compute still fails closed.
    if (floor.refused) return result(floorRefusal(floor), { lever, before, after, floor, floorPrice });
    if (pct > (before.adPct ?? 0) && belowHardFloor(input, before.priceCents, pct)) {
      return result("below_floor", { lever, before, after, floor, floorPrice });
    }
    const body: Record<string, unknown> = { listingId };
    if (productCode) body.productCode = productCode;
    const call: DraftCall = pct === 0
      ? { fn: "ebay-manage-ads", action: "remove_listing_ad", body }
      : { fn: "ebay-manage-ads", action: "set_listing_ad", body: { ...body, bidPercentage: pct } };
    return result("ok", { lever, before, after, floor, floorPrice, flags: floor.flags, call });
  }

  // best_offer
  const bo = normBestOffer(input.bestOffer);
  if (!bo) return result("invalid_best_offer", { lever, before });
  const after: DraftSnapshot = { ...before, bestOffer: bo };
  const acc = bo.autoAcceptCents ?? null;
  const dec = bo.autoDeclineCents ?? null;
  if (bo.enabled) {
    if ((acc != null && !isPosInt(acc)) || (dec != null && !isPosInt(dec))) {
      return result("invalid_best_offer", { lever, before, after });
    }
  }
  if (sameBestOffer(before.bestOffer, bo)) return result("no_change", { lever, before, after });
  if (!offerId) return result("missing_offer_id", { lever, before, after });

  let floor: FloorResult | null = null;
  let floorPrice: number | null = null;
  const flags: string[] = [];
  let bestOfferTerms: Record<string, unknown> = { bestOfferEnabled: false };
  if (bo.enabled) {
    if (!isPosInt(before.priceCents)) return result("missing_current_price", { lever, before, after });
    const adPct = before.adPct ?? 0;
    floorPrice = breakEven(input, adPct);
    // The worst sale Best Offer can create is the auto-accept price; with none set, an offer still
    // needs a manual accept, so judge the list price.
    floor = floorAt(input, acc ?? before.priceCents, adPct);
    if (floorPrice == null || floor.refused) {
      const why = floor.refused && floor.reason === "negative_profit" && acc != null
        ? "auto_accept_below_floor"
        : floorRefusal(floor);
      return result(why, { lever, before, after, floor, floorPrice });
    }
    if (belowHardFloor(input, acc ?? before.priceCents, adPct)) {
      return result("auto_accept_below_floor", { lever, before, after, floor, floorPrice });
    }
    if (acc != null) {
      if (acc < Math.round(floorPrice * 100)) {
        return result("auto_accept_below_floor", { lever, before, after, floor, floorPrice });
      }
      if (acc >= before.priceCents) {
        return result("auto_accept_not_below_price", { lever, before, after, floor, floorPrice });
      }
    }
    if (dec != null && (acc == null || dec >= acc)) {
      return result("auto_decline_not_below_accept", { lever, before, after, floor, floorPrice });
    }
    bestOfferTerms = { bestOfferEnabled: true };
    if (acc != null) bestOfferTerms.autoAcceptPrice = usd(acc);
    if (dec != null) bestOfferTerms.autoDeclinePrice = usd(dec);
    flags.push(...floor.flags);
  }
  const body: Record<string, unknown> = { offerId, bestOfferTerms };
  if (sku) body.sku = sku;
  if (listingId) body.listingId = listingId;
  return result("ok", {
    lever, before, after, floor, floorPrice, flags,
    call: { fn: "ebay-manage-listing", action: "update_offer", body },
  });
}
