// KK Brain plan 64 family listing learning -- phase 8 (create-time family prior).
// Plan 52 / 28 draft titles for a NEW listing in a known product-type family start from the family pattern
// plus that product's own true facts (README Amendment 2026-12-20):
//   proven (plan 67 target_keep) pattern -> title shape applied to this product's own facts
//   weak observational prior             -> may shape the draft when no proven pattern exists
//   family refusal / demoted pattern     -> ignored (never shapes a draft)
//   do-not-list, frozen coin, backorder, IP risk -> refused (no family title; the builder still refuses DNL)
// Group drafts stay accurate for every variant: no single variant's value lands in a group title.
// Never copies a sibling's or the teacher's exact title. Seasonal keywords drop after their end date.
// No live write here: the title only rides the existing plan 52 / 28 preview -> confirm -> publish path.
// Tables come from migration 20270252 (gated phase 11); until then the loader returns null and the
// draft title is the product name exactly as before. No Deno, no node:, no network imports.

import {
  DEFAULT_FAMILY_MAP, type FamilyMap, familyOf, isCloneTitle, isDnlSku, isFrozenTeacher, normSku, normTitle,
  TITLE_MAX,
} from "./familyListingLearningCore.ts";
import {
  distinguishingTokens, dropExpiredSeasonal, isMissingFamilyTable, liveSeasonal, seasonalOf, type StoredTextPattern,
  type StoredTextRefusal,
} from "./familyListingLearningText.ts";

// Tight keyword rules for a new SKU that is not in the family map yet. Order matters (specific first).
// Packs / sets are their own family; only packs with a known pack family are matched.
const NEW_FAMILY_RULES: readonly { family: string; re: RegExp; pack?: boolean }[] = [
  { family: "beanie_pack", re: /\bbeanies?\b/i, pack: true },
  { family: "charm_pack", re: /\b(charms?|keychains?)\b/i, pack: true },
  { family: "earflap_beanie", re: /\b(ear\s?flaps?|trapper)\b/i },
  { family: "balaclava", re: /\bbalaclava\b/i },
  { family: "beanie", re: /\bbeanies?\b/i },
  { family: "wristlet_keychain", re: /\bwristlet\b/i },
  { family: "carabiner_keychain", re: /\bcarabiner\b/i },
  { family: "charm_keychain", re: /\b(keychains?|key\s?chains?|bag charms?|charms?)\b/i },
  { family: "bracelet", re: /\bbracelets?\b/i },
  { family: "necklace", re: /\bnecklaces?\b/i },
  { family: "belt", re: /\bbelts?\b/i },
  { family: "plush", re: /\bplush(ie)?\b/i },
];
const PACK_RE = /\b(\d+\s?-?\s?(pack|pcs?|pieces?)|pack|set of \d+|bundle)\b/i;

/** Known product-type family for a new SKU: map first, then tight name keywords. Coins never infer. */
export function familyForNew(i: { sku?: unknown; name?: unknown; member_family?: string | null; map?: FamilyMap }): string | null {
  const map = i.map ?? DEFAULT_FAMILY_MAP;
  const mf = String(i.member_family ?? "").trim();
  if (mf && map[mf]) return mf;
  const byMap = familyOf(i.sku, map);
  if (byMap) return byMap;
  const name = String(i.name ?? "");
  if (!name.trim() || /\bcoins?\b/i.test(name)) return null;
  const pack = PACK_RE.test(name) || /B$/.test(normSku(i.sku));
  for (const r of NEW_FAMILY_RULES) {
    if (!!r.pack !== pack) continue;
    if (r.re.test(name) && map[r.family]) return r.family;
  }
  return null;
}

export interface FamilyCreateContext {
  family: string;
  patterns: StoredTextPattern[];
  refusals: StoredTextRefusal[];
  sibling_titles: string[];
  today: string; // YYYY-MM-DD Eastern
}

export interface FamilyCreateProduct {
  code?: string | null;
  name?: string | null;
  ebay_do_not_list?: boolean | null;
  backorder?: boolean | null;
  ip_risk?: boolean | null;
}

export type FamilyCreatePlan =
  | { mode: "none"; reason: string; family: string | null }
  | { mode: "refused"; reason: string; family: string | null }
  | {
    mode: "family_title"; family: string; kind: "proven_pattern" | "weak_prior"; pattern_id: string; pattern_key: string;
    teacher_sku: string; title: string; seasonal_keywords: string[];
  };

function strList(v: unknown): string[] {
  return Array.isArray(v) ? v.map((x) => String(x ?? "").trim()).filter(Boolean) : [];
}

function fitLength(words: string[], max: number): string {
  let out = "";
  for (const w of words) {
    const next = out ? out + " " + w : w;
    if (next.length > max) break;
    out = next;
  }
  return out;
}

/** Product facts for create-time slots. A single listing may carry its one variant value; a group never does. */
export function createFacts(i: {
  product: FamilyCreateProduct | null | undefined;
  variation_values?: readonly string[] | null;
  extra?: Readonly<Record<string, string | null | undefined>> | null;
}): Record<string, string> {
  const f: Record<string, string> = {};
  const name = String(i.product?.name ?? "").trim();
  if (name) { f.product = name; f.name = name; }
  for (const [k, v] of Object.entries(i.extra ?? {})) {
    const val = String(v ?? "").trim();
    if (k && val && !f[k]) f[k] = val;
  }
  const vals = strList(i.variation_values);
  if (vals.length === 1 && !f.color) f.color = vals[0];
  if (vals.length >= 2) delete f.color;
  return f;
}

/**
 * Pure: the draft title a new listing gets from its family. none/refused = caller keeps the product name.
 * A group (2+ variation values) never names one variant's value, so the title stays true for every variant.
 */
export function planCreateFamilyTitle(input: {
  product: FamilyCreateProduct | null | undefined;
  ctx: FamilyCreateContext | null | undefined;
  variation_values?: readonly string[] | null;
  extra_facts?: Readonly<Record<string, string | null | undefined>> | null;
  max?: number;
}): FamilyCreatePlan {
  const ctx = input.ctx ?? null;
  const p = input.product ?? null;
  const sku = normSku(p?.code);
  const family = ctx?.family ?? null;
  if (!p) return { mode: "none", reason: "no_product", family };
  if (p.ebay_do_not_list !== false || isDnlSku(sku)) return { mode: "refused", reason: "do_not_list", family };
  if (isFrozenTeacher(sku)) return { mode: "refused", reason: "frozen_coin", family };
  if (p.backorder === true) return { mode: "refused", reason: "backorder", family };
  if (p.ip_risk === true) return { mode: "refused", reason: "ip_risk", family };
  if (!ctx || !family) return { mode: "none", reason: "no_family", family: null };

  const refused = (pt: StoredTextPattern) => ctx.refusals.some((r) => r.active !== false && r.family_key === pt.family_key && r.lever === pt.lever && (r.pattern_key == null || r.pattern_key === pt.pattern_key));
  const mine = ctx.patterns.filter((pt) => pt.family_key === family && pt.lever === "title" && pt.status === "active" && !refused(pt));
  const proven = mine.filter((pt) => pt.strength === "target_keep");
  const weak = mine.filter((pt) => pt.strength === "observational");
  const pick = proven[0] ?? weak[0];
  if (!pick) {
    const all = ctx.patterns.filter((pt) => pt.family_key === family && pt.lever === "title");
    if (all.some(refused)) return { mode: "none", reason: "family_refusal", family };
    if (all.some((pt) => pt.status !== "active")) return { mode: "none", reason: "pattern_demoted", family };
    return { mode: "none", reason: "no_pattern", family };
  }
  const kind = proven[0] ? "proven_pattern" : "weak_prior";
  const slots = strList(pick.pattern?.slots);
  if (!slots.length) return { mode: "none", reason: "pattern_has_no_slots", family };
  const seasonal = seasonalOf(pick.pattern);
  const today = ctx.today;
  const vals = strList(input.variation_values);
  const group = vals.length >= 2;
  const variantWords = new Set(group ? vals.flatMap((v) => normTitle(v).split(" ").filter(Boolean)) : []);
  const facts = createFacts({ product: p, variation_values: vals, extra: input.extra_facts });

  const words: string[] = [];
  const seen = new Set<string>();
  const push = (txt: string) => {
    for (const w of txt.split(/\s+/).filter(Boolean)) {
      const k = normTitle(w);
      if (!k || seen.has(k) || variantWords.has(k)) continue;
      seen.add(k);
      words.push(w);
    }
  };
  for (const slot of slots) {
    if (slot.startsWith("season:")) {
      const tok = slot.slice(7);
      const s = seasonal.find((x) => x.token === tok);
      if (s && today <= s.ends) push(tok);
      continue;
    }
    const v = facts[slot];
    if (v) push(String(v));
  }
  const teacher = typeof pick.pattern?.teacher_change_text === "string"
    ? String(pick.pattern.teacher_change_text).replace(/^(title|description):\s*/i, "").trim()
    : "";
  const sibs = [...ctx.sibling_titles, ...(teacher ? [teacher] : [])];
  const title = dropExpiredSeasonal(fitLength(words, input.max ?? TITLE_MAX), seasonal, today);
  if (!title) return { mode: "none", reason: "empty_title", family };
  // True facts: every non-seasonal word must come from this product's own facts.
  const factWords = new Set(Object.values(facts).flatMap((v) => normTitle(v).split(" ")));
  const seasonalWords = new Set(liveSeasonal(seasonal, today).flatMap((v) => normTitle(v).split(" ")));
  if (normTitle(title).split(" ").some((w) => !factWords.has(w) && !seasonalWords.has(w))) return { mode: "none", reason: "untrue_fact", family };
  const own = distinguishingTokens(p.name, sibs);
  if (sibs.length && own.length && !own.some((t) => normTitle(title).split(" ").includes(t))) return { mode: "none", reason: "lost_distinguishing_token", family };
  if (isCloneTitle(title, sibs)) return { mode: "none", reason: "clone_of_sibling", family };
  return {
    mode: "family_title", family, kind, pattern_id: pick.id, pattern_key: pick.pattern_key, teacher_sku: normSku(pick.teacher_sku),
    title, seasonal_keywords: liveSeasonal(seasonal, today),
  };
}

/**
 * Applies the family title to a plan 52 / 28 buildListingDraft result in place (the builder itself stays
 * untouched: plan 28 locks its imports). A refused / null draft is left alone, so DNL and every builder guard
 * still decide. Returns the plan (null when no context).
 */
export function applyFamilyCreateTitle(
  built: { draft: { title: string } | null } | null | undefined,
  i: { product: FamilyCreateProduct | null | undefined; ctx: FamilyCreateContext | null | undefined; variation_values?: readonly string[] | null; extra_facts?: Readonly<Record<string, string | null | undefined>> | null },
): FamilyCreatePlan | null {
  if (!i.ctx) return null;
  const plan = planCreateFamilyTitle({ product: i.product, ctx: i.ctx, variation_values: i.variation_values ?? null, extra_facts: i.extra_facts ?? null });
  if (plan.mode === "family_title" && built?.draft) built.draft.title = plan.title;
  return plan;
}

/** Flags for the plan 52 / 28 preview decision so Activity can show where the title came from. */
export function familyCreateFlags(plan: FamilyCreatePlan | null | undefined): Record<string, unknown> {
  if (!plan) return {};
  if (plan.mode !== "family_title") return { family_create: { mode: plan.mode, reason: plan.reason, family: plan.family } };
  return { family_create: { mode: plan.mode, kind: plan.kind, family: plan.family, pattern_id: plan.pattern_id, pattern_key: plan.pattern_key, teacher_sku: plan.teacher_sku } };
}

/**
 * Reads the family tables for a new SKU's title. Returns null when the SKU has no known family or the plan 64
 * tables are not applied yet (draft title unchanged). Any other read error also returns null: a create-time
 * prior only shapes a title and the create path's own guards still run, so failing open to the product name is safe.
 */
// deno-lint-ignore no-explicit-any
export async function loadFamilyCreateContext(service: any, i: { sku: string; name?: string | null; today: string; map?: FamilyMap }): Promise<FamilyCreateContext | null> {
  const map = i.map ?? DEFAULT_FAMILY_MAP;
  const sku = normSku(i.sku);
  if (!sku || isDnlSku(sku) || isFrozenTeacher(sku)) return null;
  try {
    const mem = await service.from("brain_family_members").select("sku, family_key, role").eq("sku", sku).maybeSingle();
    if (mem.error) return null;
    const m = mem.data as { family_key?: string | null; role?: string | null } | null;
    if (m?.role === "excluded" || m?.role === "teach_only") return null;
    const family = familyForNew({ sku, name: i.name, member_family: m?.family_key ?? null, map });
    if (!family) return null;
    const [pat, ref] = await Promise.all([
      service.from("brain_family_patterns").select("id, family_key, lever, pattern_key, pattern, strength, status, teacher_sku")
        .eq("family_key", family).eq("lever", "title").eq("is_test", false),
      service.from("brain_family_refusals").select("family_key, lever, pattern_key, active")
        .eq("family_key", family).eq("lever", "title").eq("active", true).eq("is_test", false),
    ]);
    if (pat.error || ref.error) return null;
    const sibs = (map[family] ?? []).filter((s) => s !== sku);
    let siblingTitles: string[] = [];
    if (sibs.length) {
      const pr = await service.from("products").select("code, name").in("code", sibs);
      if (!pr.error) siblingTitles = (pr.data ?? []).map((r: Record<string, unknown>) => String(r.name ?? "").trim()).filter(Boolean);
    }
    return { family, patterns: (pat.data ?? []) as StoredTextPattern[], refusals: (ref.data ?? []) as StoredTextRefusal[], sibling_titles: siblingTitles, today: i.today };
  } catch (e) {
    void isMissingFamilyTable(String((e as { message?: unknown })?.message ?? e ?? ""));
    return null;
  }
}

