// KK Brain pricing and ads -- price floor math (brain/16-pricing-ads-acts phase 4).
// Pure module: no Deno, no URL imports, no node: imports, no I/O, no network.
// profit = price * (1 - 0.1325 - ad) - 0.40 - label - landed   (USD)
// A negative profit is refused. The ~$2 soft bar (FISCAL.md) is a warning flag only:
// when the caller passes a bundle profit that already clears the bar, a thin (but
// non-negative) single is allowed without being forced up to $2.

export const EBAY_FVF_RATE = 0.1325;
export const EBAY_FIXED_FEE_USD = 0.40;
export const SOFT_PROFIT_BAR_USD = 2;

export type FloorReason =
  | "ok"
  | "below_soft_bar"
  | "bundle_context"
  | "negative_profit"
  | "invalid_price"
  | "invalid_ad_rate"
  | "missing_landed"
  | "missing_label";

export interface FloorInput {
  /** Sale price in USD (use priceCents instead if you have cents). */
  price?: number | null;
  priceCents?: number | null;
  /** Ad rate as a fraction (0.08 = 8%). Use adPct for percent. 0 = no ad. */
  adRate?: number | null;
  adPct?: number | null;
  /** Outbound label USD. If missing, estimated from weightG (profitPreview.js tiers). */
  label?: number | null;
  weightG?: number | null;
  /** Landed CPI per unit in USD (unit cost + supplier ship). Required. */
  landed?: number | null;
  /** Optional bundle context: profit per sale of the bundle that carries this SKU. */
  bundleProfit?: number | null;
  /** Soft bar override (defaults to $2). */
  softBar?: number | null;
}

export interface FloorResult {
  ok: boolean;
  refused: boolean;
  reason: FloorReason;
  profit: number | null;
  price: number | null;
  adRate: number | null;
  fee: number | null;
  adCost: number | null;
  label: number | null;
  landed: number | null;
  softBar: number;
  belowSoftBar: boolean;
  bundleClears: boolean;
  flags: string[];
}

const r2 = (n: number): number => Math.round(n * 100) / 100;
const isNum = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);

/** USPS Ground Advantage est. (Pirate Ship avg) -- mirrors js/admin/ebayListings/profitPreview.js. */
export function estimateLabelCost(weightG: number | null | undefined): number | null {
  if (!isNum(weightG) || weightG <= 0) return null;
  const oz = weightG / 28.35;
  const lbs = weightG / 453.6;
  if (oz <= 4) return 4.85;
  if (oz <= 8) return 5.30;
  if (oz <= 12) return 5.75;
  if (oz <= 15.99) return 6.20;
  if (lbs <= 1) return 6.50;
  if (lbs <= 2) return 8.50;
  if (lbs <= 3) return 9.75;
  if (lbs <= 4) return 10.50;
  if (lbs <= 5) return 11.25;
  if (lbs <= 10) return 14.00;
  if (lbs <= 15) return 18.00;
  if (lbs <= 20) return 22.00;
  if (lbs <= 70) return 35.00;
  return null;
}

function resolveAdRate(input: FloorInput): number | null {
  if (isNum(input.adRate)) return input.adRate;
  if (isNum(input.adPct)) return input.adPct / 100;
  if (input.adRate == null && input.adPct == null) return 0;
  return null;
}

function resolvePrice(input: FloorInput): number | null {
  if (isNum(input.price)) return input.price;
  if (isNum(input.priceCents)) return input.priceCents / 100;
  return null;
}

function resolveLabel(input: FloorInput): number | null {
  if (isNum(input.label) && input.label >= 0) return input.label;
  return estimateLabelCost(input.weightG ?? null);
}

function refuse(reason: FloorReason, base: Partial<FloorResult>, softBar: number): FloorResult {
  return {
    ok: false, refused: true, reason,
    profit: base.profit ?? null, price: base.price ?? null, adRate: base.adRate ?? null,
    fee: base.fee ?? null, adCost: base.adCost ?? null, label: base.label ?? null,
    landed: base.landed ?? null, softBar, belowSoftBar: base.belowSoftBar ?? false,
    bundleClears: base.bundleClears ?? false, flags: [reason],
  };
}

/** Profit per sale after FVF + fixed fee, ad, label, landed CPI. Fails closed on missing inputs. */
export function evaluatePriceFloor(input: FloorInput): FloorResult {
  const softBar = isNum(input.softBar) && input.softBar >= 0 ? input.softBar : SOFT_PROFIT_BAR_USD;
  const price = resolvePrice(input);
  if (price == null || price <= 0) return refuse("invalid_price", {}, softBar);
  const adRate = resolveAdRate(input);
  if (adRate == null || adRate < 0 || adRate >= 1 - EBAY_FVF_RATE) return refuse("invalid_ad_rate", { price }, softBar);
  if (!isNum(input.landed) || input.landed < 0) return refuse("missing_landed", { price, adRate }, softBar);
  const landed = input.landed;
  const label = resolveLabel(input);
  if (label == null) return refuse("missing_label", { price, adRate, landed }, softBar);

  const fee = r2(price * EBAY_FVF_RATE + EBAY_FIXED_FEE_USD);
  const adCost = r2(price * adRate);
  const profit = r2(price * (1 - EBAY_FVF_RATE - adRate) - EBAY_FIXED_FEE_USD - label - landed);
  const bundleClears = isNum(input.bundleProfit) && input.bundleProfit >= softBar;
  const belowSoftBar = profit < softBar;
  const base = { profit, price, adRate, fee, adCost, label, landed, belowSoftBar, bundleClears };

  if (profit < 0) return refuse("negative_profit", base, softBar);

  const flags: string[] = [];
  let reason: FloorReason = "ok";
  if (belowSoftBar) {
    if (bundleClears) { reason = "bundle_context"; flags.push("below_soft_bar", "bundle_clears"); }
    else { reason = "below_soft_bar"; flags.push("below_soft_bar"); }
  }
  return { ok: true, refused: false, reason, softBar, flags, ...base };
}

/**
 * Lowest price (USD, rounded up to the cent) that still earns targetProfit (default 0 = break-even)
 * at the given ad rate, label, and landed CPI. Null when inputs are missing or invalid.
 */
export function minPriceForProfit(input: Omit<FloorInput, "price" | "priceCents"> & { targetProfit?: number | null }): number | null {
  const adRate = resolveAdRate(input);
  if (adRate == null || adRate < 0 || adRate >= 1 - EBAY_FVF_RATE) return null;
  if (!isNum(input.landed) || input.landed < 0) return null;
  const label = resolveLabel(input);
  if (label == null) return null;
  const target = isNum(input.targetProfit) ? input.targetProfit : 0;
  const raw = (target + EBAY_FIXED_FEE_USD + label + input.landed) / (1 - EBAY_FVF_RATE - adRate);
  return Math.ceil(raw * 100 - 1e-9) / 100;
}
