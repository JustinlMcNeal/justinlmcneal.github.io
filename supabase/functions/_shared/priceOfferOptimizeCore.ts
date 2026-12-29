// KK Brain price, ads, and Best Offer optimizer -- pure rules (brain/54-price-ads-offer-optimizer phase 3).
// Pure module: no Deno, no URL imports, no node: imports, no I/O, no network, no model.
// Only import: the plan 16 floor math (relative, works under Deno and Node 24 type stripping).
// Money is integer cents unless a name ends in Usd. Ad rates are percent points (8 = 8%).

import { conservativeLabelUsd, EBAY_FIXED_FEE_USD, EBAY_FVF_RATE, evaluatePriceFloor, HARD_PROFIT_BAR_USD, minPriceForProfit } from "./brainPriceFloor.ts";

// ---------- Constants (README Locked decisions, audit 2026-12-13) ----------

export const LEVERS = ["ebay_price", "ebay_ads", "ebay_best_offer", "site_price"] as const;
export type Lever = typeof LEVERS[number];
export type Channel = "ebay" | "site";

export const LEVER_CHANNEL: Record<Lever, Channel> = { ebay_price: "ebay", ebay_ads: "ebay", ebay_best_offer: "ebay", site_price: "site" };
/** brain_experiments lever names; site price uses platform "site". */
export const EXPERIMENT_LEVER: Record<Lever, { lever: string; platform: string }> = {
  ebay_price: { lever: "price", platform: "ebay" },
  ebay_ads: { lever: "ads", platform: "ebay" },
  ebay_best_offer: { lever: "ship_offer", platform: "ebay" },
  site_price: { lever: "price", platform: "site" },
};
export const LEVER_FLAG: Record<Lever, string> = {
  ebay_price: "ebay_price_optimize_auto",
  ebay_ads: "ebay_ads_optimize_auto",
  ebay_best_offer: "ebay_best_offer_optimize_auto",
  site_price: "site_price_optimize_auto",
};
export const AMAZON_FLAG = "amazon_price_optimize_auto";
export const DAILY_CAPS: Record<Lever, number> = { ebay_price: 3, ebay_ads: 2, ebay_best_offer: 2, site_price: 2 };
export const NIGHTLY_WRITE_CAP = 3;

export const MIN_MARGIN_USD = HARD_PROFIT_BAR_USD;
export const MIN_MARGIN_LANDED_PCT = 0.10;
export const PROFIT_BAR_USD = 2;
export const MAX_PRICE_MOVE_PCT = 0.10;
export const DEFAULT_STEP_PCT = 0.05;

export const AD_MIN_PCT = 2;
export const AD_MAX_PCT = 10;
export const AD_RAISE_STEP_PCT = 2;
export const AD_LOWER_STEP_PCT = 2;
export const AD_EXPOSURE_HEADROOM_PCT = 0.10;

export const LEVER_CHURN_DAYS = 14;
export const TEXT_CHANGE_SKIP_DAYS = 7;
export const CHAMPION_REST_DAYS = 14;

/** Conservative card-processing allowance for the KK site floor (no eBay fees on site). */
export const SITE_FEE_RATE = 0.029;
export const SITE_FIXED_FEE_USD = 0.30;

// Post-close hardening (2026-12-13): the three ids previously listed here (4743005716017, 4742943564017,
// 4813202156017) do not exist on eBay. The coin ads live in shared campaign 168415840017 "KK Promoted General",
// where only the coin listings are frozen; other listings in it stay changeable within the caps.
export const PROTECTED_CAMPAIGN_IDS: readonly string[] = [];
export const SHARED_COIN_CAMPAIGN_ID = "168415840017";
export const PROTECTED_COIN_LISTING_IDS: readonly string[] = [];
export const PROTECTED_COIN_SKUS: readonly string[] = ["KK-0025", "KK-0034", "KK-0034B", "KK-0054"];
export const PROMOTION_MARKETPLACE_SUFFIX = "@EBAY_US";

/** Promotion ids are compared with the @EBAY_US marketplace suffix (eBay 404s on bare ids). */
export function normalizePromotionId(id: unknown): string {
  const s = String(id ?? "").trim();
  if (!s) return "";
  return s.includes("@") ? s.toUpperCase().replace(/^([^@]+)@/, (_, a) => a + "@") : s + PROMOTION_MARKETPLACE_SUFFIX;
}

/** Coin listings protected by listing id or SKU, independent of any promo or campaign read. */
export function isProtectedCoinListing(listingId: unknown, ...skus: unknown[]): boolean {
  const l = String(listingId ?? "").trim();
  if (l && PROTECTED_COIN_LISTING_IDS.includes(l)) return true;
  return skus.some((s) => PROTECTED_COIN_SKUS.includes(String(s ?? "").trim().toUpperCase()));
}
export const PROTECTED_PROMOTION_IDS: readonly string[] = ["1616568917307", "1616568972607"];

export const RETRY_EXTRA_ATTEMPTS = 2;
export const RETRY_BASE_MS = 1000;

const DAY_MS = 86_400_000;
const isNum = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
const r2 = (n: number): number => Math.round(n * 100) / 100;

// ---------- Floor ----------

export function minMarginUsd(landedUsd: number): number {
  return r2(Math.max(MIN_MARGIN_USD, MIN_MARGIN_LANDED_PCT * landedUsd));
}

function resolveConservativeLabel(a: FloorArgs): number | null {
  // The envelope rule is eBay-only; site orders never ship by eBay Standard Envelope.
  return conservativeLabelUsd(a.weightG ?? null, a.labelUsd ?? null, a.paidLabelUsd ?? null, a.channel === "site" ? null : a);
}

export interface FloorArgs {
  channel: Channel;
  landedUsd: number | null | undefined;
  labelUsd?: number | null;
  paidLabelUsd?: number | null;
  weightG?: number | null;
  /** Standard Envelope rule (brainPriceFloor LabelShipContext). */
  standardEnvelope?: boolean | null;
  quantity?: number | null;
  envelopePaidUsd?: number | null;
  /** eBay ad rate percent at the price being tested (0 = no ad). */
  adPct?: number | null;
}

/** Hard floor in cents: lowest price that leaves the minimum margin after all costs. Null = refuse. */
export function hardFloorCents(a: FloorArgs): number | null {
  if (!isNum(a.landedUsd) || a.landedUsd < 0) return null;
  const label = resolveConservativeLabel(a);
  if (label == null) return null;
  const margin = minMarginUsd(a.landedUsd);
  if (a.channel === "site") {
    const raw = (margin + SITE_FIXED_FEE_USD + label + a.landedUsd) / (1 - SITE_FEE_RATE);
    return Math.ceil(raw * 100 - 1e-9);
  }
  const adPct = isNum(a.adPct) ? a.adPct : 0;
  if (adPct < 0) return null;
  const p = minPriceForProfit({ landed: a.landedUsd, label, adPct, targetProfit: margin, weightG: a.weightG ?? null, standardEnvelope: a.channel === "site" ? null : (a.standardEnvelope ?? null), quantity: a.quantity ?? null, envelopePaidUsd: a.envelopePaidUsd ?? null });
  return p == null ? null : Math.round(p * 100);
}

export interface FloorCheck { ok: boolean; reason: "ok" | "missing_landed" | "missing_label" | "below_floor" | "invalid_price"; floorCents: number | null; profitUsd: number | null; }

export function checkFloor(priceCents: number, a: FloorArgs): FloorCheck {
  if (!isNum(priceCents) || priceCents <= 0) return { ok: false, reason: "invalid_price", floorCents: null, profitUsd: null };
  if (!isNum(a.landedUsd) || a.landedUsd < 0) return { ok: false, reason: "missing_landed", floorCents: null, profitUsd: null };
  const floor = hardFloorCents(a);
  if (floor == null) return { ok: false, reason: "missing_label", floorCents: null, profitUsd: null };
  let profit: number | null = null;
  if (a.channel === "ebay") {
    const f = evaluatePriceFloor({ priceCents, adPct: a.adPct ?? 0, label: resolveConservativeLabel(a), weightG: a.weightG ?? null, landed: a.landedUsd, standardEnvelope: a.standardEnvelope ?? null, quantity: a.quantity ?? null, envelopePaidUsd: a.envelopePaidUsd ?? null });
    profit = f.profit;
  } else {
    const label = resolveConservativeLabel(a) ?? 0;
    const price = priceCents / 100;
    profit = r2(price * (1 - SITE_FEE_RATE) - SITE_FIXED_FEE_USD - label - a.landedUsd);
  }
  return { ok: priceCents >= floor, reason: priceCents >= floor ? "ok" : "below_floor", floorCents: floor, profitUsd: profit };
}

// ---------- Eligibility ----------

export interface Candidate {
  sku: string;
  channel: Channel;
  active: boolean;
  priceCents: number | null;
  qty: number | null;
  /** eBay only. Null/undefined fails closed. */
  doNotList?: boolean | null;
  backorder?: boolean | null;
  siteOnly?: boolean | null;
  listingId?: string | null;
  offerId?: string | null;
  /** Any open real experiment on the SKU (any lever, incl. plan 49 title). */
  openExperiment?: boolean | null;
  lastTextChangeAt?: string | null;
  /** ISO timestamp of the last change per lever. */
  lastLeverChangeAt?: Partial<Record<Lever, string | null>>;
  /** Live price is under the plan 65 hard floor. Nightly rank prefers these raises. */
  underFloor?: boolean | null;
  campaignIds?: string[] | null;
  promotionIds?: string[] | null;
  adPct?: number | null;
  score?: number | null;
  profitPerUnit90?: number | null;
  champion?: boolean;
  nextChallengeAt?: string | null;
}

export type SkipReason =
  | "flag_off" | "do_not_list" | "backorder" | "inactive" | "no_listing" | "no_stock" | "no_price"
  | "open_experiment" | "recent_text_change" | "protected_promo";

export function isProtected(c: Pick<Candidate, "campaignIds" | "promotionIds"> & Partial<Pick<Candidate, "listingId" | "sku">>): boolean {
  if (isProtectedCoinListing(c.listingId, c.sku)) return true;
  const promos = PROTECTED_PROMOTION_IDS.map(normalizePromotionId);
  return (c.campaignIds ?? []).some((id) => PROTECTED_CAMPAIGN_IDS.includes(String(id)))
    || (c.promotionIds ?? []).some((id) => promos.includes(normalizePromotionId(id)));
}

export function isWithinDays(iso: string | null | undefined, days: number, nowMs: number): boolean {
  if (!iso) return false;
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return true; // unparseable timestamp fails closed (treat as recent)
  return nowMs - t < days * DAY_MS;
}

/** Channel eligibility. flagOn is the channel's flag (any lever flag for eBay). Fails closed. */
export function eligibility(c: Candidate, flagOn: boolean, nowMs: number): { eligible: boolean; reasons: SkipReason[] } {
  const reasons: SkipReason[] = [];
  if (!flagOn) reasons.push("flag_off");
  if (c.channel === "ebay" && c.doNotList !== false) reasons.push("do_not_list");
  if (c.backorder === true || (c.channel === "ebay" && c.siteOnly === true)) reasons.push("backorder");
  if (!c.active) reasons.push("inactive");
  if (c.channel === "ebay" && !c.listingId && !c.offerId) reasons.push("no_listing");
  if (!isNum(c.qty) || c.qty <= 0) reasons.push("no_stock");
  if (!isNum(c.priceCents) || c.priceCents <= 0) reasons.push("no_price");
  if (c.openExperiment !== false) reasons.push("open_experiment");
  if (isWithinDays(c.lastTextChangeAt, TEXT_CHANGE_SKIP_DAYS, nowMs)) reasons.push("recent_text_change");
  if (isProtected(c)) reasons.push("protected_promo");
  return { eligible: reasons.length === 0, reasons };
}

export function leverInChurn(c: Candidate, lever: Lever, nowMs: number): boolean {
  return isWithinDays(c.lastLeverChangeAt?.[lever] ?? null, LEVER_CHURN_DAYS, nowMs);
}

// ---------- Ranking ----------

export function championDue(c: Candidate, nowMs: number): boolean {
  if (!c.champion) return false;
  const t = c.nextChallengeAt ? Date.parse(c.nextChallengeAt) : NaN;
  return Number.isFinite(t) && t <= nowMs;
}

/** Non-champions by lowest score, then lowest 90-day profit per unit; then due champions. Resting champions drop. */
export function rankCandidates<T extends Candidate>(list: T[], nowMs: number): T[] {
  const num = (n: number | null | undefined) => (isNum(n) ? n : Number.POSITIVE_INFINITY);
  const cmp = (a: T, b: T) => Number(b.underFloor === true) - Number(a.underFloor === true) || num(a.score) - num(b.score) || num(a.profitPerUnit90) - num(b.profitPerUnit90) || a.sku.localeCompare(b.sku);
  const fresh = list.filter((c) => !c.champion).sort(cmp);
  const due = list.filter((c) => championDue(c, nowMs)).sort(cmp);
  return [...fresh, ...due];
}

// ---------- Caps ----------

export interface CapState { writesTonight: number; perLeverToday: Partial<Record<Lever, number>>; }

export function capAllows(lever: Lever, s: CapState): boolean {
  if (s.writesTonight >= NIGHTLY_WRITE_CAP) return false;
  return (s.perLeverToday[lever] ?? 0) < DAILY_CAPS[lever];
}

// ---------- Price ----------

export interface PriceTargetInput {
  channel: Channel;
  priceCents: number;
  units90: number;
  profitPerUnit90: number | null;
  /** Own recent sold price (or stored comps) in cents, if known. */
  recentSoldCents?: number | null;
  floor: FloorArgs;
}
export interface PriceTarget { action: "lower" | "raise" | "hold"; newPriceCents: number; floorCents: number | null; reason: string; }

export function maxMoveCents(priceCents: number): number {
  return Math.max(1, Math.floor(priceCents * MAX_PRICE_MOVE_PCT));
}

export function priceTarget(i: PriceTargetInput): PriceTarget {
  const floor = hardFloorCents(i.floor);
  const cur = i.priceCents;
  if (floor == null) return { action: "hold", newPriceCents: cur, floorCents: null, reason: "floor_refused" };
  const ppu = isNum(i.profitPerUnit90) ? i.profitPerUnit90 : null;
  const sold = isNum(i.recentSoldCents) && i.recentSoldCents > 0 ? i.recentSoldCents : null;
  const cap = maxMoveCents(cur);
  if (cur < floor) {
    const step = Math.max(1, Math.min(cap, floor - cur));
    const next = cur + step;
    return { action: "raise", newPriceCents: next, floorCents: floor, reason: "under_floor" };
  }
  if (ppu == null || ppu < PROFIT_BAR_USD) return { action: "hold", newPriceCents: cur, floorCents: floor, reason: "thin_profit" };
  let dir: "lower" | "raise" | null = null;
  if (i.units90 > 0 && sold != null && sold > cur) dir = "raise";
  else if (i.units90 > 0 && sold != null && sold < cur && sold >= floor) dir = "lower";
  if (!dir) return { action: "hold", newPriceCents: cur, floorCents: floor, reason: "no_signal" };
  let step: number;
  if (dir === "raise") step = Math.min(cap, (sold as number) - cur);
  else step = Math.min(cap, cur - (sold as number));
  step = Math.max(1, Math.min(step, cap));
  let next = dir === "raise" ? cur + step : cur - step;
  if (next < floor) next = floor;
  if (dir === "lower" && next >= cur) return { action: "hold", newPriceCents: cur, floorCents: floor, reason: "at_floor" };
  if (Math.abs(next - cur) > cap) return { action: "hold", newPriceCents: cur, floorCents: floor, reason: "move_cap" };
  return { action: dir, newPriceCents: next, floorCents: floor, reason: dir === "raise" ? "sold_above" : "sold_below" };
}

// ---------- Ads ----------

export interface AdInput {
  currentPct: number;
  priceCents: number;
  profitPerUnit90: number | null;
  adCost90Usd?: number | null;
  advertisedProfit90Usd?: number | null;
  trafficEvidence?: boolean;
  /** Sum of ad rates over advertised active listings now, and at go-live baseline. */
  exposureSumPct: number;
  exposureBaselinePct: number | null;
  floor: Omit<FloorArgs, "adPct" | "channel">;
  campaignIds?: string[] | null;
  promotionIds?: string[] | null;
}
export interface AdDecision { action: "remove" | "set" | "hold"; newPct: number; route: "remove_listing_ad" | "set_listing_ad" | null; reason: string; }

export function exposureCapPct(baselinePct: number | null): number | null {
  return isNum(baselinePct) ? r2(baselinePct * (1 + AD_EXPOSURE_HEADROOM_PCT)) : null;
}

export function adDecision(a: AdInput): AdDecision {
  const hold = (reason: string): AdDecision => ({ action: "hold", newPct: a.currentPct, route: null, reason });
  if (isProtected(a)) return hold("protected_promo");
  const cur = isNum(a.currentPct) ? a.currentPct : 0;
  const ppu = isNum(a.profitPerUnit90) ? a.profitPerUnit90 : null;
  const adCost = isNum(a.adCost90Usd) ? a.adCost90Usd : 0;
  const advProfit = isNum(a.advertisedProfit90Usd) ? a.advertisedProfit90Usd : null;
  const shouldLower = cur > 0 && ((ppu != null && ppu < PROFIT_BAR_USD) || (advProfit != null && adCost > advProfit));
  if (shouldLower) {
    const next = r2(cur - AD_LOWER_STEP_PCT);
    if (next < AD_MIN_PCT) return { action: "remove", newPct: 0, route: "remove_listing_ad", reason: "lower_to_off" };
    return { action: "set", newPct: next, route: "set_listing_ad", reason: "lower" };
  }
  if (!a.trafficEvidence) return hold("no_traffic_evidence");
  if (cur > AD_MAX_PCT - AD_RAISE_STEP_PCT) return hold("at_ad_max");
  const next = cur <= 0 ? AD_MIN_PCT : r2(cur + AD_RAISE_STEP_PCT);
  if (next > AD_MAX_PCT) return hold("at_ad_max");
  const capPct = exposureCapPct(a.exposureBaselinePct);
  if (capPct == null) return hold("no_exposure_baseline");
  if (a.exposureSumPct + (next - cur) > capPct) return hold("exposure_cap");
  const fl = checkFloor(a.priceCents, { ...a.floor, channel: "ebay", adPct: next });
  if (!fl.ok) return hold("floor_at_new_rate");
  return { action: "set", newPct: next, route: "set_listing_ad", reason: "raise" };
}

/** A positive rate must sit within 2..10 (raises) and never be a 0 bid on set_listing_ad. */
export function validAdWrite(route: string, pct: number): boolean {
  if (route === "remove_listing_ad") return pct === 0;
  if (route === "set_listing_ad") return isNum(pct) && pct >= AD_MIN_PCT && pct > 0;
  return false;
}

// ---------- Best Offer ----------

export interface OfferTerms { ok: boolean; enabled: boolean; autoAcceptCents: number | null; autoDeclineCents: number | null; reason: string; }

/** Settings only. Auto-accept at or above floor and below list; auto-decline at floor and below auto-accept. */
export function bestOfferTerms(priceCents: number, floor: FloorArgs): OfferTerms {
  const f = hardFloorCents({ ...floor, channel: "ebay" });
  if (f == null) return { ok: false, enabled: false, autoAcceptCents: null, autoDeclineCents: null, reason: "floor_refused" };
  if (f >= priceCents - 1) return { ok: false, enabled: false, autoAcceptCents: null, autoDeclineCents: null, reason: "floor_too_close" };
  let accept = Math.max(f + 1, Math.round(priceCents * 0.9));
  if (accept >= priceCents) accept = priceCents - 1;
  const decline = f;
  if (!(accept >= f && accept < priceCents && decline <= accept - 1 && decline >= f)) {
    return { ok: false, enabled: false, autoAcceptCents: null, autoDeclineCents: null, reason: "terms_invalid" };
  }
  return { ok: true, enabled: true, autoAcceptCents: accept, autoDeclineCents: decline, reason: "ok" };
}

export function offerTermsValid(t: { autoAcceptCents: number | null; autoDeclineCents: number | null }, priceCents: number, floorCents: number): boolean {
  if (t.autoAcceptCents != null && (t.autoAcceptCents < floorCents || t.autoAcceptCents >= priceCents)) return false;
  if (t.autoDeclineCents != null && (t.autoDeclineCents < floorCents || (t.autoAcceptCents != null && t.autoDeclineCents >= t.autoAcceptCents))) return false;
  return true;
}

// ---------- Lever choice ----------

export interface LeverContext {
  flags: Partial<Record<Lever, boolean>>;
  caps: CapState;
  awayMode: boolean;
  nowMs: number;
  /** eBay Best Offer currently on with valid terms. */
  bestOfferOk?: boolean;
  adDecision?: AdDecision | null;
  priceTarget?: PriceTarget | null;
}

export function leverAllowedInAway(lever: Lever): boolean {
  return lever === "ebay_best_offer";
}

function leverOpen(c: Candidate, lever: Lever, ctx: LeverContext): boolean {
  if (LEVER_CHANNEL[lever] !== c.channel) return false;
  if (ctx.flags[lever] !== true) return false;
  if (ctx.awayMode && !leverAllowedInAway(lever)) return false;
  if (!capAllows(lever, ctx.caps)) return false;
  if (leverInChurn(c, lever, ctx.nowMs)) return false;
  if (lever === "ebay_ads" && isProtected(c)) return false;
  if (lever === "ebay_price" && isProtected(c)) return false;
  return true;
}

/** One lever per SKU per write. eBay order: ads lower (stops loss), price, Best Offer, ads raise. */
export function chooseLever(c: Candidate, ctx: LeverContext): Lever | null {
  if (c.channel === "site") {
    return leverOpen(c, "site_price", ctx) && ctx.priceTarget && ctx.priceTarget.action !== "hold" ? "site_price" : null;
  }
  const ad = ctx.adDecision ?? null;
  const adLower = ad && ad.action !== "hold" && (ad.reason === "lower" || ad.reason === "lower_to_off");
  if (adLower && leverOpen(c, "ebay_ads", ctx)) return "ebay_ads";
  if (ctx.priceTarget && ctx.priceTarget.action !== "hold" && leverOpen(c, "ebay_price", ctx)) return "ebay_price";
  if (ctx.bestOfferOk === false && leverOpen(c, "ebay_best_offer", ctx)) return "ebay_best_offer";
  if (ad && ad.action === "set" && ad.reason === "raise" && leverOpen(c, "ebay_ads", ctx)) return "ebay_ads";
  return null;
}

// ---------- Channel separation ----------

const EBAY_FIELDS = new Set(["ebay_price_cents", "ebay_ad_rate_pct", "ebay_best_offer_enabled", "ebay_best_offer_auto_accept_cents", "ebay_best_offer_auto_decline_cents"]);
const SITE_FIELDS = new Set(["price"]);

/** True when a write patch only touches its own channel's columns. eBay never writes products.price. */
export function channelSeparated(lever: Lever, patch: Record<string, unknown>): boolean {
  const keys = Object.keys(patch);
  if (keys.length === 0) return false;
  const allowed = LEVER_CHANNEL[lever] === "ebay" ? EBAY_FIELDS : SITE_FIELDS;
  return keys.every((k) => allowed.has(k));
}

// ---------- Fingerprints, lost values ----------

export function normValue(lever: Lever, value: unknown): string {
  if (lever === "ebay_best_offer" && value && typeof value === "object") {
    const v = value as Record<string, unknown>;
    return [v.enabled ? 1 : 0, v.autoAcceptCents ?? "", v.autoDeclineCents ?? ""].join("/");
  }
  if (isNum(value)) return lever === "ebay_ads" ? r2(value).toFixed(2) : String(Math.round(value));
  return String(value ?? "");
}

export function writeFingerprint(sku: string, lever: Lever, value: unknown): string {
  return [String(sku).trim().toUpperCase(), lever, normValue(lever, value)].join("|");
}

export function isDuplicateWrite(fp: string, prior: Iterable<string>): boolean {
  for (const p of prior) if (p === fp) return true;
  return false;
}

export function isLostValue(lost: Array<{ lever: Lever; value: unknown }>, lever: Lever, value: unknown): boolean {
  const n = normValue(lever, value);
  return lost.some((l) => l.lever === lever && normValue(lever, l.value) === n);
}

// ---------- Judge, restore, champion ----------

export type Verdict = "keep" | "restore" | "pending";

export interface JudgeInput {
  baselinePpu: number | null;
  trialPpu: number | null;
  settledUnits: number;
  minUnits?: number;
  windowClosed: boolean;
  revert?: boolean;
  earlyHarm?: boolean;
}

/** Keep only when settled profit per unit beats baseline and is not negative. */
export function judge(j: JudgeInput): Verdict {
  if (j.revert || j.earlyHarm) return "restore";
  if (isNum(j.trialPpu) && j.trialPpu < 0) return "restore";
  if (!j.windowClosed) return "pending";
  if ((j.settledUnits ?? 0) < (j.minUnits ?? 1) || !isNum(j.trialPpu)) return "restore";
  const base = isNum(j.baselinePpu) ? j.baselinePpu : 0;
  return j.trialPpu > base ? "keep" : "restore";
}

/** Restore only when the live value still equals what we wrote (someone else may have changed it). */
export function canRestore(lever: Lever, liveValue: unknown, writtenValue: unknown): boolean {
  return normValue(lever, liveValue) === normValue(lever, writtenValue);
}

export function nextChallengeAt(nowMs: number): string {
  return new Date(nowMs + CHAMPION_REST_DAYS * DAY_MS).toISOString();
}

export interface ChampionOutcome { verdict: Verdict; champion: "new" | "keep_old" | "none"; recordLost: boolean; restoreTo: "previous" | "champion" | null; nextChallengeAt: string | null; }

/** Plan 49 rules: keep stores champion and rests 14 days; a losing challenger restores the champion and is recorded lost. */
export function championOutcome(isChallenger: boolean, verdict: Verdict, nowMs: number): ChampionOutcome {
  if (verdict === "pending") return { verdict, champion: "none", recordLost: false, restoreTo: null, nextChallengeAt: null };
  if (verdict === "keep") return { verdict, champion: "new", recordLost: false, restoreTo: null, nextChallengeAt: nextChallengeAt(nowMs) };
  return isChallenger
    ? { verdict, champion: "keep_old", recordLost: true, restoreTo: "champion", nextChallengeAt: nextChallengeAt(nowMs) }
    : { verdict, champion: "none", recordLost: true, restoreTo: "previous", nextChallengeAt: null };
}

// ---------- Retry, health ----------

export function isRetryableStatus(status: number): boolean {
  return status === 429 || (status >= 500 && status <= 599);
}

/** Delay before retry number attempt (1-based extra attempt), or null when no more retries. */
export function retryDelayMs(attempt: number, status: number): number | null {
  if (!isRetryableStatus(status) || attempt < 1 || attempt > RETRY_EXTRA_ATTEMPTS) return null;
  return RETRY_BASE_MS * 2 ** (attempt - 1);
}

export function healthDedupeKey(easternDate: string): string {
  return "price-optimize-fail:" + easternDate;
}

export const FEE_NOTE = { fvfRate: EBAY_FVF_RATE, fixedFeeUsd: EBAY_FIXED_FEE_USD };

// ---------- Plan 67 data-stop closes (phase 4, old 9) ----------
/**
 * Settle action for the new closed_reason values, else null (v1 rules).
 * target_keep -> champion; neutral_keep (e.g. an ads rate cut) -> stay (value stays live, not champion, not lost);
 * neutral_revert -> restore the previous value, not lost; not_enough_traffic -> stay (neither); the next start
 * on that listing goes through the start gate like any other start.
 */
export function dataStopSettle(closedReason: unknown): "champion" | "stay" | "restore_not_lost" | null {
  const r = String(closedReason ?? "").trim().toLowerCase();
  if (r === "target_keep") return "champion";
  if (r === "neutral_keep" || r === "not_enough_traffic") return "stay";
  if (r === "neutral_revert") return "restore_not_lost";
  return null;
}
