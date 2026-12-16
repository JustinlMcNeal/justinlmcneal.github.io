/**
 * Ads hygiene pause when listing-level sellable is 0.
 * Pure module: no Deno, URL, network or node: imports.
 * This is not an ads experiment. brain/63-activity-choices phase 3: the pause stores the prior rate on its decision
 * and decideAdsRestore puts that rate back (never higher, never a new bid) once listing-level sellable returns.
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

// ---------------------------------------------------------------------------
// brain/63 phase 3 -- restore the prior rate when sellable qty returns (README "Ads at 0").
// ---------------------------------------------------------------------------

export const ADS_RESTORE_ACTOR = "ads-oos-restore";
/** Never restore above this (plan 54 ads cap); a higher stored rate is restored at the cap. */
export const ADS_RESTORE_MAX_PCT = 15;

export type PausedRate = { code: string; decision_id: string; prior_rate_pct: number; listing_id: string | null; paused_at: string | null };

/**
 * Latest acted pause per SKU that has not been restored yet. Rows = brain_decisions of actor ads-oos-pause (acted)
 * and ads-oos-restore (any status past proposed). A restore newer than the pause closes it.
 */
export function pendingRestores(rows: ReadonlyArray<{ id?: unknown; actor?: unknown; sku?: unknown; status?: unknown; ts?: unknown; metrics_before?: unknown }>): PausedRate[] {
  const latestPause = new Map<string, { id: string; ts: number; rate: number; listing: string | null; at: string | null }>();
  const latestRestore = new Map<string, number>();
  for (const r of rows || []) {
    const code = String(r?.sku ?? "").trim().toUpperCase();
    const t = Date.parse(String(r?.ts ?? ""));
    if (!code || !Number.isFinite(t)) continue;
    if (r.actor === ADS_OOS_PAUSE_ACTOR && r.status === "acted") {
      const mb = (r.metrics_before && typeof r.metrics_before === "object" ? r.metrics_before : {}) as Record<string, unknown>;
      const rate = Number(mb.ad_rate_pct);
      if (!Number.isFinite(rate) || rate <= 0) continue;
      const cur = latestPause.get(code);
      if (!cur || t > cur.ts) latestPause.set(code, { id: String(r.id ?? ""), ts: t, rate, listing: mb.listing_id ? String(mb.listing_id) : null, at: String(r.ts) });
    } else if (r.actor === ADS_RESTORE_ACTOR && (r.status === "acted" || r.status === "approved" || r.status === "failed")) {
      latestRestore.set(code, Math.max(latestRestore.get(code) ?? 0, t));
    }
  }
  const out: PausedRate[] = [];
  for (const [code, p] of latestPause) {
    if ((latestRestore.get(code) ?? 0) > p.ts) continue;
    out.push({ code, decision_id: p.id, prior_rate_pct: p.rate, listing_id: p.listing, paused_at: p.at });
  }
  return out.sort((a, b) => a.code.localeCompare(b.code));
}

export type AdsRestoreInput = {
  code?: string | null;
  listingId?: string | null;
  priorRatePct?: number | null;
  currentRatePct?: number | null;
  doNotList?: boolean | null;
  protectedCoin?: boolean | null;
  sellableKnown?: boolean | null;
  sellable?: number | null;
  actsEnabled?: boolean | null;
  awayMode?: boolean | null;
  adsAutoOn?: boolean | null;
};

export type AdsRestoreDecision = { action: "restore" | "skip"; reason: string; ratePct?: number };

export function decideAdsRestore(input: AdsRestoreInput): AdsRestoreDecision {
  if (input.actsEnabled !== true) return { action: "skip", reason: "kill_switch_off" };
  if (input.awayMode !== false) return { action: "skip", reason: "away_mode" };
  if (input.adsAutoOn !== true) return { action: "skip", reason: "ads_auto_off" };
  if (input.doNotList !== false) return { action: "skip", reason: "do_not_list" };
  if (input.protectedCoin === true) return { action: "skip", reason: "protected_coin" };
  if (!String(input.listingId || "").trim()) return { action: "skip", reason: "no_listing" };
  const prior = input.priorRatePct == null ? null : Number(input.priorRatePct);
  if (prior == null || !Number.isFinite(prior) || prior <= 0) return { action: "skip", reason: "no_prior_rate" };
  const cur = input.currentRatePct == null ? 0 : Number(input.currentRatePct);
  if (Number.isFinite(cur) && cur > 0) return { action: "skip", reason: "already_promoted" };
  if (input.sellableKnown !== true) return { action: "skip", reason: "unknown_sellable" };
  const sellable = input.sellable == null ? null : Number(input.sellable);
  if (sellable == null || !Number.isFinite(sellable) || sellable <= 0) return { action: "skip", reason: "still_zero" };
  return { action: "restore", reason: "sellable_back", ratePct: Math.min(prior, ADS_RESTORE_MAX_PCT) };
}

export function adsRestoreDedupeKey(code: string, pauseDecisionId: string): string {
  return `ads-oos-restore:${String(code).trim()}:${String(pauseDecisionId).trim()}`;
}
