// itemSpecificsAutoCore — automated item_specifics writer (mode item_specifics_auto).
// Pure planning helpers. No I/O, no imports except the pure plan 72 aspect-gap module, no node:* imports.
// Reuses plan 72 recommendedGaps + fillValue: only RECOMMENDED missing aspects, values only from the
// product's own facts or one exact same-family value. Merge-only: existing aspects are never changed.

import {
  ASPECT_FILL_DAILY_CAP_DEFAULT,
  type AspectValueMap,
  type CategoryAspect,
  fillValue,
  protectedReason,
  recommendedGaps,
} from "./aspectGapCore.ts";

export const ITEM_SPECIFICS_AUTO_MODE = "item_specifics_auto";
export const ITEM_SPECIFICS_AUTO_ACT_TYPE = "ebay_item_specifics_auto";
export const ITEM_SPECIFICS_AUTO_DAILY_CAP_DEFAULT = ASPECT_FILL_DAILY_CAP_DEFAULT;

// ebay-manage-listing normalizeProductAspects() adds these with placeholder defaults when missing
// (Brand "Unbranded", Type from title, Department "Unisex Adults", Color "Multicolor").
export const NORMALIZE_DEFAULT_ASPECTS: readonly string[] = ["Brand", "Type", "Department", "Color"];

const norm = (s: unknown): string => String(s ?? "").trim().toLowerCase();

export function dailyCap(raw: unknown): number {
  const n = Number(raw);
  if (raw === null || raw === undefined || raw === "" || !Number.isFinite(n) || n < 0) return ITEM_SPECIFICS_AUTO_DAILY_CAP_DEFAULT;
  return Math.floor(n);
}

export interface DiagnosisRow {
  sku?: unknown;
  lever?: unknown;
  reviewed_lever?: unknown;
  cause?: unknown;
  rank?: unknown;
  priority_score?: unknown;
  is_variation_group?: unknown;
}

export interface Candidate {
  sku: string;
  source: "item_specifics" | "visibility_first";
  rank: number | null;
  priority_score: number | null;
}

/** lever item_specifics always; with includeVisibilityFirst, other visibility_first rows too. Ranked by priority_score desc, rank asc. */
export function selectCandidates(rows: DiagnosisRow[], includeVisibilityFirst: boolean): Candidate[] {
  const out = new Map<string, Candidate>();
  for (const r of rows || []) {
    const sku = String(r?.sku ?? "").trim().toUpperCase();
    if (!sku) continue;
    const lv = norm(r.reviewed_lever ?? r.lever);
    let source: Candidate["source"] | null = null;
    if (lv === "item_specifics") source = "item_specifics";
    else if (includeVisibilityFirst && norm(r.cause) === "visibility_first") source = "visibility_first";
    if (!source || out.has(sku)) continue;
    const rank = r.rank === null || r.rank === undefined || r.rank === "" ? null : Number(r.rank);
    const ps = r.priority_score === null || r.priority_score === undefined || r.priority_score === "" ? null : Number(r.priority_score);
    out.set(sku, {
      sku,
      source,
      rank: rank !== null && Number.isFinite(rank) ? rank : null,
      priority_score: ps !== null && Number.isFinite(ps) ? ps : null,
    });
  }
  return Array.from(out.values()).sort((a, b) => {
    if (a.source !== b.source) return a.source === "item_specifics" ? -1 : 1;
    const pa = a.priority_score ?? -Infinity, pb = b.priority_score ?? -Infinity;
    if (pa !== pb) return pb - pa;
    const ra = a.rank ?? Infinity, rb = b.rank ?? Infinity;
    if (ra !== rb) return ra - rb;
    return a.sku.localeCompare(b.sku);
  });
}

/** Aspect names that define the variations of a group (never written at group level). */
export function variationAspectNames(variesBy: unknown): string[] {
  const v = (variesBy && typeof variesBy === "object" ? variesBy : {}) as Record<string, unknown>;
  const names: string[] = [];
  const push = (x: unknown) => {
    const s = String(x ?? "").trim();
    if (s && !names.some((n) => norm(n) === norm(s))) names.push(s);
  };
  if (Array.isArray(v.aspectsImageVariesBy)) for (const x of v.aspectsImageVariesBy) push(x);
  if (Array.isArray(v.specifications)) for (const s of v.specifications) push((s as Record<string, unknown>)?.name);
  return names;
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^$()|[\]{}\\]/g, "\\$&");
}

/** Allowed taxonomy values that appear as whole words in the product name. */
export function titleFactValues(name: string, allowed: string[]): string[] {
  const text = " " + String(name ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ") + " ";
  const hits: string[] = [];
  for (const v of allowed || []) {
    const t = String(v ?? "").trim();
    if (t.length < 3) continue;
    const needle = " " + t.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim() + " ";
    if (needle.trim() && text.includes(needle) && !hits.includes(t)) hits.push(t);
  }
  void escapeRe;
  return hits;
}

// Shape / pattern / motif words that are not characters. They may appear in eBay's Character
// value list, but a product-name match on one of them (e.g. "Heart Embossed") must not fill
// Character. They stay valid for Theme / Pattern; family-verified Character values are unaffected.
export const CHARACTER_NON_CHARACTER_WORDS: readonly string[] = [
  "heart", "hearts", "star", "stars", "flower", "flowers", "daisy", "daisies", "cherry", "cherries",
  "bow", "bows", "pearl", "pearls", "floral", "checkered", "plaid", "leopard", "butterfly", "butterflies",
  "strawberry", "strawberries", "moon", "cloud", "clouds", "sun", "rainbow", "leaf", "leaves",
  "mushroom", "mushrooms", "shell", "rose", "roses", "tulip", "tulips", "dot", "dots", "polka dot",
  "stripe", "stripes", "striped", "geometric", "animal print", "zebra", "cow print", "marble",
];

function normWords(s: unknown): string {
  return String(s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

/** True when a Character value is only a shape/pattern/motif word. */
export function isNonCharacterWord(v: unknown): boolean {
  return CHARACTER_NON_CHARACTER_WORDS.includes(normWords(v));
}

export interface FactInput {
  name?: string | null;
  variantOptions?: { option_name?: unknown; option_value?: unknown }[];
}

/**
 * Product facts per gap: variant option whose option_name equals the aspect (one distinct value),
 * else exactly one allowed taxonomy value found in the product name. Ambiguous -> no fact.
 */
export function buildProductFacts(gapNames: { name: string; allowed_values: string[] }[], input: FactInput): { facts: AspectValueMap; ambiguous: string[] } {
  const facts: AspectValueMap = {};
  const ambiguous: string[] = [];
  for (const g of gapNames) {
    const vals = new Set<string>();
    for (const o of input.variantOptions || []) {
      if (norm(o?.option_name) === norm(g.name)) {
        const v = String(o?.option_value ?? "").trim();
        if (v) vals.add(v);
      }
    }
    if (vals.size === 1) {
      facts[g.name] = Array.from(vals)[0];
      continue;
    }
    if (vals.size > 1) {
      ambiguous.push(g.name);
      continue;
    }
    let hits = titleFactValues(String(input.name ?? ""), g.allowed_values);
    if (norm(g.name) === "character") hits = hits.filter((h) => !isNonCharacterWord(h));
    if (hits.length === 1) facts[g.name] = hits[0];
    else if (hits.length > 1) ambiguous.push(g.name);
  }
  return { facts, ambiguous };
}

export interface PlanInput {
  sku: string;
  isVariationGroup: boolean;
  variationAspects: string[];
  ebay_do_not_list?: boolean;
  frozen?: boolean;
  backorder?: boolean;
  protected?: boolean;
  ebay_status?: unknown;
  categoryAspects: CategoryAspect[];
  listingAspects: AspectValueMap;
  productFacts?: AspectValueMap;
  familyValues?: Record<string, string[] | null | undefined>;
}

export interface ProposedAspect {
  aspect: string;
  value: string;
  value_source: string;
}

export interface PlanResult {
  ok: boolean;
  skipped_reason: string | null;
  proposed: ProposedAspect[];
  unfilled: { aspect: string; reason: string }[];
  variation_aspects_skipped: string[];
  merged_aspects: Record<string, string[]>;
  would_invent_defaults: string[];
}

function toArrayMap(m: AspectValueMap): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const [k, v] of Object.entries(m || {})) {
    const arr = (Array.isArray(v) ? v : [v]).map((x) => String(x ?? "").trim()).filter(Boolean);
    if (arr.length) out[k] = arr;
  }
  return out;
}

function hasKey(m: Record<string, unknown>, name: string): boolean {
  return Object.keys(m).some((k) => norm(k) === norm(name) && (Array.isArray(m[k]) ? (m[k] as unknown[]).some((x) => String(x ?? "").trim()) : String(m[k] ?? "").trim()));
}

/** Which placeholder defaults ebay-manage-listing would add to this merged aspect set. */
export function inventedDefaults(merged: Record<string, unknown>, isGroup: boolean, variationAspects: string[]): string[] {
  const variesColor = isGroup && variationAspects.some((n) => norm(n) === "color");
  return NORMALIZE_DEFAULT_ASPECTS.filter((n) => !(n === "Color" && variesColor) && !hasKey(merged, n));
}

export function planItemSpecificsFill(i: PlanInput): PlanResult {
  const base: PlanResult = { ok: false, skipped_reason: null, proposed: [], unfilled: [], variation_aspects_skipped: [], merged_aspects: toArrayMap(i.listingAspects), would_invent_defaults: [] };
  const prot = protectedReason({ sku: i.sku, ebay_do_not_list: i.ebay_do_not_list, frozen: i.frozen, backorder: i.backorder, protected: i.protected } as never);
  if (prot) return { ...base, skipped_reason: prot };
  if (norm(i.ebay_status) !== "active") return { ...base, skipped_reason: "not_active" };
  if (!Array.isArray(i.categoryAspects) || !i.categoryAspects.length) return { ...base, skipped_reason: "category_aspects_unknown" };

  const variation = i.isVariationGroup ? i.variationAspects : [];
  const gaps = recommendedGaps(i.categoryAspects, i.listingAspects);
  for (const g of gaps) {
    if (variation.some((n) => norm(n) === norm(g.name))) {
      base.variation_aspects_skipped.push(g.name);
      continue;
    }
    const f = fillValue(g, i.productFacts, i.familyValues);
    if (f.value !== null && f.value_source) base.proposed.push({ aspect: g.name, value: f.value, value_source: f.value_source });
    else base.unfilled.push({ aspect: g.name, reason: f.reason ?? "no_source" });
  }
  if (!base.proposed.length) {
    return { ...base, skipped_reason: gaps.length ? "no_verified_fill_value" : "no_recommended_gaps" };
  }
  const merged = toArrayMap(i.listingAspects);
  for (const p of base.proposed) {
    if (hasKey(merged, p.aspect)) continue; // merge-only: never overwrite
    merged[p.aspect] = [p.value];
  }
  base.merged_aspects = merged;
  base.would_invent_defaults = inventedDefaults(merged, i.isVariationGroup, variation);
  base.ok = true;
  return base;
}

/** Verify a read-back: every before aspect unchanged and every proposed aspect present. */
export function verifyMerge(before: AspectValueMap, after: AspectValueMap, proposed: ProposedAspect[]): boolean {
  const b = toArrayMap(before), a = toArrayMap(after);
  for (const [k, v] of Object.entries(b)) {
    const ak = Object.keys(a).find((x) => norm(x) === norm(k));
    if (!ak || JSON.stringify(a[ak]) !== JSON.stringify(v)) return false;
  }
  for (const p of proposed) {
    const ak = Object.keys(a).find((x) => norm(x) === norm(p.aspect));
    if (!ak) return false;
  }
  return true;
}
