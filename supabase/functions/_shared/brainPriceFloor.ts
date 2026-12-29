// KK Brain pricing and ads -- price floor math (brain/16-pricing-ads-acts phase 4).
// Pure module: no Deno, no URL imports, no node: imports, no I/O, no network.
// profit = price * (1 - 0.1325 - ad) - 0.40 - label - landed   (USD)
// A negative profit is refused. The ~$2 soft bar (FISCAL.md) is a warning flag only:
// when the caller passes a bundle profit that already clears the bar, a thin (but
// non-negative) single is allowed without being forced up to $2.

export const EBAY_FVF_RATE = 0.1325;
export const EBAY_FIXED_FEE_USD = 0.40;
export const SOFT_PROFIT_BAR_USD = 2;
/** Plan 65: automatic writes leave at least this profit after conservative costs. */
export const HARD_PROFIT_BAR_USD = 2;
export const CNY_TO_USD = 0.1437;
/**
 * Standard Envelope rule (Justin approved 2026-12-29): a single-unit sale of a listing whose eBay
 * fulfillment policy service is eBay Standard Envelope, weighing <= 3 oz, uses this envelope label
 * estimate instead of the Ground Advantage estimate and instead of package paid labels.
 * 1.10 = conservative rate above the paid envelope labels seen so far ($0.78, $1.07).
 */
export const ENVELOPE_LABEL_USD = 1.10;
export const ENVELOPE_MAX_WEIGHT_G = 3 * 28.3495;
/** Optional shipping context for the label estimate. Omitted = package (Ground Advantage) as before. */
export interface LabelShipContext {
  /** Listing's eBay fulfillment policy service is eBay Standard Envelope. */
  standardEnvelope?: boolean | null;
  /** Units in the sale/offer. Omitted = 1. More than 1 keeps the package estimate. */
  quantity?: number | null;
  /** Highest paid Standard Envelope label (USD), if known. */
  envelopePaidUsd?: number | null;
}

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
  /** Outbound label USD. Combined with the weight estimate and paid labels by conservativeLabelUsd. */
  label?: number | null;
  paidLabelUsd?: number | null;
  lastPaidLabelUsd?: number | null;
  weightG?: number | null;
  /** Standard Envelope rule (see LabelShipContext). */
  standardEnvelope?: boolean | null;
  quantity?: number | null;
  envelopePaidUsd?: number | null;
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

function toNum(n: unknown): number | null {
  if (n === null || n === undefined || n === "") return null;
  const v = typeof n === "number" ? n : Number(n);
  return Number.isFinite(v) ? v : null;
}

/** Supplier ship per unit (USD), same formula as order_supplier_ship_per_unit_usd / landedFromProduct. */
export function supplierShipPerUnitUsd(weightG: unknown): number {
  const w = toNum(weightG);
  if (w === null || w <= 0) return 0;
  const total = w * 30;
  return total <= 2000 ? ((88 + total * 0.12) * CNY_TO_USD) / 30 : ((297 + total * 0.0523) * CNY_TO_USD) / 30;
}

/**
 * Landed CPI for one line, matching public.order_line_cpi_usd:
 * variant override cents when set, else unit_cost + supplier ship. Null when neither is usable.
 */
export function orderLineCpiUsd(unitCost: unknown, variantOverrideCents: unknown, weightG: unknown): number | null {
  const ovr = toNum(variantOverrideCents);
  if (ovr !== null) return Math.round((ovr / 100) * 100) / 100;
  const unit = toNum(unitCost);
  if (unit === null || unit <= 0) return null;
  return Math.round((unit + supplierShipPerUnitUsd(weightG)) * 100) / 100;
}

export type VariantCostRow = {
  is_active?: boolean | null;
  unit_cost_override_cents?: unknown;
  weight_g_override?: unknown;
};

/** Highest of product default CPI and each active variant CPI. Missing cost returns null. */
export function conservativeLandedUsd(
  product: { unit_cost?: unknown; weight_g?: unknown } | null | undefined,
  variants: readonly VariantCostRow[] | null | undefined,
): number | null {
  if (!product) return null;
  const productCpi = orderLineCpiUsd(product.unit_cost, null, product.weight_g);
  let max = productCpi;
  for (const v of variants ?? []) {
    if (v?.is_active === false) continue;
    const w = v.weight_g_override ?? product.weight_g;
    const cpi = orderLineCpiUsd(product.unit_cost, v.unit_cost_override_cents, w);
    if (cpi === null) continue;
    max = max === null ? cpi : Math.max(max, cpi);
  }
  return max;
}

/**
 * Conservative outbound label: max of the weight-tier estimate and any paid average / last paid label.
 * A $0 or missing paid label is ignored. Missing estimate and missing paid label refuses (null).
 */
/** True when the Standard Envelope label applies: SE policy, quantity 1 (or omitted), weight known and <= 3 oz. */
export function envelopeLabelApplies(weightG: unknown, ship?: LabelShipContext | null): boolean {
  if (!ship || ship.standardEnvelope !== true) return false;
  const q = ship.quantity === undefined || ship.quantity === null ? 1 : toNum(ship.quantity);
  if (q === null || q !== 1) return false;
  const w = toNum(weightG);
  return w !== null && w > 0 && w <= ENVELOPE_MAX_WEIGHT_G;
}

/** Envelope label estimate: max(ENVELOPE_LABEL_USD, highest paid envelope label). Package paid labels are ignored. */
export function envelopeLabelUsd(envelopePaidUsd?: unknown): number {
  const paid = toNum(envelopePaidUsd);
  return paid !== null && paid > 0 ? Math.max(ENVELOPE_LABEL_USD, paid) : ENVELOPE_LABEL_USD;
}

export function conservativeLabelUsd(weightG: unknown, paidAvgUsd?: unknown, lastPaidUsd?: unknown, ship?: LabelShipContext | null): number | null {
  if (envelopeLabelApplies(weightG, ship)) return envelopeLabelUsd(ship?.envelopePaidUsd);
  const est = estimateLabelCost(toNum(weightG));
  const paid = [toNum(paidAvgUsd), toNum(lastPaidUsd)].filter((n): n is number => n !== null && n > 0);
  if (est === null && paid.length === 0) return null;
  return Math.max(est ?? 0, ...paid);
}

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
  if (envelopeLabelApplies(input.weightG, input)) return envelopeLabelUsd(input.envelopePaidUsd);
  if (isNum(input.label) && input.label >= 0) return conservativeLabelUsd(input.weightG, input.label, input.paidLabelUsd) ?? input.label;
  return conservativeLabelUsd(input.weightG, input.paidLabelUsd, input.lastPaidLabelUsd);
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

/** Plan 65 hard floor (USD) leaving max($2, 10% of landed). Null when inputs are missing. */
export function minPriceForHardFloor(input: Omit<FloorInput, "price" | "priceCents">): number | null {
  if (!isNum(input.landed) || input.landed < 0) return null;
  const margin = Math.round(Math.max(HARD_PROFIT_BAR_USD, 0.10 * input.landed) * 100) / 100;
  return minPriceForProfit({ ...input, targetProfit: margin });
}
