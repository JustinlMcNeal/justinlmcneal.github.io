// KK Brain plan 64 family listing learning -- phase 5 (text optimizer prior).
// Plan 49 brief/draft read family patterns, weak observational priors, and refusals for the listing's
// product-type family and the title/description lever (README Amendment 2026-12-20):
//   proven (plan 67 target_keep) pattern -> applied to this sibling as an adapted change that opens a
//                                           family-watch row (harm-only, rules_version 2), no keep test
//   weak observational prior             -> only shapes the draft of this listing's own normal experiment
//   family refusal / demoted pattern     -> ignored (never transferred)
//   frozen coin, DNL, backorder, IP risk, 0 stock, probe freeze, near-duplicate hold -> no write
// Never copies a sibling's or the teacher's exact title. Seasonal keywords drop after their end date.
// Tables come from migration 20270252 (applied in gated phase 11); until then the loader returns null and
// plan 49 behaves exactly as before. No Deno, no node:, no network imports.

import {
  type ActiveProbe, adaptTitle, DEFAULT_FAMILY_MAP, type FamilyListing, type FamilyMap, type FamilyPattern,
  type FamilyRefusal, familyOf, isCloneTitle, normSku, normTitle, probeFrozen, protectedReason, siblingsOf,
  type TitlePattern, transferDecision,
} from "./familyListingLearningCore.ts";

export type TextFieldLever = "ebay_title" | "ebay_description";
export type FamilyTextLever = "title" | "description";

export function familyLeverFor(lever: TextFieldLever | string): FamilyTextLever | null {
  if (lever === "ebay_title") return "title";
  if (lever === "ebay_description") return "description";
  return null;
}

/** One brain_family_patterns row as read (only the columns phase 5 needs). */
export interface StoredTextPattern {
  id: string;
  family_key: string;
  lever: string;
  pattern_key: string;
  pattern: Record<string, unknown> | null;
  strength: string; // target_keep | observational
  status: string; // active | demoted
  teacher_sku: string;
}
export interface StoredTextRefusal { family_key: string; lever: string; pattern_key: string | null; active?: boolean | null }
export interface SeasonalToken { token: string; ends: string }

export interface FamilyTextHint {
  kind: "proven_pattern" | "weak_prior";
  family: string;
  lever: FamilyTextLever;
  pattern_key: string;
  change_kind: string | null;
  slots: string[] | null;
  seasonal_keywords: string[];
  teacher_example: string | null; // shape only: never copied (clone check refuses a copy)
  rule: string;
}

export type FamilyTextPlan =
  | { mode: "none"; reason: string; family: string | null }
  | { mode: "hold"; reason: string; locked: boolean; family: string }
  | { mode: "weak_prior"; family: string; pattern_id: string; pattern_key: string; hint: FamilyTextHint }
  | {
    mode: "apply_watch"; family: string; pattern_id: string; pattern_key: string; teacher_sku: string;
    hint: FamilyTextHint; adapted_title: string | null; adapt_reason: string | null;
  };

function strList(v: unknown): string[] {
  return Array.isArray(v) ? v.map((x) => String(x ?? "").trim()).filter(Boolean) : [];
}
export function seasonalOf(p: Record<string, unknown> | null | undefined): SeasonalToken[] {
  const raw = Array.isArray(p?.seasonal) ? (p!.seasonal as unknown[]) : [];
  return raw
    .map((s) => s as Record<string, unknown>)
    .filter((s) => s && typeof s.token === "string" && typeof s.ends === "string")
    .map((s) => ({ token: String(s.token), ends: String(s.ends) }));
}
/** Seasonal keywords still in season on today (YYYY-MM-DD, Eastern). */
export function liveSeasonal(seasonal: readonly SeasonalToken[], today: string): string[] {
  return seasonal.filter((s) => today <= s.ends).map((s) => s.token);
}
/** Remove expired seasonal keywords from drafted text (whole words, case-insensitive). */
export function dropExpiredSeasonal(text: string, seasonal: readonly SeasonalToken[], today: string): string {
  let out = String(text ?? "");
  for (const s of seasonal) {
    if (today <= s.ends) continue;
    const esc = s.token.replace(/[.*+?^$()|[\]\\{}]/g, "\\$&");
    out = out.replace(new RegExp("(^|[^A-Za-z0-9])" + esc + "(?=$|[^A-Za-z0-9])", "gi"), "$1");
  }
  return out.replace(/\s{2,}/g, " ").replace(/\s+([,.;:])/g, "$1").trim();
}

function teacherExample(p: StoredTextPattern): string | null {
  const t = p.pattern?.teacher_change_text;
  if (typeof t !== "string" || !t.trim()) return null;
  return t.replace(/^(title|description):\s*/i, "").trim() || null;
}

function hintFor(kind: FamilyTextHint["kind"], p: StoredTextPattern, lever: FamilyTextLever, today: string): FamilyTextHint {
  const pat = p.pattern ?? {};
  const slots = strList(pat.slots);
  return {
    kind,
    family: p.family_key,
    lever,
    pattern_key: p.pattern_key,
    change_kind: typeof pat.change_kind === "string" ? pat.change_kind : null,
    slots: slots.length ? slots : null,
    seasonal_keywords: liveSeasonal(seasonalOf(pat), today),
    teacher_example: teacherExample(p),
    rule: kind === "proven_pattern"
      ? "Apply this proven family shape to THIS listing's own facts and live text. Never copy teacher_example or any sibling title."
      : "Weak family prior: you may use this shape if it fits THIS listing's facts. Never copy teacher_example or any sibling title.",
  };
}

/** Words in this listing's own title that no sibling title has (design / variant identity). */
export function distinguishingTokens(ownTitle: string | null | undefined, siblingTitles: readonly string[], max = 4): string[] {
  const sib = new Set(siblingTitles.flatMap((t) => normTitle(t).split(" ")));
  const out: string[] = [];
  for (const w of normTitle(ownTitle).split(" ")) {
    if (w.length < 3 || sib.has(w) || out.includes(w)) continue;
    out.push(w);
    if (out.length >= max) break;
  }
  return out;
}

/** Listing facts for adaptTitle slots: product name, variant option values, live title. */
export function titleFacts(i: {
  product: { name?: unknown } | null | undefined;
  variants?: readonly Record<string, unknown>[] | null;
  live_title: string | null | undefined;
}): Record<string, string> {
  const f: Record<string, string> = {};
  const name = String(i.product?.name ?? "").trim();
  if (name) { f.product = name; f.name = name; }
  for (const v of i.variants ?? []) {
    const k = String(v.option_name ?? "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "_");
    const val = String(v.option_value ?? "").trim();
    if (k && val && !f[k]) f[k] = val;
  }
  const lt = String(i.live_title ?? "").trim();
  if (lt) f.live_title = lt;
  return f;
}

/**
 * Pure: what the family teaches this listing on this text lever.
 * cap_remaining is the shared nightly optimizer budget (plan 49 governor), never a separate family cap.
 */
export function planFamilyText(input: {
  target: FamilyListing;
  lever: TextFieldLever | string;
  patterns: readonly StoredTextPattern[];
  refusals: readonly StoredTextRefusal[];
  probes: readonly ActiveProbe[];
  near_duplicate_hold?: boolean;
  member_excluded?: boolean;
  cap_remaining: number;
  live_title: string | null | undefined; // from get_item
  facts?: Readonly<Record<string, string | null | undefined>>;
  sibling_titles: readonly string[];
  today: string;
  map?: FamilyMap;
}): FamilyTextPlan {
  const map = input.map ?? DEFAULT_FAMILY_MAP;
  const sku = normSku(input.target.sku);
  const lever = familyLeverFor(input.lever);
  const family = familyOf(sku, map);
  if (!lever) return { mode: "none", reason: "lever_out_of_scope", family };
  if (!family) return { mode: "none", reason: "no_family", family: null };
  const pr = protectedReason(input.target);
  if (pr) return { mode: "hold", reason: "protected_" + pr, locked: true, family };
  if (input.target.cause_hold) return { mode: "hold", reason: "cause_first_" + input.target.cause_hold, locked: true, family };
  if (input.member_excluded) return { mode: "hold", reason: "family_member_excluded", locked: true, family };
  if (input.near_duplicate_hold) return { mode: "hold", reason: "near_duplicate_hold", locked: true, family };
  if (probeFrozen(sku, lever, input.probes, map)) return { mode: "hold", reason: "family_probe_freeze", locked: false, family };

  const refusals: FamilyRefusal[] = input.refusals
    .filter((r) => r.active !== false)
    .map((r) => ({ family: r.family_key, lever: r.lever, key: r.pattern_key ?? null }));
  const refused = (p: StoredTextPattern) => refusals.some((r) => r.family === p.family_key && r.lever === p.lever && (r.key == null || r.key === p.pattern_key));
  const mine = input.patterns.filter((p) => p.family_key === family && p.lever === lever);
  const usable = mine.filter((p) => p.status === "active" && !refused(p) && normSku(p.teacher_sku) !== sku);
  const proven = usable.filter((p) => p.strength === "target_keep");
  const weak = usable.filter((p) => p.strength === "observational");

  for (const p of proven) {
    const fp: FamilyPattern = { id: p.id, family: p.family_key, lever: p.lever, source_sku: p.teacher_sku, status: "active", key: p.pattern_key };
    const d = transferDecision({ target: input.target, pattern: fp, refusals, probes: input.probes, cap_remaining: input.cap_remaining, near_duplicate_hold: input.near_duplicate_hold, map });
    if (d.action === "skip") {
      if (d.locked || d.reason === "nightly_cap" || d.reason.startsWith("protected_") || d.reason === "family_probe_freeze") {
        return { mode: "hold", reason: d.reason, locked: !!d.locked, family };
      }
      continue;
    }
    const hint = hintFor("proven_pattern", p, lever, input.today);
    let adapted: string | null = null;
    let adaptReason: string | null = null;
    if (lever === "title" && hint.slots) {
      const tp: TitlePattern = { slots: hint.slots, seasonal: seasonalOf(p.pattern) };
      const sibs = [...input.sibling_titles, ...(hint.teacher_example ? [hint.teacher_example] : [])];
      const r = adaptTitle({
        pattern: tp,
        facts: input.facts ?? {},
        live_title: input.live_title,
        distinguishing: distinguishingTokens(input.live_title, sibs),
        sibling_titles: sibs,
        today: input.today,
      });
      if (r.ok) adapted = r.title;
      else adaptReason = r.reason;
    }
    return { mode: "apply_watch", family, pattern_id: p.id, pattern_key: p.pattern_key, teacher_sku: normSku(p.teacher_sku), hint, adapted_title: adapted, adapt_reason: adaptReason };
  }
  if (weak.length) {
    const p = weak[0];
    return { mode: "weak_prior", family, pattern_id: p.id, pattern_key: p.pattern_key, hint: hintFor("weak_prior", p, lever, input.today) };
  }
  if (mine.some((p) => refused(p))) return { mode: "none", reason: "family_refusal", family };
  if (mine.some((p) => p.status !== "active")) return { mode: "none", reason: "pattern_demoted", family };
  return { mode: "none", reason: "no_pattern", family };
}

/** Refuse a draft that clones a sibling's live title or the teacher's text (exact or near-exact). */
export function familyCloneRefusal(i: { lever: TextFieldLever | string; text: string; sibling_titles: readonly string[]; teacher_example?: string | null }): string | null {
  const others = [...i.sibling_titles, ...(i.teacher_example ? [i.teacher_example] : [])].filter((s) => String(s ?? "").trim());
  if (!others.length) return null;
  if (familyLeverFor(i.lever) === "title") return isCloneTitle(i.text, others) ? "clone_of_sibling_title" : null;
  const n = normTitle(i.text);
  return others.some((o) => normTitle(o) === n) ? "clone_of_sibling_text" : null;
}

/** Experiment / decision policy_flags for a family plan. apply_watch opens a harm-only family-watch row. */
export function familyPolicyFlags(plan: FamilyTextPlan): Record<string, unknown> {
  if (plan.mode === "apply_watch") {
    return {
      family_watch: true, family_harm_only: true, rules_version: 2, family_key: plan.family,
      family_pattern_id: plan.pattern_id, family_pattern_key: plan.pattern_key, family_teacher_sku: plan.teacher_sku,
    };
  }
  if (plan.mode === "weak_prior") {
    return { family_prior: "weak", family_key: plan.family, family_pattern_key: plan.pattern_key, family_pattern_id: plan.pattern_id };
  }
  return {};
}

/** brain_family_transfers row for an applied pattern (written after the family-watch row exists). */
export function familyTransferRow(plan: Extract<FamilyTextPlan, { mode: "apply_watch" }>, i: {
  receiver_sku: string; experiment_id: string | null; before_text: string | null; after_text: string; is_test: boolean;
}): Record<string, unknown> {
  return {
    pattern_id: plan.pattern_id, family_key: plan.family, lever: plan.hint.lever, pattern_key: plan.pattern_key,
    teacher_sku: plan.teacher_sku, receiver_sku: normSku(i.receiver_sku), prior_strength: "target_keep",
    experiment_id: i.experiment_id, before_text: i.before_text, after_text: i.after_text, status: "active", is_test: i.is_test,
  };
}

export function isMissingFamilyTable(msg: string): boolean {
  return /brain_family_|relation .* does not exist|schema cache|42P01|PGRST205/i.test(msg);
}

export interface FamilyTextContext {
  target: FamilyListing;
  patterns: StoredTextPattern[];
  refusals: StoredTextRefusal[];
  probes: ActiveProbe[];
  near_duplicate_hold: boolean;
  member_excluded: boolean;
  sibling_titles: string[];
}

/**
 * Reads the family tables for one SKU + text lever. Returns null when the SKU has no family or the
 * plan 64 tables are not applied yet (plan 49 then runs unchanged). Other read errors return
 * { error } so the caller fails closed.
 */
// deno-lint-ignore no-explicit-any
export async function loadFamilyTextContext(service: any, i: {
  sku: string; lever: TextFieldLever | string; target: FamilyListing; map?: FamilyMap;
}): Promise<FamilyTextContext | null | { error: string }> {
  const map = i.map ?? DEFAULT_FAMILY_MAP;
  const sku = normSku(i.sku);
  const family = familyOf(sku, map);
  const lever = familyLeverFor(i.lever);
  if (!family || !lever) return null;
  const msg = (e: unknown) => String((e as { message?: unknown })?.message ?? e ?? "");
  try {
    const [pat, ref, mem] = await Promise.all([
      service.from("brain_family_patterns").select("id, family_key, lever, pattern_key, pattern, strength, status, teacher_sku")
        .eq("family_key", family).eq("lever", lever).eq("is_test", false),
      service.from("brain_family_refusals").select("family_key, lever, pattern_key, active")
        .eq("family_key", family).eq("lever", lever).eq("active", true).eq("is_test", false),
      service.from("brain_family_members").select("sku, role, near_duplicate_of").eq("sku", sku).maybeSingle(),
    ]);
    for (const r of [pat, ref, mem]) {
      if (r.error) return isMissingFamilyTable(msg(r.error)) ? null : { error: msg(r.error) };
    }
    const sibs = siblingsOf(sku, map);
    let probes: ActiveProbe[] = [];
    let siblingTitles: string[] = [];
    if (sibs.length) {
      const [ex, tr] = await Promise.all([
        service.from("brain_experiments").select("sku, lever, status, policy_flags").in("sku", sibs).in("status", ["proposed", "active"]).eq("is_test", false),
        service.from("brain_listing_text_trials").select("sku, field, status, before_text, after_text, created_at").in("sku", sibs).eq("field", "ebay_title").order("created_at", { ascending: false }).limit(200),
      ]);
      if (ex.error) return { error: msg(ex.error) };
      if (tr.error) return { error: msg(tr.error) };
      // A sibling's own open experiment on this lever is the family probe; family-watch rows are not probes.
      probes = (ex.data ?? [])
        .filter((r: Record<string, unknown>) => (r.policy_flags as Record<string, unknown> | null)?.family_watch !== true)
        .map((r: Record<string, unknown>) => ({ sku: normSku(r.sku), lever: String(r.lever ?? "") === "title" ? lever : String(r.lever ?? ""), family }))
        .filter((p: ActiveProbe) => p.lever === lever);
      const seen = new Set<string>();
      for (const r of (tr.data ?? []) as Record<string, unknown>[]) {
        for (const t of [r.after_text, r.before_text]) {
          const s = String(t ?? "").trim();
          if (s && !seen.has(normTitle(s))) { seen.add(normTitle(s)); siblingTitles.push(s); }
        }
      }
    }
    const m = mem.data as { role?: string; near_duplicate_of?: string | null } | null;
    return {
      target: { ...i.target },
      patterns: (pat.data ?? []) as StoredTextPattern[],
      refusals: (ref.data ?? []) as StoredTextRefusal[],
      probes,
      near_duplicate_hold: !!(m?.near_duplicate_of && String(m.near_duplicate_of).trim()),
      member_excluded: m?.role === "excluded" || m?.role === "teach_only",
      sibling_titles: siblingTitles,
    };
  } catch (e) {
    return isMissingFamilyTable(msg(e)) ? null : { error: msg(e) };
  }
}
