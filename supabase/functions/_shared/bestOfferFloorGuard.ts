// bestOfferFloorGuard — pure helper (no I/O) for ebay-manage-listing update_offer.
// When an offer's price changes, make sure stale Best Offer auto-accept / auto-decline
// amounts never stay at or above the new price, and that a price RAISE never leaves
// thresholds far below the new price (e.g. KK-0032: $8.99 -> $11.13 with $7.99 / $7.98).
//
// eBay Inventory API BestOffer shape (GET/PUT offer -> listingPolicies.bestOfferTerms):
//   { bestOfferEnabled: boolean, autoAcceptPrice?: { value, currency }, autoDeclinePrice?: { value, currency } }
// Rules respected: autoAcceptPrice < price, autoDeclinePrice < price, autoDeclinePrice < autoAcceptPrice.

export interface BestOfferGuardInput {
  existingPriceCents: number | null | undefined;
  newPriceCents: number | null | undefined;
  existingBestOfferTerms: unknown;
  /** Caller-supplied bestOfferTerms from the update_offer body (undefined = not supplied). */
  explicitBestOfferTerms?: unknown;
  /** Optional minimum acceptable offer in cents (profit floor). */
  minOfferFloorCents?: number | null;
}

export interface BestOfferGuardResult {
  adjusted: boolean;
  /** eBay-shaped terms to write when adjusted; otherwise the existing terms. */
  bestOfferTerms: unknown;
  reason: string;
}

const ACCEPT_RATIO = 0.965;
const DECLINE_RATIO = 0.92;

function rec(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

/** Reads a money field that may be { value } or a plain string/number (dollars). */
export function moneyToCents(v: unknown): number | null {
  const r = rec(v);
  const raw = r ? r.value : v;
  if (raw == null || raw === "") return null;
  const n = Math.round(parseFloat(String(raw)) * 100);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function dollars(cents: number): string {
  return (cents / 100).toFixed(2);
}

function safeAcceptCents(price: number, floor: number | null): number {
  let a = Math.round(price * ACCEPT_RATIO);
  if (floor != null && floor > a) a = floor;
  if (a >= price) a = price - 1;
  return a;
}

function safeDeclineCents(price: number, accept: number | null, floor: number | null): number {
  let d = Math.round(price * DECLINE_RATIO);
  if (floor != null && floor > d) d = floor;
  const cap = accept != null ? accept - 1 : price - 1;
  if (d >= cap) d = cap;
  return d;
}

export function guardBestOfferOnPriceChange(input: BestOfferGuardInput): BestOfferGuardResult {
  const terms = rec(input.existingBestOfferTerms);
  const unchanged = (reason: string): BestOfferGuardResult => ({
    adjusted: false,
    bestOfferTerms: input.existingBestOfferTerms ?? null,
    reason,
  });

  if (input.explicitBestOfferTerms !== undefined) return unchanged("caller_supplied_best_offer_terms");
  if (!terms || terms.bestOfferEnabled !== true) return unchanged("best_offer_not_enabled");

  const newPrice = Number(input.newPriceCents);
  if (input.newPriceCents == null || !Number.isFinite(newPrice) || newPrice < 3) return unchanged("no_valid_new_price");
  const oldPrice = input.existingPriceCents == null ? null : Number(input.existingPriceCents);
  const priceRaised = oldPrice != null && Number.isFinite(oldPrice) && newPrice > oldPrice;
  const priceChanged = oldPrice == null || newPrice !== oldPrice;

  const floorRaw = input.minOfferFloorCents == null ? null : Number(input.minOfferFloorCents);
  const floor = floorRaw != null && Number.isFinite(floorRaw) && floorRaw > 0 ? floorRaw : null;

  const accept = moneyToCents(terms.autoAcceptPrice);
  const decline = moneyToCents(terms.autoDeclinePrice);
  const hadAccept = accept != null;
  const hadDecline = decline != null;

  let nextAccept = accept;
  let nextDecline = decline;
  const notes: string[] = [];

  // 1) Hard validity against the new price (any price change).
  if (priceChanged && nextAccept != null && nextAccept >= newPrice) {
    nextAccept = safeAcceptCents(newPrice, floor);
    notes.push("auto_accept_at_or_above_new_price");
  }

  // 2) Price raise: lift stale / too-low thresholds to the safe level; keep already-higher ones.
  if (priceRaised) {
    const safeA = safeAcceptCents(newPrice, floor);
    if (nextAccept != null && nextAccept < safeA) {
      nextAccept = safeA;
      notes.push("auto_accept_below_safe_level_after_raise");
    }
    const safeD = safeDeclineCents(newPrice, nextAccept, floor);
    if (nextDecline != null && nextDecline < safeD) {
      nextDecline = safeD;
      notes.push("auto_decline_below_safe_level_after_raise");
    }
    if (!hadAccept && !hadDecline) {
      // Neither threshold set: add a safe auto-decline so lowball offers can't slip in; no auto-accept added.
      nextDecline = safeD;
      notes.push("no_thresholds_set_added_safe_auto_decline");
    }
  }

  // 3) Decline must stay below the new price and below auto-accept.
  if (nextDecline != null) {
    const cap = nextAccept != null ? Math.min(nextAccept, newPrice) - 1 : newPrice - 1;
    if (nextDecline > cap) {
      nextDecline = Math.max(1, cap);
      notes.push("auto_decline_clamped_below_accept_and_price");
    }
  }
  if (nextAccept != null && nextAccept < 1) nextAccept = null;
  if (nextDecline != null && nextDecline < 1) nextDecline = null;

  const changed = nextAccept !== accept || nextDecline !== decline;
  if (!changed) return unchanged(priceRaised ? "thresholds_already_safe" : "no_adjustment_needed");

  const out: Record<string, unknown> = { ...terms, bestOfferEnabled: true };
  if (nextAccept != null) {
    const prev = rec(terms.autoAcceptPrice);
    out.autoAcceptPrice = { ...(prev || {}), value: dollars(nextAccept), currency: (prev && prev.currency) || "USD" };
  }
  if (nextDecline != null) {
    const prev = rec(terms.autoDeclinePrice);
    out.autoDeclinePrice = { ...(prev || {}), value: dollars(nextDecline), currency: (prev && prev.currency) || "USD" };
  }
  return { adjusted: true, bestOfferTerms: out, reason: notes.join(",") };
}
