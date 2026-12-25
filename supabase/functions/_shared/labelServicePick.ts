// KK Brain plan 60 phase 2 -- label service picker (pure).
// No IO, no Supabase, no label purchase, no listing write.
// Maps a SKU's weight tier to the cheapest service phase 1 confirmed
// (docs/plans/brain/60-ebay-label-cost-cut/LABEL-FINDINGS.md):
//   eBay Standard Envelope ($1.07 paid) -- <= 85 g, item price <= $20, flat (<= 1/4 in)
//   USPS Ground Advantage -- every other parcel (already the cheapest parcel service)
// Thickness is not stored, so envelope is picked only for SKUs passed in
// opts.confirmedFlat (default empty). Likely-flat SKUs get "needs_check".
// Refuses: null/invalid weight, ebay_do_not_list, site_only_backorder, frozen coins.

export const LIGHT_TIER_MAX_G = 85;
export const ENVELOPE_MAX_PRICE_CENTS = 2000;
export const ENVELOPE_LABEL_CENTS = 107;
export const SERVICE_ENVELOPE = "eBay Standard Envelope";
export const SERVICE_GROUND = "USPS Ground Advantage";
export const CONFIRMED_SERVICES: readonly string[] = [SERVICE_ENVELOPE, SERVICE_GROUND];
export const FROZEN_COIN_SKUS: readonly string[] = ["KK-0025", "KK-0034", "KK-0034B", "KK-0054"];
export const LIKELY_FLAT_SKUS: readonly string[] = ["KK-0018", "KK-0019", "KK-0032", "KK-0015"];
export const CONFIRMED_FLAT_SKUS: readonly string[] = [];

export type WeightTier = "<=35" | "36-85" | "86-113" | "114-210" | ">210";

export type LabelPickInput = {
  sku?: string | null;
  weight_g?: number | string | null;
  price_cents?: number | string | null;
  avg_label_cents?: number | string | null;
  ebay_do_not_list?: boolean | null;
  site_only_backorder?: boolean | null;
};

export type LabelPickOpts = { confirmedFlat?: readonly string[] };

export type LabelPick = {
  sku: string;
  verdict: "switch" | "keep" | "needs_check" | "refuse";
  service: string | null;
  tier: WeightTier | null;
  saving_per_order_cents: number;
  reason: string;
  buys_label: false;
};

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "" || typeof v === "boolean") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

export function normSku(sku: unknown): string {
  return typeof sku === "string" ? sku.trim().toUpperCase().replace(/_/g, "-") : "";
}

export function weightTier(weight_g: unknown): WeightTier | null {
  const w = num(weight_g);
  if (w === null || w <= 0) return null;
  if (w <= 35) return "<=35";
  if (w <= LIGHT_TIER_MAX_G) return "36-85";
  if (w <= 113) return "86-113";
  if (w <= 210) return "114-210";
  return ">210";
}

function out(sku: string, verdict: LabelPick["verdict"], service: string | null, tier: WeightTier | null, saving: number, reason: string): LabelPick {
  if (service !== null && !CONFIRMED_SERVICES.includes(service)) {
    return { sku, verdict: "refuse", service: null, tier, saving_per_order_cents: 0, reason: "service not confirmed by phase 1", buys_label: false };
  }
  return { sku, verdict, service, tier, saving_per_order_cents: saving, reason, buys_label: false };
}

export function pickLabelService(input: LabelPickInput, opts: LabelPickOpts = {}): LabelPick {
  const sku = normSku(input?.sku);
  if (!sku) return out(sku, "refuse", null, null, 0, "missing sku");
  if (FROZEN_COIN_SKUS.includes(sku)) return out(sku, "refuse", null, null, 0, "frozen coin");
  if (input.ebay_do_not_list === true) return out(sku, "refuse", null, null, 0, "ebay do-not-list");
  if (input.site_only_backorder === true) return out(sku, "refuse", null, null, 0, "backorder / KK site only");
  const tier = weightTier(input.weight_g);
  if (tier === null) return out(sku, "refuse", null, null, 0, "weight unknown");

  const light = tier === "<=35" || tier === "36-85";
  const price = num(input.price_cents);
  const priceOk = price !== null && price > 0 && price <= ENVELOPE_MAX_PRICE_CENTS;
  const confirmed = (opts.confirmedFlat ?? CONFIRMED_FLAT_SKUS).map(normSku);

  if (light && priceOk && confirmed.includes(sku)) {
    const avg = num(input.avg_label_cents);
    const saving = avg === null ? 0 : Math.max(Math.round(avg) - ENVELOPE_LABEL_CENTS, 0);
    return out(sku, "switch", SERVICE_ENVELOPE, tier, saving, "flat, <= 85 g, <= $20: eBay Standard Envelope");
  }
  if (light && priceOk && LIKELY_FLAT_SKUS.includes(sku)) {
    return out(sku, "needs_check", SERVICE_GROUND, tier, 0, "likely flat; confirm <= 1/4 in before switching to envelope");
  }
  const why = !light ? "over 85 g" : !priceOk ? "item price unknown or over $20" : "not confirmed flat";
  return out(sku, "keep", SERVICE_GROUND, tier, 0, why + ": Ground Advantage is already the cheapest service");
}
