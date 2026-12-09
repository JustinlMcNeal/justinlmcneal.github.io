// KK Brain bundles engine -- bundle draft module (brain/15-bundles-engine phase 5).
// Pure module: no I/O, no network, no eBay client, no Deno, no URL imports, no node: imports.
// Turns brain_bundle_candidates() rows (phase 3 SQL) into ONE proposal per call:
//   - "buy2_discount": a new buy-2 percent on the existing Beanies or Charms ORDER_DISCOUNT group, or
//   - "new_pack": a new 2-pack of one single SKU (create has NO auto-undo; phase 7 confirms it).
// Mix & match is never emitted (DISCOUNTS-AUDIT lock). Shipped 2-packs KK-0016B / KK-0017B / KK-0059B
// are never repriced or relisted here. Do-not-list fails closed: a product is clear ONLY when the
// caller's lookup succeeded AND its flag is exactly false. An empty set from a helper that returns
// empty-on-error (loadEbayDoNotListProductIds) is never treated as clearance: callers pass
// { ok: false } on any lookup error, and every component needs an explicit false flag.
// Math comes from brainBundleMath.ts (>= $2 profit and must beat two singles with two labels).

import { evaluateBundle, type BundleMathResult, type SaleInput } from "./brainBundleMath.ts";

/** Groups the draft may tune. Mix & match is deliberately absent. */
export const BUNDLE_GROUP_KEYS = ["beanies", "charms"] as const;
export type BundleGroupKey = (typeof BUNDLE_GROUP_KEYS)[number];
/** Mix & match ORDER_DISCOUNT promotion id (DISCOUNTS-AUDIT). Any group carrying it is refused. */
export const MIX_AND_MATCH_PROMOTION_ID = "1116382710707@EBAY_US";
/** Shipped 2-pack shells: never repriced, relisted, or proposed by this plan. */
export const LOCKED_PACK_CODES = ["KK-0016B", "KK-0017B", "KK-0059B"] as const;
/** Lever tokens. Discount token maps to "bundle" via plan 07 canonicalLever; create is new_bundle. */
export const BUNDLE_DISCOUNT_LEVER = "bundle_discount";
export const NEW_BUNDLE_LEVER = "new_bundle";
export const BUNDLE_DRAFT_THEME = "bundle_draft";
export const MAX_BUY2_PERCENT = 25;
export const DEFAULT_PERCENT_STEP = 5;

/** Row shape returned by public.brain_bundle_candidates() (phase 3). */
export interface BundleCandidateRow {
  product_id: string;
  code: string | null;
  name?: string | null;
  price?: number | string | null;
  ebay_price_cents?: number | null;
  unit_cost?: number | string | null;
  ebay_status?: string | null;
  ebay_listing_id?: string | null;
  sellable_qty?: number | string | null;
  is_virtual_bundle_parent?: boolean | null;
  live_bundle_parent_count?: number | null;
  /** Optional row-level flag; only exactly false counts as clear. */
  ebay_do_not_list?: boolean | null;
}

/** Do-not-list lookup result. ok:false (any error) refuses everything. */
export type DoNotListLookup =
  | { ok: true; flags: Record<string, boolean | null | undefined> }
  | { ok: false; error?: string };

export interface BundleGroupInput {
  key: string;
  promotionId: string;
  /** Current buy-2 percent off (e.g. 10). */
  currentPercent: number;
  /** Member product codes (KK-0001 etc). */
  memberCodes: string[];
}

export interface BundleDraftOptions {
  /** Promoted Listings ad rate as a fraction (0.10 = 10%). Required. */
  adRate: number;
  /** Ship weight in grams per product_id for ONE unit (label tier). */
  weightG?: Record<string, number | null | undefined>;
  /** "discount" | "pack" | "auto" (default auto: best discount, else best pack). */
  prefer?: "discount" | "pack" | "auto";
  /** Percent step for a buy-2 tune (default 5). */
  percentStep?: number;
  /** Override the $2 bar (passed to brainBundleMath). */
  minProfit?: number;
}

export interface BundleDraftInput {
  candidates: BundleCandidateRow[];
  doNotList: DoNotListLookup;
  groups?: BundleGroupInput[];
  options: BundleDraftOptions;
}

export interface Buy2DiscountProposal {
  kind: "buy2_discount";
  theme: typeof BUNDLE_DRAFT_THEME;
  lever: typeof BUNDLE_DISCOUNT_LEVER;
  groupKey: BundleGroupKey;
  promotionId: string;
  previousPercent: number;
  proposedPercent: number;
  /** Member the math was run on (weakest-edge member that still clears). */
  productId: string;
  code: string;
  memberCodes: string[];
  undo: "restore_previous_percent";
  math: BundleMathResult;
  dedupeKey: string;
}

export interface NewPackProposal {
  kind: "new_pack";
  theme: typeof BUNDLE_DRAFT_THEME;
  lever: typeof NEW_BUNDLE_LEVER;
  productId: string;
  code: string;
  packSize: 2;
  packPrice: number;
  /** floor(sellable_qty / 2) from get_channel_sync_available_qty; phase 7 re-reads it. */
  channelQty: number;
  qtySource: "get_channel_sync_available_qty";
  /** A new listing has no automatic undo. Never end/withdraw to undo. */
  undo: "none";
  math: BundleMathResult;
  dedupeKey: string;
}

export type BundleProposal = Buy2DiscountProposal | NewPackProposal;

export interface BundleRefusal { ref: string; reason: string }

export type BundleDraftResult =
  | { ok: true; proposal: BundleProposal; refusals: BundleRefusal[] }
  | { ok: false; reason: string; refusals: BundleRefusal[] };

const round2 = (n: number) => Math.round(n * 100) / 100;
const num = (v: unknown): number | null => {
  const n = typeof v === "string" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
};
const normCode = (c: string | null | undefined) => String(c ?? "").trim().toUpperCase().replace(/_/g, "-");
const LOCKED = new Set(LOCKED_PACK_CODES.map(normCode));

/** Fail-closed do-not-list check: clear only when lookup ok AND flag === false (row flag, if given, must agree). */
export function isDoNotListClear(row: BundleCandidateRow, lookup: DoNotListLookup): boolean {
  if (!lookup || lookup.ok !== true || !lookup.flags || typeof lookup.flags !== "object") return false;
  if (row.ebay_do_not_list !== undefined && row.ebay_do_not_list !== false) return false;
  return lookup.flags[row.product_id] === false;
}

/** Sale price in USD: eBay price cents first, else site price. */
export function rowPrice(row: BundleCandidateRow): number | null {
  const cents = num(row.ebay_price_cents);
  if (cents !== null && cents > 0) return round2(cents / 100);
  const p = num(row.price);
  return p !== null && p > 0 ? p : null;
}

/** Largest x.99 price at or below n (n >= 1), else null. */
export function priceEnding99(n: number): number | null {
  if (!Number.isFinite(n) || n < 1) return null;
  const p = Math.floor(n + 0.01) - 0.01;
  return p > 0 ? round2(p) : null;
}

function screen(row: BundleCandidateRow, lookup: DoNotListLookup): string | null {
  if (!row || typeof row.product_id !== "string" || !row.product_id) return "missing_product_id";
  if (LOCKED.has(normCode(row.code))) return "locked_shipped_pack";
  if (!isDoNotListClear(row, lookup)) return "do_not_list_not_clear";
  if (row.is_virtual_bundle_parent === true) return "is_bundle_parent";
  const qty = num(row.sellable_qty);
  if (qty === null) return "qty_unknown";
  if (qty <= 0) return "no_sellable_qty";
  return null;
}

function singleSale(row: BundleCandidateRow, o: BundleDraftOptions, price: number): SaleInput | null {
  const landed = num(row.unit_cost);
  if (landed === null || landed < 0) return null;
  return { price, adRate: o.adRate, landed, weightG: o.weightG?.[row.product_id] ?? null };
}

function pairSale(row: BundleCandidateRow, o: BundleDraftOptions, price: number): SaleInput | null {
  const landed = num(row.unit_cost);
  const w = num(o.weightG?.[row.product_id]);
  if (landed === null || landed < 0) return null;
  return { price, adRate: o.adRate, landed: round2(landed * 2), weightG: w !== null && w > 0 ? w * 2 : null };
}

function draftDiscount(input: BundleDraftInput, refusals: BundleRefusal[]): Buy2DiscountProposal | null {
  const o = input.options;
  const step = num(o.percentStep) ?? DEFAULT_PERCENT_STEP;
  const byCode = new Map<string, BundleCandidateRow>();
  for (const r of input.candidates ?? []) byCode.set(normCode(r.code), r);
  let best: Buy2DiscountProposal | null = null;
  for (const g of input.groups ?? []) {
    const key = String(g?.key ?? "").trim().toLowerCase();
    const ref = "group:" + (key || "?");
    if (g?.promotionId === MIX_AND_MATCH_PROMOTION_ID || /mix/.test(key)) { refusals.push({ ref, reason: "mix_and_match_excluded" }); continue; }
    if (!(BUNDLE_GROUP_KEYS as readonly string[]).includes(key)) { refusals.push({ ref, reason: "group_not_allowed" }); continue; }
    const cur = num(g.currentPercent);
    if (cur === null || cur < 0 || cur >= MAX_BUY2_PERCENT) { refusals.push({ ref, reason: "bad_current_percent" }); continue; }
    if (typeof g.promotionId !== "string" || !g.promotionId) { refusals.push({ ref, reason: "missing_promotion_id" }); continue; }
    const codes = Array.isArray(g.memberCodes) ? g.memberCodes : [];
    if (!codes.length) { refusals.push({ ref, reason: "no_members" }); continue; }
    // Every member must be a clean candidate: one unclear member refuses the whole group (fail closed).
    const rows: BundleCandidateRow[] = [];
    let bad: string | null = null;
    for (const c of codes) {
      const row = byCode.get(normCode(c));
      if (!row) { bad = "member_not_candidate:" + normCode(c); break; }
      const why = screen(row, input.doNotList);
      if (why) { bad = why + ":" + normCode(c); break; }
      rows.push(row);
    }
    if (bad) { refusals.push({ ref, reason: bad }); continue; }
    const proposed = Math.min(MAX_BUY2_PERCENT, cur + step);
    if (!(proposed > cur)) { refusals.push({ ref, reason: "no_percent_headroom" }); continue; }
    // The group clears only if every member clears at the proposed percent; keep the weakest edge.
    let worst: { row: BundleCandidateRow; math: BundleMathResult } | null = null;
    for (const row of rows) {
      const price = rowPrice(row);
      const s = price === null ? null : singleSale(row, o, price);
      const pair = price === null ? null : pairSale(row, o, round2(price * 2 * (1 - proposed / 100)));
      if (!s || !pair) { bad = "missing_price_or_cost:" + normCode(row.code); break; }
      const math = evaluateBundle({ bundle: pair, singles: [s, s], minProfit: o.minProfit });
      if (!math.clears) { bad = math.reason + ":" + normCode(row.code); break; }
      if (!worst || (math.edge ?? 0) < (worst.math.edge ?? 0)) worst = { row, math };
    }
    if (bad || !worst) { refusals.push({ ref, reason: bad ?? "no_math" }); continue; }
    const p: Buy2DiscountProposal = {
      kind: "buy2_discount", theme: BUNDLE_DRAFT_THEME, lever: BUNDLE_DISCOUNT_LEVER,
      groupKey: key as BundleGroupKey, promotionId: g.promotionId, previousPercent: cur, proposedPercent: proposed,
      productId: worst.row.product_id, code: normCode(worst.row.code), memberCodes: codes.map(normCode),
      undo: "restore_previous_percent", math: worst.math,
      dedupeKey: "bundle_draft:discount:" + key + ":" + cur + "->" + proposed,
    };
    if (!best || (p.math.edge ?? 0) > (best.math.edge ?? 0)) best = p;
  }
  return best;
}

function draftPack(input: BundleDraftInput, refusals: BundleRefusal[]): NewPackProposal | null {
  const o = input.options;
  let best: NewPackProposal | null = null;
  for (const row of input.candidates ?? []) {
    const ref = "pack:" + (normCode(row?.code) || row?.product_id || "?");
    const why = screen(row, input.doNotList);
    if (why) { refusals.push({ ref, reason: why }); continue; }
    if ((num(row.live_bundle_parent_count) ?? 0) > 0) { refusals.push({ ref, reason: "already_in_live_bundle" }); continue; }
    const qty = num(row.sellable_qty) as number;
    const channelQty = Math.floor(qty / 2);
    if (channelQty < 1) { refusals.push({ ref, reason: "qty_below_two" }); continue; }
    const price = rowPrice(row);
    const packPrice = price === null ? null : priceEnding99(price * 2 * 0.9);
    const s = price === null ? null : singleSale(row, o, price);
    const pair = packPrice === null ? null : pairSale(row, o, packPrice);
    if (!s || !pair || packPrice === null) { refusals.push({ ref, reason: "missing_price_or_cost" }); continue; }
    const math = evaluateBundle({ bundle: pair, singles: [s, s], minProfit: o.minProfit });
    if (!math.clears) { refusals.push({ ref, reason: math.reason }); continue; }
    const code = normCode(row.code);
    const p: NewPackProposal = {
      kind: "new_pack", theme: BUNDLE_DRAFT_THEME, lever: NEW_BUNDLE_LEVER,
      productId: row.product_id, code, packSize: 2, packPrice, channelQty,
      qtySource: "get_channel_sync_available_qty", undo: "none", math,
      dedupeKey: "bundle_draft:pack:" + row.product_id + ":" + packPrice,
    };
    if (!best || (p.math.edge ?? 0) > (best.math.edge ?? 0)) best = p;
  }
  return best;
}

/** Build exactly one bundle proposal (or a refusal with reasons). Never calls eBay. */
export function draftBundleProposal(input: BundleDraftInput): BundleDraftResult {
  const refusals: BundleRefusal[] = [];
  if (!input || !Array.isArray(input.candidates)) return { ok: false, reason: "missing_candidates", refusals };
  if (!input.doNotList || input.doNotList.ok !== true) return { ok: false, reason: "do_not_list_lookup_error", refusals };
  const o = input.options;
  if (!o || typeof o.adRate !== "number" || !Number.isFinite(o.adRate) || o.adRate < 0 || o.adRate >= 1) {
    return { ok: false, reason: "bad_ad_rate", refusals };
  }
  if (!input.candidates.length) return { ok: false, reason: "no_candidates", refusals };
  const prefer = o.prefer ?? "auto";
  if (prefer !== "pack") {
    const d = draftDiscount(input, refusals);
    if (d) return { ok: true, proposal: d, refusals };
    if (prefer === "discount") return { ok: false, reason: "no_discount_clears", refusals };
  }
  const p = draftPack(input, refusals);
  if (p) return { ok: true, proposal: p, refusals };
  return { ok: false, reason: prefer === "pack" ? "no_pack_clears" : "nothing_clears", refusals };
}
