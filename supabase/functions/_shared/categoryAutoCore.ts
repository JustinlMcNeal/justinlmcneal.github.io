// KK Brain autonomous eBay category changes (Plan 61 Option A).
// Pure core: target category selection, required-specifics pre-check, variation skip, and all Plan 61/66 guards.
// No Deno, no node:*, no network.

import { isFrozen, normSku } from "./visibilityTriage.ts";

export const CATEGORY_AUTO_MODE = "category_auto";
export const CATEGORY_AUTO_ACT_TYPE = "ebay_category_auto";
export const CATEGORY_AUTO_DAILY_CAP = 2;
export const CATEGORY_AUTO_TOTAL_CAP = 6;
export const CATEGORY_EXPERIMENT_WINDOW_DAYS = 30;
export const CATEGORY_STOP_IF_WORSE_REVERTS = 2;

const CATEGORY_ID_RE = /^[0-9]{1,12}$/;

export interface TaxonomySuggestion {
  categoryId?: unknown;
  categoryName?: unknown;
  relevancy?: unknown;
  categoryTreeNodeLevel?: unknown;
}

export interface TargetAspectSpec {
  name?: unknown;
  required?: unknown;
  mode?: unknown;
  values?: unknown;
}

export interface CategoryPickResult {
  ok: boolean;
  categoryId: string | null;
  categoryName: string | null;
  reason: string;
}

export interface RequiredAspectsCheck {
  ok: boolean;
  missing: string[];
  invalid: string[];
  checked: number;
}

export interface CategoryGuardInput {
  sku: unknown;
  acts_enabled: unknown;
  act_type_enabled: Record<string, unknown> | null | undefined;
  daily_cap_setting: unknown;
  written_today: number;
  written_total: number;
  reverted_count: number;
  changed_skus: ReadonlySet<string>;
  open_experiment_skus: ReadonlySet<string>;
  ebay_status?: unknown;
  ebay_do_not_list: unknown;
  site_only_backorder: unknown;
  is_variation_group?: unknown;
  ebay_item_group_key?: unknown;
  ebay_offer_id?: unknown;
  ebay_listing_id?: unknown;
  current_category_id?: unknown;
  family_frozen?: boolean;
}

export interface CategoryGuardResult {
  ok: boolean;
  reason: string | null;
  remaining_cap: number;
}

const str = (v: unknown): string => String(v ?? "").trim();
const low = (v: unknown): string => str(v).toLowerCase();

export function validCategoryId(v: unknown): string | null {
  const s = str(v);
  return CATEGORY_ID_RE.test(s) ? s : null;
}

export function effectiveCategoryRemainingCap(
  dailyCapSetting: unknown,
  writtenToday: number,
  writtenTotal: number,
): number {
  const rawSetting = Number(dailyCapSetting);
  const dailyLimit = Number.isFinite(rawSetting) && rawSetting > 0
    ? Math.min(Math.floor(rawSetting), CATEGORY_AUTO_DAILY_CAP)
    : 0;
  if (dailyLimit <= 0) return 0;
  const t = Number.isFinite(writtenToday) ? Math.max(0, Math.floor(writtenToday)) : 0;
  const a = Number.isFinite(writtenTotal) ? Math.max(0, Math.floor(writtenTotal)) : 0;
  return Math.max(0, Math.min(dailyLimit - t, CATEGORY_AUTO_TOTAL_CAP - a));
}

/**
 * Pick a clearly better target category from eBay Taxonomy suggest_category results.
 * Switches ONLY when suggestions[0] has a valid numeric categoryId different from currentCategoryId
 * AND currentCategoryId is NOT already in the top 2 suggestions (avoiding churn on plausible fits).
 */
export function pickBetterCategory(input: {
  currentCategoryId: unknown;
  suggestions: readonly TaxonomySuggestion[] | null | undefined;
}): CategoryPickResult {
  const current = validCategoryId(input?.currentCategoryId);
  if (!current) return { ok: false, categoryId: null, categoryName: null, reason: "missing_current_category" };
  const list = Array.isArray(input?.suggestions) ? input.suggestions : [];
  if (!list.length) return { ok: false, categoryId: null, categoryName: null, reason: "no_suggestions" };

  const topId = validCategoryId(list[0]?.categoryId);
  const topName = str(list[0]?.categoryName) || null;
  if (!topId) return { ok: false, categoryId: null, categoryName: null, reason: "invalid_top_suggestion" };
  if (topId === current) return { ok: false, categoryId: null, categoryName: topName, reason: "already_best_category" };

  const secondId = list.length > 1 ? validCategoryId(list[1]?.categoryId) : null;
  if (secondId && secondId === current) {
    return { ok: false, categoryId: null, categoryName: topName, reason: "current_category_plausible" };
  }

  return { ok: true, categoryId: topId, categoryName: topName, reason: "clearly_better_top_suggestion" };
}

/**
 * Pre-check every required item specific for the target category against the listing's live aspects.
 * Any missing required aspect (or invalid SELECTION_ONLY value) fails closed so eBay never rejects the write.
 */
export function checkRequiredAspects(input: {
  targetAspects: readonly TargetAspectSpec[] | null | undefined;
  listingAspects: Record<string, unknown> | null | undefined;
}): RequiredAspectsCheck {
  const specs = Array.isArray(input?.targetAspects) ? input.targetAspects : [];
  const rawMap = input?.listingAspects && typeof input.listingAspects === "object" ? input.listingAspects : {};
  const byLower = new Map<string, string[]>();
  for (const [k, v] of Object.entries(rawMap)) {
    const key = low(k);
    if (!key) continue;
    const vals = Array.isArray(v)
      ? v.map((x) => str(x)).filter(Boolean)
      : str(v) ? [str(v)] : [];
    if (vals.length) byLower.set(key, vals);
  }

  const missing: string[] = [];
  const invalid: string[] = [];
  let checked = 0;

  for (const spec of specs) {
    if (spec?.required !== true) continue;
    const name = str(spec?.name);
    if (!name) continue;
    checked++;
    const present = byLower.get(low(name));
    if (!present || !present.length) {
      missing.push(name);
      continue;
    }
    const mode = str(spec?.mode).toUpperCase();
    const allowed = Array.isArray(spec?.values)
      ? (spec.values as unknown[]).map((x) => low(x)).filter(Boolean)
      : [];
    if (mode === "SELECTION_ONLY" && allowed.length > 0) {
      const allowedSet = new Set(allowed);
      if (!present.some((val) => allowedSet.has(low(val)))) {
        invalid.push(name);
      }
    }
  }

  return { ok: missing.length === 0 && invalid.length === 0, missing, invalid, checked };
}

/** Check whether diagnosis evidence marks category as family-frozen / teach-only / excluded. */
export function isCategoryFamilyFrozen(evidence: unknown): boolean {
  if (!evidence || typeof evidence !== "object") return false;
  const ev = evidence as Record<string, unknown>;
  if (ev.family_teach_only === true || ev.family_excluded === true) return true;
  if (low(ev.family_role) === "teach_only" || low(ev.family_role) === "excluded") return true;
  const frozen = Array.isArray(ev.family_frozen_levers)
    ? ev.family_frozen_levers.map((x) => low(x))
    : [];
  return frozen.includes("category") || frozen.includes("ebay_category");
}

/** Pure guard evaluation for one category_auto candidate. Fails closed on every seatbelt. */
export function evaluateCategoryCandidate(i: CategoryGuardInput): CategoryGuardResult {
  const remaining = effectiveCategoryRemainingCap(i.daily_cap_setting, i.written_today, i.written_total);
  if (i.acts_enabled !== true) return { ok: false, reason: "acts_disabled", remaining_cap: remaining };
  if (i.act_type_enabled?.[CATEGORY_AUTO_ACT_TYPE] !== true) {
    return { ok: false, reason: "act_type_disabled", remaining_cap: remaining };
  }
  if (Number(i.reverted_count ?? 0) >= CATEGORY_STOP_IF_WORSE_REVERTS) {
    return { ok: false, reason: "stop_if_worse_tripped", remaining_cap: remaining };
  }
  if (remaining <= 0) {
    return {
      ok: false,
      reason: i.written_total >= CATEGORY_AUTO_TOTAL_CAP ? "total_cap_reached" : "daily_cap_reached",
      remaining_cap: 0,
    };
  }
  const sku = normSku(i.sku);
  if (!sku) return { ok: false, reason: "missing_sku", remaining_cap: remaining };
  if (i.ebay_status !== undefined && low(i.ebay_status) !== "active") {
    return { ok: false, reason: "not_active", remaining_cap: remaining };
  }
  if (i.ebay_do_not_list !== false) return { ok: false, reason: "do_not_list", remaining_cap: remaining };
  if (i.site_only_backorder === true) return { ok: false, reason: "backorder", remaining_cap: remaining };
  if (isFrozen(sku)) return { ok: false, reason: "frozen_coin", remaining_cap: remaining };
  if (i.is_variation_group === true || str(i.ebay_item_group_key)) {
    return { ok: false, reason: "variation_group_skipped", remaining_cap: remaining };
  }
  if (!str(i.ebay_offer_id) || !str(i.ebay_listing_id)) {
    return { ok: false, reason: "missing_offer_or_listing_id", remaining_cap: remaining };
  }
  if (!validCategoryId(i.current_category_id)) {
    return { ok: false, reason: "missing_current_category", remaining_cap: remaining };
  }
  if (i.changed_skus.has(sku)) return { ok: false, reason: "already_changed", remaining_cap: remaining };
  if (i.open_experiment_skus.has(sku)) return { ok: false, reason: "open_experiment", remaining_cap: remaining };
  if (i.family_frozen === true) return { ok: false, reason: "family_frozen", remaining_cap: remaining };
  return { ok: true, reason: null, remaining_cap: remaining };
}
