/**
 * KK Brain plan 49 -- listing text optimizer, pure rules (brain/49-listing-text-optimizer phase 3).
 *
 * Pure module: no Deno, no node: imports, no URL imports, no network, no eBay or model calls.
 * Only sibling pure imports (deny-list phrases and the plan 52 IP/VeRO matcher).
 * Covers: eligibility, 14-day churn limit, edited_elsewhere, ranking, nightly write cap,
 * lever choice, fingerprints, lost-fingerprint refusal, title trim to 80, draft validation
 * (IP/VeRO, stuffing, promo claims, contact info, accuracy), champion and challenger rules,
 * 14-day rest, retry backoff, usage gate and health keys.
 */

import { findDenyPhrase } from "./brainListingGuard.ts";
import { matchIpRisk } from "./listingCreateAfterReceiveCore.ts";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

export const ACT_TYPE = "ebay_listing_text_auto";
export const SAFE_ACT_MODE = "listing_auto";
export const PULSE_MODE = "listing_text_optimize";
export const TEXT_LEVERS = ["ebay_title", "ebay_description"] as const;
export type TextLever = (typeof TEXT_LEVERS)[number];
export const EXPERIMENT_LEVER = "title";

export const DAY_MS = 24 * 60 * 60 * 1000;
export const CHURN_DAYS = 14;
export const REST_DAYS = 14;
export const MAX_WRITES_PER_NIGHT = 3;
export const DEFAULT_DAILY_CAP = 3;
export const MAX_DAILY_CAP = 5;
export const TITLE_MAX = 80;
export const USAGE_GATE_PCT = 70;
export const MAX_RETRIES = 2;
export const RETRY_BACKOFF_MS: readonly number[] = [2000, 5000];
export const HEALTH_FAIL_PREFIX = "listing-text-optimize-fail";
export const HEALTH_DRAFT_FAIL_THRESHOLD = 3;

export type Result<T = Record<string, never>> = ({ ok: true } & T) | { ok: false; reason: string };

function str(v: unknown): string {
  return v === null || v === undefined ? "" : String(v).trim();
}
function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}
function ms(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const t = Date.parse(String(v));
  return Number.isFinite(t) ? t : null;
}

// ---------------------------------------------------------------------------
// Text normalize, fingerprint, equality
// ---------------------------------------------------------------------------

/** Lowercase, strip tags, fold quotes and accents, collapse non-alphanumerics. */
export function normalizeText(text: unknown): string {
  return str(text)
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[\u2018\u2019\u201B\u0060\u00B4']/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** FNV-1a 32-bit hex of a string (stable, dependency-free). */
export function fnv1a(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

/** Fingerprint of one lever's text: lever + hash of the normalized text. Case, spacing and punctuation do not matter. */
export function fingerprint(lever: TextLever, text: unknown): string {
  return lever + ":" + fnv1a(normalizeText(text));
}

/** Live text equals recorded text (normalized). Used for edited_elsewhere and safe restores. */
export function sameText(a: unknown, b: unknown): boolean {
  return normalizeText(a) === normalizeText(b);
}

// ---------------------------------------------------------------------------
// Title trim and cleaning
// ---------------------------------------------------------------------------

const URL_RE = /\b(?:https?:\/\/|www\.)\S+/gi;

/** Strip URLs, tags and control characters; collapse whitespace. */
export function cleanTitle(s: unknown): string {
  return str(s).replace(URL_RE, " ").replace(/<[^>]*>/g, " ").replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim();
}

/** Trim to max characters on a word boundary; strip trailing separators. */
export function trimTitle(s: unknown, max: number = TITLE_MAX): string {
  const t = cleanTitle(s);
  if (t.length <= max) return t;
  const cut = t.slice(0, max + 1);
  const sp = cut.lastIndexOf(" ");
  const out = sp > 0 ? cut.slice(0, sp) : t.slice(0, max);
  return out.replace(/[\s,;:\-|/&+]+$/, "").trim();
}

/** Strip URLs and active content from a description (simple HTML allowed). */
export function cleanDescription(s: unknown): string {
  return str(s)
    .replace(/<\s*(script|style|iframe|object|embed)[\s\S]*?<\s*\/\s*\1\s*>/gi, " ")
    .replace(/<\s*(script|style|iframe|object|embed)[^>]*>/gi, " ")
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(URL_RE, " ")
    .replace(/[ \t]+/g, " ")
    .trim();
}

// ---------------------------------------------------------------------------
// Eligibility and churn
// ---------------------------------------------------------------------------

export interface TrialRow {
  lever?: string | null;
  kind?: "forward" | "restore" | string | null;
  written_at?: string | number | null;
}

/** Latest forward (non-restore) text revision time, or null. Restores do not count. */
export function lastForwardRevisionMs(trials: readonly TrialRow[] | null | undefined): number | null {
  let best: number | null = null;
  for (const t of Array.isArray(trials) ? trials : []) {
    if (str(t?.kind) === "restore") continue;
    const w = ms(t?.written_at);
    if (w !== null && (best === null || w > best)) best = w;
  }
  return best;
}

/** True when a forward revision happened within the last 14 days. */
export function withinChurnLimit(trials: readonly TrialRow[] | null | undefined, nowMs: number): boolean {
  const last = lastForwardRevisionMs(trials);
  return last !== null && nowMs - last < CHURN_DAYS * DAY_MS;
}

export interface Candidate {
  sku: string;
  product_id?: string | null;
  code?: string | null;
  ebay_status?: string | null;
  ebay_do_not_list?: boolean | null;
  site_only_backorder?: boolean | null;
  ebay_item_group_key?: string | null;
  sellable_qty?: number | string | null;
  has_open_experiment?: boolean | null;
  trials?: TrialRow[] | null;
  /** Our last recorded text per lever (from trials/champions), if any. */
  recorded_title?: string | null;
  recorded_description?: string | null;
  live_title?: string | null;
  live_description?: string | null;
  ebay_score?: number | string | null;
  profit_per_unit_90d?: number | string | null;
  /** Champion next challenge time for the lever being considered (null when no champion). */
  next_challenge_at?: string | number | null;
  has_champion?: boolean | null;
}

const DENY_CODES = ["KK-0025", "KK-0034", "KK-0034B", "KK-0054", "KK-0033"];

/**
 * Eligibility for a forward text write. Fails closed on do-not-list (only false passes).
 * Champions resting until next_challenge_at are not eligible.
 */
export function checkEligibility(c: Candidate | null | undefined, nowMs: number): Result {
  if (!c || !str(c.sku)) return { ok: false, reason: "candidate_missing" };
  if (str(c.ebay_status).toLowerCase() !== "active") return { ok: false, reason: "not_active" };
  if (DENY_CODES.includes(str(c.code).toUpperCase())) return { ok: false, reason: "do_not_list_code" };
  if (c.ebay_do_not_list !== false) return { ok: false, reason: c.ebay_do_not_list === true ? "ebay_do_not_list" : "do_not_list_unknown" };
  if (c.site_only_backorder !== false && c.site_only_backorder !== null && c.site_only_backorder !== undefined) return { ok: false, reason: "site_only_backorder" };
  const q = num(c.sellable_qty);
  if (q === null || q <= 0) return { ok: false, reason: "no_stock" };
  if (c.has_open_experiment) return { ok: false, reason: "open_experiment" };
  if (withinChurnLimit(c.trials, nowMs)) return { ok: false, reason: "churn_limit" };
  if (isEditedElsewhere(c)) return { ok: false, reason: "edited_elsewhere" };
  if (c.has_champion) {
    const next = ms(c.next_challenge_at);
    if (next === null || next > nowMs) return { ok: false, reason: "champion_resting" };
  }
  return { ok: true };
}

/** A person changed the listing on eBay since our last write: live text differs from what we recorded. */
export function isEditedElsewhere(c: Pick<Candidate, "recorded_title" | "recorded_description" | "live_title" | "live_description">): boolean {
  if (str(c.recorded_title) && !sameText(c.recorded_title, c.live_title)) return true;
  if (str(c.recorded_description) && !sameText(c.recorded_description, c.live_description)) return true;
  return false;
}

// ---------------------------------------------------------------------------
// Ranking and nightly cap
// ---------------------------------------------------------------------------

function asc(a: number | null, b: number | null): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a - b;
}

/**
 * Rank eligible candidates: non-champions by lowest eBay score, then lowest 90-day profit per unit;
 * then champions whose challenge is due, oldest first. Returns at most limit items.
 */
export function rankCandidates(eligible: readonly Candidate[], limit: number = MAX_WRITES_PER_NIGHT): Candidate[] {
  const fresh = eligible.filter((c) => !c.has_champion);
  const due = eligible.filter((c) => c.has_champion);
  fresh.sort((a, b) => asc(num(a.ebay_score), num(b.ebay_score)) || asc(num(a.profit_per_unit_90d), num(b.profit_per_unit_90d)) || str(a.sku).localeCompare(str(b.sku)));
  due.sort((a, b) => asc(ms(a.next_challenge_at), ms(b.next_challenge_at)) || str(a.sku).localeCompare(str(b.sku)));
  return [...fresh, ...due].slice(0, Math.max(0, Math.floor(limit)));
}

/** Clamp daily_caps.ebay_listing_text_auto: null/invalid -> 3, never above 5, never below 0. */
export function clampDailyCap(cap: unknown): number {
  const n = num(cap);
  if (n === null) return DEFAULT_DAILY_CAP;
  return Math.max(0, Math.min(MAX_DAILY_CAP, Math.floor(n)));
}

/** Writes still allowed tonight: min(3 per night, clamped cap) minus writes already done today. */
export function writeBudget(cap: unknown, writtenToday: unknown): number {
  const done = Math.max(0, Math.floor(num(writtenToday) ?? 0));
  return Math.max(0, Math.min(MAX_WRITES_PER_NIGHT, clampDailyCap(cap)) - done);
}

/** New drafts only when usage is known and below 70%. Restores ignore this gate. */
export function draftsAllowed(usageWeekPct: unknown): boolean {
  const n = num(usageWeekPct);
  return n !== null && n < USAGE_GATE_PCT;
}

// ---------------------------------------------------------------------------
// Lever choice
// ---------------------------------------------------------------------------

export interface LeverState {
  titleChampion?: boolean | null;
  titleChallengeDue?: boolean | null;
  titleDraftRefused?: boolean | null;
  descriptionChampion?: boolean | null;
  descriptionChallengeDue?: boolean | null;
}

/** Title first; description when the title champion is set (and resting) or the title draft is refused. */
export function chooseLever(s: LeverState): TextLever | null {
  const titleOpen = !s.titleDraftRefused && (!s.titleChampion || !!s.titleChallengeDue);
  if (titleOpen) return "ebay_title";
  const descOpen = !s.descriptionChampion || !!s.descriptionChallengeDue;
  return descOpen ? "ebay_description" : null;
}

// ---------------------------------------------------------------------------
// Draft validation
// ---------------------------------------------------------------------------

const STOPWORDS = new Set(["a", "an", "and", "the", "of", "for", "with", "to", "in", "on", "or", "by", "at", "is", "it", "this", "that", "your", "you", "as", "from", "are", "be", "x"]);

const PROMO_RE: Array<[string, RegExp]> = [
  ["best", /\bbest\b/i], ["cheap", /\bcheap(est)?\b/i], ["lowest price", /\blowest price\b/i],
  ["l@@k", /l\s*@\s*@\s*k|\blook!+/i], ["wow", /\bwow\b/i], ["hot", /\bhot (sale|deal|item)\b/i],
  ["sale", /\b(on sale|sale!|clearance|limited time|act now|hurry)\b/i], ["#1", /#\s*1\b|\bnumber one\b/i],
  ["guaranteed", /\bguarantee(d)?\b/i], ["must have", /\bmust[- ]have\b/i], ["deal", /\bgreat deal\b|\bdeal of\b/i],
];
const FREE_SHIP_RE = /\bfree (shipping|ship|delivery|postage)\b/i;
const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const PHONE_RE = /(?:\+?1[\s.-]?)?\(?\b\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/;
const DOMAIN_RE = /\b[a-z0-9-]+\.(com|net|org|shop|store|io|co|us)\b/i;

const COLORS = ["black", "white", "red", "blue", "green", "yellow", "orange", "purple", "pink", "brown", "gray", "grey", "silver", "gold", "bronze", "beige", "navy", "teal", "turquoise", "maroon", "ivory", "cream", "tan", "khaki", "lavender", "mint", "coral", "rose", "copper", "clear", "multicolor", "rainbow", "pastel"];
const MATERIALS = ["leather", "cotton", "silk", "wool", "polyester", "nylon", "canvas", "denim", "metal", "steel", "stainless", "brass", "copper", "aluminum", "titanium", "sterling", "plastic", "acrylic", "resin", "glass", "ceramic", "porcelain", "wood", "wooden", "bamboo", "rubber", "silicone", "vinyl", "plush", "velvet", "linen", "enamel", "zinc", "alloy", "crystal", "pearl", "jade", "gemstone", "quartz", "suede", "faux"];
const SIZES = ["xxs", "xs", "small", "medium", "large", "xl", "xxl", "xxxl", "2xl", "3xl", "mini", "jumbo", "oversized"];
const ATTR_WORDS = new Set([...COLORS, ...MATERIALS, ...SIZES]);
const COUNT_RE = /\b(\d+)\s*-?\s*(pc|pcs|piece|pieces|pack|packs|pk|set|sets|count|ct|pair|pairs)\b/gi;
const COUNT_WORD_RE = /\b(pair|pairs|set of \d+|lot of \d+)\b/gi;

export interface ValidationInput {
  lever: TextLever;
  draft: unknown;
  liveText?: unknown;
  /** Product facts: name, variant options, item specifics, SKU and live title/description. */
  facts: readonly unknown[];
  lostFingerprints?: readonly string[] | null;
  championFingerprint?: string | null;
  /** True only when the listing really ships free. */
  freeShipping?: boolean | null;
  /** Current live title (hardening: added-brand rule). Falls back to liveText. */
  liveTitle?: unknown;
}

export type ValidationResult = { ok: true; text: string; fingerprint: string } | { ok: false; reason: string; detail?: string };
// ---------------------------------------------------------------------------
// Post-close hardening (2026-12-13): a draft may not ADD a brand or licensed term
// that the current live title does not already contain, and may never pair
// "genuine" / "authentic" / "original" with a brand.
// ---------------------------------------------------------------------------

const BRAND_TERMS: Array<[string, RegExp]> = [
  ["apple", /\bapple\b/], ["iphone", /\biphones?\b/], ["ipad", /\bipads?\b/], ["airtag", /\bair ?tags?\b/],
  ["airpods", /\bair ?pods?\b/], ["macbook", /\bmac ?books?\b/], ["apple watch", /\bapple watch\b/], ["magsafe", /\bmagsafe\b/],
  ["samsung", /\bsamsung\b/], ["galaxy", /\bgalaxy (s|z|a|buds|watch)\b/], ["google pixel", /\bpixel \d|\bgoogle pixel\b/],
  ["nintendo", /\bnintendo\b|\bswitch oled\b/], ["playstation", /\bplaystation\b|\bps5\b|\bps4\b/], ["xbox", /\bxbox\b/],
  ["lego", /\blego\b/], ["stanley", /\bstanley cup\b|\bstanley tumbler\b/], ["nike", /\bnike\b/], ["adidas", /\badidas\b/],
  ["rolex", /\brolex\b/], ["crocs", /\bcrocs\b/], ["labubu", /\blabubu\b/], ["pokemon", /\bpokemon\b|\bpikachu\b/],
  ["disney", /\bdisney\b|\bmickey\b|\bminnie mouse\b/], ["sanrio", /\bsanrio\b|\bkuromi\b|\bmy melody\b|\bcinnamoroll\b/],
  ["hello kitty", /\bhello kitty\b/], ["marvel", /\bmarvel\b|\bavengers?\b|\bspider-? ?man\b/],
  ["demon slayer", /\bdemon slayer\b|\bkimetsu\b/], ["naruto", /\bnaruto\b/], ["jujutsu", /\bjujutsu\b/],
  ["one piece", /\bone piece\b/], ["dragon ball", /\bdragon ?ball\b/], ["ghibli", /\bghibli\b|\btotoro\b/], ["star wars", /\bstar wars\b/],
  ["harry potter", /\bharry potter\b/], ["snoopy", /\bsnoopy\b/],
];
const CAR_BRAND_LIST = ["bmw", "mercedes", "mercedes-benz", "audi", "porsche", "ferrari", "lamborghini", "tesla", "toyota", "honda",
  "ford", "chevrolet", "chevy", "nissan", "jeep", "dodge", "subaru", "volkswagen", "vw", "lexus", "maserati", "bugatti", "mclaren",
  "bentley", "rolls royce", "rolls-royce", "jaguar", "land rover", "mazda", "hyundai", "kia", "cadillac", "amg"];
const CLAIM_WORDS = /\b(genuine|authentic|original|oem)\b/;

function brandNorm(s: unknown): string {
  return String(s ?? "").replace(/<[^>]*>/g, " ").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9' -]+/g, " ").replace(/\s+/g, " ").trim();
}

/** Brand / licensed terms present in a text, as canonical names. */
export function brandTermsIn(text: unknown): string[] {
  const n = brandNorm(text);
  const out: string[] = [];
  if (!n) return out;
  for (const [term, re] of BRAND_TERMS) if (re.test(n) && !out.includes(term)) out.push(term);
  for (const c of CAR_BRAND_LIST) {
    const re = new RegExp("\\b" + c.replace(/[-]/g, "[- ]?") + "\\b");
    if (re.test(n) && !out.includes("car:" + c)) out.push("car:" + c);
  }
  return out;
}

/**
 * Added-brand rule. Returns the offending term, or null.
 * - any brand / licensed term in the draft that is not in the current live title -> "added:<term>"
 * - a claim word (genuine, authentic, original, oem) together with any brand term -> "claim_with_brand:<term>"
 */
export function findAddedBrand(draft: unknown, liveTitle: unknown): string | null {
  const inDraft = brandTermsIn(draft);
  if (inDraft.length === 0) return null;
  if (CLAIM_WORDS.test(brandNorm(draft))) return "claim_with_brand:" + inDraft[0];
  const inLive = brandTermsIn(liveTitle);
  for (const term of inDraft) if (!inLive.includes(term)) return "added:" + term;
  return null;
}

/** Words of a text (letters/digits), original case kept. */
function wordsOf(text: string): string[] {
  return text.replace(/<[^>]*>/g, " ").match(/[A-Za-z0-9][A-Za-z0-9'-]*/g) ?? [];
}

/** Keyword stuffing: title -> any non-stopword more than twice; description -> more than max(4, 4% of words). */
export function findStuffing(lever: TextLever, text: string): string | null {
  const counts = new Map<string, number>();
  const words = normalizeText(text).split(" ").filter(Boolean);
  for (const w of words) if (!STOPWORDS.has(w) && w.length > 1) counts.set(w, (counts.get(w) ?? 0) + 1);
  const limit = lever === "ebay_title" ? 2 : Math.max(4, Math.ceil(words.length * 0.04));
  for (const [w, n] of counts) if (n > limit) return w;
  return null;
}

/** ALL CAPS word of 4+ letters (short acronyms like USB, LED, XL pass). */
export function findAllCaps(text: string): string | null {
  for (const w of wordsOf(text)) {
    const letters = w.replace(/[^A-Za-z]/g, "");
    if (letters.length >= 4 && letters === letters.toUpperCase()) return w;
  }
  return null;
}

export function findPromo(text: string, freeShipping?: boolean | null): string | null {
  for (const [term, re] of PROMO_RE) if (re.test(text)) return term;
  if (!freeShipping && FREE_SHIP_RE.test(text)) return "free shipping";
  return null;
}

export function findContact(text: string): string | null {
  const plain = text.replace(/<[^>]*>/g, " ");
  if (/\b(?:https?:\/\/|www\.)\S+/i.test(plain)) return "url";
  if (EMAIL_RE.test(plain)) return "email";
  if (PHONE_RE.test(plain)) return "phone";
  if (DOMAIN_RE.test(plain)) return "domain";
  return null;
}

/**
 * Accuracy: every color, material, size or count claim in the draft must appear in the product facts.
 * Returns the first unsupported claim, or null.
 */
export function findInaccuracy(draft: string, facts: readonly unknown[]): string | null {
  const factText = normalizeText(facts.map((f) => (typeof f === "string" ? f : JSON.stringify(f ?? ""))).join(" "));
  const factWords = new Set(factText.split(" "));
  for (const w of normalizeText(draft).split(" ")) {
    if (ATTR_WORDS.has(w) && !factWords.has(w)) {
      if (w === "grey" && factWords.has("gray")) continue;
      if (w === "gray" && factWords.has("grey")) continue;
      return "attr:" + w;
    }
  }
  const plain = draft.replace(/<[^>]*>/g, " ");
  for (const m of plain.matchAll(COUNT_RE)) {
    const n = m[1];
    if (!factWords.has(n) && !factText.includes(n + m[2].toLowerCase())) return "count:" + m[0].trim();
  }
  for (const m of plain.matchAll(COUNT_WORD_RE)) {
    const phrase = normalizeText(m[0]);
    const unit = phrase.split(" ")[0];
    if (!factText.includes(phrase) && !factWords.has(unit) && !(unit === "pairs" && factWords.has("pair")) && !(unit === "pair" && factWords.has("pairs"))) return "count:" + m[0].trim();
  }
  return null;
}

/** Validate one drafted field. First refusal wins. Titles are trimmed to 80 on a word boundary. */
export function validateDraft(input: ValidationInput): ValidationResult {
  if (!input || !(TEXT_LEVERS as readonly string[]).includes(input.lever)) return { ok: false, reason: "lever_not_allowed" };
  const lever = input.lever;
  const raw = str(input.draft);
  if (lever === "ebay_title" && /<[^>]+>/.test(raw)) return { ok: false, reason: "html_in_title" };
  const contactRaw = findContact(raw);
  if (contactRaw && contactRaw !== "url") return { ok: false, reason: "contact_info", detail: contactRaw };
  const text = lever === "ebay_title" ? trimTitle(raw) : cleanDescription(raw);
  if (!normalizeText(text)) return { ok: false, reason: "empty" };
  if (lever === "ebay_title" && text.length > TITLE_MAX) return { ok: false, reason: "title_too_long" };
  if (input.liveText !== undefined && input.liveText !== null && sameText(text, input.liveText)) return { ok: false, reason: "unchanged" };
  const deny = findDenyPhrase(text);
  if (deny) return { ok: false, reason: "deny_list_wording", detail: deny };
  const ip = matchIpRisk(text.replace(/<[^>]*>/g, " "));
  if (ip.risk) return { ok: false, reason: "ip_risk", detail: String(ip.term) };
  const addedBrand = findAddedBrand(text, input.liveTitle ?? input.liveText ?? "");
  if (addedBrand) return { ok: false, reason: "ip_risk", detail: addedBrand };
  const stuffed = findStuffing(lever, text);
  if (stuffed) return { ok: false, reason: "keyword_stuffing", detail: stuffed };
  const caps = findAllCaps(text);
  if (caps) return { ok: false, reason: "all_caps", detail: caps };
  const promo = findPromo(text, input.freeShipping);
  if (promo) return { ok: false, reason: "promotional_claim", detail: promo };
  const contact = findContact(text);
  if (contact) return { ok: false, reason: "contact_info", detail: contact };
  const bad = findInaccuracy(text, [...(input.facts ?? []), input.liveText ?? ""]);
  if (bad) return { ok: false, reason: "inaccurate", detail: bad };
  const fp = fingerprint(lever, text);
  if ((input.lostFingerprints ?? []).includes(fp)) return { ok: false, reason: "fingerprint_lost" };
  if (input.championFingerprint && input.championFingerprint === fp) return { ok: false, reason: "same_as_champion" };
  return { ok: true, text, fingerprint: fp };
}

// ---------------------------------------------------------------------------
// Judge: restore, champion, challenger, rest
// ---------------------------------------------------------------------------

export type Verdict = "keep" | "revert" | "inconclusive" | "early_harm";

export interface CloseInput {
  verdict: Verdict;
  isChallenger: boolean;
  liveText: unknown;
  afterText: unknown;
  beforeText: unknown;
  trialProfitPerUnit?: number | string | null;
  championText?: unknown;
  championProfitPerUnit?: number | string | null;
  nowMs: number;
  /** Plan 67: brain_experiments.closed_reason; the new v2 reasons change the settle action. */
  closedReason?: unknown;
}

export type CloseOutcome =
  | { action: "restore"; restoreText: string; recordLost: boolean; autoRevert: true; nextChallengeAtMs: number }
  | { action: "skip_restore"; reason: "edited_elsewhere"; recordLost: boolean }
  | { action: "stay"; recordLost: false; nextChallengeAtMs: number }
  | { action: "champion"; championText: string; profitPerUnit: number | null; nextChallengeAtMs: number }
  | { action: "rest"; nextChallengeAtMs: number };

export function restUntil(nowMs: number): number {
  return nowMs + REST_DAYS * DAY_MS;
}

/** True when a champion's rest is over. */
export function championDue(nextChallengeAt: unknown, nowMs: number): boolean {
  const n = ms(nextChallengeAt);
  return n !== null && n <= nowMs;
}

/**
 * Decide what happens when a pipeline experiment closes.
 * Restores happen only when live text still equals the text we wrote; otherwise skip (edited_elsewhere).
 */
/**
 * Plan 67 (phase 4, old 9): settle action for the new closed_reason values, else null (v1 rules).
 * target_keep -> champion; neutral_keep -> stay (current text stays live, not champion, not lost);
 * neutral_revert -> restore the previous text, not lost; not_enough_traffic -> stay (neither), and the
 * next start on that listing goes through the start gate like any other start.
 */
export function dataStopSettle(closedReason: unknown): "champion" | "stay" | "restore_not_lost" | null {
  const r = str(closedReason).toLowerCase();
  if (r === "target_keep") return "champion";
  if (r === "neutral_keep" || r === "not_enough_traffic") return "stay";
  if (r === "neutral_revert") return "restore_not_lost";
  return null;
}

export function decideOnClose(i: CloseInput): CloseOutcome {
  const next = restUntil(i.nowMs);
  const ds = dataStopSettle(i.closedReason);
  if (ds === "stay") return { action: "stay", recordLost: false, nextChallengeAtMs: next };
  if (ds === "restore_not_lost") {
    const back = i.isChallenger && str(i.championText) ? i.championText : i.beforeText;
    return sameText(i.liveText, i.afterText)
      ? { action: "restore", restoreText: str(back), recordLost: false, autoRevert: true, nextChallengeAtMs: next }
      : { action: "skip_restore", reason: "edited_elsewhere", recordLost: false };
  }
  if (ds === "champion") return { action: "champion", championText: str(i.afterText), profitPerUnit: num(i.trialProfitPerUnit), nextChallengeAtMs: next };
  const restore = (text: unknown): CloseOutcome =>
    sameText(i.liveText, i.afterText)
      ? { action: "restore", restoreText: str(text), recordLost: true, autoRevert: true, nextChallengeAtMs: next }
      : { action: "skip_restore", reason: "edited_elsewhere", recordLost: true };
  const losing = i.verdict === "revert" || i.verdict === "early_harm";
  if (!i.isChallenger) {
    if (losing) return restore(i.beforeText);
    if (i.verdict === "keep") return { action: "champion", championText: str(i.afterText), profitPerUnit: num(i.trialProfitPerUnit), nextChallengeAtMs: next };
    return { action: "rest", nextChallengeAtMs: next };
  }
  const champText = str(i.championText) ? i.championText : i.beforeText;
  if (losing) return restore(champText);
  const trial = num(i.trialProfitPerUnit);
  const champ = num(i.championProfitPerUnit);
  // Fail toward the champion when the challenger's profit is unknown.
  const lower = trial === null || (champ !== null && trial < champ);
  if (lower) return restore(champText);
  if (i.verdict === "keep") return { action: "champion", championText: str(i.afterText), profitPerUnit: trial, nextChallengeAtMs: next };
  return { action: "rest", nextChallengeAtMs: next };
}

// ---------------------------------------------------------------------------
// Retry, idempotency, health
// ---------------------------------------------------------------------------

/** Retry 429/5xx/network (status 0) up to 2 more times. attempt is 0-based retries already done. */
export function retryDelayMs(status: number, attempt: number): number | null {
  const retryable = status === 0 || status === 429 || (status >= 500 && status <= 599);
  if (!retryable || attempt < 0 || attempt >= MAX_RETRIES) return null;
  return RETRY_BACKOFF_MS[attempt] ?? null;
}

/** The same SKU, lever and fingerprint is never written twice. */
export function writeDedupeKey(sku: string, lever: TextLever, fp: string): string {
  return "listing-text:" + str(sku) + ":" + lever + ":" + fp;
}

export function easternDate(nowMs: number): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(nowMs));
}

export function healthDedupeKey(nowMs: number): string {
  return HEALTH_FAIL_PREFIX + ":" + easternDate(nowMs);
}

/** One health note when the run failed, a read-back failed, or 3+ model/validation failures in one run. */
export function shouldRaiseHealth(s: { runFailed?: boolean; readbackFailed?: boolean; draftFailures?: number }): boolean {
  return !!s.runFailed || !!s.readbackFailed || (s.draftFailures ?? 0) >= HEALTH_DRAFT_FAIL_THRESHOLD;
}

/** 4:00 AM ET guard for the 0 8,9 * * * cron. */
export function isEasternHour(nowMs: number, hour: number = 4): boolean {
  const h = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", hourCycle: "h23" }).format(new Date(nowMs)));
  return h === hour;
}
