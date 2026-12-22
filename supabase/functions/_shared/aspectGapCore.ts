// aspectGapCore — KK Brain plan 72 (winner cloning + impression growth), phase 4.
// Pure Recommended item-specifics gap + fill planner. No I/O, no imports, no network, no DB.
// Required-aspect gaps stay plan 61's; this module only plans Recommended (not required) fills.
// Fill values come only from the product's own facts or an exact same-family value; never invented.

export type AspectUsage = "RECOMMENDED" | "OPTIONAL" | string | null | undefined;

export interface CategoryAspect {
  name: string;
  required?: boolean;
  usage?: AspectUsage; // eBay aspectConstraint.aspectUsage; unknown (old cache rows) = not recommended
  mode?: string; // "SELECTION_ONLY" (enumerated) | "FREE_TEXT"
  dataType?: string;
  values?: string[];
}

export type AspectValueMap = Record<string, string | string[] | null | undefined>;

export interface AspectGap {
  name: string;
  mode: string;
  dataType: string;
  allowed_values: string[];
  enumerated: boolean;
}

export type FillSource = "product_fact" | "family_exact";
export type NoFillReason = "no_source" | "not_in_allowed_list" | "family_conflict";

export interface FillResult {
  value: string | null;
  value_source: FillSource | null;
  reason: NoFillReason | null;
}

export interface AspectListing {
  listing_id: string;
  sku: string;
  family_key?: string | null;
  ebay_category_id: string | null;
  priority_score?: number | null;
  ebay_do_not_list?: boolean;
  frozen?: boolean;
  backorder?: boolean;
  protected?: boolean;
  categoryAspects: CategoryAspect[];
  listingAspects: AspectValueMap;
  productFacts?: AspectValueMap;
  familyValues?: Record<string, string[] | null | undefined>; // aspect name -> values same-family siblings use
}

export interface AspectFillConfig {
  aspect_fill_daily_cap?: number | null; // listings per ET day (default 3)
  used_today?: number | null; // aspect_fill listings already proposed today
}

export interface AspectFill {
  aspect: string;
  value: string;
  value_source: FillSource;
  allowed_values: string[];
}

export interface AspectFillProposal {
  kind: "aspect_fill";
  listing_id: string;
  sku: string;
  family_key: string | null;
  ebay_category_id: string | null;
  fills: AspectFill[];
  unfilled: { aspect: string; reason: NoFillReason }[];
  recommended_gap_count: number;
}

export interface CategoryGapCount {
  ebay_category_id: string;
  listings_with_gaps: number;
  proposed_gap_count: number; // fills inside open aspect_fill proposals
  deferred_gap_count: number; // fillable but over the daily cap
  unfillable_gap_count: number; // no source / not allowed / family conflict
  recommended_gap_count: number; // proposed + deferred + unfillable
}

export interface AspectFillPlan {
  proposals: AspectFillProposal[];
  unfilled: { listing_id: string; sku: string; ebay_category_id: string | null; aspect: string; reason: NoFillReason }[];
  deferred: { listing_id: string; sku: string; ebay_category_id: string | null; fill_count: number }[];
  skipped: { listing_id: string; sku: string; reason: string }[];
  category_counts: Record<string, CategoryGapCount>;
  cap: number;
  remaining_cap: number;
}

export const ASPECT_FILL_DAILY_CAP_DEFAULT = 3;
export const FROZEN_SKUS: readonly string[] = ["KK-0025", "KK-0034", "KK-0034B", "KK-0054", "KK-0067", "KK-0069", "KK-0067-0069B"];
export const NO_CATEGORY_KEY = "unknown";

const norm = (s: unknown): string => String(s ?? "").trim().toLowerCase();

function valuesOf(v: string | string[] | null | undefined): string[] {
  if (v === null || v === undefined) return [];
  const arr = Array.isArray(v) ? v : [v];
  return arr.map((x) => String(x ?? "").trim()).filter((x) => x.length > 0);
}

function lookup(map: AspectValueMap | Record<string, string[] | null | undefined> | undefined, name: string): string[] {
  if (!map) return [];
  const key = norm(name);
  for (const k of Object.keys(map)) if (norm(k) === key) return valuesOf(map[k] as string | string[] | null | undefined);
  return [];
}

export function isRecommendedUsage(usage: AspectUsage): boolean {
  return norm(usage) === "recommended";
}

/** Missing aspects whose eBay usage is RECOMMENDED and that are not required. Unknown usage fails closed. */
export function recommendedGaps(categoryAspects: CategoryAspect[], listingAspects: AspectValueMap): AspectGap[] {
  const out: AspectGap[] = [];
  const seen = new Set<string>();
  for (const a of categoryAspects || []) {
    const key = norm(a?.name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    if (a.required === true) continue; // plan 61 owns required gaps
    if (!isRecommendedUsage(a.usage)) continue;
    if (lookup(listingAspects, a.name).length > 0) continue;
    const mode = String(a.mode || "FREE_TEXT");
    out.push({
      name: String(a.name).trim(),
      mode,
      dataType: String(a.dataType || "STRING"),
      allowed_values: valuesOf(a.values),
      enumerated: mode.toUpperCase() === "SELECTION_ONLY",
    });
  }
  return out;
}

function allowedMatch(gap: AspectGap, value: string): string | null {
  if (!gap.enumerated) return value;
  const hit = gap.allowed_values.find((v) => norm(v) === norm(value));
  return hit ?? null;
}

/** Own product fact first, else one exact same-family value; enumerated values must be in eBay's list. */
export function fillValue(
  gap: AspectGap,
  productFacts: AspectValueMap | undefined,
  familyValues: Record<string, string[] | null | undefined> | undefined,
): FillResult {
  let sawDisallowed = false;
  const facts = lookup(productFacts, gap.name);
  if (facts.length > 0) {
    const v = allowedMatch(gap, facts[0]);
    if (v !== null) return { value: v, value_source: "product_fact", reason: null };
    sawDisallowed = true;
  }
  const fam = lookup(familyValues, gap.name);
  if (fam.length > 0) {
    const distinct = Array.from(new Set(fam));
    if (distinct.length !== 1) return { value: null, value_source: null, reason: "family_conflict" };
    const exact = distinct[0];
    if (gap.enumerated && !gap.allowed_values.includes(exact)) {
      return { value: null, value_source: null, reason: "not_in_allowed_list" };
    }
    return { value: exact, value_source: "family_exact", reason: null };
  }
  return { value: null, value_source: null, reason: sawDisallowed ? "not_in_allowed_list" : "no_source" };
}

export function protectedReason(l: AspectListing): string | null {
  if (l.ebay_do_not_list === true) return "do_not_list";
  if (l.frozen === true || FROZEN_SKUS.includes(String(l.sku || "").trim().toUpperCase())) return "frozen";
  if (l.backorder === true) return "backorder";
  if (l.protected === true) return "protected";
  return null;
}

function catKey(id: string | null | undefined): string {
  const s = String(id ?? "").trim();
  return s || NO_CATEGORY_KEY;
}

function bumpCat(counts: Record<string, CategoryGapCount>, id: string | null, field: "proposed_gap_count" | "deferred_gap_count" | "unfillable_gap_count", n: number) {
  const k = catKey(id);
  const c = counts[k] || (counts[k] = { ebay_category_id: k, listings_with_gaps: 0, proposed_gap_count: 0, deferred_gap_count: 0, unfillable_gap_count: 0, recommended_gap_count: 0 });
  c[field] += n;
  c.recommended_gap_count += n;
}

/** Plan capped aspect_fill proposals (cap counts listings per ET day). Protected listings are never read. */
export function planAspectFills(listings: AspectListing[], cfg: AspectFillConfig = {}): AspectFillPlan {
  const rawCap = cfg.aspect_fill_daily_cap;
  const cap = Number.isFinite(rawCap as number) && (rawCap as number) >= 0 ? Math.floor(rawCap as number) : ASPECT_FILL_DAILY_CAP_DEFAULT;
  const used = Number.isFinite(cfg.used_today as number) && (cfg.used_today as number) > 0 ? Math.floor(cfg.used_today as number) : 0;
  let remaining = Math.max(0, cap - used);

  const plan: AspectFillPlan = { proposals: [], unfilled: [], deferred: [], skipped: [], category_counts: {}, cap, remaining_cap: remaining };
  type Cand = { l: AspectListing; fills: AspectFill[]; unfilled: { aspect: string; reason: NoFillReason }[]; gaps: number };
  const cands: Cand[] = [];

  for (const l of listings || []) {
    const pr = protectedReason(l);
    if (pr) { plan.skipped.push({ listing_id: l.listing_id, sku: l.sku, reason: pr }); continue; }
    const gaps = recommendedGaps(l.categoryAspects || [], l.listingAspects || {});
    if (gaps.length === 0) continue;
    const fills: AspectFill[] = [];
    const unfilled: { aspect: string; reason: NoFillReason }[] = [];
    for (const g of gaps) {
      const r = fillValue(g, l.productFacts, l.familyValues);
      if (r.value !== null && r.value_source) fills.push({ aspect: g.name, value: r.value, value_source: r.value_source, allowed_values: g.allowed_values });
      else unfilled.push({ aspect: g.name, reason: r.reason || "no_source" });
    }
    const k = catKey(l.ebay_category_id);
    const c = plan.category_counts[k] || (plan.category_counts[k] = { ebay_category_id: k, listings_with_gaps: 0, proposed_gap_count: 0, deferred_gap_count: 0, unfillable_gap_count: 0, recommended_gap_count: 0 });
    c.listings_with_gaps += 1;
    for (const u of unfilled) {
      plan.unfilled.push({ listing_id: l.listing_id, sku: l.sku, ebay_category_id: l.ebay_category_id ?? null, aspect: u.aspect, reason: u.reason });
    }
    bumpCat(plan.category_counts, l.ebay_category_id ?? null, "unfillable_gap_count", unfilled.length);
    if (fills.length > 0) cands.push({ l, fills, unfilled, gaps: gaps.length });
  }

  cands.sort((a, b) =>
    b.fills.length - a.fills.length ||
    (Number(b.l.priority_score) || 0) - (Number(a.l.priority_score) || 0) ||
    String(a.l.sku).localeCompare(String(b.l.sku)) ||
    String(a.l.listing_id).localeCompare(String(b.l.listing_id)));

  for (const c of cands) {
    if (remaining > 0) {
      remaining -= 1;
      plan.proposals.push({
        kind: "aspect_fill",
        listing_id: c.l.listing_id,
        sku: c.l.sku,
        family_key: c.l.family_key ?? null,
        ebay_category_id: c.l.ebay_category_id ?? null,
        fills: c.fills,
        unfilled: c.unfilled,
        recommended_gap_count: c.gaps,
      });
      bumpCat(plan.category_counts, c.l.ebay_category_id ?? null, "proposed_gap_count", c.fills.length);
    } else {
      plan.deferred.push({ listing_id: c.l.listing_id, sku: c.l.sku, ebay_category_id: c.l.ebay_category_id ?? null, fill_count: c.fills.length });
      bumpCat(plan.category_counts, c.l.ebay_category_id ?? null, "deferred_gap_count", c.fills.length);
    }
  }
  plan.remaining_cap = remaining;
  return plan;
}
