/**
 * KK Brain plan 51 -- listing photo optimizer, pure rules (brain/51-listing-photo-optimizer phase 3).
 *
 * Pure module: no Deno, no node: imports, no URL imports, no network, no eBay calls,
 * no image generator. Real item photos only: reorder, crop or brighten (plus resize and
 * JPEG encode). Covers: channel flags (fail closed), eBay eligibility, frozen-coin
 * exclusion, site-only and Amazon skip, one change per run, allowed edits only,
 * provenance check, candidate reject rules, fingerprints, champion and lost rules,
 * restore guard, nightly cap and ranking, health key.
 *
 * Plan 62 (brain/62-photo-impact-hero-first phase 2): pick rank by low CTR (impression
 * floor), thin gallery, plan 61 photo cause, then score; edit order reorder -> crop ->
 * brighten -> one append of an unused real photo when thin; brighten-only keep or
 * inconclusive does not start the 14-day champion rest.
 *
 * Plan 67 (brain/67-data-based-experiment-stops phase 4, old 8): brighten-only, secondary-photo
 * reorder, and unused-real append are retired as experiments (locks "Small photo tweaks" and
 * "Photo coverage"). chooseEdit now proposes only the main-image swap (photo 2 to main) and the
 * safe border crop. Validation, fingerprints and the append write path stay so the photo coverage
 * plan (68) can reuse them for a direct coverage fix.
 */

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

export const SAFE_ACT_MODE = "image_auto";
export const PULSE_MODE = "listing_photo_optimize";
export const EXPERIMENT_LEVER = "image";
export const DAY_MS = 24 * 60 * 60 * 1000;
export const REST_DAYS = 14;
export const MAX_WRITES_PER_NIGHT = 3;
export const HEALTH_FAIL_PREFIX = "listing-photo-optimize-fail";
export const PROVENANCE_REAL = "real_item_photo";
export const OUTPUT_FORMAT = "jpeg"; // JPEG fix 2026-12-14: ImageScript cannot encode WebP; eBay accepts JPEG

export const FLAG_KEYS = {
  ebay: "image_optimize_ebay",
  site: "image_optimize_site",
  amazon: "image_optimize_amazon",
  siteFromEbay: "image_sync_site_from_ebay",
} as const;

/** Frozen coins: never touched. Matched by exact SKU and by SKU family prefix (fail closed). */
export const FROZEN_COIN_SKUS: readonly string[] = ["KK-0025", "KK-0034", "KK-0034B", "KK-0054"];
const FROZEN_COIN_PREFIXES: readonly string[] = ["KK-0025", "KK-0034", "KK-0054"];

export const PRIMARY_EDITS = ["reorder", "crop", "brighten", "append"] as const;
/** Plan 67: edits chooseEdit may still propose as experiments. Brighten and append are retired. */
export const PROPOSED_EXPERIMENT_EDITS: readonly string[] = ["reorder", "crop"];
export const RETIRED_EXPERIMENT_EDITS: readonly string[] = ["brighten", "append"];
export type PrimaryEdit = (typeof PRIMARY_EDITS)[number];
export const ALLOWED_OPS: readonly string[] = ["reorder", "crop", "brighten", "append", "resize", "jpeg_encode"];
export const FORBIDDEN_OPS: readonly string[] = [
  "generate", "generation", "inpaint", "outpaint", "background_replace", "background_remove",
  "recolor", "add_object", "remove_object", "text", "logo", "watermark", "upscale_ai", "redraw", "edit_content",
];

export const CROP_MIN_KEEP = 0.6;   // crop keeps at least 60% of width and height
export const BRIGHTEN_MIN = 0.85;   // exposure factor bounds
export const BRIGHTEN_MAX = 1.35;
export const RESIZE_MAX_PX = 2400;

/** Plan 62: live photo count below this is a thin gallery (append one unused real). */
export const THIN_BAR = 4;
/** Plan 62: CTR counts only with at least this many impressions in the 30d traffic window. */
export const IMPRESSION_FLOOR = 100;

const GENERATOR_HINTS = /dall-?e|oaidalle|openai|midjourney|stability|replicate\.|leonardo\.ai|ideogram|firefly|\/generated\/|\/ai-gen|grok-image|imagine/i;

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
function urlList(v: unknown): string[] {
  return Array.isArray(v) ? v.map(str).filter(Boolean) : [];
}

// ---------------------------------------------------------------------------
// Flags (missing = off, fail closed)
// ---------------------------------------------------------------------------

export type ChannelFlags = { ebay: boolean; site: boolean; amazon: boolean; siteFromEbay: boolean };

/** Reads act_type_enabled style maps. Only literal true (or "true") turns a flag on. */
export function readFlags(actTypeEnabled: unknown): ChannelFlags {
  const m = (actTypeEnabled && typeof actTypeEnabled === "object") ? actTypeEnabled as Record<string, unknown> : {};
  const on = (k: string) => m[k] === true || m[k] === "true";
  return { ebay: on(FLAG_KEYS.ebay), site: on(FLAG_KEYS.site), amazon: on(FLAG_KEYS.amazon), siteFromEbay: on(FLAG_KEYS.siteFromEbay) };
}

// ---------------------------------------------------------------------------
// Frozen coins, channel skip
// ---------------------------------------------------------------------------

export function normSku(v: unknown): string {
  return str(v).toUpperCase().replace(/\s+/g, "");
}

/** True when SKU or listing id is frozen. Empty SKU with no listing match fails closed (frozen). */
export function isFrozenCoin(sku: unknown, ebayItemId?: unknown, frozenItemIds: readonly string[] = []): boolean {
  const s = normSku(sku);
  const id = str(ebayItemId);
  if (id && frozenItemIds.map(str).includes(id)) return true;
  if (!s) return true;
  if (FROZEN_COIN_SKUS.includes(s)) return true;
  return FROZEN_COIN_PREFIXES.some((p) => s === p || s.startsWith(p + "-") || s.startsWith(p + "B"));
}

/** Channel gate: eBay needs flag; site-only optimize off unless site flag; Amazon off unless flag. */
export function channelAllowed(channel: string, flags: ChannelFlags): Result {
  if (channel === "ebay") return flags.ebay ? { ok: true } : { ok: false, reason: "flag_off_ebay" };
  if (channel === "site") return flags.site ? { ok: true } : { ok: false, reason: "site_only_skip" };
  if (channel === "amazon") return flags.amazon ? { ok: true } : { ok: false, reason: "amazon_skip" };
  return { ok: false, reason: "unknown_channel" };
}

// ---------------------------------------------------------------------------
// eBay eligibility
// ---------------------------------------------------------------------------

export type ListingRow = {
  sku?: unknown; ebay_sku?: unknown; ebay_item_id?: unknown; ebay_status?: unknown;
  ebay_do_not_list?: unknown; ebay_item_group_key?: unknown; is_backorder?: unknown;
  is_hack_order?: unknown; fulfillment_type?: unknown; sellable_qty?: unknown;
  open_experiment?: unknown; photo_urls?: unknown;
};

export function isBackorderOrHack(row: ListingRow): boolean {
  if (row.is_backorder === true || row.is_hack_order === true) return true;
  const f = str(row.fulfillment_type).toLowerCase().replace(/[\s_]+/g, "-");
  return f === "backorder" || f === "hack-order" || f === "hackorder";
}

export function ebayEligible(row: ListingRow, flags: ChannelFlags, frozenItemIds: readonly string[] = []): Result {
  if (!flags.ebay) return { ok: false, reason: "flag_off_ebay" };
  if (str(row.ebay_status).toLowerCase() !== "active") return { ok: false, reason: "not_active" };
  if (!str(row.ebay_sku) && !str(row.sku)) return { ok: false, reason: "no_ebay_sku" };
  if (isFrozenCoin(str(row.sku) || str(row.ebay_sku), row.ebay_item_id, frozenItemIds) || (str(row.ebay_sku) && isFrozenCoin(row.ebay_sku))) return { ok: false, reason: "frozen_coin" };
  if (row.ebay_do_not_list !== false) return { ok: false, reason: "do_not_list" };
  if (isBackorderOrHack(row)) return { ok: false, reason: "backorder_site_only" };
  const q = num(row.sellable_qty);
  if (q === null || q <= 0) return { ok: false, reason: "no_stock" };
  if (row.open_experiment === true) return { ok: false, reason: "open_experiment" };
  if (urlList(row.photo_urls).length < 1) return { ok: false, reason: "no_photos" };
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Fingerprints
// ---------------------------------------------------------------------------

function hash(s: string): string {
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
    h2 = Math.imul(h2 + c, 2246822519) >>> 0;
  }
  return h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0");
}

export function normUrl(u: unknown): string {
  return str(u).replace(/[?#].*$/, "").toLowerCase();
}

/** Fingerprint of a photo set (order matters). */
export function setFingerprint(urls: unknown): string {
  return "set:" + hash(urlList(urls).map(normUrl).join("|"));
}

/** Fingerprint of a forward edit: type + source + rounded params. */
export function editFingerprint(edit: EditOp, sourceUrl: unknown): string {
  const p = edit.params ?? {};
  const keys = Object.keys(p).sort();
  const parts = keys.map((k) => {
    const v = (p as Record<string, unknown>)[k];
    return k + "=" + (typeof v === "number" ? v.toFixed(2) : Array.isArray(v) ? v.join(",") : str(v));
  });
  return "edit:" + hash(str(edit.op) + "|" + normUrl(sourceUrl) + "|" + parts.join("&"));
}

// ---------------------------------------------------------------------------
// Edit list validation
// ---------------------------------------------------------------------------

export type EditOp = { op: string; params?: Record<string, unknown> };

function validCrop(p: Record<string, unknown>): boolean {
  const x = num(p.x), y = num(p.y), w = num(p.w), h = num(p.h);
  if (x === null || y === null || w === null || h === null) return false;
  if (x < 0 || y < 0 || w <= 0 || h <= 0 || x + w > 1.0001 || y + h > 1.0001) return false;
  if (w >= 0.9999 && h >= 0.9999) return false; // no-op crop
  return w >= CROP_MIN_KEEP && h >= CROP_MIN_KEEP;
}
function validBrighten(p: Record<string, unknown>): boolean {
  const f = num(p.factor);
  return f !== null && f >= BRIGHTEN_MIN && f <= BRIGHTEN_MAX && Math.abs(f - 1) >= 0.03;
}
function validReorder(p: Record<string, unknown>, count: number): boolean {
  const o = Array.isArray(p.order) ? p.order.map((v) => num(v)) : [];
  if (o.length !== count || count < 2) return false;
  const seen = new Set<number>();
  for (const v of o) { if (v === null || !Number.isInteger(v) || v < 0 || v >= count || seen.has(v)) return false; seen.add(v); }
  return o.some((v, i) => v !== i);
}
function validAppend(p: Record<string, unknown>): boolean {
  return normUrl(p.url) !== "";
}
function validResize(p: Record<string, unknown>): boolean {
  const w = num(p.max_px ?? p.width);
  return w !== null && w > 0 && w <= RESIZE_MAX_PX;
}

/** Exactly one primary edit (reorder, crop or brighten); only allowed ops; params in bounds. */
export function validateEditList(editList: unknown, photoCount: number): Result<{ primary: PrimaryEdit }> {
  if (!Array.isArray(editList) || editList.length === 0) return { ok: false, reason: "edit_list_empty" };
  let primary: PrimaryEdit | null = null;
  for (const raw of editList) {
    const e = (raw && typeof raw === "object") ? raw as EditOp : { op: "" };
    const op = str(e.op).toLowerCase();
    if (FORBIDDEN_OPS.includes(op)) return { ok: false, reason: "forbidden_op:" + op };
    if (!ALLOWED_OPS.includes(op)) return { ok: false, reason: "unknown_op:" + (op || "blank") };
    const p = (e.params && typeof e.params === "object") ? e.params : {};
    if ((PRIMARY_EDITS as readonly string[]).includes(op)) {
      if (primary) return { ok: false, reason: "more_than_one_change" };
      primary = op as PrimaryEdit;
    }
    if (op === "crop" && !validCrop(p)) return { ok: false, reason: "crop_out_of_bounds" };
    if (op === "brighten" && !validBrighten(p)) return { ok: false, reason: "brighten_out_of_bounds" };
    if (op === "reorder" && !validReorder(p, photoCount)) return { ok: false, reason: "reorder_invalid" };
    if (op === "append" && !validAppend(p)) return { ok: false, reason: "append_invalid" };
    if (op === "resize" && !validResize(p)) return { ok: false, reason: "resize_invalid" };
  }
  if (!primary) return { ok: false, reason: "no_primary_edit" };
  return { ok: true, primary };
}

// ---------------------------------------------------------------------------
// Candidate check (provenance + truth check)
// ---------------------------------------------------------------------------

export type TruthCheck = {
  color_changed?: unknown; count_changed?: unknown; size_changed?: unknown; appearance_changed?: unknown;
  logo_detected?: unknown; watermark_detected?: unknown; text_added?: unknown;
};

export type Candidate = {
  provenance?: unknown; source_url?: unknown; edit_list?: unknown; output_format?: unknown;
  output_url?: unknown; after_urls?: unknown; content_hash?: unknown; generated?: unknown;
  truth?: TruthCheck | null;
};

export type LiveSet = { urls: unknown; real_photo_pool?: unknown; live_hashes?: unknown };

/** Rejects anything not derived from a real photo of this item or that fails the truth check. */
export function checkCandidate(c: Candidate, live: LiveSet): Result<{ primary: PrimaryEdit }> {
  if (c.generated === true) return { ok: false, reason: "generated_content" };
  if (str(c.provenance) !== PROVENANCE_REAL) return { ok: false, reason: "provenance_not_real" };
  const src = normUrl(c.source_url);
  if (!src) return { ok: false, reason: "provenance_missing_source" };
  if (GENERATOR_HINTS.test(src) || GENERATOR_HINTS.test(str(c.output_url))) return { ok: false, reason: "generator_source" };
  const liveUrls = urlList(live.urls);
  const pool = new Set([...liveUrls, ...urlList(live.real_photo_pool)].map(normUrl));
  if (!pool.has(src)) return { ok: false, reason: "source_not_item_photo" };
  const v = validateEditList(c.edit_list, liveUrls.length);
  if (!v.ok) return v;
  if (v.primary === "append") {
    // Plan 62: the appended photo must come from the real pool and not already be live.
    if (liveUrls.map(normUrl).includes(src)) return { ok: false, reason: "append_already_live" };
    if (!urlList(live.real_photo_pool).map(normUrl).includes(src)) return { ok: false, reason: "append_not_in_pool" };
    const ap = (c.edit_list as EditOp[]).find((e) => e && str(e.op).toLowerCase() === "append");
    if (normUrl(ap?.params?.url) !== src) return { ok: false, reason: "append_source_mismatch" };
  }
  const t = c.truth;
  if (!t || typeof t !== "object") return { ok: false, reason: "truth_check_missing" };
  if (t.color_changed !== false) return { ok: false, reason: "color_changed" };
  if (t.count_changed !== false) return { ok: false, reason: "count_changed" };
  if (t.size_changed !== false) return { ok: false, reason: "size_changed" };
  if (t.appearance_changed !== false) return { ok: false, reason: "appearance_changed" };
  if (t.logo_detected === true || t.watermark_detected === true || t.text_added === true) return { ok: false, reason: "logo_or_watermark" };
  if (v.primary !== "reorder" && v.primary !== "append") {
    if (str(c.output_format).toLowerCase() !== OUTPUT_FORMAT) return { ok: false, reason: "not_jpeg" };
    const out = normUrl(c.output_url);
    if (!out || !/\.jpe?g$/.test(out)) return { ok: false, reason: "not_jpeg" };
    if (liveUrls.map(normUrl).includes(out)) return { ok: false, reason: "repeats_live_photo" };
    const h = str(c.content_hash);
    if (h && urlList(live.live_hashes).includes(h)) return { ok: false, reason: "repeats_live_photo" };
  }
  const after = urlList(c.after_urls);
  if (after.length && setFingerprint(after) === setFingerprint(liveUrls)) return { ok: false, reason: "repeats_live_set" };
  return { ok: true, primary: v.primary };
}

// ---------------------------------------------------------------------------
// One change: choose the edit
// ---------------------------------------------------------------------------

/** Reorder helper: order[i] = index of the old photo now at position i. */
export function applyReorder(urls: unknown, order: number[]): string[] {
  const u = urlList(urls);
  return order.map((i) => u[i]);
}

/** Plan 67: a reorder is a main-image swap only when a different photo moves into position 1. */
export function isMainImageSwap(order: unknown): boolean {
  if (!Array.isArray(order) || order.length < 2) return false;
  const first = num(order[0]);
  return first !== null && first !== 0;
}

export type ChooseEditOpts = { unusedReals?: unknown; triedFingerprints?: readonly string[]; thinBar?: number };

/**
 * Plan the single change for this run. Plan 67 order: (1) main-image swap, promote photo 2
 * to main when there are 2+ live photos, (2) safe border crop of main.
 * Retired as experiments (plan 67): brighten-only, secondary-photo reorder (a reorder that
 * leaves the main photo in place), and unused-real append. opts.unusedReals / thinBar are
 * accepted for callers but no longer produce a candidate; the append validation and write
 * path stay for the photo coverage plan.
 * Skips any edit whose fingerprint was lost or already tried.
 */
export function chooseEdit(urls: unknown, lostFingerprints: readonly string[] = [], opts: ChooseEditOpts = {}): { edit: EditOp; source_url: string; fingerprint: string } | null {
  const u = urlList(urls);
  if (!u.length) return null;
  const lost = new Set([...lostFingerprints, ...(opts.triedFingerprints ?? [])]);
  const options: { edit: EditOp; source_url: string }[] = [];
  if (u.length >= 2) {
    const order = u.map((_, i) => i);
    order[0] = 1; order[1] = 0;
    options.push({ edit: { op: "reorder", params: { order } }, source_url: u[1] });
  }
  options.push({ edit: { op: "crop", params: { x: 0.05, y: 0.05, w: 0.9, h: 0.9 } }, source_url: u[0] });
  for (const o of options) {
    if (!PROPOSED_EXPERIMENT_EDITS.includes(str(o.edit.op).toLowerCase())) continue; // plan 67: retired edits
    if (str(o.edit.op).toLowerCase() === "reorder" && !isMainImageSwap(o.edit.params?.order)) continue; // plan 67: no secondary reorder
    const fp = editFingerprint(o.edit, o.source_url);
    if (!lost.has(fp)) return { ...o, fingerprint: fp };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Restore, champion and lost rules
// ---------------------------------------------------------------------------

/** Restore only when live URLs still equal after_urls (nobody edited elsewhere). */
export function canRestore(liveUrls: unknown, afterUrls: unknown, beforeUrls: unknown): Result {
  if (urlList(beforeUrls).length < 1) return { ok: false, reason: "no_before_urls" };
  if (setFingerprint(liveUrls) !== setFingerprint(afterUrls)) return { ok: false, reason: "edited_elsewhere" };
  return { ok: true };
}

export type JudgeOutcome = "keep" | "revert" | "inconclusive" | "early_harm" | "cancelled";

export type ChampionAction = {
  action: "crown" | "rest" | "restore_champion" | "restore_before" | "none";
  restore_urls: string[] | null;
  lost_fingerprint: string | null;
  next_challenge_at: number | null;
  champion_outcome: "keep" | "inconclusive" | null;
};

/**
 * Plan 62: when a kept or inconclusive trial may be challenged again. Brighten-only
 * trials stay challengable once the window ends; reorder, crop and append rest 14 days.
 */
export function restUntil(primary: unknown, windowEndMs: number): number {
  return str(primary).toLowerCase() === "brighten" ? windowEndMs : windowEndMs + REST_DAYS * DAY_MS;
}

/**
 * After plan 45 judges a trial. keep: crown challenger, rest window + 14 days
 * (plan 62: brighten-only keep or inconclusive leaves it challengable at window end).
 * inconclusive: keep live set, rest. revert/early_harm: restore champion (challenger)
 * or before set (initial) and record a lost fingerprint.
 */
export function championDecision(input: {
  outcome: JudgeOutcome; role: "initial" | "challenger"; fingerprint: string;
  beforeUrls: unknown; championUrls?: unknown; windowEndMs: number; primary?: unknown;
}): ChampionAction {
  const rest = input.windowEndMs + REST_DAYS * DAY_MS;
  const keepRest = restUntil(input.primary, input.windowEndMs);
  if (input.outcome === "keep") return { action: "crown", restore_urls: null, lost_fingerprint: null, next_challenge_at: keepRest, champion_outcome: "keep" };
  if (input.outcome === "inconclusive") return { action: "rest", restore_urls: null, lost_fingerprint: null, next_challenge_at: keepRest, champion_outcome: "inconclusive" };
  if (input.outcome === "revert" || input.outcome === "early_harm") {
    const champ = urlList(input.championUrls);
    if (input.role === "challenger" && champ.length) {
      return { action: "restore_champion", restore_urls: champ, lost_fingerprint: input.fingerprint, next_challenge_at: rest, champion_outcome: null };
    }
    return { action: "restore_before", restore_urls: urlList(input.beforeUrls), lost_fingerprint: input.fingerprint, next_challenge_at: rest, champion_outcome: null };
  }
  return { action: "none", restore_urls: null, lost_fingerprint: null, next_challenge_at: null, champion_outcome: null };
}

/** A champion may be challenged only after next_challenge_at; a lost fingerprint is never retried. */
export function canChallenge(champion: { next_challenge_at?: unknown } | null, nowMs: number): boolean {
  if (!champion) return true;
  const t = ms(champion.next_challenge_at);
  return t !== null && nowMs >= t;
}
export function isLost(fingerprint: string, lostFingerprints: readonly string[]): boolean {
  return lostFingerprints.includes(fingerprint);
}

// ---------------------------------------------------------------------------
// Site copy
// ---------------------------------------------------------------------------

/** Copy an eBay kept/applied/restored set onto the site only when the sync flag is on and the product is site-active. */
export function siteCopyAllowed(flags: ChannelFlags, product: { site_active?: unknown; sku?: unknown }): Result {
  if (!flags.siteFromEbay) return { ok: false, reason: "site_sync_off" };
  if (isFrozenCoin(product.sku)) return { ok: false, reason: "frozen_coin" };
  if (product.site_active !== true) return { ok: false, reason: "not_site_active" };
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Cap and ranking
// ---------------------------------------------------------------------------

export type RankRow = {
  sku?: unknown; ebay_score?: unknown; trailing_profit_per_unit?: unknown;
  impressions?: unknown; views?: unknown; live_photo_count?: unknown; photo_cause?: unknown;
};

/** Plan 62: CTR (views / impressions) when impressions reach the floor, else null (unmeasured, not zero). */
export function ctrOf(row: RankRow, floor: number = IMPRESSION_FLOOR): number | null {
  const imp = num(row.impressions);
  if (imp === null || imp < Math.max(1, floor)) return null;
  const v = Math.max(0, num(row.views) ?? 0);
  return v / imp;
}

/**
 * Plan 62 rank: measured CTR rows first (lowest CTR), unmeasured after; then fewest live
 * photos; then plan 61 photo cause; then lowest eBay score, lowest trailing settled
 * profit per unit, SKU. Nulls last. Rows without traffic fields fall back to plan 51 order.
 */
export function rankAndCap<T extends RankRow>(rows: T[], cap: number = MAX_WRITES_PER_NIGHT, opts: { impressionFloor?: number } = {}): T[] {
  const n = (v: unknown) => { const x = num(v); return x === null ? Number.POSITIVE_INFINITY : x; };
  const c = Math.max(0, Math.min(100, Math.floor(num(cap) ?? MAX_WRITES_PER_NIGHT)));
  const floor = num(opts.impressionFloor) ?? IMPRESSION_FLOOR;
  const ctr = (r: T) => { const x = ctrOf(r, floor); return x === null ? Number.POSITIVE_INFINITY : x; };
  const cause = (r: T) => (r.photo_cause === true ? 0 : 1);
  return [...rows].sort((a, b) =>
    ctr(a) - ctr(b) ||
    n(a.live_photo_count) - n(b.live_photo_count) ||
    cause(a) - cause(b) ||
    n(a.ebay_score) - n(b.ebay_score) ||
    n(a.trailing_profit_per_unit) - n(b.trailing_profit_per_unit) ||
    normSku(a.sku).localeCompare(normSku(b.sku))
  ).slice(0, c);
}

// ---------------------------------------------------------------------------
// Health
// ---------------------------------------------------------------------------

export function healthDedupeKey(easternDate: string): string {
  return HEALTH_FAIL_PREFIX + ":" + str(easternDate);
}

// ---------------------------------------------------------------------------
// Crop guard (2026-12-14): crops only trim near-uniform border / background.
// ---------------------------------------------------------------------------

export const CROP_BG_TOLERANCE = 28;      // max per-channel distance from the border colour to count as background
export const CROP_BG_UNIFORM_MIN = 0.9;   // share of border-band pixels that must match the border colour
export const CROP_MARGIN = 0.03;         // safety margin kept around the content box (share of the side)
export const CROP_MIN_TRIM = 0.02;       // skip when the safe crop would trim less than 2% in total

export type SafeCrop = { ok: true; crop: { x: number; y: number; w: number; h: number }; content: { left: number; top: number; right: number; bottom: number } }
  | { ok: false; reason: string };

/**
 * Content bounding box on RGBA pixels, background = median colour of the outer border band.
 * Returns a crop that only removes background outside the content box plus margin, or a skip reason:
 * background_not_uniform, subject_touches_edge, no_border_to_trim, crop_out_of_bounds.
 */
export function safeBorderCrop(rgba: ArrayLike<number>, width: number, height: number): SafeCrop {
  if (!(width > 0 && height > 0) || rgba.length < width * height * 4) return { ok: false, reason: "image_unreadable" };
  const band = Math.max(2, Math.round(Math.min(width, height) * 0.01));
  const rs: number[] = [], gs: number[] = [], bs: number[] = [];
  const border: number[] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (x < band || y < band || x >= width - band || y >= height - band) {
        const i = (y * width + x) * 4;
        border.push(i); rs.push(rgba[i]); gs.push(rgba[i + 1]); bs.push(rgba[i + 2]);
      }
    }
  }
  const med = (a: number[]) => { const s = a.slice().sort((p, q) => p - q); return s[Math.floor(s.length / 2)]; };
  const bg = [med(rs), med(gs), med(bs)];
  const isBg = (i: number) => rgba[i + 3] < 16 || (Math.abs(rgba[i] - bg[0]) <= CROP_BG_TOLERANCE && Math.abs(rgba[i + 1] - bg[1]) <= CROP_BG_TOLERANCE && Math.abs(rgba[i + 2] - bg[2]) <= CROP_BG_TOLERANCE);
  const uniform = border.filter(isBg).length / Math.max(1, border.length);
  if (uniform < CROP_BG_UNIFORM_MIN) return { ok: false, reason: "background_not_uniform" };
  let left = width, top = height, right = -1, bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!isBg((y * width + x) * 4)) {
        if (x < left) left = x;
        if (x > right) right = x;
        if (y < top) top = y;
        if (y > bottom) bottom = y;
      }
    }
  }
  if (right < 0) return { ok: false, reason: "no_content_found" };
  const mx = Math.ceil(width * CROP_MARGIN), my = Math.ceil(height * CROP_MARGIN);
  // Content (plus margin) reaching an edge means the subject touches that edge: never cut there.
  const x0 = Math.max(0, left - mx), y0 = Math.max(0, top - my);
  const x1 = Math.min(width, right + 1 + mx), y1 = Math.min(height, bottom + 1 + my);
  if (left - mx <= 0 || top - my <= 0 || right + 1 + mx >= width || bottom + 1 + my >= height) return { ok: false, reason: "subject_touches_edge" };
  const trimmed = (x0 + (width - x1)) / width + (y0 + (height - y1)) / height;
  if (trimmed < CROP_MIN_TRIM) return { ok: false, reason: "no_border_to_trim" };
  const r4 = (v: number) => Math.round(v * 10000) / 10000;
  const crop = { x: r4(x0 / width), y: r4(y0 / height), w: r4((x1 - x0) / width), h: r4((y1 - y0) / height) };
  // No 60% keep floor here: the crop always keeps the whole content box plus margin, however large the border.
  return { ok: true, crop, content: { left, top, right, bottom } };
}

/** True when a crop box (fractions) stays outside the content box plus margin. */
export function cropKeepsContent(crop: { x: number; y: number; w: number; h: number }, content: { left: number; top: number; right: number; bottom: number }, width: number, height: number): boolean {
  const mx = Math.ceil(width * CROP_MARGIN), my = Math.ceil(height * CROP_MARGIN);
  const cx0 = crop.x * width, cy0 = crop.y * height, cx1 = (crop.x + crop.w) * width, cy1 = (crop.y + crop.h) * height;
  return cx0 <= content.left - mx + 1 && cy0 <= content.top - my + 1 && cx1 >= content.right + 1 + mx - 1 && cy1 >= content.bottom + 1 + my - 1;
}
