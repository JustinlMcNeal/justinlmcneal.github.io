// KK Brain restock + parcel proposal — pure core (brain/13-restock-parcel phase 3).
// Erasable TypeScript only: no enum / namespace / parameter properties, and zero
// node:* / Deno / https:// / DB imports, so Node 24 runs it directly and the Edge
// bundle can import it. No I/O: the loader (_shared/parcelProposal.ts, phase 5)
// fetches cover rows + cash cap and calls buildRestockProposal().
//
// Mirrors js/admin/parcelImports/utils/parcelPlanMath.js (fallbacks + shipping
// formula) and js/admin/ebayListings/profitPreview.js estimateLabelCost() tiers.
// This file never places an order; it only shapes a review-only proposal.

// ---------------------------------------------------------------------------
// Constants (locked in README "Decisions / locked" + Phase 1 findings)
// ---------------------------------------------------------------------------

export const FALLBACK_MODEL = { fixedCny: 300, perKgCny: 55, volumeFactor: 1.25, fxRate: 7.21 } as const;
export const MIN_CHARGED_KG = 0.5;
export const HARD_CAP_GRAMS = 8500;
export const SOFT_CAP_MAX_USD = 500;
export const SOFT_CAP_PROFIT_SHARE = 0.5;
export const TRIAL_RESERVE_USD = 50;
export const THEMED_SHARE = 0.25;
export const HOLIDAY_LEAD_DAYS = 35; // ~5 weeks
export const DEFAULT_RATES = { fvfPct: 13.25, fixedFeeUsd: 0.4, adPct: 8 } as const;
export const BEANIE_THEMED_CODES = ["KK-0001", "KK-0016", "KK-0017", "KK-0022", "KK-0035"] as const;
export const HOLIDAYS = [
  { key: "christmas", month: 12, day: 25 },
  { key: "valentines", month: 2, day: 14 },
  { key: "july4", month: 7, day: 4 },
] as const;
export const PLANNER_PATH = "/pages/admin/parcelImports.html#parcelPlanner";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type ShippingModel = { fixedCny: number; perKgCny: number; volumeFactor: number; fxRate: number };
export type ProfitRates = { fvfPct: number; fixedFeeUsd: number; adPct: number };

/** One product-level row from brain_restock_cover() plus optional score meta. */
export type RestockCandidate = {
  product_id: string;
  code: string | null;
  name?: string | null;
  sellable?: number | null;
  units_30d?: number | null;
  units_90d?: number | null;
  days_of_cover?: number | null;
  suggested_qty: number | null;
  unit_weight_g: number | null;
  last_unit_price_cny: number | null;
  sell_price_usd: number | null;
  ebay_do_not_list?: boolean | null;
  score_overall?: number | null;
  score_state?: string | null;
  stop_restocking?: boolean | null;
};

export type ProposalLine = {
  product_id: string;
  code: string | null;
  name: string | null;
  qty: number;
  unit_weight_g: number;
  unit_price_cny: number;
  sell_price_usd: number;
  themed: boolean;
  landed_usd: number; // per unit, full shipping allocated by weight
  expected_profit_usd: number; // per unit
  line_profit_usd: number;
  profit_per_charged_g: number;
  score_overall: number | null;
};

export type SkippedLine = { product_id: string; code: string | null; reason: string };
export type EmptySlot = { kind: "trial" | "themed"; budget_usd: number; holiday?: string };

export type HolidayWindow = { open: boolean; holiday: string | null; days_until: number | null; beanie: boolean };

export type ProposalStatus = "proposal" | "warn" | "silent";

export type RestockProposal = {
  status: ProposalStatus;
  reason: string | null;
  lines: ProposalLine[];
  skipped: SkippedLine[];
  dropped: SkippedLine[];
  trial_slots: EmptySlot[];
  themed_slots: EmptySlot[];
  holiday: HolidayWindow;
  caps: {
    profit_30d_usd: number | null;
    soft_cap_usd: number;
    trial_reserve_usd: number;
    themed_budget_usd: number;
    hard_cap_grams: number;
  };
  totals: {
    units: number;
    raw_grams: number;
    charged_grams: number;
    items_usd: number;
    ship_usd: number;
    cash_usd: number;
    expected_profit_usd: number;
  };
  model: ShippingModel;
  planner_path: string;
};

export type BuildInput = {
  candidates: RestockCandidate[];
  profit30dUsd: number | null | undefined;
  /** ET calendar date "YYYY-MM-DD" (or Date) used for holiday windows. */
  today: string | Date;
  model?: Partial<ShippingModel> | null;
  rates?: Partial<ProfitRates> | null;
  /** Product ids excluded by Plan 08 revive board (stop_restocking / propose_end). */
  excludeProductIds?: string[] | null;
};

// ---------------------------------------------------------------------------
// Small pure helpers
// ---------------------------------------------------------------------------

const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const round2 = (n: number): number => Math.round(n * 100) / 100;
const pos = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
};

/** Fitted model values win when positive; otherwise parcelPlanMath fallbacks. */
export function resolveShippingModel(m?: Partial<ShippingModel> | null): ShippingModel {
  return {
    fixedCny: pos(m?.fixedCny) ?? FALLBACK_MODEL.fixedCny,
    perKgCny: pos(m?.perKgCny) ?? FALLBACK_MODEL.perKgCny,
    volumeFactor: pos(m?.volumeFactor) ?? FALLBACK_MODEL.volumeFactor,
    fxRate: pos(m?.fxRate) ?? FALLBACK_MODEL.fxRate,
  };
}

export function resolveRates(r?: Partial<ProfitRates> | null): ProfitRates {
  const pick = (v: unknown, d: number): number => (v === null || v === undefined || !Number.isFinite(Number(v)) ? d : Number(v));
  return {
    fvfPct: pick(r?.fvfPct, DEFAULT_RATES.fvfPct),
    fixedFeeUsd: pick(r?.fixedFeeUsd, DEFAULT_RATES.fixedFeeUsd),
    adPct: pick(r?.adPct, DEFAULT_RATES.adPct),
  };
}

export function chargedGrams(rawGrams: number, volumeFactor: number = FALLBACK_MODEL.volumeFactor): number {
  return num(rawGrams) * (num(volumeFactor) > 0 ? num(volumeFactor) : FALLBACK_MODEL.volumeFactor);
}

/** shipCny = fixedCny + perKgCny * max(chargedKg, 0.5) — same as parcelPlanMath.shippingCnyForKg. */
export function shippingCnyForKg(chargedKg: number, m: { fixedCny: number; perKgCny: number }): number {
  return m.fixedCny + m.perKgCny * Math.max(num(chargedKg), MIN_CHARGED_KG);
}

/** USPS Ground Advantage label tiers — mirror of profitPreview.estimateLabelCost(). */
export function estimateLabelCostUsd(weightG: number | null | undefined): number | null {
  const g = num(weightG);
  if (!g || g <= 0) return null;
  const oz = g / 28.35;
  const lbs = g / 453.6;
  if (oz <= 4) return 4.85;
  if (oz <= 8) return 5.3;
  if (oz <= 12) return 5.75;
  if (oz <= 15.99) return 6.2;
  if (lbs <= 1) return 6.5;
  if (lbs <= 2) return 8.5;
  if (lbs <= 3) return 9.75;
  if (lbs <= 4) return 10.5;
  if (lbs <= 5) return 11.25;
  if (lbs <= 10) return 14.0;
  if (lbs <= 15) return 18.0;
  if (lbs <= 20) return 22.0;
  if (lbs <= 70) return 35.0;
  return null;
}

/** Per-unit expected eBay profit given a landed USD cost. Null when no label tier. */
export function expectedUnitProfitUsd(
  sellUsd: number,
  weightG: number,
  landedUsd: number,
  rates: ProfitRates = DEFAULT_RATES,
): number | null {
  const label = estimateLabelCostUsd(weightG);
  if (label === null || !(sellUsd > 0)) return null;
  return sellUsd * (1 - rates.fvfPct / 100 - rates.adPct / 100) - rates.fixedFeeUsd - label - landedUsd;
}

/** Soft cap USD = min(500, 0.5 * trailing 30d Orders profit). Missing / <= 0 profit -> 0. */
export function softCapUsd(profit30dUsd: number | null | undefined): number {
  if (profit30dUsd === null || profit30dUsd === undefined) return 0;
  const p = Number(profit30dUsd);
  if (!Number.isFinite(p) || p <= 0) return 0;
  return round2(Math.min(SOFT_CAP_MAX_USD, p * SOFT_CAP_PROFIT_SHARE));
}

/** ~$50 trial reserve split into 2–4 empty slots (no product ids). Plan 19 fills them. */
export function trialReserve(softCap: number): { reserve_usd: number; slots: EmptySlot[] } {
  if (!(softCap > 0)) return { reserve_usd: 0, slots: [] };
  const reserve = round2(Math.min(TRIAL_RESERVE_USD, softCap * 0.5));
  const count = reserve >= 40 ? 4 : reserve >= 20 ? 3 : 2;
  const each = round2(reserve / count);
  const slots: EmptySlot[] = [];
  for (let i = 0; i < count; i++) slots.push({ kind: "trial", budget_usd: each });
  return { reserve_usd: reserve, slots };
}

const toYmd = (today: string | Date): { y: number; m: number; d: number } => {
  if (today instanceof Date) return { y: today.getUTCFullYear(), m: today.getUTCMonth() + 1, d: today.getUTCDate() };
  const [y, m, d] = String(today).slice(0, 10).split("-").map((x) => Number(x));
  return { y, m, d };
};

/** Open when a holiday is 0..35 days away. Beanie codes allowed Nov–Feb; otherwise empty themed slots. */
export function holidayWindow(today: string | Date): HolidayWindow {
  const { y, m, d } = toYmd(today);
  if (!y || !m || !d) return { open: false, holiday: null, days_until: null, beanie: false };
  const t = Date.UTC(y, m - 1, d);
  let best: { key: string; days: number } | null = null;
  for (const h of HOLIDAYS) {
    for (const yr of [y, y + 1]) {
      const days = Math.round((Date.UTC(yr, h.month - 1, h.day) - t) / 86400000);
      if (days >= 0 && days <= HOLIDAY_LEAD_DAYS && (!best || days < best.days)) best = { key: h.key, days };
    }
  }
  if (!best) return { open: false, holiday: null, days_until: null, beanie: false };
  const beanie = m === 11 || m === 12 || m === 1 || m === 2;
  return { open: true, holiday: best.key, days_until: best.days, beanie };
}

/** Why a candidate can't be a line (null = fillable). Never invents weight or CNY price. */
export function lineSkipReason(c: RestockCandidate, model: ShippingModel = FALLBACK_MODEL): string | null {
  if (c.ebay_do_not_list !== undefined && c.ebay_do_not_list !== null && c.ebay_do_not_list !== false) return "ebay_do_not_list";
  if (c.stop_restocking === true) return "stop_restocking";
  if (c.score_state === "excluded") return "score_excluded";
  const w = num(c.unit_weight_g);
  if (!(w > 0)) return "missing_weight";
  if (!(num(c.last_unit_price_cny) > 0)) return "missing_unit_price_cny";
  if (w > HARD_CAP_GRAMS || chargedGrams(w, model.volumeFactor) > HARD_CAP_GRAMS) return "single_unit_over_hard_cap";
  if (!(num(c.sell_price_usd) > 0)) return "missing_sell_price";
  if (estimateLabelCostUsd(w) === null) return "no_label_tier";
  if (!(Math.floor(num(c.suggested_qty)) > 0)) return "no_suggested_qty";
  return null;
}

// ---------------------------------------------------------------------------
// Parcel totals + hard cap
// ---------------------------------------------------------------------------

type DraftLine = { c: RestockCandidate; qty: number; themed: boolean };

export function parcelTotals(lines: { unit_weight_g: number; unit_price_cny: number; qty: number }[], model: ShippingModel) {
  const units = lines.reduce((s, l) => s + l.qty, 0);
  const rawG = lines.reduce((s, l) => s + l.unit_weight_g * l.qty, 0);
  const chargedG = chargedGrams(rawG, model.volumeFactor);
  const itemsCny = lines.reduce((s, l) => s + l.unit_price_cny * l.qty, 0);
  const shipCny = units > 0 ? shippingCnyForKg(chargedG / 1000, model) : 0;
  return {
    units,
    rawG,
    chargedG,
    itemsCny,
    shipCny,
    cashUsd: (itemsCny + shipCny) / model.fxRate,
  };
}

/** Marginal per-unit ranking key: profit using marginal (per-kg) freight, per charged gram. */
function marginalUnitProfit(c: RestockCandidate, model: ShippingModel, rates: ProfitRates): number | null {
  const w = num(c.unit_weight_g);
  const cg = chargedGrams(w, model.volumeFactor);
  const landedCny = num(c.last_unit_price_cny) + model.perKgCny * (cg / 1000);
  return expectedUnitProfitUsd(num(c.sell_price_usd), w, landedCny / model.fxRate, rates);
}

export function profitPerChargedGram(c: RestockCandidate, model: ShippingModel, rates: ProfitRates): number | null {
  const p = marginalUnitProfit(c, model, rates);
  if (p === null) return null;
  const cg = chargedGrams(num(c.unit_weight_g), model.volumeFactor);
  return cg > 0 ? p / cg : null;
}

/** Turn draft lines into priced lines (full shipping allocated by weight, like estimatePlan). */
export function priceLines(
  drafts: { c: RestockCandidate; qty: number; themed: boolean }[],
  model: ShippingModel,
  rates: ProfitRates,
): ProposalLine[] {
  const flat = drafts.map((d) => ({ unit_weight_g: num(d.c.unit_weight_g), unit_price_cny: num(d.c.last_unit_price_cny), qty: d.qty }));
  const t = parcelTotals(flat, model);
  return drafts.map((d) => {
    const w = num(d.c.unit_weight_g);
    const shipPerUnitCny = t.rawG > 0 ? t.shipCny * (w / t.rawG) : 0;
    const landedUsd = (num(d.c.last_unit_price_cny) + shipPerUnitCny) / model.fxRate;
    const p = expectedUnitProfitUsd(num(d.c.sell_price_usd), w, landedUsd, rates) ?? 0;
    const cg = chargedGrams(w, model.volumeFactor);
    return {
      product_id: d.c.product_id,
      code: d.c.code ?? null,
      name: d.c.name ?? null,
      qty: d.qty,
      unit_weight_g: w,
      unit_price_cny: num(d.c.last_unit_price_cny),
      sell_price_usd: num(d.c.sell_price_usd),
      themed: d.themed,
      landed_usd: round2(landedUsd),
      expected_profit_usd: round2(p),
      line_profit_usd: round2(p * d.qty),
      profit_per_charged_g: cg > 0 ? p / cg : 0,
      score_overall: d.c.score_overall ?? null,
    };
  });
}

/**
 * Hard cap: while physical OR charged grams exceed 8500, drop the weakest
 * (lowest expected-profit-per-charged-gram) line and record why.
 */
export function enforceHardCap(
  lines: ProposalLine[],
  model: ShippingModel = FALLBACK_MODEL,
): { lines: ProposalLine[]; dropped: SkippedLine[] } {
  let kept = lines.slice();
  const dropped: SkippedLine[] = [];
  const over = (ls: ProposalLine[]) => {
    const raw = ls.reduce((s, l) => s + l.unit_weight_g * l.qty, 0);
    return raw > HARD_CAP_GRAMS || chargedGrams(raw, model.volumeFactor) > HARD_CAP_GRAMS;
  };
  while (kept.length && over(kept)) {
    let wi = 0;
    for (let i = 1; i < kept.length; i++) if (kept[i].profit_per_charged_g < kept[wi].profit_per_charged_g) wi = i;
    const w = kept[wi];
    dropped.push({ product_id: w.product_id, code: w.code, reason: "hard_cap_8500g" });
    kept = kept.filter((_, i) => i !== wi);
  }
  return { lines: kept, dropped };
}

/** True when a set of lines is within the 8.5 kg physical and charged cap. */
export function withinHardCap(lines: { unit_weight_g: number; qty: number }[], model: ShippingModel = FALLBACK_MODEL): boolean {
  const raw = lines.reduce((s, l) => s + num(l.unit_weight_g) * num(l.qty), 0);
  return raw <= HARD_CAP_GRAMS && chargedGrams(raw, model.volumeFactor) <= HARD_CAP_GRAMS;
}

// ---------------------------------------------------------------------------
// Greedy fill
// ---------------------------------------------------------------------------

function rankCandidates(cs: RestockCandidate[], model: ShippingModel, rates: ProfitRates): RestockCandidate[] {
  return cs
    .map((c) => ({ c, k: profitPerChargedGram(c, model, rates) ?? -Infinity }))
    .sort((a, b) => {
      if (Math.abs(b.k - a.k) > 1e-9) return b.k - a.k;
      const sa = num(a.c.score_overall);
      const sb = num(b.c.score_overall);
      if (sb !== sa) return sb - sa;
      return String(a.c.code ?? a.c.product_id).localeCompare(String(b.c.code ?? b.c.product_id));
    })
    .map((x) => x.c);
}

/**
 * Add units one at a time to the best line while: marginal expected profit > 0,
 * total cash (items + full shipping) stays within cashLimitUsd, budget slice
 * (themed/general) stays within sliceLimitUsd, and the hard cap holds.
 */
function fillInto(
  drafts: DraftLine[],
  pool: RestockCandidate[],
  themed: boolean,
  sliceLimitUsd: number,
  cashLimitUsd: number,
  model: ShippingModel,
  rates: ProfitRates,
): void {
  const ranked = rankCandidates(pool, model, rates);
  const sliceStart = sliceSpend(drafts, themed, model);
  for (const c of ranked) {
    const mp = marginalUnitProfit(c, model, rates);
    if (mp === null || !(mp > 0)) continue;
    const want = Math.floor(num(c.suggested_qty));
    let d = drafts.find((x) => x.c.product_id === c.product_id);
    let added = 0;
    while ((d ? d.qty : 0) < want) {
      const trial: DraftLine[] = d ? drafts.map((x) => (x === d ? { ...x, qty: x.qty + 1 } : x)) : [...drafts, { c, qty: 1, themed }];
      const flat = trial.map((x) => ({ unit_weight_g: num(x.c.unit_weight_g), unit_price_cny: num(x.c.last_unit_price_cny), qty: x.qty }));
      if (!withinHardCap(flat, model)) break;
      const t = parcelTotals(flat, model);
      if (t.cashUsd > cashLimitUsd + 1e-9) break;
      if (sliceSpend(trial, themed, model) - sliceStart > sliceLimitUsd + 1e-9) break;
      if (d) d.qty += 1;
      else {
        d = { c, qty: 1, themed };
        drafts.push(d);
      }
      added++;
    }
    void added;
  }
}

/** Item cost (CNY->USD) of the themed or general slice; shipping is shared cash. */
function sliceSpend(drafts: DraftLine[], themed: boolean, model: ShippingModel): number {
  return drafts.filter((d) => d.themed === themed).reduce((s, d) => s + (num(d.c.last_unit_price_cny) * d.qty) / model.fxRate, 0);
}

// ---------------------------------------------------------------------------
// Main builder
// ---------------------------------------------------------------------------

export function buildRestockProposal(input: BuildInput): RestockProposal {
  const model = resolveShippingModel(input.model);
  const rates = resolveRates(input.rates);
  const holiday = holidayWindow(input.today);
  const exclude = new Set((input.excludeProductIds ?? []).map(String));
  const profit = input.profit30dUsd === null || input.profit30dUsd === undefined || !Number.isFinite(Number(input.profit30dUsd))
    ? null
    : Number(input.profit30dUsd);
  const softCap = softCapUsd(profit);

  const base = (status: ProposalStatus, reason: string | null): RestockProposal => ({
    status,
    reason,
    lines: [],
    skipped: [],
    dropped: [],
    trial_slots: [],
    themed_slots: [],
    holiday,
    caps: { profit_30d_usd: profit, soft_cap_usd: softCap, trial_reserve_usd: 0, themed_budget_usd: 0, hard_cap_grams: HARD_CAP_GRAMS },
    totals: { units: 0, raw_grams: 0, charged_grams: 0, items_usd: 0, ship_usd: 0, cash_usd: 0, expected_profit_usd: 0 },
    model,
    planner_path: PLANNER_PATH,
  });

  // Stop-restocking / excluded-score filters first: zero candidates -> silence.
  const all = (input.candidates ?? []).filter((c) => c && c.product_id);
  const skipped: SkippedLine[] = [];
  const live: RestockCandidate[] = [];
  for (const c of all) {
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
  const themedBudget = holiday.open ? round2(fillBudget * THEMED_SHARE) : 0;
  const generalBudget = round2(fillBudget - themedBudget);

  const drafts: DraftLine[] = [];
  const themedSlots: EmptySlot[] = [];
  if (themedBudget > 0) {
    if (holiday.beanie) {
      const codes = new Set<string>(BEANIE_THEMED_CODES);
      const themedPool = fillable.filter((c) => c.code && codes.has(String(c.code).toUpperCase()));
      fillInto(drafts, themedPool, true, themedBudget, fillBudget, model, rates);
      const left = round2(themedBudget - sliceSpend(drafts, true, model));
      if (left >= 1) themedSlots.push({ kind: "themed", budget_usd: left, holiday: holiday.holiday ?? undefined });
    } else {
      themedSlots.push({ kind: "themed", budget_usd: themedBudget, holiday: holiday.holiday ?? undefined });
    }
  }
  const themedIds = new Set(drafts.map((d) => d.c.product_id));
  const generalPool = fillable.filter((c) => !themedIds.has(c.product_id));
  // Themed empty-slot dollars stay reserved; general fill may use the rest of the cash.
  const reservedThemed = themedSlots.reduce((s, x) => s + x.budget_usd, 0);
  fillInto(drafts, generalPool, false, generalBudget, round2(fillBudget - reservedThemed), model, rates);

  let lines = priceLines(drafts, model, rates);
  // Final profit guard: drop lines whose fully-loaded profit is not > 0, then reprice.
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
    return { ...base("warn", "empty_after_filters"), skipped, dropped, trial_slots: trial.slots, themed_slots: themedSlots,
      caps: { profit_30d_usd: profit, soft_cap_usd: softCap, trial_reserve_usd: trial.reserve_usd, themed_budget_usd: themedBudget, hard_cap_grams: HARD_CAP_GRAMS } };
  }

  const t = parcelTotals(lines, model);
  return {
    status: "proposal",
    reason: null,
    lines,
    skipped,
    dropped,
    trial_slots: trial.slots,
    themed_slots: themedSlots,
    holiday,
    caps: { profit_30d_usd: profit, soft_cap_usd: softCap, trial_reserve_usd: trial.reserve_usd, themed_budget_usd: themedBudget, hard_cap_grams: HARD_CAP_GRAMS },
    totals: {
      units: t.units,
      raw_grams: Math.round(t.rawG),
      charged_grams: Math.round(t.chargedG),
      items_usd: round2(t.itemsCny / model.fxRate),
      ship_usd: round2(t.shipCny / model.fxRate),
      cash_usd: round2(t.cashUsd),
      expected_profit_usd: round2(lines.reduce((s, l) => s + l.line_profit_usd, 0)),
    },
    model,
    planner_path: PLANNER_PATH,
  };
}
