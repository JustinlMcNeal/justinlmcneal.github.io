// KK Brain plan 58 phase 3 -- pure core: eBay qty lower (never raise) + data-driven multi-buy picker.
// Plan 70 phase 6: multi-buy is store hygiene, not an experiment. It waits only for an open price / best_offer / ads
// experiment, has no control holdback, and its act record carries hygiene: true, experiment: false.
// No I/O, no node:* imports. The edge/dry-run callers load data and pass it in.
import { evaluatePriceFloor, minPriceForHardFloor } from "./brainPriceFloor.ts";
import { isFrozenCoin } from "./brainReviveCore.ts";

export const QTY_LOWER_ACTIONS = ["update_qty", "variation_update_qty"] as const;
export const HOLDBACK_PCT = 20;
export const MULTI_BUY_MIN_PCT = 5;
export const MULTI_BUY_MAX_PCT = 10;
export const MULTI_BUY_ACT_TYPE = "ebay_bundle_discount";
export const MULTI_BUY_EXPERIMENT_LEVER = "multi_buy";
/** Plan 70: only an open experiment on one of these levers makes multi-buy hygiene wait (the discount math would collide). */
export const MULTI_BUY_BLOCKING_LEVERS: readonly string[] = ["price", "best_offer", "ads"];
export const MULTI_BUY_HYGIENE_SOURCE = "multi_buy_hygiene";

const n = (v: unknown): number | null => {
  const x = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  return typeof x === "number" && Number.isFinite(x) ? x : null;
};

// ---------- qty lower ----------
export interface QtyRow {
  sku: string; product_code: string; sellable: unknown; ebay_qty: unknown; sync_action?: unknown;
  ebay_do_not_list?: unknown; site_only_backorder?: unknown;
}
export interface QtyLowerPlan { sku: string; product_code: string; ebay_qty: number; sellable: number; target: number; route: string }
export interface QtyLowerSkip { sku: string; reason: string }

/** Lower only: target = sellable, only when ebay_qty > sellable. A raise or unreadable qty is never planned. */
export function planQtyLowers(rows: QtyRow[]): { lowers: QtyLowerPlan[]; skips: QtyLowerSkip[] } {
  const lowers: QtyLowerPlan[] = []; const skips: QtyLowerSkip[] = [];
  for (const r of rows) {
    const ebay = n(r.ebay_qty); const sellable = n(r.sellable);
    if (ebay === null || sellable === null) { skips.push({ sku: r.sku, reason: "qty_unknown" }); continue; }
    if (ebay <= sellable) continue; // equal = nothing; below = raise, never done here
    if (r.ebay_do_not_list !== false) { skips.push({ sku: r.sku, reason: "do_not_list_or_unknown" }); continue; }
    if (r.site_only_backorder === true) { skips.push({ sku: r.sku, reason: "backorder_site_only" }); continue; }
    if (!(QTY_LOWER_ACTIONS as readonly string[]).includes(String(r.sync_action ?? ""))) { skips.push({ sku: r.sku, reason: "sync_action_not_lower" }); continue; }
    const target = Math.max(0, Math.floor(sellable));
    if (target >= ebay) continue; // belt and braces: never raise
    lowers.push({ sku: r.sku, product_code: r.product_code, ebay_qty: ebay, sellable: target, target, route: String(r.sync_action) });
  }
  return { lowers, skips };
}

// ---------- holdback ----------
function fnv1a(s: string): number { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h >>> 0; }
export function holdbackBucket(sku: string): number { return fnv1a("kk58-mb:" + String(sku).trim().toUpperCase()) % 100; }
/** Deterministic: same SKU is always in or out of the 20% control group. */
export function isHoldback(sku: string): boolean { return holdbackBucket(sku) < HOLDBACK_PCT; }

// ---------- multi-buy ----------
export interface MultiBuyInput {
  sku: string;
  ebay_do_not_list: unknown; site_only_backorder?: unknown; is_variation?: boolean | null;
  ebay_price_cents: number | null; cpi_usd: number | null; weight_g: number | null; ad_rate_pct?: number | null; label_usd?: number | null;
  sellable: number; sold_30d?: number | null; sold_90d?: number | null; watchers?: number | null;
  comp_median_cents?: number | null; comp_count?: number | null;
  has_volume_promo?: boolean; open_experiment?: boolean; open_revive?: boolean; open_price_lever?: boolean;
  /** Plan 70: levers of this SKU's open (proposed / active, non-test) experiments. When given, only price / best_offer / ads block. */
  open_experiment_levers?: readonly string[] | null;
}
export interface MultiBuyPlan {
  sku: string; status: "plan" | "control" | "skip"; reason: string;
  tier?: 2 | 3; pct?: number; unit_price_cents?: number; unit_profit_usd?: number | null; floor_ok?: boolean;
  data: Record<string, unknown>;
}
/** Normalize an experiment lever to a blocking lever name, or null when it does not block multi-buy hygiene. */
export function multiBuyBlockingLever(lever: unknown): string | null {
  const k = String(lever ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (k === "price" || k === "site_price" || k.startsWith("price_")) return "price";
  if (k === "best_offer" || k === "bestoffer") return "best_offer";
  if (k === "ads" || k === "ad" || k === "ad_rate" || k.startsWith("promoted")) return "ads";
  return null;
}
/** Plan 70: first open blocking lever; legacy callers that pass only open_experiment (no levers) still wait (fail closed). */
export function openBlockingLever(i: Pick<MultiBuyInput, "open_experiment" | "open_experiment_levers">): string | null {
  if (Array.isArray(i.open_experiment_levers)) {
    for (const lv of i.open_experiment_levers) { const b = multiBuyBlockingLever(lv); if (b) return b; }
    return null;
  }
  return i.open_experiment ? "any" : null;
}
export function multiBuySkipReason(i: MultiBuyInput): string | null {
  if (isFrozenCoin(i.sku)) return "frozen_coin";
  if (i.ebay_do_not_list !== false) return "ebay_do_not_list";
  if (i.site_only_backorder === true) return "backorder_site_only";
  if (i.is_variation === true) return "multi_variation_skip";
  if (i.has_volume_promo) return "already_has_multi_buy";
  { const b = openBlockingLever(i); if (b) return b === "any" ? "open_experiment" : "open_" + b + "_experiment"; }
  if (i.open_revive) return "open_revive_step";
  if (i.open_price_lever) return "open_price_lever";
  if (!(Number(i.sellable) >= 2)) return "stock_below_2";
  if (!i.ebay_price_cents || i.ebay_price_cents <= 0) return "price_unknown";
  if (i.cpi_usd === null || i.cpi_usd === undefined) return "cost_unknown";
  return null;
}
/** Per-unit floor check after discount (single-unit label: conservative). */
export function unitFloor(i: MultiBuyInput, pct: number) {
  const cents = Math.round(i.ebay_price_cents! * (1 - pct / 100));
  const f = evaluatePriceFloor({ priceCents: cents, adRate: (i.ad_rate_pct ?? 0) / 100, weightG: i.weight_g, landed: i.cpi_usd, label: i.label_usd ?? null, paidLabelUsd: i.label_usd ?? null });
  const hard = minPriceForHardFloor({ adRate: (i.ad_rate_pct ?? 0) / 100, weightG: i.weight_g, landed: i.cpi_usd, label: i.label_usd ?? null, paidLabelUsd: i.label_usd ?? null });
  const ok = f.ok && hard != null && cents >= Math.round(hard * 100);
  return { cents, ok, profit: f.profit };
}
/**
 * Data-driven pick. Start pct from sell-through (fast sellers get the smallest nudge; slow with deep stock the largest),
 * lift toward the competitor gap when we price above the competitor median (plan 33), +1 for watchers with no sale,
 * clamp 5..10, then step DOWN until the per-unit price clears the plan 54 floor. Under 5% that still fails => skip.
 */
export function pickMultiBuy(i: MultiBuyInput): MultiBuyPlan {
  const data = { sellable: i.sellable, sold_30d: i.sold_30d ?? null, sold_90d: i.sold_90d ?? null, watchers: i.watchers ?? null,
    price_cents: i.ebay_price_cents, cpi_usd: i.cpi_usd, comp_median_cents: i.comp_median_cents ?? null, comp_count: i.comp_count ?? null };
  const skip = multiBuySkipReason(i);
  if (skip) return { sku: i.sku, status: "skip", reason: skip, data };
  // Plan 70: no 20% control holdback for hygiene (nothing judges it). isHoldback stays exported for old readers.
  const sold30 = i.sold_30d ?? 0;
  let pct = sold30 >= 3 ? 5 : sold30 >= 1 ? 7 : i.sellable >= 6 ? 10 : 8;
  let compNote = "no_comp_data";
  if ((i.comp_count ?? 0) >= 1 && i.comp_median_cents && i.comp_median_cents > 0) {
    const gap = ((i.ebay_price_cents! - i.comp_median_cents) / i.ebay_price_cents!) * 100;
    if (gap > pct) { pct = Math.ceil(gap); compNote = "above_comp_median_" + gap.toFixed(1) + "pct"; } else compNote = "at_or_below_comp_median";
  }
  if ((i.watchers ?? 0) > 0 && sold30 === 0) pct += 1;
  pct = Math.max(MULTI_BUY_MIN_PCT, Math.min(MULTI_BUY_MAX_PCT, Math.round(pct)));
  const tier: 2 | 3 = i.sellable >= 6 && sold30 <= 1 && i.ebay_price_cents! <= 1500 ? 3 : 2;
  let fl = unitFloor(i, pct);
  while (!fl.ok && pct > MULTI_BUY_MIN_PCT) { pct -= 1; fl = unitFloor(i, pct); }
  if (!fl.ok) return { sku: i.sku, status: "skip", reason: "floor_no_room_at_5pct", floor_ok: false, unit_profit_usd: fl.profit, data: { ...data, comp: compNote } };
  return { sku: i.sku, status: "plan", reason: "multi_buy", tier, pct, unit_price_cents: fl.cents, unit_profit_usd: fl.profit, floor_ok: true, data: { ...data, comp: compNote } };
}
/** Tiers payload for plan 15 create/update_volume_discount (buy N+ save pct). */
export function volumeTiers(p: Pick<MultiBuyPlan, "tier" | "pct">): Array<{ minQuantity: number; percentOff: number }> {
  return [{ minQuantity: p.tier ?? 2, percentOff: p.pct ?? 0 }];
}
/** Row for brain_act_log (plan 70: hygiene, no brain_experiments row): act is the plan 15 volume discount, undo restores the prior percent. */
export function multiBuyActRecord(p: MultiBuyPlan) {
  return { act_type: MULTI_BUY_ACT_TYPE, sku: p.sku, lever: MULTI_BUY_EXPERIMENT_LEVER, tiers: volumeTiers(p), hygiene: true, experiment: false,
    source: MULTI_BUY_HYGIENE_SOURCE,
    undo: "update_volume_discount restores previous tiers (or ends the new one)", hypothesis: `Buy ${p.tier} save ${p.pct}% lifts units/order without breaking the plan 54 floor` };
}

/**
 * Plan 58 fix (2026-12-14): listings covered by an existing eBay volume or group discount
 * (ebay_bundle_discount act rows, e.g. the charms "buy 2+" group) count as "already has multi-buy",
 * even when products.ebay_volume_promo_id is null. Latest applied/undone row per promotion group wins;
 * an undone row restores the prior promotion, so its members stay covered.
 */
export interface BundleDiscountActRow {
  status?: string | null; undo_of?: string | null; after_text?: string | null; before_text?: string | null; created_at?: string | null;
}
export function groupDiscountCoverage(rows: BundleDiscountActRow[] | null | undefined): { productIds: Set<string>; listingIds: Set<string> } {
  const productIds = new Set<string>();
  const listingIds = new Set<string>();
  const parse = (s: unknown): Record<string, unknown> | null => {
    if (typeof s !== "string" || !s.trim().startsWith("{")) return null;
    try { const o = JSON.parse(s); return o && typeof o === "object" ? o as Record<string, unknown> : null; } catch { return null; }
  };
  const sorted = [...(rows ?? [])].sort((a, b) => String(a.created_at ?? "").localeCompare(String(b.created_at ?? "")));
  const latestByGroup = new Map<string, BundleDiscountActRow>();
  for (const r of sorted) {
    if (r.status !== "applied" && r.status !== "undone") continue;
    const side = parse(r.after_text) ?? parse(r.before_text);
    const key = side && typeof side.group_key === "string" && side.group_key ? "group:" + side.group_key
      : side && typeof side.promotion_id === "string" && side.promotion_id ? "promo:" + side.promotion_id : null;
    if (!key) continue;
    latestByGroup.set(key, r);
  }
  for (const r of latestByGroup.values()) {
    for (const txt of [r.after_text, r.before_text]) {
      const o = parse(txt);
      if (!o) continue;
      if (Array.isArray(o.member_product_ids)) for (const id of o.member_product_ids) if (typeof id === "string" && id) productIds.add(id);
      const snap = o.snapshot && typeof o.snapshot === "object" ? o.snapshot as Record<string, unknown> : null;
      const live = o.live && typeof o.live === "object" ? o.live as Record<string, unknown> : null;
      for (const src of [snap, live, o]) {
        const crit = src && src.inventoryCriterion && typeof src.inventoryCriterion === "object" ? src.inventoryCriterion as Record<string, unknown> : null;
        const lids = (crit && Array.isArray(crit.listingIds) ? crit.listingIds : src && Array.isArray(src.listingIds) ? src.listingIds : []) as unknown[];
        for (const l of lids) if (l !== null && l !== undefined && String(l)) listingIds.add(String(l));
      }
    }
  }
  return { productIds, listingIds };
}

export function coveredByGroupDiscount(cov: { productIds: Set<string>; listingIds: Set<string> }, productId: unknown, listingId: unknown): boolean {
  return (!!productId && cov.productIds.has(String(productId))) || (!!listingId && cov.listingIds.has(String(listingId)));
}