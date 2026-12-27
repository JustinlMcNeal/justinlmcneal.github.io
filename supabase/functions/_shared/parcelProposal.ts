/**
 * KK Brain restock + parcel proposal — loader (brain/13-restock-parcel phase 5).
 *
 * Reads brain_restock_cover() + brain_restock_cash_cap() (Phase 2 migration
 * 20261225_brain_restock_cover.sql), optionally fits the shipping model from
 * recent parcel_imports, optionally attaches Plan 06 brain_sku_scores
 * (platform = 'overall') and Plan 08 v_brain_revive_board stop filters, then
 * hands everything to the pure core (parcelProposalCore.ts).
 *
 * COMPUTE ONLY: this module never writes. No decision-log rows, no bell
 * rows, no table writes of any kind (selects + read-only RPCs only). The caller
 * (Phase 6: brain-ebay-pulse mode:"restock" early-return and
 * sensorRestockParcel in runAllSensors) decides what to do with { item, meta };
 * only the existing mode:"store" path persists bell rows / proposals.
 *
 * Zero marketplace / supplier imports, zero Node built-in imports, zero runtime
 * CDN imports (SupabaseClient / PulseItem are type-only and erased), so
 * Node 24 can import this file directly and the Edge bundle can too.
 * This file never places an order.
 */

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { PulseItem } from "./brainPulseUtils.ts";
import { resolveUnitPrice, resolveWeight } from "./parcelDraftCore.ts";
import {
  buildRestockProposal,
  enforceHardCap,
  FALLBACK_MODEL,
  HARD_CAP_GRAMS,
  lineSkipReason,
  parcelTotals,
  PLANNER_PATH,
  priceLines,
  profitPerChargedGram,
  resolveRates,
  resolveShippingModel,
  softCapUsd,
  trialReserve,
  withinHardCap,
  type BuildInput,
  type EmptySlot,
  type HolidayWindow,
  type SkippedLine,
  type ProfitRates,
  type ProposalLine,
  type RestockCandidate,
  type RestockProposal,
  type ShippingModel,
} from "./parcelProposalCore.ts";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export const RESTOCK_ITEM_ID = "restock-parcel";
export const RESTOCK_THEME = "restock";
export const DEFAULT_COVER_DAYS = 45;
/** How many recent parcel_imports feed the shipping fit. */
export const FIT_HISTORY_LIMIT = 20;

export type RestockPayloadLine = {
  product_id: string;
  code: string | null;
  name: string | null;
  qty: number;
  unit_weight_g: number;
  unit_price_cny: number;
  sell_price_usd: number;
  landed_usd: number;
  expected_profit_usd: number;
  line_profit_usd: number;
  themed: boolean;
  score_overall: number | null;
};

/** Bell payload (Phase 6 merges this into the bell row payload). */
export type RestockPayload = {
  lines: RestockPayloadLine[];
  physical_g: number;
  charged_g: number;
  cash_usd: number;
  soft_cap_usd: number;
  trial_slots: EmptySlot[];
  themed_slots: EmptySlot[];
  url: string;
  reason?: string;
  needs_data?: NeedsDataRow[];
};

export type NeedsDataRow = {
  product_id: string;
  code: string | null;
  name: string | null;
  units_30d: number;
  units_90d: number;
  sellable: number;
  suggested_qty: number;
  missing: string[];
  supplier_url: string | null;
};

/**
 * PulseItem-compatible item. Phase 6 adds "restock" to the PulseItem theme
 * union and an optional `payload`; until then this local type keeps every
 * other PulseItem field identical.
 */
export type RestockPulseItem = Omit<PulseItem, "theme"> & {
  theme: "restock";
  payload: RestockPayload;
};

export type RestockLoaderOptions = {
  /** Days of cover target passed to brain_restock_cover (default 45, Phase 1 lock). */
  coverDays?: number;
  /** Clock for the ET holiday window (default now). */
  now?: Date;
  /** Fee/ad overrides; core defaults when omitted. */
  rates?: Partial<ProfitRates> | null;
  /** Skip the parcel_imports fit and use core fallbacks. */
  skipFit?: boolean;
};

export type ModelSource = "fitted" | "partial" | "fallback";
export type SourceState = "ok" | "missing" | "error" | "skipped" | "empty";

export type RestockLoaderMeta = {
  status: "proposal" | "warn" | "silent" | "error";
  reason: string | null;
  error?: string;
  today_et: string;
  cover_days: number;
  candidates_total: number;
  candidates_after_filters: number;
  excluded_stop_restocking: string[];
  excluded_score: string[];
  skipped: RestockProposal["skipped"];
  dropped: RestockProposal["dropped"];
  caps: RestockProposal["caps"] | null;
  totals: RestockProposal["totals"] | null;
  holiday: RestockProposal["holiday"] | null;
  model: ShippingModel;
  model_source: ModelSource;
  fit_samples: number;
  sources: {
    cover: SourceState;
    cash_cap: SourceState;
    parcel_fit: SourceState;
    sku_scores: SourceState;
    revive_board: SourceState;
    /** Plan 32 v_brain_season_open + brain_sku_season_tags (fail-open to plan 13 fallback). */
    season: SourceState;
  };
  /** Plan 32 themed-share source: "view" = season calendar, "fallback" = plan 13 25% + beanie list. */
  season: SeasonMeta | null;
  notes: string[];
  needs_data: NeedsDataRow[];
  writes: 0;
};

export type RestockLoaderResult = { item: RestockPulseItem | null; meta: RestockLoaderMeta };

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

const numOrNull = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const num = (v: unknown): number => numOrNull(v) ?? 0;
const str = (v: unknown): string | null => (v === null || v === undefined || v === "" ? null : String(v));
const round2 = (n: number): number => Math.round(n * 100) / 100;
const errMsg = (e: unknown): string => (e instanceof Error ? e.message : typeof e === "object" && e && "message" in e ? String((e as { message: unknown }).message) : String(e));

/** ET calendar date YYYY-MM-DD. */
export function etDate(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

const median = (values: number[]): number | null => {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

function chunk<T>(xs: T[], size = 200): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += size) out.push(xs.slice(i, i + size));
  return out;
}

/** "relation does not exist" style errors -> treat the optional source as missing. */
const looksMissing = (e: unknown): boolean => /does not exist|could not find|schema cache|42P01|PGRST20[05]/i.test(errMsg(e) + " " + String((e as { code?: unknown })?.code ?? ""));

// ---------------------------------------------------------------------------
// Optional: shipping model fit from recent parcel_imports (fail-open)
// ---------------------------------------------------------------------------

/** Same columns + least-squares as js/admin/parcelImports parcelPlannerApi + parcelPlanMath.fitShippingModel. */
const PARCEL_FIT_SELECT =
  "parcel_id, imported_at, xls_parcel_weight_grams, actual_parcel_weight_grams, xls_charged_weight_grams, actual_charged_weight_grams, xls_shipment_fee_cny, actual_shipment_fee_cny, xls_service_fee_cny, actual_service_fee_cny, effective_fx_rate";

export type FitResult = { model: Partial<ShippingModel>; samples: number; source: ModelSource };

/** Pure fit over parcel_imports rows (newest first). Missing pieces stay undefined -> core fallbacks. */
export function fitShippingFromHistory(rows: Record<string, unknown>[]): FitResult {
  const points: { kg: number; fee: number }[] = [];
  const ratios: number[] = [];
  let latestFx: number | null = null;
  for (const row of rows ?? []) {
    const chargedG = num(row.actual_charged_weight_grams ?? row.xls_charged_weight_grams);
    const parcelG = num(row.actual_parcel_weight_grams ?? row.xls_parcel_weight_grams);
    const fee = num(row.actual_shipment_fee_cny ?? row.xls_shipment_fee_cny) + num(row.actual_service_fee_cny ?? row.xls_service_fee_cny);
    if (chargedG > 0 && fee > 0) points.push({ kg: chargedG / 1000, fee });
    if (chargedG > 0 && parcelG > 0) ratios.push(chargedG / parcelG);
    const fx = num(row.effective_fx_rate);
    if (latestFx === null && fx > 0) latestFx = fx; // rows are newest first
  }
  const model: Partial<ShippingModel> = {};
  if (points.length >= 2) {
    const mx = points.reduce((s, p) => s + p.kg, 0) / points.length;
    const my = points.reduce((s, p) => s + p.fee, 0) / points.length;
    const sxx = points.reduce((s, p) => s + (p.kg - mx) ** 2, 0);
    const sxy = points.reduce((s, p) => s + (p.kg - mx) * (p.fee - my), 0);
    const slope = sxx > 0 ? sxy / sxx : 0;
    if (slope > 0 && my - slope * mx > 0) {
      model.perKgCny = slope;
      model.fixedCny = my - slope * mx;
    }
  }
  const vf = median(ratios);
  if (vf !== null && vf > 0) model.volumeFactor = vf;
  if (latestFx !== null) model.fxRate = latestFx;
  const got = Object.keys(model).length;
  return { model, samples: points.length, source: got === 4 ? "fitted" : got > 0 ? "partial" : "fallback" };
}

async function loadParcelFit(sb: SupabaseClient): Promise<{ fit: FitResult; state: SourceState; note?: string }> {
  try {
    const { data, error } = await sb
      .from("parcel_imports")
      .select(PARCEL_FIT_SELECT)
      .is("voided_at", null)
      .order("imported_at", { ascending: false })
      .limit(FIT_HISTORY_LIMIT);
    if (error) throw error;
    const rows = (data ?? []) as Record<string, unknown>[];
    if (!rows.length) return { fit: { model: {}, samples: 0, source: "fallback" }, state: "empty", note: "parcel_fit: no parcel_imports rows; core fallbacks" };
    return { fit: fitShippingFromHistory(rows), state: "ok" };
  } catch (e) {
    return { fit: { model: {}, samples: 0, source: "fallback" }, state: "error", note: `parcel_fit failed open: ${errMsg(e)}` };
  }
}

// ---------------------------------------------------------------------------
// Optional: Plan 06 overall scores (fail-open)
// ---------------------------------------------------------------------------

type ScoreInfo = { score: number | null; state: string | null };

async function loadOverallScores(sb: SupabaseClient, codes: string[]): Promise<{ map: Map<string, ScoreInfo>; state: SourceState; note?: string }> {
  const map = new Map<string, ScoreInfo>();
  const uniq = [...new Set(codes.filter(Boolean))].sort();
  if (!uniq.length) return { map, state: "empty" };
  try {
    for (const ids of chunk(uniq)) {
      const { data, error } = await sb.from("brain_sku_scores").select("sku, score, state").eq("platform", "overall").in("sku", ids);
      if (error) throw error;
      for (const r of (data ?? []) as Record<string, unknown>[]) {
        const sku = str(r.sku);
        if (sku) map.set(sku.toUpperCase(), { score: numOrNull(r.score), state: str(r.state) });
      }
    }
    return { map, state: "ok" };
  } catch (e) {
    return { map: new Map(), state: looksMissing(e) ? "missing" : "error", note: `sku_scores failed open: ${errMsg(e)}` };
  }
}

// ---------------------------------------------------------------------------
// Optional: Plan 08 revive board stop filter (fail-open)
// ---------------------------------------------------------------------------

/** True when a revive-board row says stop restocking (propose_end or package.stop_restocking = true). */
export function reviveRowStops(row: Record<string, unknown>): boolean {
  if (str(row.next_action) === "propose_end") return true;
  let pkg: unknown = row.package;
  if (typeof pkg === "string") {
    try {
      pkg = JSON.parse(pkg);
    } catch {
      pkg = null;
    }
  }
  const flag = pkg && typeof pkg === "object" ? (pkg as Record<string, unknown>).stop_restocking : undefined;
  return flag === true || String(flag) === "true";
}

async function loadStopCodes(sb: SupabaseClient, codes: string[]): Promise<{ stop: Set<string>; state: SourceState; note?: string }> {
  const stop = new Set<string>();
  const uniq = [...new Set(codes.filter(Boolean))].sort();
  if (!uniq.length) return { stop, state: "empty" };
  try {
    for (const ids of chunk(uniq)) {
      const { data, error } = await sb.from("v_brain_revive_board").select("sku, next_action, package").in("sku", ids);
      if (error) throw error;
      for (const r of (data ?? []) as Record<string, unknown>[]) {
        const sku = str(r.sku);
        if (sku && reviveRowStops(r)) stop.add(sku.toUpperCase());
      }
    }
    return { stop, state: "ok" };
  } catch (e) {
    const missing = looksMissing(e);
    return {
      stop: new Set(),
      state: missing ? "missing" : "error",
      note: missing ? "v_brain_revive_board missing; stop_restocking filter skipped" : `revive_board failed open: ${errMsg(e)}`,
    };
  }
}

// ---------------------------------------------------------------------------
// Required: cover + cash cap RPCs
// ---------------------------------------------------------------------------

function toCandidate(r: Record<string, unknown>): RestockCandidate | null {
  const id = str(r.product_id);
  if (!id) return null;
  const price = resolveUnitPrice({
    last_unit_price_cny: numOrNull(r.last_unit_price_cny),
    owner_quote_cny: numOrNull(r.owner_quote_cny),
    owner_quote_at: r.owner_quote_at == null ? null : String(r.owner_quote_at),
  }, {}, new Date());
  const weight = resolveWeight({
    last_unit_weight_g: numOrNull(r.unit_weight_g),
  });
  return {
    product_id: id,
    code: str(r.code),
    name: str(r.name),
    sellable: numOrNull(r.sellable),
    units_30d: numOrNull(r.units_30d),
    units_90d: numOrNull(r.units_90d),
    days_of_cover: numOrNull(r.days_of_cover),
    suggested_qty: numOrNull(r.suggested_qty),
    unit_weight_g: weight.needs_data ? numOrNull(r.unit_weight_g) : weight.unit_weight_g,
    last_unit_price_cny: price.needs_data ? numOrNull(r.last_unit_price_cny) : price.unit_price_cny,
    sell_price_usd: numOrNull(r.sell_price_usd),
  };
}

/** Prefer higher overall score on ties (stable): score desc, then days_of_cover asc, then code. */
export function sortCandidatesForTies(cs: RestockCandidate[]): RestockCandidate[] {
  return [...cs].sort((a, b) => {
    const sa = a.score_overall ?? -1;
    const sb = b.score_overall ?? -1;
    if (sb !== sa) return sb - sa;
    const da = a.days_of_cover ?? Infinity;
    const db = b.days_of_cover ?? Infinity;
    if (da !== db) return da - db;
    return String(a.code ?? a.product_id).localeCompare(String(b.code ?? b.product_id));
  });
}

// ---------------------------------------------------------------------------
// Item shaping
// ---------------------------------------------------------------------------

function payloadLines(lines: ProposalLine[]): RestockPayloadLine[] {
  return lines.map((l) => ({
    product_id: l.product_id,
    code: l.code,
    name: l.name,
    qty: l.qty,
    unit_weight_g: l.unit_weight_g,
    unit_price_cny: l.unit_price_cny,
    sell_price_usd: l.sell_price_usd,
    landed_usd: l.landed_usd,
    expected_profit_usd: l.expected_profit_usd,
    line_profit_usd: l.line_profit_usd,
    themed: l.themed,
    score_overall: l.score_overall,
  }));
}

export function buildPayload(p: RestockProposal): RestockPayload {
  const payload: RestockPayload = {
    lines: payloadLines(p.lines),
    physical_g: p.totals.raw_grams,
    charged_g: p.totals.charged_grams,
    cash_usd: p.totals.cash_usd,
    soft_cap_usd: p.caps.soft_cap_usd,
    trial_slots: p.trial_slots,
    themed_slots: p.themed_slots,
    url: PLANNER_PATH,
  };
  if (p.reason) payload.reason = p.reason;
  return payload;
}

export function attachNeedsData(item: RestockPulseItem | null, needs: NeedsDataRow[]): RestockPulseItem | null {
  if (!item) return null;
  item.payload.needs_data = needs;
  return item;
}

/** Turn a core proposal into the single PulseItem (null when silent). Pure. */
export function proposalToItem(p: RestockProposal): RestockPulseItem | null {
  if (p.status === "silent") return null;
  const payload = buildPayload(p);
  if (p.status === "warn") {
    const why = p.reason === "soft_cap_zero"
      ? `Soft cap is $0 (trailing 30d profit ${p.caps.profit_30d_usd === null ? "unknown" : "$" + round2(p.caps.profit_30d_usd)}), so no restock cash this cycle.`
      : `${p.skipped.length + p.dropped.length} low-cover SKU(s) need restock but none fit (missing weight/CNY price, over 8.5 kg, or no profit).`;
    return {
      id: RESTOCK_ITEM_ID,
      theme: RESTOCK_THEME,
      severity: "warn",
      title: p.reason === "soft_cap_zero" ? "Restock parcel: soft cap is $0" : "Restock parcel: nothing fillable",
      detail: why,
      propose: p.reason === "soft_cap_zero"
        ? "No parcel proposed. Review profit in Orders; Brain will re-propose when 30d profit is positive."
        : "Fix weights / last CNY prices in Parcel Planner so low-cover SKUs can be proposed.",
      proposeOnly: true,
      payload,
    };
  }
  const n = p.lines.length;
  const units = p.totals.units;
  const kg = round2(p.totals.charged_grams / 1000);
  const top = p.lines.slice(0, 3).map((l) => `${l.code ?? l.product_id}×${l.qty}`).join(", ");
  return {
    id: RESTOCK_ITEM_ID,
    theme: RESTOCK_THEME,
    severity: "action",
    title: `Restock parcel: ${n} SKU${n === 1 ? "" : "s"} / ${units} units, ~$${round2(p.totals.cash_usd)}`,
    detail: `${top}${n > 3 ? ` +${n - 3} more` : ""}. ${kg} kg charged (cap 8.5), cash $${round2(p.totals.cash_usd)} of $${p.caps.soft_cap_usd} soft cap, expected profit ~$${p.totals.expected_profit_usd}. ${p.trial_slots.length} trial / ${p.themed_slots.length} themed empty slot(s).`,
    propose: "Review in Parcel Planner and order by hand if it looks right. Brain does not order.",
    proposeOnly: true,
    payload,
  };
}

// ---------------------------------------------------------------------------
// Optional: plan 32 season hook (brain/32-seasonal-engine phase 9)
// When v_brain_season_open has an in_lead or in_window row, the themed share
// is that row's themed_share_pct (clamped 25-50) and the themed pool is
// brain_sku_season_tags for the open slugs. If the view or tags error (e.g.
// not applied yet), keep plan 13's fallback: core buildRestockProposal with
// THEMED_SHARE 25% and BEANIE_THEMED_CODES. Reads only; never orders.
// ---------------------------------------------------------------------------

export const SEASON_VIEW = "v_brain_season_open";
export const SEASON_TAGS = "brain_sku_season_tags";
export const SEASON_SHARE_MIN = 25;
export const SEASON_SHARE_MAX = 50;

/** primary null = view answered but no season is open (no themed share). */
export type SeasonTilt = { slugs: string[]; primary: string | null; themed_share_pct: number; in_window: boolean; product_ids: string[] };
export type SeasonMeta = { source: "view" | "fallback"; slugs: string[]; primary: string | null; themed_share_pct: number; tagged: number };
export type SeasonLoad = { tilt: SeasonTilt | null; state: SourceState; note?: string };

const truthy = (v: unknown): boolean => v === true || v === "true" || v === "t";

export function clampSeasonShare(pct: unknown): number {
  const n = numOrNull(pct);
  if (n === null) return SEASON_SHARE_MIN;
  return Math.min(SEASON_SHARE_MAX, Math.max(SEASON_SHARE_MIN, n));
}

/** Pure. in_window beats in_lead, then higher share, then slug. Tags of every open slug form the pool. */
export function pickSeasonTilt(rows: Record<string, unknown>[] | null | undefined, tags: Record<string, unknown>[] | null | undefined): SeasonTilt {
  const open = (rows ?? [])
    .map((r) => ({ slug: str(r.slug), share: clampSeasonShare(r.themed_share_pct), in_window: truthy(r.in_window), in_lead: truthy(r.in_lead) }))
    .filter((r): r is { slug: string; share: number; in_window: boolean; in_lead: boolean } => !!r.slug && (r.in_window || r.in_lead));
  if (!open.length) return { slugs: [], primary: null, themed_share_pct: 0, in_window: false, product_ids: [] };
  open.sort((a, b) => Number(b.in_window) - Number(a.in_window) || b.share - a.share || a.slug.localeCompare(b.slug));
  const slugs = [...new Set(open.map((r) => r.slug))];
  const set = new Set(slugs);
  const ids = [...new Set((tags ?? []).filter((t) => set.has(String(t.season_slug ?? ""))).map((t) => str(t.product_id)).filter((x): x is string => !!x))].sort();
  return { slugs, primary: open[0].slug, themed_share_pct: open[0].share, in_window: open[0].in_window, product_ids: ids };
}

async function loadSeasonTilt(sb: SupabaseClient): Promise<SeasonLoad> {
  try {
    const { data, error } = await sb.from(SEASON_VIEW).select("slug, themed_share_pct, in_window, in_lead");
    if (error) throw error;
    const rows = (data ?? []) as Record<string, unknown>[];
    const openSlugs = [...new Set(rows.filter((r) => truthy(r.in_window) || truthy(r.in_lead)).map((r) => str(r.slug)).filter((x): x is string => !!x))];
    if (!openSlugs.length) return { tilt: pickSeasonTilt([], []), state: "empty", note: "season: view ok, no open window; no themed share" };
    const { data: tagData, error: tagErr } = await sb.from(SEASON_TAGS).select("product_id, season_slug").in("season_slug", openSlugs);
    if (tagErr) throw tagErr;
    return { tilt: pickSeasonTilt(rows, (tagData ?? []) as Record<string, unknown>[]), state: "ok" };
  } catch (e) {
    return { tilt: null, state: looksMissing(e) ? "missing" : "error", note: "season view failed open; plan 13 25%/beanie fallback: " + errMsg(e) };
  }
}

type SeasonDraft = { c: RestockCandidate; qty: number; themed: boolean };

function seasonRank(cs: RestockCandidate[], model: ShippingModel, rates: ProfitRates): RestockCandidate[] {
  return cs
    .map((c) => ({ c, k: profitPerChargedGram(c, model, rates) ?? -Infinity }))
    .sort((a, b) => {
      if (Math.abs(b.k - a.k) > 1e-9) return b.k - a.k;
      const sa = num(a.c.score_overall);
      const sb2 = num(b.c.score_overall);
      if (sb2 !== sa) return sb2 - sa;
      return String(a.c.code ?? a.c.product_id).localeCompare(String(b.c.code ?? b.c.product_id));
    })
    .map((x) => x.c);
}

function seasonSliceSpend(drafts: SeasonDraft[], themed: boolean, model: ShippingModel): number {
  return drafts.filter((d) => d.themed === themed).reduce((s, d) => s + (num(d.c.last_unit_price_cny) * d.qty) / model.fxRate, 0);
}

/** Same greedy fill as the core (marginal profit > 0, cash, slice, 8.5 kg cap). */
function seasonFill(drafts: SeasonDraft[], pool: RestockCandidate[], themed: boolean, sliceLimitUsd: number, cashLimitUsd: number, model: ShippingModel, rates: ProfitRates): void {
  const sliceStart = seasonSliceSpend(drafts, themed, model);
  for (const c of seasonRank(pool, model, rates)) {
    const k = profitPerChargedGram(c, model, rates);
    if (k === null || !(k > 0)) continue;
    const want = Math.floor(num(c.suggested_qty));
    let d = drafts.find((x) => x.c.product_id === c.product_id);
    while ((d ? d.qty : 0) < want) {
      const trial: SeasonDraft[] = d ? drafts.map((x) => (x === d ? { ...x, qty: x.qty + 1 } : x)) : [...drafts, { c, qty: 1, themed }];
      const flat = trial.map((x) => ({ unit_weight_g: num(x.c.unit_weight_g), unit_price_cny: num(x.c.last_unit_price_cny), qty: x.qty }));
      if (!withinHardCap(flat, model)) break;
      if (parcelTotals(flat, model).cashUsd > cashLimitUsd + 1e-9) break;
      if (seasonSliceSpend(trial, themed, model) - sliceStart > sliceLimitUsd + 1e-9) break;
      if (d) d.qty += 1;
      else {
        d = { c, qty: 1, themed };
        drafts.push(d);
      }
    }
  }
}

/**
 * Core builder with the season calendar's share + tag pool instead of the
 * hardcoded 25% / beanie list. Pure. Same caps, filters, and profit guard.
 */
export function buildSeasonalRestockProposal(input: BuildInput, tilt: SeasonTilt): RestockProposal {
  const model = resolveShippingModel(input.model);
  const rates = resolveRates(input.rates);
  const open = tilt.primary !== null && tilt.themed_share_pct > 0;
  const holiday: HolidayWindow = { open, holiday: tilt.primary, days_until: null, beanie: false };
  const exclude = new Set((input.excludeProductIds ?? []).map(String));
  const profit = input.profit30dUsd === null || input.profit30dUsd === undefined || !Number.isFinite(Number(input.profit30dUsd)) ? null : Number(input.profit30dUsd);
  const softCap = softCapUsd(profit);
  const caps = (trialUsd: number, themedUsd: number) => ({ profit_30d_usd: profit, soft_cap_usd: softCap, trial_reserve_usd: trialUsd, themed_budget_usd: themedUsd, hard_cap_grams: HARD_CAP_GRAMS });
  const base = (status: RestockProposal["status"], reason: string | null): RestockProposal => ({
    status,
    reason,
    lines: [],
    skipped: [],
    dropped: [],
    trial_slots: [],
    themed_slots: [],
    holiday,
    caps: caps(0, 0),
    totals: { units: 0, raw_grams: 0, charged_grams: 0, items_usd: 0, ship_usd: 0, cash_usd: 0, expected_profit_usd: 0 },
    model,
    planner_path: PLANNER_PATH,
  });

  const skipped: SkippedLine[] = [];
  const live: RestockCandidate[] = [];
  for (const c of (input.candidates ?? []).filter((x) => x && x.product_id)) {
    if (exclude.has(String(c.product_id)) || c.stop_restocking === true) skipped.push({ product_id: c.product_id, code: c.code ?? null, reason: "stop_restocking" });
    else if (c.score_state === "excluded") skipped.push({ product_id: c.product_id, code: c.code ?? null, reason: "score_excluded" });
    else live.push(c);
  }
  if (!live.length) return { ...base("silent", "no_cover_candidates"), skipped };
  if (!(softCap > 0)) return { ...base("warn", "soft_cap_zero"), skipped };

  const fillable: RestockCandidate[] = [];
  for (const c of live) {
    const why = lineSkipReason(c, model);
    if (why) skipped.push({ product_id: c.product_id, code: c.code ?? null, reason: why });
    else fillable.push(c);
  }

  const trial = trialReserve(softCap);
  const fillBudget = Math.max(0, round2(softCap - trial.reserve_usd));
  const themedBudget = open ? round2((fillBudget * tilt.themed_share_pct) / 100) : 0;
  const generalBudget = round2(fillBudget - themedBudget);

  const drafts: SeasonDraft[] = [];
  const themedSlots: EmptySlot[] = [];
  if (themedBudget > 0) {
    const ids = new Set(tilt.product_ids);
    seasonFill(drafts, fillable.filter((c) => ids.has(String(c.product_id))), true, themedBudget, fillBudget, model, rates);
    const left = round2(themedBudget - seasonSliceSpend(drafts, true, model));
    if (left >= 1) themedSlots.push({ kind: "themed", budget_usd: left, holiday: tilt.primary ?? undefined });
  }
  const themedIds = new Set(drafts.map((d) => d.c.product_id));
  const reservedThemed = themedSlots.reduce((s, x) => s + x.budget_usd, 0);
  seasonFill(drafts, fillable.filter((c) => !themedIds.has(c.product_id)), false, generalBudget, round2(fillBudget - reservedThemed), model, rates);

  let lines = priceLines(drafts, model, rates);
  const dropped: SkippedLine[] = [];
  for (let guard = 0; guard < 50; guard++) {
    const bad = lines.filter((l) => !(l.expected_profit_usd > 0));
    if (!bad.length) break;
    for (const b of bad) dropped.push({ product_id: b.product_id, code: b.code, reason: "non_positive_profit" });
    const badIds = new Set(bad.map((b) => b.product_id));
    const keep = drafts.filter((d) => !badIds.has(d.c.product_id));
    drafts.length = 0;
    drafts.push(...keep);
    lines = priceLines(drafts, model, rates);
  }
  const capped = enforceHardCap(lines, model);
  lines = capped.lines;
  dropped.push(...capped.dropped);

  if (!lines.length) {
    return { ...base("warn", "empty_after_filters"), skipped, dropped, trial_slots: trial.slots, themed_slots: themedSlots, caps: caps(trial.reserve_usd, themedBudget) };
  }
  const t = parcelTotals(lines, model);
  return {
    ...base("proposal", null),
    lines,
    skipped,
    dropped,
    trial_slots: trial.slots,
    themed_slots: themedSlots,
    caps: caps(trial.reserve_usd, themedBudget),
    totals: {
      units: t.units,
      raw_grams: Math.round(t.rawG),
      charged_grams: Math.round(t.chargedG),
      items_usd: round2(t.itemsCny / model.fxRate),
      ship_usd: round2(t.shipCny / model.fxRate),
      cash_usd: round2(t.cashUsd),
      expected_profit_usd: round2(lines.reduce((s, l) => s + l.line_profit_usd, 0)),
    },
  };
}

// ---------------------------------------------------------------------------
// The one builder (mode:"restock" and sensorRestockParcel both call this)
// ---------------------------------------------------------------------------

export async function buildRestockParcelProposal(sb: SupabaseClient, opts: RestockLoaderOptions = {}): Promise<RestockLoaderResult> {
  const now = opts.now ?? new Date();
  const today = etDate(now);
  const coverDays = Number.isFinite(Number(opts.coverDays)) && Number(opts.coverDays) > 0 ? Math.floor(Number(opts.coverDays)) : DEFAULT_COVER_DAYS;
  const notes: string[] = [];
  const meta: RestockLoaderMeta = {
    status: "silent",
    reason: null,
    today_et: today,
    cover_days: coverDays,
    candidates_total: 0,
    candidates_after_filters: 0,
    excluded_stop_restocking: [],
    excluded_score: [],
    skipped: [],
    dropped: [],
    caps: null,
    totals: null,
    holiday: null,
    model: { ...FALLBACK_MODEL },
    model_source: "fallback",
    fit_samples: 0,
    sources: { cover: "ok", cash_cap: "ok", parcel_fit: "skipped", sku_scores: "skipped", revive_board: "skipped", season: "skipped" },
    season: null,
    notes,
    needs_data: [],
    writes: 0,
  };

  // 1) Cover candidates (required). Prefer v2; fall back to v1 + note if missing.
  let candidates: RestockCandidate[] = [];
  try {
    const v2 = await sb.rpc("brain_restock_cover_v2", { p_cover_days: coverDays });
    if (v2.error) throw v2.error;
    candidates = ((v2.data ?? []) as Record<string, unknown>[]).map(toCandidate).filter((c): c is RestockCandidate => c !== null);
  } catch (e) {
    if (!looksMissing(e)) {
      meta.sources.cover = "error";
      meta.status = "error";
      meta.error = `brain_restock_cover_v2: ${errMsg(e)}`;
      return { item: null, meta };
    }
    notes.push("brain_restock_cover_v2 missing; falling back to brain_restock_cover v1");
    try {
      const { data, error } = await sb.rpc("brain_restock_cover", { p_cover_days: coverDays });
      if (error) throw error;
      candidates = ((data ?? []) as Record<string, unknown>[]).map(toCandidate).filter((c): c is RestockCandidate => c !== null);
    } catch (e2) {
      meta.sources.cover = looksMissing(e2) ? "missing" : "error";
      meta.status = "error";
      meta.error = `brain_restock_cover: ${errMsg(e2)}`;
      return { item: null, meta };
    }
  }
  meta.candidates_total = candidates.length;
  meta.needs_data = candidates
    .filter((c) => !(Number(c.last_unit_price_cny) > 0) || !(Number(c.unit_weight_g) > 0))
    .map((c) => {
      const missing: string[] = [];
      if (!(Number(c.unit_weight_g) > 0)) missing.push("weight");
      if (!(Number(c.last_unit_price_cny) > 0)) missing.push("¥ price");
      return {
        product_id: c.product_id,
        code: c.code,
        name: c.name ?? null,
        units_30d: Number(c.units_30d) || 0,
        units_90d: Number(c.units_90d) || 0,
        sellable: Number(c.sellable) || 0,
        suggested_qty: Number(c.suggested_qty) || 0,
        missing,
        supplier_url: null,
      };
    });
  if (!candidates.length) {
    meta.sources.cover = "empty";
    meta.reason = "no_cover_candidates";
    return { item: null, meta }; // quiet
  }

  // 2) Cash cap (required). Error -> no item (never fake a $0 cap warn).
  let profit30dUsd: number | null = null;
  try {
    const { data, error } = await sb.rpc("brain_restock_cash_cap");
    if (error) throw error;
    const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null | undefined;
    const cents = numOrNull(row?.profit_30d_cents);
    profit30dUsd = cents === null ? null : cents / 100;
    const sqlCap = numOrNull(row?.soft_cap_usd);
    if (sqlCap !== null) notes.push(`sql soft_cap_usd=${sqlCap}`);
  } catch (e) {
    meta.sources.cash_cap = looksMissing(e) ? "missing" : "error";
    meta.status = "error";
    meta.error = `brain_restock_cash_cap: ${errMsg(e)}`;
    return { item: null, meta };
  }

  const codes = candidates.map((c) => (c.code ? String(c.code).toUpperCase() : "")).filter(Boolean);

  // 3) Optional sources, all fail-open, run in parallel (reads only).
  const [fitRes, scoreRes, stopRes, seasonRes] = await Promise.all([
    opts.skipFit ? Promise.resolve(null) : loadParcelFit(sb),
    loadOverallScores(sb, codes),
    loadStopCodes(sb, codes),
    loadSeasonTilt(sb),
  ]);

  let fittedModel: Partial<ShippingModel> | null = null;
  if (fitRes) {
    meta.sources.parcel_fit = fitRes.state;
    meta.fit_samples = fitRes.fit.samples;
    meta.model_source = fitRes.fit.source;
    fittedModel = fitRes.fit.model;
    if (fitRes.note) notes.push(fitRes.note);
  }
  meta.sources.sku_scores = scoreRes.state;
  if (scoreRes.note) notes.push(scoreRes.note);
  meta.sources.revive_board = stopRes.state;
  if (stopRes.note) notes.push(stopRes.note);

  // 4) Attach score + stop flags. stop_restocking only from the revive board
  //    (no invented products column). Score state 'excluded' is a hard skip.
  const enriched: RestockCandidate[] = candidates.map((c) => {
    const key = c.code ? String(c.code).toUpperCase() : "";
    const s = key ? scoreRes.map.get(key) : undefined;
    const stop = key ? stopRes.stop.has(key) : false;
    return { ...c, score_overall: s?.score ?? null, score_state: s?.state ?? null, stop_restocking: stop || null };
  });
  meta.excluded_stop_restocking = enriched.filter((c) => c.stop_restocking === true).map((c) => c.code ?? c.product_id);
  meta.excluded_score = enriched.filter((c) => c.stop_restocking !== true && c.score_state === "excluded").map((c) => c.code ?? c.product_id);
  meta.candidates_after_filters = enriched.length - meta.excluded_stop_restocking.length - meta.excluded_score.length;

  // 5) Pure core. Higher score first so equal-ranked lines prefer winners
  //    (core rankCandidates also tie-breaks on score_overall).
  //    Plan 32: season calendar share + tags when the view answers; on a view
  //    error keep plan 13's fallback (core 25% + beanie codes).
  meta.sources.season = seasonRes.state;
  if (seasonRes.note) notes.push(seasonRes.note);
  const buildInput: BuildInput = {
    candidates: sortCandidatesForTies(enriched),
    profit30dUsd,
    today,
    model: fittedModel,
    rates: opts.rates ?? null,
  };
  const tilt = seasonRes.tilt;
  const proposal = tilt ? buildSeasonalRestockProposal(buildInput, tilt) : buildRestockProposal(buildInput);
  meta.season = tilt
    ? { source: "view", slugs: tilt.slugs, primary: tilt.primary, themed_share_pct: tilt.themed_share_pct, tagged: tilt.product_ids.length }
    : { source: "fallback", slugs: [], primary: null, themed_share_pct: 25, tagged: 0 };

  meta.status = proposal.status;
  meta.reason = proposal.reason;
  meta.skipped = proposal.skipped;
  meta.dropped = proposal.dropped;
  meta.caps = proposal.caps;
  meta.totals = proposal.totals;
  meta.holiday = proposal.holiday;
  meta.model = proposal.model;

  // Quiet when zero candidates survive the stop/score filters.
  if (proposal.status === "silent") return { item: null, meta };
  return { item: attachNeedsData(proposalToItem(proposal), meta.needs_data), meta };
}
