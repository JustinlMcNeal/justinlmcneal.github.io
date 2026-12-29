// KK Brain seller-initiated offers -- pure policy (brain/42-seller-initiated-offers phase 2).
// Pure module: no Deno, no URL imports, no node: imports, no I/O, no network.
// Only import: plan 54 floor core (relative; works under Deno and Node 24 type stripping).
// Hard floor = plan 54/65 hardFloorCents (landed + 13.25% + $0.40 + ad + label, leaving max($2, 10% landed)).

import { hardFloorCents, PROTECTED_COIN_LISTING_IDS, PROTECTED_COIN_SKUS, RETRY_BASE_MS, RETRY_EXTRA_ATTEMPTS } from "./priceOfferOptimizeCore.ts";

export const ACT_FLAG = "ebay_seller_offer";
export const AUTO_FLAG = "seller_offer_auto";
export const CAP_KEY = "ebay_seller_offer";
export const DAILY_CAP_DEFAULT = 5;
export const DAILY_CAP_MAX = 10;
/** Largest first: pick the biggest discount that still clears the hard floor. */
export const DISCOUNT_STEPS: readonly number[] = [15, 10, 5];
/** eBay Negotiation API v1.1.2 (2025-10-29): EBAY_US supports only the 4-day offerDuration. */
export const OFFER_DURATION_DAYS = 4;
/** Justin 2026-12-28: counter offers from buyers are allowed. */
export const ALLOW_COUNTER_OFFER = true;
export const OFFER_MESSAGE_MAX = 2000;
export const FREQUENCY_DAYS = 4;
export const JUDGE_AFTER_DAYS = 3;
export const FROZEN_LISTING_IDS: readonly string[] = PROTECTED_COIN_LISTING_IDS;
export const FROZEN_SKUS: readonly string[] = PROTECTED_COIN_SKUS;
/** Fallback when no usable item name is available. */
export const OFFER_MESSAGE = "Hi! Thanks for your interest in our item. Here is a special discount just for you. It ships fast from our US shop, packed with care. Happy to answer any questions!";
export const RETRY_EXTRA = RETRY_EXTRA_ATTEMPTS;
export const RETRY_BASE = RETRY_BASE_MS;

const DAY_MS = 86_400_000;
const isNum = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);

// ---------- Settings / mode ----------

export type Mode = "off" | "confirm" | "auto";

export interface SettingsLike {
  acts_enabled?: unknown;
  act_type_enabled?: Record<string, unknown> | null;
  daily_caps?: Record<string, unknown> | null;
}

/** off when settings unreadable, kill switch off, or act flag not true; auto only when seller_offer_auto is true. */
export function resolveMode(s: SettingsLike | null | undefined): Mode {
  if (!s || typeof s !== "object") return "off";
  if (s.acts_enabled !== true) return "off";
  const f = s.act_type_enabled;
  if (!f || typeof f !== "object") return "off";
  if (f[ACT_FLAG] !== true) return "off";
  return f[AUTO_FLAG] === true ? "auto" : "confirm";
}

/** Daily cap from daily_caps.ebay_seller_offer: default 5, clamped to 0..10 (never above 10). */
export function resolveDailyCap(s: SettingsLike | null | undefined): number {
  const raw = s?.daily_caps?.[CAP_KEY];
  const n = typeof raw === "string" ? Number(raw) : raw;
  if (!isNum(n)) return DAILY_CAP_DEFAULT;
  return Math.max(0, Math.min(DAILY_CAP_MAX, Math.floor(n)));
}

// ---------- Dates / keys ----------

/** YYYY-MM-DD in America/New_York. */
export function easternDate(ms: number): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
}

export function idempotencyKey(listingId: string, eDate: string): string {
  return "seller-offer:" + String(listingId).trim() + ":" + eDate;
}

export function healthDedupeKey(eDate: string): string {
  return "seller-offer-fail:" + eDate;
}

// ---------- Floor / discount ----------

export function offerPriceCents(listPriceCents: number, discountPct: number, markdownPct = 0): number {
  const md = isNum(markdownPct) && markdownPct > 0 ? markdownPct : 0;
  // Floor rounding (lower buyer price) keeps the floor check conservative.
  return Math.floor((listPriceCents * (100 - md) * (100 - discountPct)) / 10000);
}

export interface FloorInputs {
  landedUsd: number | null | undefined;
  labelUsd?: number | null;
  /** Standard Envelope rule (brainPriceFloor LabelShipContext). Seller offers are single-unit. */
  standardEnvelope?: boolean | null;
  envelopePaidUsd?: number | null;
  weightG?: number | null;
  adPct?: number | null;
}

export type DiscountResult =
  | { ok: true; discountPct: number; offerPriceCents: number; floorCents: number }
  | { ok: false; reason: "invalid_price" | "missing_cost" | "below_floor"; floorCents: number | null };

/** Largest of 15/10/5% whose effective buyer price (after any running markdown) is at or above the hard floor. */
export function chooseDiscount(listPriceCents: number, f: FloorInputs, markdownPct = 0): DiscountResult {
  if (!isNum(listPriceCents) || listPriceCents <= 0) return { ok: false, reason: "invalid_price", floorCents: null };
  const floor = hardFloorCents({ channel: "ebay", landedUsd: f.landedUsd, labelUsd: f.labelUsd ?? null, weightG: f.weightG ?? null, adPct: f.adPct ?? 0, standardEnvelope: f.standardEnvelope ?? null, envelopePaidUsd: f.envelopePaidUsd ?? null });
  if (floor == null) return { ok: false, reason: "missing_cost", floorCents: null };
  for (const pct of DISCOUNT_STEPS) {
    const p = offerPriceCents(listPriceCents, pct, markdownPct);
    if (p >= floor) return { ok: true, discountPct: pct, offerPriceCents: p, floorCents: floor };
  }
  return { ok: false, reason: "below_floor", floorCents: floor };
}

// ---------- Eligibility ----------

export interface OfferCandidate {
  listingId: string;
  sku: string;
  /** true when find_eligible_items returned this listing. */
  ebayEligible: boolean;
  listPriceCents: number;
  markdownPct?: number | null;
  qty: number | null;
  /** products.ebay_do_not_list; anything but false fails closed. */
  doNotList: boolean | null | undefined;
  backorder: boolean | null | undefined;
  siteOnly?: boolean | null;
  openExperiment: boolean;
  lastOfferSentAt?: string | null;
  openOfferUntil?: string | null;
  floor: FloorInputs;
}

export type OfferSkip =
  | "not_ebay_eligible" | "do_not_list" | "backorder" | "site_only" | "no_qty" | "frozen_coin"
  | "open_experiment" | "recent_offer" | "open_offer" | "already_today" | "cap_reached"
  | "invalid_price" | "missing_cost" | "below_floor";

export function isFrozen(listingId: unknown, sku: unknown): boolean {
  const id = String(listingId ?? "").trim();
  const s = String(sku ?? "").trim().toUpperCase();
  return FROZEN_LISTING_IDS.includes(id) || FROZEN_SKUS.includes(s);
}

export function withinDays(iso: string | null | undefined, days: number, nowMs: number): boolean {
  if (!iso) return false;
  const t = Date.parse(iso);
  return Number.isFinite(t) && nowMs - t < days * DAY_MS;
}

/** Static skip reasons (cap and same-day key handled in planOffers). */
export function offerSkipReasons(c: OfferCandidate, nowMs: number): OfferSkip[] {
  const r: OfferSkip[] = [];
  if (c.ebayEligible !== true) r.push("not_ebay_eligible");
  if (c.doNotList !== false) r.push("do_not_list");
  if (c.backorder !== false) r.push("backorder");
  if (c.siteOnly === true) r.push("site_only");
  if (!isNum(c.qty) || c.qty <= 0) r.push("no_qty");
  if (isFrozen(c.listingId, c.sku)) r.push("frozen_coin");
  if (c.openExperiment !== false) r.push("open_experiment");
  if (withinDays(c.lastOfferSentAt, FREQUENCY_DAYS, nowMs)) r.push("recent_offer");
  if (c.openOfferUntil && Date.parse(c.openOfferUntil) > nowMs) r.push("open_offer");
  return r;
}

export interface PlannedOffer { listingId: string; sku: string; discountPct: number; listPriceCents: number; offerPriceCents: number; floorCents: number; key: string; }
export interface SkippedOffer { listingId: string; sku: string; reasons: OfferSkip[]; floorCents: number | null; }

export interface PlanContext {
  nowMs: number; cap: number; sentToday: number; keysToday: ReadonlySet<string>;
  /**
   * Plan 72 phase 7 (only when offer_context_enabled and plan 71 comps fresh): visit candidates in the given
   * order instead of listing-id order. Absent = today's order.
   */
  contextOrder?: boolean;
  /** Plan 72 phase 7: per-candidate step choice from chooseOfferStep. Absent = chooseDiscount (today). */
  contextChoose?: ((c: OfferCandidate) => { discount: DiscountResult | null; skip: OfferSkip | "context_at_or_below_p25" | null }) | null;
}

/** Deterministic plan: eligible listings sorted by listing id, at most cap - sentToday sends. */
export function planOffers(cands: OfferCandidate[], ctx: PlanContext): { planned: PlannedOffer[]; skipped: SkippedOffer[] } {
  const eDate = easternDate(ctx.nowMs);
  let remaining = Math.max(0, Math.min(DAILY_CAP_MAX, ctx.cap) - Math.max(0, ctx.sentToday));
  const planned: PlannedOffer[] = [];
  const skipped: SkippedOffer[] = [];
  const sorted = ctx.contextOrder === true ? [...cands] : [...cands].sort((a, b) => String(a.listingId).localeCompare(String(b.listingId)));
  for (const c of sorted) {
    const reasons = offerSkipReasons(c, ctx.nowMs);
    const key = idempotencyKey(c.listingId, eDate);
    if (ctx.keysToday.has(key)) reasons.push("already_today");
    if (reasons.length) { skipped.push({ listingId: c.listingId, sku: c.sku, reasons, floorCents: null }); continue; }
    let d: DiscountResult;
    if (ctx.contextChoose) {
      const cc = ctx.contextChoose(c);
      if (cc.skip) { skipped.push({ listingId: c.listingId, sku: c.sku, reasons: [cc.skip as OfferSkip], floorCents: null }); continue; }
      d = cc.discount ?? chooseDiscount(c.listPriceCents, c.floor, c.markdownPct ?? 0);
    } else d = chooseDiscount(c.listPriceCents, c.floor, c.markdownPct ?? 0);
    if (!d.ok) { skipped.push({ listingId: c.listingId, sku: c.sku, reasons: [d.reason], floorCents: d.floorCents }); continue; }
    if (remaining <= 0) { skipped.push({ listingId: c.listingId, sku: c.sku, reasons: ["cap_reached"], floorCents: d.floorCents }); continue; }
    planned.push({ listingId: c.listingId, sku: c.sku, discountPct: d.discountPct, listPriceCents: c.listPriceCents, offerPriceCents: d.offerPriceCents, floorCents: d.floorCents, key });
    remaining--;
  }
  return { planned, skipped };
}

// ---------- Send body / message ----------

/** Message must have no links, contact info, or brand/licensed names. */
export function messageIsSafe(msg: string): boolean {
  if (!msg || msg.length > 2000) return false;
  return !/https?:|www\.|\.com\b|@|\b\d{3}[-. ]?\d{3}[-. ]?\d{4}\b|karry\s*kraze|disney|pokemon|sanrio|nintendo|marvel/i.test(msg);
}

/** Brand / licensed names stripped from item names before they go into a buyer message. */
const BRAND_WORDS = /\b(karry\s*kraze|disney|pok[e\u00e9]mon|sanrio|hello\s*kitty|nintendo|marvel|star\s*wars|harry\s*potter|snoopy|peanuts|kuromi|cinnamoroll|mickey|minnie|stitch|barbie)\b/gi;

/** Short, safe item name for a buyer message: no links, contact info, brand names, SKU codes or symbols. */
export function cleanItemName(raw: unknown): string {
  let t = String(raw ?? "");
  t = t.replace(/https?:\/\/\S*|www\.\S*|\S+\.com\b|\S*@\S*/gi, " ");
  t = t.replace(/\b\d{3}[-. ]?\d{3}[-. ]?\d{4}\b/g, " ");
  t = t.replace(BRAND_WORDS, " ");
  t = t.replace(/\bKK[-_ ]?\d{3,4}[A-Z]?\b/gi, " ");
  t = t.replace(/[|\[\]{}()<>*_~#="]/g, " ");
  t = t.replace(/\s+/g, " ").replace(/^[\s,:;\-\/]+|[\s,:;\-\/]+$/g, "").trim();
  if (t.length > 60) {
    const cut = t.slice(0, 60);
    const sp = cut.lastIndexOf(" ");
    t = (sp > 20 ? cut.slice(0, sp) : cut).replace(/[\s,:;\-\/]+$/g, "");
  }
  return t;
}

const MESSAGE_TEMPLATES: ReadonlyArray<(item: string, pct: number) => string> = [
  (item, pct) => "Hi! Thanks for watching our " + item + ". Here's a special " + pct + "% off just for you. It ships fast from our US shop, packed with care. Happy to answer any questions!",
  (item, pct) => "Hello, and thanks for your interest in our " + item + "! We'd love for it to go to you, so here's " + pct + "% off, just for you. It ships quickly from the US. Feel free to reach out with any questions!",
  (item, pct) => "Thanks for checking out our " + item + "! As a thank-you, here's " + pct + "% off just for you. We pack every order with care and ship fast from our US shop. Happy to help with any questions!",
  (item, pct) => "Hi there! We saw you have your eye on our " + item + ". Here's a special " + pct + "% off, just for you. It ships fast from the US, packed with care. Let us know if you have any questions!",
];

function templateIndex(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) { h ^= seed.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return h % MESSAGE_TEMPLATES.length;
}

/** Warm, per-item offer message. Template chosen deterministically from the listing id so one listing reads the same each time. */
export function buildOfferMessage(itemName: unknown, discountPct: number, seed = ""): string {
  const item = cleanItemName(itemName);
  if (!item) return OFFER_MESSAGE;
  const msg = MESSAGE_TEMPLATES[templateIndex(String(seed || item))](item, discountPct).slice(0, OFFER_MESSAGE_MAX);
  return messageIsSafe(msg) ? msg : OFFER_MESSAGE;
}

export function buildSendBody(listingId: string, discountPct: number, message = OFFER_MESSAGE, durationDays = OFFER_DURATION_DAYS, allowCounterOffer = ALLOW_COUNTER_OFFER) {
  if (!DISCOUNT_STEPS.includes(discountPct)) throw new Error("invalid_discount");
  if (durationDays !== OFFER_DURATION_DAYS) throw new Error("invalid_duration");
  if (!messageIsSafe(message)) throw new Error("unsafe_message");
  return {
    allowCounterOffer: allowCounterOffer === true,
    message,
    offerDuration: { unit: "DAY", value: durationDays },
    offeredItems: [{ listingId: String(listingId), discountPercentage: String(discountPct), quantity: 1 }],
  };
}

// ---------- Retry ----------

export function isRetryableStatus(status: number): boolean {
  return status === 429 || (status >= 500 && status <= 599);
}

/** Backoff before extra attempt n (1-based): 1s, 2s. */
export function backoffMs(attempt: number): number {
  return RETRY_BASE * Math.pow(2, Math.max(0, attempt - 1));
}

// ---------- Judge (phase 4 uses these) ----------

export function judgeDue(sentAtIso: string | null | undefined, nowMs: number): boolean {
  if (!sentAtIso) return false;
  const t = Date.parse(sentAtIso);
  return Number.isFinite(t) && nowMs - t >= JUDGE_AFTER_DAYS * DAY_MS;
}

// ---------- Judge outcomes (brain/42-seller-initiated-offers phase 4) ----------
// Converted = an eBay order (session "ebay_*") with a line for this listing's product code, dated from the send
// to send + JUDGE_AFTER_DAYS, at or near the offer price (at most offer + max($0.50, 5%)). Profit = plan 47 true
// profit (v_order_summary_plus.profit_cents) only when every line of that order is this product (no proration)
// and the label is known; otherwise null. Earliest matching order wins. No model.

export const NEAR_PRICE_PCT = 5;
export const NEAR_PRICE_MIN_CENTS = 50;
export const JUDGE_BATCH = 50;

export interface JudgeLogRow { id: string; offer_price_cents: number | null; sent_at: string | null; }
export interface JudgeOrderLine { sessionId: string; code: string; orderDate: string | null; unitPriceCents: number | null; onlyThisProduct: boolean; profitCents: number | null; }
export interface JudgeResult { id: string; outcome: "converted" | "not_converted"; order_id: string | null; sale_price_cents: number | null; profit_cents: number | null; }

export function nearOfferPrice(unitCents: number | null | undefined, offerCents: number | null | undefined): boolean {
  if (!isNum(unitCents) || !isNum(offerCents) || unitCents <= 0 || offerCents <= 0) return false;
  return unitCents <= offerCents + Math.max(NEAR_PRICE_MIN_CENTS, Math.round((offerCents * NEAR_PRICE_PCT) / 100));
}

/** null when not yet due (under 3 days since the send); otherwise converted / not_converted. */
export function judgeOffer(row: JudgeLogRow, code: string, lines: readonly JudgeOrderLine[], nowMs: number): JudgeResult | null {
  if (!judgeDue(row.sent_at, nowMs)) return null;
  const from = Date.parse(String(row.sent_at));
  const to = from + JUDGE_AFTER_DAYS * DAY_MS;
  const c = String(code ?? "").trim().toUpperCase();
  const hits = c
    ? lines.filter((l) => {
      if (!String(l.sessionId ?? "").startsWith("ebay_")) return false;
      if (String(l.code ?? "").trim().toUpperCase() !== c) return false;
      const t = Date.parse(String(l.orderDate ?? ""));
      if (!Number.isFinite(t) || t < from || t > to) return false;
      return nearOfferPrice(l.unitPriceCents, row.offer_price_cents);
    })
    : [];
  if (!hits.length) return { id: row.id, outcome: "not_converted", order_id: null, sale_price_cents: null, profit_cents: null };
  const sorted = [...hits].sort((a, b) => (Date.parse(String(a.orderDate)) - Date.parse(String(b.orderDate))) || String(a.sessionId).localeCompare(String(b.sessionId)));
  const h = sorted[0];
  return {
    id: row.id,
    outcome: "converted",
    order_id: h.sessionId,
    sale_price_cents: isNum(h.unitPriceCents) ? Math.round(h.unitPriceCents) : null,
    profit_cents: h.onlyThisProduct && isNum(h.profitCents) ? Math.round(h.profitCents) : null,
  };
}

// ---------- Tick health (phase 4) ----------

export type TickFailureReason = "send_failed" | "tick_failed" | "judge_failed";

/** Failures from one seller_offer_auto call: the call itself, each failed send/draft, and the judge step. */
export function collectTickFailures(http: number | null, body: Record<string, unknown> | null, error: string | null): { failures: string[]; failedListings: string[]; reason: TickFailureReason | null } {
  const failures: string[] = [];
  const failedListings: string[] = [];
  let tickFailed = false;
  if (http !== 200 || !body) {
    tickFailed = true;
    failures.push("seller_offer_auto " + (http ?? "no_response") + " " + String(body?.error ?? error ?? ""));
  }
  const rawResults = body ? (body as Record<string, unknown>).results : null;
  const results = Array.isArray(rawResults) ? (rawResults as Array<Record<string, unknown>>) : [];
  for (const x of results) {
    if (x && (x.sent === false || x.drafted === false || x.log_error)) {
      failedListings.push(String(x.listing_id ?? ""));
      failures.push("listing " + String(x.listing_id ?? "") + " " + String(x.error ?? x.log_error ?? "failed").slice(0, 120));
    }
  }
  const j = body ? (body as Record<string, unknown>).judge as Record<string, unknown> | null | undefined : null;
  let judgeFailed = false;
  if (j && typeof j === "object" && j.ok === false) {
    judgeFailed = true;
    failures.push("judge " + String(j.error ?? "failed").slice(0, 160));
  }
  const reason: TickFailureReason | null = failedListings.length ? "send_failed" : tickFailed ? "tick_failed" : judgeFailed ? "judge_failed" : null;
  return { failures, failedListings, reason };
}

/** Health note only on a real (non dry_run) tick with at least one failure; dedupe is per Eastern day. */
export function shouldWriteHealth(failures: readonly string[], dryRun: boolean): boolean {
  return failures.length > 0 && !dryRun;
}
