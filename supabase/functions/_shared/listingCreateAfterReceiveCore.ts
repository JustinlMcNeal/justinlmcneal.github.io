/**
 * KK Brain plan 52 -- listing create after receive: pure core (phase 3).
 * No imports at all (no Deno, URL, network or node:). Used by brain-safe-act listing_create_auto (phase 4: go-live,
 * package weight),
 * brain-ebay-pulse listing_create_after_receive (phase 5) and scripts/brain/52-listing-create-after-receive-selftest.mjs.
 * Never calls eBay. Plan 28 (brainListingCreateDraft.ts) still builds the draft, aspects and group plan.
 */

export type QueueStatus = "pending" | "processing" | "published" | "held" | "skipped" | "dead";
export const QUEUE_STATUSES: readonly QueueStatus[] = ["pending", "processing", "published", "held", "skipped", "dead"];
export const OPEN_QUEUE_STATUSES: readonly QueueStatus[] = ["pending", "processing"];

/** Hold reasons in README "Gate (pre-publish)" order; the first failing one is reported. */
export const HOLD_REASON_ORDER = [
  "product_not_ready",
  "missing_landed_cost",
  "do_not_list",
  "backorder",
  "ip_risk",
  "no_category",
  "missing_specifics",
  "floor_refused",
  "no_stock",
  "variation_manual",
] as const;
export type HoldReason = (typeof HOLD_REASON_ORDER)[number];

export const LISTING_CREATE_AUTO_ACT = "listing_create_auto";
export const LISTING_CREATE_THEME = "listing_create";
export const RETRY_BACKOFF_SECONDS: readonly number[] = [30, 60, 120, 300, 600];
export const MAX_ATTEMPTS = 5;
export const HELD_RETRY_MS = 24 * 60 * 60 * 1000;
export const STALE_PROCESSING_MS = 30 * 60 * 1000;
export const WORKER_CLAIM_LIMIT = 5;
export const GROUP_MIN_STOCKED_VARIANTS = 2;
export const HOLD_BELL_PREFIX = "listing-create-hold";
export const HEALTH_FAIL_PREFIX = "listing-create-after-receive-fail";

function str(v: unknown): string {
  return v === null || v === undefined ? "" : String(v).trim();
}
function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

// ---------------------------------------------------------------------------
// Real photos only: never staged, generated or placeholder images.
// ---------------------------------------------------------------------------

const NOT_REAL_PHOTO = /(staged|generated|ai[-_]?gen|ai[-_]?image|genai|mockup|mock-up|placeholder|dall-?e|midjourney|stable[-_]?diffusion|grok[-_]?image|lifestyle[-_]?gen|synthetic)/i;

export function isRealPhotoUrl(url: unknown): boolean {
  const u = str(url);
  if (!/^https:\/\/\S+$/i.test(u)) return false;
  return !NOT_REAL_PHOTO.test(u);
}

/** Keeps order, drops non-real and duplicate URLs. */
export function filterRealPhotos(urls: readonly unknown[] | null | undefined): string[] {
  const out: string[] = [];
  for (const u of Array.isArray(urls) ? urls : []) {
    const s = str(u);
    if (isRealPhotoUrl(s) && !out.includes(s)) out.push(s);
  }
  return out;
}

// ---------------------------------------------------------------------------
// IP-risk name matcher (eBay VeRO and policy). Hold, never list.
// ---------------------------------------------------------------------------

function normName(name: unknown): string {
  return str(name).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9.&' -]+/g, " ").replace(/\s+/g, " ").trim();
}

const LICENSED: Array<[string, RegExp]> = [
  ["labubu", /\blabubu\b/], ["pokemon", /\bpokemon\b|\bpikachu\b/], ["disney", /\bdisney\b|\bmickey\b|\bminnie mouse\b/],
  ["sanrio", /\bsanrio\b|\bkuromi\b|\bmy melody\b|\bcinnamoroll\b|\bpompompurin\b/], ["hello kitty", /\bhello kitty\b/],
  ["marvel", /\bmarvel\b|\bavengers?\b|\bspider-? ?man\b/], ["demon slayer", /\bdemon slayer\b|\bkimetsu\b/],
  ["naruto", /\bnaruto\b/], ["jujutsu", /\bjujutsu\b/], ["one piece", /\bone piece\b/], ["dragon ball", /\bdragon ?ball\b/],
  ["ghibli", /\bghibli\b|\btotoro\b/],
];
const CAR_BRANDS = /\b(bmw|mercedes(-benz)?|audi|porsche|ferrari|lamborghini|tesla|toyota|honda|ford|chevrolet|chevy|nissan|jeep|dodge|subaru|volkswagen|vw|lexus|maserati|bugatti|mclaren|bentley|rolls-? ?royce|jaguar|land rover|mazda|hyundai|kia|cadillac|amg)\b/;
const APPLE = /\bgenuine apple\b|\bapple logo\b|\biphone logo\b|\bapple (brand|original|oem)\b/;
const COIN = /\bcoins?\b|\bmedallions?\b/;
const MILITARY = /\b(military|army|navy|usmc|marines?|marine corps|air force|coast guard|challenge|veterans?|special forces|seal team)\b/;
const REPLICA = /\b(replica|reproduction|copy|tribute)\b/;
const US_COIN = /\b(us|u\.s\.|usa|american|morgan|peace dollar|walking liberty|double eagle|silver dollar|half dollar|indian head|buffalo nickel|silver eagle)\b/;

export interface IpRiskResult { risk: boolean; term: string | null; }

export function matchIpRisk(name: unknown): IpRiskResult {
  const n = normName(name);
  if (!n) return { risk: false, term: null };
  for (const [term, re] of LICENSED) if (re.test(n)) return { risk: true, term };
  if (APPLE.test(n)) return { risk: true, term: "apple" };
  const car = CAR_BRANDS.exec(n);
  if (car) return { risk: true, term: "car_brand:" + car[1] };
  if (COIN.test(n) && MILITARY.test(n)) return { risk: true, term: "military_coin" };
  if (COIN.test(n) && REPLICA.test(n) && US_COIN.test(n)) return { risk: true, term: "replica_us_coin" };
  return { risk: false, term: null };
}

// ---------------------------------------------------------------------------
// Existing-listing ladder. Never create a second listing.
// ---------------------------------------------------------------------------

export type ListingAction =
  | { action: "create" }
  | { action: "resume_publish" }
  | { action: "skip"; reason: "active_qty_sync" | "ended_relist" }
  | { action: "hold"; reason: "draft_not_resumable" | "unknown_listing_status" };

export function existingListingAction(ebayStatus: unknown, opts?: { hasResumableConfirmAct?: boolean }): ListingAction {
  const s = str(ebayStatus).toLowerCase();
  if (s === "" || s === "not_listed") return { action: "create" };
  if (s === "active") return { action: "skip", reason: "active_qty_sync" };
  if (s === "ended") return { action: "skip", reason: "ended_relist" };
  if (s === "draft") return opts?.hasResumableConfirmAct ? { action: "resume_publish" } : { action: "hold", reason: "draft_not_resumable" };
  return { action: "hold", reason: "unknown_listing_status" };
}

// ---------------------------------------------------------------------------
// Category choice: product id, then most used among our active listings with the same internal category,
// then the ebay-taxonomy suggest_category top hit. Never invented.
// ---------------------------------------------------------------------------

export interface PeerCategoryRow { ebay_category_id?: string | number | null; count?: number | string | null; }
export interface CategoryChoice { categoryId: string; source: "product" | "peer" | "taxonomy"; }

export function chooseCategory(input: {
  productCategoryId?: string | number | null;
  peers?: PeerCategoryRow[] | null;
  suggestions?: Array<{ categoryId?: string | number | null } | string | number> | null;
}): CategoryChoice | null {
  const own = str(input.productCategoryId);
  if (own) return { categoryId: own, source: "product" };
  const tally = new Map<string, number>();
  for (const p of Array.isArray(input.peers) ? input.peers : []) {
    const id = str(p?.ebay_category_id);
    const c = num(p?.count) ?? 1;
    if (id && c > 0) tally.set(id, (tally.get(id) || 0) + c);
  }
  if (tally.size) {
    const best = [...tally.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0];
    return { categoryId: best[0], source: "peer" };
  }
  const first = (Array.isArray(input.suggestions) ? input.suggestions : [])[0];
  const sid = typeof first === "object" && first !== null ? str(first.categoryId) : str(first);
  return sid ? { categoryId: sid, source: "taxonomy" } : null;
}

// ---------------------------------------------------------------------------
// Required item specifics: every required aspect must have a product-derived value.
// ---------------------------------------------------------------------------

export interface AspectRequirement { name?: string | null; required?: boolean | null; }

export function checkRequiredAspects(
  aspects: Record<string, unknown> | null | undefined,
  requirements: Array<AspectRequirement | string> | null | undefined,
): { ok: boolean; missing: string[] } {
  const have = new Map<string, boolean>();
  for (const [k, v] of Object.entries(aspects || {})) {
    const vals = Array.isArray(v) ? v : [v];
    have.set(k.trim().toLowerCase(), vals.some((x) => str(x) !== ""));
  }
  const missing: string[] = [];
  for (const r of Array.isArray(requirements) ? requirements : []) {
    const name = typeof r === "string" ? str(r) : str(r?.name);
    const req = typeof r === "string" ? true : r?.required !== false;
    if (!name || !req) continue;
    if (!have.get(name.toLowerCase()) && !missing.includes(name)) missing.push(name);
  }
  return { ok: missing.length === 0, missing };
}

// ---------------------------------------------------------------------------
// Listing shape: Color group (2+ stocked variants), single, or hold.
// SKU suffix mirrors plan 28 groupVariantSku (code + "-" + first 6 alnum of the value, upper case).
// ---------------------------------------------------------------------------

export interface ShapeVariant { id?: string | null; option_name?: string | null; option_value?: string | null; is_active?: boolean | null; qty?: number | string | null; }
export type ListingShape =
  | { shape: "single"; variantId: string | null; qty: number }
  | { shape: "group"; variantIds: string[]; qty: number }
  | { shape: "hold"; reason: "no_stock" | "variation_manual"; detail: string };

export function variantSkuSuffix(value: unknown): string {
  return str(value).toUpperCase().replace(/[^A-Z0-9]/g, "").substring(0, 6);
}

export function planListingShape(variants: ShapeVariant[] | null | undefined, productQty?: number | string | null): ListingShape {
  const active = (Array.isArray(variants) ? variants : []).filter((v) => v && v.is_active !== false);
  if (!active.length) {
    const q = Math.max(0, Math.trunc(num(productQty) ?? 0));
    return q > 0 ? { shape: "single", variantId: null, qty: q } : { shape: "hold", reason: "no_stock", detail: "product_qty_0" };
  }
  const stocked = active.filter((v) => Math.trunc(num(v.qty) ?? 0) > 0);
  if (!stocked.length) return { shape: "hold", reason: "no_stock", detail: "no_stocked_variant" };
  const total = stocked.reduce((s, v) => s + Math.trunc(num(v.qty) ?? 0), 0);
  if (stocked.length === 1) return { shape: "single", variantId: str(stocked[0].id) || null, qty: total };
  const names = new Set(stocked.map((v) => str(v.option_name).toLowerCase() || "color"));
  if (names.size > 1) return { shape: "hold", reason: "variation_manual", detail: "mixed_option_names" };
  const seen = new Set<string>();
  for (const v of stocked) {
    const sfx = variantSkuSuffix(v.option_value);
    if (!sfx) return { shape: "hold", reason: "variation_manual", detail: "missing_option_value" };
    if (seen.has(sfx)) return { shape: "hold", reason: "variation_manual", detail: "sku_collision" };
    seen.add(sfx);
  }
  return { shape: "group", variantIds: stocked.map((v) => str(v.id)), qty: total };
}

// ---------------------------------------------------------------------------
// Pre-publish gate (README order). Inputs are already-resolved facts; the core never fetches.
// ---------------------------------------------------------------------------

export interface GateInput {
  name?: string | null;
  weight_g?: number | string | null;
  landedCost?: number | string | null;
  photoUrls?: readonly unknown[] | null;
  ebay_do_not_list?: boolean | null;
  is_backorder?: boolean | null;
  category?: CategoryChoice | null;
  aspectsCheck?: { ok: boolean; missing: string[] } | null;
  floorOk?: boolean | null;
  shape?: ListingShape | null;
}

export type GateResult =
  | { ok: true; photos: string[] }
  | { ok: false; reason: HoldReason; detail: string };

export function evaluateGate(g: GateInput): GateResult {
  const photos = filterRealPhotos(g.photoUrls);
  const w = num(g.weight_g);
  // brain/63-activity-choices phase 3: refusals come first, so a do-not-list SKU with a missing cost (KK-0005)
  // refuses do_not_list instead of holding on cost. Listing create callers treat these as refusals, not holds.
  if (g.ebay_do_not_list === true) return { ok: false, reason: "do_not_list", detail: "ebay_do_not_list" };
  if (g.is_backorder === true) return { ok: false, reason: "backorder", detail: "site_only_backorder" };
  const ipFirst = matchIpRisk(g.name);
  if (ipFirst.risk) return { ok: false, reason: "ip_risk", detail: String(ipFirst.term) };
  if (!str(g.name)) return { ok: false, reason: "product_not_ready", detail: "missing_name" };
  if (w === null || w <= 0) return { ok: false, reason: "product_not_ready", detail: "missing_weight" };
  if (!photos.length) return { ok: false, reason: "product_not_ready", detail: "no_real_photo" };
  const cost = num(g.landedCost);
  if (cost === null || cost < 0) return { ok: false, reason: "missing_landed_cost", detail: "landed_cost_unknown" };
  if (g.ebay_do_not_list === true) return { ok: false, reason: "do_not_list", detail: "ebay_do_not_list" };
  if (g.is_backorder === true) return { ok: false, reason: "backorder", detail: "site_only_backorder" };
  const ip = matchIpRisk(g.name);
  if (ip.risk) return { ok: false, reason: "ip_risk", detail: String(ip.term) };
  if (!g.category || !str(g.category.categoryId)) return { ok: false, reason: "no_category", detail: "no_category" };
  if (!g.aspectsCheck || !g.aspectsCheck.ok) {
    return { ok: false, reason: "missing_specifics", detail: (g.aspectsCheck?.missing || ["unknown"]).join(",") };
  }
  if (g.floorOk !== true) return { ok: false, reason: "floor_refused", detail: "price_floor" };
  if (!g.shape) return { ok: false, reason: "no_stock", detail: "shape_unknown" };
  if (g.shape.shape === "hold") return { ok: false, reason: g.shape.reason, detail: g.shape.detail };
  return { ok: true, photos };
}

// ---------------------------------------------------------------------------
// Go-live (README "Go-live"): eligible only when the receiving parcel's inventory_received_at is on or
// after brain_listing_create_config.go_live_at. A null or unreadable go-live, or a null received time, is
// never eligible (skip reason before_go_live). No backfill of products received before go-live.
// ---------------------------------------------------------------------------

export const BEFORE_GO_LIVE = "before_go_live";

function toMs(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const t = Date.parse(String(v));
  return Number.isFinite(t) ? t : null;
}

export function isGoLiveEligible(receivedAt: unknown, goLiveAt: unknown): boolean {
  const r = toMs(receivedAt);
  const g = toMs(goLiveAt);
  return r !== null && g !== null && r >= g;
}

/** Latest received time among the product's receiving parcels (ISO strings or ms); null when none. */
export function latestReceivedAt(values: readonly unknown[] | null | undefined): string | null {
  let best: number | null = null;
  for (const v of Array.isArray(values) ? values : []) {
    const t = toMs(v);
    if (t !== null && (best === null || t > best)) best = t;
  }
  return best === null ? null : new Date(best).toISOString();
}

/** Package weight for eBay (ounces, one decimal) from weight_g. Never guessed: null when weight_g is not > 0. */
export function packageWeightFromGrams(weightG: unknown): { weight: { value: string; unit: "OUNCE" } } | null {
  const w = num(weightG);
  if (w === null || w <= 0) return null;
  const oz = Math.max(0.1, Math.round((w / 28.3495) * 10) / 10);
  return { weight: { value: oz.toFixed(1), unit: "OUNCE" } };
}

// ---------------------------------------------------------------------------
// Retry, held retry and dedupe keys.
// ---------------------------------------------------------------------------

/** attemptCount = attempts made including the one that just failed. */
export function nextRetry(attemptCount: number, nowMs: number): { status: "pending"; delaySeconds: number; availableAtMs: number } | { status: "dead" } {
  const n = Math.max(1, Math.trunc(attemptCount || 0));
  if (n >= MAX_ATTEMPTS) return { status: "dead" };
  const delaySeconds = RETRY_BACKOFF_SECONDS[Math.min(n - 1, RETRY_BACKOFF_SECONDS.length - 1)];
  return { status: "pending", delaySeconds, availableAtMs: nowMs + delaySeconds * 1000 };
}

/** A held row is retried only after 24 hours AND when the product changed since it was held. */
export function shouldRetryHeld(heldAtMs: number, productUpdatedAtMs: number | null | undefined, nowMs: number): boolean {
  if (!Number.isFinite(heldAtMs)) return true;
  if (nowMs - heldAtMs < HELD_RETRY_MS) return false;
  return Number.isFinite(productUpdatedAtMs as number) && (productUpdatedAtMs as number) > heldAtMs;
}

export function isStaleProcessing(lockedAtMs: number | null | undefined, nowMs: number): boolean {
  return Number.isFinite(lockedAtMs as number) && nowMs - (lockedAtMs as number) >= STALE_PROCESSING_MS;
}

/** YYYY-MM-DD in America/New_York. */
export function easternDate(ms: number): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
}

/** One hold bell per product per Eastern day. */
export function holdBellDedupeKey(productId: string, ms: number): string {
  return HOLD_BELL_PREFIX + ":" + str(productId) + ":" + easternDate(ms);
}

/** One health note per Eastern day for dead rows or failed runs. */
export function healthDedupeKey(ms: number): string {
  return HEALTH_FAIL_PREFIX + ":" + easternDate(ms);
}

/** Deterministic act dedupe key per product and step (preview, confirm, publish). */
export function actDedupeKey(productId: string, step: "preview" | "confirm" | "publish"): string {
  return LISTING_CREATE_AUTO_ACT + ":" + str(productId) + ":" + step;
}
