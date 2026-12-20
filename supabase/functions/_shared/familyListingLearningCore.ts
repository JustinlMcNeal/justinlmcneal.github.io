// KK Brain plan 64 family listing learning -- phase 3.
// Pure family-learning rules. No network, no eBay, no model, no DB, no node: imports.
// Amendment 2026-12-20: a plan 67 target_keep teaches; siblings get the adapted change
// under a family-watch (rules_version 2, harm-only) row, not a new keep test.

export const FAMILY_RULES_VERSION = 2;
export const FAMILY_LEVERS = ["title", "description", "photos", "category", "specifics"] as const;
export type FamilyLever = typeof FAMILY_LEVERS[number];
export const TITLE_MAX = 80;
export const OBS_MIN_IMPRESSIONS = 200;
export const OBS_MIN_LISTINGS = 2;
export const CLONE_JACCARD = 0.9;

// Frozen coins teach observational priors only and never receive a write.
export const FAMILY_FROZEN_SKUS: readonly string[] = ["KK-0067", "KK-0069", "KK-0067-0069B"];
// Do-not-list coins are fully out, including as teachers.
export const FAMILY_DNL_SKUS: readonly string[] = ["KK-0025", "KK-0034", "KK-0034B", "KK-0054", "KK-0033", "KK-0005"];

// Tight product-type family map (phase 1 findings 2026-12-16). Callers may pass a newer map.
export const DEFAULT_FAMILY_MAP: Readonly<Record<string, readonly string[]>> = {
  beanie: ["KK-0016", "KK-0017", "KK-0022", "KK-0035", "KK-1012", "KK-1013"],
  earflap_beanie: ["KK-0001"],
  balaclava: ["KK-0070"],
  beanie_pack: ["KK-0016B", "KK-0017B"],
  charm_keychain: ["KK-0064", "KK-0066", "KK-0008", "KK-0013", "KK-0023", "KK-0045", "KK-0051", "KK-0059", "KK-0071", "KK-0072", "KK-1052"],
  charm_pack: ["KK-0059B"],
  wristlet_keychain: ["KK-0041", "KK-0042", "KK-0043", "KK-1053"],
  carabiner_keychain: ["KK-0073"],
  coin: ["KK-0067", "KK-0069"],
  coin_pack: ["KK-0067-0069B"],
  bag: ["KK-0002", "KK-0006", "KK-0020"],
  bracelet: ["KK-0010", "KK-0014"],
  necklace: ["KK-0015", "KK-0039"],
  belt: ["KK-0029", "KK-0031"],
  pin: ["KK-0032"],
  plush: ["KK-0009", "KK-0046"],
  hardware: ["KK-0018", "KK-0019", "KK-0028", "KK-0099"],
  fidget: ["KK-0012"],
};
export const NEAR_DUPLICATE_PAIRS: readonly (readonly [string, string])[] = [["KK-1012", "KK-0017"], ["KK-0028", "KK-0099"]];

export type FamilyMap = Readonly<Record<string, readonly string[]>>;

export function normSku(s: unknown): string {
  return String(s ?? "").trim().toUpperCase().replace(/_/g, "-");
}
export function isFamilyLever(l: unknown): l is FamilyLever {
  return (FAMILY_LEVERS as readonly string[]).includes(String(l ?? ""));
}
export function isFrozenTeacher(sku: unknown): boolean {
  return FAMILY_FROZEN_SKUS.includes(normSku(sku));
}
export function isDnlSku(sku: unknown): boolean {
  return FAMILY_DNL_SKUS.includes(normSku(sku));
}

// ---------------- family membership ----------------

export function familyOf(sku: unknown, map: FamilyMap = DEFAULT_FAMILY_MAP): string | null {
  const s = normSku(sku);
  if (!s) return null;
  for (const [fam, skus] of Object.entries(map)) {
    if (skus.some((x) => normSku(x) === s)) return fam;
  }
  return null;
}
export function siblingsOf(sku: unknown, map: FamilyMap = DEFAULT_FAMILY_MAP): string[] {
  const fam = familyOf(sku, map);
  if (!fam) return [];
  const s = normSku(sku);
  return map[fam].map(normSku).filter((x) => x !== s);
}
export function sameFamily(a: unknown, b: unknown, map: FamilyMap = DEFAULT_FAMILY_MAP): boolean {
  const fa = familyOf(a, map);
  return fa != null && fa === familyOf(b, map) && normSku(a) !== normSku(b);
}

// ---------------- listings and protection ----------------

export interface FamilyListing {
  sku: string;
  impressions_30d?: number | null;
  ctr_30d?: number | null;
  stock?: number | null;
  ebay_do_not_list?: boolean | null;
  backorder?: boolean | null;
  ip_risk?: boolean | null;
  is_variation_group?: boolean | null;
  open_lever_experiments?: readonly string[] | null;
  cause_hold?: string | null; // plan 61 cause-first block (category, aspects, stock, duplicate, low_image)
  live_title?: string | null;
}

export type ProtectReason = "do_not_list" | "frozen_coin" | "backorder" | "ip_risk" | "zero_stock" | null;

export function protectedReason(l: FamilyListing): ProtectReason {
  if (l.ebay_do_not_list || isDnlSku(l.sku)) return "do_not_list";
  if (isFrozenTeacher(l.sku)) return "frozen_coin";
  if (l.backorder) return "backorder";
  if (l.ip_risk) return "ip_risk";
  if (l.stock != null && Number(l.stock) <= 0) return "zero_stock";
  return null;
}
// Variation groups are one listing and are eligible like singles.
export function canReceiveWrite(l: FamilyListing): boolean {
  return protectedReason(l) === null;
}

// Near-duplicate: the weaker (fewer impressions) listing holds until the owner marks canonical.
export function nearDuplicateHold(
  sku: unknown,
  impressionsBySku: Readonly<Record<string, number>>,
  canonicalBySku: Readonly<Record<string, boolean>> = {},
): boolean {
  const s = normSku(sku);
  for (const [a0, b0] of NEAR_DUPLICATE_PAIRS) {
    const a = normSku(a0), b = normSku(b0);
    if (s !== a && s !== b) continue;
    const other = s === a ? b : a;
    if (canonicalBySku[s]) return false;
    if (canonicalBySku[other]) return true;
    const mine = Number(impressionsBySku[s] ?? 0), theirs = Number(impressionsBySku[other] ?? 0);
    return mine <= theirs;
  }
  return false;
}

// ---------------- teaching (close-path signal) ----------------

export interface ClosedExperiment {
  id?: string;
  sku: string;
  lever: string;
  outcome: string; // keep | revert | inconclusive | cancelled
  closed_reason?: string | null; // target_keep | neutral_keep | neutral_revert | not_enough_traffic | window_harm | early_harm ...
  status?: string | null;
  is_test?: boolean | null;
  family_watch?: boolean | null;
  pattern_id?: string | null;
}

export type TeachSignal =
  | { kind: "pattern"; family: string; lever: FamilyLever }
  | { kind: "refusal"; family: string; lever: FamilyLever }
  | { kind: "demote"; family: string; lever: FamilyLever; pattern_id: string | null }
  | { kind: "none"; reason: string };

const NEVER_TEACH = new Set(["inconclusive", "neutral_keep", "neutral_revert", "not_enough_traffic", "cancelled"]);

export function teachingSignal(e: ClosedExperiment, map: FamilyMap = DEFAULT_FAMILY_MAP): TeachSignal {
  if (e.is_test) return { kind: "none", reason: "is_test" };
  const outcome = String(e.outcome ?? "").toLowerCase();
  const reason = String(e.closed_reason ?? "").toLowerCase();
  if (String(e.status ?? "").toLowerCase() === "cancelled" || outcome === "cancelled") return { kind: "none", reason: "cancelled" };
  if (!isFamilyLever(e.lever)) return { kind: "none", reason: "lever_out_of_scope" };
  if (isDnlSku(e.sku)) return { kind: "none", reason: "do_not_list" };
  const family = familyOf(e.sku, map);
  if (!family) return { kind: "none", reason: "no_family" };
  if (outcome === "inconclusive" || NEVER_TEACH.has(reason)) return { kind: "none", reason: reason || outcome };
  if (outcome === "revert") {
    if (e.family_watch) return { kind: "demote", family, lever: e.lever, pattern_id: e.pattern_id ?? null };
    return { kind: "refusal", family, lever: e.lever };
  }
  if (outcome === "keep" && reason === "target_keep") {
    if (e.family_watch) return { kind: "none", reason: "watch_keep_confirms_only" };
    if (isFrozenTeacher(e.sku)) return { kind: "none", reason: "frozen_cannot_teach_keep" };
    return { kind: "pattern", family, lever: e.lever };
  }
  return { kind: "none", reason: reason || outcome || "unknown" };
}

// ---------------- observational priors ----------------

export function median(xs: readonly number[]): number | null {
  const v = xs.filter((x) => Number.isFinite(x)).slice().sort((a, b) => a - b);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

// Weak prior only: >= 200 trailing impressions and CTR >= family median from the 200+ set (needs >= 2).
export function observationalPrior(l: FamilyListing, family: readonly FamilyListing[]): { weak: true; ctr: number; median: number } | null {
  if (l.ebay_do_not_list || isDnlSku(l.sku)) return null;
  const big = family.filter((x) => !isDnlSku(x.sku) && !x.ebay_do_not_list && Number(x.impressions_30d ?? 0) >= OBS_MIN_IMPRESSIONS && x.ctr_30d != null);
  if (big.length < OBS_MIN_LISTINGS) return null;
  if (Number(l.impressions_30d ?? 0) < OBS_MIN_IMPRESSIONS || l.ctr_30d == null) return null;
  const med = median(big.map((x) => Number(x.ctr_30d)));
  if (med == null || Number(l.ctr_30d) < med) return null;
  return { weak: true, ctr: Number(l.ctr_30d), median: med };
}

// ---------------- probe pick and freeze ----------------

export interface ActiveProbe { sku: string; lever: string; family?: string | null }

export function probeFrozen(sku: unknown, lever: string, probes: readonly ActiveProbe[], map: FamilyMap = DEFAULT_FAMILY_MAP): boolean {
  const fam = familyOf(sku, map);
  if (!fam) return false;
  const s = normSku(sku);
  return probes.some((p) => p.lever === lever && normSku(p.sku) !== s && (p.family ?? familyOf(p.sku, map)) === fam);
}

// Pick the one listing per family that probes a lever. Returns null when a probe is already open or none is eligible.
export function pickProbe(
  family: string,
  lever: string,
  listings: readonly FamilyListing[],
  probes: readonly ActiveProbe[],
  map: FamilyMap = DEFAULT_FAMILY_MAP,
): string | null {
  if (!isFamilyLever(lever)) return null;
  if (probes.some((p) => p.lever === lever && (p.family ?? familyOf(p.sku, map)) === family)) return null;
  const pool = listings.filter((l) =>
    familyOf(l.sku, map) === family && canReceiveWrite(l) && !l.cause_hold &&
    !(l.open_lever_experiments ?? []).includes(lever));
  if (!pool.length) return null;
  pool.sort((a, b) => Number(b.impressions_30d ?? 0) - Number(a.impressions_30d ?? 0) || normSku(a.sku).localeCompare(normSku(b.sku)));
  return normSku(pool[0].sku);
}

// In-season families rank first; ties keep input order.
export function rankFamilies(families: readonly string[], inSeason: readonly string[]): string[] {
  const on = new Set(inSeason);
  return families.map((f, i) => ({ f, i })).sort((a, b) => Number(on.has(b.f)) - Number(on.has(a.f)) || a.i - b.i).map((x) => x.f);
}

// ---------------- transfer decision ----------------

export interface FamilyPattern {
  id?: string | null;
  family: string;
  lever: string;
  source_sku: string;
  status: "active" | "demoted" | "weak";
  key?: string | null; // pattern identity, e.g. title shape key
}
export interface FamilyRefusal { family: string; lever: string; key?: string | null }

export type TransferDecision =
  | { action: "apply_watch"; sku: string; lever: FamilyLever; rules_version: 2; family_watch: true; pattern_id: string | null }
  | { action: "skip"; sku: string; reason: string; locked?: boolean };

export function transferDecision(input: {
  target: FamilyListing;
  pattern: FamilyPattern;
  refusals?: readonly FamilyRefusal[];
  probes?: readonly ActiveProbe[];
  cap_remaining: number;
  near_duplicate_hold?: boolean;
  map?: FamilyMap;
}): TransferDecision {
  const map = input.map ?? DEFAULT_FAMILY_MAP;
  const t = input.target, p = input.pattern, sku = normSku(t.sku);
  if (!isFamilyLever(p.lever)) return { action: "skip", sku, reason: "lever_out_of_scope" };
  const pr = protectedReason(t);
  if (pr) return { action: "skip", sku, reason: "protected_" + pr };
  if (familyOf(sku, map) !== p.family) return { action: "skip", sku, reason: "other_family" };
  if (normSku(p.source_sku) === sku) return { action: "skip", sku, reason: "is_teacher" };
  if (p.status !== "active") return { action: "skip", sku, reason: p.status === "weak" ? "weak_prior_draft_only" : "pattern_demoted" };
  const refused = (input.refusals ?? []).some((r) => r.family === p.family && r.lever === p.lever && (r.key == null || r.key === p.key));
  if (refused) return { action: "skip", sku, reason: "family_refusal" };
  if (t.cause_hold) return { action: "skip", sku, reason: "cause_first_" + t.cause_hold, locked: true };
  if (input.near_duplicate_hold) return { action: "skip", sku, reason: "near_duplicate_hold", locked: true };
  if (probeFrozen(sku, p.lever, input.probes ?? [], map)) return { action: "skip", sku, reason: "family_probe_freeze" };
  if ((t.open_lever_experiments ?? []).includes(p.lever)) return { action: "skip", sku, reason: "open_experiment_on_lever" };
  if (!(input.cap_remaining > 0)) return { action: "skip", sku, reason: "nightly_cap" };
  return { action: "apply_watch", sku, lever: p.lever, rules_version: 2, family_watch: true, pattern_id: p.id ?? null };
}

// Shared nightly cap across a batch of sibling decisions.
export function planTransfers(input: Omit<Parameters<typeof transferDecision>[0], "target" | "cap_remaining"> & {
  targets: readonly FamilyListing[]; cap_remaining: number; holds?: Readonly<Record<string, boolean>>;
}): TransferDecision[] {
  let cap = input.cap_remaining;
  const out: TransferDecision[] = [];
  for (const target of input.targets) {
    const d = transferDecision({ ...input, target, cap_remaining: cap, near_duplicate_hold: !!input.holds?.[normSku(target.sku)] });
    if (d.action === "apply_watch") cap--;
    out.push(d);
  }
  return out;
}

export function thinFamily(family: string, listings: readonly FamilyListing[], map: FamilyMap = DEFAULT_FAMILY_MAP): boolean {
  return listings.filter((l) => familyOf(l.sku, map) === family && canReceiveWrite(l)).length < 2;
}

// ---------------- SKU-true adaptation and clone check ----------------

export function normTitle(s: unknown): string {
  return String(s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
}
function tokenSet(s: unknown): Set<string> {
  return new Set(normTitle(s).split(" ").filter(Boolean));
}
export function jaccard(a: unknown, b: unknown): number {
  const A = tokenSet(a), B = tokenSet(b);
  if (!A.size && !B.size) return 1;
  let inter = 0;
  for (const x of A) if (B.has(x)) inter++;
  return inter / (A.size + B.size - inter);
}
export function isCloneTitle(title: unknown, siblingTitles: readonly string[]): boolean {
  const n = normTitle(title);
  return siblingTitles.some((s) => normTitle(s) === n || jaccard(title, s) >= CLONE_JACCARD);
}
export function hasDistinguishingToken(title: unknown, tokens: readonly string[]): boolean {
  const T = tokenSet(title);
  return tokens.some((tk) => normTitle(tk).split(" ").filter(Boolean).every((x) => T.has(x)) && normTitle(tk) !== "");
}

export interface TitlePattern {
  slots: readonly string[]; // ordered fact slots, e.g. ["design", "product", "color", "feature"]
  seasonal?: readonly { token: string; ends: string }[]; // YYYY-MM-DD last day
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

export type AdaptResult = { ok: true; title: string } | { ok: false; reason: string; title?: string };

// Build the sibling's title from the pattern shape plus that SKU's own facts. Never copies a sibling title.
export function adaptTitle(input: {
  pattern: TitlePattern;
  facts: Readonly<Record<string, string | null | undefined>>;
  live_title: string | null | undefined; // from get_item; required
  distinguishing: readonly string[];
  sibling_titles: readonly string[];
  today: string; // YYYY-MM-DD
  max?: number;
}): AdaptResult {
  if (!String(input.live_title ?? "").trim()) return { ok: false, reason: "no_live_title" };
  if (!input.distinguishing.some((t) => normTitle(t))) return { ok: false, reason: "no_distinguishing_token" };
  const words: string[] = [];
  const seen = new Set<string>();
  const push = (txt: string) => {
    for (const w of txt.split(/\s+/).filter(Boolean)) {
      const k = normTitle(w);
      if (!k || seen.has(k)) continue;
      seen.add(k);
      words.push(w);
    }
  };
  for (const slot of input.pattern.slots) {
    if (slot.startsWith("season:")) {
      const tok = slot.slice(7);
      const s = (input.pattern.seasonal ?? []).find((x) => x.token === tok);
      if (s && input.today <= s.ends) push(tok);
      continue;
    }
    const v = input.facts[slot];
    if (v) push(String(v));
  }
  const title = fitLength(words, input.max ?? TITLE_MAX);
  if (!title) return { ok: false, reason: "empty_title" };
  if (!hasDistinguishingToken(title, input.distinguishing)) return { ok: false, reason: "lost_distinguishing_token", title };
  if (isCloneTitle(title, input.sibling_titles)) return { ok: false, reason: "clone_of_sibling", title };
  if (normTitle(title) === normTitle(input.live_title)) return { ok: false, reason: "no_change", title };
  return { ok: true, title };
}
