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
import {
  buildRestockProposal,
  FALLBACK_MODEL,
  PLANNER_PATH,
  type EmptySlot,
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
  };
  notes: string[];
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
  return {
    product_id: id,
    code: str(r.code),
    name: str(r.name),
    sellable: numOrNull(r.sellable),
    units_30d: numOrNull(r.units_30d),
    units_90d: numOrNull(r.units_90d),
    days_of_cover: numOrNull(r.days_of_cover),
    suggested_qty: numOrNull(r.suggested_qty),
    unit_weight_g: numOrNull(r.unit_weight_g),
    last_unit_price_cny: numOrNull(r.last_unit_price_cny),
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
    sources: { cover: "ok", cash_cap: "ok", parcel_fit: "skipped", sku_scores: "skipped", revive_board: "skipped" },
    notes,
    writes: 0,
  };

  // 1) Cover candidates (required). Error -> no item, error in meta.
  let candidates: RestockCandidate[] = [];
  try {
    const { data, error } = await sb.rpc("brain_restock_cover", { p_cover_days: coverDays });
    if (error) throw error;
    candidates = ((data ?? []) as Record<string, unknown>[]).map(toCandidate).filter((c): c is RestockCandidate => c !== null);
  } catch (e) {
    meta.sources.cover = looksMissing(e) ? "missing" : "error";
    meta.status = "error";
    meta.error = `brain_restock_cover: ${errMsg(e)}`;
    return { item: null, meta };
  }
  meta.candidates_total = candidates.length;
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
  const [fitRes, scoreRes, stopRes] = await Promise.all([
    opts.skipFit ? Promise.resolve(null) : loadParcelFit(sb),
    loadOverallScores(sb, codes),
    loadStopCodes(sb, codes),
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
  const proposal = buildRestockProposal({
    candidates: sortCandidatesForTies(enriched),
    profit30dUsd,
    today,
    model: fittedModel,
    rates: opts.rates ?? null,
  });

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
  return { item: proposalToItem(proposal), meta };
}
