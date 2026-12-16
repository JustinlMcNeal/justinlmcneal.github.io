/**
 * Ads hygiene pause when listing-level sellable is 0.
 * Pure module: no Deno, URL, network or node: imports.
 * This is not an ads experiment and never restores a previous rate.
 */

export const ADS_OOS_PAUSE_CAP = 5;
export const ADS_OOS_PAUSE_ACTOR = "ads-oos-pause";

export type AdsOosPauseInput = {
  code?: string | null;
  listingId?: string | null;
  adRatePct?: number | null;
  doNotList?: boolean | null;
  protectedCoin?: boolean | null;
  sellableKnown?: boolean | null;
  sellable?: number | null;
  actsEnabled?: boolean | null;
  awayMode?: boolean | null;
};

export type AdsOosPauseDecision = {
  action: "pause" | "skip";
  reason: string;
};

/** Sum channel sellable. Any missing/unknown qty fails closed. */
export function sumKnownSellable(qtys: Array<number | null | undefined>): {
  known: boolean;
  sellable: number;
} {
  if (!qtys.length) return { known: false, sellable: 0 };
  let sellable = 0;
  for (const q of qtys) {
    if (q == null || !Number.isFinite(Number(q))) return { known: false, sellable: 0 };
    sellable += Math.max(0, Math.floor(Number(q)));
  }
  return { known: true, sellable };
}

export function decideAdsOosPause(input: AdsOosPauseInput): AdsOosPauseDecision {
  if (input.actsEnabled !== true) return { action: "skip", reason: "kill_switch_off" };
  if (input.awayMode !== false) return { action: "skip", reason: "away_mode" };
  if (input.doNotList !== false) return { action: "skip", reason: "do_not_list" };
  if (input.protectedCoin === true) return { action: "skip", reason: "protected_coin" };
  if (!String(input.listingId || "").trim()) return { action: "skip", reason: "no_listing" };
  const rate = input.adRatePct == null ? null : Number(input.adRatePct);
  if (rate == null || !Number.isFinite(rate) || rate <= 0) return { action: "skip", reason: "no_ad" };
  if (input.sellableKnown !== true) return { action: "skip", reason: "unknown_sellable" };
  const sellable = input.sellable == null ? null : Number(input.sellable);
  if (sellable == null || !Number.isFinite(sellable)) return { action: "skip", reason: "unknown_sellable" };
  if (sellable > 0) return { action: "skip", reason: "in_stock" };
  return { action: "pause", reason: "sellable_zero" };
}

export function adsOosPauseDedupeKey(code: string, etDate: string): string {
  return `ads-oos-pause:${String(code).trim()}:${etDate}`;
}
