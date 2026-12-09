// KK Brain bundles engine -- bundle profit math (brain/15-bundles-engine phase 4).
// Pure module: no I/O, no network, no Deno, no URL imports, no node: imports.
// Profit per sale = price * (1 - FVF 13.25% - ad) - $0.40 - one outbound label - landed CPI.
// A bundle candidate clears only when its profit is >= $2 AND it beats two singles that
// each pay their own label (sum of the two single-sale profits).
// Label tiers mirror js/admin/ebayListings/profitPreview.js estimateLabelCost (USPS Ground
// Advantage, Pirate Ship avg), same table plan 13 phase 1 locked.
// The locked 2-pack prices (KK-0017B $24.99, KK-0016B $24.99, KK-0059B $19.99) are not set here.

export const EBAY_FVF_RATE = 0.1325;
export const EBAY_FIXED_FEE_USD = 0.40;
export const BUNDLE_MIN_PROFIT_USD = 2;

/** USPS Ground Advantage label estimate in USD; null when weight is missing or too heavy. */
export function estimateLabelCost(weightG: number | null | undefined): number | null {
  if (typeof weightG !== "number" || !Number.isFinite(weightG) || weightG <= 0) return null;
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

export interface SaleInput {
  /** Sale price in USD. */
  price: number;
  /** Promoted Listings ad rate as a fraction (0.10 = 10%). */
  adRate: number;
  /** Landed CPI in USD for everything in the box. */
  landed: number;
  /** Explicit outbound label in USD (wins over weightG). */
  label?: number | null;
  /** Ship weight in grams, used for the label tier when label is not given. */
  weightG?: number | null;
}

export interface SaleProfit {
  ok: boolean;
  reason?: string;
  price: number;
  fees: number;
  label: number | null;
  landed: number;
  profit: number | null;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const isMoney = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0;

/** Profit for one sale with one label. Refuses (ok=false + reason) on bad or missing inputs. */
export function saleProfit(s: SaleInput): SaleProfit {
  const base: SaleProfit = { ok: false, price: s?.price, fees: 0, label: null, landed: s?.landed, profit: null };
  if (!s || !isMoney(s.price) || s.price <= 0) return { ...base, reason: "bad_price" };
  if (typeof s.adRate !== "number" || !Number.isFinite(s.adRate) || s.adRate < 0 || s.adRate >= 1 - EBAY_FVF_RATE) {
    return { ...base, reason: "bad_ad_rate" };
  }
  if (!isMoney(s.landed)) return { ...base, reason: "missing_landed_cpi" };
  let label: number | null = null;
  if (s.label !== undefined && s.label !== null) {
    if (!isMoney(s.label)) return { ...base, reason: "bad_label" };
    label = s.label;
  } else {
    label = estimateLabelCost(s.weightG ?? null);
  }
  if (label === null) return { ...base, reason: "label_unknown" };
  const fees = round2(s.price * (EBAY_FVF_RATE + s.adRate) + EBAY_FIXED_FEE_USD);
  const profit = round2(s.price * (1 - EBAY_FVF_RATE - s.adRate) - EBAY_FIXED_FEE_USD - label - s.landed);
  return { ok: true, price: s.price, fees, label, landed: s.landed, profit };
}

export interface BundleMathInput {
  bundle: SaleInput;
  /** Exactly two single sales, each paying its own label. */
  singles: [SaleInput, SaleInput] | SaleInput[];
  /** Override the $2 bar (must be >= 0). */
  minProfit?: number;
}

export interface BundleMathResult {
  clears: boolean;
  reason: string;
  bundle: SaleProfit | null;
  singles: SaleProfit[];
  bundleProfit: number | null;
  singlesProfit: number | null;
  /** bundleProfit - singlesProfit (positive = bundle wins). */
  edge: number | null;
  minProfit: number;
}

/** Decide whether a bundle clears the bar. Always returns a reason. */
export function evaluateBundle(input: BundleMathInput): BundleMathResult {
  const minProfit = input && isMoney(input.minProfit) ? input.minProfit : BUNDLE_MIN_PROFIT_USD;
  const out: BundleMathResult = {
    clears: false, reason: "", bundle: null, singles: [], bundleProfit: null, singlesProfit: null, edge: null, minProfit,
  };
  if (!input || !input.bundle) return { ...out, reason: "missing_bundle" };
  if (!Array.isArray(input.singles) || input.singles.length !== 2) return { ...out, reason: "need_two_singles" };
  const b = saleProfit(input.bundle);
  out.bundle = b;
  if (!b.ok || b.profit === null) return { ...out, reason: "bundle_" + (b.reason ?? "invalid") };
  out.bundleProfit = b.profit;
  const singles = input.singles.map(saleProfit);
  out.singles = singles;
  const badSingle = singles.find((x) => !x.ok || x.profit === null);
  if (badSingle) return { ...out, reason: "single_" + (badSingle.reason ?? "invalid") };
  const singlesProfit = round2(singles.reduce((sum, x) => sum + (x.profit as number), 0));
  out.singlesProfit = singlesProfit;
  out.edge = round2(b.profit - singlesProfit);
  if (b.profit < minProfit) return { ...out, reason: "below_min_profit" };
  if (!(b.profit > singlesProfit)) return { ...out, reason: "loses_to_two_singles" };
  return { ...out, clears: true, reason: "clears" };
}
