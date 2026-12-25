/**
 * KK Brain SKU score — pure score + rank core (brain/06-sku-score phase 3).
 *
 * No imports on purpose: the edge functions import this through
 * brainScore.ts (phase 6), and `node scripts/brain/brain-score-selftest.mjs`
 * imports it directly (Node 24 strips the types). Keep it to erasable
 * TypeScript only (no enums, no namespaces, no parameter properties) and
 * never add Node builtin, edge-runtime, CDN, network or DB imports here.
 *
 * Mirrors 06-sku-score/README.md "Decisions / Locked":
 *   weights profit 40 / velocity 25 / listing 15 / stock 15 / cross 5,
 *   missing subscores stay null (never 0) and present weights renormalize,
 *   settled finance_status = complete | estimated_no_ad_fee (organic 0%-ad),
 *   n/(n+3) shrink toward 50, negative-profit bleed cap <= 35,
 *   dead-90d ceiling <= 40 outside 14d new_listing_grace, returns drag <= 15,
 *   channel states scored / excluded / unscored / insufficient_data with
 *   ebay_do_not_list fail-closed (anything !== false excludes eBay).
 *
 * brain/43-sku-score-accuracy phase 3 (COEFFICIENTS_VERSION 2026-12-v2,
 * weights unchanged):
 *   - multi-SKU settled orders split net profit across mapped SKUs by line
 *     revenue (quantity * COALESCE(post_discount_unit_price_cents,
 *     unit_price_cents)); all-zero revenue -> quantity share (plan 45 rule);
 *     orders with an unmapped line stay excluded;
 *   - plan 47: label_known === false orders are not treated as settled;
 *   - site scored from site orders (siteSalesLines / siteOrders), low
 *     confidence while thin (< SITE_MIN_CONFIDENT_ORDERS profit orders);
 *   - Amazon always unscored;
 *   - overall weights scored platforms by trailing contribution (equal
 *     weights when no platform has positive contribution), cross stays 5;
 *   - platform gap >= PLATFORM_GAP flags gap_flag on overall
 *     (platformGapCandidates + gapDedupeKey feed phase 4 proposals).
 *
 * brain/44-traffic-impressions phase 8 (COEFFICIENTS_VERSION 2026-12-v3,
 * weights unchanged):
 *   - eBay listing subscore reads trailing 90-day impressions, site reads
 *     trailing 90-day product views (input.traffic, see ScoreTraffic);
 *   - sample >= TRAFFIC_MIN_SAMPLE: conversion_rate = min(1, units_90d / count),
 *     conversion_score = clamp(rate / 0.05 * 100), eBay listing =
 *     0.5 * completeness + 0.5 * conversion_score (site has no completeness,
 *     so its listing subscore is conversion_score and joins at weight 15);
 *   - below the sample: completeness only, why.conv = "thin_sample";
 *   - why.traffic_issue weak_conversion (count >= 1000, 0 units) or
 *     low_visibility (count < 200, 0 units, age >= 14d);
 *   - missing tables / scope_missing / no row: ctr and conv stay "unwired",
 *     no counts are invented.
 */

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

export const COEFFICIENTS_VERSION = "2026-12-v3";

// Mirrored in js/admin/brain/scoreChangeExplain.js (FACTORS / CROSS_WEIGHT) for the chart breakdown.
export const WEIGHTS = {
  profit: 40,
  velocity: 25,
  listing: 15,
  stock: 15,
  cross: 5,
} as const;

export const SETTLED_FINANCE_STATUSES = ["complete", "estimated_no_ad_fee"] as const;

export const PLATFORMS = ["overall", "ebay", "site", "amazon", "tiktok"] as const;
export const STATES = ["scored", "excluded", "unscored", "insufficient_data"] as const;

/** Soft ~$2 contribution bar (context, not a cliff). */
export const PROFIT_BAR_CENTS = 200;
/** Bayesian prior strength: shrink = n / (n + PROFIT_PRIOR_N) toward 50. */
export const PROFIT_PRIOR_N = 3;
export const NEGATIVE_PROFIT_BLEED_CAP = 35;
export const NEGATIVE_PROFIT_MIN_ORDERS = 2;
export const DEAD_90D_CAP = 40;
export const NEW_LISTING_GRACE_DAYS = 14;
export const IDLE_STOCK_SCORE = 50;
export const RETURN_DRAG_MAX = 15;
export const RETURN_DRAG_MIN_REFUNDS = 2;
export const COVER_RISK_DAYS = 7;
export const OVERSELL_PENALTY = 40;
export const CROSS_LEARN_GAP = 20;
export const CANCELLED_BEFORE_SHIP = "cancelled_before_ship";
/** Plan 43: site rows stay low confidence below this many profit orders. */
export const SITE_MIN_CONFIDENT_ORDERS = 5;
/** Plan 43: platform score gap that writes one proposed decision per SKU per ET day. */
export const PLATFORM_GAP = 20;
/** Plan 44: conversion counts only at or above this 90-day impression/view sample. */
export const TRAFFIC_MIN_SAMPLE = 50;
/** Plan 44: conversion_rate at which conversion_score reaches 100. */
export const TRAFFIC_FULL_CONVERSION = 0.05;
export const TRAFFIC_WEAK_CONVERSION_MIN = 1000;
export const TRAFFIC_LOW_VISIBILITY_MAX = 200;

/** Pulse themes that protect heroes (high score first within a tier). */
export const HERO_THEMES = ["stock_sync", "velocity", "restock"] as const;
/** Pulse fix themes (low score first within a tier). Anything not hero is a fix theme. */
export const FIX_THEMES = ["revive", "listing_health", "soft_profit", "ads", "multi_buy", "other"] as const;
export const SEVERITY_TIERS = ["action", "warn", "info"] as const;
export const REVIVE_MORE_ID = "revive-more";

const DAY_MS = 86_400_000;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type Platform = (typeof PLATFORMS)[number];
export type ScoreState = (typeof STATES)[number];
export type Confidence = "high" | "medium" | "low" | "none";
export type SubscoreKey = "profit" | "velocity" | "listing" | "stock" | "cross";
export type Subscores = Record<SubscoreKey, number | null>;

export type ScoreProduct = {
  id: string;
  code: string;
  name?: string | null;
  is_active?: boolean | null;
  created_at?: string | null;
  ebay_status?: string | null;
  ebay_sku?: string | null;
  ebay_offer_id?: string | null;
  ebay_listing_id?: string | null;
  ebay_category_id?: string | null;
  ebay_price_cents?: number | null;
  ebay_volume_promo_id?: string | null;
  /** Anything other than literal false excludes eBay (fail closed). */
  ebay_do_not_list?: boolean | null;
  /** Active product_gallery_images count. */
  gallery_count?: number | null;
  /** MIN(ebay_listing_inventory_cache.created_at) for this product, if cached. */
  ebay_cache_created_at?: string | null;
  /** Catalog margin context only (never realized SOT). */
  estimated_unit_margin_cents?: number | null;
  /** Plan 43: products.seasonal_quiet (context for plan 50 season hold). */
  seasonal_quiet?: boolean | null;
};

/** One row of v_ebay_product_recent_sales (90d). */
export type ScoreSalesLine = {
  product_code: string;
  kk_order_id: string;
  sold_at: string;
  quantity: number;
  variant_title?: string | null;
  /** Plan 43 mixed-cart share: line revenue = quantity * COALESCE(post_discount, unit). */
  unit_price_cents?: number | null;
  post_discount_unit_price_cents?: number | null;
};

/** v_ebay_order_profit + orders_raw refund fields + line_items_raw unmapped check, per kk_order_id. */
export type ScoreOrderMeta = {
  kk_order_id: string;
  finance_status?: string | null;
  ebay_net_profit_cents?: number | null;
  refund_status?: string | null;
  refund_reason?: string | null;
  refund_amount_cents?: number | null;
  has_unmapped_line?: boolean | null;
  /** Plan 47: false = shipping label cost unknown, so not fully settled. */
  label_known?: boolean | null;
};

/** Plan 43: one KK site order (net profit from site order profit SOT). */
export type ScoreSiteOrder = {
  kk_order_id: string;
  net_profit_cents?: number | null;
  refund_status?: string | null;
  refund_reason?: string | null;
  refund_amount_cents?: number | null;
  has_unmapped_line?: boolean | null;
};

/** One row of v_inventory_channel_sync_candidates (per variant). */
export type ScoreVariantStock = {
  product_id: string;
  variant_id?: string | null;
  available_qty_nonneg?: number | null;
  ebay_current_qty?: number | null;
};

/** inventory_bundle_rules joined to product_variants (bundle side). */
export type ScoreBundleRule = {
  bundle_variant_id: string;
  bundle_product_id: string;
  /** product_variants.option_value of the bundle variant (matched to sales variant_title). */
  bundle_variant_title?: string | null;
  component_product_id: string;
  component_qty?: number | null;
  is_active?: boolean | null;
};

/** Platform score handed in by future pods (Plans 17 / 21 / 23). */
export type ExternalChannelScore = {
  state: ScoreState;
  score: number | null;
  subscores?: Partial<Subscores>;
  why?: Record<string, unknown>;
  confidence?: Confidence;
};

export type ScoreInput = {
  nowIso: string;
  products: ScoreProduct[];
  salesLines?: ScoreSalesLine[];
  orders?: ScoreOrderMeta[];
  variants?: ScoreVariantStock[];
  bundleRules?: ScoreBundleRule[];
  /** key `${sku}|${platform}` -> previous current score. */
  prevScores?: Record<string, number | null | undefined>;
  /** key `${sku}|${platform}` -> score 7 ET days ago (history). */
  scores7d?: Record<string, number | null | undefined>;
  /** sku -> platform -> externally computed channel score. */
  channelInputs?: Record<string, Partial<Record<"site" | "amazon" | "tiktok", ExternalChannelScore>>>;
  /** Plan 43: site order lines (90d). When undefined the site row stays unscored (unwired). */
  siteSalesLines?: ScoreSalesLine[];
  /** Plan 43: site order meta per kk_order_id. */
  siteOrders?: ScoreSiteOrder[];
  /** Plan 44: trailing 90-day traffic counts. Absent = unwired (ctr/conv "unwired"). */
  traffic?: ScoreTraffic;
};

/**
 * Plan 44 traffic input. A null/absent map means unwired (table missing, empty,
 * or eBay import scope_missing). eBay: a SKU absent from the map stays unwired
 * (no invented 0). Site: when the map is present, a SKU absent from it had 0
 * recorded product views.
 */
export type ScoreTraffic = {
  ebay?: Record<string, { impressions: number; views?: number | null }> | null;
  site?: Record<string, number> | null;
};

export type TrafficCount = { count: number; views?: number | null } | null;

export type SkuScoreRow = {
  sku: string;
  product_id: string;
  platform: Platform;
  state: ScoreState;
  score: number | null;
  confidence: Confidence;
  delta_prev: number | null;
  delta_7d: number | null;
  subscores: Subscores;
  why: Record<string, unknown>;
  coefficients_version: string;
};

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

export function clamp(n: number, lo = 0, hi = 100): number {
  if (!Number.isFinite(n)) return lo;
  return Math.min(hi, Math.max(lo, n));
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function num(v: unknown): number {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
}

function ms(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : null;
}

function norm(s: string | null | undefined): string {
  return String(s ?? "").trim().toLowerCase();
}

export function scoreKey(sku: string, platform: Platform | string): string {
  return `${sku}|${platform}`;
}

export function emptySubscores(): Subscores {
  return { profit: null, velocity: null, listing: null, stock: null, cross: null };
}

export function isSettled(financeStatus: string | null | undefined): boolean {
  const s = norm(financeStatus);
  return s === "complete" || s === "estimated_no_ad_fee";
}

/** Full refund before ship (or full refund with no reason) = the sale never happened. */
export function isCancelledBeforeShip(o: ScoreOrderMeta | undefined): boolean {
  if (!o) return false;
  return norm(o.refund_status) === "full" && (norm(o.refund_reason) || CANCELLED_BEFORE_SHIP) === CANCELLED_BEFORE_SHIP;
}

/** Post-ship refund (return / partial / full after ship). */
export function isPostShipRefund(o: ScoreOrderMeta | undefined): boolean {
  if (!o) return false;
  if (isCancelledBeforeShip(o)) return false;
  const st = norm(o.refund_status);
  return (st !== "" && st !== "none") || num(o.refund_amount_cents) > 0;
}

/** eBay listing considered live (out_of_stock keeps the listing alive on eBay). */
export function isEbayListed(p: ScoreProduct): boolean {
  if (p.is_active === false) return false;
  const st = norm(p.ebay_status) || "not_listed";
  return st === "active" || st === "out_of_stock";
}

/** GREATEST(products.created_at, MIN(cache.created_at)), falling back to products.created_at. */
export function ebayListingCreatedAt(p: ScoreProduct): string | null {
  const a = ms(p.created_at);
  const b = ms(p.ebay_cache_created_at);
  if (a === null && b === null) return null;
  const t = Math.max(a ?? -Infinity, b ?? -Infinity);
  return new Date(t).toISOString();
}

// ---------------------------------------------------------------------------
// Curves (all return 0..100)
// ---------------------------------------------------------------------------

/** Smooth per-unit profit curve: 0c -> ~27, 100c -> 50, ~$2 (200c) -> ~73, 400c -> ~95. */
export function unitProfitCurve(avgUnitProfitCents: number): number {
  return 100 / (1 + Math.exp(-(avgUnitProfitCents - PROFIT_BAR_CENTS / 2) / 100));
}

/** Trailing 90d contribution context: 0 -> 0, $30 -> ~63, $90 -> ~95. */
export function contributionCurve(totalCents: number): number {
  if (totalCents <= 0) return 0;
  return 100 * (1 - Math.exp(-totalCents / 3000));
}

/** Monthly unit rate -> 0..100 (0 -> 0, 1 -> ~28, 4 -> ~74, 10 -> ~96). */
export function velocityCurve(monthlyUnits: number): number {
  if (monthlyUnits <= 0) return 0;
  return 100 * (1 - Math.exp(-monthlyUnits / 3));
}

/** n/(n+3) shrink toward 50. */
export function shrinkToward50(raw: number, n: number): number {
  const w = n / (n + PROFIT_PRIOR_N);
  return 50 + (raw - 50) * w;
}

// ---------------------------------------------------------------------------
// Plan 43: mixed-cart share, profit facts, gaps
// ---------------------------------------------------------------------------

/** Line revenue in cents: quantity * COALESCE(post_discount_unit_price_cents, unit_price_cents). */
export function lineRevenueCents(l: ScoreSalesLine): number {
  const q = Math.max(0, num(l.quantity));
  const pd = l.post_discount_unit_price_cents;
  const unit = pd !== null && pd !== undefined && Number.isFinite(Number(pd)) ? num(pd) : num(l.unit_price_cents);
  return Math.max(0, q * unit);
}

/**
 * Share of one order credited to each product_code (sums to 1): line revenue
 * share; if all line revenue is 0, quantity share; if all quantity is 0, equal.
 */
export function orderSkuShares(lines: ScoreSalesLine[]): Map<string, number> {
  const rev = new Map<string, number>();
  const qty = new Map<string, number>();
  for (const l of lines ?? []) {
    if (!l || !l.product_code) continue;
    rev.set(l.product_code, (rev.get(l.product_code) ?? 0) + lineRevenueCents(l));
    qty.set(l.product_code, (qty.get(l.product_code) ?? 0) + Math.max(0, num(l.quantity)));
  }
  const out = new Map<string, number>();
  const sum = (m: Map<string, number>) => [...m.values()].reduce((a, b) => a + b, 0);
  const basis = sum(rev) > 0 ? rev : sum(qty) > 0 ? qty : null;
  if (!basis) {
    for (const k of rev.keys()) out.set(k, 1 / rev.size);
    return out;
  }
  const total = sum(basis);
  for (const [k, v] of basis) out.set(k, v / total);
  return out;
}

/** Normalized per-order profit facts (eBay or site). */
export type ProfitMeta = {
  settled: boolean;
  net_cents: number | null;
  refund_cents: number;
  unmapped: boolean;
  post_ship_refund: boolean;
  label_unknown?: boolean;
};

export type ProfitFacts = {
  n: number;
  netSum: number;
  unitSum: number;
  avgUnitProfit: number | null;
  allocatedMultiSkuOrders: number;
  unmappedOrders: number;
  unsettledOrders: number;
  labelUnknownOrders: number;
  refundedOrders: number;
  nonCancelOrders: number;
};

/**
 * Profit facts for one SKU over its non-cancelled orders. Multi-SKU orders
 * credit net profit by orderSkuShares; unmapped lines exclude the order;
 * unsettled / unknown-label orders do not count as profit orders.
 */
export function skuProfitFacts(
  sku: string,
  orderIds: Iterable<string>,
  linesByOrder: Map<string, ScoreSalesLine[]>,
  metaFor: (oid: string) => ProfitMeta | null,
): ProfitFacts {
  const f: ProfitFacts = {
    n: 0, netSum: 0, unitSum: 0, avgUnitProfit: null, allocatedMultiSkuOrders: 0,
    unmappedOrders: 0, unsettledOrders: 0, labelUnknownOrders: 0, refundedOrders: 0, nonCancelOrders: 0,
  };
  for (const oid of orderIds) {
    const m = metaFor(oid);
    f.nonCancelOrders += 1;
    if (m && m.post_ship_refund) f.refundedOrders += 1;
    if (m && m.unmapped) {
      f.unmappedOrders += 1;
      continue;
    }
    if (m && m.label_unknown) {
      f.labelUnknownOrders += 1;
      f.unsettledOrders += 1;
      continue;
    }
    if (!m || !m.settled || m.net_cents === null || m.net_cents === undefined) {
      f.unsettledOrders += 1;
      continue;
    }
    const lines = linesByOrder.get(oid) ?? [];
    const shares = orderSkuShares(lines);
    const share = shares.get(sku) ?? 0;
    if (share <= 0) continue;
    if (shares.size > 1) f.allocatedMultiSkuOrders += 1;
    const units = lines.filter((l) => l.product_code === sku).reduce((a, l) => a + Math.max(0, num(l.quantity)), 0);
    f.n += 1;
    f.netSum += (num(m.net_cents) - m.refund_cents) * share;
    f.unitSum += Math.max(1, units);
  }
  f.netSum = round2(f.netSum);
  f.avgUnitProfit = f.n > 0 ? f.netSum / f.unitSum : null;
  return f;
}

/** Profit subscore from facts (0.8 unit curve + 0.2 contribution, n/(n+3) shrink). */
export function profitSubscore(f: ProfitFacts): number | null {
  if (f.n <= 0 || f.avgUnitProfit === null) return null;
  const raw = 0.8 * unitProfitCurve(f.avgUnitProfit) + 0.2 * contributionCurve(f.netSum);
  return round2(clamp(shrinkToward50(raw, f.n)));
}

/** YYYY-MM-DD in America/New_York. */
export function easternDate(iso: string): string {
  const d = new Date(iso);
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  return parts;
}

/** Dedupe key for one platform-gap proposal per SKU per Eastern day. */
export function gapDedupeKey(sku: string, etDate: string): string {
  return `sku-score-gap:${sku}:${etDate}`;
}

export type PlatformGapCandidate = {
  sku: string;
  product_id: string;
  gap: number;
  from: string | null;
  to: string | null;
  from_score: number | null;
  to_score: number | null;
};

/** One candidate per SKU whose overall row has gap_flag (deduped by SKU). */
export function platformGapCandidates(rows: SkuScoreRow[]): PlatformGapCandidate[] {
  const out = new Map<string, PlatformGapCandidate>();
  for (const r of rows) {
    if (r.platform !== "overall" || r.why.gap_flag !== true || out.has(r.sku)) continue;
    out.set(r.sku, {
      sku: r.sku,
      product_id: r.product_id,
      gap: num(r.why.platform_gap),
      from: (r.why.gap_from as string | null) ?? null,
      to: (r.why.gap_to as string | null) ?? null,
      from_score: (r.why.gap_from_score as number | null) ?? null,
      to_score: (r.why.gap_to_score as number | null) ?? null,
    });
  }
  return [...out.values()];
}

// ---------------------------------------------------------------------------
// Subscores
// ---------------------------------------------------------------------------

export function listingSubscore(p: ScoreProduct): { score: number; why: Record<string, unknown> } {
  const g = Math.max(0, Math.floor(num(p.gallery_count)));
  const galleryPts = g >= 3 ? 30 : g >= 1 ? 15 : 0;
  const titleLen = String(p.name ?? "").trim().length;
  const titlePts = titleLen >= 35 ? 20 : titleLen >= 8 ? 10 : 0;
  const hasCategory = !!String(p.ebay_category_id ?? "").trim();
  const hasPrice = num(p.ebay_price_cents) > 0;
  const hasLink = !!String(p.ebay_offer_id ?? "").trim() || !!String(p.ebay_listing_id ?? "").trim();
  const readinessPts = (hasCategory ? 10 : 0) + (hasPrice ? 10 : 0) + (hasLink ? 15 : 0);
  const hasPromo = !!String(p.ebay_volume_promo_id ?? "").trim();
  const promoPts = hasPromo ? 15 : 0;
  return {
    score: clamp(galleryPts + titlePts + readinessPts + promoPts),
    why: {
      gallery_count: g,
      title_length: titleLen,
      has_category: hasCategory,
      has_price: hasPrice,
      has_listing_link: hasLink,
      has_volume_promo: hasPromo,
    },
  };
}

/**
 * Plan 44: blend stored traffic into the listing subscore.
 * completeness null = no completeness part (site). t null = unwired.
 */
export function trafficListing(
  completeness: number | null,
  t: TrafficCount,
  units90: number,
  ageDays: number | null,
  source: "ebay" | "site",
): { listing: number | null; why: Record<string, unknown> } {
  if (!t || !Number.isFinite(t.count)) {
    return { listing: completeness, why: { ctr: "unwired", conv: "unwired", traffic_issue: null } };
  }
  const count = Math.max(0, t.count);
  const units = Math.max(0, num(units90));
  const r4 = (n: number) => Math.round(n * 10000) / 10000;
  const why: Record<string, unknown> = {
    traffic_source: source === "ebay" ? "ebay_impressions_90d" : "site_product_views_90d",
    traffic_count_90d: count,
    ctr: source === "ebay" && t.views != null && count > 0 ? r4(Math.min(1, Math.max(0, t.views) / count)) : null,
  };
  let listing = completeness;
  if (count >= TRAFFIC_MIN_SAMPLE) {
    const rate = Math.min(1, units / count);
    const cs = clamp((rate / TRAFFIC_FULL_CONVERSION) * 100, 0, 100);
    listing = completeness === null ? cs : 0.5 * completeness + 0.5 * cs;
    why.conv = r4(rate);
    why.conversion_score = round2(cs);
  } else {
    why.conv = "thin_sample";
    why.conversion_score = null;
  }
  let issue: string | null = null;
  if (count >= TRAFFIC_WEAK_CONVERSION_MIN && units === 0) issue = "weak_conversion";
  else if (count < TRAFFIC_LOW_VISIBILITY_MAX && units === 0 && ageDays !== null && ageDays >= NEW_LISTING_GRACE_DAYS) issue = "low_visibility";
  why.traffic_issue = issue;
  return { listing, why };
}

export function ebayTrafficCount(tr: ScoreTraffic | undefined, sku: string): TrafficCount {
  const m = tr?.ebay;
  if (!m) return null;
  const r = m[sku];
  if (!r || !Number.isFinite(Number(r.impressions))) return null;
  return { count: Number(r.impressions), views: r.views == null ? null : Number(r.views) };
}

export function siteTrafficCount(tr: ScoreTraffic | undefined, sku: string): TrafficCount {
  const m = tr?.site;
  if (!m) return null;
  const v = Number(m[sku] ?? 0);
  return { count: Number.isFinite(v) ? v : 0 };
}

export type StockFacts = {
  sellable: number;
  variantCount: number;
  oversell: boolean;
  physicalDrain90d: number;
  physicalDrain30d: number;
  bundlePull30d: number;
  bundlePull90d: number;
  isVirtualBundle: boolean;
};

export function stockSubscore(
  f: StockFacts,
  listed: boolean,
): { score: number | null; why: Record<string, unknown>; flags: Record<string, boolean> } {
  const flags: Record<string, boolean> = {};
  if (f.variantCount === 0) {
    return { score: null, why: { stock_unknown: true }, flags };
  }
  const dailyDrain = Math.max(f.physicalDrain30d / 30, f.physicalDrain90d / 90);
  const daysOfCover = dailyDrain > 0 ? f.sellable / dailyDrain : null;
  let s: number;
  if (f.sellable <= 0) {
    s = 0;
    if (listed) flags.stockout = true;
  } else if (f.physicalDrain90d <= 0) {
    s = IDLE_STOCK_SCORE;
    flags.idle_stock = true;
  } else {
    const c = daysOfCover as number;
    if (c < COVER_RISK_DAYS) {
      s = 20 + (c / COVER_RISK_DAYS) * 20;
      flags.cover_risk = true;
    } else if (c < 30) {
      s = 60 + ((c - COVER_RISK_DAYS) / (30 - COVER_RISK_DAYS)) * 40;
    } else if (c <= 180) {
      s = 100;
    } else {
      s = 80; // overstock: fine, not perfect
      flags.overstock = true;
    }
  }
  if (f.oversell) {
    s -= OVERSELL_PENALTY;
    flags.oversell_drift = true;
  }
  return {
    score: clamp(s),
    why: {
      sellable: f.sellable,
      days_of_cover: daysOfCover === null ? null : round2(daysOfCover),
      physical_drain_90d: f.physicalDrain90d,
      bundle_pull_units_30d: f.bundlePull30d,
    },
    flags,
  };
}

// ---------------------------------------------------------------------------
// Aggregation helpers (exported for loader + tests)
// ---------------------------------------------------------------------------

/**
 * Per bundle product: component pull per sold bundle unit.
 * Rules are grouped per (bundle_variant_id, component_product_id) FIRST, so a
 * multi-variant bundle (e.g. KK-0016B with 2 colorways) never multiplies the
 * component pull. A sale's variant_title is matched to a bundle variant's
 * option_value when possible, otherwise the per-variant pulls are averaged.
 */
export function buildBundlePullIndex(rules: ScoreBundleRule[]): Map<
  string,
  { byVariantTitle: Map<string, Map<string, number>>; average: Map<string, number> }
> {
  // bundle_product_id -> bundle_variant_id -> component_product_id -> qty
  const grouped = new Map<string, Map<string, Map<string, number>>>();
  const titles = new Map<string, string>(); // bundle_variant_id -> normalized title
  for (const r of rules) {
    if (r.is_active === false) continue;
    if (!r.bundle_product_id || !r.bundle_variant_id || !r.component_product_id) continue;
    let byVar = grouped.get(r.bundle_product_id);
    if (!byVar) grouped.set(r.bundle_product_id, (byVar = new Map()));
    let comps = byVar.get(r.bundle_variant_id);
    if (!comps) byVar.set(r.bundle_variant_id, (comps = new Map()));
    const q = r.component_qty == null ? 1 : num(r.component_qty);
    comps.set(r.component_product_id, (comps.get(r.component_product_id) ?? 0) + q);
    if (r.bundle_variant_title) titles.set(r.bundle_variant_id, norm(r.bundle_variant_title));
  }
  const out = new Map<string, { byVariantTitle: Map<string, Map<string, number>>; average: Map<string, number> }>();
  for (const [bundleProductId, byVar] of grouped) {
    const byVariantTitle = new Map<string, Map<string, number>>();
    const sums = new Map<string, number>();
    const variantCount = byVar.size;
    for (const [variantId, comps] of byVar) {
      const t = titles.get(variantId);
      if (t) byVariantTitle.set(t, comps);
      for (const [cid, q] of comps) sums.set(cid, (sums.get(cid) ?? 0) + q);
    }
    const average = new Map<string, number>();
    for (const [cid, total] of sums) average.set(cid, total / variantCount);
    out.set(bundleProductId, { byVariantTitle, average });
  }
  return out;
}

function quantile(sorted: number[], q: number): number | null {
  if (!sorted.length) return null;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return round2(sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo));
}

/** min / p25 / median / p75 / max of scored values (dry_run calibration). */
export function scoreDistribution(scores: Array<number | null | undefined>): {
  n: number;
  min: number | null;
  p25: number | null;
  median: number | null;
  p75: number | null;
  max: number | null;
} {
  const s = scores.filter((x): x is number => typeof x === "number" && Number.isFinite(x)).sort((a, b) => a - b);
  return {
    n: s.length,
    min: s.length ? s[0] : null,
    p25: quantile(s, 0.25),
    median: quantile(s, 0.5),
    p75: quantile(s, 0.75),
    max: s.length ? s[s.length - 1] : null,
  };
}

// ---------------------------------------------------------------------------
// Main: computeSkuScores
// ---------------------------------------------------------------------------

type SkuSales = {
  u30: number;
  u90: number;
  lines: ScoreSalesLine[];
  orderIds: Set<string>;
};

function confidenceFor(nProfit: number, u90: number, ageDays: number | null): Confidence {
  if (nProfit >= 5 && (ageDays === null || ageDays >= 30)) return "high";
  if (nProfit >= 2 || u90 >= 3) return "medium";
  return "low";
}

function topDragPositive(
  subs: Subscores,
  weights: Record<string, number>,
  guardrail: string | null,
): { top_drag: string | null; top_positive: string | null } {
  let drag: string | null = null;
  let dragV = 0;
  let pos: string | null = null;
  let posV = 0;
  for (const k of Object.keys(weights) as SubscoreKey[]) {
    const v = subs[k];
    if (v === null || v === undefined) continue;
    const c = (v - 50) * weights[k];
    if (c < dragV) {
      dragV = c;
      drag = k;
    }
    if (c > posV) {
      posV = c;
      pos = k;
    }
  }
  return { top_drag: guardrail ?? drag, top_positive: pos };
}

function delta(score: number | null, prev: number | null | undefined): number | null {
  if (score === null || prev === null || prev === undefined || !Number.isFinite(prev)) return null;
  return round2(score - prev);
}

export function computeSkuScores(input: ScoreInput): SkuScoreRow[] {
  const now = ms(input.nowIso);
  if (now === null) throw new Error("computeSkuScores: invalid nowIso");
  const t30 = now - 30 * DAY_MS;
  const t90 = now - 90 * DAY_MS;

  const products = input.products ?? [];
  const sales = (input.salesLines ?? []).filter((l) => {
    const t = ms(l.sold_at);
    return t !== null && t >= t90 && t <= now + DAY_MS;
  });
  const orders = new Map<string, ScoreOrderMeta>();
  for (const o of input.orders ?? []) if (o && o.kk_order_id) orders.set(o.kk_order_id, o);

  // Distinct product codes per order (single-SKU rule).
  const codesByOrder = new Map<string, Set<string>>();
  for (const l of sales) {
    let s = codesByOrder.get(l.kk_order_id);
    if (!s) codesByOrder.set(l.kk_order_id, (s = new Set()));
    s.add(l.product_code);
  }

  // Direct, non-cancelled sales per SKU.
  const bySku = new Map<string, SkuSales>();
  for (const l of sales) {
    if (isCancelledBeforeShip(orders.get(l.kk_order_id))) continue;
    let s = bySku.get(l.product_code);
    if (!s) bySku.set(l.product_code, (s = { u30: 0, u90: 0, lines: [], orderIds: new Set() }));
    const q = Math.max(0, num(l.quantity));
    s.u90 += q;
    if ((ms(l.sold_at) as number) >= t30) s.u30 += q;
    s.lines.push(l);
    s.orderIds.add(l.kk_order_id);
  }

  // Plan 43: all non-cancelled eBay lines per order (mixed-cart share).
  const linesByOrder = new Map<string, ScoreSalesLine[]>();
  for (const l of sales) {
    if (isCancelledBeforeShip(orders.get(l.kk_order_id))) continue;
    let a = linesByOrder.get(l.kk_order_id);
    if (!a) linesByOrder.set(l.kk_order_id, (a = []));
    a.push(l);
  }
  const ebayMeta = (oid: string): ProfitMeta | null => {
    const o = orders.get(oid);
    if (!o) return null;
    return {
      settled: isSettled(o.finance_status),
      net_cents: o.ebay_net_profit_cents ?? null,
      refund_cents: isPostShipRefund(o) ? num(o.refund_amount_cents) : 0,
      unmapped: !!o.has_unmapped_line,
      post_ship_refund: isPostShipRefund(o),
      label_unknown: o.label_known === false,
    };
  };

  // Plan 43: site orders (separate channel).
  const siteWired = input.siteSalesLines !== undefined;
  const siteOrders = new Map<string, ScoreSiteOrder>();
  for (const o of input.siteOrders ?? []) if (o && o.kk_order_id) siteOrders.set(o.kk_order_id, o);
  const siteCancelled = (oid: string) => isCancelledBeforeShip(siteOrders.get(oid) as ScoreOrderMeta | undefined);
  const siteLinesByOrder = new Map<string, ScoreSalesLine[]>();
  const siteBySku = new Map<string, SkuSales>();
  for (const l of input.siteSalesLines ?? []) {
    const t = ms(l.sold_at);
    if (t === null || t < t90 || t > now + DAY_MS) continue;
    if (siteCancelled(l.kk_order_id)) continue;
    let a = siteLinesByOrder.get(l.kk_order_id);
    if (!a) siteLinesByOrder.set(l.kk_order_id, (a = []));
    a.push(l);
    let s = siteBySku.get(l.product_code);
    if (!s) siteBySku.set(l.product_code, (s = { u30: 0, u90: 0, lines: [], orderIds: new Set() }));
    const q = Math.max(0, num(l.quantity));
    s.u90 += q;
    if (t >= t30) s.u30 += q;
    s.lines.push(l);
    s.orderIds.add(l.kk_order_id);
  }
  const siteMeta = (oid: string): ProfitMeta | null => {
    const o = siteOrders.get(oid);
    if (!o) return null;
    const om = o as ScoreOrderMeta;
    return {
      settled: o.net_profit_cents !== null && o.net_profit_cents !== undefined,
      net_cents: o.net_profit_cents ?? null,
      refund_cents: isPostShipRefund(om) ? num(o.refund_amount_cents) : 0,
      unmapped: !!o.has_unmapped_line,
      post_ship_refund: isPostShipRefund(om),
    };
  };

  // Virtual bundle pull-through onto components.
  const productById = new Map<string, ScoreProduct>();
  const productByCode = new Map<string, ScoreProduct>();
  for (const p of products) {
    productById.set(p.id, p);
    productByCode.set(p.code, p);
  }
  const pullIndex = buildBundlePullIndex(input.bundleRules ?? []);
  const pull30 = new Map<string, number>();
  const pull90 = new Map<string, number>();
  for (const [bundleProductId, idx] of pullIndex) {
    const bp = productById.get(bundleProductId);
    if (!bp) continue;
    const s = bySku.get(bp.code);
    if (!s) continue;
    for (const l of s.lines) {
      const comps = idx.byVariantTitle.get(norm(l.variant_title)) ?? idx.average;
      const q = Math.max(0, num(l.quantity));
      const recent = (ms(l.sold_at) as number) >= t30;
      for (const [cid, perUnit] of comps) {
        pull90.set(cid, (pull90.get(cid) ?? 0) + q * perUnit);
        if (recent) pull30.set(cid, (pull30.get(cid) ?? 0) + q * perUnit);
      }
    }
  }

  // Variant stock per product.
  const stockByProduct = new Map<string, { sellable: number; count: number; oversell: boolean }>();
  for (const v of input.variants ?? []) {
    let s = stockByProduct.get(v.product_id);
    if (!s) stockByProduct.set(v.product_id, (s = { sellable: 0, count: 0, oversell: false }));
    const avail = Math.max(0, num(v.available_qty_nonneg));
    s.sellable += avail;
    s.count += 1;
    if (v.ebay_current_qty !== null && v.ebay_current_qty !== undefined && num(v.ebay_current_qty) > avail) {
      s.oversell = true;
    }
  }

  const prev = input.prevScores ?? {};
  const prev7 = input.scores7d ?? {};
  const rows: SkuScoreRow[] = [];

  for (const p of products) {
    const sku = p.code;
    const s = bySku.get(sku) ?? { u30: 0, u90: 0, lines: [], orderIds: new Set<string>() };
    const isVirtualBundle = pullIndex.has(p.id);
    const listedAt = ebayListingCreatedAt(p);
    const listedMs = ms(listedAt);
    const ageDays = listedMs === null ? null : (now - listedMs) / DAY_MS;
    const inGrace = ageDays !== null && ageDays < NEW_LISTING_GRACE_DAYS;

    const reserved = { review_sentiment: null, seasonal_tilt: null, seasonal_quiet: p.seasonal_quiet === true };
    const site = siteBySku.get(sku) ?? { u30: 0, u90: 0, lines: [], orderIds: new Set<string>() };

    // ---- eBay channel ----
    const ebayWhy: Record<string, unknown> = {
      ...reserved,
      ctr: "unwired",
      conv: "unwired",
      is_virtual_bundle: isVirtualBundle,
      ebay_listing_created_at: listedAt,
    };
    let ebayRow: SkuScoreRow;
    const subs = emptySubscores();

    if (p.ebay_do_not_list !== false) {
      ebayWhy.excluded = p.ebay_do_not_list === true ? "ebay_do_not_list" : "do_not_list_unconfirmed";
      ebayRow = mkRow(p, "ebay", "excluded", null, "none", subs, ebayWhy);
    } else if (!isEbayListed(p)) {
      ebayWhy.reason = p.is_active === false ? "product_inactive" : "ebay_not_listed";
      ebayRow = mkRow(p, "ebay", "insufficient_data", null, "none", subs, ebayWhy);
    } else {
      const flags: Record<string, boolean> = {};

      // Profit (plan 43): settled orders, multi-SKU carts allocated by share rule.
      const pf = skuProfitFacts(sku, s.orderIds, linesByOrder, ebayMeta);
      const n = pf.n;
      const netSum = pf.netSum;
      const avgUnitProfit = pf.avgUnitProfit;
      const refundedOrders = pf.refundedOrders;
      const nonCancelOrders = pf.nonCancelOrders;
      subs.profit = profitSubscore(pf);

      // Velocity: max(units_30d, units_90d / 3); null only while in grace with no sales.
      const monthly = Math.max(s.u30, s.u90 / 3);
      if (inGrace && s.u90 === 0) {
        subs.velocity = null;
      } else {
        subs.velocity = round2(clamp(velocityCurve(monthly)));
      }

      // Listing health.
      const lh = listingSubscore(p);
      const tl = trafficListing(lh.score, ebayTrafficCount(input.traffic, sku), s.u90, ageDays, "ebay");
      subs.listing = round2(tl.listing as number);
      Object.assign(ebayWhy, tl.why);

      // Stock health incl. virtual-bundle pull-through.
      const st = stockByProduct.get(p.id) ?? { sellable: 0, count: 0, oversell: false };
      const sh = stockSubscore(
        {
          sellable: st.sellable,
          variantCount: st.count,
          oversell: st.oversell,
          physicalDrain90d: round2(s.u90 + site.u90 + (pull90.get(p.id) ?? 0)),
          physicalDrain30d: round2(s.u30 + site.u30 + (pull30.get(p.id) ?? 0)),
          bundlePull30d: round2(pull30.get(p.id) ?? 0),
          bundlePull90d: round2(pull90.get(p.id) ?? 0),
          isVirtualBundle,
        },
        true,
      );
      subs.stock = sh.score === null ? null : round2(sh.score);
      Object.assign(flags, sh.flags);

      // Renormalize over present channel weights (cross is overall-only).
      const w: Record<string, number> = {
        profit: WEIGHTS.profit,
        velocity: WEIGHTS.velocity,
        listing: WEIGHTS.listing,
        stock: WEIGHTS.stock,
      };
      let num_ = 0;
      let den = 0;
      for (const k of Object.keys(w) as SubscoreKey[]) {
        const v = subs[k];
        if (v === null) continue;
        num_ += v * w[k];
        den += w[k];
      }
      let score = den > 0 ? num_ / den : 50;

      // Returns drag.
      const returnRate = nonCancelOrders > 0 ? refundedOrders / nonCancelOrders : 0;
      let returnDrag = 0;
      if (refundedOrders >= RETURN_DRAG_MIN_REFUNDS) {
        returnDrag = Math.min(RETURN_DRAG_MAX, Math.max(5, returnRate * 30));
        score -= returnDrag;
        flags.returns_drag = true;
      }

      // Guardrail caps.
      let guardrail: string | null = null;
      if (n >= NEGATIVE_PROFIT_MIN_ORDERS && (avgUnitProfit as number) < 0) {
        flags.negative_profit_bleed = true;
        if (score > NEGATIVE_PROFIT_BLEED_CAP) {
          score = NEGATIVE_PROFIT_BLEED_CAP;
          guardrail = "negative_profit_bleed";
        }
      }
      if (inGrace) {
        flags.new_listing_grace = true;
      } else if (s.u90 === 0) {
        flags.dead_90d_cap = true;
        if (score > DEAD_90D_CAP) {
          score = DEAD_90D_CAP;
          guardrail = guardrail ?? "dead_90d";
        }
      }
      if (!guardrail && returnDrag >= 10) guardrail = "returns";
      if (!guardrail && flags.oversell_drift) guardrail = "oversell_drift";
      if (!guardrail && flags.stockout) guardrail = "stockout";

      score = round2(clamp(score));
      const td = topDragPositive(subs, w, guardrail);

      Object.assign(ebayWhy, lh.why, sh.why, {
        flags,
        top_drag: td.top_drag,
        top_positive: td.top_positive,
        units_30d: s.u30,
        units_90d: s.u90,
        velocity_monthly: round2(monthly),
        profit_orders_n: n,
        profit_shrink: round2(n / (n + PROFIT_PRIOR_N)),
        avg_unit_profit_cents: avgUnitProfit === null ? null : round2(avgUnitProfit),
        trailing_contribution_cents: round2(netSum),
        excluded_multi_sku_orders: pf.unmappedOrders,
        excluded_unmapped_orders: pf.unmappedOrders,
        allocated_multi_sku_orders: pf.allocatedMultiSkuOrders,
        unsettled_orders: pf.unsettledOrders,
        label_unknown_orders: pf.labelUnknownOrders,
        site_units_90d: site.u90,
        returns_90d: { refunded_orders: refundedOrders, orders: nonCancelOrders, rate: round2(returnRate), drag: round2(returnDrag) },
        listing_age_days: ageDays === null ? null : round2(ageDays),
        estimated_unit_margin_cents: p.estimated_unit_margin_cents ?? null,
        bundle_pull_units_30d: round2(pull30.get(p.id) ?? 0),
      });
      ebayRow = mkRow(p, "ebay", "scored", score, confidenceFor(n, s.u90, ageDays), subs, ebayWhy);
    }

    // ---- Other channels ----
    const ext = (input.channelInputs ?? {})[sku] ?? {};
    const channelRows: SkuScoreRow[] = [ebayRow];
    for (const plat of ["site", "amazon", "tiktok"] as const) {
      const e = ext[plat];
      if (plat === "amazon") {
        // Plan 43: Amazon stays unscored.
        channelRows.push(mkRow(p, "amazon", "unscored", null, "none", emptySubscores(), { ...reserved, reason: "amazon_unscored" }));
      } else if (e && e.state) {
        const ok = e.state === "scored" && typeof e.score === "number" && Number.isFinite(e.score);
        const sub: Subscores = { ...emptySubscores(), ...(e.subscores ?? {}) };
        channelRows.push(
          mkRow(p, plat, ok ? "scored" : e.state === "scored" ? "insufficient_data" : e.state,
            ok ? round2(clamp(e.score as number)) : null,
            ok ? (e.confidence ?? "low") : "none", sub, { ...reserved, ...(e.why ?? {}) }),
        );
      } else if (plat === "site" && siteWired) {
        channelRows.push(siteRow(p, site, siteLinesByOrder, siteMeta, stockByProduct, pull30, pull90, s, now, reserved, input.traffic));
      } else if (plat !== "tiktok") {
        channelRows.push(mkRow(p, plat, "unscored", null, "none", emptySubscores(), { ...reserved, reason: `${plat}_unwired` }));
      }
    }

    // ---- Overall ----
    const scored = channelRows.filter((r) => r.state === "scored" && r.score !== null);
    const overallWhy: Record<string, unknown> = { ...reserved, is_virtual_bundle: isVirtualBundle, channels_scored: scored.map((r) => r.platform) };
    let overall: SkuScoreRow;
    if (scored.length === 0) {
      const excl = channelRows.find((r) => r.state === "excluded");
      if (excl) {
        overallWhy.excluded = excl.why.excluded;
        overall = mkRow(p, "overall", "excluded", null, "none", emptySubscores(), overallWhy);
      } else {
        overallWhy.reason = "no_scored_channel";
        overall = mkRow(p, "overall", "insufficient_data", null, "none", emptySubscores(), overallWhy);
      }
    } else if (scored.length === 1) {
      const only = scored[0];
      overallWhy.overall_equals_ebay = only.platform === "ebay";
      overallWhy.platform_gap = null;
      overallWhy.gap_flag = false;
      overallWhy.flags = only.why.flags ?? {};
      overallWhy.top_drag = only.why.top_drag ?? null;
      overallWhy.top_positive = only.why.top_positive ?? null;
      overall = mkRow(p, "overall", "scored", only.score, only.confidence, { ...only.subscores, cross: null }, overallWhy);
    } else {
      const vals = scored.map((r) => r.score as number);
      // Plan 43: weight scored platforms by trailing contribution (equal if none positive).
      const contrib = scored.map((r) => Math.max(0, num(r.why.trailing_contribution_cents)));
      const cSum = contrib.reduce((a, b) => a + b, 0);
      const wts = cSum > 0 ? contrib.map((c) => c / cSum) : scored.map(() => 1 / scored.length);
      const mean = vals.reduce((a, v, k) => a + v * wts[k], 0);
      overallWhy.weighting = cSum > 0 ? "trailing_contribution" : "equal";
      overallWhy.platform_weights = Object.fromEntries(scored.map((r, k) => [r.platform, round2(wts[k])]));
      const hi = Math.max(...vals);
      const lo = Math.min(...vals);
      const cross = hi; // upside: the pattern already works on the best channel
      const score = round2(clamp((mean * (100 - WEIGHTS.cross) + cross * WEIGHTS.cross) / 100));
      overallWhy.overall_equals_ebay = false;
      overallWhy.cross_gap = round2(hi - lo);
      overallWhy.cross_learn_candidate = hi - lo >= CROSS_LEARN_GAP;
      overallWhy.platform_gap = round2(hi - lo);
      overallWhy.gap_flag = hi - lo >= PLATFORM_GAP;
      if (overallWhy.gap_flag) {
        const top = scored.find((r) => r.score === hi);
        const bot = scored.find((r) => r.score === lo);
        overallWhy.gap_from = top?.platform ?? null;
        overallWhy.gap_to = bot?.platform ?? null;
        overallWhy.gap_from_score = hi;
        overallWhy.gap_to_score = lo;
      }
      if (overallWhy.cross_learn_candidate) {
        overallWhy.cross_learn_from = scored.find((r) => r.score === hi)?.platform ?? null;
        overallWhy.cross_learn_to = scored.find((r) => r.score === lo)?.platform ?? null;
      }
      const worst = scored.find((r) => r.score === lo);
      overallWhy.top_drag = (worst?.why.top_drag as string | undefined) ?? (worst ? `${worst.platform}_channel` : null);
      overallWhy.top_positive = "cross";
      const conf: Confidence = scored.some((r) => r.confidence === "high") ? "high" : scored.some((r) => r.confidence === "medium") ? "medium" : "low";
      overall = mkRow(p, "overall", "scored", score, conf, { ...emptySubscores(), cross: round2(cross) }, overallWhy);
    }

    for (const r of [overall, ...channelRows]) {
      r.delta_prev = delta(r.score, prev[scoreKey(sku, r.platform)]);
      r.delta_7d = delta(r.score, prev7[scoreKey(sku, r.platform)]);
      rows.push(r);
    }
  }
  return rows;
}

/** Plan 43: site channel row from site orders; low confidence while thin. */
function siteRow(
  p: ScoreProduct,
  site: SkuSales,
  siteLinesByOrder: Map<string, ScoreSalesLine[]>,
  siteMeta: (oid: string) => ProfitMeta | null,
  stockByProduct: Map<string, { sellable: number; count: number; oversell: boolean }>,
  pull30: Map<string, number>,
  pull90: Map<string, number>,
  ebaySales: SkuSales,
  now: number,
  reserved: Record<string, unknown>,
  traffic?: ScoreTraffic,
): SkuScoreRow {
  const why: Record<string, unknown> = { ...reserved, channel_source: "site_orders" };
  const createdMs = ms(p.created_at);
  const siteAge = createdMs === null ? null : (now - createdMs) / DAY_MS;
  const stl = trafficListing(null, siteTrafficCount(traffic, p.code), site.u90, siteAge, "site");
  Object.assign(why, stl.why);
  if (p.is_active === false) {
    why.reason = "product_inactive";
    return mkRow(p, "site", "insufficient_data", null, "none", emptySubscores(), why);
  }
  if (site.u90 <= 0) {
    why.reason = "no_site_orders_90d";
    why.units_90d = 0;
    return mkRow(p, "site", "insufficient_data", null, "none", emptySubscores(), why);
  }
  const subs = emptySubscores();
  const pf = skuProfitFacts(p.code, site.orderIds, siteLinesByOrder, siteMeta);
  subs.profit = profitSubscore(pf);
  const monthly = Math.max(site.u30, site.u90 / 3);
  subs.velocity = round2(clamp(velocityCurve(monthly)));
  const st = stockByProduct.get(p.id) ?? { sellable: 0, count: 0, oversell: false };
  const sh = stockSubscore(
    {
      sellable: st.sellable,
      variantCount: st.count,
      oversell: false, // eBay qty drift is an eBay-row concern
      physicalDrain90d: round2(site.u90 + ebaySales.u90 + (pull90.get(p.id) ?? 0)),
      physicalDrain30d: round2(site.u30 + ebaySales.u30 + (pull30.get(p.id) ?? 0)),
      bundlePull30d: round2(pull30.get(p.id) ?? 0),
      bundlePull90d: round2(pull90.get(p.id) ?? 0),
      isVirtualBundle: false,
    },
    p.is_active !== false,
  );
  subs.stock = sh.score === null ? null : round2(sh.score);
  const flags: Record<string, boolean> = { ...sh.flags };
  const w: Record<string, number> = { profit: WEIGHTS.profit, velocity: WEIGHTS.velocity, stock: WEIGHTS.stock };
  // Plan 44: site listing = conversion_score, only with a >= 50 view sample.
  if (stl.listing !== null) {
    subs.listing = round2(stl.listing);
    w.listing = WEIGHTS.listing;
  }
  let a = 0;
  let d = 0;
  for (const k of Object.keys(w) as SubscoreKey[]) {
    const v = subs[k];
    if (v === null) continue;
    a += v * w[k];
    d += w[k];
  }
  let score = d > 0 ? a / d : 50;
  const returnRate = pf.nonCancelOrders > 0 ? pf.refundedOrders / pf.nonCancelOrders : 0;
  let returnDrag = 0;
  if (pf.refundedOrders >= RETURN_DRAG_MIN_REFUNDS) {
    returnDrag = Math.min(RETURN_DRAG_MAX, Math.max(5, returnRate * 30));
    score -= returnDrag;
    flags.returns_drag = true;
  }
  let guardrail: string | null = null;
  if (pf.n >= NEGATIVE_PROFIT_MIN_ORDERS && (pf.avgUnitProfit as number) < 0) {
    flags.negative_profit_bleed = true;
    if (score > NEGATIVE_PROFIT_BLEED_CAP) {
      score = NEGATIVE_PROFIT_BLEED_CAP;
      guardrail = "negative_profit_bleed";
    }
  }
  if (!guardrail && returnDrag >= 10) guardrail = "returns";
  if (!guardrail && flags.stockout) guardrail = "stockout";
  const thin = pf.n < SITE_MIN_CONFIDENT_ORDERS;
  if (thin) flags.thin_volume = true;
  const td = topDragPositive(subs, w, guardrail);
  Object.assign(why, sh.why, {
    flags,
    top_drag: td.top_drag,
    top_positive: td.top_positive,
    units_30d: site.u30,
    units_90d: site.u90,
    velocity_monthly: round2(monthly),
    profit_orders_n: pf.n,
    profit_shrink: round2(pf.n / (pf.n + PROFIT_PRIOR_N)),
    avg_unit_profit_cents: pf.avgUnitProfit === null ? null : round2(pf.avgUnitProfit),
    trailing_contribution_cents: round2(pf.netSum),
    allocated_multi_sku_orders: pf.allocatedMultiSkuOrders,
    excluded_unmapped_orders: pf.unmappedOrders,
    unsettled_orders: pf.unsettledOrders,
    returns_90d: { refunded_orders: pf.refundedOrders, orders: pf.nonCancelOrders, rate: round2(returnRate), drag: round2(returnDrag) },
  });
  void now;
  const conf: Confidence = thin ? "low" : confidenceFor(pf.n, site.u90, null);
  return mkRow(p, "site", "scored", round2(clamp(score)), conf, subs, why);
}

function mkRow(
  p: ScoreProduct,
  platform: Platform,
  state: ScoreState,
  score: number | null,
  confidence: Confidence,
  subscores: Subscores,
  why: Record<string, unknown>,
): SkuScoreRow {
  const scoredOk = state === "scored" && typeof score === "number";
  return {
    sku: p.code,
    product_id: p.id,
    platform,
    state: scoredOk ? "scored" : state === "scored" ? "insufficient_data" : state,
    score: scoredOk ? round2(clamp(score as number)) : null,
    confidence: scoredOk ? confidence : "none",
    delta_prev: null,
    delta_7d: null,
    subscores,
    why,
    coefficients_version: COEFFICIENTS_VERSION,
  };
}

/** DB invariant mirror: numeric score in [0,100] iff state = 'scored'. */
export function validateScoreRow(r: SkuScoreRow): string | null {
  if (!(PLATFORMS as readonly string[]).includes(r.platform)) return `bad platform ${r.platform}`;
  if (!(STATES as readonly string[]).includes(r.state)) return `bad state ${r.state}`;
  if (r.state === "scored") {
    if (typeof r.score !== "number" || !Number.isFinite(r.score)) return "scored row needs numeric score";
    if (r.score < 0 || r.score > 100) return `score out of range ${r.score}`;
  } else if (r.score !== null) {
    return `${r.state} row must have null score`;
  }
  for (const k of Object.keys(r.subscores) as SubscoreKey[]) {
    const v = r.subscores[k];
    if (v !== null && (typeof v !== "number" || v < 0 || v > 100)) return `subscore ${k} out of range`;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Pulse ranking
// ---------------------------------------------------------------------------

export type RankablePulseItem = {
  id: string;
  theme: string;
  severity: string;
  sku?: string | null;
};

export type ScoreLookup =
  | Map<string, number | null | undefined>
  | Record<string, number | null | undefined>;

export type RankOptions = {
  /** Scores older than 7d: keep original sensor order. */
  staleFallback?: boolean;
};

function lookup(map: ScoreLookup | null | undefined, sku: string | null | undefined): number | null {
  if (!map || !sku) return null;
  const v = map instanceof Map ? map.get(sku) : map[sku];
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

export function isHeroTheme(theme: string): boolean {
  return (HERO_THEMES as readonly string[]).includes(theme);
}

/**
 * Rank Pulse items with SKU scores without ever hiding an oversell:
 *  1. severity tier first (action -> warn -> info), original order for unknown tiers last;
 *  2. within a tier, scored items first by urgency: protect-hero themes
 *     (stock_sync, velocity) high score first, fix themes low score first;
 *  3. unscored items after scored ones, in original order;
 *  4. `revive-more` pinned right after the last `revive` item;
 *  5. staleFallback -> original order untouched.
 * Pure + stable; never drops or duplicates items.
 */
export function rankPulseItemsByScore<T extends RankablePulseItem>(
  items: T[],
  scoreMap: ScoreLookup | null | undefined,
  opts: RankOptions = {},
): T[] {
  const list = Array.isArray(items) ? items.slice() : [];
  if (opts.staleFallback || !scoreMap) return list;

  const tierOf = (sev: string): number => {
    const i = (SEVERITY_TIERS as readonly string[]).indexOf(sev);
    return i < 0 ? SEVERITY_TIERS.length : i;
  };
  const decorated = list.map((item, idx) => {
    const score = lookup(scoreMap, item.sku);
    const urgency = score === null ? null : isHeroTheme(item.theme) ? score : 100 - score;
    return { item, idx, tier: tierOf(item.severity), score, urgency };
  });
  decorated.sort((a, b) => {
    if (a.tier !== b.tier) return a.tier - b.tier;
    const aS = a.urgency !== null;
    const bS = b.urgency !== null;
    if (aS !== bS) return aS ? -1 : 1;
    if (aS && bS && a.urgency !== b.urgency) return (b.urgency as number) - (a.urgency as number);
    return a.idx - b.idx;
  });
  let out = decorated.map((d) => d.item);

  const moreIdx = out.findIndex((i) => i.id === REVIVE_MORE_ID);
  if (moreIdx >= 0) {
    const more = out[moreIdx];
    out = out.filter((_, i) => i !== moreIdx);
    let lastRevive = -1;
    out.forEach((i, k) => {
      if (i.theme === "revive") lastRevive = k;
    });
    if (lastRevive >= 0) out.splice(lastRevive + 1, 0, more);
    else out.splice(Math.min(moreIdx, out.length), 0, more);
  }
  return out;
}
