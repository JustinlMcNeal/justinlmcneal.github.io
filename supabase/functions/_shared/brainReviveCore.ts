/**
 * KK Brain revive workflow — pure state machine core (brain/08-revive-workflow phase 3).
 *
 * Imports ONLY ./brainExperimentCore.ts (canonicalLever, windowFor) so that
 * `node scripts/brain/brain-revive-selftest.mjs` runs it directly on Node 24
 * (type stripping) and Deno edge code (_shared/brainRevive.ts, phase 5) can
 * re-use it. Erasable TypeScript only: no enums, no namespaces, no parameter
 * properties, no decorators. Zero I/O, zero DB, zero marketplace calls.
 *
 * Never-end lock: this module only ever PROPOSES. Taking a listing down is a
 * human (or trusted Pulse act) decision outside Brain; nothing here calls or
 * names a marketplace removal API.
 *
 * Units (20260822_update_order_summary_landed_cpi.sql):
 *   products.ebay_price_cents              -> cents
 *   products.price (KK site)               -> USD
 *   products.unit_cost                     -> raw supplier USD
 *   product_variants.unit_cost_override_cents -> all-in landed CPI cents
 *
 * Type drift honored (README "Phase 1 findings"):
 *   brain_experiments.relaunch_week is BOOLEAN (open relaunch row = true;
 *   ISO week lives in policy_flags.relaunch_week_iso), revive_step is TEXT
 *   ('1'..'8'), products.site_only_backorder may not exist (only === true
 *   counts as backorder).
 */

import { canonicalLever, windowFor } from "./brainExperimentCore.ts";

// ------------------------------------------------------------------
// Time helpers
// ------------------------------------------------------------------

export const DAY_MS = 86_400_000;
export const REVIVE_MIN_LISTING_AGE_DAYS = 90;
export const REVIVE_QUIET_DAYS_SHORT = 30;
export const REVIVE_QUIET_DAYS_LONG = 90;
export const EXPIRY_COOLDOWN_DAYS = 7;
export const EXPIRY_MAX_RETRIES = 2;
export const PROPOSE_END_DISMISS_COOLDOWN_DAYS = 30;
export const REVIVE_NIGHTLY_CAP = 5;

export type TimeLike = string | number | Date | null | undefined;

/** Epoch ms for a time-like value, or null when missing/invalid. */
export function toMs(t: TimeLike): number | null {
  if (t === null || t === undefined || t === "") return null;
  const ms = t instanceof Date ? t.getTime() : typeof t === "number" ? t : Date.parse(String(t));
  return Number.isFinite(ms) ? ms : null;
}

function nowMs(now: TimeLike): number {
  const ms = toMs(now);
  return ms === null ? Date.now() : ms;
}

function isoAt(ms: number): string {
  return new Date(ms).toISOString();
}

/** Whole days between two instants (floor), or null when either is missing. */
export function daysBetween(from: TimeLike, to: TimeLike): number | null {
  const a = toMs(from);
  const b = toMs(to);
  if (a === null || b === null) return null;
  return Math.floor((b - a) / DAY_MS);
}

// ------------------------------------------------------------------
// (a) Ordered checklist
// ------------------------------------------------------------------

/** REVIVE-CHECKLIST.md order. Tokens are checklist names; canonical lever comes from Plan 07. */
export const REVIVE_CHECKLIST_TOKENS = [
  "price",
  "bundle",
  "images",
  "title",
  "ads",
  "ship_offer",
  "season",
  "supplier",
] as const;

export type ReviveChecklistToken = (typeof REVIVE_CHECKLIST_TOKENS)[number];

export interface ReviveChecklistStep {
  step: number;
  /** Text form written to brain_experiments.revive_step ('1'..'8'). */
  revive_step: string;
  token: ReviveChecklistToken;
  lever: string;
  /** Default window days from windowFor(lever); null for season/supplier. */
  window_days: number | null;
}

/** Ordered checklist built through canonicalLever then windowFor (no duplicated day counts). */
export function reviveChecklist(): ReviveChecklistStep[] {
  return REVIVE_CHECKLIST_TOKENS.map((token, i) => {
    const lever = canonicalLever(token);
    if (!lever) throw new Error(`revive checklist token not canonical: ${token}`);
    return {
      step: i + 1,
      revive_step: String(i + 1),
      token,
      lever,
      window_days: windowFor(lever),
    };
  });
}

export const REVIVE_STEP_COUNT = REVIVE_CHECKLIST_TOKENS.length;

/** Checklist step for a step number (1..8) or text revive_step ('1'..'8'); null when out of range. */
export function checklistStep(step: unknown): ReviveChecklistStep | null {
  const n = parseReviveStep(step);
  if (n === null) return null;
  return reviveChecklist()[n - 1] ?? null;
}

/** Parse brain_experiments.revive_step (TEXT) -> 1..8, or null. */
export function parseReviveStep(step: unknown): number | null {
  if (step === null || step === undefined) return null;
  const s = String(step).trim();
  if (!/^\d+$/.test(s)) return null;
  const n = Number(s);
  return n >= 1 && n <= REVIVE_STEP_COUNT ? n : null;
}

// ------------------------------------------------------------------
// (a) Landed CPI (mirrors public.order_line_cpi_usd)
// ------------------------------------------------------------------

/** Mirrors public.order_supplier_ship_per_unit_usd(weight_g) -> USD per unit. */
export function supplierShipPerUnitUsd(weightG: unknown): number {
  const w = Number(weightG);
  if (!Number.isFinite(w) || w <= 0) return 0;
  if (w * 30 <= 2000) return ((88 + w * 30 * 0.12) * 0.1437) / 30;
  return ((297 + w * 30 * 0.0523) * 0.1437) / 30;
}

export interface LandedCpiInput {
  /** products.unit_cost (raw supplier USD). */
  unit_cost_usd?: number | string | null;
  /** product_variants.unit_cost_override_cents (all-in landed CPI cents). */
  unit_cost_override_cents?: number | string | null;
  /** products.weight_g. */
  weight_g?: number | string | null;
}

export interface LandedCpi {
  cost_unknown: boolean;
  /** Rounded landed CPI cents; null when cost_unknown. */
  cpi_cents: number | null;
  /** Unrounded USD (same value order_line_cpi_usd returns); null when cost_unknown. */
  cpi_usd: number | null;
  source: "variant_override" | "unit_cost_plus_ship" | "unknown";
}

function numOrNull(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/**
 * order_line_cpi_usd: override cents when set, else (unit_cost + supplier ship(weight_g)).
 * The SQL returns 0 when nothing is known; here missing/zero cost => cost_unknown
 * (fail-safe: never invent a positive margin).
 */
export function landedCpi(input: LandedCpiInput): LandedCpi {
  const override = numOrNull(input.unit_cost_override_cents);
  if (override !== null) {
    if (override <= 0) return { cost_unknown: true, cpi_cents: null, cpi_usd: null, source: "unknown" };
    return { cost_unknown: false, cpi_cents: Math.round(override), cpi_usd: override / 100, source: "variant_override" };
  }
  const unit = numOrNull(input.unit_cost_usd);
  if (unit !== null && unit > 0) {
    const usd = unit + supplierShipPerUnitUsd(input.weight_g);
    return { cost_unknown: false, cpi_cents: Math.round(usd * 100), cpi_usd: usd, source: "unit_cost_plus_ship" };
  }
  return { cost_unknown: true, cpi_cents: null, cpi_usd: null, source: "unknown" };
}

/** USD (products.price) -> integer cents. */
export function usdToCents(usd: unknown): number | null {
  const n = numOrNull(usd);
  return n === null ? null : Math.round(n * 100);
}

// ------------------------------------------------------------------
// Sales & listing age
// ------------------------------------------------------------------

export interface ReviveSale {
  sold_at: TimeLike;
  refund_status?: string | null;
  refund_reason?: string | null;
}

/** refund_status = 'full' AND COALESCE(refund_reason,'cancelled_before_ship') = 'cancelled_before_ship'. */
export function isCancelledSale(s: Pick<ReviveSale, "refund_status" | "refund_reason">): boolean {
  return s.refund_status === "full" && (s.refund_reason ?? "cancelled_before_ship") === "cancelled_before_ship";
}

/** Non-cancelled sales with sold_at within the trailing `days` days of now. */
export function countNonCancelledSales(sales: readonly ReviveSale[] | null | undefined, now: TimeLike, days: number): number {
  const end = nowMs(now);
  const start = end - days * DAY_MS;
  let n = 0;
  for (const s of sales ?? []) {
    const t = toMs(s.sold_at);
    if (t === null || t < start || t > end) continue;
    if (isCancelledSale(s)) continue;
    n++;
  }
  return n;
}

/**
 * Plan 06 ebayListingCreatedAt: GREATEST(products.created_at, MIN(cache.created_at)),
 * falling back to products.created_at when uncached. Returns epoch ms or null.
 */
export function ebayListingCreatedAtMs(productCreatedAt: TimeLike, cacheCreatedAts?: readonly TimeLike[] | null): number | null {
  const p = toMs(productCreatedAt);
  let minCache: number | null = null;
  for (const c of cacheCreatedAts ?? []) {
    const t = toMs(c);
    if (t !== null && (minCache === null || t < minCache)) minCache = t;
  }
  if (minCache === null) return p;
  if (p === null) return minCache;
  return Math.max(p, minCache);
}

export function listingAgeDays(productCreatedAt: TimeLike, cacheCreatedAts: readonly TimeLike[] | null | undefined, now: TimeLike): number | null {
  const created = ebayListingCreatedAtMs(productCreatedAt, cacheCreatedAts);
  if (created === null) return null;
  return Math.floor((nowMs(now) - created) / DAY_MS);
}

// ------------------------------------------------------------------
// Experiment rows
// ------------------------------------------------------------------

export const OPEN_REVIVE_STATUSES = ["proposed", "active"] as const;

export interface ReviveSkip {
  step: number;
  lever: string;
  reason: string;
  at: string;
}

/** Subset of a brain_experiments row the state machine reads. */
export interface ReviveExperimentRow {
  id?: string;
  sku?: string;
  lever: string;
  status: string;
  revive_step?: string | number | null;
  outcome?: string | null;
  closed_reason?: string | null;
  next_action?: string | null;
  /** BOOLEAN on brain_experiments (true = operator relaunch row). */
  relaunch_week?: boolean | null;
  skips?: readonly ReviveSkip[] | null;
  policy_flags?: Record<string, unknown> | null;
  started_at?: TimeLike;
  closed_at?: TimeLike;
  updated_at?: TimeLike;
  created_at?: TimeLike;
}

export function isOpenRow(r: Pick<ReviveExperimentRow, "status">): boolean {
  return (OPEN_REVIVE_STATUSES as readonly string[]).includes(String(r.status));
}

export function isRelaunchRow(r: Pick<ReviveExperimentRow, "relaunch_week">): boolean {
  return r.relaunch_week === true;
}

export const DISMISS_REASONS = ["decision_dismissed", "owner_dismiss", "owner_dismissed"] as const;
export const EXPIRY_REASONS = ["decision_expired", "proposal_expired", "aged_out"] as const;

export function isDismissReason(reason: unknown): boolean {
  return typeof reason === "string" && (DISMISS_REASONS as readonly string[]).includes(reason);
}

/** Owner waiver: a cancelled unacted step may retry immediately instead of waiting 7 days. */
export function expiryCooldownWaived(row: Pick<ReviveExperimentRow, "policy_flags"> | null | undefined): boolean {
  return row?.policy_flags?.expiry_cooldown_waived === true;
}

export function isExpiryReason(reason: unknown): boolean {
  return typeof reason === "string" && (EXPIRY_REASONS as readonly string[]).includes(reason);
}

function rowTime(r: ReviveExperimentRow): number {
  return toMs(r.closed_at) ?? toMs(r.updated_at) ?? toMs(r.started_at) ?? toMs(r.created_at) ?? 0;
}

function rowStartTime(r: ReviveExperimentRow): number {
  return toMs(r.started_at) ?? toMs(r.created_at) ?? toMs(r.updated_at) ?? 0;
}

// ------------------------------------------------------------------
// (b) Start eligibility
// ------------------------------------------------------------------

export interface ReviveProductInput {
  code: string;
  ebay_status?: string | null;
  ebay_do_not_list?: boolean | null;
  /** May not exist as a column yet; only === true counts. */
  site_only_backorder?: unknown;
  created_at?: TimeLike;
}

export interface ReviveEligibilityInput {
  product: ReviveProductInput;
  /** ebay_listing_inventory_cache.created_at values for the product. */
  cache_created_ats?: readonly TimeLike[] | null;
  /** Summed available_qty_nonneg by product_id. */
  sellable_qty: number | null | undefined;
  /** eBay sales of the SKU (90d+ window; cancelled rows allowed, filtered here). */
  sales?: readonly ReviveSale[] | null;
  /** Any brain_experiments rows on the SKU (open ones block the start). */
  experiments?: readonly ReviveExperimentRow[] | null;
  now?: TimeLike;
}

export interface ReviveEligibility {
  eligible: boolean;
  reasons: string[];
  listing_age_days: number | null;
  sales_30d: number;
  sales_90d: number;
  sellable_qty: number;
}

export function evaluateReviveEligibility(input: ReviveEligibilityInput): ReviveEligibility {
  const reasons: string[] = [];
  const p = input.product;
  if (p.ebay_status !== "active") reasons.push("ebay_not_active");
  if (p.ebay_do_not_list !== false) reasons.push("ebay_do_not_list");
  if (p.site_only_backorder === true) reasons.push("site_only_backorder");

  const age = listingAgeDays(p.created_at, input.cache_created_ats, input.now);
  if (age === null) reasons.push("listing_age_unknown");
  else if (age < REVIVE_MIN_LISTING_AGE_DAYS) reasons.push("listing_too_new");

  const qty = Number(input.sellable_qty);
  const sellable = Number.isFinite(qty) ? qty : 0;
  if (!(sellable > 0)) reasons.push("out_of_stock");

  const s30 = countNonCancelledSales(input.sales, input.now, REVIVE_QUIET_DAYS_SHORT);
  const s90 = countNonCancelledSales(input.sales, input.now, REVIVE_QUIET_DAYS_LONG);
  if (s30 > 0) reasons.push("sold_30d");
  if (s90 > 0) reasons.push("sold_90d");

  const open = (input.experiments ?? []).filter(isOpenRow);
  if (open.some(isRelaunchRow)) reasons.push("open_relaunch_week");
  else if (open.length) reasons.push("open_experiment");

  return { eligible: reasons.length === 0, reasons, listing_age_days: age, sales_30d: s30, sales_90d: s90, sellable_qty: sellable };
}

// ------------------------------------------------------------------
// (d) Smart per-lever skip / hold rules
// ------------------------------------------------------------------

export const LOCKED_2PACK_SKUS = ["KK-0016B", "KK-0017B", "KK-0059B"] as const;
export const MIN_AD_RATE = 0.02;
export const STRIPE_FEE_RATE = 0.029;
export const STRIPE_FEE_FIXED_CENTS = 30;
export const SOFT_BAR_CENTS = 200;
export const FIRE_SALE_DISCOUNT = 0.2;

export interface ReviveBundleRule {
  rule_type?: string | null;
  is_active?: boolean | null;
}

export interface ReviveReview {
  /** reviews.product_id = products.code (TEXT). */
  product_id?: string | null;
  rating?: number | null;
}

export interface ReviveLeverContext {
  sku: string;
  ebay_price_cents?: number | null;
  cpi?: LandedCpi | null;
  /** Estimated eBay fees + label cents per unit (optional; default 0). */
  est_channel_costs_cents?: number | null;
  /** Current promoted listing ad rate (0..1); 0 / null = no ads. */
  current_ad_rate?: number | null;
  /** inventory_bundle_rules where this SKU is the bundle parent. */
  bundle_rules?: readonly ReviveBundleRule[] | null;
  /** v_brain_sku_in_season (fail-open): seasonal null/false = untagged. */
  season?: { seasonal?: boolean | null; in_season?: boolean | null } | null;
  reviews?: readonly ReviveReview[] | null;
}

export type LeverVerdict =
  | { kind: "propose"; note?: string; policy_flags?: Record<string, unknown> }
  | { kind: "skip"; reason: string }
  | { kind: "hold"; next_action: "keep_watching" | "ping_justin"; reason: string };

/** Unit margin in cents at the current eBay price (null when cost unknown / no price). */
export function unitMarginCents(ctx: ReviveLeverContext): number | null {
  const price = numOrNull(ctx.ebay_price_cents);
  if (price === null || !ctx.cpi || ctx.cpi.cost_unknown || ctx.cpi.cpi_cents === null) return null;
  return price - ctx.cpi.cpi_cents - (numOrNull(ctx.est_channel_costs_cents) ?? 0);
}

export function badReviewCount(sku: string, reviews: readonly ReviveReview[] | null | undefined): number {
  return (reviews ?? []).filter((r) => r.product_id === sku && typeof r.rating === "number" && r.rating <= 2).length;
}

export function evaluateLeverSkip(token: string, ctx: ReviveLeverContext): LeverVerdict {
  const lever = canonicalLever(token);
  switch (lever) {
    case "price": {
      if ((LOCKED_2PACK_SKUS as readonly string[]).includes(ctx.sku)) return { kind: "skip", reason: "locked_2pack_price" };
      const m = unitMarginCents(ctx);
      if (m === null) return { kind: "skip", reason: "cost_unknown" };
      if (m < 0) return { kind: "skip", reason: "below_cost_floor" };
      return { kind: "propose" };
    }
    case "bundle": {
      const virt = (ctx.bundle_rules ?? []).some((r) => r.rule_type === "virtual_bundle" && r.is_active !== false);
      return virt ? { kind: "skip", reason: "already_virtual_bundle" } : { kind: "propose" };
    }
    case "image":
      return { kind: "propose", note: "light", policy_flags: { act_usage_class: "heavy", note: "AI image gen is heavy usage" } };
    case "ads": {
      const rate = numOrNull(ctx.current_ad_rate) ?? 0;
      if (rate > 0) return { kind: "propose" };
      const m = unitMarginCents(ctx);
      const price = numOrNull(ctx.ebay_price_cents);
      if (m === null || price === null) return { kind: "skip", reason: "no_margin_for_min_2pct_ad" };
      const minBidCents = Math.ceil(price * MIN_AD_RATE);
      return m - minBidCents < 0 ? { kind: "skip", reason: "no_margin_for_min_2pct_ad" } : { kind: "propose" };
    }
    case "season": {
      const s = ctx.season;
      if (!s || s.seasonal !== true) return { kind: "skip", reason: "not_seasonal_sku" };
      if (s.in_season === true) return { kind: "skip", reason: "in_season_still_quiet" };
      return { kind: "hold", next_action: "keep_watching", reason: "off_season" };
    }
    case "supplier": {
      const bad = badReviewCount(ctx.sku, ctx.reviews);
      return bad === 0 ? { kind: "skip", reason: "no_quality_complaints" } : { kind: "hold", next_action: "ping_justin", reason: "bad_reviews" };
    }
    case "title":
    case "ship_offer":
      return { kind: "propose" };
    default:
      return { kind: "skip", reason: "unknown_lever" };
  }
}

// ------------------------------------------------------------------
// (c) Next action resolver
// ------------------------------------------------------------------

export interface ReviveResolveInput {
  sku: string;
  now?: TimeLike;
  /** Current summed sellable qty (mid-cycle stockout pauses). */
  sellable_qty: number | null | undefined;
  /** Recent eBay sales (cancelled filtered here). */
  sales?: readonly ReviveSale[] | null;
  /** brain_experiments rows in the current revive cycle (any order). */
  cycle_rows?: readonly ReviveExperimentRow[] | null;
  ctx: ReviveLeverContext;
}

export interface ReviveCounts {
  tried_count: number;
  owner_dismissed_count: number;
  skipped_count: number;
}

export type ReviveAction =
  | ({ action: "graduate"; next_action: "continue"; reason: "sale_30d" | "kept" } & ReviveCounts & { skips: ReviveSkip[] })
  | ({ action: "pause"; reason: string; next_action?: string; until?: string; step?: number } & ReviveCounts & { skips: ReviveSkip[] })
  | ({
      action: "propose_step";
      step: number;
      revive_step: string;
      lever: string;
      window_days: number | null;
      retry: number;
      status: "proposed";
      next_action: "next_lever" | "keep_watching" | "ping_justin";
      hold: boolean;
      relaunch_week: false;
      policy_flags: Record<string, unknown>;
    } & ReviveCounts & { skips: ReviveSkip[] })
  | ({ action: "propose_end" | "blocked_no_trials"; next_action: "propose_end" | "keep_watching" } & ReviveCounts & { skips: ReviveSkip[] });

function skipKey(s: ReviveSkip): string {
  return `${s.step}:${s.reason}`;
}

/** Union of skips stored across cycle rows (deduped by step+reason, ordered by step). */
export function collectCycleSkips(rows: readonly ReviveExperimentRow[] | null | undefined): ReviveSkip[] {
  const seen = new Set<string>();
  const out: ReviveSkip[] = [];
  for (const r of rows ?? []) {
    for (const s of r.skips ?? []) {
      if (!s || typeof s !== "object") continue;
      const step = parseReviveStep(s.step);
      if (step === null) continue;
      const norm: ReviveSkip = { step, lever: String(s.lever ?? ""), reason: String(s.reason ?? ""), at: String(s.at ?? "") };
      const k = skipKey(norm);
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(norm);
    }
  }
  return out.sort((a, b) => a.step - b.step);
}

export function resolveNextReviveAction(input: ReviveResolveInput): ReviveAction {
  const now = nowMs(input.now);
  const at = isoAt(now);
  const rows = [...(input.cycle_rows ?? [])].sort((a, b) => rowStartTime(a) - rowStartTime(b));
  const skips = collectCycleSkips(rows);
  const counts: ReviveCounts = { tried_count: 0, owner_dismissed_count: 0, skipped_count: 0 };
  const done = (): ReviveCounts & { skips: ReviveSkip[] } => ({
    ...counts,
    skipped_count: skips.length,
    skips: skips.slice(),
  });
  const addSkip = (step: number, lever: string, reason: string) => {
    const s: ReviveSkip = { step, lever, reason, at };
    if (!skips.some((x) => skipKey(x) === skipKey(s))) skips.push(s);
  };

  // Graduate first: a revived SKU is a win, never a kill.
  if (countNonCancelledSales(input.sales, now, REVIVE_QUIET_DAYS_SHORT) > 0) {
    return { action: "graduate", next_action: "continue", reason: "sale_30d", ...done() };
  }
  if (rows.some((r) => r.status === "kept")) {
    return { action: "graduate", next_action: "continue", reason: "kept", ...done() };
  }

  // Mid-cycle stockout pauses (never marches toward propose_end).
  const qty = Number(input.sellable_qty);
  if (!(Number.isFinite(qty) && qty > 0)) {
    return { action: "pause", reason: "out_of_stock", ...done() };
  }

  // Open rows wait.
  const open = rows.filter(isOpenRow);
  if (open.length) {
    const r = open[open.length - 1];
    const step = parseReviveStep(r.revive_step) ?? undefined;
    if (open.some(isRelaunchRow)) return { action: "pause", reason: "open_relaunch_week", step, ...done() };
    const lever = canonicalLever(r.lever);
    if (lever === "season" && r.status === "proposed") return { action: "pause", reason: "keep_watching", next_action: "keep_watching", step, ...done() };
    if (lever === "supplier" && r.status === "proposed") return { action: "pause", reason: "ping_justin", next_action: "ping_justin", step, ...done() };
    return { action: "pause", reason: "step_open", step, ...done() };
  }

  const checklist = reviveChecklist();
  for (const st of checklist) {
    const stepRows = rows.filter((r) => parseReviveStep(r.revive_step) === st.step);
    const skipLogged = skips.some((s) => s.step === st.step);
    if (stepRows.length) {
      const last = stepRows[stepRows.length - 1];
      if (last.status === "reverted" || last.status === "inconclusive") {
        counts.tried_count++;
        continue;
      }
      if (last.status === "skipped") {
        if (!skipLogged) addSkip(st.step, st.lever, String(last.closed_reason ?? "skipped"));
        continue;
      }
      if (last.status === "cancelled") {
        if (isDismissReason(last.closed_reason)) {
          counts.owner_dismissed_count++;
          addSkip(st.step, st.lever, "owner_dismissed");
          continue;
        }
        // Expiry (or any other unacted cancel): 7d cooldown, retry same step up to 2x.
        const expiries = stepRows.filter((r) => r.status === "cancelled" && !isDismissReason(r.closed_reason)).length;
        if (expiries > EXPIRY_MAX_RETRIES) {
          addSkip(st.step, st.lever, "expired_unacted_max_retries");
          continue;
        }
        const until = rowTime(last) + EXPIRY_COOLDOWN_DAYS * DAY_MS;
        if (now < until && !expiryCooldownWaived(last)) {
          return { action: "pause", reason: "expiry_cooldown", until: isoAt(until), step: st.step, ...done() };
        }
        return proposeStep(st, expiries, { kind: "propose" }, done());
      }
      // Unknown terminal status: treat as tried-nothing skip so we never deadlock.
      if (!skipLogged) addSkip(st.step, st.lever, `unhandled_status_${String(last.status)}`);
      continue;
    }
    if (skipLogged) continue;
    const verdict = evaluateLeverSkip(st.lever, input.ctx);
    if (verdict.kind === "skip") {
      addSkip(st.step, st.lever, verdict.reason);
      continue;
    }
    return proposeStep(st, 0, verdict, done());
  }

  const gate = canProposeEnd(counts);
  return {
    action: gate ? "propose_end" : "blocked_no_trials",
    next_action: gate ? "propose_end" : "keep_watching",
    ...done(),
  };
}

function proposeStep(
  st: ReviveChecklistStep,
  retry: number,
  verdict: LeverVerdict,
  base: ReviveCounts & { skips: ReviveSkip[] },
): ReviveAction {
  const hold = verdict.kind === "hold";
  const policy_flags: Record<string, unknown> = { ...(verdict.kind === "propose" ? verdict.policy_flags ?? {} : {}) };
  if (retry > 0) policy_flags.expiry_retry = retry;
  if (hold) policy_flags.hold_reason = verdict.reason;
  return {
    action: "propose_step",
    step: st.step,
    revive_step: st.revive_step,
    lever: st.lever,
    window_days: st.window_days,
    retry,
    status: "proposed",
    next_action: hold ? verdict.next_action : "next_lever",
    hold,
    relaunch_week: false,
    policy_flags,
    ...base,
  };
}

// ------------------------------------------------------------------
// (e) Propose-end package, cooldown, dedupe
// ------------------------------------------------------------------

/** Real effort guard: at least 1 tried lever or 1 owner dismissal. */
export function canProposeEnd(c: Pick<ReviveCounts, "tried_count" | "owner_dismissed_count">): boolean {
  return (Number(c.tried_count) || 0) >= 1 || (Number(c.owner_dismissed_count) || 0) >= 1;
}

/** Cycle-scoped idempotent dedupe key for the propose_end decision. */
export function proposeEndDedupeKey(sku: string, cycleKey: string): string {
  return `revive-propose-end:${sku}:${cycleKey}`;
}

/** True while a dismissed propose_end for the SKU is younger than 30 days. */
export function isProposeEndCooldownActive(lastDismissedAt: TimeLike, now?: TimeLike): boolean {
  const t = toMs(lastDismissedAt);
  if (t === null) return false;
  return nowMs(now) - t < PROPOSE_END_DISMISS_COOLDOWN_DAYS * DAY_MS;
}

export interface FireSaleInput {
  /** products.price (KK site) in USD. */
  site_price_usd?: number | string | null;
  cpi: LandedCpi;
  /** Optional KK site outbound label cents (default 0). */
  site_ship_cost_cents?: number | null;
}

export interface FireSaleOption {
  eligible: boolean;
  reason: string;
  channel: "kk_site";
  discount_pct: number;
  site_price_cents: number | null;
  sale_price_cents: number | null;
  cpi_cents: number | null;
  stripe_fee_cents: number | null;
  est_net_cents: number | null;
  soft_bar_cents: number;
}

/** KK-site-only 20%-off fire sale vs ~$2 soft bar (products.price USD -> cents). */
export function siteFireSaleOption(input: FireSaleInput): FireSaleOption {
  const base = {
    channel: "kk_site" as const,
    discount_pct: FIRE_SALE_DISCOUNT * 100,
    soft_bar_cents: SOFT_BAR_CENTS,
  };
  const site = usdToCents(input.site_price_usd);
  if (site === null || site <= 0) {
    return { ...base, eligible: false, reason: "no_site_price", site_price_cents: site, sale_price_cents: null, cpi_cents: null, stripe_fee_cents: null, est_net_cents: null };
  }
  const sale = Math.round(site * (1 - FIRE_SALE_DISCOUNT));
  const stripe = Math.round(sale * STRIPE_FEE_RATE) + STRIPE_FEE_FIXED_CENTS;
  if (input.cpi.cost_unknown || input.cpi.cpi_cents === null) {
    return { ...base, eligible: false, reason: "cost_unknown", site_price_cents: site, sale_price_cents: sale, cpi_cents: null, stripe_fee_cents: stripe, est_net_cents: null };
  }
  const net = sale - input.cpi.cpi_cents - stripe - (numOrNull(input.site_ship_cost_cents) ?? 0);
  const ok = net >= SOFT_BAR_CENTS;
  return {
    ...base,
    eligible: ok,
    reason: ok ? "clears_soft_bar" : "below_soft_bar",
    site_price_cents: site,
    sale_price_cents: sale,
    cpi_cents: input.cpi.cpi_cents,
    stripe_fee_cents: stripe,
    est_net_cents: net,
  };
}

export const HUMAN_END_NOTICE =
  "Brain never takes listings down. A human (Justin) or a trusted Pulse act must decide and do it manually; this package is a proposal only.";

export interface ProposeEndInput {
  sku: string;
  platform?: string;
  cycle_key: string;
  tried_count: number;
  owner_dismissed_count: number;
  skips: readonly ReviveSkip[];
  steps_log: readonly unknown[];
  sellable_qty: number;
  site_price_usd?: number | string | null;
  cpi: LandedCpi;
  site_ship_cost_cents?: number | null;
  /** Last dismissal of a propose_end decision for the SKU (30d cooldown). */
  last_propose_end_dismissed_at?: TimeLike;
  now?: TimeLike;
}

export type ProposeEndResult =
  | {
      ok: true;
      dedupe_key: string;
      lever: "propose_end";
      status: "proposed";
      next_action: "propose_end";
      skips: ReviveSkip[];
      package: {
        sku: string;
        platform: string;
        cycle_key: string;
        tried_count: number;
        owner_dismissed_count: number;
        skipped_count: number;
        steps_log: unknown[];
        sellable_qty: number;
        restock_recommendation: "stop_restocking";
        site_fire_sale_option: FireSaleOption;
        human_end_notice: string;
        built_at: string;
      };
    }
  | { ok: false; reason: "blocked_no_trials" | "dismiss_cooldown"; until?: string };

export function buildProposeEndPackage(input: ProposeEndInput): ProposeEndResult {
  if (!canProposeEnd(input)) return { ok: false, reason: "blocked_no_trials" };
  if (isProposeEndCooldownActive(input.last_propose_end_dismissed_at, input.now)) {
    const t = toMs(input.last_propose_end_dismissed_at) as number;
    return { ok: false, reason: "dismiss_cooldown", until: isoAt(t + PROPOSE_END_DISMISS_COOLDOWN_DAYS * DAY_MS) };
  }
  const skips = [...input.skips];
  return {
    ok: true,
    dedupe_key: proposeEndDedupeKey(input.sku, input.cycle_key),
    lever: "propose_end",
    status: "proposed",
    next_action: "propose_end",
    skips,
    package: {
      sku: input.sku,
      platform: input.platform ?? "ebay",
      cycle_key: input.cycle_key,
      tried_count: input.tried_count,
      owner_dismissed_count: input.owner_dismissed_count,
      skipped_count: skips.length,
      steps_log: [...input.steps_log],
      sellable_qty: input.sellable_qty,
      restock_recommendation: "stop_restocking",
      site_fire_sale_option: siteFireSaleOption({
        site_price_usd: input.site_price_usd,
        cpi: input.cpi,
        site_ship_cost_cents: input.site_ship_cost_cents,
      }),
      human_end_notice: HUMAN_END_NOTICE,
      built_at: isoAt(nowMs(input.now)),
    },
  };
}

// ------------------------------------------------------------------
// (f) Revive relist rules (brain/50-revive-relist phase 3)
// ------------------------------------------------------------------
//
// Additive layer used by the plan 50 revive pass (phase 4). The plan 08
// resolver above stays unchanged for older callers. Revive itself writes no
// listing: the title step hands off to plan 49 (listing_auto) and price, ads
// and Best Offer steps hand off to plan 54 (price_auto_apply) when that
// family's auto flag is on; everything else stays a proposal. Never ends.

/** Frozen coin listings: never selected by revive. */
export const FROZEN_COIN_SKUS = ["KK-0025", "KK-0034", "KK-0034B", "KK-0054"] as const;
/** A keep with no sale waits this long before the next lever. */
export const KEEP_NO_SALE_WAIT_DAYS = 14;
/** Statuses that count as a try, but only when the change was applied. */
export const APPLIED_TRY_STATUSES = ["active", "kept", "reverted", "inconclusive"] as const;
export const IMAGE_APPLY_UNAVAILABLE = "image_apply_unavailable";

export function isFrozenCoin(sku: unknown): boolean {
  return (FROZEN_COIN_SKUS as readonly string[]).includes(String(sku ?? "").trim().toUpperCase());
}

/**
 * Applied try: status in APPLIED_TRY_STATUSES and the change ran. An active row is
 * only ever activated after a successful write (plan 45 match rule), so status alone
 * implies applied unless policy_flags.applied === false.
 */
export function isAppliedTry(r: Pick<ReviveExperimentRow, "status" | "policy_flags">): boolean {
  if (!(APPLIED_TRY_STATUSES as readonly string[]).includes(String(r.status))) return false;
  const pf = r.policy_flags ?? {};
  return pf.applied !== false;
}

export function countAppliedTries(rows: readonly ReviveExperimentRow[] | null | undefined): number {
  return (rows ?? []).filter(isAppliedTry).length;
}

/** Season first: seasonal SKU that is out of season (or season unknown) is held before step 1. */
export function seasonHold(season: ReviveLeverContext["season"]): { hold: boolean; reason: string } {
  if (!season || season.seasonal !== true) return { hold: false, reason: "not_seasonal_sku" };
  if (season.in_season === true) return { hold: false, reason: "in_season" };
  return { hold: true, reason: "off_season" };
}

/** Checklist order for plan 50: the plan 08 order, minus season (handled first as a hold). */
export function relistChecklist(): ReviveChecklistStep[] {
  return reviveChecklist().filter((s) => s.lever !== "season");
}

export interface ReviveAutoFlags {
  /** brain_settings ebay_listing_text_auto (plan 49). */
  listing_text_auto?: boolean | null;
  /** Plan 54 family flags. */
  price_auto?: boolean | null;
  ads_auto?: boolean | null;
  best_offer_auto?: boolean | null;
  /** Plan 58: plan 51 act_type_enabled.image_optimize_ebay. */
  image_auto?: boolean | null;
  /** Plan 58: plan 53 act_type_enabled.bundle_listing_auto. */
  bundle_auto?: boolean | null;
}

export type ReviveRoute =
  | { route: "plan49_listing_auto"; lever: "title" }
  | { route: "plan54_price_auto_apply"; lever: string; price_lever: "ebay_price" | "ebay_ads" | "ebay_best_offer" }
  | { route: "plan51_image_auto"; lever: "image" }
  | { route: "plan53_bundle_mark"; lever: "bundle" }
  | { route: "proposal_only"; lever: string; reason: string };

/** Which optimizer (if any) applies a step. Fails closed to proposal_only. */
export function routeForLever(token: unknown, flags: ReviveAutoFlags | null | undefined): ReviveRoute {
  const lever = canonicalLever(token);
  const f = flags ?? {};
  switch (lever) {
    case "title":
      return f.listing_text_auto === true ? { route: "plan49_listing_auto", lever: "title" } : { route: "proposal_only", lever, reason: "listing_text_auto_off" };
    case "price":
      return f.price_auto === true ? { route: "plan54_price_auto_apply", lever, price_lever: "ebay_price" } : { route: "proposal_only", lever, reason: "price_auto_off" };
    case "ads":
      return f.ads_auto === true ? { route: "plan54_price_auto_apply", lever, price_lever: "ebay_ads" } : { route: "proposal_only", lever, reason: "ads_auto_off" };
    case "ship_offer":
      return f.best_offer_auto === true ? { route: "plan54_price_auto_apply", lever, price_lever: "ebay_best_offer" } : { route: "proposal_only", lever, reason: "best_offer_auto_off" };
    case "image":
      // Plan 58: plan 51 image_auto when its flag is on (its own caps + experiment rules apply).
      return f.image_auto === true ? { route: "plan51_image_auto", lever: "image" } : { route: "proposal_only", lever, reason: IMAGE_APPLY_UNAVAILABLE };
    case "bundle":
      // Plan 58: queue a plan 53 pack mark; bundle_create_auto publishes under its own flag/cap/floor.
      return f.bundle_auto === true ? { route: "plan53_bundle_mark", lever: "bundle" } : { route: "proposal_only", lever, reason: "bundle_auto_off" };
    default:
      return { route: "proposal_only", lever: String(lever ?? token ?? ""), reason: "no_apply_path" };
  }
}

/**
 * Open-experiment gate with the plan 45 matching-proposal exception: a SKU with any
 * open real row is blocked unless it is exactly one proposed row of the step's lever.
 */
export function openExperimentGate(
  rows: readonly ReviveExperimentRow[] | null | undefined,
  stepLever: unknown,
): { blocked: boolean; reason: string; match_id?: string } {
  const open = (rows ?? []).filter(isOpenRow);
  if (!open.length) return { blocked: false, reason: "none_open" };
  if (open.some(isRelaunchRow)) return { blocked: true, reason: "open_relaunch_week" };
  const want = canonicalLever(stepLever);
  if (open.length === 1 && open[0].status === "proposed" && want && canonicalLever(open[0].lever) === want) {
    return { blocked: false, reason: "matching_proposal", match_id: open[0].id ? String(open[0].id) : undefined };
  }
  return { blocked: true, reason: "open_experiment" };
}

/** One revive action per SKU per lever per pass. */
export function reviveActionKey(sku: string, lever: unknown, passKey: string): string {
  return "revive:" + String(sku).trim() + ":" + String(canonicalLever(lever) ?? lever ?? "") + ":" + passKey;
}

/** Worst eBay score first, SKU ascending tie-break, capped. Null score sorts last. */
export function rankReviveCandidates<T extends { sku: string; ebay_score?: number | null }>(
  list: readonly T[],
  cap: number = REVIVE_NIGHTLY_CAP,
): T[] {
  const sc = (x: T) => (typeof x.ebay_score === "number" && Number.isFinite(x.ebay_score) ? x.ebay_score : Number.POSITIVE_INFINITY);
  return [...list].sort((a, b) => sc(a) - sc(b) || (a.sku < b.sku ? -1 : a.sku > b.sku ? 1 : 0)).slice(0, Math.max(0, cap));
}

export interface RelistResolveInput extends ReviveResolveInput {
  flags?: ReviveAutoFlags | null;
  /** True when the SKU is a bundle/backorder/do-not-list exclusion already decided upstream. */
  excluded_reason?: string | null;
}

export type RelistAction =
  | { action: "skip"; reason: string; tried_count: number }
  | { action: "graduate"; reason: "sale"; tried_count: number }
  | { action: "hold"; reason: string; next_action: "keep_watching" | "ping_justin"; step?: number; until?: string; tried_count: number }
  | { action: "wait"; reason: string; step?: number; until?: string; tried_count: number }
  | { action: "start_step"; step: number; revive_step: string; lever: string; route: ReviveRoute; match_id?: string; skips: ReviveSkip[]; tried_count: number }
  | { action: "propose_end"; tried_count: number; skips: ReviveSkip[] }
  | { action: "keep_watching"; reason: "no_applied_try"; tried_count: number; skips: ReviveSkip[] };

/**
 * Plan 50 next action for one SKU. Order: frozen/excluded skip -> graduate on any
 * non-cancelled eBay sale since the cycle began (30d window) -> stockout pause ->
 * season hold -> open rows wait (matching proposal may be activated) -> keep with no
 * sale waits 14 days -> next applicable lever -> propose_end only with >= 1 applied try.
 */
export function resolveRelistAction(input: RelistResolveInput): RelistAction {
  const now = nowMs(input.now);
  const at = isoAt(now);
  const rows = [...(input.cycle_rows ?? [])].sort((a, b) => rowStartTime(a) - rowStartTime(b));
  const tried = countAppliedTries(rows);
  if (isFrozenCoin(input.sku)) return { action: "skip", reason: "frozen_coin", tried_count: tried };
  if (input.excluded_reason) return { action: "skip", reason: String(input.excluded_reason), tried_count: tried };

  if (countNonCancelledSales(input.sales, now, REVIVE_QUIET_DAYS_SHORT) > 0) {
    return { action: "graduate", reason: "sale", tried_count: tried };
  }
  const qty = Number(input.sellable_qty);
  if (!(Number.isFinite(qty) && qty > 0)) return { action: "wait", reason: "out_of_stock", tried_count: tried };

  const sh = seasonHold(input.ctx.season);
  if (sh.hold) return { action: "hold", reason: sh.reason, next_action: "keep_watching", tried_count: tried };

  const skips = collectCycleSkips(rows);
  const addSkip = (step: number, lever: string, reason: string) => {
    if (!skips.some((s) => s.step === step && s.reason === reason)) skips.push({ step, lever, reason, at });
  };

  const checklist = relistChecklist();
  const open = rows.filter(isOpenRow);
  if (open.length) {
    const r = open[open.length - 1];
    const step = parseReviveStep(r.revive_step) ?? undefined;
    if (open.some(isRelaunchRow)) return { action: "wait", reason: "open_relaunch_week", step, tried_count: tried };
    const lever = canonicalLever(r.lever);
    if (open.length === 1 && r.status === "proposed" && lever === "image" && routeForLever("image", input.flags).route === "proposal_only") {
      return { action: "wait", reason: IMAGE_APPLY_UNAVAILABLE + "_pending", step, tried_count: tried };
    }
    if (open.length === 1 && r.status === "proposed" && lever) {
      const route = routeForLever(lever, input.flags);
      const st = checklist.find((c) => c.lever === lever);
      if (route.route !== "proposal_only" && st) {
        const gate = openExperimentGate(rows, lever);
        if (!gate.blocked) {
          return { action: "start_step", step: st.step, revive_step: st.revive_step, lever: st.lever, route, match_id: gate.match_id, skips, tried_count: tried };
        }
      }
    }
    return { action: "wait", reason: r.status === "active" ? "step_active" : "proposal_waiting", step, tried_count: tried };
  }

  // Keep with no sale: wait 14 days, then continue.
  const lastKept = [...rows].reverse().find((r) => r.status === "kept");
  if (lastKept) {
    const until = rowTime(lastKept) + KEEP_NO_SALE_WAIT_DAYS * DAY_MS;
    if (now < until) return { action: "wait", reason: "keep_no_sale_wait", step: parseReviveStep(lastKept.revive_step) ?? undefined, until: isoAt(until), tried_count: tried };
  }

  for (const st of checklist) {
    const stepRows = rows.filter((r) => parseReviveStep(r.revive_step) === st.step || (r.revive_step == null && canonicalLever(r.lever) === st.lever));
    if (skips.some((s) => s.step === st.step)) continue;
    if (stepRows.length) {
      const last = stepRows[stepRows.length - 1];
      if (isAppliedTry(last)) continue;
      if (st.lever === "image" && last.status !== "skipped" && routeForLever("image", input.flags).route === "proposal_only") {
        addSkip(st.step, st.lever, IMAGE_APPLY_UNAVAILABLE);
        continue;
      }
      if (last.status === "cancelled" && !isDismissReason(last.closed_reason)) {
        const expiries = stepRows.filter((r) => r.status === "cancelled" && !isDismissReason(r.closed_reason)).length;
        const until = rowTime(last) + EXPIRY_COOLDOWN_DAYS * DAY_MS;
        if (expiries <= EXPIRY_MAX_RETRIES && now < until && !expiryCooldownWaived(last)) {
          return { action: "wait", reason: "expiry_cooldown", step: st.step, until: isoAt(until), tried_count: tried };
        }
        if (expiries <= EXPIRY_MAX_RETRIES) {
          return { action: "start_step", step: st.step, revive_step: st.revive_step, lever: st.lever, route: routeForLever(st.lever, input.flags), skips, tried_count: tried };
        }
        addSkip(st.step, st.lever, "expired_unacted_max_retries");
        continue;
      }
      addSkip(st.step, st.lever, String(last.closed_reason ?? last.status ?? "closed"));
      continue;
    }
    const verdict = evaluateLeverSkip(st.lever, input.ctx);
    if (verdict.kind === "skip") {
      addSkip(st.step, st.lever, verdict.reason);
      continue;
    }
    if (verdict.kind === "hold") {
      return { action: "hold", reason: verdict.reason, next_action: verdict.next_action, step: st.step, tried_count: tried };
    }
    return { action: "start_step", step: st.step, revive_step: st.revive_step, lever: st.lever, route: routeForLever(st.lever, input.flags), skips, tried_count: tried };
  }

  if (tried >= 1) return { action: "propose_end", tried_count: tried, skips };
  return { action: "keep_watching", reason: "no_applied_try", tried_count: tried, skips };
}

// ------------------------------------------------------------------
// Plan 58 (brain/58-autonomous-revive-qty-promos) phase 2: autonomous revive + one bell item per SKU.
// ------------------------------------------------------------------

export const REVIVE_BELL_PREFIX = "revive-";

/** One live revive bell row per SKU: no date in the key (same id the pulse revive sensor uses). */
export function reviveSkuBellKey(sku: string, isTest = false): string {
  const k = REVIVE_BELL_PREFIX + String(sku ?? "").trim();
  return isTest ? "smoke-" + k : k;
}

export type ReviveStepDisposition = { kind: "handoff"; route: string } | { kind: "optimizer_off"; reason: string };

/** Routed steps hand straight to the optimizer (no proposal); optimizer flag off => wait, write nothing. */
export function reviveStepDisposition(route: ReviveRoute): ReviveStepDisposition {
  return route.route === "proposal_only" ? { kind: "optimizer_off", reason: route.reason } : { kind: "handoff", route: route.route };
}

export interface ReviveBellRowLite {
  id: string;
  dedupe_key: string;
  sku?: string | null;
  created_at?: TimeLike;
}

/** Strip a leading 'YYYY-MM-DD:' date from a bell dedupe_key. */
export function undatedBellKey(key: string): string {
  return String(key ?? "").replace(/^\d{4}-\d{2}-\d{2}:/, "");
}

/**
 * Collapse open revive bell rows to the newest per SKU (rows with no SKU group by undated key,
 * e.g. 'revive-more'). Returns rows to keep (with the undated target key) and ids to dismiss.
 * Smoke ('smoke-') rows are ignored.
 */
export function planReviveBellCollapse(rows: readonly ReviveBellRowLite[] | null | undefined): {
  keep: { id: string; dedupe_key: string; target_key: string }[];
  dismiss: string[];
} {
  const groups = new Map<string, ReviveBellRowLite[]>();
  for (const r of rows ?? []) {
    if (!r || !r.id || String(r.dedupe_key ?? "").startsWith("smoke-")) continue;
    const sku = typeof r.sku === "string" && r.sku.trim() ? r.sku.trim() : null;
    const g = sku ? reviveSkuBellKey(sku) : undatedBellKey(r.dedupe_key);
    const list = groups.get(g) ?? [];
    list.push(r);
    groups.set(g, list);
  }
  const keep: { id: string; dedupe_key: string; target_key: string }[] = [];
  const dismiss: string[] = [];
  for (const [g, list] of [...groups.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    list.sort((a, b) => (toMs(b.created_at) ?? 0) - (toMs(a.created_at) ?? 0) || (String(a.id) < String(b.id) ? 1 : -1));
    keep.push({ id: String(list[0].id), dedupe_key: String(list[0].dedupe_key), target_key: g });
    for (const r of list.slice(1)) dismiss.push(String(r.id));
  }
  return { keep, dismiss };
}

/**
 * Stuck auto-handoff slot: a revive step handed to an optimizer reserves a proposed
 * experiment slot. If the optimizer does not apply (hold / refusal / timeout / bundle mark
 * refused as open_experiment), nothing closed the slot, and an open row pauses the cycle
 * (step_open), so the SKU stayed locked (KK-0002, Dec 16-22). Such a slot older than
 * REVIVE_HANDOFF_SLOT_MAX_DAYS is released as skipped (never a try; the cycle moves on).
 */
export const REVIVE_HANDOFF_SLOT_MAX_DAYS = 3;
export const REVIVE_HANDOFF_DECLINED = "revive_handoff_declined";
export const REVIVE_HANDOFF_UNAPPLIED = "revive_handoff_unapplied";

export function isStuckReviveHandoffSlot(
  r: Pick<ReviveExperimentRow, "status" | "policy_flags" | "created_at" | "started_at">,
  now: TimeLike,
  maxDays: number = REVIVE_HANDOFF_SLOT_MAX_DAYS,
): boolean {
  if (String(r.status) !== "proposed") return false;
  const pf = r.policy_flags ?? {};
  if (pf.revive !== true || pf.auto_handoff !== true) return false;
  if (r.started_at) return false;
  const created = toMs(r.created_at ?? null);
  const t = toMs(now);
  if (created === null || t === null) return false;
  return t - created >= maxDays * DAY_MS;
}

/** After a handoff call: true when the optimizer answered and declined / held (no write). */
export function reviveHandoffDeclined(route: string, r: { ok: boolean; applied: boolean; refused?: boolean } | null | undefined): boolean {
  if (!r || r.applied) return false;
  if (route === "plan53_bundle_mark") return false; // async mark; the age release handles a refused mark
  return r.ok === true && r.refused === true;
}
