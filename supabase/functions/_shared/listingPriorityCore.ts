// KK Brain plan 70 phase 3 -- diagnosis priority core (pure rules).
// Contract: docs/plans/brain/70-smart-ctr-and-nonblocking-multibuy/README.md (priority_score locks).
// Pure: no imports, no Deno, no Node builtins, no network, no model, no SQL. Callers pass facts in.
//   low_ctr        = weight x search_impressions_30d x max(0, target_ctr - smoothed_search_ctr), target_ctr = max(benchmark, floor)
//   low_conversion = weight x warm views x unit value (warm views = search_views_30d else views_30d;
//                    unit value = profit_per_unit_usd when > 0 else thin_margin_usd, the plan 65 $2 bar)
//   other causes   = expected_profit_usd
// Missing input -> 0. Rounded to 4 dp.

export interface PriorityConfig {
  priority_funnel_weight?: number | null;
  thin_margin_usd?: number | null;
}

export interface PriorityFacts {
  sku?: string | null;
  search_impressions_30d?: number | null;
  smoothed_search_ctr?: number | null;
  ctr_benchmark?: number | null;
  ctr_floor?: number | null;
  search_views_30d?: number | null;
  views_30d?: number | null;
  profit_per_unit_usd?: number | null;
  thin_margin_usd?: number | null;
  expected_profit_usd?: number | null;
}

export interface PriorityRow {
  sku?: string | null;
  priority_score?: number | null;
  expected_profit_usd?: number | null;
}

export const DEFAULT_THIN_MARGIN_USD = 2;

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const r4 = (v: number): number => Math.round(v * 10000) / 10000;

export function priorityScore(cause: string | null | undefined, facts: PriorityFacts | null | undefined, cfg: PriorityConfig = {}): number {
  const f = facts ?? {};
  const w0 = num(cfg.priority_funnel_weight);
  const weight = w0 !== null && w0 >= 0 ? w0 : 1;
  if (cause === "low_ctr") {
    const imp = num(f.search_impressions_30d);
    const sm = num(f.smoothed_search_ctr);
    const b = num(f.ctr_benchmark);
    const fl = num(f.ctr_floor);
    if (imp === null || sm === null || (b === null && fl === null)) return 0;
    const target = Math.max(b ?? 0, fl ?? 0);
    return r4(weight * Math.max(0, imp) * Math.max(0, target - sm));
  }
  if (cause === "low_conversion") {
    const warm = num(f.search_views_30d) ?? num(f.views_30d);
    if (warm === null) return 0;
    const p = num(f.profit_per_unit_usd);
    const unit = p !== null && p > 0 ? p : num(f.thin_margin_usd) ?? num(cfg.thin_margin_usd) ?? DEFAULT_THIN_MARGIN_USD;
    return r4(weight * Math.max(0, warm) * Math.max(0, unit));
  }
  const ep = num(f.expected_profit_usd);
  return ep === null ? 0 : r4(ep);
}

// score DESC, expected profit DESC, sku ASC (code-unit order, locale-free).
export function comparePriority(a: PriorityRow, b: PriorityRow): number {
  const sa = num(a.priority_score) ?? 0, sb = num(b.priority_score) ?? 0;
  if (sa !== sb) return sb - sa;
  const ea = num(a.expected_profit_usd) ?? 0, eb = num(b.expected_profit_usd) ?? 0;
  if (ea !== eb) return eb - ea;
  const ka = String(a.sku ?? ""), kb = String(b.sku ?? "");
  return ka < kb ? -1 : ka > kb ? 1 : 0;
}
