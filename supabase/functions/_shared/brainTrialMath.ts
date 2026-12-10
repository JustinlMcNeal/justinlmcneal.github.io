// KK Brain new-item sourcing -- trial landed math (brain/19-new-item-sourcing phase 3).
// Pure module: no Deno, no URL imports, no node: imports, no I/O, no network.
//
// Inbound mirrors js/admin/parcelImports/utils/parcelPlanMath.js (plan 13 owns that formula).
// It is cited here, not imported (that file is a browser module):
//   chargedKg = (rawGrams * volumeFactor) / 1000
//   shipCny   = fixedCny + perKgCny * max(chargedKg, 0.5)
//   fallbacks fixedCny 300, perKgCny 55, volumeFactor 1.25, fxRate 7.21, min charged kg 0.5
// A trial SKU rides inside a parcel, so its share of shipCny is by weight (same as estimatePlan).
//
// landed/unit = unit CNY + seller freight/unit + inbound/unit   (CNY, then / fxRate to USD)
// profit/unit = sell * (1 - fvf - ad) - fixed fee - US label - landed   (USD)
// Compared with the ~$2 bar (FISCAL.md). Below the bar, a bundle path is the only way in.

import { EBAY_FIXED_FEE_USD, EBAY_FVF_RATE, estimateLabelCost } from "./brainPriceFloor.ts";

export const TRIAL_FALLBACK_MODEL = { fixedCny: 300, perKgCny: 55, volumeFactor: 1.25, fxRate: 7.21 } as const;
export const TRIAL_MIN_CHARGED_KG = 0.5;
export const TRIAL_PROFIT_BAR_USD = 2;
export const TRIAL_DEFAULT_AD_RATE = 0.08;

export type TrialVerdict = "clears_bar" | "bundle_path" | "below_bar" | "loss" | "landed_only" | "invalid";

export type TrialReason =
  | "ok"
  | "no_price"
  | "invalid_unit_cny"
  | "invalid_weight"
  | "invalid_qty"
  | "invalid_price"
  | "invalid_rate"
  | "missing_label";

export interface TrialModel {
  fixedCny?: number | null;
  perKgCny?: number | null;
  volumeFactor?: number | null;
  fxRate?: number | null;
}

export interface TrialMathInput {
  /** Supplier unit price in CNY (pasted quote). Required. */
  unitCny: number;
  /** Units in the trial buy. Default 1. */
  qty?: number | null;
  /** Seller (domestic China) freight for the whole line, CNY. Default 0. */
  sellerFreightCny?: number | null;
  /** Unit weight in grams. Required. */
  unitWeightG: number;
  /** Grams of the rest of the parcel this trial rides in. Default 0 (standalone, worst case). */
  otherParcelGrams?: number | null;
  /** Parcel model overrides; any missing or non-positive value uses the fallback. */
  model?: TrialModel | null;
  /** Target sell price, USD. Missing = landed only. */
  sellUsd?: number | null;
  /** US outbound label, USD. Missing = estimated from unitWeightG. */
  labelUsd?: number | null;
  /** Marketplace final value fee as a fraction. Default eBay 0.1325. */
  fvfRate?: number | null;
  /** Per-order fixed fee, USD. Default 0.40. */
  fixedFeeUsd?: number | null;
  /** Ad rate as a fraction. Default 0.08. 0 = no ads. */
  adRate?: number | null;
  /** Profit per sale of a bundle that would carry this SKU, USD. Optional. */
  bundleProfitUsd?: number | null;
  /** Bar override. Default $2. */
  profitBarUsd?: number | null;
}

export interface TrialMathResult {
  ok: boolean;
  reason: TrialReason;
  verdict: TrialVerdict;
  model: { fixedCny: number; perKgCny: number; volumeFactor: number; fxRate: number };
  qty: number;
  rawGrams: number;
  chargedKg: number;
  shipCny: number;
  shipPerUnitCny: number;
  shipPerUnitUsd: number;
  landedCny: number;
  landedUsd: number;
  sellUsd: number | null;
  labelUsd: number | null;
  feesUsd: number | null;
  adUsd: number | null;
  profitUsd: number | null;
  marginPct: number | null;
  profitBarUsd: number;
  clearsBar: boolean;
  bundleClears: boolean;
  bundleNote: string;
  trialCostUsd: number;
}

const isNum = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
const r2 = (n: number): number => Math.round(n * 100) / 100;
const r4 = (n: number): number => Math.round(n * 10000) / 10000;
const pos = (v: unknown, fallback: number): number => (isNum(v) && v > 0 ? v : fallback);

/** Overrides win when positive; otherwise the parcelPlanMath.js fallbacks. */
export function resolveTrialModel(m?: TrialModel | null): TrialMathResult["model"] {
  const src = m || {};
  return {
    fixedCny: pos(src.fixedCny, TRIAL_FALLBACK_MODEL.fixedCny),
    perKgCny: pos(src.perKgCny, TRIAL_FALLBACK_MODEL.perKgCny),
    volumeFactor: pos(src.volumeFactor, TRIAL_FALLBACK_MODEL.volumeFactor),
    fxRate: pos(src.fxRate, TRIAL_FALLBACK_MODEL.fxRate),
  };
}

/** chargedKg = (rawGrams * volumeFactor) / 1000 */
export function trialChargedKg(rawGrams: number, volumeFactor: number): number {
  return (rawGrams * volumeFactor) / 1000;
}

/** shipCny = fixedCny + perKgCny * max(chargedKg, 0.5) */
export function trialShipCny(chargedKg: number, m: { fixedCny: number; perKgCny: number }): number {
  return m.fixedCny + m.perKgCny * Math.max(chargedKg, TRIAL_MIN_CHARGED_KG);
}

function bundleNoteFor(verdict: TrialVerdict, bar: number): string {
  switch (verdict) {
    case "clears_bar": return "Clears the ~$" + bar + " bar as a single.";
    case "bundle_path": return "Below the ~$" + bar + " bar alone; the bundle that carries it clears the bar. Bundle-only.";
    case "below_bar": return "Below the ~$" + bar + " bar. Needs a bundle path (pair with an existing SKU) or a higher price.";
    case "loss": return "Loses money as a single. Only a bundle that clears the bar could carry it.";
    case "landed_only": return "No sell price given; landed cost only.";
    default: return "Invalid input.";
  }
}

/** Pure trial landed math. Never throws; bad input returns ok=false with a reason. */
export function trialLandedMath(input: TrialMathInput): TrialMathResult {
  const model = resolveTrialModel(input && input.model);
  const bar = isNum(input && input.profitBarUsd) && (input.profitBarUsd as number) >= 0
    ? (input.profitBarUsd as number)
    : TRIAL_PROFIT_BAR_USD;
  const base: TrialMathResult = {
    ok: false, reason: "ok", verdict: "invalid", model, qty: 0, rawGrams: 0, chargedKg: 0,
    shipCny: 0, shipPerUnitCny: 0, shipPerUnitUsd: 0, landedCny: 0, landedUsd: 0,
    sellUsd: null, labelUsd: null, feesUsd: null, adUsd: null, profitUsd: null, marginPct: null,
    profitBarUsd: bar, clearsBar: false, bundleClears: false, bundleNote: bundleNoteFor("invalid", bar),
    trialCostUsd: 0,
  };
  const bad = (reason: TrialReason): TrialMathResult => ({ ...base, reason });

  if (!input || !isNum(input.unitCny) || input.unitCny < 0) return bad("invalid_unit_cny");
  if (!isNum(input.unitWeightG) || input.unitWeightG <= 0) return bad("invalid_weight");
  const qty = input.qty == null ? 1 : input.qty;
  if (!isNum(qty) || qty < 1 || Math.floor(qty) !== qty) return bad("invalid_qty");
  const freight = isNum(input.sellerFreightCny) && input.sellerFreightCny > 0 ? input.sellerFreightCny : 0;
  const other = isNum(input.otherParcelGrams) && input.otherParcelGrams > 0 ? input.otherParcelGrams : 0;

  const lineGrams = input.unitWeightG * qty;
  const rawGrams = lineGrams + other;
  const chargedKg = trialChargedKg(rawGrams, model.volumeFactor);
  const shipCny = trialShipCny(chargedKg, model);
  const shipPerUnitCny = (shipCny * (lineGrams / rawGrams)) / qty;
  const landedCny = input.unitCny + freight / qty + shipPerUnitCny;
  const landedUsd = landedCny / model.fxRate;
  const trialCostUsd = (input.unitCny * qty + freight + shipPerUnitCny * qty) / model.fxRate;

  const landed: TrialMathResult = {
    ...base, ok: true, qty, rawGrams, chargedKg: r4(chargedKg), shipCny: r2(shipCny),
    shipPerUnitCny: r2(shipPerUnitCny), shipPerUnitUsd: r2(shipPerUnitCny / model.fxRate),
    landedCny: r2(landedCny), landedUsd: r2(landedUsd), trialCostUsd: r2(trialCostUsd),
  };

  if (input.sellUsd == null) {
    return { ...landed, reason: "no_price", verdict: "landed_only", bundleNote: bundleNoteFor("landed_only", bar) };
  }
  if (!isNum(input.sellUsd) || input.sellUsd <= 0) return bad("invalid_price");
  const fvf = input.fvfRate == null ? EBAY_FVF_RATE : input.fvfRate;
  const ad = input.adRate == null ? TRIAL_DEFAULT_AD_RATE : input.adRate;
  const fixedFee = input.fixedFeeUsd == null ? EBAY_FIXED_FEE_USD : input.fixedFeeUsd;
  if (!isNum(fvf) || fvf < 0 || fvf >= 1 || !isNum(ad) || ad < 0 || ad >= 1 || !isNum(fixedFee) || fixedFee < 0) {
    return bad("invalid_rate");
  }
  const label = isNum(input.labelUsd) && input.labelUsd >= 0 ? input.labelUsd : estimateLabelCost(input.unitWeightG);
  if (label == null) return bad("missing_label");

  const sell = input.sellUsd;
  const feesUsd = sell * fvf + fixedFee;
  const adUsd = sell * ad;
  const profit = sell - feesUsd - adUsd - label - landedUsd;
  const clearsBar = profit >= bar;
  const bundleClears = isNum(input.bundleProfitUsd) && input.bundleProfitUsd >= bar;
  const verdict: TrialVerdict = clearsBar ? "clears_bar" : bundleClears ? "bundle_path" : profit >= 0 ? "below_bar" : "loss";

  return {
    ...landed, reason: "ok", verdict, sellUsd: sell, labelUsd: r2(label), feesUsd: r2(feesUsd), adUsd: r2(adUsd),
    profitUsd: r2(profit), marginPct: r2((profit / sell) * 100), clearsBar, bundleClears,
    bundleNote: bundleNoteFor(verdict, bar),
  };
}
