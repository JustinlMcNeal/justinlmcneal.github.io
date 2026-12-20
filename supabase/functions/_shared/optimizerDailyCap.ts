/**
 * Catalog-scaled optimizer caps.
 * Per listing, title, photo, price, ads, Best Offer, and site price still wait 14 days.
 * The daily number is a runaway brake that grows with active eBay listings.
 * A stored settings cap of 0 stops that optimizer. Any other stored cap does not shrink the scaled cap.
 */

export const CONTENT_DAILY_FLOOR = 12;
export const CONTENT_DAILY_DIVISOR = 4;
export const CONTENT_DAILY_CEILING = 100;
export const MONEY_LEVER_FLOOR = 8;
export const MONEY_LEVER_DIVISOR = 7;
export const MONEY_LEVER_CEILING = 60;
export const MONEY_NIGHTLY_FLOOR = 12;
export const MONEY_NIGHTLY_DIVISOR = 4;
export const MONEY_NIGHTLY_CEILING = 100;

function activeCount(n: unknown): number {
  const x = typeof n === "number" ? n : Number(n);
  if (!Number.isFinite(x) || x <= 0) return 0;
  return Math.floor(x);
}

function scaledCap(activeListings: unknown, floor: number, divisor: number, ceiling: number): number {
  return Math.min(ceiling, Math.max(floor, Math.ceil(activeCount(activeListings) / divisor)));
}

/** Title and photo daily brake. */
export function contentDailyCap(activeListings: unknown): number {
  return scaledCap(activeListings, CONTENT_DAILY_FLOOR, CONTENT_DAILY_DIVISOR, CONTENT_DAILY_CEILING);
}

/** One money lever per day: eBay price, ads, Best Offer, or site price. */
export function moneyLeverDailyCap(activeListings: unknown): number {
  return scaledCap(activeListings, MONEY_LEVER_FLOOR, MONEY_LEVER_DIVISOR, MONEY_LEVER_CEILING);
}

/** Combined price, ads, Best Offer, and site-price writes per Eastern day. */
export function moneyNightlyCap(activeListings: unknown): number {
  return scaledCap(activeListings, MONEY_NIGHTLY_FLOOR, MONEY_NIGHTLY_DIVISOR, MONEY_NIGHTLY_CEILING);
}

/** Settings 0 stops the optimizer. Otherwise the scaled cap is the live limit. */
export function liveOptimizerCap(settingsCap: unknown, scaled: number): number {
  if (settingsCap === 0 || settingsCap === "0") return 0;
  const n = typeof settingsCap === "number" ? settingsCap : Number(settingsCap);
  if (Number.isFinite(n) && n === 0) return 0;
  return Math.max(0, Math.floor(scaled));
}

type GateLike = {
  ok: boolean;
  code?: string;
  message?: string;
  used?: number;
  globalCap?: number | null;
  globalUsed?: number | null;
};

/** Re-open a family cap that the stored settings number would stop, unless settings are 0 or a global cap is reached. */
export function applyScaledDailyCap(
  gate: GateLike,
  settingsCap: unknown,
  scaled: number,
  used: number | null,
): { ok: true; limit: number; used: number; remaining: number } | { ok: false; code: string; reason: string } {
  if (!gate.ok && gate.code !== "daily_cap_reached") {
    return { ok: false, code: gate.code || "settings_unavailable", reason: gate.message || "Daily cap gate refused." };
  }
  if (used === null || !Number.isFinite(used)) {
    return { ok: false, code: "settings_unavailable", reason: "Could not count today's acts, so the act is refused." };
  }
  const limit = liveOptimizerCap(settingsCap, scaled);
  if (limit <= 0 || used >= limit) {
    return { ok: false, code: "daily_cap_reached", reason: "Daily cap reached (" + used + "/" + limit + ")." };
  }
  const globalCap = gate.globalCap ?? null;
  const globalUsed = gate.globalUsed ?? null;
  if (globalCap !== null) {
    if (globalUsed === null || !Number.isFinite(globalUsed)) {
      return { ok: false, code: "settings_unavailable", reason: "Could not count today's acts across all types, so the act is refused." };
    }
    if (globalUsed >= globalCap) {
      return { ok: false, code: "daily_cap_reached", reason: "Global daily cap reached (" + globalUsed + "/" + globalCap + ")." };
    }
  }
  const remaining = Math.min(limit - used, globalCap !== null && globalUsed !== null ? globalCap - globalUsed : Infinity);
  return { ok: true, limit, used, remaining };
}

/** Active eBay listings used to scale the daily brake. Unreadable count returns null. */
export async function countActiveEbayListings(service: { from: (table: string) => any }): Promise<number | null> {
  const r = await service.from("products").select("id").eq("ebay_status", "active").limit(2000);
  if (r?.error || !Array.isArray(r?.data)) return null;
  return r.data.length;
}
