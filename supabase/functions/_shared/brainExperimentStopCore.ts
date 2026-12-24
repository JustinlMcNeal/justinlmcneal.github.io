/**
 * KK Brain data-based experiment stops — pure stop + judge rules
 * (brain/67-data-based-experiment-stops phase 2, old phase 4).
 *
 * Spec: docs/plans/brain/67-data-based-experiment-stops/RULES.md sections 1-11.
 *
 * Pure on purpose: no imports at all (not even ./brainExperimentCore.ts), so
 * Deno edge functions and "node scripts/brain/67-data-stops-selftest.mjs"
 * (Node 24 strips the types) share it. Erasable TypeScript only. Zero I/O:
 * every function decides on the rows it is handed. No Deno / node: / network.
 *
 * Days are America/New_York dates. The ET date of started_at is the first
 * after day; the day before it is the last before day.
 */

export const RULES_VERSION_V2 = 2;
export const MIN_DAYS = 7;
export const CAP_DAYS = 30;
export const BASELINE_MAX_DAYS = 60;
export const PACE_DAYS = 14;
export const START_GATE_MAX_DAYS = 30;
/** Store-sized start gate (Justin 2026-12-23): minimum 30-day paces to start an experiment. */
export const START_GATE_TEXT_IMPRESSIONS_30D = 300;
export const START_GATE_MONEY_VIEWS_30D = 15;
export const START_GATE_INVISIBLE_IMPRESSIONS_30D = 100;
export const KEEP_MIN_ADJUSTED_LIFT = 0.3;
export const COMPARISON_MIN_CATEGORY = 3;
export const BAND_LOW = 0.5;
export const BAND_HIGH = 2;
export const VISIBILITY_FIRST = "visibility_first";

const DAY_MS = 86_400_000;

export type FunnelStep = "visibility" | "click" | "conversion" | "money";
export type StopMetric = "impression_days" | "clicks" | "views";
export type JudgedMetric = "impressions_per_day" | "ctr" | "sales_per_view" | "profit_per_impression";
export type CostClass = "cosmetic" | "cost";
export type ChangeKind =
  | "image" | "title" | "description" | "specifics" | "category"
  | "price" | "ads" | "bundle" | "ship_offer" | "multi_buy"
  | "retired_photo" | "v1" | "unknown";

/** Daily row from brain_ebay_listing_traffic (search_views/search_impressions are search-only counts; click_through_rate is a 0..1 search-only fraction). */
export interface TrafficDay {
  metric_date: string;
  impressions?: number | string | null;
  views?: number | string | null;
  search_impressions?: number | string | null;
  search_views?: number | string | null;
  click_through_rate?: number | string | null;
  transactions?: number | string | null;
}

export interface PeriodTotals {
  days: number;
  impression_days: number;
  impressions: number;
  search_impressions: number;
  clicks: number;
  views: number;
  transactions: number;
  /** Settled profit in cents when supplied (money step); null otherwise. */
  profit_cents: number | null;
}

// ------------------------------------------------------------------
// Small helpers
// ------------------------------------------------------------------

function num(v: unknown): number {
  const n = typeof v === "string" ? Number(v) : typeof v === "number" ? v : 0;
  return Number.isFinite(n) ? n : 0;
}

function ms(t: string | number | Date): number {
  return t instanceof Date ? t.getTime() : typeof t === "number" ? t : Date.parse(String(t));
}

function token(v: unknown): string {
  return typeof v === "string" ? v.trim().toLowerCase().replace(/[\s-]+/g, "_") : "";
}

/** America/New_York calendar date (YYYY-MM-DD) of a timestamp, or the date itself. */
export function etDate(t: string | number | Date): string {
  if (typeof t === "string" && /^\d{4}-\d{2}-\d{2}$/.test(t.trim())) return t.trim();
  const d = new Date(ms(t));
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(d);
  const get = (k: string) => parts.find((p) => p.type === k)?.value ?? "";
  return get("year") + "-" + get("month") + "-" + get("day");
}

/** YYYY-MM-DD shifted by whole days. */
export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** Whole days from a to b (b - a). */
export function daysBetween(a: string, b: string): number {
  const p = (s: string) => { const [y, m, d] = s.split("-").map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((p(b) - p(a)) / DAY_MS);
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

// ------------------------------------------------------------------
// 1. Lever -> step, cost class
// ------------------------------------------------------------------

const V1_LEVERS = new Set(["relaunch", "season", "supplier"]);

/** Change kind from the stored lever plus change_text / optimizer field (RULES 1). */
export function changeKind(input: {
  lever: unknown;
  change_text?: unknown;
  change_kind?: unknown;
  platform?: unknown;
}): ChangeKind {
  if (token(input.platform) === "site") return "v1";
  const lever = token(input.lever);
  const text = typeof input.change_text === "string" ? input.change_text.trim().toLowerCase() : "";
  const hint = token(input.change_kind);
  if (V1_LEVERS.has(lever)) return "v1";
  if (lever === "multi_buy") return "multi_buy";
  if (lever === "category" || lever === "ebay_category") return "category";
  if (lever === "price" || lever === "ebay_price") return "price";
  if (lever === "ads" || lever === "ebay_ads") return "ads";
  if (lever === "bundle" || lever === "bundle_discount") return "bundle";
  if (lever === "ship_offer" || lever === "best_offer") return "ship_offer";
  if (lever === "image" || lever === "images") {
    const src = hint || text;
    if (/\b(brighten|reorder|append)\b/.test(src) && !/\b(crop|hero|swap)\b/.test(src)) return "retired_photo";
    return "image";
  }
  if (lever === "description" || lever === "ebay_description") return "description";
  if (lever === "aspects" || lever === "ebay_aspects" || lever === "specifics" || lever === "item_specifics") return "specifics";
  if (lever === "title" || lever === "ebay_title") {
    const src = hint || text;
    if (/^(description|ebay_description)\b/.test(src)) return "description";
    if (/^(aspects|ebay_aspects|specifics|item_specifics)\b/.test(src)) return "specifics";
    if (/^(category|ebay_category)\b/.test(src)) return "category";
    return "title";
  }
  return "unknown";
}

export function stepForKind(kind: ChangeKind): FunnelStep | null {
  switch (kind) {
    case "category": case "specifics": return "visibility";
    case "image": case "title": case "retired_photo": return "click";
    case "description": return "conversion";
    case "price": case "ads": case "bundle": case "ship_offer": case "multi_buy": return "money";
    default: return null;
  }
}

/** Parse "lever: before -> after" numbers (e.g. "price: 12.99 -> 11.69"). */
function arrowNumbers(text: unknown): { before: number; after: number } | null {
  if (typeof text !== "string") return null;
  const m = /(-?\d+(?:\.\d+)?)\s*%?\s*(?:->|=>|→)\s*\$?(-?\d+(?:\.\d+)?)/.exec(text);
  if (!m) return null;
  return { before: Number(m[1]), after: Number(m[2]) };
}

/**
 * Cost class for the neutral rule (RULES 8). Price is cost either way (detail);
 * an ads rate cut is cosmetic-like; unknown money direction is cost (safe: revert).
 */
export function costClass(kind: ChangeKind, input: {
  change_text?: unknown;
  before_value?: number | null;
  after_value?: number | null;
} = {}): CostClass | null {
  switch (kind) {
    case "image": case "title": case "description": case "specifics": case "category": case "retired_photo":
      return "cosmetic";
    case "price": case "bundle": case "ship_offer": case "multi_buy":
      return "cost";
    case "ads": {
      let before = input.before_value ?? null;
      let after = input.after_value ?? null;
      if (before == null || after == null) {
        const a = arrowNumbers(input.change_text);
        if (a) { before = a.before; after = a.after; }
      }
      if (before != null && after != null && after < before) return "cosmetic";
      return "cost";
    }
    default:
      return null;
  }
}

export interface StepSpec {
  step: FunnelStep;
  stop_metric: StopMetric;
  sample_target: number;
  judged_metric: JudgedMetric;
}

export function stepSpec(step: FunnelStep): StepSpec {
  switch (step) {
    case "visibility": return { step, stop_metric: "impression_days", sample_target: 14, judged_metric: "impressions_per_day" };
    case "click": return { step, stop_metric: "clicks", sample_target: 40, judged_metric: "ctr" };
    case "conversion": return { step, stop_metric: "views", sample_target: 200, judged_metric: "sales_per_view" };
    case "money": return { step, stop_metric: "clicks", sample_target: 40, judged_metric: "profit_per_impression" };
  }
}

/** Everything a start path writes for a v2 row; null when the lever stays v1. */
export function classifyExperiment(input: {
  lever: unknown; change_text?: unknown; change_kind?: unknown; platform?: unknown;
}): (StepSpec & { kind: ChangeKind; cost_class: CostClass; rules_version: 2; retired: boolean }) | null {
  const kind = changeKind(input);
  const step = stepForKind(kind);
  const cc = costClass(kind, input);
  if (!step || !cc) return null;
  return { kind, cost_class: cc, rules_version: 2, retired: kind === "retired_photo", ...stepSpec(step) };
}

export function v2Window(startedAt: string | number | Date): {
  min_ends_at: string; cap_ends_at: string; window_ends_at: string;
} {
  const s = ms(startedAt);
  const cap = new Date(s + CAP_DAYS * DAY_MS).toISOString();
  return { min_ends_at: new Date(s + MIN_DAYS * DAY_MS).toISOString(), cap_ends_at: cap, window_ends_at: cap };
}

// ------------------------------------------------------------------
// 2. Progress from daily traffic rows
// ------------------------------------------------------------------

export function emptyTotals(): PeriodTotals {
  return { days: 0, impression_days: 0, impressions: 0, search_impressions: 0, clicks: 0, views: 0, transactions: 0, profit_cents: null };
}

/** Sum rows with from <= metric_date <= to (inclusive). */
export function sumTraffic(rows: readonly TrafficDay[], from: string, to: string): PeriodTotals {
  const t = emptyTotals();
  const seen = new Set<string>();
  for (const r of rows || []) {
    const d = String(r?.metric_date ?? "").slice(0, 10);
    if (!d || d < from || d > to) continue;
    seen.add(d);
    const imp = num(r.impressions);
    const searchImp = num(r.search_impressions);
    t.impressions += imp;
    t.search_impressions += searchImp;
    if (r.search_views !== null && r.search_views !== undefined) {
      t.clicks += num(r.search_views);
    } else if (r.search_impressions !== null && r.search_impressions !== undefined) {
      t.clicks += searchImp * num(r.click_through_rate);
    }
    t.views += num(r.views);
    t.transactions += num(r.transactions);
    if (r.impressions !== null && r.impressions !== undefined) t.impression_days += 1;
  }
  t.days = seen.size;
  t.clicks = round4(t.clicks);
  return t;
}

export function stopProgress(metric: StopMetric, t: PeriodTotals): number {
  if (metric === "clicks") return t.clicks;
  if (metric === "views") return t.views;
  return t.impression_days;
}

/** After period: start ET date through the last imported date (or today when none given). */
export function afterPeriod(startedAt: string | number | Date, lastImportedDate?: string | null, now?: string | number | Date) {
  const from = etDate(startedAt);
  const to = lastImportedDate ? String(lastImportedDate).slice(0, 10) : etDate(now ?? Date.now());
  return { from, to: to < from ? from : to };
}

// ------------------------------------------------------------------
// 3. Nightly hold / judge / cap decision
// ------------------------------------------------------------------

export interface StopDecisionInput {
  started_at: string | number | Date;
  now: string | number | Date;
  progress: number;
  target: number;
  min_ends_at?: string | null;
  cap_ends_at?: string | null;
  /** Existing v1 early-harm / contamination verdict, passed through unchanged. */
  harm?: boolean;
  harm_reason?: string | null;
  contamination_reason?: string | null;
  /** Money step: unsettled eligible orders and the grace already stamped. */
  settlement?: { unsettled_orders: number; grace_hours?: number } | null;
}

export interface StopDecision {
  action: "hold" | "judge" | "close";
  outcome: "inconclusive" | "revert" | null;
  closed_reason: string | null;
  reason: "early_harm" | "contaminated" | "before_min" | "target_met" | "below_target" | "settlement_grace" | "cap_reached";
  settlement_grace_until: string | null;
}

export function stopDecision(i: StopDecisionInput): StopDecision {
  const now = ms(i.now);
  const w = v2Window(i.started_at);
  const minEnd = i.min_ends_at ? ms(i.min_ends_at) : ms(w.min_ends_at);
  const capEnd = i.cap_ends_at ? ms(i.cap_ends_at) : ms(w.cap_ends_at);
  const base = { outcome: null, closed_reason: null, settlement_grace_until: null } as const;
  if (i.harm) return { ...base, action: "close", outcome: "revert", closed_reason: i.harm_reason || "early_harm_stop", reason: "early_harm" };
  if (i.contamination_reason) {
    return { ...base, action: "close", outcome: null, closed_reason: i.contamination_reason, reason: "contaminated" };
  }
  if (now < minEnd) return { ...base, action: "hold", reason: "before_min" };
  if (num(i.progress) >= num(i.target) && num(i.target) > 0) {
    if (i.settlement && num(i.settlement.unsettled_orders) > 0) {
      const grace = (i.settlement.grace_hours ?? 48) * 3600_000;
      if (now < capEnd + grace) {
        return { ...base, action: "hold", reason: "settlement_grace", settlement_grace_until: new Date(capEnd + grace).toISOString() };
      }
    }
    return { ...base, action: "judge", reason: "target_met" };
  }
  if (now < capEnd) return { ...base, action: "hold", reason: "below_target" };
  return { ...base, action: "close", outcome: "inconclusive", closed_reason: "not_enough_traffic", reason: "cap_reached" };
}

// ------------------------------------------------------------------
// 4. Start gate
// ------------------------------------------------------------------

export function startGate(input: {
  step: FunnelStep;
  rows: readonly TrafficDay[];
  /** Last imported date; the pace window is the 14 days ending there. */
  as_of: string;
  imported_days?: number | null;
}): { allowed: boolean; hold_reason: string | null; pace_per_day: number; projected_days: number | null; days_used: number } {
  if (input.step === "visibility") return { allowed: true, hold_reason: null, pace_per_day: 0, projected_days: null, days_used: 0 };
  const to = String(input.as_of).slice(0, 10);
  const from = addDays(to, -(PACE_DAYS - 1));
  const t = sumTraffic(input.rows, from, to);
  const days = input.imported_days != null ? Math.min(PACE_DAYS, Math.max(0, num(input.imported_days))) : Math.min(PACE_DAYS, t.days);
  // Store-sized start gate (Justin 2026-12-23): title / photo / description (click, conversion) need a 30-day
  // impression pace >= 300; price / ads / Best Offer / bundle / multi-buy (money) need a 30-day views pace >= 15.
  // Listings under 100 impressions per 30 days stay visibility_first for every gated lever.
  const textStep = input.step === "click" || input.step === "conversion";
  const total = textStep ? t.impressions : t.views;
  const target = textStep ? START_GATE_TEXT_IMPRESSIONS_30D : START_GATE_MONEY_VIEWS_30D;
  const pace = days > 0 ? total / days : 0;
  const impPace30 = days > 0 ? (t.impressions / days) * START_GATE_MAX_DAYS : 0;
  const projected = pace > 0 ? target / pace : null;
  const allowed = days > 0 && pace * START_GATE_MAX_DAYS >= target && impPace30 >= START_GATE_INVISIBLE_IMPRESSIONS_30D;
  return { allowed, hold_reason: allowed ? null : VISIBILITY_FIRST, pace_per_day: round4(pace), projected_days: projected === null ? null : round4(projected), days_used: days };
}

// ------------------------------------------------------------------
// 5. Baseline look-back
// ------------------------------------------------------------------

export function baselineLookback(input: {
  started_at: string | number | Date;
  metric: StopMetric;
  target: number;
  rows: readonly TrafficDay[];
}): { from: string; to: string; days: number; progress: number; thin: boolean } {
  const to = addDays(etDate(input.started_at), -1);
  let progress = 0;
  let from = to;
  for (let back = 0; back < BASELINE_MAX_DAYS; back++) {
    from = addDays(to, -back);
    const day = sumTraffic(input.rows, from, from);
    progress += stopProgress(input.metric, day);
    if (progress >= input.target && input.target > 0) {
      return { from, to, days: back + 1, progress: round4(progress), thin: false };
    }
  }
  return { from, to, days: BASELINE_MAX_DAYS, progress: round4(progress), thin: true };
}

// ------------------------------------------------------------------
// 6. Comparison group and adjusted lift
// ------------------------------------------------------------------

export interface ComparisonCandidate {
  sku: string;
  category_id?: string | number | null;
  impressions_30d?: number | string | null;
  do_not_list?: boolean | null;
  frozen?: boolean | null;
  backorder?: boolean | null;
  stock?: number | string | null;
  /** A write on this listing during the before or after period. */
  written_in_period?: boolean | null;
  open_experiment?: boolean | null;
}

export const FROZEN_SKUS: readonly string[] = ["KK-0067", "KK-0069", "KK-0067-0069B", "KK-0025", "KK-0034", "KK-0034B", "KK-0054"];

export function normSku(s: unknown): string {
  return String(s ?? "").trim().toUpperCase().replace(/_/g, "-");
}

export function isFrozenSku(s: unknown): boolean {
  return FROZEN_SKUS.includes(normSku(s));
}

export function pickComparisonGroup(
  listing: { sku: string; category_id?: string | number | null; impressions_30d?: number | string | null },
  candidates: readonly ComparisonCandidate[],
): { basis: "category" | "band" | "none"; members: string[] } {
  const self = normSku(listing.sku);
  const eligible = (candidates || []).filter((c) =>
    normSku(c.sku) !== self &&
    c.do_not_list !== true &&
    c.frozen !== true && !isFrozenSku(c.sku) &&
    c.backorder !== true &&
    num(c.stock) > 0 &&
    c.written_in_period !== true &&
    c.open_experiment !== true);
  const cat = listing.category_id == null ? null : String(listing.category_id);
  const sameCat = cat == null ? [] : eligible.filter((c) => c.category_id != null && String(c.category_id) === cat);
  const uniq = (xs: ComparisonCandidate[]) => [...new Set(xs.map((c) => normSku(c.sku)))].sort();
  if (sameCat.length >= COMPARISON_MIN_CATEGORY) return { basis: "category", members: uniq(sameCat) };
  const base = num(listing.impressions_30d);
  const band = base > 0
    ? eligible.filter((c) => num(c.impressions_30d) >= BAND_LOW * base && num(c.impressions_30d) <= BAND_HIGH * base)
    : [];
  if (band.length > 0) return { basis: "band", members: uniq(band) };
  return { basis: "none", members: [] };
}

/** Judged metric value for a step over one period's totals. */
export function judgedValue(step: FunnelStep, t: PeriodTotals): number | null {
  switch (step) {
    case "visibility": return t.impression_days > 0 ? t.impressions / t.impression_days : (t.days > 0 ? t.impressions / t.days : null);
    case "click": return t.search_impressions > 0 ? t.clicks / t.search_impressions : null;
    case "conversion": return t.views > 0 ? t.transactions / t.views : null;
    case "money": return t.impressions > 0 && t.profit_cents != null ? t.profit_cents / t.impressions : null;
  }
}

function ratio(after: number | null, before: number | null): number | null {
  if (after == null || before == null || !(before > 0)) return null;
  return after / before;
}

export interface AdjustedLift {
  listing_before: number | null;
  listing_after: number | null;
  listing_ratio: number | null;
  group_before: number | null;
  group_after: number | null;
  group_ratio: number | null;
  adjusted_lift: number | null;
  no_comparison_group: boolean;
  notes: string[];
}

export function adjustedLift(input: {
  step: FunnelStep;
  listing_before: PeriodTotals;
  listing_after: PeriodTotals;
  /** Pooled totals over group members, same dates; null when there is no group. */
  group_before?: PeriodTotals | null;
  group_after?: PeriodTotals | null;
}): AdjustedLift {
  const lb = judgedValue(input.step, input.listing_before);
  const la = judgedValue(input.step, input.listing_after);
  const lr = ratio(la, lb);
  const hasGroup = !!(input.group_before && input.group_after);
  const gb = hasGroup ? judgedValue(input.step, input.group_before as PeriodTotals) : null;
  const ga = hasGroup ? judgedValue(input.step, input.group_after as PeriodTotals) : null;
  const gr = hasGroup ? ratio(ga, gb) : null;
  const notes: string[] = [];
  let lift: number | null = null;
  let noGroup = !hasGroup;
  if (lr == null) {
    notes.push("no measurable lift");
  } else if (hasGroup && gr != null && gr > 0) {
    lift = lr / gr - 1;
  } else {
    noGroup = true;
    lift = lr - 1;
  }
  if (noGroup) notes.push("no comparison group");
  return {
    listing_before: lb, listing_after: la, listing_ratio: lr,
    group_before: gb, group_after: ga, group_ratio: gr,
    adjusted_lift: lift == null ? null : Math.round(lift * 1e6) / 1e6,
    no_comparison_group: noGroup, notes,
  };
}

// ------------------------------------------------------------------
// 7-9. Keep bar, harm, neutral
// ------------------------------------------------------------------

export interface JudgeV2Input {
  kind: ChangeKind;
  cost_class?: CostClass | null;
  change_text?: unknown;
  before_value?: number | null;
  after_value?: number | null;
  adjusted_lift: number | null;
  harm?: boolean;
  harm_reason?: string | null;
  /** Profit per unit after, in cents; negative = harm. */
  profit_per_unit_cents?: number | null;
  no_comparison_group?: boolean;
  thin_baseline?: boolean;
}

export interface JudgeV2Result {
  outcome: "keep" | "revert";
  closed_reason: "target_keep" | "neutral_keep" | "neutral_revert" | "window_harm" | string;
  harm: boolean;
  cost_class: CostClass | null;
}

export function judgeV2(i: JudgeV2Input): JudgeV2Result {
  const cc = i.cost_class ?? costClass(i.kind, i);
  const ppuNeg = i.profit_per_unit_cents != null && num(i.profit_per_unit_cents) < 0;
  if (i.harm || ppuNeg) {
    return { outcome: "revert", closed_reason: i.harm_reason || "window_harm", harm: true, cost_class: cc };
  }
  const lift = i.adjusted_lift;
  if (lift != null && Number.isFinite(lift) && lift >= KEEP_MIN_ADJUSTED_LIFT - 1e-9) {
    return { outcome: "keep", closed_reason: "target_keep", harm: false, cost_class: cc };
  }
  if (cc === "cost") return { outcome: "revert", closed_reason: "neutral_revert", harm: false, cost_class: cc };
  return { outcome: "keep", closed_reason: "neutral_keep", harm: false, cost_class: cc };
}

// ------------------------------------------------------------------
// v1 -> v2 conversion of a running row (gated phase 5 dry list / convert)
// ------------------------------------------------------------------

export interface RunningRow {
  id?: string;
  sku?: string;
  platform?: string | null;
  lever: string;
  change_text?: string | null;
  status?: string;
  started_at: string | null;
  rules_version?: number | null;
}

export function convertRunningRow(row: RunningRow, now: string | number | Date): {
  convert: boolean;
  reason: string;
  rules_version: number;
  funnel_step: FunnelStep | null;
  stop_metric: StopMetric | null;
  sample_target: number | null;
  min_ends_at: string | null;
  cap_ends_at: string | null;
  window_ends_at: string | null;
  past_cap: boolean;
  next_review: "close_not_enough_traffic_if_unmet" | "v2_review" | "v1_unchanged";
} {
  const cls = classifyExperiment(row);
  const stay = (reason: string) => ({
    convert: false, reason, rules_version: 1, funnel_step: null, stop_metric: null, sample_target: null,
    min_ends_at: null, cap_ends_at: null, window_ends_at: null, past_cap: false, next_review: "v1_unchanged" as const,
  });
  if (!cls) return stay(token(row.platform) === "site" ? "site_row_stays_v1" : "v1_lever");
  if (!row.started_at) return stay("no_started_at");
  const w = v2Window(row.started_at);
  const pastCap = ms(now) >= ms(w.cap_ends_at);
  return {
    convert: true,
    reason: cls.retired ? "retired_photo_tweak_runs_to_cap" : "v2",
    rules_version: 2,
    funnel_step: cls.step,
    stop_metric: cls.stop_metric,
    sample_target: cls.sample_target,
    ...w,
    past_cap: pastCap,
    next_review: pastCap ? "close_not_enough_traffic_if_unmet" : "v2_review",
  };
}
