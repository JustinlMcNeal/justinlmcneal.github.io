// KK Brain plan 72 winner cloning and impression growth -- phase 3.
// Clone-proposal + category anti-pattern core. Pure: no I/O, no DB, no network, no imports
// (plan 64 / plan 70 helpers are mirrored here so the module stays import-free).
// Proposals only: nothing here writes, queues, or applies a listing change.

export const CLONE_JACCARD = 0.9;
export const FAMILY_FROZEN_SKUS: readonly string[] = ["KK-0067", "KK-0069", "KK-0067-0069B"];
export const FAMILY_DNL_SKUS: readonly string[] = ["KK-0025", "KK-0034", "KK-0034B", "KK-0054", "KK-0033", "KK-0005"];
export const PHOTO_STYLES: readonly string[] = ["main_image_swap", "unused_real_append"];

export interface WinnerCloneConfig {
  clone_max_receivers_per_win?: number;
  clone_category_scope?: boolean;
  demand_weight_high?: number;
  demand_weight_balanced?: number;
  demand_weight_crowded?: number;
  antipattern_min_reverts?: number;
  antipattern_window_days?: number;
  antipattern_ttl_days?: number;
  churn_days?: number;
  now?: string | number | Date | null;
}
export const DEFAULT_WINNER_CLONE_CONFIG = {
  clone_max_receivers_per_win: 3,
  clone_category_scope: true,
  demand_weight_high: 1.5,
  demand_weight_balanced: 1.0,
  demand_weight_crowded: 0.5,
  antipattern_min_reverts: 2,
  antipattern_window_days: 90,
  antipattern_ttl_days: 180,
  churn_days: 14,
};

export type SearchCardLever = "title" | "photo";

export interface CloneExperiment {
  id?: string | null;
  sku?: string | null;
  lever?: unknown;
  outcome?: string | null;
  closed_reason?: string | null;
  status?: string | null;
  is_test?: boolean | null;
  change_text?: unknown;
  change_kind?: unknown;
  platform?: unknown;
  policy_flags?: Record<string, unknown> | null;
  family_key?: string | null;
  ebay_category_id?: string | number | null;
  frozen?: boolean | null;
  smoothed_search_ctr?: number | null;
  live_title?: string | null;
  lift?: number | null;
  clicks?: number | null;
  closed_at?: string | null;
  ended_at?: string | null;
}

export interface CloneListing {
  sku: string;
  family_key?: string | null;
  ebay_category_id?: string | number | null;
  smoothed_search_ctr?: number | null;
  search_ctr?: number | null;
  search_impressions?: number | null;
  search_impressions_30d?: number | null;
  priority_score?: number | null;
  demand_tier?: string | null;
  demand_stale?: boolean | null;
  ebay_do_not_list?: boolean | null;
  frozen?: boolean | null;
  backorder?: boolean | null;
  near_duplicate_hold?: boolean | null;
  open_experiment?: boolean | null;
  open_experiments?: readonly unknown[] | null;
  has_open_experiment?: boolean | null;
  churn_hold?: boolean | null;
  days_since_lever_change?: number | null;
  last_lever_change_at?: string | null;
  ctr_exhausted?: boolean | null;
  ctr_exhausted_targets?: readonly string[] | null;
  live_title?: string | null;
  proposed_title?: string | null;
}

export interface PatternLike {
  family_key?: string | null; family?: string | null; lever?: string | null;
  pattern_key?: string | null; key?: string | null; status?: string | null; is_test?: boolean | null;
}
export interface RefusalLike {
  family_key?: string | null; family?: string | null; lever?: string | null;
  pattern_key?: string | null; key?: string | null; active?: boolean | null; is_test?: boolean | null;
}
export interface AntipatternLike {
  scope?: string | null; family_key?: string | null; ebay_category_id?: string | number | null;
  lever?: string | null; pattern_key?: string | null; active?: boolean | null;
  expires_at?: string | null; experiment_ids?: readonly string[] | null;
  [k: string]: unknown;
}
export type DemandInput =
  | Readonly<Record<string, unknown>>
  | readonly { sku?: string | null; ebay_category_id?: string | number | null; demand_tier?: string | null; stale?: boolean | null; thin_market?: boolean | null }[]
  | null
  | undefined;

export interface CloneProposal {
  teacher_experiment_id: string | null;
  teacher_sku: string;
  receiver_sku: string;
  lever: SearchCardLever;
  pattern_key: string;
  pattern: Record<string, unknown>;
  scope: "family" | "category";
  proposal_only: boolean;
  status: "proposed";
  family_key: string | null;
  ebay_category_id: string | null;
  teacher_smoothed_search_ctr: number | null;
  teacher_lift: number | null;
  teacher_clicks: number | null;
  receiver_smoothed_search_ctr: number | null;
  receiver_search_ctr: number | null;
  receiver_impressions: number | null;
  priority_score: number;
  demand_tier: string | null;
  demand_weight: number;
  growth_rank_score: number;
  rank: number;
  evidence_flag: "winner_clone";
}

export interface ClonePlanResult {
  teacher_ok: boolean;
  reason: string | null;
  lever: SearchCardLever | null;
  pattern_key: string | null;
  proposals: CloneProposal[];
  skipped: { sku: string; scope: "family" | "category"; reason: string }[];
}

export interface AntipatternRow {
  scope: "family" | "category";
  family_key: string | null;
  ebay_category_id: string | null;
  lever: string;
  pattern_key: string;
  experiment_ids: string[];
  revert_count?: number;
  last_reverted_at?: string;
  expires_at: string | null;
  active: boolean;
  [k: string]: unknown;
}

const DAY = 86400000;

export function normSku(s: unknown): string {
  return String(s ?? "").trim().toUpperCase().replace(/_/g, "-");
}
function tok(v: unknown): string {
  return typeof v === "string" ? v.trim().toLowerCase().replace(/[\s-]+/g, "_") : "";
}
function txt(v: unknown): string {
  return typeof v === "string" ? v.trim().toLowerCase() : "";
}
function flag(pf: Record<string, unknown> | null | undefined, k: string): string {
  return pf && typeof pf === "object" ? tok(pf[k]) : "";
}
function strFlag(pf: Record<string, unknown> | null | undefined, k: string): string {
  const v = pf && typeof pf === "object" ? pf[k] : null;
  return typeof v === "string" && v.trim() ? v.trim() : "";
}
function msOf(t: unknown): number {
  if (t instanceof Date) return t.getTime();
  if (typeof t === "number") return t;
  return typeof t === "string" && t.trim() ? Date.parse(t) : NaN;
}
function num(v: unknown): number | null {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
function catId(v: unknown): string | null {
  const s = String(v ?? "").trim();
  return s ? s : null;
}
function dbLever(l: unknown): string {
  const s = String(l ?? "").toLowerCase();
  return s === "photos" ? "photo" : s;
}
function cleanKey(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9_:.-]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 120);
}
function median(xs: readonly (number | null | undefined)[]): number | null {
  const v = xs.filter((x): x is number => typeof x === "number" && Number.isFinite(x)).slice().sort((a, b) => a - b);
  if (!v.length) return null;
  const h = Math.floor(v.length / 2);
  return v.length % 2 ? v[h] : (v[h - 1] + v[h]) / 2;
}
function normTitle(s: unknown): string {
  return String(s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
}
export function titleJaccard(a: unknown, b: unknown): number {
  const A = new Set(normTitle(a).split(" ").filter(Boolean));
  const B = new Set(normTitle(b).split(" ").filter(Boolean));
  if (!A.size && !B.size) return 1;
  let inter = 0;
  for (const x of A) if (B.has(x)) inter++;
  return inter / (A.size + B.size - inter);
}
function isCloneLike(a: unknown, b: unknown): boolean {
  if (!normTitle(a) || !normTitle(b)) return false;
  return normTitle(a) === normTitle(b) || titleJaccard(a, b) >= CLONE_JACCARD;
}
export function isFrozenSku(sku: unknown): boolean {
  return FAMILY_FROZEN_SKUS.includes(normSku(sku));
}
export function isDnlSku(sku: unknown): boolean {
  return FAMILY_DNL_SKUS.includes(normSku(sku));
}

const GALLERY_RX = /\b(brighten|reorder|append|unused_real_append|gallery|retired_photo)\b/;
const HERO_RX = /\b(crop|hero|swap|main|main_image|primary)\b/;
const TITLE_LEVERS = new Set(["title", "ebay_title"]);
const IMAGE_LEVERS = new Set(["image", "images", "photo", "photos"]);
const NON_TITLE_RX = /^(description|ebay_description|aspects|ebay_aspects|specifics|item_specifics|category|ebay_category)\b/;

/** Plan 70 search-card rule, mirrored: hero-photo change or true title change, else null. */
export function searchCardLever(e: CloneExperiment): SearchCardLever | null {
  const rawLever = tok(e.lever);
  const pf = e.policy_flags ?? null;
  const listingLever = flag(pf, "listing_lever");
  const edit = flag(pf, "edit");
  const famKind = flag(pf, "family_change_kind");
  const text = txt(e.change_text);
  const hint = tok(e.change_kind);
  if (TITLE_LEVERS.has(rawLever)) {
    if (listingLever && !TITLE_LEVERS.has(listingLever)) return null;
    if (edit && NON_TITLE_RX.test(edit)) return null;
    if (NON_TITLE_RX.test(text) || NON_TITLE_RX.test(hint)) return null;
    return "title";
  }
  if (IMAGE_LEVERS.has(rawLever)) {
    if (listingLever && !IMAGE_LEVERS.has(listingLever) && !HERO_RX.test(listingLever)) return null;
    if (famKind === "main_image_swap") return "photo";
    const all = [hint, edit, famKind, text.replace(/[\s-]+/g, "_")].join(" ");
    if (GALLERY_RX.test(all) && !HERO_RX.test(edit || hint)) return null;
    if (!HERO_RX.test(all)) return null;
    return "photo";
  }
  return null;
}

/** Plan 64 photo style (main_image_swap / unused_real_append) or null when undefined. */
export function photoStyle(e: CloneExperiment): string | null {
  const pf = e.policy_flags ?? null;
  for (const k of [flag(pf, "family_change_kind"), flag(pf, "photo_prior_kind"), flag(pf, "listing_lever"), flag(pf, "edit"), tok(e.change_kind)]) {
    if (k && PHOTO_STYLES.includes(k)) return k;
  }
  return null; // undefined style: not recorded (README anti-pattern rule)
}

/** Pattern identity, same rule as plan 64 patternKeyFor: explicit family_pattern_key, else lever:change_kind. */
export function clonePatternKey(e: CloneExperiment, lever: SearchCardLever | null): string {
  const pf = e.policy_flags ?? null;
  const explicit = strFlag(pf, "family_pattern_key");
  if (explicit) return cleanKey(explicit);
  const k = strFlag(pf, "family_change_kind") || strFlag(pf, "listing_lever") || strFlag(pf, "edit") || (typeof e.change_kind === "string" ? e.change_kind.trim() : "");
  const lv = lever === "photo" ? "photo" : (lever ?? dbLever(e.lever));
  return cleanKey(lv + ":" + (k || "change"));
}

const CLOSED_STATUSES = new Set(["closed", "kept", "reverted", "completed", "ended", "reviewed"]);
const OPEN_STATUSES = new Set(["active", "open", "running", "pending", "proposed", "queued"]);

function isClosed(e: CloneExperiment): boolean {
  const st = tok(e.status);
  if (st === "cancelled" || st === "canceled") return false;
  if (OPEN_STATUSES.has(st)) return false;
  if (CLOSED_STATUSES.has(st)) return true;
  if (e.closed_at || e.ended_at) return true;
  return !!e.outcome || !!e.closed_reason;
}

/** Teacher: closed, real, target_keep, search-card lever, not frozen, not do-not-list, not family-watch. */
export function isCloneTeacher(e: CloneExperiment | null | undefined): boolean {
  if (!e) return false;
  if (e.is_test === true) return false;
  if (!isClosed(e)) return false;
  if (tok(e.closed_reason) !== "target_keep") return false;
  const outcome = tok(e.outcome);
  if (outcome && outcome !== "keep") return false;
  if (tok(e.status) === "reverted") return false;
  if (e.frozen === true || isFrozenSku(e.sku)) return false;
  if (isDnlSku(e.sku)) return false;
  if (e.policy_flags && e.policy_flags.family_watch === true) return false;
  return searchCardLever(e) !== null;
}

export function demandWeight(tier: unknown, cfg: WinnerCloneConfig = {}, stale = false): number {
  if (stale) return 1.0;
  const t = tok(tier);
  if (t === "high_demand") return num(cfg.demand_weight_high) ?? DEFAULT_WINNER_CLONE_CONFIG.demand_weight_high;
  if (t === "crowded") return num(cfg.demand_weight_crowded) ?? DEFAULT_WINNER_CLONE_CONFIG.demand_weight_crowded;
  if (t === "balanced") return num(cfg.demand_weight_balanced) ?? DEFAULT_WINNER_CLONE_CONFIG.demand_weight_balanced;
  return 1.0;
}

function demandFor(l: CloneListing, demand: DemandInput): { tier: string | null; stale: boolean } {
  if (l.demand_tier != null && String(l.demand_tier).trim()) return { tier: String(l.demand_tier), stale: l.demand_stale === true };
  if (!demand) return { tier: null, stale: false };
  const sku = normSku(l.sku);
  const read = (v: unknown): { tier: string | null; stale: boolean } => {
    if (v == null) return { tier: null, stale: false };
    if (typeof v === "string") return { tier: v, stale: false };
    if (typeof v === "object") {
      const o = v as Record<string, unknown>;
      return { tier: o.demand_tier == null ? null : String(o.demand_tier), stale: o.stale === true || o.thin_market === true };
    }
    return { tier: null, stale: false };
  };
  if (Array.isArray(demand)) {
    const bySku = demand.find((d) => d && d.sku != null && normSku(d.sku) === sku);
    if (bySku) return read(bySku);
    const cat = catId(l.ebay_category_id);
    const byCat = cat ? demand.find((d) => d && d.sku == null && catId(d.ebay_category_id) === cat) : undefined;
    return byCat ? read(byCat) : { tier: null, stale: false };
  }
  const rec = demand as Record<string, unknown>;
  for (const [k, v] of Object.entries(rec)) if (normSku(k) === sku) return read(v);
  const cat = catId(l.ebay_category_id);
  if (cat && rec[cat] !== undefined) return read(rec[cat]);
  return { tier: null, stale: false };
}

function keyOf(x: { pattern_key?: string | null; key?: string | null }): string | null {
  const k = x.pattern_key ?? x.key;
  return k == null || k === "" ? null : cleanKey(String(k));
}
function famOf(x: { family_key?: string | null; family?: string | null }): string | null {
  const f = x.family_key ?? x.family;
  return f == null || f === "" ? null : String(f);
}
function leverMatches(rowLever: unknown, lever: SearchCardLever): boolean {
  const l = dbLever(rowLever);
  if (!l) return true;
  if (lever === "photo") return l === "photo" || l === "image" || l === "images" || l === "hero_photo";
  return l === lever;
}

function refusedIn(refusals: readonly RefusalLike[], family: string | null, lever: SearchCardLever, key: string): boolean {
  if (!family) return false;
  return (refusals ?? []).some((r) => r && r.active !== false && r.is_test !== true && famOf(r) === family && leverMatches(r.lever, lever) && (keyOf(r) == null || keyOf(r) === key));
}
function demotedIn(patterns: readonly PatternLike[], family: string | null, lever: SearchCardLever, key: string): boolean {
  if (!family) return false;
  return (patterns ?? []).some((p) => p && tok(p.status) === "demoted" && famOf(p) === family && leverMatches(p.lever, lever) && keyOf(p) === key);
}

function antipatternActive(a: AntipatternLike, nowMs: number): boolean {
  if (!a || a.active === false) return false;
  if (a.expires_at) {
    const ex = msOf(a.expires_at);
    if (Number.isFinite(ex) && Number.isFinite(nowMs) && ex <= nowMs) return false;
  }
  return true;
}
function antipatternHit(list: readonly AntipatternLike[], family: string | null, cat: string | null, lever: SearchCardLever, key: string, nowMs: number): boolean {
  return (list ?? []).some((a) => {
    if (!antipatternActive(a, nowMs)) return false;
    if (!leverMatches(a.lever, lever)) return false;
    if (keyOf(a) !== key) return false;
    const scope = tok(a.scope);
    if (scope === "family" || (!scope && a.family_key)) return !!family && a.family_key === family;
    if (scope === "category" || (!scope && a.ebay_category_id != null)) return !!cat && catId(a.ebay_category_id) === cat;
    return false;
  });
}

function hasOpenExperiment(l: CloneListing): boolean {
  return l.open_experiment === true || l.has_open_experiment === true || (Array.isArray(l.open_experiments) && l.open_experiments.length > 0);
}
function churnHeld(l: CloneListing, cfg: WinnerCloneConfig, nowMs: number): boolean {
  if (l.churn_hold === true) return true;
  const days = num(cfg.churn_days) ?? DEFAULT_WINNER_CLONE_CONFIG.churn_days;
  const d = num(l.days_since_lever_change);
  if (d != null && d < days) return true;
  if (l.last_lever_change_at && Number.isFinite(nowMs)) {
    const at = msOf(l.last_lever_change_at);
    if (Number.isFinite(at) && nowMs - at < days * DAY) return true;
  }
  return false;
}
function exhaustedOn(l: CloneListing, lever: SearchCardLever): boolean {
  const targets = l.ctr_exhausted_targets;
  if (Array.isArray(targets) && targets.length) {
    const want = lever === "photo" ? ["hero", "hero_photo", "photo", "image"] : ["title"];
    return targets.some((t) => want.includes(tok(t)));
  }
  return l.ctr_exhausted === true;
}
function protectedHold(l: CloneListing): string | null {
  if (l.ebay_do_not_list === true || isDnlSku(l.sku)) return "do_not_list";
  if (l.frozen === true || isFrozenSku(l.sku)) return "frozen";
  if (l.backorder === true) return "backorder";
  if (l.near_duplicate_hold === true) return "near_duplicate_hold";
  return null;
}

/**
 * Ranked clone proposals for one teacher. Family scope first (applied only by plan 64 paths),
 * then category scope (proposal_only). Returns proposals plus skip reasons.
 */
export function planCloneProposals(
  teacher: CloneExperiment & Partial<CloneListing>,
  family: readonly CloneListing[] | null | undefined,
  category: readonly CloneListing[] | null | undefined,
  patterns: readonly PatternLike[] | null | undefined,
  refusals: readonly RefusalLike[] | null | undefined,
  antipatterns: readonly AntipatternLike[] | null | undefined,
  demand: DemandInput,
  cfg: WinnerCloneConfig = {},
): ClonePlanResult {
  const none = (reason: string): ClonePlanResult => ({ teacher_ok: false, reason, lever: null, pattern_key: null, proposals: [], skipped: [] });
  if (!isCloneTeacher(teacher)) return none("not_teacher");
  const lever = searchCardLever(teacher) as SearchCardLever;
  const key = clonePatternKey(teacher, lever);
  const tSku = normSku(teacher.sku);
  const fam = (family ?? []).filter(Boolean);
  const cat = (category ?? []).filter(Boolean);
  const teacherRow = fam.find((l) => normSku(l.sku) === tSku) ?? cat.find((l) => normSku(l.sku) === tSku);
  const tFamily = (teacher.family_key ?? teacherRow?.family_key ?? null) || null;
  const tCat = catId(teacher.ebay_category_id ?? teacherRow?.ebay_category_id);
  const tCtr = num(teacher.smoothed_search_ctr ?? teacherRow?.smoothed_search_ctr);
  const tTitle = teacher.live_title ?? teacherRow?.live_title ?? null;
  const nowMs = msOf(cfg.now ?? null);
  const pats = patterns ?? [];
  const refs = refusals ?? [];
  const antis = antipatterns ?? [];
  const skipped: ClonePlanResult["skipped"] = [];

  if (refusedIn(refs, tFamily, lever, key)) return { teacher_ok: true, reason: "pattern_refused", lever, pattern_key: key, proposals: [], skipped };
  if (demotedIn(pats, tFamily, lever, key)) return { teacher_ok: true, reason: "pattern_demoted", lever, pattern_key: key, proposals: [], skipped };

  const famMembers = fam.filter((l) => !tFamily || !l.family_key || l.family_key === tFamily);
  const famMedian = median([...famMembers.map((l) => num(l.smoothed_search_ctr)), ...(famMembers.some((l) => normSku(l.sku) === tSku) ? [] : [tCtr])]);

  type Cand = { l: CloneListing; scope: "family" | "category"; score: number; weight: number; tier: string | null; prio: number };
  const evaluate = (l: CloneListing, scope: "family" | "category"): Cand | null => {
    const sku = normSku(l.sku);
    const skip = (reason: string) => { skipped.push({ sku, scope, reason }); return null; };
    if (!sku || sku === tSku) return null;
    const lFam = l.family_key ?? null;
    if (scope === "family" && tFamily && lFam && lFam !== tFamily) return null;
    if (scope === "category") {
      if (tFamily && lFam === tFamily) return null;
      if (!lFam && !tFamily) return null;
      if (tCat && catId(l.ebay_category_id) && catId(l.ebay_category_id) !== tCat) return null;
    }
    const hold = protectedHold(l);
    if (hold) return skip(hold);
    if (hasOpenExperiment(l)) return skip("open_experiment");
    if (churnHeld(l, cfg, nowMs)) return skip("churn_14d");
    if (exhaustedOn(l, lever)) return skip("ctr_exhausted");
    if (refusedIn(refs, lFam, lever, key)) return skip("family_refusal");
    if (demotedIn(pats, lFam, lever, key)) return skip("pattern_demoted");
    const lCat = catId(l.ebay_category_id) ?? tCat;
    if (antipatternHit(antis, lFam ?? (scope === "family" ? tFamily : null), lCat, lever, key, nowMs)) return skip("antipattern");
    const rCtr = num(l.smoothed_search_ctr);
    if (rCtr == null || tCtr == null) return skip("no_ctr");
    if (!(rCtr < tCtr)) return skip("not_below_teacher");
    let med = famMedian;
    if (scope === "category") {
      // The receiver's own family median when that family has >= 2 measured listings, else the teacher family median.
      const own = [...fam, ...cat].filter((f) => lFam && f.family_key === lFam).map((f) => num(f.smoothed_search_ctr)).filter((x) => x != null);
      med = own.length >= 2 ? median(own) : famMedian;
    }
    if (med != null && !(rCtr < med)) return skip("not_below_family_median");
    if (lever === "title") {
      const cand = l.proposed_title ?? l.live_title ?? null;
      if (cand && tTitle && isCloneLike(cand, tTitle)) return skip("clone_like_title");
    }
    const d = demandFor(l, demand);
    const weight = demandWeight(d.tier, cfg, d.stale);
    const prio = num(l.priority_score) ?? 0;
    return { l, scope, score: prio * weight, weight, tier: d.tier ? tok(d.tier) || null : null, prio };
  };

  const byScore = (a: Cand, b: Cand) => (b.score - a.score) || (normSku(a.l.sku) < normSku(b.l.sku) ? -1 : normSku(a.l.sku) > normSku(b.l.sku) ? 1 : 0);
  const seen = new Set<string>();
  const famCands: Cand[] = [];
  for (const l of fam) {
    const s = normSku(l.sku);
    if (seen.has(s)) continue;
    seen.add(s);
    const c = evaluate(l, "family");
    if (c) famCands.push(c);
  }
  const catCands: Cand[] = [];
  if (cfg.clone_category_scope !== false) {
    for (const l of cat) {
      const s = normSku(l.sku);
      if (seen.has(s)) continue;
      seen.add(s);
      const c = evaluate(l, "category");
      if (c) catCands.push(c);
    }
  }
  famCands.sort(byScore);
  catCands.sort(byScore);
  const cap = Math.max(0, Math.floor(num(cfg.clone_max_receivers_per_win) ?? DEFAULT_WINNER_CLONE_CONFIG.clone_max_receivers_per_win));
  const all = [...famCands, ...catCands];
  const chosen = all.slice(0, cap);
  for (const c of all.slice(cap)) skipped.push({ sku: normSku(c.l.sku), scope: c.scope, reason: "cap" });

  const proposals: CloneProposal[] = chosen.map((c, i) => ({
    teacher_experiment_id: teacher.id == null ? null : String(teacher.id),
    teacher_sku: tSku,
    receiver_sku: normSku(c.l.sku),
    lever,
    pattern_key: key,
    pattern: { photo_style: lever === "photo" ? photoStyle(teacher) : null, teacher_change_text: teacher.change_text ?? null, adapted_by: "plan64_49_51_62_paths" },
    scope: c.scope,
    proposal_only: c.scope === "category",
    status: "proposed",
    family_key: c.l.family_key ?? (c.scope === "family" ? tFamily : null),
    ebay_category_id: catId(c.l.ebay_category_id) ?? tCat,
    teacher_smoothed_search_ctr: tCtr,
    teacher_lift: num(teacher.lift),
    teacher_clicks: num(teacher.clicks),
    receiver_smoothed_search_ctr: num(c.l.smoothed_search_ctr),
    receiver_search_ctr: num(c.l.search_ctr),
    receiver_impressions: num(c.l.search_impressions_30d ?? c.l.search_impressions),
    priority_score: c.prio,
    demand_tier: c.tier,
    demand_weight: c.weight,
    growth_rank_score: c.score,
    rank: i + 1,
    evidence_flag: "winner_clone",
  }));
  return { teacher_ok: true, reason: null, lever, pattern_key: key, proposals, skipped };
}

function isReverted(e: CloneExperiment): boolean {
  const st = tok(e.status);
  if (st === "cancelled" || st === "canceled" || st === "skipped") return false;
  return st === "reverted" || tok(e.outcome) === "revert";
}

function apKey(scope: string, group: string | null, lever: string, key: string): string {
  return [scope, group ?? "", lever, key].join("|");
}
function normApLever(l: unknown): string {
  const d = dbLever(l);
  return d === "image" || d === "images" || d === "hero_photo" ? "photo" : d;
}

/**
 * Anti-patterns: a title pattern or defined hero-photo style reverted >= antipattern_min_reverts
 * times (distinct experiments) in the same family_key or ebay_category_id, with those reverts inside
 * antipattern_window_days of each other. Real experiments only. Returns existing rows plus new rows;
 * re-running with the result as existing adds nothing (idempotent).
 */
export function planAntipatterns(
  closedExperiments: readonly CloneExperiment[] | null | undefined,
  existing: readonly AntipatternLike[] | null | undefined,
  cfg: WinnerCloneConfig = {},
): AntipatternRow[] {
  const minReverts = Math.max(2, Math.floor(num(cfg.antipattern_min_reverts) ?? DEFAULT_WINNER_CLONE_CONFIG.antipattern_min_reverts));
  const windowMs = (num(cfg.antipattern_window_days) ?? DEFAULT_WINNER_CLONE_CONFIG.antipattern_window_days) * DAY;
  const ttlMs = (num(cfg.antipattern_ttl_days) ?? DEFAULT_WINNER_CLONE_CONFIG.antipattern_ttl_days) * DAY;
  const out: AntipatternRow[] = (existing ?? []).filter(Boolean).map((a) => ({ ...(a as AntipatternRow) }));
  const have = new Set(out.map((a) => {
    const scope = tok(a.scope) || (a.family_key ? "family" : "category");
    return apKey(scope, scope === "category" ? catId(a.ebay_category_id) : (a.family_key ?? null), normApLever(a.lever), keyOf(a) ?? "");
  }));

  type Ev = { id: string; at: number };
  const groups = new Map<string, { scope: "family" | "category"; group: string; lever: SearchCardLever; key: string; evs: Map<string, Ev> }>();
  let anon = 0;
  for (const e of closedExperiments ?? []) {
    if (!e || e.is_test === true) continue;
    if (!isReverted(e)) continue;
    const lever = searchCardLever(e);
    if (!lever) continue;
    if (lever === "photo" && !photoStyle(e)) continue;
    const at = msOf(e.closed_at ?? e.ended_at ?? null);
    if (!Number.isFinite(at)) continue;
    const key = clonePatternKey(e, lever);
    const id = e.id == null ? "" : String(e.id);
    const uid = id || "anon" + (anon++);
    const add = (scope: "family" | "category", group: string | null) => {
      if (!group) return;
      const gk = apKey(scope, group, lever, key);
      if (!groups.has(gk)) groups.set(gk, { scope, group, lever, key, evs: new Map() });
      groups.get(gk)!.evs.set(uid, { id, at });
    };
    add("family", e.family_key ? String(e.family_key) : null);
    add("category", catId(e.ebay_category_id));
  }

  const fresh: AntipatternRow[] = [];
  for (const [gk, g] of [...groups.entries()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))) {
    if (have.has(gk)) continue;
    const evs = [...g.evs.values()].sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
    let best: Ev[] | null = null;
    for (let i = 0; i < evs.length; i++) {
      let j = i;
      while (j + 1 < evs.length && evs[j + 1].at - evs[i].at <= windowMs) j++;
      const win = evs.slice(i, j + 1);
      if (win.length >= minReverts && (!best || win[win.length - 1].at >= best[best.length - 1].at)) best = win;
    }
    if (!best) continue;
    const last = best[best.length - 1].at;
    fresh.push({
      scope: g.scope,
      family_key: g.scope === "family" ? g.group : null,
      ebay_category_id: g.scope === "category" ? g.group : null,
      lever: g.lever,
      pattern_key: g.key,
      experiment_ids: best.map((x) => x.id).filter(Boolean).sort(),
      revert_count: best.length,
      last_reverted_at: new Date(last).toISOString(),
      expires_at: new Date(last + ttlMs).toISOString(),
      active: true,
    });
    have.add(gk);
  }
  return [...out, ...fresh];
}
