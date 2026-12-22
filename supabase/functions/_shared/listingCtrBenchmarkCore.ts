// KK Brain plan 70 phase 3 -- search-CTR benchmark core (pure rules).
// Contract: docs/plans/brain/70-smart-ctr-and-nonblocking-multibuy/README.md (locks + Phase 1 findings).
// Pure: no imports, no Deno, no Node builtins, no network, no model, no SQL. Callers pass facts and config in.
// Thresholds live in public.brain_ctr_benchmark_config (migration 20270258); DEFAULT_CTR_CONFIG mirrors its
// column defaults and is used when the row is missing.

export interface CtrConfig {
  min_search_days: number;
  min_search_impressions: number;
  bayes_prior_impressions: number;
  ctr_floor_start: number;
  ctr_floor_target: number;
  ctr_floor_ramp: number;
  zero_sales_min_views: number;
  ctr_exhaust_window_days: number;
  ctr_exhaust_max_fails: number;
  min_category_listings: number;
  search_window_days: number;
  priority_funnel_weight: number;
}

export const DEFAULT_CTR_CONFIG: Readonly<CtrConfig> = Object.freeze({
  min_search_days: 7,
  min_search_impressions: 200,
  bayes_prior_impressions: 100,
  ctr_floor_start: 0.015,
  ctr_floor_target: 0.02,
  ctr_floor_ramp: 0.6,
  zero_sales_min_views: 10,
  ctr_exhaust_window_days: 90,
  ctr_exhaust_max_fails: 2,
  min_category_listings: 4,
  search_window_days: 30,
  priority_funnel_weight: 1,
});

// low_ctr when smoothed < max(CTR_LOW_FACTOR x benchmark, floor); strong when smoothed >= CTR_STRONG_FACTOR x benchmark.
export const CTR_LOW_FACTOR = 0.7;
export const CTR_STRONG_FACTOR = 1.5;

export type CtrStatus = "low" | "ok" | "strong" | "no_data";

export interface SearchDay {
  day?: string | null; // YYYY-MM-DD
  search_impressions?: number | string | null;
  search_views?: number | string | null;
}

export interface SearchCtrFacts {
  search_impressions_30d: number;
  search_views_30d: number;
  search_days: number;
  search_ctr: number | null; // raw views / impressions
  usable: boolean;
}

export interface BenchmarkGroup {
  basis: "category" | "store";
  group_key?: string | number | null;
  listing_count?: number | string | null; // usable listings in the group
  p75_search_ctr?: number | string | null;
  pooled_search_ctr?: number | string | null;
}

export interface BenchmarkPick {
  ctr_basis: string; // category:<id> or store
  benchmark: number;
  prior_ctr: number | null;
  listing_count: number;
}

export interface CtrVerdict {
  status: CtrStatus;
  ctr_basis: string; // category:<id> / store / total_fallback
  ctr_thin: boolean;
  reason: string | null;
  search_ctr: number | null;
  smoothed_search_ctr: number | null;
  benchmark: number | null;
  floor: number;
  threshold: number | null;
  strong_at: number | null;
  target_ctr: number | null;
  prior_ctr: number | null;
  search_impressions_30d: number;
  search_views_30d: number;
  search_days: number;
}

function toNum(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

const r6 = (v: number | null): number | null => (v === null ? null : Math.round(v * 1e6) / 1e6);

const DAY_MS = 86400000;
function dayMs(s: unknown): number | null {
  if (typeof s !== "string" || s.length < 10) return null;
  const t = Date.parse(s.slice(0, 10) + "T00:00:00Z");
  return Number.isFinite(t) ? t : null;
}

// Merge a brain_ctr_benchmark_config row over the code defaults (numeric strings accepted; bad values ignored).
export function resolveCtrConfig(row?: Record<string, unknown> | null): CtrConfig {
  const out: CtrConfig = { ...DEFAULT_CTR_CONFIG };
  if (!row) return out;
  for (const k of Object.keys(DEFAULT_CTR_CONFIG) as (keyof CtrConfig)[]) {
    const v = toNum(row[k]);
    if (v !== null && v >= 0) out[k] = v;
  }
  return out;
}

// Sum search data over the window. Only days with non-null search_impressions count.
// When rows carry a day, keep those within window days of asOf (default: newest day).
export function searchCtrFacts(
  days: SearchDay[] | null | undefined,
  window: number = DEFAULT_CTR_CONFIG.search_window_days,
  cfg: CtrConfig = DEFAULT_CTR_CONFIG,
  asOf?: string | null,
): SearchCtrFacts {
  const rows = (days ?? []).filter((d) => d && toNum(d.search_impressions) !== null);
  const stamps = rows.map((d) => dayMs(d.day)).filter((t): t is number => t !== null);
  const anchor = dayMs(asOf) ?? (stamps.length ? Math.max(...stamps) : null);
  let imp = 0, views = 0, undated = 0;
  const seen = new Set<number>();
  for (const d of rows) {
    const t = dayMs(d.day);
    if (t !== null && anchor !== null) {
      const age = (anchor - t) / DAY_MS;
      if (age < 0 || age >= window) continue;
      seen.add(t);
    } else {
      undated++;
    }
    imp += Math.max(0, toNum(d.search_impressions) ?? 0);
    views += Math.max(0, toNum(d.search_views) ?? 0);
  }
  const search_days = seen.size + undated;
  return {
    search_impressions_30d: imp,
    search_views_30d: views,
    search_days,
    search_ctr: imp > 0 ? views / imp : null,
    usable: search_days >= cfg.min_search_days && imp >= cfg.min_search_impressions,
  };
}

// Empirical Bayes: (views + priorImpressions x priorCtr) / (impressions + priorImpressions).
export function smoothSearchCtr(
  views: number | null | undefined,
  impressions: number | null | undefined,
  priorCtr: number | null | undefined,
  priorImpressions: number | null | undefined,
): number | null {
  const v = Math.max(0, toNum(views) ?? 0);
  const i = Math.max(0, toNum(impressions) ?? 0);
  const pc = Math.max(0, toNum(priorCtr) ?? 0);
  const pi = Math.max(0, toNum(priorImpressions) ?? 0);
  const denom = i + pi;
  if (denom <= 0) return null;
  return (v + pi * pc) / denom;
}

// Own category when it has >= min_category_listings usable listings, else the store.
// prior_ctr is that group's pooled search CTR over its usable listings.
export function pickBenchmark(
  listing: { ebay_category_id?: string | number | null } | null | undefined,
  groups: BenchmarkGroup[] | null | undefined,
  cfg: CtrConfig = DEFAULT_CTR_CONFIG,
): BenchmarkPick | null {
  const gs = groups ?? [];
  const catKey = listing?.ebay_category_id == null ? "" : String(listing.ebay_category_id).trim();
  if (catKey) {
    const cat = gs.find((g) => g.basis === "category" && String(g.group_key ?? "").trim() === catKey);
    const count = toNum(cat?.listing_count) ?? 0;
    const p75 = toNum(cat?.p75_search_ctr);
    if (cat && count >= cfg.min_category_listings && p75 !== null) {
      return { ctr_basis: "category:" + catKey, benchmark: p75, prior_ctr: toNum(cat.pooled_search_ctr), listing_count: count };
    }
  }
  const store = gs.find((g) => g.basis === "store");
  const sp75 = toNum(store?.p75_search_ctr);
  if (!store || sp75 === null) return null;
  return { ctr_basis: "store", benchmark: sp75, prior_ctr: toNum(store.pooled_search_ctr), listing_count: toNum(store.listing_count) ?? 0 };
}

// clamp(ctr_floor_ramp x store top-quartile search CTR, ctr_floor_start, ctr_floor_target).
export function effectiveFloor(storeP75: number | null | undefined, cfg: CtrConfig = DEFAULT_CTR_CONFIG): number {
  const lo = cfg.ctr_floor_start;
  const hi = Math.max(lo, cfg.ctr_floor_target);
  const p = toNum(storeP75);
  if (p === null) return lo;
  return Math.min(hi, Math.max(lo, cfg.ctr_floor_ramp * p));
}

// max(0.7 x benchmark, floor); no benchmark -> floor.
export function ctrThreshold(benchmark: number | null | undefined, floor: number): number {
  const b = toNum(benchmark);
  return b === null ? floor : Math.max(CTR_LOW_FACTOR * b, floor);
}

// Judge on the SMOOTHED search CTR. Thin data or no benchmark -> no_data with ctr_basis total_fallback
// (caller uses the old total-CTR rule and says so).
export function classifyCtr(input: {
  facts: SearchCtrFacts;
  pick: BenchmarkPick | null;
  floor: number;
  cfg?: CtrConfig;
}): CtrVerdict {
  const cfg = input.cfg ?? DEFAULT_CTR_CONFIG;
  const f = input.facts;
  const pick = input.pick;
  const base = {
    search_ctr: r6(f.search_ctr),
    floor: input.floor,
    search_impressions_30d: f.search_impressions_30d,
    search_views_30d: f.search_views_30d,
    search_days: f.search_days,
  };
  if (!f.usable || !pick) {
    return {
      ...base,
      status: "no_data",
      ctr_basis: "total_fallback",
      ctr_thin: !f.usable,
      reason: !f.usable ? "thin_search_data" : "no_benchmark",
      smoothed_search_ctr: null,
      benchmark: pick ? pick.benchmark : null,
      threshold: null,
      strong_at: null,
      target_ctr: null,
      prior_ctr: pick ? pick.prior_ctr : null,
    };
  }
  const smoothed = smoothSearchCtr(f.search_views_30d, f.search_impressions_30d, pick.prior_ctr, cfg.bayes_prior_impressions);
  const threshold = ctrThreshold(pick.benchmark, input.floor);
  const strongAt = CTR_STRONG_FACTOR * pick.benchmark;
  const target = Math.max(pick.benchmark, input.floor);
  let status: CtrStatus = "no_data";
  if (smoothed !== null) status = smoothed < threshold ? "low" : smoothed >= strongAt ? "strong" : "ok";
  return {
    ...base,
    status,
    ctr_basis: smoothed === null ? "total_fallback" : pick.ctr_basis,
    ctr_thin: false,
    reason: smoothed === null ? "no_benchmark" : null,
    smoothed_search_ctr: r6(smoothed),
    benchmark: pick.benchmark,
    threshold: r6(threshold),
    strong_at: r6(strongAt),
    target_ctr: r6(target),
    prior_ctr: pick.prior_ctr,
  };
}
