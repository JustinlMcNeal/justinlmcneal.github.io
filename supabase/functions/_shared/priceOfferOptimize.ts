/**
 * KK Brain plan 54 -- price, ads and Best Offer optimizer, I/O layer (brain/54-price-ads-offer-optimizer phase 4).
 *
 * Used by brain-safe-act mode price_auto_apply (cron secret or exact service key only; 401 otherwise). The pure
 * rules live in priceOfferOptimizeCore.ts; this module does the channel briefs, the live reads, the ONE lever
 * write through the plan 16 route (brain-safe-act callPriceWrite: ebay-manage-listing update_offer and
 * ebay-manage-ads set_listing_ad / remove_listing_ad only), the read back, the trial / act / decision /
 * experiment bookkeeping, the restores, the champion updates and the site judge. No Deno, no node: imports, no
 * URL imports. The eBay routes (write + read-only live offer GET + read-only protected promo reads) are injected.
 *
 * Actions (body.action):
 *   write      (default) { product_id, lever?, price_cents? | ad_pct? | best_offer?, is_test?, dry_run? }
 *              guards -> live read -> target (core rules, or an explicit target that must pass the same
 *              rules) -> trial -> ONE lever write (429/5xx retried up to 2 more, live value re-read before
 *              each retry) -> read back -> act log + decision + one experiment (price | ads | ship_offer;
 *              site price uses platform site).
 *   settle     { dry_run?, limit?, include_test? } eBay trials whose experiment closed: restore on revert /
 *              early harm / challenger loss (only when the live value still equals the written value),
 *              champion on keep, 14-day rest on inconclusive.
 *   judge_site { dry_run?, limit?, include_test? } site trials judged on site orders (settled profit per unit,
 *              plan 47 true profit: profit_cents is null until the label is known, so only label-known orders
 *              count). Restore / champion / rest with the same rules.
 *   restore    { trial_id, dry_run? } put one forward trial's before value back (smoke cleanup), only when the
 *              live value still equals the written value; cancels its open experiment.
 *
 * Hard rules kept here: flags fail closed (missing flag = off; is_test smoke may run while the flag is false),
 * kill switch + daily caps (per lever + nightly), away mode skips price / ad / site price writes including
 * restores (Best Offer settings still run), do-not-list fails closed, site-only backorder never changes,
 * protected coin campaigns / promotions are never touched (unreadable = refuse), any open real experiment
 * (incl. a plan 49 title test) or a text change in the last 7 days skips the SKU, one change per lever per
 * listing per 14 days, hard floor (brainPriceFloor.ts via the core), lost values never retried, same SKU +
 * lever + value never written twice. Channel separation: an eBay change never writes products.price and a
 * site change never writes ebay_price_cents. Never ends, deletes or relists a listing, never creates or edits
 * a campaign, never replies to offers. No buyer names anywhere.
 */

import {
  AD_MAX_PCT,
  AD_MIN_PCT,
  AD_RAISE_STEP_PCT,
  adDecision,
  type AdDecision,
  bestOfferTerms,
  type Candidate,
  canRestore,
  championDue,
  championOutcome, dataStopSettle,
  channelSeparated,
  checkFloor,
  chooseLever,
  eligibility,
  EXPERIMENT_LEVER,
  exposureCapPct,
  type FloorArgs,
  hardFloorCents,
  healthDedupeKey,
  isLostValue,
  type Lever,
  LEVER_CHANNEL,
  LEVER_FLAG,
  leverInChurn,
  LEVERS,
  maxMoveCents,
  minMarginUsd,
  normValue,
  offerTermsValid,
  PROTECTED_CAMPAIGN_IDS,
  isProtectedCoinListing,
  normalizePromotionId,
  PROTECTED_PROMOTION_IDS,
  priceTarget,
  type PriceTarget,
  retryDelayMs, nextChallengeAt,
  TEXT_CHANGE_SKIP_DAYS,
  LEVER_CHURN_DAYS,
  validAdWrite,
  type Verdict,
  judge,
  writeFingerprint,
} from "./priceOfferOptimizeCore.ts";
import { checkDoNotList, loadListingGuardRow } from "./brainListingGuard.ts";
import { adsGrowthConfigFrom, applyAdsConsumers, type TaperProposalRow, type WinnerGateInput } from "./growthConsumerCore.ts";
import { conservativeLabelUsd, conservativeLandedUsd } from "./brainPriceFloor.ts";
import { loadEnvelopePolicyCache, isEnvelopeListing } from "./brainEnvelopeLabel.ts";
import { loadPaidLabelBySku, paidLabelForSku } from "./brainPaidLabel.ts";
import { checkActGate, checkAwayGate, countActWritesToday, easternDayStartIso, hasGlobalCap, loadGovernorState } from "./brainGovernor.ts";
import { applyScaledDailyCap, countActiveEbayListings, liveOptimizerCap, moneyLeverDailyCap, moneyNightlyCap } from "./optimizerDailyCap.ts";
import { easternDateKey } from "./brainGovernorCore.ts";
import { activateExperiment, baselineFromOrders, gateOpenExperimentForWrite, loadSellableByProductId, loadSkuScores, loadWindowOrders, proposeOrMatchExperiment, startGateForWrite } from "./brainExperiment.ts";
import { windowFor } from "./brainExperimentCore.ts";
import { insertDecision, transitionDecision } from "./brainLog.ts";
import {
  bestOfferTermsBody,
  fanOutOfferCall,
  priceWriteOutcome,
  resolvePriceVariants,
  rollbackOfferCalls,
  type PriceVariantOffer,
  type PriceWriteCall,
  type PriceWriteResult,
} from "./brainPriceAct.ts";

// ---------------------------------------------------------------------------
// Constants and types
// ---------------------------------------------------------------------------

export const PRICE_AUTO_APPLY_MODE = "price_auto_apply";
export const TRIALS_TABLE = "brain_price_offer_trials";
export const CHAMPIONS_TABLE = "brain_price_offer_champions";
export const CONFIG_TABLE = "brain_price_offer_config";
export const OPTIMIZER_ACTOR = "price-offer-optimizer";
export const RESTORE_ACT_TYPE = "price_offer_optimize_restore";
export const NIGHTLY_CAP_KEY = "price_offer_optimize_nightly";
/** Plan 16 manual act type: its applied rows also count toward the 14-day lever churn. */
export const MANUAL_PRICE_ACT_TYPE = "ebay_price_act";
export const PROFIT_DAYS = 90;
export const AUTO_ACTIONS = ["write", "settle", "judge_site", "restore"] as const;
export const LISTING_FN = "ebay-manage-listing";
export const ADS_FN = "ebay-manage-ads";
const DAY_MS = 86_400_000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Trial statuses that mean "this forward value went live" (idempotency: never written twice). */
export const WRITTEN_STATUSES = ["written", "readback_failed", "live", "kept", "reverted", "lost", "inconclusive", "restored"];
const LOST_STATUSES = ["reverted", "lost"];
/** Plan 16 lever token for each eBay lever (manual act rows, priceWriteOutcome, rollbackOfferCalls). */
const DRAFT_LEVER: Record<string, "ebay_price" | "ebay_ads" | "best_offer"> = { ebay_price: "ebay_price", ebay_ads: "ebay_ads", ebay_best_offer: "best_offer" };

export type BestOffer = { enabled: boolean; autoAcceptCents: number | null; autoDeclineCents: number | null };
export type LeverValue = number | BestOffer;
export type OfferRead = { httpStatus: number; data: unknown; threw: string | null };
export type ProtectedRead =
  | { ok: true; listingIds: string[]; inventoryRefs: string[] }
  | { ok: false; error: string };
export type PolicyCheck = (i: { productId: string; sku: string; lever: Lever; channel: "ebay" | "site"; isTest: boolean }) => Promise<
  { ok: true } | { ok: false; code: string; reason: string; detail?: unknown }
>;

export type PriceAutoDeps = {
  // deno-lint-ignore no-explicit-any
  service: any;
  /** brain-safe-act callPriceWrite (checkPriceEbayCall: update_offer / set_listing_ad / remove_listing_ad only). */
  callPriceWrite: (c: PriceWriteCall) => Promise<PriceWriteResult>;
  /** Read-only live offer GET (Inventory API). Never writes. */
  readLiveOffer: (offerId: string) => Promise<OfferRead>;
  /** Read-only: listing ids and inventory refs inside the protected campaigns and promotions. */
  readProtected?: (campaignIds: string[], promotionIds: string[]) => Promise<ProtectedRead>;
  /** Plan 27 policy guard (fail closed in the caller). Optional. */
  policyCheck?: PolicyCheck;
  /** Plan 09 anomaly stop after a logged real write failure. Optional. */
  onWriteFailure?: (trigger: string) => Promise<boolean>;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
};

export type AutoResult = { status: number; body: Record<string, unknown> };

function str(v: unknown): string {
  return v === null || v === undefined ? "" : String(v).trim();
}
function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}
function errMsg(e: unknown): string {
  if (!e) return "unknown error";
  if (typeof e === "object" && e && "message" in e) return String((e as { message?: unknown }).message);
  return String(e);
}
function clip(s: unknown, n: number): string {
  const t = str(s);
  return t.length > n ? t.slice(0, n) : t;
}
function isoAt(ms: number): string {
  return new Date(ms).toISOString();
}
function defaultSleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}
function isLever(v: unknown): v is Lever {
  return typeof v === "string" && (LEVERS as readonly string[]).includes(v);
}
function centsFromUsd(v: unknown): number | null {
  const n = num(v);
  return n === null ? null : Math.round(n * 100);
}
function usd(c: number | null): string {
  return c === null ? "?" : "$" + (c / 100).toFixed(2);
}

// ---------------------------------------------------------------------------
// Values: JSON shape, readable text, channel patch
// ---------------------------------------------------------------------------

export function readBestOffer(v: unknown): BestOffer | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const acc = num(o.autoAcceptCents ?? o.auto_accept_cents);
  const dec = num(o.autoDeclineCents ?? o.auto_decline_cents);
  return { enabled: o.enabled === true, autoAcceptCents: acc === null ? null : Math.round(acc), autoDeclineCents: dec === null ? null : Math.round(dec) };
}

/** jsonb for before_value / after_value. */
export function valueJson(lever: Lever, v: LeverValue | null): Record<string, unknown> | null {
  if (v === null || v === undefined) return null;
  if (lever === "ebay_best_offer") {
    const b = v as BestOffer;
    return { enabled: b.enabled === true, auto_accept_cents: b.autoAcceptCents ?? null, auto_decline_cents: b.autoDeclineCents ?? null };
  }
  if (lever === "ebay_ads") return { ad_pct: v as number };
  return { price_cents: v as number };
}

export function valueFromJson(lever: Lever, j: unknown): LeverValue | null {
  if (!j || typeof j !== "object") return null;
  const o = j as Record<string, unknown>;
  if (lever === "ebay_best_offer") return readBestOffer(o);
  if (lever === "ebay_ads") return num(o.ad_pct);
  const p = num(o.price_cents);
  return p === null ? null : Math.round(p);
}

/** Products columns the lever's write lands on (channel separation check; the write itself goes through the route). */
export function channelPatch(lever: Lever, v: LeverValue): Record<string, unknown> {
  if (lever === "site_price") return { price: (v as number) / 100 };
  if (lever === "ebay_price") return { ebay_price_cents: v as number };
  if (lever === "ebay_ads") return { ebay_ad_rate_pct: v as number };
  const b = v as BestOffer;
  return { ebay_best_offer_enabled: b.enabled, ebay_best_offer_auto_accept_cents: b.autoAcceptCents, ebay_best_offer_auto_decline_cents: b.autoDeclineCents };
}

function valueText(lever: Lever, v: LeverValue | null): string {
  if (v === null) return "?";
  if (lever === "ebay_ads") return String(v) + "%";
  if (lever === "ebay_best_offer") {
    const b = v as BestOffer;
    return b.enabled ? "offers on, accept " + usd(b.autoAcceptCents) + ", decline " + usd(b.autoDeclineCents) : "offers off";
  }
  return usd(v as number);
}

/** Core fingerprint input (core normValue reads enabled / autoAcceptCents / autoDeclineCents for Best Offer). */
function fpValue(lever: Lever, v: LeverValue): unknown {
  return lever === "ebay_best_offer" ? { ...(v as BestOffer) } : v;
}

// ---------------------------------------------------------------------------
// Live reads (eBay offer GET with retries; site / ads from products)
// ---------------------------------------------------------------------------

export type LiveOffer =
  | { ok: true; offerId: string; priceCents: number | null; bestOffer: BestOffer; qty: number | null; active: boolean; listingId: string | null }
  | { ok: false; code: string; detail: string };

/** Parse an Inventory API offer payload (read only). */
export function parseLiveOffer(offerId: string, data: unknown): LiveOffer {
  if (!data || typeof data !== "object" || Array.isArray(data)) return { ok: false, code: "live_offer_invalid_payload", detail: "not an object" };
  const o = data as Record<string, unknown>;
  const ps = (o.pricingSummary && typeof o.pricingSummary === "object" ? o.pricingSummary : {}) as Record<string, unknown>;
  const price = (ps.price && typeof ps.price === "object" ? ps.price : {}) as Record<string, unknown>;
  const lp = (o.listingPolicies && typeof o.listingPolicies === "object" ? o.listingPolicies : {}) as Record<string, unknown>;
  const bot = (lp.bestOfferTerms && typeof lp.bestOfferTerms === "object" ? lp.bestOfferTerms : {}) as Record<string, unknown>;
  const val = (x: unknown) => (x && typeof x === "object" ? (x as Record<string, unknown>).value : x);
  const listing = (o.listing && typeof o.listing === "object" ? o.listing : {}) as Record<string, unknown>;
  const status = str(o.status).toUpperCase();
  const listingStatus = str(listing.listingStatus).toUpperCase();
  const qty = num(o.availableQuantity);
  return {
    ok: true,
    offerId,
    priceCents: centsFromUsd(val(price)),
    bestOffer: {
      enabled: bot.bestOfferEnabled === true,
      autoAcceptCents: centsFromUsd(val(bot.autoAcceptPrice)),
      autoDeclineCents: centsFromUsd(val(bot.autoDeclinePrice)),
    },
    qty: qty === null ? null : Math.max(0, Math.floor(qty)),
    active: status === "PUBLISHED" && (listingStatus === "" || listingStatus === "ACTIVE"),
    listingId: str(listing.listingId) || null,
  };
}

/** Live offer GET with 429/5xx retries (up to 2 more, core backoff). */
export async function readLiveOfferWithRetry(deps: PriceAutoDeps, offerId: string): Promise<{ live: LiveOffer; attempts: number }> {
  const sleep = deps.sleep ?? defaultSleep;
  let attempt = 0;
  for (;;) {
    let r: OfferRead;
    try {
      r = await deps.readLiveOffer(offerId);
    } catch (e) {
      r = { httpStatus: 0, data: null, threw: errMsg(e) };
    }
    if (!r.threw && r.httpStatus >= 200 && r.httpStatus < 300) return { live: parseLiveOffer(offerId, r.data), attempts: attempt + 1 };
    const delay = retryDelayMs(attempt + 1, r.httpStatus);
    if (delay === null) {
      return { live: { ok: false, code: "live_offer_read_failed", detail: clip(r.threw ?? "HTTP " + r.httpStatus, 300) }, attempts: attempt + 1 };
    }
    await sleep(delay);
    attempt++;
  }
}

function sameValue(lever: Lever, a: LeverValue | null, b: LeverValue | null): boolean {
  if (a === null || b === null) return false;
  return normValue(lever, fpValue(lever, a)) === normValue(lever, fpValue(lever, b));
}

/** The live value of one lever: offer GET for eBay price / Best Offer, products for the ad rate (plan 16: never get_listing_ad) and the site price. */
// deno-lint-ignore no-explicit-any
async function readLeverValue(deps: PriceAutoDeps, lever: Lever, product: any, offerId?: string | null): Promise<{ ok: true; value: LeverValue | null; offer: LiveOffer | null } | { ok: false; code: string; detail: string }> {
  if (lever === "ebay_price" || lever === "ebay_best_offer") {
    const id = str(offerId ?? product?.ebay_offer_id);
    if (!id) return { ok: false, code: "no_offer_id", detail: "products.ebay_offer_id is empty" };
    const got = await readLiveOfferWithRetry(deps, id);
    if (!got.live.ok) return { ok: false, code: got.live.code, detail: got.live.detail };
    return { ok: true, value: lever === "ebay_price" ? got.live.priceCents : got.live.bestOffer, offer: got.live };
  }
  const r = await deps.service.from("products").select("id, price, ebay_ad_rate_pct, ebay_price_cents").eq("id", product.id).maybeSingle();
  if (r.error || !r.data) return { ok: false, code: "product_reread_failed", detail: r.error ? errMsg(r.error) : "missing" };
  if (lever === "ebay_ads") {
    const pct = num(r.data.ebay_ad_rate_pct);
    return { ok: true, value: pct !== null && pct > 0 ? pct : 0, offer: null };
  }
  const cents = centsFromUsd(r.data.price);
  return { ok: true, value: cents !== null && cents > 0 ? cents : null, offer: null };
}

// ---------------------------------------------------------------------------
// Profit reads (each channel reads only its own data)
// ---------------------------------------------------------------------------

export type ProfitWindow = { units: number; orders: number; profitPerUnitCents: number | null };

/** eBay: plan 07 window orders (v_ebay_product_recent_sales + v_ebay_order_profit, settled rows). */
// deno-lint-ignore no-explicit-any
export async function ebayProfitWindow(service: any, sku: string, fromMs: number, toMs: number): Promise<ProfitWindow | null> {
  try {
    const from = new Date(fromMs), to = new Date(toMs);
    const orders = (await loadWindowOrders(service, [sku], from, to)).get(sku) ?? [];
    const bl = baselineFromOrders(sku, orders, from, to);
    return { units: bl.baseline_units, orders: bl.baseline_orders, profitPerUnitCents: bl.baseline_profit_per_unit_cents };
  } catch {
    return null; // marked absent in the brief, never guessed
  }
}

export function isSiteSession(id: unknown): boolean {
  const s = str(id);
  return s.startsWith("cs_live_");
}

/**
 * Site: settled profit per unit from v_order_summary_plus (the orders-page profit SOT, plan 47 true profit;
 * profit_cents is null until the label cost is known, so pending orders do not count) joined to
 * line_items_raw. Only orders whose every line is this product count (no proration of multi-line orders).
 */
// deno-lint-ignore no-explicit-any
export async function siteProfitWindow(service: any, code: string, fromMs: number, toMs: number): Promise<ProfitWindow | null> {
  try {
    const so = await service.from("v_order_summary_plus")
      .select("stripe_checkout_session_id, profit_cents, order_date")
      .gte("order_date", isoAt(fromMs)).lte("order_date", isoAt(toMs)).limit(5000);
    if (so.error) return null;
    const orders = (Array.isArray(so.data) ? so.data : []).filter((r: Record<string, unknown>) => isSiteSession(r.stripe_checkout_session_id));
    if (!orders.length) return { units: 0, orders: 0, profitPerUnitCents: null };
    const ids = [...new Set(orders.map((r: Record<string, unknown>) => str(r.stripe_checkout_session_id)))] as string[];
    const lines: Array<Record<string, unknown>> = [];
    for (let i = 0; i < ids.length; i += 200) {
      const li = await service.from("line_items_raw").select("stripe_checkout_session_id, product_id, quantity").in("stripe_checkout_session_id", ids.slice(i, i + 200));
      if (li.error) return null;
      lines.push(...(Array.isArray(li.data) ? li.data : []));
    }
    const bySession = new Map<string, Array<Record<string, unknown>>>();
    for (const l of lines) {
      const k = str(l.stripe_checkout_session_id);
      if (!bySession.has(k)) bySession.set(k, []);
      bySession.get(k)!.push(l);
    }
    let units = 0, settledUnits = 0, profit = 0, n = 0;
    for (const o of orders) {
      const ls = bySession.get(str(o.stripe_checkout_session_id)) ?? [];
      if (!ls.length || !ls.every((l) => str(l.product_id).toUpperCase() === code.toUpperCase())) continue;
      const q = ls.reduce((a, l) => a + Math.max(0, num(l.quantity) ?? 0), 0);
      if (q <= 0) continue;
      units += q;
      n++;
      const p = num(o.profit_cents);
      if (p === null) continue; // label unknown: pending, not settled
      settledUnits += q;
      profit += p;
    }
    return { units, orders: n, profitPerUnitCents: settledUnits > 0 ? Math.round(profit / settledUnits) : null };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Channel briefs (eBay data only for eBay levers; site data only for the site price)
// ---------------------------------------------------------------------------

export type Brief = Record<string, unknown>;

export function buildChannelBrief(i: {
  channel: "ebay" | "site";
  sku: string;
  // deno-lint-ignore no-explicit-any
  product: any;
  live: { priceCents: number | null; adPct?: number | null; bestOffer?: BestOffer | null; qty: number | null };
  profit90: ProfitWindow | null;
  floorCents: number | null;
  landedUsd: number | null;
  score?: Record<string, unknown> | null;
  champion?: { value: unknown; profitPerUnit: number | null; nextChallengeAt: string | null } | null;
  lostValues?: string[];
}): Brief {
  const p = i.profit90;
  const base: Brief = {
    channel: i.channel,
    sku: i.sku,
    product_name: str(i.product?.name),
    live_price_cents: i.live.priceCents,
    live_qty: i.live.qty,
    landed_usd: i.landedUsd,
    hard_floor_cents: i.floorCents,
    trailing_90d: p ? { units: p.units, orders: p.orders, settled_profit_per_unit_usd: p.profitPerUnitCents === null ? null : p.profitPerUnitCents / 100 } : { status: "absent" },
    champion: i.champion ?? null,
    lost_values: (i.lostValues ?? []).slice(0, 20),
    comps: { status: "absent", note: "no comps table (plan 43 not built)" },
    traffic: { status: "absent", note: "no traffic table (plan 44 not built)" },
  };
  if (i.channel === "ebay") {
    base.live_ad_pct = i.live.adPct ?? 0;
    base.live_best_offer = i.live.bestOffer ? valueJson("ebay_best_offer", i.live.bestOffer) : null;
    base.ebay_score = i.score ?? null;
  }
  return base;
}

// ---------------------------------------------------------------------------
// Health note (dedupe price-optimize-fail:<eastern_date>; a failed insert never changes a result)
// ---------------------------------------------------------------------------

export async function writePriceOptimizeHealthNote(
  // deno-lint-ignore no-explicit-any
  service: any,
  info: { reason: string; skus?: string[]; failures?: string[] },
  nowMs: number,
): Promise<{ written: boolean; dedupe_key: string; error: string | null }> {
  const day = easternDateKey(new Date(nowMs));
  const dedupeKey = healthDedupeKey(day);
  const skus = (info.skus ?? []).filter(Boolean).slice(0, 10);
  const failures = (info.failures ?? []).map((f) => clip(f, 160)).slice(0, 10);
  const title = "Price / ads / Best Offer optimizer needs a look";
  const detail = clip("The automatic eBay price, ad rate, Best Offer or site price optimizer hit a problem (" + info.reason + (skus.length ? "; SKUs " + skus.join(", ") : "") + ").", 900);
  const propose = "Check brain_price_offer_trials (status readback_failed / failed, last_error) and the listing on eBay or the site; fix, then let the nightly run retry.";
  try {
    const res = await insertDecision(service, {
      actor: OPTIMIZER_ACTOR,
      lever: "health",
      usage_class: "light",
      status: "proposed",
      platform: "ebay",
      dedupe_key: dedupeKey,
      issue_key: "price-optimize-fail",
      proposal: propose,
      rationale: detail,
      metrics_before: { plan: "brain/54", reason: info.reason, skus, failures },
    });
    const { data, error } = await service
      .from("brain_notifications")
      .upsert({
        dedupe_key: dedupeKey,
        theme: "health",
        severity: "action",
        sku: null,
        title,
        detail,
        propose,
        created_for_date: day,
        decision_id: res.id,
        payload: { item_id: "price-optimize-fail", propose_only: true, plan: "brain/54", reason: info.reason, skus, failures },
      }, { onConflict: "dedupe_key", ignoreDuplicates: true })
      .select("dedupe_key");
    if (error) return { written: false, dedupe_key: dedupeKey, error: errMsg(error) };
    return { written: Array.isArray(data) && data.length > 0, dedupe_key: dedupeKey, error: null };
  } catch (e) {
    return { written: false, dedupe_key: dedupeKey, error: errMsg(e) };
  }
}

// ---------------------------------------------------------------------------
// Gates
// ---------------------------------------------------------------------------

type Gate = { ok: true; cap: Record<string, unknown> } | { ok: false; code: string; reason: string };

/** Away mode: price, ad and site price writes (forward AND restore) wait; Best Offer settings still run. */
// deno-lint-ignore no-explicit-any
export function awayRefusal(state: any, lever: Lever): { code: string; reason: string } | null {
  if (lever === "ebay_best_offer") return null;
  const g = checkAwayGate(state, "price_auto", lever === "ebay_ads" ? "ebay_ads" : lever);
  return g.ok ? null : { code: g.code, reason: g.message };
}

/**
 * Forward-write gate: settings readable, kill switch (acts_enabled), away mode (not Best Offer), the lever flag
 * (act_type_enabled.<lever>_optimize_auto; missing = off, is_test smoke may run while it is false), the lever
 * daily cap (daily_caps.<flag>, counted on brain_act_log act_type = flag) and the nightly cap (non-test forward
 * writes today across all levers, daily_caps.price_offer_optimize_nightly, default 3).
 */
// deno-lint-ignore no-explicit-any
export async function loadForwardGate(service: any, lever: Lever, isTest: boolean, nowMs: number): Promise<Gate> {
  const now = new Date(nowMs);
  const flag = LEVER_FLAG[lever];
  const state = await loadGovernorState(service, now);
  // deno-lint-ignore no-explicit-any
  let gateState: any = state;
  if (isTest && state?.settingsReadable && state.settings && state.settings.act_type_enabled?.[flag] !== true) {
    gateState = { ...state, settings: { ...state.settings, act_type_enabled: { ...state.settings.act_type_enabled, [flag]: true } } };
  }
  let counts: { used: number; globalUsed: number | null } | null = null;
  if (state?.settingsReadable && state.settings) {
    const c = await countActWritesToday(service, flag, easternDayStartIso(now), hasGlobalCap(state));
    if (c.ok) counts = { used: c.used, globalUsed: c.globalUsed };
  }
  const g = checkActGate(gateState, flag, counts);
  const active = await countActiveEbayListings(service);
  if (active === null) return { ok: false, code: "catalog_count_unavailable", reason: "Could not count active eBay listings, so the write is refused." };
  const leverCap = applyScaledDailyCap(g, state.settings?.daily_caps?.[flag], moneyLeverDailyCap(active), counts?.used ?? null);
  if (!leverCap.ok) return { ok: false, code: leverCap.code, reason: leverCap.reason };
  const away = awayRefusal(state, lever);
  if (away) return { ok: false, ...away };
  const nightlyCap = liveOptimizerCap(state.settings?.daily_caps?.[NIGHTLY_CAP_KEY], moneyNightlyCap(active));
  let nightlyUsed = 0;
  if (!isTest) {
    const r = await service.from(TRIALS_TABLE).select("id, status, is_test, kind, written_at")
      .eq("kind", "forward").eq("is_test", false).gte("written_at", easternDayStartIso(now)).limit(200);
    if (r.error) return { ok: false, code: "trials_unavailable", reason: "Could not count tonight's writes (" + errMsg(r.error) + "), so the write is refused." };
    nightlyUsed = (Array.isArray(r.data) ? r.data : []).filter((t: Record<string, unknown>) => WRITTEN_STATUSES.includes(str(t.status))).length;
    if (nightlyUsed >= nightlyCap) return { ok: false, code: "nightly_cap_reached", reason: "Nightly write cap reached (" + nightlyUsed + "/" + nightlyCap + ")." };
  }
  return {
    ok: true,
    cap: { lever_used: leverCap.used, lever_limit: leverCap.limit, lever_default: moneyLeverDailyCap(active), remaining: leverCap.remaining, nightly_used: nightlyUsed, nightly_limit: nightlyCap, active_listings: active, flag_bypassed_for_test: gateState !== state },
  };
}

/** Restores protect profit: kill switch + away mode only (no flag, cap or nightly limit). Best Offer restores ignore away. */
// deno-lint-ignore no-explicit-any
export async function loadRestoreGate(service: any, lever: Lever, nowMs: number): Promise<{ ok: true } | { ok: false; code: string; reason: string }> {
  const state = await loadGovernorState(service, new Date(nowMs));
  if (!state?.settingsReadable || !state.settings) return { ok: false, code: "settings_unavailable", reason: "Brain settings are unreadable, so the restore is refused." };
  if (state.settings.acts_enabled !== true) return { ok: false, code: "kill_switch_off", reason: "The Brain kill switch is off (acts_enabled = false)." };
  const away = awayRefusal(state, lever);
  if (away) return { ok: false, ...away };
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Protected coin campaigns / promotions (read only; unreadable = refuse)
// ---------------------------------------------------------------------------

// deno-lint-ignore no-explicit-any
// Campaigns 4743005716017, 4742943564017 and 4813202156017 never existed on eBay; ignore them if still stored.
const NONEXISTENT_CAMPAIGN_IDS = new Set(["4743005716017", "4742943564017", "4813202156017"]);

// deno-lint-ignore no-explicit-any
export async function loadProtectedIds(service: any): Promise<{ campaignIds: string[]; promotionIds: string[] }> {
  const campaignIds = new Set<string>(PROTECTED_CAMPAIGN_IDS);
  const promotionIds = new Set<string>(PROTECTED_PROMOTION_IDS.map(normalizePromotionId));
  try {
    const r = await service.from(CONFIG_TABLE).select("protected_campaign_ids, protected_promotion_ids").eq("id", 1).maybeSingle();
    for (const id of Array.isArray(r.data?.protected_campaign_ids) ? r.data.protected_campaign_ids : []) if (str(id)) campaignIds.add(str(id));
    for (const id of Array.isArray(r.data?.protected_promotion_ids) ? r.data.protected_promotion_ids : []) if (str(id)) promotionIds.add(normalizePromotionId(id));
  } catch {
    // config missing: the built-in protected ids still apply (never fewer)
  }
  for (const id of NONEXISTENT_CAMPAIGN_IDS) campaignIds.delete(id);
  promotionIds.delete("");
  return { campaignIds: [...campaignIds], promotionIds: [...promotionIds] };
}

/** True / false, or null when the protected set could not be read (caller refuses). */
// deno-lint-ignore no-explicit-any
export async function isProtectedListing(deps: PriceAutoDeps, product: any): Promise<{ known: true; protectedHit: boolean } | { known: false; detail: string }> {
  if (isProtectedCoinListing(product?.ebay_listing_id, product?.code, product?.ebay_sku, product?.ebay_item_group_key)) {
    return { known: true, protectedHit: true };
  }
  if (!deps.readProtected) return { known: false, detail: "no protected-promo reader" };
  const ids = await loadProtectedIds(deps.service);
  let r: ProtectedRead;
  try {
    r = await deps.readProtected(ids.campaignIds, ids.promotionIds);
  } catch (e) {
    return { known: false, detail: errMsg(e) };
  }
  if (!r.ok) return { known: false, detail: r.error };
  const listing = str(product?.ebay_listing_id);
  const refs = new Set(r.inventoryRefs.map((x) => str(x).toUpperCase()));
  const hit = (!!listing && r.listingIds.map(str).includes(listing))
    || [product?.ebay_sku, product?.code, product?.ebay_item_group_key].some((x) => !!str(x) && refs.has(str(x).toUpperCase()));
  return { known: true, protectedHit: hit };
}

// ---------------------------------------------------------------------------
// DB readers + trial helpers
// ---------------------------------------------------------------------------

const PRODUCT_COLUMNS =
  "id, code, name, ebay_sku, ebay_offer_id, ebay_listing_id, ebay_status, ebay_price_cents, ebay_ad_rate_pct, ebay_do_not_list, ebay_item_group_key, site_only_backorder, unit_cost, weight_g, price, is_active";

/** Conservative landed CPI + label for one product. Missing either side returns nulls (floor refuses). */
export async function loadConservativeFloor(
  // deno-lint-ignore no-explicit-any
  service: any,
  product: { id?: unknown; code?: unknown; ebay_sku?: unknown; ebay_listing_id?: unknown; unit_cost?: unknown; weight_g?: unknown },
): Promise<{ landedUsd: number | null; labelUsd: number | null; standardEnvelope?: boolean; envelopePaidUsd?: number | null }> {
  const productId = str(product.id);
  let variantRows: Array<Record<string, unknown>> = [];
  if (productId) {
    const variants = await service.from("product_variants").select("is_active, unit_cost_override_cents, weight_g_override").eq("product_id", productId);
    if (variants.error) return { landedUsd: null, labelUsd: null };
    variantRows = Array.isArray(variants.data) ? variants.data : [];
  }
  const landedUsd = conservativeLandedUsd(product, variantRows);
  const skuKeys = [...new Set([str(product.code), str(product.ebay_sku)].filter(Boolean))];
  const se = await loadEnvelopePolicyCache(service);
  const ship = { standardEnvelope: isEnvelopeListing(se, product), envelopePaidUsd: se.envelopePaidUsd };
  const tag = { standardEnvelope: ship.standardEnvelope, envelopePaidUsd: ship.envelopePaidUsd };
  if (!skuKeys.length) return { landedUsd, labelUsd: conservativeLabelUsd(num(product.weight_g), null, null, ship), ...tag };
  const paid = await loadPaidLabelBySku(service, skuKeys);
  if (paid.error) return { landedUsd, labelUsd: null, ...tag };
  const hit = paidLabelForSku(paid.bySku, product.code, product.ebay_sku);
  return { landedUsd, labelUsd: conservativeLabelUsd(num(product.weight_g), hit.avgUsd, hit.lastUsd, ship), ...tag };
}
const TRIAL_COLUMNS =
  "id, product_id, sku, channel, lever, kind, role, status, is_test, before_value, after_value, after_fingerprint, written_at, dedupe_key, experiment_id, act_log_id, champion_id, attempt_count, ebay_offer_id, profit_per_unit_before, created_at";

// deno-lint-ignore no-explicit-any
async function loadTrials(service: any, productId: string): Promise<{ rows: any[]; error: string | null }> {
  const r = await service.from(TRIALS_TABLE).select(TRIAL_COLUMNS).eq("product_id", productId).order("created_at", { ascending: false }).limit(300);
  if (r.error) return { rows: [], error: errMsg(r.error) };
  return { rows: Array.isArray(r.data) ? r.data : [], error: null };
}

// deno-lint-ignore no-explicit-any
async function upsertTrial(service: any, row: Record<string, unknown>): Promise<{ id: string | null; existing: any; error: string | null }> {
  const up = await service.from(TRIALS_TABLE).upsert(row, { onConflict: "dedupe_key", ignoreDuplicates: true }).select("id");
  if (up.error) return { id: null, existing: null, error: errMsg(up.error) };
  const rows = Array.isArray(up.data) ? up.data : [];
  if (rows.length) return { id: rows[0].id, existing: null, error: null };
  const ex = await service.from(TRIALS_TABLE).select("id, status, attempt_count, after_value, written_at").eq("dedupe_key", row.dedupe_key).maybeSingle();
  if (ex.error || !ex.data) return { id: null, existing: null, error: ex.error ? errMsg(ex.error) : "trial missing after upsert" };
  return { id: ex.data.id, existing: ex.data, error: null };
}

// deno-lint-ignore no-explicit-any
async function patchTrial(service: any, id: string, patch: Record<string, unknown>, errors: string[]): Promise<void> {
  const { error } = await service.from(TRIALS_TABLE).update(patch).eq("id", id);
  if (error) errors.push("trial_update_failed: " + errMsg(error));
}

/** Typed trial columns from a value pair (cents, ad rate, Best Offer cents). */
function typedColumns(lever: Lever, before: LeverValue | null, after: LeverValue | null, livePriceCents: number | null): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (lever === "ebay_price" || lever === "site_price") {
    out.price_before_cents = before as number | null;
    out.price_after_cents = after as number | null;
  } else if (lever === "ebay_ads") {
    out.ad_rate_before_pct = before as number | null;
    out.ad_rate_after_pct = after as number | null;
    out.price_before_cents = livePriceCents;
  } else {
    const a = after as BestOffer | null;
    out.price_before_cents = livePriceCents;
    out.bo_enabled_after = a ? a.enabled : null;
    out.bo_auto_accept_cents = a ? a.autoAcceptCents : null;
    out.bo_auto_decline_cents = a ? a.autoDeclineCents : null;
  }
  return out;
}

// ---------------------------------------------------------------------------
// eBay calls (one lever; variations; retries that re-read the live value first)
// ---------------------------------------------------------------------------

/** One call body per lever (plan 16 shapes). Ads are listing-level; price / Best Offer go per variant offer. */
export function buildLeverCall(lever: Lever, v: LeverValue, product: Record<string, unknown>): PriceWriteCall | null {
  const code = str(product.code) || null;
  const listingId = str(product.ebay_listing_id) || null;
  const offerId = str(product.ebay_offer_id) || null;
  if (lever === "ebay_ads") {
    if (!listingId) return null;
    const body: Record<string, unknown> = { listingId };
    if (code) body.productCode = code;
    const pct = v as number;
    if (!validAdWrite(pct === 0 ? "remove_listing_ad" : "set_listing_ad", pct)) return null;
    return pct === 0 ? { fn: ADS_FN, action: "remove_listing_ad", body } : { fn: ADS_FN, action: "set_listing_ad", body: { ...body, bidPercentage: pct } };
  }
  if (lever === "ebay_price") {
    if (!offerId) return null;
    const body: Record<string, unknown> = { offerId, priceCents: v as number };
    if (code) body.sku = code;
    if (listingId) body.listingId = listingId;
    return { fn: LISTING_FN, action: "update_offer", body };
  }
  if (lever === "ebay_best_offer") {
    if (!offerId) return null;
    const b = v as BestOffer;
    const terms = bestOfferTermsBody({ enabled: b.enabled, autoAcceptCents: b.autoAcceptCents, autoDeclineCents: b.autoDeclineCents });
    if (!terms) return null;
    const body: Record<string, unknown> = { offerId, bestOfferTerms: terms };
    if (code) body.sku = code;
    if (listingId) body.listingId = listingId;
    return { fn: LISTING_FN, action: "update_offer", body };
  }
  return null; // site price is a DB write, never an eBay call
}

export type VariantPlan =
  | { ok: true; variants: PriceVariantOffer[] | null; fanOut: "all" | "picked" | "single" | "listing" }
  | { ok: false; code: string; detail: string };

/**
 * Variation handling: ads are listing-level. Price / Best Offer: same live price on every variant offer -> apply
 * to each; differing prices -> only the picked (stored) offer; unresolvable -> skip.
 */
// deno-lint-ignore no-explicit-any
export async function planVariants(deps: PriceAutoDeps, lever: Lever, product: any): Promise<VariantPlan> {
  if (lever === "ebay_ads" || lever === "site_price") return { ok: true, variants: null, fanOut: "listing" };
  // Plan 54 fix (2026-12-14): eBay does not allow Best Offer on multi-variation listings (error 25737). Skip variant listings cleanly.
  if (lever === "ebay_best_offer" && str(product?.ebay_item_group_key)) return { ok: false, code: "best_offer_unsupported_variation", detail: "multi-variation listing (Inventory Item Group " + str(product.ebay_item_group_key) + "): eBay does not support Best Offer" };
  const listingId = str(product?.ebay_listing_id) || null;
  let rows: unknown[] | null = [];
  let cacheError: unknown = null;
  if (listingId) {
    const r = await deps.service.from("ebay_listing_inventory_cache")
      .select("ebay_item_id, ebay_sku, listing_status, raw_payload_json")
      .eq("product_id", product.id).eq("ebay_item_id", listingId).limit(100);
    rows = Array.isArray(r.data) ? r.data : null;
    cacheError = r.error ?? null;
  }
  const res = resolvePriceVariants({ productOfferId: product?.ebay_offer_id, listingId, ebaySku: product?.ebay_sku, cacheRows: rows, cacheError });
  if (!res.ok) return { ok: false, code: "variation_unresolved", detail: res.code + (res.detail ? ": " + res.detail : "") };
  if (res.variants.length <= 1) return { ok: true, variants: res.variants, fanOut: "single" };
  if (lever === "ebay_best_offer") return { ok: false, code: "best_offer_unsupported_variation", detail: "multi-variation listing (" + res.variants.length + " variant offers): eBay does not support Best Offer" };
  const prices: Array<number | null> = [];
  for (const v of res.variants) {
    const got = await readLiveOfferWithRetry(deps, v.offerId);
    if (!got.live.ok) return { ok: false, code: "variation_unresolved", detail: "variant " + v.sku + " live read: " + got.live.code };
    prices.push(got.live.priceCents);
  }
  if (prices.some((p) => p === null)) return { ok: false, code: "variation_unresolved", detail: "a variant has no live price" };
  if (prices.every((p) => p === prices[0])) return { ok: true, variants: res.variants, fanOut: "all" };
  const picked = res.variants.filter((v) => v.offerId === str(product.ebay_offer_id));
  if (picked.length !== 1) return { ok: false, code: "variation_unresolved", detail: "picked offer not among variants" };
  return { ok: true, variants: picked, fanOut: "picked" };
}

/**
 * Variation groups store one child offer on the product. That child can be OUT_OF_STOCK
 * while other colors on the same listing are still live. Eligibility uses the listing:
 * active if any variant offer is live, qty is the sum of variant offer quantities.
 * Single-offer listings return null and keep the stored-offer read.
 */
// deno-lint-ignore no-explicit-any
export async function readGroupListingLive(deps: PriceAutoDeps, product: any): Promise<
  | null
  | { ok: true; active: boolean; qty: number }
  | { ok: false; code: string; detail: string }
> {
  const listingId = str(product?.ebay_listing_id) || null;
  if (!str(product?.ebay_item_group_key) || !listingId) return null;
  const r = await deps.service.from("ebay_listing_inventory_cache")
    .select("ebay_item_id, ebay_sku, listing_status, raw_payload_json")
    .eq("product_id", product.id).eq("ebay_item_id", listingId).limit(100);
  const res = resolvePriceVariants({
    productOfferId: product?.ebay_offer_id,
    listingId,
    ebaySku: product?.ebay_sku,
    cacheRows: Array.isArray(r.data) ? r.data : null,
    cacheError: r.error ?? null,
  });
  if (!res.ok) return { ok: false, code: "variation_unresolved", detail: res.code + (res.detail ? ": " + res.detail : "") };
  if (res.variants.length <= 1) return null;
  let active = false;
  let qty = 0;
  for (const v of res.variants) {
    const got = await readLiveOfferWithRetry(deps, v.offerId);
    if (!got.live.ok) return { ok: false, code: "live_read_failed", detail: "variant " + v.sku + " live read: " + got.live.code + " " + got.live.detail };
    if (got.live.active) active = true;
    if (got.live.qty != null) qty += Math.max(0, got.live.qty);
  }
  return { ok: true, active, qty };
}

/**
 * ONE call with 429/5xx retries (up to 2 more, core backoff). Before every retry the live value is re-read: when it
 * already shows the target the call is treated as done (no second write).
 */
export async function writeCallWithRetry(
  deps: PriceAutoDeps,
  lever: Lever,
  call: PriceWriteCall,
  target: LeverValue,
  // deno-lint-ignore no-explicit-any
  product: any,
): Promise<{ res: PriceWriteResult; attempts: number; alreadyLive: boolean }> {
  const sleep = deps.sleep ?? defaultSleep;
  let attempt = 0;
  for (;;) {
    const res = await deps.callPriceWrite(call);
    const data = (res.data && typeof res.data === "object" ? res.data : {}) as Record<string, unknown>;
    const ok = !res.threw && res.httpStatus >= 200 && res.httpStatus < 300 && data.success === true;
    if (ok) return { res, attempts: attempt + 1, alreadyLive: false };
    const delay = retryDelayMs(attempt + 1, res.httpStatus);
    if (delay === null) return { res, attempts: attempt + 1, alreadyLive: false };
    await sleep(delay);
    attempt++;
    const offerId = str(call.body.offerId) || null;
    const re = await readLeverValue(deps, lever, product, offerId);
    if (re.ok && sameValue(lever, re.value, target)) {
      return { res: { httpStatus: 200, data: { success: true, already_live: true }, threw: null }, attempts: attempt, alreadyLive: true };
    }
  }
}

export type WriteOutcome = { wrote: boolean; error: string | null; note: string | null; attempts: number; alreadyLive: boolean; calls: number };

/** Write one lever value (all planned variant offers; earlier variants rolled back if a later one fails). */
// deno-lint-ignore no-explicit-any
export async function writeLever(deps: PriceAutoDeps, lever: Lever, product: any, target: LeverValue, before: LeverValue, variants: PriceVariantOffer[] | null, expectedSitePrice: number | null): Promise<WriteOutcome> {
  if (!channelSeparated(lever, channelPatch(lever, target))) return { wrote: false, error: "channel_separation_violation", note: null, attempts: 0, alreadyLive: false, calls: 0 };
  if (lever === "site_price") {
    // Site price: one guarded DB write of products.price (optimistic: only while the live price is still the one we read). Never ebay_price_cents.
    const patch = channelPatch(lever, target);
    let q = deps.service.from("products").update(patch).eq("id", product.id);
    if (expectedSitePrice !== null) q = q.eq("price", expectedSitePrice / 100);
    const r = await q.select("id, price");
    if (r.error) return { wrote: false, error: "site_price_write_failed: " + errMsg(r.error), note: null, attempts: 1, alreadyLive: false, calls: 1 };
    const rows = Array.isArray(r.data) ? r.data : [];
    if (!rows.length) return { wrote: false, error: "site_price_changed_elsewhere", note: null, attempts: 1, alreadyLive: false, calls: 1 };
    return { wrote: true, error: null, note: null, attempts: 1, alreadyLive: false, calls: 1 };
  }
  const base = buildLeverCall(lever, target, product);
  if (!base) return { wrote: false, error: "call_build_failed", note: null, attempts: 0, alreadyLive: false, calls: 0 };
  const dl = DRAFT_LEVER[lever];
  const code = str(product.code) || null;
  const calls = variants && variants.length ? fanOutOfferCall(base, variants, code) : [base];
  const side = lever === "ebay_price" ? { priceCents: before as number } : lever === "ebay_best_offer" ? { bestOffer: before as BestOffer } : {};
  const rollback = rollbackOfferCalls(calls, dl, side);
  let attempts = 0;
  let alreadyLive = false;
  const done: number[] = [];
  const notes: string[] = [];
  for (let k = 0; k < calls.length; k++) {
    const w = await writeCallWithRetry(deps, lever, calls[k], target, product);
    attempts += w.attempts;
    alreadyLive = alreadyLive || w.alreadyLive;
    const out = priceWriteOutcome(calls[k], dl, w.res);
    if (out.wrote) {
      done.push(k);
      if (out.note) notes.push(out.note);
      continue;
    }
    const rolled: string[] = [];
    for (const j of [...done].reverse()) {
      const rb = rollback[j];
      const rr = rb ? priceWriteOutcome(rb, dl, await deps.callPriceWrite(rb)) : { wrote: false };
      rolled.push(String(calls[j].body.expectedSku ?? calls[j].body.offerId ?? "?") + (rr.wrote ? ":ok" : ":FAILED"));
    }
    const err = (calls.length > 1 ? "variant " + String(calls[k].body.expectedSku ?? "?") + ": " : "") + (out.error ?? "unknown") + (rolled.length ? "; rollback " + rolled.join(", ") : "");
    return { wrote: false, error: clip(err, 500), note: null, attempts, alreadyLive, calls: calls.length };
  }
  if (calls.length > 1) notes.unshift("updated " + calls.length + " variant offers");
  return { wrote: true, error: null, note: notes.length ? notes.join("; ") : null, attempts, alreadyLive, calls: calls.length };
}

// ---------------------------------------------------------------------------
// Target (core rules, or an explicit target that must pass the same rules)
// ---------------------------------------------------------------------------

export type TargetPlan = { ok: true; value: LeverValue; reason: string; floorCents: number | null } | { ok: false; code: string; reason: string };

export function explicitTarget(lever: Lever, b: Record<string, unknown>): LeverValue | null | "invalid" {
  if (lever === "ebay_price" || lever === "site_price") {
    if (b.price_cents === undefined || b.price_cents === null || b.price_cents === "") return null;
    const n = num(b.price_cents);
    return n !== null && Number.isInteger(n) && n > 0 ? n : "invalid";
  }
  if (lever === "ebay_ads") {
    if (b.ad_pct === undefined || b.ad_pct === null || b.ad_pct === "") return null;
    const n = num(b.ad_pct);
    return n !== null && n >= 0 ? Math.round(n * 100) / 100 : "invalid";
  }
  if (b.best_offer === undefined || b.best_offer === null) return null;
  return readBestOffer(b.best_offer) ?? "invalid";
}

/** Validate a target value for a lever against the hard floor, the move cap, the ad rules and the Best Offer terms. */
export function validateTarget(i: {
  lever: Lever;
  value: LeverValue;
  live: LeverValue | null;
  livePriceCents: number | null;
  liveAdPct: number;
  floor: Omit<FloorArgs, "channel" | "adPct">;
  exposureSumPct?: number | null;
  exposureBaselinePct?: number | null;
}): TargetPlan {
  const { lever, value } = i;
  if (i.live === null) return { ok: false, code: "live_value_unknown", reason: "The live value could not be read." };
  if (sameValue(lever, value, i.live)) return { ok: false, code: "no_change", reason: "The target equals the live value." };
  if (lever === "ebay_price" || lever === "site_price") {
    const cur = i.live as number;
    const next = value as number;
    if (Math.abs(next - cur) > maxMoveCents(cur)) return { ok: false, code: "move_cap", reason: "A price move may be at most 10% of the current price." };
    const fl = checkFloor(next, { ...i.floor, channel: LEVER_CHANNEL[lever], adPct: lever === "ebay_price" ? i.liveAdPct : 0 });
    if (!fl.ok) {
      // Plan 65: one 10% raise may still sit under the floor. Later nights continue toward it. Lowers stay refused.
      const liveFloor = checkFloor(cur, { ...i.floor, channel: LEVER_CHANNEL[lever], adPct: lever === "ebay_price" ? i.liveAdPct : 0 });
      const cappedRaise = next > cur && liveFloor.ok === false && liveFloor.reason === "below_floor" && fl.reason === "below_floor";
      if (!cappedRaise) return { ok: false, code: fl.reason === "below_floor" ? "below_floor" : "floor_refused:" + fl.reason, reason: "The price must clear the hard floor (landed + fees + ad + label + minimum margin)." };
    }
    return { ok: true, value: next, reason: next > cur ? "raise" : "lower", floorCents: fl.floorCents };
  }
  if (lever === "ebay_ads") {
    const cur = i.live as number;
    const next = value as number;
    const route = next === 0 ? "remove_listing_ad" : "set_listing_ad";
    if (!validAdWrite(route, next) || (next > 0 && next < AD_MIN_PCT)) return { ok: false, code: "ad_rate_invalid", reason: "An ad rate is 0 (remove) or 2..10; never a 0 bid." };
    if (i.livePriceCents === null) return { ok: false, code: "live_price_unknown", reason: "The live price is needed for the ad floor." };
    if (next > cur) {
      if (next > AD_MAX_PCT) return { ok: false, code: "ad_above_max", reason: "Raises never go above 10%." };
      if (next - cur > AD_RAISE_STEP_PCT + 1e-9) return { ok: false, code: "ad_raise_step", reason: "Raises are at most +2 points." };
      const capPct = exposureCapPct(i.exposureBaselinePct ?? null);
      if (capPct === null) return { ok: false, code: "no_exposure_baseline", reason: "No ad-exposure baseline is recorded, so raises are refused." };
      if (!(num(i.exposureSumPct) !== null) || (i.exposureSumPct as number) + (next - cur) > capPct) return { ok: false, code: "exposure_cap", reason: "Total ad exposure would rise above the baseline + 10%." };
    }
    const fl = checkFloor(i.livePriceCents, { ...i.floor, channel: "ebay", adPct: next });
    if (fl.floorCents === null) return { ok: false, code: "floor_refused:" + fl.reason, reason: "The floor could not be computed (missing landed cost or label)." };
    if (next > cur && !fl.ok) return { ok: false, code: "floor_at_new_rate", reason: "The price would fall below the floor at the new ad rate." };
    return { ok: true, value: next, reason: next > cur ? "raise" : next === 0 ? "lower_to_off" : "lower", floorCents: fl.floorCents };
  }
  // Best Offer settings
  const b = value as BestOffer;
  if (i.livePriceCents === null) return { ok: false, code: "live_price_unknown", reason: "The live price is needed for Best Offer terms." };
  const floorCents = hardFloorCents({ ...i.floor, channel: "ebay", adPct: i.liveAdPct });
  if (floorCents === null) return { ok: false, code: "floor_refused", reason: "The floor could not be computed (missing landed cost or label)." };
  if (!b.enabled) return { ok: false, code: "best_offer_off_not_auto", reason: "The optimizer only sets offers on with auto-accept / auto-decline at or above the floor." };
  if (b.autoAcceptCents === null || b.autoDeclineCents === null) return { ok: false, code: "best_offer_terms_incomplete", reason: "Auto-accept and auto-decline are both required." };
  if (!offerTermsValid(b, i.livePriceCents, floorCents)) return { ok: false, code: "best_offer_terms_invalid", reason: "Auto-accept must sit at/above the floor and below list; auto-decline at/above the floor and below auto-accept." };
  return { ok: true, value: b, reason: "best_offer_terms", floorCents };
}

// ---------------------------------------------------------------------------
// Action: write (one forward lever write)
// ---------------------------------------------------------------------------

function refusal(code: string, reason: string, extra: Record<string, unknown> = {}): AutoResult {
  return { status: 200, body: { ok: false, mode: PRICE_AUTO_APPLY_MODE, error: code, reason, written: false, ...extra } };
}

/**
 * Plan 72 phase 7 reader (read-only). Returns null unless winner_ad_enabled or ad_taper_enabled is true.
 * Winner input: the listing's v_brain_growth_winners row (proven converters) + planAdBoost inputs.
 */
async function loadGrowthAdsInputs(
  // deno-lint-ignore no-explicit-any
  service: any,
  // deno-lint-ignore no-explicit-any
  product: any,
  sku: string,
  floorBase: Omit<FloorArgs, "channel" | "adPct">,
  ex: { exposureSumPct: number | null; exposureBaselinePct: number | null; nowMs: number },
): Promise<{ cfg: ReturnType<typeof adsGrowthConfigFrom>; winner: WinnerGateInput | null; taperRows: TaperProposalRow[] } | null> {
  try {
    const c = await service.from("brain_growth_config").select("*").eq("id", 1).maybeSingle();
    if (c.error || !c.data) return null;
    const cfg = adsGrowthConfigFrom(c.data);
    if (cfg.winner_ad_enabled !== true && cfg.ad_taper_enabled !== true) return null;
    const listingId = str(product.ebay_listing_id);
    let winner: WinnerGateInput | null = null;
    if (cfg.winner_ad_enabled === true && listingId) {
      const w = await service.from("v_brain_growth_winners").select("*").eq("ebay_listing_id", listingId).limit(1);
      const row = !w.error && Array.isArray(w.data) && w.data.length ? w.data[0] : null;
      const poc = await service.from(CONFIG_TABLE).select("protected_campaign_ids").eq("id", 1).maybeSingle();
      const protIds = !poc.error && Array.isArray(poc.data?.protected_campaign_ids) ? poc.data.protected_campaign_ids.map(String) : [];
      winner = {
        winnerRow: row,
        listing: {
          sku, listing_id: listingId,
          ebay_do_not_list: product.ebay_do_not_list === true ? true : product.ebay_do_not_list === false ? false : null,
          backorder: product.site_only_backorder === true,
          ctr_usable: row ? true : false,
          smoothed_search_ctr: row ? num(row.smoothed_search_ctr) : null,
          p75_search_ctr: row ? num(row.p75_search_ctr) : null,
          sales_30d: row ? num(row.sales_30d) : null,
          qty_available: row ? num(row.qty_available) : null,
          units_in_window: row ? num(row.sales_30d) : null,
          organic_rank: row ? num(row.organic_rank) : null,
          rank_observed_on: row && row.organic_rank_date ? str(row.organic_rank_date) : null,
          price_cents: num(product.ebay_price_cents),
          floor: floorBase,
          campaign_id: row && row.ebay_ad_id ? str(row.ebay_ad_id) : null,
          demand_tier: row && row.demand_tier ? str(row.demand_tier) : null,
        },
        exposure: { exposureSumPct: ex.exposureSumPct, exposureBaselinePct: ex.exposureBaselinePct, protectedCampaignIds: protIds, now: new Date(ex.nowMs).toISOString().slice(0, 10) },
      };
    }
    let taperRows: TaperProposalRow[] = [];
    if (cfg.ad_taper_enabled === true && listingId) {
      const t = await service.from("brain_growth_proposals").select("kind, status, decided_by, dry_run, ebay_listing_id, payload").eq("kind", "ad_taper").eq("ebay_listing_id", listingId).in("status", ["proposed", "queued"]).limit(10);
      taperRows = !t.error && Array.isArray(t.data) ? t.data : [];
    }
    return { cfg, winner, taperRows };
  } catch {
    return null;
  }
}

export async function runPriceAutoWrite(deps: PriceAutoDeps, b: Record<string, unknown>): Promise<AutoResult> {
  const service = deps.service;
  const nowMs = (deps.now ?? Date.now)();
  const productId = str(b.product_id);
  const isTest = b.is_test === true;
  const dryRun = b.dry_run === true;
  const base: Record<string, unknown> = { action: "write", product_id: productId, is_test: isTest, dry_run: dryRun };
  if (!UUID_RE.test(productId)) return { status: 400, body: { ok: false, mode: PRICE_AUTO_APPLY_MODE, error: "invalid_product_id", reason: "product_id must be a products uuid.", written: false, ...base } };
  const leverReq = b.lever === undefined || b.lever === null || b.lever === "" ? null : str(b.lever);
  if (leverReq !== null && !isLever(leverReq)) {
    return { status: 400, body: { ok: false, mode: PRICE_AUTO_APPLY_MODE, error: "lever_not_allowed", reason: "lever must be ebay_price, ebay_ads, ebay_best_offer or site_price (Amazon stays off).", written: false, ...base } };
  }

  // 1) Product + do-not-list (fail closed) + backorder.
  const pr = await service.from("products").select(PRODUCT_COLUMNS).eq("id", productId).maybeSingle();
  if (pr.error || !pr.data) return refusal("product_lookup_failed", "Could not read the product, so nothing was changed.", { ...base, detail: pr.error ? errMsg(pr.error) : "missing" });
  const product = pr.data;
  const code = str(product.code);
  const ebaySku = str(product.ebay_sku);
  base.sku = code || ebaySku;
  const channelReq: "ebay" | "site" = leverReq ? LEVER_CHANNEL[leverReq as Lever] : (str(b.channel) === "site" ? "site" : "ebay");
  base.channel = channelReq;
  if (product.site_only_backorder !== false) return refusal("backorder", "Site-only backorder SKUs (or an unreadable flag) are never changed by the optimizer.", base);
  if (channelReq === "ebay") {
    const guard = await loadListingGuardRow(service, productId);
    const dnl = checkDoNotList(guard);
    if (!dnl.ok) return refusal("do_not_list", "This SKU is on the eBay do-not-list or its flag could not be read; nothing was changed.", { ...base, detail: dnl.reason });
  }

  // 2) Context reads (each fails closed).
  const expSkus = [...new Set([code, ebaySku].filter(Boolean))];
  const open = await service.from("brain_experiments").select("id, sku, lever, status").in("sku", expSkus).in("status", ["proposed", "active"]).eq("is_test", false).limit(5);
  if (open.error) return refusal("experiments_unreadable", "Could not check open experiments.", { ...base, detail: errMsg(open.error) });
  const textTrials = await service.from("brain_listing_text_trials").select("id, written_at, kind, is_test")
    .eq("product_id", productId).eq("kind", "forward").eq("is_test", false).gte("written_at", isoAt(nowMs - TEXT_CHANGE_SKIP_DAYS * DAY_MS)).limit(5);
  if (textTrials.error) return refusal("text_trials_unreadable", "Could not check recent text changes (plan 49).", { ...base, detail: errMsg(textTrials.error) });
  const lastText = (Array.isArray(textTrials.data) ? textTrials.data : []).map((t: Record<string, unknown>) => str(t.written_at)).filter(Boolean).sort().pop() ?? null;
  const trials = await loadTrials(service, productId);
  if (trials.error) return refusal("trials_unavailable", "Could not read brain_price_offer_trials (migration 20270239 applied?).", { ...base, detail: trials.error });
  const champs = await service.from(CHAMPIONS_TABLE).select("id, lever, champion_value, champion_fingerprint, profit_per_unit, next_challenge_at, challenges_lost").eq("product_id", productId);
  if (champs.error) return refusal("champions_unavailable", "Could not read brain_price_offer_champions.", { ...base, detail: errMsg(champs.error) });
  const manual = await service.from("brain_act_log").select("lever, created_at, status")
    .eq("act_type", MANUAL_PRICE_ACT_TYPE).eq("product_id", productId).eq("status", "applied").gte("created_at", isoAt(nowMs - LEVER_CHURN_DAYS * DAY_MS)).limit(50);
  if (manual.error) return refusal("act_log_unreadable", "Could not check recent manual price acts.", { ...base, detail: errMsg(manual.error) });

  const realTrials = trials.rows.filter((t) => t.is_test !== true);
  const lastLeverChangeAt: Partial<Record<Lever, string | null>> = {};
  for (const l of LEVERS) {
    const times = realTrials.filter((t) => t.lever === l && t.kind === "forward" && t.written_at && WRITTEN_STATUSES.includes(str(t.status))).map((t) => str(t.written_at));
    for (const m of Array.isArray(manual.data) ? manual.data : []) {
      const ml = str(m.lever) === "best_offer" ? "ebay_best_offer" : str(m.lever);
      if (ml === l && str(m.created_at)) times.push(str(m.created_at));
    }
    lastLeverChangeAt[l] = times.sort().pop() ?? null;
  }

  // 3) Live state of the channel (eBay offer GET; site price + site stock).
  let offer: LiveOffer | null = null;
  let sellable = 0;
  let siteStock = 0;
  let listingActive = str(product.ebay_status) === "active";
  if (channelReq === "ebay") {
    if (!str(product.ebay_offer_id) && !str(product.ebay_listing_id)) return refusal("no_listing", "No active eBay listing or offer id.", base);
    if (str(product.ebay_offer_id)) {
      const got = await readLiveOfferWithRetry(deps, str(product.ebay_offer_id));
      if (!got.live.ok) return refusal("live_read_failed", "Could not read the live eBay offer, so nothing was changed.", { ...base, detail: got.live.code + " " + got.live.detail });
      offer = got.live;
    }
    const stock = await loadSellableByProductId(service, [productId]).catch((e: unknown) => ({ error: errMsg(e) }));
    if (!(stock instanceof Map)) return refusal("stock_unreadable", "Could not read sellable stock.", { ...base, detail: (stock as { error: string }).error });
    let offerQty = offer?.qty ?? Number.POSITIVE_INFINITY;
    listingActive = (offer ? offer.active : str(product.ebay_status) === "active") && str(product.ebay_status) === "active";
    const groupLive = await readGroupListingLive(deps, product);
    if (groupLive && !groupLive.ok) return refusal(groupLive.code, "Could not read the live variation offers, so nothing was changed.", { ...base, detail: groupLive.detail });
    if (groupLive && groupLive.ok) {
      offerQty = groupLive.qty;
      listingActive = groupLive.active && str(product.ebay_status) === "active";
      (base as Record<string, unknown>).group_live = { active: groupLive.active, qty: groupLive.qty };
    }
    sellable = Math.min(stock.get(productId) ?? 0, offerQty);
  } else {
    const vr = await service.from("product_variants").select("stock, is_active").eq("product_id", productId);
    if (vr.error) return refusal("stock_unreadable", "Could not read site stock.", { ...base, detail: errMsg(vr.error) });
    for (const v of Array.isArray(vr.data) ? vr.data : []) if (v?.is_active !== false) siteStock += Math.max(0, num(v?.stock) ?? 0);
  }
  const liveAdPct = (() => { const n = num(product.ebay_ad_rate_pct); return n !== null && n > 0 ? n : 0; })();
  const livePriceCents = channelReq === "ebay" ? (offer?.priceCents ?? null) : (() => { const c = centsFromUsd(product.price); return c !== null && c > 0 ? c : null; })();

  // 4) Protected coin campaigns / promotions (eBay; unreadable = refuse).
  let protectedHit = false;
  if (channelReq === "ebay") {
    const pp = await isProtectedListing(deps, product);
    if (!pp.known) {
      const health = dryRun ? null : await writePriceOptimizeHealthNote(deps.service, { reason: "protected promotion / campaign read failed or not found; eBay changes refused (fail closed)", failures: [pp.detail] }, nowMs);
      return refusal("protected_unknown", "Could not read the protected coin campaigns / promotions, so nothing was changed.", { ...base, detail: pp.detail, ...(health ? { health } : {}) });
    }
    protectedHit = pp.protectedHit;
  }

  // 5) Eligibility from the pure core (flag checked in the gate below; churn per lever).
  const cand: Candidate = {
    sku: code || ebaySku,
    channel: channelReq,
    active: channelReq === "ebay" ? listingActive : product.is_active !== false,
    priceCents: livePriceCents,
    qty: channelReq === "ebay" ? sellable : siteStock,
    doNotList: channelReq === "ebay" ? product.ebay_do_not_list : false,
    backorder: product.site_only_backorder !== false,
    siteOnly: product.site_only_backorder !== false,
    listingId: str(product.ebay_listing_id) || null,
    offerId: str(product.ebay_offer_id) || null,
    openExperiment: (Array.isArray(open.data) ? open.data : []).some((r: { status?: string }) => String(r?.status ?? "") === "active"),
    lastTextChangeAt: lastText,
    lastLeverChangeAt,
    campaignIds: [],
    promotionIds: protectedHit ? [PROTECTED_PROMOTION_IDS[0]] : [],
    adPct: liveAdPct,
  };
  const elig = eligibility(cand, true, nowMs);
  if (!elig.eligible) return refusal(elig.reasons[0], "Not eligible for an automatic change: " + elig.reasons.join(", ") + ".", { ...base, reasons: elig.reasons });

  // 6) Channel brief (own channel only).
  const floorLoad = await loadConservativeFloor(service, product);
  const landedUsd = floorLoad.landedUsd;
  const labelUsd = floorLoad.labelUsd;
  const floorBase: Omit<FloorArgs, "channel" | "adPct"> = { landedUsd, labelUsd, weightG: num(product.weight_g), standardEnvelope: floorLoad.standardEnvelope ?? null, envelopePaidUsd: floorLoad.envelopePaidUsd ?? null };
  const profit90 = channelReq === "ebay"
    ? await ebayProfitWindow(service, code || ebaySku, nowMs - PROFIT_DAYS * DAY_MS, nowMs)
    : await siteProfitWindow(service, code, nowMs - PROFIT_DAYS * DAY_MS, nowMs);
  let score: Record<string, unknown> | null = null;
  if (channelReq === "ebay") {
    try {
      score = (await loadSkuScores(service, [code || ebaySku])).get(code || ebaySku) ?? null;
    } catch {
      score = null;
    }
  }
  const ppuUsd = profit90 && profit90.profitPerUnitCents !== null ? profit90.profitPerUnitCents / 100 : null;
  const champOf = (l: Lever) => (Array.isArray(champs.data) ? champs.data : []).find((c: Record<string, unknown>) => c.lever === l) ?? null;

  // 7) Lever (requested, or the core order: ads lower, price, Best Offer, ads raise).
  let exposureSumPct: number | null = null;
  let exposureBaselinePct: number | null = null;
  const loadExposure = async () => {
    const cfg = await service.from(CONFIG_TABLE).select("ad_exposure_baseline_pct").eq("id", 1).maybeSingle();
    exposureBaselinePct = cfg.error ? null : num(cfg.data?.ad_exposure_baseline_pct);
    const all = await service.from("products").select("ebay_ad_rate_pct, ebay_status").eq("ebay_status", "active").limit(2000);
    exposureSumPct = all.error ? null : (Array.isArray(all.data) ? all.data : []).reduce((a: number, r: Record<string, unknown>) => a + Math.max(0, num(r.ebay_ad_rate_pct) ?? 0), 0);
  };
  const autoPrice: PriceTarget | null = livePriceCents !== null
    ? priceTarget({ channel: channelReq, priceCents: livePriceCents, units90: profit90?.units ?? 0, profitPerUnit90: ppuUsd, recentSoldCents: null, floor: { ...floorBase, channel: channelReq, adPct: channelReq === "ebay" ? liveAdPct : 0 } })
    : null;
  let autoAd: AdDecision | null = null;
  let lever: Lever | null = leverReq as Lever | null;
  if (channelReq === "ebay" && livePriceCents !== null && (lever === null || lever === "ebay_ads")) {
    await loadExposure();
    autoAd = adDecision({ currentPct: liveAdPct, priceCents: livePriceCents, profitPerUnit90: ppuUsd, trafficEvidence: false, exposureSumPct: exposureSumPct ?? Number.POSITIVE_INFINITY, exposureBaselinePct, floor: floorBase, campaignIds: cand.campaignIds, promotionIds: cand.promotionIds });
  }
  // Plan 72 phase 7: winner ad gate / approved ad taper, only when brain_growth_config winner_ad_enabled or
  // ad_taper_enabled is true (both ship false). Flags off, missing config, or any read error = unchanged.
  let growthTaperTarget: number | null = null;
  let growthExplicitRefusal: { code: string; reasons: string[] } | null = null;
  if (channelReq === "ebay" && livePriceCents !== null && (leverReq === null || leverReq === "ebay_ads")) {
    const g = await loadGrowthAdsInputs(service, product, code || ebaySku, floorBase, { exposureSumPct, exposureBaselinePct, nowMs });
    if (g) {
      const ex = leverReq === "ebay_ads" ? explicitTarget("ebay_ads", b) : null;
      const exNum = typeof ex === "number" ? ex : null;
      const res = applyAdsConsumers({
        cfg: g.cfg, lever: leverReq, currentPct: liveAdPct, autoAd, explicitTarget: exNum,
        winner: g.winner, taperRows: g.taperRows, listingId: str(product.ebay_listing_id),
      }, (te) => adDecision({ currentPct: liveAdPct, priceCents: livePriceCents, profitPerUnit90: ppuUsd, trafficEvidence: te, exposureSumPct: exposureSumPct ?? Number.POSITIVE_INFINITY, exposureBaselinePct, floor: floorBase, campaignIds: cand.campaignIds, promotionIds: cand.promotionIds }));
      autoAd = res.autoAd;
      growthTaperTarget = res.taperTarget;
      growthExplicitRefusal = res.refused;
    }
  }
  const autoBo = channelReq === "ebay" && livePriceCents !== null ? bestOfferTerms(livePriceCents, { ...floorBase, channel: "ebay", adPct: liveAdPct }) : null;
  if (lever === null) {
    const flagsState = await loadGovernorState(service, new Date(nowMs));
    const flags: Partial<Record<Lever, boolean>> = {};
    for (const l of LEVERS) flags[l] = flagsState?.settings?.act_type_enabled?.[LEVER_FLAG[l]] === true || isTest;
    const boOk = !!offer && !!autoBo && autoBo.ok && sameValue("ebay_best_offer", offer.bestOffer, { enabled: true, autoAcceptCents: autoBo.autoAcceptCents, autoDeclineCents: autoBo.autoDeclineCents });
    lever = chooseLever(cand, {
      flags,
      caps: { writesTonight: 0, perLeverToday: {} },
      awayMode: flagsState?.away_mode !== false,
      nowMs,
      bestOfferOk: autoBo && autoBo.ok ? boOk : true,
      adDecision: autoAd,
      priceTarget: autoPrice,
    });
    if (!lever) return refusal("no_lever_open", "No lever has a change to make (holds, flags, churn, caps or away mode).", { ...base, price_hold: autoPrice?.reason ?? null, ad_hold: autoAd?.reason ?? null });
  }
  if (LEVER_CHANNEL[lever] !== channelReq) return refusal("channel_mismatch", "The lever does not belong to this channel.", base);
  base.lever = lever;
  {
    const expSku = code || ebaySku;
    const openGate = gateOpenExperimentForWrite(open.data ?? [], EXPERIMENT_LEVER[lever].lever, expSku);
    if (!openGate.ok) return refusal("open_experiment", "Not eligible for an automatic change: open_experiment.", { ...base, detail: openGate.code });
    (base as Record<string, unknown>).matched_experiment_id = openGate.matchedId;
  }
  if (leverInChurn(cand, lever, nowMs)) return refusal("lever_churn", "This lever changed on this listing in the last 14 days.", base);

  // 8) Gate (kill switch, flag unless is_test, away mode except Best Offer, lever daily cap, nightly cap).
  const gate = await loadForwardGate(service, lever, isTest, nowMs);
  if (!gate.ok) return refusal(gate.code, gate.reason, base);

  // 9) Champion rest + role.
  const champ = champOf(lever);
  if (champ && !championDue({ ...cand, champion: true, nextChallengeAt: str(champ.next_challenge_at) || null }, nowMs)) {
    return refusal("champion_resting", "This lever's champion is resting (14 days).", { ...base, next_challenge_at: champ.next_challenge_at });
  }
  const role = champ ? "challenger" : "initial";

  // 10) Live value of the lever (read first) + target.
  const liveVal: LeverValue | null = lever === "ebay_price" ? livePriceCents
    : lever === "ebay_best_offer" ? (offer ? offer.bestOffer : null)
    : lever === "ebay_ads" ? liveAdPct
    : livePriceCents;
  if (lever === "ebay_ads" && growthExplicitRefusal) return refusal(growthExplicitRefusal.code, "Plan 72 winner gate refused this ad raise (" + growthExplicitRefusal.reasons.join(", ") + ").", base);
  const explicit = explicitTarget(lever, b) ?? (lever === "ebay_ads" && growthTaperTarget !== null ? growthTaperTarget : null);
  if (explicit === "invalid") return { status: 400, body: { ok: false, mode: PRICE_AUTO_APPLY_MODE, error: "invalid_target", reason: "The explicit target is not a valid value for this lever.", written: false, ...base } };
  let wanted: LeverValue | null = explicit;
  if (wanted === null) {
    if (lever === "ebay_price" || lever === "site_price") wanted = autoPrice && autoPrice.action !== "hold" ? autoPrice.newPriceCents : null;
    else if (lever === "ebay_ads") wanted = autoAd && autoAd.action !== "hold" ? autoAd.newPct : null;
    else wanted = autoBo && autoBo.ok ? { enabled: true, autoAcceptCents: autoBo.autoAcceptCents, autoDeclineCents: autoBo.autoDeclineCents } : null;
  }
  if (wanted === null) {
    const why = lever === "ebay_ads" ? autoAd?.reason : lever === "ebay_best_offer" ? (autoBo?.reason ?? "no_terms") : autoPrice?.reason;
    return refusal("hold", "The rules hold this lever (" + String(why ?? "no_signal") + ").", base);
  }
  if (lever === "ebay_ads" && exposureSumPct === null) await loadExposure();
  const tv = validateTarget({ lever, value: wanted, live: liveVal, livePriceCents, liveAdPct, floor: floorBase, exposureSumPct, exposureBaselinePct });
  if (!tv.ok) return refusal(tv.code, tv.reason, { ...base, before_value: valueJson(lever, liveVal), wanted: valueJson(lever, wanted) });
  const target = tv.value;
  const before = liveVal as LeverValue;
  const fp = writeFingerprint(cand.sku, lever, fpValue(lever, target));

  // 11) Lost values are never retried; same SKU + lever + value is never written twice.
  const lost = realTrials.filter((t) => t.lever === lever && LOST_STATUSES.includes(str(t.status))).map((t) => ({ lever: lever as Lever, value: fpValue(lever as Lever, valueFromJson(lever as Lever, t.after_value) as LeverValue) }));
  if (isLostValue(lost, lever, fpValue(lever, target))) return refusal("lost_value", "This value lost before and is not retried.", { ...base, fingerprint: fp });
  const prior = realTrials.find((t) => t.lever === lever && t.kind === "forward" && str(t.after_fingerprint) === fp && WRITTEN_STATUSES.includes(str(t.status)));
  if (prior && !isTest) return { status: 200, body: { ok: true, mode: PRICE_AUTO_APPLY_MODE, ...base, written: false, idempotent: true, trial_id: prior.id, trial_status: prior.status, fingerprint: fp } };

  // 12) Policy guard (plan 27, fail closed in the caller).
  if (deps.policyCheck) {
    const p = await deps.policyCheck({ productId, sku: cand.sku, lever, channel: channelReq, isTest });
    if (!p.ok) return refusal(p.code || "policy_blocked", p.reason, { ...base, detail: p.detail ?? null });
  }

  // 13) Variations (price / Best Offer).
  let variants: PriceVariantOffer[] | null = null;
  let fanOut = "listing";
  if (lever === "ebay_price" || lever === "ebay_best_offer") {
    const vp = await planVariants(deps, lever, product);
    if (!vp.ok) return refusal(vp.code, "Variant offers could not be resolved, so the listing is skipped.", { ...base, detail: vp.detail });
    variants = vp.variants;
    fanOut = vp.fanOut;
  }

  const floorCents = tv.floorCents;
  const marginCents = landedUsd !== null ? Math.round(minMarginUsd(landedUsd) * 100) : null;
  const brief = buildChannelBrief({
    channel: channelReq, sku: cand.sku, product,
    live: { priceCents: livePriceCents, adPct: liveAdPct, bestOffer: offer?.bestOffer ?? null, qty: channelReq === "ebay" ? sellable : siteStock },
    profit90, floorCents, landedUsd, score,
    champion: champ ? { value: champ.champion_value, profitPerUnit: num(champ.profit_per_unit), nextChallengeAt: str(champ.next_challenge_at) || null } : null,
    lostValues: lost.map((l) => normValue(lever as Lever, l.value)),
  });
  const etDay = easternDateKey(new Date(nowMs));
  const dedupeKey = "price-auto:" + fp + (isTest ? ":test:" + etDay : "");
  base.fingerprint = fp;
  base.dedupe_key = dedupeKey;
  const plan = { role, before_value: valueJson(lever, before), after_value: valueJson(lever, target), reason: tv.reason, floor_cents: floorCents, min_margin_cents: marginCents, variant_offers: variants ? variants.length : null, fan_out: fanOut, brief, cap: gate.cap };
  // Plan 67 start gate (money, eBay only; site trials stay v1): refuse before any trial or write.
  // Money-losing ad removals (ebay_ads -> 0% from >0%) bypass visibility_first so margin bleed stops;
  // ad raises and all other levers still respect visibility_first.
  const isAdRemoval = lever === "ebay_ads" && target === 0 && (num(before) ?? 0) > 0;
  if (channelReq === "ebay" && !isAdRemoval) {
    const sg = await startGateForWrite(deps.service, {
      sku: code || ebaySku, lever: EXPERIMENT_LEVER[lever].lever, platform: "ebay", is_test: isTest,
      source: PRICE_AUTO_APPLY_MODE, log: !dryRun,
    });
    if (!sg.allowed) return refusal("visibility_first", "Start gate: this listing is too quiet to reach the data target within 30 days; routed to visibility first. Nothing was changed.", { ...base, hold_reason: "visibility_first", projected_days: sg.projected_days, written: false });
  }
  if (dryRun) return { status: 200, body: { ok: true, mode: PRICE_AUTO_APPLY_MODE, ...base, written: false, ...plan } };
  // 14) Idempotency: one trial per dedupe key. A written one is never written again; an unfinished one
  //     (crash / retry after the write) re-reads the live value before writing.
  const pre = await upsertTrial(service, {
    product_id: productId, sku: cand.sku, channel: channelReq, lever, kind: "forward", role, status: "drafted", is_test: isTest,
    ebay_item_id: channelReq === "ebay" ? (str(product.ebay_listing_id) || null) : null,
    ebay_offer_id: channelReq === "ebay" ? (str(product.ebay_offer_id) || null) : null,
    before_value: valueJson(lever, before), after_value: valueJson(lever, target),
    before_fingerprint: writeFingerprint(cand.sku, lever, fpValue(lever, before)), after_fingerprint: fp,
    ...typedColumns(lever, before, target, livePriceCents),
    floor_cents: floorCents !== null && marginCents !== null ? floorCents - marginCents : null,
    min_margin_cents: marginCents,
    brief, validation: { ok: true, reason: tv.reason, fan_out: fanOut },
    champion_id: champ?.id ?? null,
    champion_profit_per_unit: champ ? num(champ.profit_per_unit) : null,
    profit_per_unit_before: ppuUsd,
    dedupe_key: dedupeKey,
  });
  if (pre.error || !pre.id) return refusal("trial_log_failed", "Could not log the trial before writing, so nothing was changed.", { ...base, detail: pre.error });
  const trialId = pre.id;
  base.trial_id = trialId;
  if (pre.existing && WRITTEN_STATUSES.includes(str(pre.existing.status))) {
    return { status: 200, body: { ok: true, mode: PRICE_AUTO_APPLY_MODE, ...base, written: false, idempotent: true, trial_status: pre.existing.status } };
  }
  const priorAttempts = num(pre.existing?.attempt_count) ?? 0;
  const actType = LEVER_FLAG[lever];
  const expLever = EXPERIMENT_LEVER[lever];

  // Decision (approved: an automatic act with no bell proposal), then the ONE lever write.
  const errors: string[] = [];
  let decisionId: string | null = null;
  try {
    const dec = await insertDecision(service, {
      actor: OPTIMIZER_ACTOR,
      lever: expLever.lever,
      usage_class: "light",
      status: "approved",
      sku: cand.sku,
      platform: expLever.platform,
      proposal: "Auto " + lever + " on " + cand.sku + ": " + valueText(lever, before) + " -> " + valueText(lever, target),
      rationale: "brain/54 price_auto_apply (" + role + ", " + tv.reason + ")",
      metrics_before: { lever, before_value: valueJson(lever, before), profit_90d: brief.trailing_90d, floor_cents: floorCents },
      policy_flags: { plan: "brain/54", source: PRICE_AUTO_APPLY_MODE, price_lever: lever, fingerprint: fp, trial_id: trialId, role },
      dedupe_key: "price-auto:" + dedupeKey,
      is_test: isTest,
    });
    decisionId = dec.id;
    if (!dec.created) {
      const cur = await service.from("brain_decisions").select("status").eq("id", dec.id).maybeSingle();
      if (cur.data?.status === "failed") await transitionDecision(service, dec.id, "approved", "price_auto_apply retry");
    }
  } catch (e) {
    await patchTrial(service, trialId, { status: "failed", last_error: clip("decision_log_failed: " + errMsg(e), 500) }, errors);
    return refusal("decision_log_failed", "Could not record the decision, so nothing was changed.", { ...base, detail: errMsg(e) });
  }

  let w: WriteOutcome;
  if (pre.existing) {
    // Retry of an unfinished trial: re-read the live value first (an earlier call may already have written it).
    const re = await readLeverValue(deps, lever, product);
    if (!re.ok) return refusal("live_read_failed", "Could not re-read the live value before a retry.", { ...base, detail: re.code });
    w = sameValue(lever, re.value, target)
      ? { wrote: true, error: null, note: "already live", attempts: 0, alreadyLive: true, calls: 0 }
      : !sameValue(lever, re.value, before)
      ? { wrote: false, error: "changed_elsewhere: live value is neither before nor target", note: null, attempts: 0, alreadyLive: false, calls: 0 }
      : await writeLever(deps, lever, product, target, before, variants, lever === "site_price" ? before as number : null);
  } else {
    w = await writeLever(deps, lever, product, target, before, variants, lever === "site_price" ? before as number : null);
  }
  const attempts = priorAttempts + w.attempts;
  const actRow = (status: "applied" | "failed", error: string | null) => ({
    act_type: actType, product_id: productId, sku: cand.sku, lever,
    before_price_cents: lever === "ebay_price" || lever === "site_price" ? before as number : livePriceCents,
    after_price_cents: lever === "ebay_price" || lever === "site_price" ? (status === "applied" ? target : before) as number : livePriceCents,
    before_ad_pct: lever === "ebay_ads" ? ((before as number) > 0 ? before : null) : null,
    after_ad_pct: lever === "ebay_ads" ? (((status === "applied" ? target : before) as number) > 0 ? (status === "applied" ? target : before) : null) : null,
    before_text: JSON.stringify({ lever, channel: channelReq, value: valueJson(lever, before) }),
    after_text: JSON.stringify({ lever, channel: channelReq, value: valueJson(lever, status === "applied" ? target : before), ...(variants && variants.length > 1 ? { offers: variants.map((v) => ({ offer_id: v.offerId, sku: v.sku })) } : {}) }),
    status, error, created_by: null, decision_id: decisionId,
  });

  if (!w.wrote) {
    const { error: logErr } = await service.from("brain_act_log").insert(actRow("failed", w.error));
    if (logErr) errors.push("act_log_insert_failed: " + errMsg(logErr));
    let killSwitchTripped = false;
    if (!logErr && deps.onWriteFailure) {
      try {
        killSwitchTripped = await deps.onWriteFailure(PRICE_AUTO_APPLY_MODE);
      } catch (e) {
        errors.push("kill_switch_check_failed: " + errMsg(e));
      }
    }
    await patchTrial(service, trialId, { status: "failed", attempt_count: attempts, last_error: w.error }, errors);
    try {
      await transitionDecision(service, decisionId as string, "failed", clip(w.error, 400));
    } catch (e) {
      errors.push("decision_transition_failed: " + errMsg(e));
    }
    return refusal("write_failed", "The " + lever + " change was not accepted; the old value should still be live.", { ...base, detail: w.error, attempts, kill_switch_tripped: killSwitchTripped, ...(errors.length ? { bookkeeping_errors: errors } : {}) });
  }

  // 15) Written. Read back, log after, experiment. Bookkeeping errors are reported, never undo the write.
  const writtenAt = isoAt((deps.now ?? Date.now)());
  const back = await readLeverValue(deps, lever, product);
  const readBackOk = back.ok && sameValue(lever, back.value, target);
  // Channel separation proof: the other channel's column is unchanged.
  let otherChannelUntouched: boolean | null = null;
  const after = await service.from("products").select("price, ebay_price_cents").eq("id", productId).maybeSingle();
  if (!after.error && after.data) {
    otherChannelUntouched = channelReq === "ebay"
      ? num(after.data.price) === num(product.price)
      : num(after.data.ebay_price_cents) === num(product.ebay_price_cents);
  }
  const { data: actIns, error: actErr } = await service.from("brain_act_log").insert(actRow("applied", null)).select("id").maybeSingle();
  if (actErr) errors.push("act_log_insert_failed: " + errMsg(actErr));
  const actLogId: string | null = actIns?.id ?? null;

  let experimentId: string | null = null;
  const windowDays = windowFor(expLever.lever);
  if (readBackOk) {
    try {
      let metricsBefore: Record<string, unknown> | null = null;
      if (channelReq === "site") {
        metricsBefore = { source: "site_orders", baseline_units: profit90?.units ?? 0, baseline_orders: profit90?.orders ?? 0, baseline_profit_per_unit_cents: profit90?.profitPerUnitCents ?? null, baseline_days: PROFIT_DAYS, baseline_units_per_day: Math.round(((profit90?.units ?? 0) / PROFIT_DAYS) * 1000) / 1000 };
      }
      const p = await proposeOrMatchExperiment(service, (base.matched_experiment_id as string | null | undefined) ?? null, {
        sku: code || ebaySku,
        lever: expLever.lever,
        platform: expLever.platform,
        hypothesis: "Changing " + lever + " " + valueText(lever, before) + " -> " + valueText(lever, target) + " lifts settled profit per unit on " + cand.sku,
        change_text: lever + ": " + valueText(lever, before) + " -> " + valueText(lever, target),
        before_patch: valueJson(lever, before),
        after_patch: valueJson(lever, target),
        actor: OPTIMIZER_ACTOR,
        rationale: "brain/54 price_auto_apply trial " + trialId,
        dedupe_key: "experiment:price-auto:" + trialId,
        is_test: isTest,
        window_days: windowDays,
        policy_flags: { plan: "brain/54", source: PRICE_AUTO_APPLY_MODE, price_lever: lever, trial_id: trialId, role, fingerprint: fp, channel: channelReq, ...(isAdRemoval ? { bypass_visibility_first: true } : {}) },
      });
      if (p.ok) {
        experimentId = p.experiment_id;
        await activateExperiment(service, {
          experiment_id: p.experiment_id,
          act_log_id: actLogId,
          before_patch: valueJson(lever, before),
          after_patch: valueJson(lever, target),
          window_days: windowDays,
          ...(metricsBefore ? { metrics_before: metricsBefore } : {}),
        });
      } else {
        errors.push("experiment_refused: " + p.refused + (p.detail ? " (" + p.detail + ")" : ""));
      }
    } catch (e) {
      errors.push("experiment_failed: " + errMsg(e));
    }
  }

  await patchTrial(service, trialId, {
    status: readBackOk ? "live" : "readback_failed",
    attempt_count: attempts,
    written_at: writtenAt,
    read_back_at: readBackOk ? isoAt((deps.now ?? Date.now)()) : null,
    act_log_id: actLogId,
    experiment_id: experimentId,
    last_error: readBackOk ? (errors.length ? clip(errors.join("; "), 500) : null) : clip("readback_mismatch" + (back.ok ? "" : ": " + back.code), 500),
  }, errors);
  try {
    await transitionDecision(service, decisionId as string, "acted", "price_auto_apply: " + lever + " on " + cand.sku, {
      metrics_after: { lever, after_value: valueJson(lever, target), act_log_id: actLogId, experiment_id: experimentId, read_back: readBackOk, other_channel_untouched: otherChannelUntouched },
    });
  } catch (e) {
    errors.push("decision_transition_failed: " + errMsg(e));
  }
  // Auto taper: once a Plan 72 ad_taper target was written, mark its open proposal applied so it cannot re-fire later.
  if (lever === "ebay_ads" && growthTaperTarget !== null && explicitTarget(lever, b) === null) {
    try {
      await service.from("brain_growth_proposals").update({ status: "applied", applied_at: writtenAt })
        .eq("kind", "ad_taper").eq("ebay_listing_id", str(product.ebay_listing_id)).in("status", ["proposed", "queued"]).eq("dry_run", false);
    } catch (e) {
      errors.push("taper_mark_failed: " + errMsg(e));
    }
  }
  let health: unknown = null;
  if (!readBackOk) health = await writePriceOptimizeHealthNote(service, { reason: "read-back after write did not match", skus: [cand.sku] }, nowMs);

  return {
    status: 200,
    body: {
      ok: true,
      mode: PRICE_AUTO_APPLY_MODE,
      ...base,
      written: true,
      already_live: w.alreadyLive,
      attempts,
      ...plan,
      read_back: readBackOk,
      other_channel_untouched: otherChannelUntouched,
      act_log_id: actLogId,
      decision_id: decisionId,
      experiment_id: experimentId,
      window_days: windowDays,
      ...(w.note ? { note: w.note } : {}),
      ...(health ? { health } : {}),
      ...(errors.length ? { bookkeeping_errors: errors } : {}),
    },
  };
}

// ---------------------------------------------------------------------------
// Restore (shared by settle, judge_site and the explicit restore action)
// ---------------------------------------------------------------------------

type RestoreOutcome =
  | { ok: true; restored: boolean; skipped?: string; restoreTrialId: string | null; readBack: boolean; actLogId: string | null }
  | { ok: false; code: string; detail: string };

/**
 * Put `restoreTo` back on one lever, only when the live value still equals the trial's written value (else skip as
 * edited_elsewhere). Re-checks do-not-list (eBay) and backorder. Logs a kind=restore trial + a restore act row
 * (undo_of the forward act). The 7-day manual undo window does not apply to restores.
 */
async function restoreLever(
  deps: PriceAutoDeps,
  // deno-lint-ignore no-explicit-any
  trial: any,
  restoreTo: LeverValue | null,
  reason: string,
  nowMs: number,
  errors: string[],
): Promise<RestoreOutcome> {
  const service = deps.service;
  const lever = trial.lever as Lever;
  if (!isLever(lever)) return { ok: false, code: "lever_invalid", detail: str(trial.lever) };
  const written = valueFromJson(lever, trial.after_value);
  if (restoreTo === null || written === null) return { ok: false, code: "restore_value_missing", detail: "no before/champion value recorded" };
  const pr = await service.from("products").select(PRODUCT_COLUMNS).eq("id", trial.product_id).maybeSingle();
  if (pr.error || !pr.data) return { ok: false, code: "product_lookup_failed", detail: pr.error ? errMsg(pr.error) : "missing" };
  const product = pr.data;
  if (product.site_only_backorder !== false) return { ok: false, code: "backorder", detail: "site_only_backorder not false" };
  if (LEVER_CHANNEL[lever] === "ebay") {
    const dnl = checkDoNotList(await loadListingGuardRow(service, str(trial.product_id)));
    if (!dnl.ok) return { ok: false, code: "do_not_list", detail: dnl.reason };
    const pp = await isProtectedListing(deps, product);
    if (!pp.known) {
      await writePriceOptimizeHealthNote(deps.service, { reason: "protected promotion / campaign read failed or not found; restore refused (fail closed)", failures: [pp.detail] }, Date.now());
      return { ok: false, code: "protected_unknown", detail: pp.detail };
    }
    if (pp.protectedHit) return { ok: false, code: "protected_promo", detail: "listing is in a protected coin campaign / promotion" };
  }
  const live = await readLeverValue(deps, lever, product, str(trial.ebay_offer_id) || null);
  if (!live.ok) return { ok: false, code: live.code, detail: live.detail };
  if (sameValue(lever, live.value, restoreTo)) return { ok: true, restored: false, skipped: "already_restored", restoreTrialId: null, readBack: true, actLogId: null };
  if (!canRestore(lever, fpValue(lever, live.value as LeverValue), fpValue(lever, written))) {
    return { ok: true, restored: false, skipped: "edited_elsewhere", restoreTrialId: null, readBack: false, actLogId: null };
  }
  const liveNow = live.value as LeverValue;
  const sku = str(trial.sku);
  const livePrice = lever === "ebay_ads" || lever === "ebay_best_offer" ? (live.offer && live.offer.ok ? live.offer.priceCents : num(product.ebay_price_cents)) : null;
  const dedupeKey = "price-restore:" + str(trial.id);
  const pre = await upsertTrial(service, {
    product_id: trial.product_id, sku, channel: LEVER_CHANNEL[lever], lever, kind: "restore", role: "restore", status: "drafted", is_test: trial.is_test === true,
    ebay_item_id: str(product.ebay_listing_id) || null, ebay_offer_id: str(trial.ebay_offer_id) || null,
    before_value: valueJson(lever, liveNow), after_value: valueJson(lever, restoreTo),
    before_fingerprint: writeFingerprint(sku, lever, fpValue(lever, liveNow)), after_fingerprint: writeFingerprint(sku, lever, fpValue(lever, restoreTo)),
    ...typedColumns(lever, liveNow, restoreTo, livePrice),
    restore_of_trial_id: trial.id, experiment_id: trial.experiment_id ?? null, validation: { restore: true, reason }, dedupe_key: dedupeKey,
  });
  if (pre.error || !pre.id) return { ok: false, code: "trial_log_failed", detail: str(pre.error) };
  if (pre.existing && str(pre.existing.status) === "restored") return { ok: true, restored: false, skipped: "already_restored", restoreTrialId: pre.id, readBack: true, actLogId: null };

  let variants: PriceVariantOffer[] | null = null;
  if (lever === "ebay_price" || lever === "ebay_best_offer") {
    const vp = await planVariants(deps, lever, product);
    if (vp.ok) variants = vp.variants;
    else if (vp.code !== "variation_unresolved") return { ok: false, code: vp.code, detail: vp.detail };
    // Variants that now differ (we changed only the picked offer) resolve to the picked offer; unresolved falls back to the stored offer only.
  }
  const w = await writeLever(deps, lever, product, restoreTo, liveNow, variants, lever === "site_price" ? liveNow as number : null);
  const actBase = {
    act_type: RESTORE_ACT_TYPE, product_id: trial.product_id, sku, lever,
    before_price_cents: lever === "ebay_price" || lever === "site_price" ? liveNow as number : livePrice,
    after_price_cents: lever === "ebay_price" || lever === "site_price" ? restoreTo as number : livePrice,
    before_ad_pct: lever === "ebay_ads" && (liveNow as number) > 0 ? liveNow : null,
    after_ad_pct: lever === "ebay_ads" && (restoreTo as number) > 0 ? restoreTo : null,
    before_text: JSON.stringify({ lever, value: valueJson(lever, liveNow) }),
    after_text: JSON.stringify({ lever, value: valueJson(lever, restoreTo), reason }),
    created_by: null, undo_of: trial.act_log_id ?? null,
  };
  if (!w.wrote) {
    await service.from("brain_act_log").insert({ ...actBase, status: "failed", error: w.error });
    await patchTrial(service, pre.id, { status: "failed", attempt_count: w.attempts, last_error: w.error }, errors);
    return { ok: false, code: "restore_write_failed", detail: str(w.error) };
  }
  const writtenAt = isoAt((deps.now ?? Date.now)());
  const back = await readLeverValue(deps, lever, product, str(trial.ebay_offer_id) || null);
  const readBack = back.ok && sameValue(lever, back.value, restoreTo);
  const { data: actRow, error: actErr } = await service.from("brain_act_log").insert({ ...actBase, status: "applied", error: null }).select("id").maybeSingle();
  if (actErr) errors.push("restore_act_log_failed: " + errMsg(actErr));
  if (trial.act_log_id) {
    const { error: undoneErr } = await service.from("brain_act_log").update({ status: "undone" }).eq("id", trial.act_log_id).eq("status", "applied");
    if (undoneErr) errors.push("act_log_undone_failed: " + errMsg(undoneErr));
  }
  await patchTrial(service, pre.id, {
    status: readBack ? "restored" : "readback_failed",
    attempt_count: w.attempts,
    written_at: writtenAt,
    read_back_at: readBack ? writtenAt : null,
    restored_at: writtenAt,
    act_log_id: actRow?.id ?? null,
    last_error: readBack ? null : "readback_mismatch",
  }, errors);
  if (!readBack) await writePriceOptimizeHealthNote(service, { reason: "read-back after restore did not match", skus: [sku] }, nowMs);
  return { ok: true, restored: true, restoreTrialId: pre.id, readBack, actLogId: actRow?.id ?? null };
}

/** Mark the experiment's auto revert as executed (policy_flags merge + status_note). Never throws. */
// deno-lint-ignore no-explicit-any
async function markAutoRevertExecuted(service: any, experimentId: string | null, restoreTrialId: string | null, errors: string[]): Promise<void> {
  if (!experimentId) return;
  try {
    const r = await service.from("brain_experiments").select("policy_flags").eq("id", experimentId).maybeSingle();
    const flags = r.data?.policy_flags && typeof r.data.policy_flags === "object" ? r.data.policy_flags : {};
    const { error } = await service.from("brain_experiments").update({
      policy_flags: { ...flags, auto_revert_executed: true, restore_trial_id: restoreTrialId },
      status_note: "auto_revert_executed",
      reverted_on_channel_at: new Date().toISOString(),
    }).eq("id", experimentId);
    if (error) errors.push("experiment_mark_failed: " + errMsg(error));
  } catch (e) {
    errors.push("experiment_mark_failed: " + errMsg(e));
  }
}

// ---------------------------------------------------------------------------
// Close one trial: restore / champion / rest (shared by settle and judge_site)
// ---------------------------------------------------------------------------

export type CloseVerdict = "keep" | "revert" | "early_harm" | "inconclusive";

export function verdictOf(e: { outcome?: unknown; closed_reason?: unknown; status?: unknown }): CloseVerdict | "cancelled" | null {
  const o = str(e.outcome);
  if (str(e.status) === "cancelled" || o === "cancelled") return "cancelled";
  if (o === "revert") return /early_harm/.test(str(e.closed_reason)) ? "early_harm" : "revert";
  if (o === "keep") return "keep";
  if (o === "inconclusive") return "inconclusive";
  return null;
}

/**
 * Plan 49 rules through the core: keep on a non-challenger -> champion (rests 14 days); a challenger keeps only
 * when its settled profit per unit beats the champion's, otherwise it lost (restore the champion, recorded lost,
 * challenges_lost + 1); revert / early harm -> restore (previous value, or the champion for a challenger);
 * inconclusive -> keep the live value and rest it.
 */
export function closePlan(i: { verdict: CloseVerdict; isChallenger: boolean; trialPpu: number | null; championPpu: number | null; nowMs: number; closedReason?: unknown }):  { action: "restore" | "champion" | "rest" | "stay"; restoreTo: "previous" | "champion" | null; recordLost: boolean; nextChallengeAt: string | null } {
  const ds = dataStopSettle(i.closedReason); // plan 67 v2 close reasons
  if (ds === "stay") return { action: "stay", restoreTo: null, recordLost: false, nextChallengeAt: new Date(i.nowMs + 14 * DAY_MS).toISOString() };
  if (ds === "restore_not_lost") return { action: "restore", restoreTo: i.isChallenger ? "champion" : "previous", recordLost: false, nextChallengeAt: null };
  if (ds === "champion") return { action: "champion", restoreTo: null, recordLost: false, nextChallengeAt: nextChallengeAt(i.nowMs) };
  if (i.verdict === "inconclusive") return { action: "rest", restoreTo: null, recordLost: false, nextChallengeAt: new Date(i.nowMs + 14 * DAY_MS).toISOString() };
  let v: Verdict = i.verdict === "keep" ? "keep" : "restore";
  if (v === "keep" && i.isChallenger && !(i.trialPpu !== null && (i.championPpu === null || i.trialPpu > i.championPpu))) v = "restore";
  const out = championOutcome(i.isChallenger, v, i.nowMs);
  if (out.verdict === "keep") return { action: "champion", restoreTo: null, recordLost: false, nextChallengeAt: out.nextChallengeAt };
  return { action: "restore", restoreTo: out.restoreTo, recordLost: out.recordLost, nextChallengeAt: out.nextChallengeAt };
}

async function closeTrial(
  deps: PriceAutoDeps,
  // deno-lint-ignore no-explicit-any
  t: any,
  verdict: CloseVerdict,
  trialPpu: number | null,
  units: number | null,
  experimentId: string | null,
  nowMs: number,
  dryRun: boolean,
  errors: string[],
  readbackFails: string[],
  closedReason: unknown = null,
): Promise<Record<string, unknown>> {
  const service = deps.service;
  const lever = t.lever as Lever;
  const item: Record<string, unknown> = { trial_id: t.id, sku: t.sku, lever, verdict, role: t.role, experiment_id: experimentId };
  const ch = await service.from(CHAMPIONS_TABLE).select("id, champion_value, champion_fingerprint, profit_per_unit, challenges_lost").eq("product_id", t.product_id).eq("lever", lever).maybeSingle();
  if (ch.error) {
    item.result = "champion_unreadable";
    errors.push(str(t.id) + " champion: " + errMsg(ch.error));
    return item;
  }
  const champ = ch.data ?? null;
  const isChallenger = str(t.role) === "challenger";
  const plan = closePlan({ verdict, isChallenger, trialPpu, championPpu: champ ? num(champ.profit_per_unit) : null, nowMs, closedReason });
  item.action = plan.action;
  if (dryRun) return item;
  const decided = { experiment_outcome: verdict, decided_at: isoAt(nowMs), profit_per_unit_after: trialPpu, champion_profit_per_unit: champ ? num(champ.profit_per_unit) : null };
  const lostStatus = plan.recordLost === false ? "restored" : isChallenger ? "lost" : "reverted"; // plan 67: neutral_revert is restored, not lost

  if (plan.action === "restore") {
    const gate = await loadRestoreGate(service, lever, nowMs);
    if (!gate.ok) {
      item.result = gate.code; // leave the trial live; the next run retries
      return item;
    }
    const restoreTo = plan.restoreTo === "champion" && champ ? valueFromJson(lever, champ.champion_value) : valueFromJson(lever, t.before_value);
    const r = await restoreLever(deps, t, restoreTo, "close:" + verdict, nowMs, errors);
    if (!r.ok) {
      item.result = r.code;
      errors.push(str(t.id) + " restore: " + r.code + " " + r.detail);
      if (r.code === "restore_write_failed") readbackFails.push(str(t.sku));
      return item;
    }
    if (r.restored && !r.readBack) readbackFails.push(str(t.sku));
    item.result = r.restored ? "restored" : r.skipped;
    item.restore_trial_id = r.restoreTrialId;
    await patchTrial(service, t.id, { ...decided, status: lostStatus, restored_at: r.restored ? isoAt(nowMs) : null, skip_reason: r.skipped ?? null }, errors);
    if (r.restored) await markAutoRevertExecuted(service, experimentId, r.restoreTrialId, errors);
    if (isChallenger && champ && plan.recordLost !== false) {
      const { error } = await service.from(CHAMPIONS_TABLE).update({
        challenges_lost: (num(champ.challenges_lost) ?? 0) + 1,
        last_challenge_at: isoAt(nowMs),
        next_challenge_at: plan.nextChallengeAt,
      }).eq("id", champ.id);
      if (error) errors.push(str(t.id) + " champion_update: " + errMsg(error));
    }
    return item;
  }
  if (plan.action === "stay") {
    // Plan 67: neutral_keep / not_enough_traffic. The current value stays live; no champion row, no lost value.
    item.result = String(closedReason ?? "") === "not_enough_traffic" ? "not_enough_traffic_stay" : "neutral_stay";
    if (!dryRun) await patchTrial(service, t.id, { ...decided, status: "inconclusive" }, errors);
    return item;
  }
  const isKeep = plan.action === "champion";
  const row: Record<string, unknown> = {
    product_id: t.product_id,
    sku: t.sku,
    channel: LEVER_CHANNEL[lever],
    lever,
    ebay_item_id: t.ebay_item_id ?? null,
    ebay_offer_id: t.ebay_offer_id ?? null,
    champion_value: t.after_value,
    champion_fingerprint: str(t.after_fingerprint) || writeFingerprint(str(t.sku), lever, fpValue(lever, valueFromJson(lever, t.after_value) as LeverValue)),
    outcome: isKeep ? "keep" : "inconclusive",
    profit_per_unit: trialPpu,
    units,
    source_trial_id: t.id,
    source_experiment_id: experimentId,
    crowned_at: isoAt(nowMs),
    next_challenge_at: plan.nextChallengeAt,
    last_challenge_at: isChallenger ? isoAt(nowMs) : null,
  };
  const { data: up, error } = await service.from(CHAMPIONS_TABLE).upsert(row, { onConflict: "product_id,lever" }).select("id").maybeSingle();
  if (error) {
    item.result = "champion_write_failed";
    errors.push(str(t.id) + " champion: " + errMsg(error));
    return item;
  }
  item.result = isKeep ? "champion" : "rest";
  await patchTrial(service, t.id, { ...decided, status: isKeep ? "kept" : "inconclusive", champion_id: up?.id ?? champ?.id ?? null }, errors);
  return item;
}

// ---------------------------------------------------------------------------
// Action: settle (eBay trials whose experiment closed)
// ---------------------------------------------------------------------------

export async function runPriceAutoSettle(deps: PriceAutoDeps, b: Record<string, unknown>): Promise<AutoResult> {
  const service = deps.service;
  const nowMs = (deps.now ?? Date.now)();
  const dryRun = b.dry_run === true;
  const includeTest = b.include_test === true;
  const limit = Math.max(1, Math.min(50, Math.floor(num(b.limit) ?? 20)));
  const errors: string[] = [];
  const items: Array<Record<string, unknown>> = [];
  let q = service.from(TRIALS_TABLE).select(TRIAL_COLUMNS + ", ebay_item_id")
    .eq("kind", "forward").eq("channel", "ebay").eq("status", "live").not("experiment_id", "is", null);
  if (!includeTest) q = q.eq("is_test", false);
  const tr = await q.order("written_at", { ascending: true }).limit(200);
  if (tr.error) {
    const health = dryRun ? null : await writePriceOptimizeHealthNote(service, { reason: "settle run failed: trials unreadable", failures: [errMsg(tr.error)] }, nowMs);
    return { status: 500, body: { ok: false, mode: PRICE_AUTO_APPLY_MODE, action: "settle", error: "trials_unavailable", detail: errMsg(tr.error), health } };
  }
  const trials = Array.isArray(tr.data) ? tr.data : [];
  if (!trials.length) return { status: 200, body: { ok: true, mode: PRICE_AUTO_APPLY_MODE, action: "settle", dry_run: dryRun, closed: 0, items, ad_cuts: await runAdCutDrafts(deps, dryRun) } };
  const ids = [...new Set(trials.map((t: Record<string, unknown>) => str(t.experiment_id)))];
  const ex = await service.from("brain_experiments").select("id, status, outcome, closed_reason, metrics_after, is_test")
    .in("id", ids).in("status", ["kept", "reverted", "inconclusive", "cancelled"]);
  if (ex.error) {
    const health = dryRun ? null : await writePriceOptimizeHealthNote(service, { reason: "settle run failed: experiments unreadable", failures: [errMsg(ex.error)] }, nowMs);
    return { status: 500, body: { ok: false, mode: PRICE_AUTO_APPLY_MODE, action: "settle", error: "experiments_unreadable", detail: errMsg(ex.error), health } };
  }
  // deno-lint-ignore no-explicit-any
  const closedById = new Map<string, any>((ex.data ?? []).map((e: any) => [str(e.id), e]));
  const readbackFails: string[] = [];
  for (const t of trials) {
    if (items.length >= limit) break;
    const e = closedById.get(str(t.experiment_id));
    if (!e) continue;
    const verdict = verdictOf(e);
    if (!verdict) {
      items.push({ trial_id: t.id, sku: t.sku, lever: t.lever, experiment_id: e.id, verdict: null, result: "unknown_outcome" });
      continue;
    }
    const ppuCents = num(e.metrics_after?.profit_per_unit_cents);
    const trialPpu = ppuCents === null ? null : ppuCents / 100;
    if (verdict === "cancelled") {
      items.push({ trial_id: t.id, sku: t.sku, lever: t.lever, experiment_id: e.id, verdict, result: "cancelled_rest" });
      if (!dryRun) await patchTrial(service, t.id, { status: "inconclusive", experiment_outcome: "cancelled", decided_at: isoAt(nowMs), profit_per_unit_after: trialPpu }, errors);
      continue;
    }
    items.push(await closeTrial(deps, t, verdict, trialPpu, num(e.metrics_after?.window_units), str(e.id), nowMs, dryRun, errors, readbackFails, e.closed_reason));
  }
  let health: unknown = null;
  if (!dryRun && (readbackFails.length || errors.length)) {
    health = await writePriceOptimizeHealthNote(service, { reason: readbackFails.length ? "restore write or read-back failed" : "settle step errors", skus: readbackFails, failures: errors }, nowMs);
  }
  return { status: 200, body: { ok: errors.length === 0, mode: PRICE_AUTO_APPLY_MODE, action: "settle", dry_run: dryRun, closed: items.length, items, ad_cuts: await runAdCutDrafts(deps, dryRun), ...(errors.length ? { errors } : {}), ...(health ? { health } : {}) } };
}

// ---------------------------------------------------------------------------
// Auto ad cuts (2026-12-22, Justin: automate eBay ad-rate removals). Runs at the end of the nightly settle step.
// Open Needs Me cards that ask to remove an eBay ad are applied through runPriceAutoWrite (lever ebay_ads, ad_pct 0),
// which keeps every plan 54 guard: kill switch, ads flag, away mode, do-not-list, backorder, protected coins/promos,
// open experiment (incl. a plan 49 title test: waits until it closes), 14-day lever churn, caps, lost values.
//   - price_draft bells from price_preview with lever ebay_ads and target ad_pct 0 ("Ad draft: 10% -> remove ad")
//   - under_2 bells whose choice is ebay_ads (cut ads to 0)
// Applied (or ad already off) => the bells get acted_at and their proposed decisions move to acted. Refused => left open.
// An active under_2 Deny snooze (SKU|under_2) skips that SKU. dry_run: plans only, closes nothing.
// ---------------------------------------------------------------------------

export const AD_CUT_MAX_PRODUCTS = 6;

export type AdCutBell = {
  id?: unknown; sku?: unknown; title?: unknown; payload?: unknown; decision_id?: unknown; dismissed_at?: unknown; acted_at?: unknown;
};

/** Pure: is this open bell an eBay ad removal request? Returns its product id or null. */
export function adCutRequest(n: AdCutBell | null | undefined): { productId: string; kind: "ad_draft" | "under_2"; sku: string } | null {
  if (!n || n.dismissed_at || n.acted_at) return null;
  const p = (n.payload && typeof n.payload === "object" ? n.payload : {}) as Record<string, unknown>;
  if (p.is_test === true) return null;
  if (str(p.lever) !== "ebay_ads") return null;
  const t = (p.target && typeof p.target === "object" ? p.target : {}) as Record<string, unknown>;
  if (num(t.ad_pct) !== 0) return null;
  const productId = str(p.product_id);
  if (!UUID_RE.test(productId)) return null;
  const underTwo = str(p.choice_kind) === "under_2";
  if (!underTwo && str(p.kind) !== "price_change") return null;
  return { productId, kind: underTwo ? "under_2" : "ad_draft", sku: str(n.sku) || str(p.sku) };
}

async function closeAdCutBells(service: any, bells: AdCutBell[], nowMs: number, note: string): Promise<number> {
  let closed = 0;
  const at = isoAt(nowMs);
  for (const b of bells) {
    const id = str(b.id);
    if (!id) continue;
    const u = await service.from("brain_notifications").update({ acted_at: at }).eq("id", id).is("dismissed_at", null).is("acted_at", null);
    if (!u.error) closed++;
    const d = str(b.decision_id);
    if (!d) continue;
    try {
      const cur = await service.from("brain_decisions").select("status").eq("id", d).maybeSingle();
      const st = str(cur.data?.status);
      if (st === "proposed") await transitionDecision(service, d, "approved", note);
      if (st === "proposed" || st === "approved") await transitionDecision(service, d, "acted", note);
    } catch {
      // Bell already closed; a decision transition failure is reported by leaving nothing else changed.
    }
  }
  return closed;
}

export async function runAdCutDrafts(deps: PriceAutoDeps, dryRun: boolean): Promise<Record<string, unknown>> {
  const service = deps.service;
  const nowMs = (deps.now ?? Date.now)();
  const out: Record<string, unknown> = { dry_run: dryRun, open_cards: 0, products: 0, applied: 0, would_apply: 0, closed_cards: 0, items: [] as unknown[] };
  const items = out.items as Array<Record<string, unknown>>;
  try {
    const r = await service.from("brain_notifications").select("id, sku, title, payload, decision_id, dismissed_at, acted_at")
      .eq("theme", "price_draft").is("dismissed_at", null).is("acted_at", null).limit(500);
    if (r.error) return { ...out, error: "bells_unreadable" };
    const byProduct = new Map<string, { sku: string; bells: AdCutBell[] }>();
    for (const n of (Array.isArray(r.data) ? r.data : []) as AdCutBell[]) {
      const req = adCutRequest(n);
      if (!req) continue;
      out.open_cards = (out.open_cards as number) + 1;
      const g = byProduct.get(req.productId) ?? { sku: req.sku, bells: [] };
      g.bells.push(n);
      byProduct.set(req.productId, g);
    }
    out.products = byProduct.size;
    if (!byProduct.size) return out;
    let snoozed = new Set<string>();
    try {
      const sz = await service.from("brain_choice_snoozes").select("snooze_key, until").gt("until", isoAt(nowMs)).limit(2000);
      if (!sz.error && Array.isArray(sz.data)) snoozed = new Set(sz.data.map((x: { snooze_key?: unknown }) => str(x.snooze_key).toUpperCase()));
    } catch { /* no snooze read: continue */ }
    let n = 0;
    for (const [productId, g] of byProduct) {
      if (n >= AD_CUT_MAX_PRODUCTS) { items.push({ sku: g.sku, result: "over_run_limit" }); continue; }
      if (g.sku && snoozed.has((g.sku + "|under_2").toUpperCase())) { items.push({ sku: g.sku, result: "snoozed" }); continue; }
      n++;
      const w = await runPriceAutoWrite(deps, { action: "write", product_id: productId, lever: "ebay_ads", ad_pct: 0, dry_run: dryRun });
      const body = w.body ?? {};
      const code = str(body.error) || null;
      const written = body.written === true;
      const preview = dryRun && body.ok === true;
      const alreadyOff = code === "no_change";
      let closed = 0;
      if (!dryRun && (written || alreadyOff)) {
        closed = await closeAdCutBells(service, g.bells, nowMs, written ? "auto ad cut: ad removed by price_auto_apply" : "auto ad cut: ad already off");
        out.closed_cards = (out.closed_cards as number) + closed;
      }
      if (written) out.applied = (out.applied as number) + 1;
      if (preview) out.would_apply = (out.would_apply as number) + 1;
      items.push({ sku: g.sku || str(body.sku), cards: g.bells.length, result: written ? "applied" : preview ? "would_apply" : alreadyOff ? "already_off" : "refused", code, closed_cards: closed });
    }
    return out;
  } catch (e) {
    return { ...out, error: clip(errMsg(e), 300) };
  }
}

// ---------------------------------------------------------------------------
// Action: judge_site (site price trials judged on site orders only)
// ---------------------------------------------------------------------------

/** Pure: site verdict from settled site profit per unit (core judge; early harm = negative settled profit). */
export function siteVerdict(i: { baselinePpu: number | null; trialPpu: number | null; settledUnits: number; windowClosed: boolean }): CloseVerdict | "pending" {
  const earlyHarm = i.trialPpu !== null && i.trialPpu < 0 && i.settledUnits > 0;
  const v = judge({ baselinePpu: i.baselinePpu, trialPpu: i.trialPpu, settledUnits: i.settledUnits, windowClosed: i.windowClosed, earlyHarm });
  if (v === "pending") return "pending";
  if (v === "keep") return "keep";
  if (earlyHarm) return "early_harm";
  // Window closed with no settled sale: inconclusive (rest) rather than a restore on no evidence.
  if (i.windowClosed && i.settledUnits === 0) return "inconclusive";
  return "revert";
}

export async function runPriceAutoJudgeSite(deps: PriceAutoDeps, b: Record<string, unknown>): Promise<AutoResult> {
  const service = deps.service;
  const nowMs = (deps.now ?? Date.now)();
  const dryRun = b.dry_run === true;
  const includeTest = b.include_test === true;
  const limit = Math.max(1, Math.min(50, Math.floor(num(b.limit) ?? 20)));
  const errors: string[] = [];
  const items: Array<Record<string, unknown>> = [];
  let q = service.from(TRIALS_TABLE).select(TRIAL_COLUMNS + ", ebay_item_id")
    .eq("kind", "forward").eq("channel", "site").eq("lever", "site_price").eq("status", "live");
  if (!includeTest) q = q.eq("is_test", false);
  const tr = await q.order("written_at", { ascending: true }).limit(200);
  if (tr.error) {
    const health = dryRun ? null : await writePriceOptimizeHealthNote(service, { reason: "site judge failed: trials unreadable", failures: [errMsg(tr.error)] }, nowMs);
    return { status: 500, body: { ok: false, mode: PRICE_AUTO_APPLY_MODE, action: "judge_site", error: "trials_unavailable", detail: errMsg(tr.error), health } };
  }
  const windowDays = windowFor("price") ?? 21;
  const readbackFails: string[] = [];
  for (const t of Array.isArray(tr.data) ? tr.data : []) {
    if (items.length >= limit) break;
    const startMs = Date.parse(str(t.written_at));
    if (!Number.isFinite(startMs)) continue;
    const endMs = Math.min(nowMs, startMs + windowDays * DAY_MS);
    const windowClosed = nowMs >= startMs + windowDays * DAY_MS;
    const win = await siteProfitWindow(service, str(t.sku), startMs, endMs);
    if (!win) {
      items.push({ trial_id: t.id, sku: t.sku, lever: t.lever, result: "site_orders_unreadable" });
      errors.push(str(t.id) + " site orders unreadable");
      continue;
    }
    let baselinePpu = num(t.profit_per_unit_before);
    if (baselinePpu === null) {
      const bl = await siteProfitWindow(service, str(t.sku), startMs - PROFIT_DAYS * DAY_MS, startMs);
      baselinePpu = bl && bl.profitPerUnitCents !== null ? bl.profitPerUnitCents / 100 : null;
    }
    const trialPpu = win.profitPerUnitCents === null ? null : win.profitPerUnitCents / 100;
    const settledUnits = win.profitPerUnitCents === null ? 0 : win.units;
    const v = siteVerdict({ baselinePpu, trialPpu, settledUnits, windowClosed });
    if (v === "pending") {
      items.push({ trial_id: t.id, sku: t.sku, lever: t.lever, verdict: "pending", trial_ppu: trialPpu, settled_units: settledUnits });
      continue;
    }
    const item = await closeTrial(deps, t, v, trialPpu, win.units, str(t.experiment_id) || null, nowMs, dryRun, errors, readbackFails);
    item.baseline_ppu = baselinePpu;
    item.trial_ppu = trialPpu;
    items.push(item);
    // The site experiment is judged here on site orders (the nightly eBay evaluator reads eBay orders only).
    if (!dryRun && t.experiment_id && (item.result === "champion" || item.result === "rest" || item.result === "restored" || item.result === "edited_elsewhere" || item.result === "already_restored")) {
      const status = v === "keep" ? "kept" : v === "inconclusive" ? "inconclusive" : "reverted";
      const outcome = v === "keep" ? "keep" : v === "inconclusive" ? "inconclusive" : "revert";
      const { error } = await service.from("brain_experiments").update({
        status, outcome, closed_reason: "site_judge" + (v === "early_harm" ? ":early_harm" : ""), status_note: "brain/54 site judge on site orders",
        metrics_after: { source: "site_orders", profit_per_unit_cents: win.profitPerUnitCents, window_units: win.units, window_orders: win.orders, baseline_profit_per_unit_cents: baselinePpu === null ? null : Math.round(baselinePpu * 100) },
      }).eq("id", t.experiment_id).eq("status", "active"); // only active -> kept/reverted/inconclusive is a legal move
      if (error) errors.push(str(t.id) + " experiment_close: " + errMsg(error));
    }
  }
  let health: unknown = null;
  if (!dryRun && (readbackFails.length || errors.length)) {
    health = await writePriceOptimizeHealthNote(service, { reason: readbackFails.length ? "site restore write or read-back failed" : "site judge step errors", skus: readbackFails, failures: errors }, nowMs);
  }
  return { status: 200, body: { ok: errors.length === 0, mode: PRICE_AUTO_APPLY_MODE, action: "judge_site", dry_run: dryRun, judged: items.length, items, ...(errors.length ? { errors } : {}), ...(health ? { health } : {}) } };
}

// ---------------------------------------------------------------------------
// Action: restore (explicit, e.g. the live smoke cleanup)
// ---------------------------------------------------------------------------

export async function runPriceAutoRestore(deps: PriceAutoDeps, b: Record<string, unknown>): Promise<AutoResult> {
  const service = deps.service;
  const nowMs = (deps.now ?? Date.now)();
  const trialId = str(b.trial_id);
  const dryRun = b.dry_run === true;
  const base = { action: "restore", trial_id: trialId, dry_run: dryRun };
  if (!UUID_RE.test(trialId)) return { status: 400, body: { ok: false, mode: PRICE_AUTO_APPLY_MODE, ...base, error: "invalid_trial_id", reason: "trial_id must be a brain_price_offer_trials uuid." } };
  const r = await service.from(TRIALS_TABLE).select(TRIAL_COLUMNS + ", ebay_item_id").eq("id", trialId).maybeSingle();
  if (r.error || !r.data) return refusal("trial_not_found", "Could not read that trial.", { ...base, detail: r.error ? errMsg(r.error) : "missing" });
  const t = r.data;
  if (t.kind !== "forward" || !["live", "readback_failed", "written"].includes(str(t.status))) {
    return refusal("trial_not_restorable", "Only a live forward trial can be restored.", { ...base, trial_status: t.status });
  }
  if (!isLever(t.lever)) return refusal("lever_invalid", "The trial lever is not a plan 54 lever.", base);
  const gate = await loadRestoreGate(service, t.lever, nowMs);
  if (!gate.ok) return refusal(gate.code, gate.reason, base);
  if (dryRun) return { status: 200, body: { ok: true, mode: PRICE_AUTO_APPLY_MODE, ...base, would_restore: true, sku: t.sku, lever: t.lever, restore_to: t.before_value } };
  const errors: string[] = [];
  const out = await restoreLever(deps, t, valueFromJson(t.lever, t.before_value), "explicit_restore", nowMs, errors);
  if (!out.ok) return refusal(out.code, "The restore did not complete.", { ...base, detail: out.detail, ...(errors.length ? { bookkeeping_errors: errors } : {}) });
  if (out.restored || out.skipped === "already_restored") {
    await patchTrial(service, t.id, { status: "restored", restored_at: isoAt(nowMs), skip_reason: out.skipped ?? null }, errors);
    if (t.experiment_id) {
      const { error } = await service.from("brain_experiments").update({ status: "cancelled", status_note: "price_auto_apply_restore" }).eq("id", t.experiment_id).in("status", ["proposed", "active"]);
      if (error) errors.push("experiment_cancel_failed: " + errMsg(error));
    }
  }
  return {
    status: 200,
    body: { ok: true, mode: PRICE_AUTO_APPLY_MODE, ...base, sku: t.sku, lever: t.lever, restored: out.restored, skipped: out.skipped ?? null, read_back: out.readBack, restore_trial_id: out.restoreTrialId, ...(errors.length ? { bookkeeping_errors: errors } : {}) },
  };
}

// ---------------------------------------------------------------------------
// Entry
// ---------------------------------------------------------------------------

/** brain-safe-act price_auto_apply entry (caller already checked the cron secret / exact service key). */
export async function runPriceAutoApply(deps: PriceAutoDeps, body: unknown): Promise<AutoResult> {
  const b = body && typeof body === "object" && !Array.isArray(body) ? body as Record<string, unknown> : {};
  const action = str(b.action) || "write";
  try {
    if (action === "write") return await runPriceAutoWrite(deps, b);
    if (action === "settle") return await runPriceAutoSettle(deps, b);
    if (action === "judge_site") return await runPriceAutoJudgeSite(deps, b);
    if (action === "restore") return await runPriceAutoRestore(deps, b);
    return { status: 400, body: { ok: false, mode: PRICE_AUTO_APPLY_MODE, error: "invalid_action", reason: 'action must be "write", "settle", "judge_site" or "restore".' } };
  } catch (e) {
    const nowMs = (deps.now ?? Date.now)();
    const health = await writePriceOptimizeHealthNote(deps.service, { reason: "price_auto_apply " + action + " threw", failures: [errMsg(e)] }, nowMs);
    return { status: 500, body: { ok: false, mode: PRICE_AUTO_APPLY_MODE, action, error: "price_auto_apply_failed", detail: clip(errMsg(e), 500), health } };
  }
}
