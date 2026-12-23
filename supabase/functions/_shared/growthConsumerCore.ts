// KK Brain plan 72 winner cloning and impression growth -- phase 7.
// Consumer hooks for plan 42 (seller offers) and plan 54 (ads), each behind a brain_growth_config flag
// that ships false. Pure: no I/O, no DB, no network, no Deno, no node:* imports. Nothing here writes a
// price, ends a listing, or calls eBay. With the flags off every function returns its input unchanged.
// The proposal-only margin-recovery and fresh-relist kinds have no consumer (proposal-only by lock).

import { DISCOUNT_STEPS, chooseDiscount, offerPriceCents, type DiscountResult, type OfferCandidate, type OfferSkip } from "./brainSellerOfferPolicy.ts";
import { chooseOfferStep, orderOfferCandidates, type DiagnosisInput, type OfferContextConfig, type OfferMarket } from "./offerContextCore.ts";
import { planAdBoost, type BoostListing, type ExposureInput, type GrowthConfig } from "./growthWinnerCore.ts";
import type { AdDecision } from "./priceOfferOptimizeCore.ts";

type Row = Record<string, unknown>;
const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const normKey = (s: unknown): string => String(s ?? "").trim().toUpperCase().replace(/_/g, "-");

// ---------------------------------------------------------------- Plan 42 offer context

/** Growth config row -> offer-context config. Missing row / anything but true = off. */
export function offerContextConfigFrom(row: Row | null | undefined, maxCompsAgeDays?: unknown): OfferContextConfig {
  const r = row ?? {};
  const cfg: OfferContextConfig = { offer_context_enabled: r.offer_context_enabled === true };
  const above = num(r.offer_above_median_pct);
  if (above !== null) cfg.offer_above_median_pct = above;
  const age = num(maxCompsAgeDays);
  if (age !== null) cfg.max_comps_age_days = age;
  return cfg;
}

/** brain_listing_diagnoses rows -> latest diagnosis per listing. */
export function diagnosisInputs(rows: readonly Row[] | null | undefined): DiagnosisInput[] {
  const sorted = [...(rows ?? [])].sort((a, b) => String(b.diag_date ?? "").localeCompare(String(a.diag_date ?? "")));
  const seen = new Set<string>();
  const out: DiagnosisInput[] = [];
  for (const r of sorted) {
    const id = String(r.ebay_listing_id ?? r.listing_id ?? "").trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push({
      listing_id: id,
      sku: r.sku == null ? null : String(r.sku),
      cause: r.cause == null ? null : String(r.cause),
      evidence: r.evidence && typeof r.evidence === "object" ? (r.evidence as Record<string, unknown>) : null,
      priority_score: num(r.priority_score),
    });
  }
  return out;
}

/**
 * Variant SKU -> base product SKU key: KK_0064-PURPLE / KK-0064-PURPLE -> KK-0064.
 * Only a KK-<digits><optional letter> prefix followed by a -suffix is stripped; other SKUs are unchanged.
 */
export function baseSkuKey(s: unknown): string {
  const k = normKey(s);
  const mm = /^(KK-\d+[A-Z]?)-.+$/.exec(k);
  return mm ? mm[1] : k;
}

/** comps lookup: exact normalized SKU first, then the base product SKU for variant SKUs. */
export function marketForSku<T>(markets: ReadonlyMap<string, T>, sku: unknown): T | undefined {
  const k = normKey(sku);
  const exact = markets.get(k);
  if (exact) return exact;
  const base = baseSkuKey(k);
  return base !== k ? markets.get(base) : undefined;
}

/**
 * SKUs to read from v_brain_market_comps_context: each candidate SKU plus its base SKU, in both
 * "_" and "-" spellings (the view stores KK_0064 for ebay_sku KK_0064-PURPLE, and KK-0066 elsewhere).
 */
export function compsQuerySkus(skus: readonly unknown[]): string[] {
  const out = new Set<string>();
  for (const s of skus) {
    const raw = String(s ?? "").trim();
    if (!raw) continue;
    for (const v of [raw, normKey(raw), baseSkuKey(raw)]) {
      out.add(v);
      out.add(v.replace(/_/g, "-"));
      out.add(v.replace(/-/g, "_"));
    }
  }
  return [...out];
}

export interface OfferMarketRow extends OfferMarket { our_landed_cents: number | null; }

/** v_brain_market_comps_context rows -> per-SKU market (median = plan 71 top10_median_landed, cents). */
export function marketBySku(rows: readonly Row[] | null | undefined, maxCompsAgeDays?: unknown): Map<string, OfferMarketRow> {
  const maxAge = num(maxCompsAgeDays) ?? 7;
  const out = new Map<string, OfferMarketRow>();
  for (const r of rows ?? []) {
    const k = normKey(r.sku);
    if (!k || out.has(k)) continue;
    const age = num(r.comps_age_days);
    out.set(k, {
      median_landed: num(r.top10_median_landed),
      p25_landed: num(r.active_p25_landed),
      thin_market: r.thin_market === true,
      comps_age_days: age,
      fresh: age === null ? null : age <= maxAge,
      our_landed_cents: num(r.our_landed_cents),
    });
  }
  return out;
}

function compsUsable(m: OfferMarket | undefined, cfg: OfferContextConfig): boolean {
  if (!m) return false;
  if (!(typeof m.median_landed === "number" && m.median_landed > 0)) return false;
  if (m.thin_market === true) return false;
  if (m.fresh === false) return false;
  const maxAge = typeof cfg.max_comps_age_days === "number" ? cfg.max_comps_age_days : 7;
  if (typeof m.comps_age_days === "number") return m.comps_age_days <= maxAge;
  return m.fresh === true;
}

export interface OfferContextInputs {
  cfg: OfferContextConfig;
  diagnoses: readonly DiagnosisInput[];
  markets: ReadonlyMap<string, OfferMarketRow>;
}

export type ContextOfferSkip = OfferSkip | "context_at_or_below_p25";
export interface ContextDiscount {
  discount: DiscountResult | null;
  skip: ContextOfferSkip | null;
}

/**
 * Plan 72 consumer for plan 42 planOffers. Returns the candidates and an optional per-candidate chooser.
 * Flag off, or no candidate with fresh non-thin plan 71 comps: candidates returned as given, chooser null
 * (planOffers then behaves byte-for-byte as today).
 * Flag on: candidates = orderOfferCandidates(...) (low_conversion + ctr_ok, priority_score desc), and the
 * chooser applies chooseOfferStep per listing (thin / stale / missing comps keep plan 42's choice).
 */
export function applyOfferContext(
  candidates: OfferCandidate[],
  inputs: OfferContextInputs | null | undefined,
): { candidates: OfferCandidate[]; chooser: ((c: OfferCandidate) => ContextDiscount) | null; applied: boolean } {
  const cfg = inputs?.cfg ?? {};
  if (!inputs || cfg.offer_context_enabled !== true) return { candidates, chooser: null, applied: false };
  const markets = inputs.markets;
  const anyUsable = candidates.some((c) => compsUsable(marketForSku(markets, c.sku), cfg));
  if (!anyUsable) return { candidates, chooser: null, applied: false };
  const ordered = orderOfferCandidates(candidates as never, inputs.diagnoses) as unknown as OfferCandidate[];
  const chooser = (c: OfferCandidate): ContextDiscount => {
    const m = marketForSku(markets, c.sku);
    const md = typeof c.markdownPct === "number" && c.markdownPct > 0 ? c.markdownPct : 0;
    const p42 = chooseDiscount(c.listPriceCents, c.floor, md);
    const landed = m?.our_landed_cents ?? Math.floor((c.listPriceCents * (100 - md)) / 100);
    const choice = chooseOfferStep(landed, m ?? null, DISCOUNT_STEPS, null, cfg, { listPriceCents: c.listPriceCents, floor: c.floor, markdownPct: md });
    if (choice.action === "skip") return { discount: null, skip: "context_at_or_below_p25" };
    if (!p42.ok) return { discount: p42, skip: null };
    if (choice.action === "offer" && typeof choice.discountPct === "number" && choice.discountPct !== p42.discountPct) {
      return { discount: { ok: true, discountPct: choice.discountPct, offerPriceCents: offerPriceCents(c.listPriceCents, choice.discountPct, md), floorCents: p42.floorCents }, skip: null };
    }
    return { discount: p42, skip: null };
  };
  return { candidates: ordered, chooser, applied: true };
}

// ---------------------------------------------------------------- Plan 54 ads: winner gate + taper

export interface AdsGrowthConfig extends GrowthConfig { ad_taper_enabled?: boolean; }

export function adsGrowthConfigFrom(row: Row | null | undefined): AdsGrowthConfig {
  const r = row ?? {};
  const out: AdsGrowthConfig = { winner_ad_enabled: r.winner_ad_enabled === true, ad_taper_enabled: r.ad_taper_enabled === true };
  for (const k of ["winner_min_sales_30d", "winner_ad_raise_points", "min_ad_boost_stock", "min_ad_boost_days_of_stock", "velocity_window_days", "ad_boost_organic_skip_top", "ad_boost_rank_max", "rank_max_age_days"] as const) {
    const v = num(r[k]);
    if (v !== null) (out as Row)[k] = v;
  }
  out.winner_ad_max_rate_pct = num(r.winner_ad_max_rate_pct);
  return out;
}

export interface WinnerGateInput {
  /** Row from v_brain_growth_winners for this listing, or null when the listing is not in the view. */
  winnerRow: Row | null;
  listing: BoostListing;
  exposure?: ExposureInput;
}

export interface RaiseGate { allowed: boolean; reasons: string[]; }

/**
 * winner_ad_enabled raise gate: the listing must be in v_brain_growth_winners and planAdBoost must pass
 * (proven converter, stock guard, organic-rank guard, ceiling, exposure, protected campaign, churn).
 */
export function winnerRaiseGate(currentRatePct: number, w: WinnerGateInput | null | undefined, cfg: AdsGrowthConfig): RaiseGate {
  if (!w || !w.winnerRow) return { allowed: false, reasons: ["not_in_growth_winners"] };
  const b = planAdBoost(w.listing, currentRatePct, { ...cfg, winner_ad_enabled: true }, { ...(w.exposure ?? {}), now: w.exposure?.now ?? new Date() });
  return { allowed: b.ok, reasons: b.reasons.filter((x) => x !== "winner_ad_disabled") };
}

export interface TaperProposalRow {
  kind?: unknown; status?: unknown; decided_by?: unknown; dry_run?: unknown; ebay_listing_id?: unknown; payload?: unknown;
}

/** Auto taper (2026-12-22, Justin: automate Plan 72 ad boost/taper): kind ad_taper, status proposed or queued, not dry_run,
 *  payload proposes a lower rate. No decided_by needed; plan 54 guards (open experiment, floor, caps, protected) still apply. */
export function approvedTaperTarget(rows: readonly TaperProposalRow[] | null | undefined, listingId: string, currentRatePct: number): { target: number; action: string } | null {
  for (const r of rows ?? []) {
    if (String(r.kind ?? "") !== "ad_taper") continue;
    if (String(r.ebay_listing_id ?? "") !== String(listingId)) continue;
    const st = String(r.status ?? "");
    if (st !== "queued" && st !== "proposed") continue;
    if (r.dry_run === true) continue;
    const p = (r.payload && typeof r.payload === "object" ? r.payload : {}) as Row;
    const action = String(p.action ?? "");
    if (action !== "lower" && action !== "remove") continue;
    const t = action === "remove" ? 0 : num(p.proposed_rate_pct);
    if (t === null || t < 0 || t >= currentRatePct) continue;
    return { target: t, action };
  }
  return null;
}

export interface AdsConsumerInput {
  cfg: AdsGrowthConfig;
  lever: string | null;
  currentPct: number;
  autoAd: AdDecision | null;
  /** Explicit ad_pct target from the request, or null when the rules choose. */
  explicitTarget: number | null;
  winner?: WinnerGateInput | null;
  taperRows?: readonly TaperProposalRow[] | null;
  listingId: string;
}

export interface AdsConsumerResult {
  autoAd: AdDecision | null;
  /** Explicit taper target to use through the existing lower path, or null. */
  taperTarget: number | null;
  refused: { code: string; reasons: string[] } | null;
  changed: boolean;
}

/**
 * Plan 54 ads consumer. Flags off: returns autoAd unchanged, no taper, no refusal.
 * winner_ad_enabled: an automatic raise needs the winner gate; a held automatic decision may raise only when
 *   the gate passes and plan 54's own raise rules (re-run with the winner as traffic evidence) allow it;
 *   an explicit raise target needs the gate. Lowers / removals untouched.
 * ad_taper_enabled: an open (proposed/queued) ad_taper proposal becomes a lower only when plan 54 itself holds (existing
 *   lowers untouched), routed by the caller through the existing explicit lower path.
 */
export function applyAdsConsumers(i: AdsConsumerInput, rerunRaise: ((trafficEvidence: boolean) => AdDecision) | null): AdsConsumerResult {
  const res: AdsConsumerResult = { autoAd: i.autoAd, taperTarget: null, refused: null, changed: false };
  if (i.lever !== null && i.lever !== "ebay_ads") return res;
  const winnerOn = i.cfg.winner_ad_enabled === true;
  const taperOn = i.cfg.ad_taper_enabled === true;
  if (!winnerOn && !taperOn) return res;
  const cur = i.currentPct;

  if (winnerOn) {
    if (i.explicitTarget !== null) {
      if (i.explicitTarget > cur) {
        const g = winnerRaiseGate(cur, i.winner, i.cfg);
        if (!g.allowed) { res.refused = { code: "growth_winner_gate", reasons: g.reasons }; res.changed = true; return res; }
      }
    } else if (i.autoAd) {
      const a = i.autoAd;
      const isRaise = a.action === "set" && a.newPct > cur;
      if (isRaise) {
        const g = winnerRaiseGate(cur, i.winner, i.cfg);
        if (!g.allowed) {
          res.autoAd = { action: "hold", newPct: cur, route: null, reason: "growth_winner_gate:" + g.reasons.join("+") };
          res.changed = true;
        }
      } else if (a.action === "hold" && rerunRaise) {
        const g = winnerRaiseGate(cur, i.winner, i.cfg);
        if (g.allowed) {
          const r = rerunRaise(true);
          // Keep plan 54's reason "raise": chooseLever picks an ads raise only when reason === "raise".
          if (r.action === "set" && r.newPct > cur) { res.autoAd = r; res.changed = true; }
        }
      }
    }
  }

  if (taperOn && i.explicitTarget === null) {
    const a = res.autoAd;
    const holds = !a || a.action === "hold";
    if (holds) {
      const t = approvedTaperTarget(i.taperRows, i.listingId, cur);
      if (t) { res.taperTarget = t.target; res.changed = true; }
    }
  }
  return res;
}
