/**
 * KK Brain plan 51 -- listing photo optimizer I/O (brain/51-listing-photo-optimizer phase 4).
 * Plan 62 (brain/62-photo-impact-hero-first phase 3): pick ranks by 30d CTR (impression floor), thin
 * gallery, then plan 61 low_image_count cause; write plans reorder -> crop -> brighten -> append one unused
 * real photo when the live set is thin; settle leaves brighten-only keep / inconclusive challengable.
 *
 * brain-safe-act mode "image_auto" (cron secret or exact service key only; checked in brain-safe-act):
 *   { action: "pick" }                 rank eligible eBay listings, including variation groups (cap 3), read only
 *   { action: "write", product_id }    ONE reorder, crop, brighten or append (thin set) of the listing's own real photos
 *   { action: "settle" }               closed image experiments -> champion / rest / restore (+ site restore)
 *   { action: "restore", trial_id }    restore a forward trial's before set (smoke / manual undo)
 * All accept dry_run (nothing written, no upload). is_test marks smoke rows (flag bypass only, cap still applies).
 *
 * Real item photos only: every output pixel comes from one real photo of that item (live eBay set or
 * brain_image_originals / site gallery of the same product). Allowed: reorder, crop, brightness, resize,
 * JPEG encode. Never generation, inpainting, background change, recolor, text, logos or watermarks; no
 * image generator is ever called and nothing is spent. Frozen adult coins KK-0025, KK-0034, KK-0034B, KK-0054,
 * ebay_do_not_list and backorder / hack-order SKUs are never touched (fail closed).
 *
 * eBay route is injected (brain-safe-act callImageListing). Single SKUs use get_item / update_item and
 * send exactly { sku, product: { imageUrls, quantity } } with the live quantity read by get_item.
 * Variation groups read and write the shared group gallery through get_item_group / update_item_group,
 * keeping the live title, description, aspects, variant SKUs and variesBy. A missing parent ebay_sku
 * uses the product code as identity. Manual image_confirm stays on single-SKU listings.
 * New JPEG files go to the public "products" bucket under brain-photo-optimizer/<product_id>/; originals
 * are kept. Site copy writes catalog_image_url, primary_image_url, catalog_hover_url (the 2026-12-10 field
 * map; gallery rows untouched) when the product is site-active and image_sync_site_from_ebay is on; site
 * restore writes the stored fields back only if the site still shows our copy.
 *
 * No node:* imports (Deno edge). The JPEG encoder (ImageScript) is loaded lazily so the module also parses
 * under Node for offline checks.
 */

import {
  THIN_BAR,
  IMPRESSION_FLOOR,
  ctrOf,
  DAY_MS,
  normSku,
  applyReorder,
  canChallenge,
  canRestore,
  championDecision,
  checkCandidate,
  chooseEdit,
  editFingerprint,
  safeBorderCrop,
  cropKeepsContent,
  EXPERIMENT_LEVER,
  type EditOp,
  ebayEligible,
  healthDedupeKey,
  HEALTH_FAIL_PREFIX,
  isFrozenCoin,
  type JudgeOutcome,
  MAX_WRITES_PER_NIGHT,
  OUTPUT_FORMAT,
  PROVENANCE_REAL,
  rankAndCap,
  readFlags,
  SAFE_ACT_MODE,
  setFingerprint,
  siteCopyAllowed,
} from "./listingPhotoOptimizeCore.ts";
import { buildImageUpdateBody, currentUrlsFromDb, readLiveImages } from "./brainImageAct.ts";
import { checkDoNotList, loadListingGuardRow } from "./brainListingGuard.ts";
import { checkActGate, countActWritesToday, easternDayStartIso, hasGlobalCap, loadGovernorState } from "./brainGovernor.ts";
import { applyScaledDailyCap, contentDailyCap, countActiveEbayListings } from "./optimizerDailyCap.ts";
import { activateExperiment, gateOpenExperimentForWrite, loadSellableByProductId, loadSkuScores, proposeOrMatchExperiment, startGateForWrite, windowFor } from "./brainExperiment.ts";
import { insertDecision } from "./brainLog.ts";

// ---------------------------------------------------------------------------
// Constants and types
// ---------------------------------------------------------------------------

export const IMAGE_AUTO_MODE = SAFE_ACT_MODE; // "image_auto"
export const ACT_TYPE = "image_auto"; // daily_caps.image_auto; brain_act_log.act_type
export const RESTORE_ACT_TYPE = "image_auto_restore";
export const SITE_ACT_TYPE = "image_auto_site_copy";
export const TRIALS_TABLE = "brain_listing_photo_trials";
export const CHAMPIONS_TABLE = "brain_listing_photo_champions";
export const OPTIMIZER_ACTOR = "listing-photo-optimizer";
export const PUBLIC_BUCKET = "products";
export const UPLOAD_PREFIX = "brain-photo-optimizer";
export const OUTPUT_MAX_PX = 1600;
export const OUTPUT_MIN_PX = 500;
export const JPEG_QUALITY = 90;
export const BRIGHTEN_CLIP_MAX = 0.05; // refuse when > 5% of pixels newly blow out to white
export const NIGHTLY_RUN_HOUR_ET = 4;
export const NIGHTLY_RUN_MINUTE_ET = 30;
export const IMAGESCRIPT_URL = "https://deno.land/x/imagescript@1.3.0/mod.ts";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CLOSED_EXPERIMENT_STATUSES = ["kept", "reverted", "inconclusive", "cancelled"];
const SITE_FIELDS = ["catalog_image_url", "primary_image_url", "catalog_hover_url"] as const;

export type ManageResult = { httpStatus: number; data: any; threw: string | null };

/** Encoded candidate bytes (JPEG) plus the pixel checks done while editing. */
export type EncodedPhoto = { bytes: Uint8Array; width: number; height: number; clipRatio: number };
export type PhotoEncoder = (src: Uint8Array, edit: EditOp) => Promise<EncodedPhoto>;

export type ImageAutoDeps = {
  // deno-lint-ignore no-explicit-any
  service: any;
  /** brain-safe-act callImageListing (image_auto actions). */
  callManageListing: (body: Record<string, unknown>) => Promise<ManageResult>;
  fetchImpl?: typeof fetch;
  encode?: PhotoEncoder;
  analyzeCrop?: CropAnalyzer;
  now?: () => number;
};

export type AutoResult = { status: number; body: Record<string, unknown> };

function str(v: unknown): string {
  return v === null || v === undefined ? "" : String(v).trim();
}
function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}
function errMsg(e: unknown): string {
  if (!e) return "unknown error";
  if (typeof e === "object" && e && "message" in e) return String((e as { message?: unknown }).message);
  return String(e);
}
function clip(s: unknown, n: number): string {
  const t = str(s);
  return t.length > n ? t.slice(0, n) : t;
}
function isoAt(ms: number): string {
  return new Date(ms).toISOString();
}
function urls(v: unknown): string[] {
  return Array.isArray(v) ? v.map(str).filter(Boolean) : [];
}

export function easternDate(nowMs: number): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(nowMs));
}
export function easternHour(nowMs: number): number {
  const h = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "2-digit", hourCycle: "h23" }).format(new Date(nowMs));
  return Number(h);
}
/** Cron fires 08:30 and 09:30 UTC; only the run that is 4 AM ET proceeds (dry_run / force skip the check). */
export function shouldRunAtHour(nowMs: number, opts: { dryRun?: boolean; force?: boolean } = {}): boolean {
  if (opts.dryRun || opts.force) return true;
  return easternHour(nowMs) === NIGHTLY_RUN_HOUR_ET;
}

function refusal(action: string, code: string, reason: string, extra: Record<string, unknown> = {}): AutoResult {
  return { status: 200, body: { ok: false, mode: IMAGE_AUTO_MODE, action, error: code, reason, written: false, ...extra } };
}

// ---------------------------------------------------------------------------
// Health note (one per Eastern day)
// ---------------------------------------------------------------------------

export async function writePhotoOptimizeHealthNote(
  // deno-lint-ignore no-explicit-any
  service: any,
  info: { reason: string; skus?: string[]; failures?: string[] },
  nowMs: number,
): Promise<{ written: boolean; dedupe_key: string; error: string | null }> {
  const day = easternDate(nowMs);
  const dedupeKey = healthDedupeKey(day);
  const skus = (info.skus ?? []).filter(Boolean).slice(0, 10);
  const failures = (info.failures ?? []).map((f) => clip(f, 160)).slice(0, 10);
  const title = "Listing photo optimizer needs a look";
  const detail = clip("The automatic eBay photo optimizer hit a problem (" + info.reason + (skus.length ? "; SKUs " + skus.join(", ") : "") + ").", 900);
  const propose = "Check brain_listing_photo_trials (status failed / readback_failed, last_error) and the listing photos on eBay; fix, then let the nightly run retry.";
  try {
    const res = await insertDecision(service, {
      actor: OPTIMIZER_ACTOR,
      lever: "health",
      usage_class: "light",
      status: "proposed",
      platform: "ebay",
      dedupe_key: dedupeKey,
      issue_key: HEALTH_FAIL_PREFIX,
      proposal: propose,
      rationale: detail,
      metrics_before: { plan: "brain/51", reason: info.reason, skus, failures },
    });
    const { data, error } = await service
      .from("brain_notifications")
      .upsert({
        dedupe_key: dedupeKey,
        theme: "health",
        severity: "action",
        sku: null,
        title,
        detail,
        propose,
        created_for_date: day,
        decision_id: res.id,
        payload: { item_id: HEALTH_FAIL_PREFIX, propose_only: true, plan: "brain/51", reason: info.reason, skus, failures },
      }, { onConflict: "dedupe_key", ignoreDuplicates: true })
      .select("dedupe_key");
    if (error) return { written: false, dedupe_key: dedupeKey, error: errMsg(error) };
    return { written: Array.isArray(data) && data.length > 0, dedupe_key: dedupeKey, error: null };
  } catch (e) {
    return { written: false, dedupe_key: dedupeKey, error: errMsg(e) };
  }
}

// ---------------------------------------------------------------------------
// Gates
// ---------------------------------------------------------------------------

type Gate = { ok: true; flags: ReturnType<typeof readFlags>; cap: Record<string, unknown> } | { ok: false; code: string; reason: string };

/**
 * Forward gate: settings readable, acts_enabled, act_type_enabled.image_optimize_ebay (missing = off; is_test
 * smoke may bypass the flag only), daily_caps.image_auto (counted on brain_act_log act_type image_auto).
 */
// deno-lint-ignore no-explicit-any
export async function loadForwardGate(service: any, isTest: boolean, nowMs: number): Promise<Gate> {
  const now = new Date(nowMs);
  const state = await loadGovernorState(service, now);
  if (!state?.settingsReadable || !state.settings) return { ok: false, code: "settings_unavailable", reason: "Brain settings are unreadable." };
  const flags = readFlags(state.settings.act_type_enabled);
  const enabled = flags.ebay || isTest;
  // deno-lint-ignore no-explicit-any
  const gateState: any = { ...state, settings: { ...state.settings, act_type_enabled: { ...(state.settings.act_type_enabled ?? {}), [ACT_TYPE]: enabled } } };
  const c = await countActWritesToday(service, ACT_TYPE, easternDayStartIso(now), hasGlobalCap(state));
  const counts = c.ok ? { used: c.used, globalUsed: c.globalUsed } : null;
  const g = checkActGate(gateState, ACT_TYPE, counts);
  const active = await countActiveEbayListings(service);
  if (active === null) return { ok: false, code: "catalog_count_unavailable", reason: "Could not count active eBay listings, so the write is refused." };
  const scaled = applyScaledDailyCap(g, state.settings.daily_caps?.[ACT_TYPE], contentDailyCap(active), counts?.used ?? null);
  if (!scaled.ok) return { ok: false, code: scaled.code, reason: scaled.reason };
  return { ok: true, flags, cap: { used: scaled.used, limit: scaled.limit, remaining: scaled.remaining, active_listings: active, flag_bypassed_for_test: !flags.ebay && isTest } };
}

/** Restores protect profit: kill switch only (no flag, cap). */
// deno-lint-ignore no-explicit-any
async function loadRestoreGate(service: any, nowMs: number): Promise<{ ok: true; flags: ReturnType<typeof readFlags> } | { ok: false; code: string; reason: string }> {
  const state = await loadGovernorState(service, new Date(nowMs));
  if (!state?.settingsReadable || !state.settings) return { ok: false, code: "settings_unavailable", reason: "Brain settings are unreadable, so the restore is refused." };
  if (state.settings.acts_enabled !== true) return { ok: false, code: "kill_switch_off", reason: "The Brain kill switch is off (acts_enabled = false)." };
  return { ok: true, flags: readFlags(state.settings.act_type_enabled) };
}

// ---------------------------------------------------------------------------
// eBay read / write
// ---------------------------------------------------------------------------

type GroupPhoto = { key: string; title: string; description: string; aspects: unknown; variantSKUs: string[]; variesBy: unknown };
type Live = { ok: true; imageUrls: string[]; quantity: number; group?: GroupPhoto } | { ok: false; code: string; detail: string };

const IMAGE_AUTO_ACTIONS = ["get_item", "update_item", "get_item_group", "update_item_group"] as const;

/** image_auto may read/write a variation group gallery. Manual image_confirm stays on checkImageEbayAction. */
export function checkImageAutoEbayAction(action: unknown): { ok: true } | { ok: false; reason: string } {
  const a = str(action);
  if (!(IMAGE_AUTO_ACTIONS as readonly string[]).includes(a)) return { ok: false, reason: "ebay_action_not_allowed:" + (a || "(none)") };
  return { ok: true };
}

function listingIdentity(ebaySku: unknown, code: unknown): string {
  return str(ebaySku) || str(code);
}

function stringList(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((u): u is string => typeof u === "string" && !!u.trim()).map((u) => u.trim()) : [];
}

function readGroupLive(resp: unknown, key: string): Live {
  const r = resp as { success?: unknown; itemGroup?: Record<string, unknown>; error?: unknown } | null;
  if (!r || r.success !== true || !r.itemGroup || typeof r.itemGroup !== "object") {
    return { ok: false, code: "get_item_group_failed", detail: clip(r?.error ?? "no item group", 300) };
  }
  const g = r.itemGroup;
  const variantSKUs = stringList(g.variantSKUs);
  const title = str(g.title);
  if (!variantSKUs.length || !title) return { ok: false, code: "group_snapshot_incomplete", detail: key };
  return {
    ok: true,
    imageUrls: [...new Set(stringList(g.imageUrls))],
    quantity: 1,
    group: {
      key,
      title,
      description: g.description == null ? "" : String(g.description),
      aspects: g.aspects ?? {},
      variantSKUs,
      variesBy: g.variesBy ?? {},
    },
  };
}

async function getLive(deps: ImageAutoDeps, sku: string, groupKey = ""): Promise<Live> {
  if (groupKey) {
    const r = await deps.callManageListing({ action: "get_item_group", inventoryItemGroupKey: groupKey });
    return readGroupLive(r.threw ? { success: false, error: r.threw } : r.data, groupKey);
  }
  const r = await deps.callManageListing({ action: "get_item", sku });
  const live = readLiveImages(r.threw ? { success: false, error: r.threw } : r.data);
  if (!live.ok) return { ok: false, code: live.code, detail: clip(live.detail ?? live.reason, 300) };
  return live;
}

async function writeSet(deps: ImageAutoDeps, sku: string, imageUrls: string[], quantity: number, live?: Extract<Live, { ok: true }>): Promise<{ ok: true } | { ok: false; error: string }> {
  if (live?.group) {
    const g = live.group;
    const body = {
      action: "update_item_group",
      inventoryItemGroupKey: g.key,
      title: g.title,
      description: g.description,
      imageUrls,
      aspects: g.aspects,
      variantSKUs: g.variantSKUs,
      variesBy: g.variesBy,
    };
    const allowed = checkImageAutoEbayAction(body.action);
    if (!allowed.ok) return { ok: false, error: allowed.reason };
    const r = await deps.callManageListing(body);
    if (r.threw) return { ok: false, error: clip(r.threw, 300) };
    if (r.httpStatus < 200 || r.httpStatus >= 300 || r.data?.success === false) return { ok: false, error: clip("HTTP " + r.httpStatus + " " + str(r.data?.error), 300) };
    return { ok: true };
  }
  const built = buildImageUpdateBody({ sku, imageUrls, quantity });
  if (!built.ok) return { ok: false, error: built.code };
  const r = await deps.callManageListing(built.body as unknown as Record<string, unknown>);
  if (r.threw) return { ok: false, error: clip(r.threw, 300) };
  if (r.httpStatus < 200 || r.httpStatus >= 300 || r.data?.success === false) return { ok: false, error: clip("HTTP " + r.httpStatus + " " + str(r.data?.error), 300) };
  return { ok: true };
}

async function productGroupKey(service: ImageAutoDeps["service"], productId: string): Promise<{ sku: string; groupKey: string }> {
  const pr = await service.from("products").select("code, ebay_sku, ebay_item_group_key").eq("id", productId).maybeSingle();
  return { sku: listingIdentity(pr.data?.ebay_sku, pr.data?.code), groupKey: str(pr.data?.ebay_item_group_key) };
}

// ---------------------------------------------------------------------------
// JPEG fix 2026-12-14: WebP source decode (site photos are stored as WebP). Output is always JPEG.
// ---------------------------------------------------------------------------

export const WEBP_DECODER_URL = "https://cdn.jsdelivr.net/npm/@jsquash/webp@1.5.0/decode.js";
export const WEBP_DECODER_WASM_URL = "https://cdn.jsdelivr.net/npm/@jsquash/webp@1.5.0/codec/dec/webp_dec.wasm";

export function isWebpBytes(b: Uint8Array): boolean {
  return b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50;
}

let webpDecoderReady: Promise<any> | null = null;
async function decodeWebpToRgba(src: Uint8Array): Promise<{ width: number; height: number; data: Uint8ClampedArray }> {
  if (!webpDecoderReady) {
    webpDecoderReady = (async () => {
      const mod: any = await import("https://cdn.jsdelivr.net/npm/@jsquash/webp@1.5.0/decode.js");
      const res = await fetch(WEBP_DECODER_WASM_URL);
      if (!res.ok) throw new Error("webp_decoder_wasm_http_" + res.status);
      const wasm = await WebAssembly.compile(await res.arrayBuffer());
      await mod.init(wasm);
      return mod;
    })().catch((e) => { webpDecoderReady = null; throw e; });
  }
  const mod = await webpDecoderReady;
  const buf = src.buffer.slice(src.byteOffset, src.byteOffset + src.byteLength);
  const img = await mod.default(buf);
  if (!img || !img.width || !img.height || !img.data) throw new Error("webp_decode_failed");
  return { width: img.width, height: img.height, data: img.data instanceof Uint8ClampedArray ? img.data : new Uint8ClampedArray(img.data.buffer ?? img.data) };
}

/** Decode JPEG/PNG with ImageScript, or WebP with the libwebp wasm decoder. */
// deno-lint-ignore no-explicit-any
async function decodePhoto(src: Uint8Array): Promise<{ mod: any; img: any }> {
  // deno-lint-ignore no-explicit-any
  const mod: any = await import("https://deno.land/x/imagescript@1.3.0/mod.ts"); // literal so the Edge bundler includes it (IMAGESCRIPT_URL)
  // deno-lint-ignore no-explicit-any
  let img: any;
  if (isWebpBytes(src)) {
    const rgba = await decodeWebpToRgba(src);
    img = new mod.Image(rgba.width, rgba.height);
    (img.bitmap as Uint8ClampedArray).set(rgba.data);
  } else {
    img = await mod.decode(src);
  }
  if (!img || typeof img.crop !== "function" || !img.bitmap) throw new Error("decode_failed");
  return { mod, img };
}

export type CropAnalysis = { width: number; height: number; safe: ReturnType<typeof safeBorderCrop> };
export type CropAnalyzer = (src: Uint8Array) => Promise<CropAnalysis>;

/** Crop guard: decode the real source photo and compute the border-only crop (or a skip reason). */
export const imagescriptCropAnalyzer: CropAnalyzer = async (src) => {
  const { img } = await decodePhoto(src);
  return { width: img.width, height: img.height, safe: safeBorderCrop(img.bitmap as Uint8ClampedArray, img.width, img.height) };
};

// ---------------------------------------------------------------------------
// Candidate build (real photo -> crop / brighten -> resize -> JPEG)
// ---------------------------------------------------------------------------

/** Default encoder: ImageScript (lazy). Exposure multiply on RGB only, alpha untouched; no other pixel source. */
export const imagescriptEncoder: PhotoEncoder = async (src, edit) => {
  // deno-lint-ignore no-explicit-any
  // JPEG fix 2026-12-14: WebP sources (site storage) are decoded with the libwebp wasm decoder, then edited by ImageScript.
  const { mod, img } = await decodePhoto(src);
  let clipped = 0;
  const op = str(edit.op);
  const p = (edit.params ?? {}) as Record<string, unknown>;
  if (op === "crop") {
    const guard = safeBorderCrop(img.bitmap as Uint8ClampedArray, img.width, img.height);
    if (!guard.ok) throw new Error("crop_guard_" + guard.reason);
    const x = Math.round((num(p.x) ?? 0) * img.width), y = Math.round((num(p.y) ?? 0) * img.height);
    const w = Math.round((num(p.w) ?? 1) * img.width), h = Math.round((num(p.h) ?? 1) * img.height);
    const cw = Math.min(w, img.width - x), ch = Math.min(h, img.height - y);
    if (!cropKeepsContent({ x: x / img.width, y: y / img.height, w: cw / img.width, h: ch / img.height }, guard.content, img.width, img.height)) throw new Error("crop_guard_crosses_subject");
    img.crop(x, y, cw, ch);
  } else if (op === "brighten") {
    const f = num(p.factor) ?? 1;
    const b: Uint8ClampedArray = img.bitmap;
    let px = 0;
    for (let i = 0; i < b.length; i += 4) {
      const was = b[i] >= 255 && b[i + 1] >= 255 && b[i + 2] >= 255;
      b[i] = b[i] * f; b[i + 1] = b[i + 1] * f; b[i + 2] = b[i + 2] * f;
      if (!was && b[i] >= 255 && b[i + 1] >= 255 && b[i + 2] >= 255) clipped++;
      px++;
    }
    clipped = px ? clipped / px : 0;
  } else {
    throw new Error("edit_not_pixel_op");
  }
  const longest = Math.max(img.width, img.height);
  if (longest > OUTPUT_MAX_PX) {
    if (img.width >= img.height) img.resize(OUTPUT_MAX_PX, mod.Image.RESIZE_AUTO);
    else img.resize(mod.Image.RESIZE_AUTO, OUTPUT_MAX_PX);
  }
  if (typeof img.encodeJPEG !== "function") throw new Error("jpeg_encoder_unavailable");
  const bytes: Uint8Array = await img.encodeJPEG(JPEG_QUALITY);
  return { bytes, width: img.width, height: img.height, clipRatio: typeof clipped === "number" ? clipped : 0 };
};

function bytesHash(b: Uint8Array): string {
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < b.length; i++) {
    h1 = Math.imul(h1 ^ b[i], 16777619) >>> 0;
    h2 = Math.imul(h2 + b[i], 2246822519) >>> 0;
  }
  return "img:" + h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0") + ":" + b.length;
}

/** Edit list recorded on the trial (provenance): the primary op plus resize / jpeg_encode for pixel edits. */
export function editListFor(edit: EditOp): EditOp[] {
  if (str(edit.op) === "reorder" || str(edit.op) === "append") return [edit]; // plan 62: append adds a real photo as-is
  return [edit, { op: "resize", params: { max_px: OUTPUT_MAX_PX } }, { op: "jpeg_encode", params: { quality: JPEG_QUALITY } }];
}

/** Truth check by construction: one real photo, geometry / exposure only. Pixel guards refuse blow-out or tiny output. */
export function truthFor(edit: EditOp, enc: EncodedPhoto | null): Record<string, unknown> {
  const tooSmall = !!enc && Math.max(enc.width, enc.height) < OUTPUT_MIN_PX;
  const blown = !!enc && str(edit.op) === "brighten" && enc.clipRatio > BRIGHTEN_CLIP_MAX;
  return {
    color_changed: false,
    count_changed: false,
    size_changed: tooSmall,
    appearance_changed: blown,
    logo_detected: false,
    watermark_detected: false,
    text_added: false,
    method: "construction:" + str(edit.op),
    clip_ratio: enc ? Number(enc.clipRatio.toFixed(4)) : null,
    out_px: enc ? [enc.width, enc.height] : null,
  };
}

// ---------------------------------------------------------------------------
// DB helpers
// ---------------------------------------------------------------------------

// deno-lint-ignore no-explicit-any
async function patchTrial(service: any, id: string, patch: Record<string, unknown>, errors: string[]): Promise<void> {
  const { error } = await service.from(TRIALS_TABLE).update(patch).eq("id", id);
  if (error) errors.push("trial_update_failed: " + errMsg(error));
}

/** Lost or reverted forward edits (validation.edit_fingerprint) are never retried. */
// deno-lint-ignore no-explicit-any
async function loadLostFingerprints(service: any, productId: string): Promise<{ fps: string[]; error: string | null }> {
  const r = await service.from(TRIALS_TABLE).select("status, refusal_reason, validation").eq("product_id", productId).eq("kind", "forward").in("status", ["lost", "reverted", "refused"]).limit(500);
  if (r.error) return { fps: [], error: errMsg(r.error) };
  // JPEG fix 2026-12-14: a candidate refused by the truth check (e.g. brighten blow-out) is not retried, so the next edit is tried.
  // Infrastructure refusals (encode_failed, source_fetch_failed, upload_failed) stay retryable.
  const TRUTH_REFUSALS = new Set(["appearance_changed", "size_changed", "color_changed", "count_changed", "repeats_live_photo", "repeats_live_set", "logo_or_watermark"]);
  const fps = (r.data ?? []).filter((t: any) => str(t.status) !== "refused" || TRUTH_REFUSALS.has(str(t.refusal_reason) ?? ""))
    .map((t: any) => str(t.validation?.edit_fingerprint)).filter(Boolean);
  return { fps, error: null };
}

// deno-lint-ignore no-explicit-any
async function loadRealPhotoPool(service: any, productId: string): Promise<string[]> {
  const out: string[] = [];
  try {
    const o = await service.from("brain_image_originals").select("url").eq("product_id", productId).limit(100);
    for (const r of o.data ?? []) if (str(r.url)) out.push(str(r.url));
  } catch {
    // optional pool
  }
  try {
    // Plan 62: site gallery rows (active or not) of the same product are real item photos too.
    const g = await service.from("product_gallery_images").select("url").eq("product_id", productId).limit(100);
    for (const r of g.data ?? []) if (str(r.url)) out.push(str(r.url));
  } catch {
    // optional pool
  }
  return [...new Set(out)];
}

// deno-lint-ignore no-explicit-any
async function loadSiteProduct(service: any, productId: string): Promise<any | null> {
  const r = await service.from("products").select("id, code, is_active, " + SITE_FIELDS.join(", ")).eq("id", productId).maybeSingle();
  return r.error ? null : r.data ?? null;
}

// ---------------------------------------------------------------------------
// Site copy and site restore
// ---------------------------------------------------------------------------

/** 2026-12-10 field map: main -> catalog + primary, second photo -> hover (kept when the set has one photo). */
export function siteFieldsFromSet(set: readonly string[], current: Record<string, unknown>): Record<string, string | null> {
  const u = urls(set);
  return {
    catalog_image_url: u[0] ?? (str(current.catalog_image_url) || null),
    primary_image_url: u[0] ?? (str(current.primary_image_url) || null),
    catalog_hover_url: u[1] ?? (str(current.catalog_hover_url) || null),
  };
}

function pickSite(row: Record<string, unknown>): Record<string, string | null> {
  const o: Record<string, string | null> = {};
  for (const f of SITE_FIELDS) o[f] = str(row[f]) || null;
  return o;
}
function sameSite(a: Record<string, unknown>, b: Record<string, unknown>): boolean {
  return SITE_FIELDS.every((f) => (str(a[f]) || null) === (str(b[f]) || null));
}

/**
 * Copy an eBay set to the site (after apply, restore or undo). Logged as a site_copy trial carrying the
 * stored before fields (validation.site_before) so restoreSite can write them back.
 */
export async function copySetToSite(
  deps: ImageAutoDeps,
  i: { productId: string; sku: string; set: string[]; flags: ReturnType<typeof readFlags>; sourceTrialId: string; isTest: boolean; dryRun: boolean; reason: string },
  errors: string[],
): Promise<Record<string, unknown>> {
  const service = deps.service;
  const product = await loadSiteProduct(service, i.productId);
  if (!product) return { copied: false, skip: "site_product_unreadable" };
  const ok = siteCopyAllowed(i.flags, { site_active: product.is_active === true, sku: product.code ?? i.sku });
  if (!ok.ok) return { copied: false, skip: ok.reason };
  const before = pickSite(product);
  const after = siteFieldsFromSet(i.set, product);
  if (sameSite(before, after)) return { copied: false, skip: "site_already_matches" };
  if (i.dryRun) return { copied: false, would_copy: after };
  const nowMs = (deps.now ?? Date.now)();
  const up = await service.from("products").update(after).eq("id", i.productId);
  if (up.error) {
    errors.push("site_copy_failed: " + errMsg(up.error));
    return { copied: false, skip: "site_write_failed" };
  }
  const tr = await service.from(TRIALS_TABLE).insert({
    product_id: i.productId, sku: i.sku, channel: "site", kind: "site_copy", role: "copy", status: "live", is_test: i.isTest,
    before_urls: SITE_FIELDS.map((f) => before[f] ?? ""), after_urls: SITE_FIELDS.map((f) => after[f] ?? ""),
    validation: { site_before: before, site_after: after, source_trial_id: i.sourceTrialId, reason: i.reason },
    restore_of_trial_id: null, dedupe_key: "photo:site:" + i.sourceTrialId + ":" + i.reason, written_at: isoAt(nowMs),
  }).select("id").maybeSingle();
  if (tr.error) errors.push("site_trial_insert_failed: " + errMsg(tr.error));
  const { error: logErr } = await service.from("brain_act_log").insert({
    act_type: SITE_ACT_TYPE, product_id: i.productId, sku: i.sku, lever: EXPERIMENT_LEVER, status: "applied", error: null, created_by: null,
  });
  if (logErr) errors.push("act_log_insert_failed: " + errMsg(logErr));
  return { copied: true, site_trial_id: tr.data?.id ?? null, fields: after };
}

/** Write the stored site fields back when the site still shows our copy (else edited_elsewhere). */
export async function restoreSite(deps: ImageAutoDeps, sourceTrialId: string, dryRun: boolean, errors: string[]): Promise<Record<string, unknown>> {
  const service = deps.service;
  const r = await service.from(TRIALS_TABLE).select("id, product_id, status, validation").eq("kind", "site_copy").eq("status", "live")
    .contains("validation", { source_trial_id: sourceTrialId }).order("created_at", { ascending: false }).limit(1);
  if (r.error) return { restored: false, skip: "site_trial_unreadable" };
  const t = (r.data ?? [])[0];
  if (!t) return { restored: false, skip: "no_site_copy" };
  const product = await loadSiteProduct(service, t.product_id);
  if (!product) return { restored: false, skip: "site_product_unreadable" };
  if (!sameSite(product, t.validation?.site_after ?? {})) return { restored: false, skip: "site_edited_elsewhere" };
  if (dryRun) return { restored: false, would_restore: t.validation?.site_before ?? null };
  const up = await service.from("products").update(t.validation?.site_before ?? {}).eq("id", t.product_id);
  if (up.error) {
    errors.push("site_restore_failed: " + errMsg(up.error));
    return { restored: false, skip: "site_write_failed" };
  }
  await patchTrial(service, t.id, { status: "restored", restored_at: isoAt((deps.now ?? Date.now)()) }, errors);
  return { restored: true, site_trial_id: t.id };
}

// ---------------------------------------------------------------------------
// Action: pick (read only)
// ---------------------------------------------------------------------------

/** Plan 62: 30d eBay traffic window for the pick rank. */
export const TRAFFIC_DAYS = 30;

/**
 * Plan 62: 30d traffic per product code (plan 44 brain_ebay_listing_traffic) and the plan 61
 * low_image_count flag (v_brain_visibility_triage). Fail soft: missing traffic is unmeasured, not zero CTR.
 */
// deno-lint-ignore no-explicit-any
export async function loadPhotoImpactContext(service: any, nowMs: number): Promise<{ traffic: Map<string, { impressions: number; views: number }>; cause: Set<string>; notes: string[] }> {
  const traffic = new Map<string, { impressions: number; views: number }>();
  const cause = new Set<string>();
  const notes: string[] = [];
  const since = new Date(nowMs - TRAFFIC_DAYS * DAY_MS).toISOString().slice(0, 10);
  try {
    for (let from = 0; from < 50000; from += 1000) {
      const r = await service.from("brain_ebay_listing_traffic").select("product_code, impressions, views").gte("metric_date", since)
        .order("listing_id", { ascending: true }).order("metric_date", { ascending: true }).range(from, from + 999);
      if (r.error) { notes.push("traffic_unreadable"); break; }
      for (const t of r.data ?? []) {
        const k = normSku(t.product_code);
        if (!k) continue;
        const e = traffic.get(k) ?? { impressions: 0, views: 0 };
        e.impressions += num(t.impressions) ?? 0;
        e.views += num(t.views) ?? 0;
        traffic.set(k, e);
      }
      if ((r.data ?? []).length < 1000) break;
    }
  } catch (e) {
    notes.push("traffic_unreadable: " + clip(errMsg(e), 120));
  }
  try {
    const v = await service.from("v_brain_visibility_triage").select("sku, issue_flags");
    if (v.error) notes.push("triage_unreadable");
    for (const t of v.data ?? []) {
      const f = t.issue_flags;
      const arr = Array.isArray(f) ? f.map(String) : typeof f === "string" ? f.split(/[^a-z0-9_]+/i) : [];
      if (arr.includes("low_image_count")) cause.add(normSku(t.sku));
    }
  } catch (e) {
    notes.push("triage_unreadable: " + clip(errMsg(e), 120));
  }
  return { traffic, cause, notes };
}

export async function runImageAutoPick(deps: ImageAutoDeps, b: Record<string, unknown>): Promise<AutoResult> {
  const service = deps.service;
  const nowMs = (deps.now ?? Date.now)();
  const state = await loadGovernorState(service, new Date(nowMs));
  if (!state?.settingsReadable || !state.settings) return refusal("pick", "settings_unavailable", "Brain settings are unreadable.");
  const flags = readFlags(state.settings.act_type_enabled);
  const effective = b.is_test === true ? { ...flags, ebay: true } : flags;
  const pr = await service.from("products")
    .select("id, code, ebay_sku, ebay_status, ebay_do_not_list, ebay_item_group_key, site_only_backorder, catalog_image_url, primary_image_url, catalog_hover_url")
    .eq("ebay_status", "active");
  if (pr.error) return { status: 500, body: { ok: false, mode: IMAGE_AUTO_MODE, action: "pick", error: "products_unreadable", detail: errMsg(pr.error) } };
  const products = (pr.data ?? []) as any[];
  const ids = products.map((p) => str(p.id));
  const stock = await loadSellableByProductId(service, ids);
  const skus = [...new Set(products.flatMap((p) => [str(p.ebay_sku), str(p.code)]).filter(Boolean))];
  const [open, gal, champs, scores, impact] = await Promise.all([
    service.from("brain_experiments").select("id, sku, lever, status").in("status", ["proposed", "active"]).eq("is_test", false).in("sku", skus.length ? skus : ["-"]),
    service.from("product_gallery_images").select("product_id, url, position, is_active").in("product_id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]),
    service.from(CHAMPIONS_TABLE).select("product_id, next_challenge_at").eq("channel", "ebay"),
    loadSkuScores(service, skus).catch(() => new Map()),
    loadPhotoImpactContext(service, nowMs),
  ]);
  if (open.error || gal.error || champs.error) {
    return { status: 500, body: { ok: false, mode: IMAGE_AUTO_MODE, action: "pick", error: "context_unreadable", detail: errMsg(open.error ?? gal.error ?? champs.error) } };
  }
  const openRows = (open.data ?? []) as Array<{ id?: string; sku?: string; lever?: string; status?: string }>;
  const champBy = new Map((champs.data ?? []).map((c: any) => [str(c.product_id), c]));
  const skipped: Record<string, number> = {};
  const rows: Array<Record<string, unknown>> = [];
  for (const p of products) {
    const gallery = (gal.data ?? []).filter((g: any) => str(g.product_id) === str(p.id));
    const expSku = str(p.code) || str(p.ebay_sku);
    const gate = gateOpenExperimentForWrite(
      openRows.filter((r) => str(r.sku) === expSku || str(r.sku) === str(p.ebay_sku)),
      EXPERIMENT_LEVER,
      expSku,
    );
    const row = {
      sku: p.code, ebay_sku: p.ebay_sku, ebay_status: p.ebay_status, ebay_do_not_list: p.ebay_do_not_list,
      ebay_item_group_key: p.ebay_item_group_key, is_backorder: p.site_only_backorder !== false,
      sellable_qty: stock.get(str(p.id)) ?? null, open_experiment: !gate.ok,
      photo_urls: currentUrlsFromDb(p, gallery),
    };
    const e = ebayEligible(row, effective);
    if (!e.ok) { skipped[e.reason] = (skipped[e.reason] ?? 0) + 1; continue; }
    if (!canChallenge(champBy.get(str(p.id)) ?? null, nowMs)) { skipped.champion_resting = (skipped.champion_resting ?? 0) + 1; continue; }
    const ident = listingIdentity(p.ebay_sku, p.code);
    const sc = (scores as Map<string, Record<string, unknown>>).get(str(p.ebay_sku)) ?? (scores as Map<string, Record<string, unknown>>).get(str(p.code)) ?? {};
    const tk = impact.traffic.get(normSku(p.code)) ?? impact.traffic.get(normSku(p.ebay_sku)) ?? null;
    rows.push({
      product_id: p.id, sku: ident, ebay_score: sc.score_ebay ?? sc.score_overall ?? null, trailing_profit_per_unit: null,
      // Plan 62 rank inputs: 30d traffic (null = unmeasured), DB live photo count, plan 61 photo cause.
      impressions: tk ? tk.impressions : null, views: tk ? tk.views : null,
      live_photo_count: Array.isArray(row.photo_urls) ? row.photo_urls.length : null,
      photo_cause: impact.cause.has(normSku(p.code)) || impact.cause.has(normSku(p.ebay_sku)),
    });
  }
  const scaledCap = contentDailyCap(products.length);
  const requested = Math.floor(num(b.limit) ?? scaledCap);
  const cap = Math.min(scaledCap, Math.max(0, requested));
  const picks = rankAndCap(rows, cap, { impressionFloor: IMPRESSION_FLOOR }).map((r) => ({ ...r, ctr: ctrOf(r, IMPRESSION_FLOOR) }));
  return { status: 200, body: { ok: true, mode: IMAGE_AUTO_MODE, action: "pick", flag_ebay: flags.ebay, considered: products.length, eligible: rows.length, picks, skipped, rank: "plan62_ctr_thin_cause_score", ...(impact.notes.length ? { impact_notes: impact.notes } : {}) } };
}

// ---------------------------------------------------------------------------
// Action: write (one forward photo change)
// ---------------------------------------------------------------------------

export async function runImageAutoWrite(deps: ImageAutoDeps, b: Record<string, unknown>): Promise<AutoResult> {
  const service = deps.service;
  const nowMs = (deps.now ?? Date.now)();
  const productId = str(b.product_id);
  const isTest = b.is_test === true;
  const dryRun = b.dry_run === true;
  const base: Record<string, unknown> = { product_id: productId, is_test: isTest, dry_run: dryRun };
  const errors: string[] = [];
  if (!UUID_RE.test(productId)) return { status: 400, body: { ok: false, mode: IMAGE_AUTO_MODE, action: "write", error: "invalid_product_id", reason: "product_id must be a products uuid.", written: false } };

  // 1) Seatbelts.
  const gate = await loadForwardGate(service, isTest, nowMs);
  if (!gate.ok) return refusal("write", gate.code, gate.reason, base);
  base.cap = gate.cap;

  // 2) Product guards (fail closed): do-not-list, group, backorder, frozen coin.
  const guard = await loadListingGuardRow(service, productId);
  const dnl = checkDoNotList(guard);
  if (!dnl.ok) return refusal("write", "do_not_list", "On the eBay do-not-list or the flag is unreadable; nothing changed.", { ...base, detail: dnl.reason });
  const pr = await service.from("products")
    .select("id, code, ebay_sku, ebay_status, ebay_do_not_list, ebay_item_group_key, site_only_backorder, catalog_image_url, primary_image_url, catalog_hover_url")
    .eq("id", productId).maybeSingle();
  if (pr.error || !pr.data) return refusal("write", "product_lookup_failed", "Could not read the product.", base);
  const product = pr.data;
  const sku = listingIdentity(product.ebay_sku, product.code);
  const groupKey = str(product.ebay_item_group_key);
  base.sku = sku;
  if (!sku) return refusal("write", "no_ebay_sku", "This product has no eBay SKU or product code.", base);
  if (groupKey) base.ebay_item_group_key = groupKey;
  if (isFrozenCoin(product.code) || isFrozenCoin(sku)) return refusal("write", "frozen_coin", "Frozen coin listings are never touched.", base);

  // 3) Context: stock, open experiments, lost fingerprints, real photo pool.
  const stock = await loadSellableByProductId(service, [productId]).catch(() => null);
  if (!stock) return refusal("write", "stock_unreadable", "Could not read sellable stock.", base);
  const expSku = str(product.code) || sku;
  const open = await service.from("brain_experiments").select("id, sku, lever, status").in("sku", [...new Set([expSku, sku].filter(Boolean))]).in("status", ["proposed", "active"]).eq("is_test", false).limit(5);
  if (open.error) return refusal("write", "experiments_unreadable", "Could not check open experiments.", base);
  const openGate = gateOpenExperimentForWrite(open.data ?? [], EXPERIMENT_LEVER, expSku);
  if (!openGate.ok) return refusal("write", "open_experiment", "Listing is not eligible: open_experiment.", { ...base, detail: openGate.code });
  const matchedExperimentId = openGate.matchedId;
  const lost = await loadLostFingerprints(service, productId);
  if (lost.error) return refusal("write", "trials_unavailable", "Could not read brain_listing_photo_trials (migration 20270236 applied?).", { ...base, detail: lost.error });
  const champ = await service.from(CHAMPIONS_TABLE).select("id, champion_urls, next_challenge_at").eq("product_id", productId).eq("channel", "ebay").maybeSingle();
  if (champ.error) return refusal("write", "champions_unavailable", "Could not read brain_listing_photo_champions.", base);
  if (!canChallenge(champ.data ?? null, nowMs)) return refusal("write", "champion_resting", "The champion photo set is resting.", base);

  // 4) get_item (live set + quantity) before anything is built or written.
  const live = await getLive(deps, sku, groupKey);
  if (!live.ok) return refusal("write", "get_item_failed", "Could not read the live eBay listing; nothing changed.", { ...base, detail: live.code });
  const elig = ebayEligible({
    sku: product.code, ebay_sku: sku, ebay_status: product.ebay_status, ebay_do_not_list: product.ebay_do_not_list,
    ebay_item_group_key: product.ebay_item_group_key, is_backorder: product.site_only_backorder !== false,
    sellable_qty: stock.get(productId) ?? null, open_experiment: false, photo_urls: live.imageUrls,
  }, isTest ? { ...gate.flags, ebay: true } : gate.flags);
  if (!elig.ok) return refusal("write", elig.reason, "Listing is not eligible: " + elig.reason + ".", base);

  // 5) One change, never a lost fingerprint.
  // Plan 62: real pool (originals + site gallery) feeds the thin-set append; chooseEdit drops anything already live.
  const pool = await loadRealPhotoPool(service, productId);
  const editOpts = { unusedReals: pool, thinBar: THIN_BAR };
  let plan = chooseEdit(live.imageUrls, lost.fps, editOpts);
  if (!plan) return refusal("write", "no_untried_edit", "Every planned edit already lost on this listing.", base);
  // Crop guard (2026-12-14): a crop only trims near-uniform border around the content box plus margin.
  // If there is no real border to trim, skip the crop and plan the next edit instead.
  const cropGuard: Record<string, unknown> = {};
  if (str(plan.edit.op) === "crop") {
    let analysis: CropAnalysis | null = null;
    try {
      const res = await (deps.fetchImpl ?? fetch)(plan.source_url);
      if (!res.ok) return refusal("write", "source_fetch_failed", "Could not read the source photo for the crop guard.", { ...base, detail: "HTTP " + res.status });
      analysis = await (deps.analyzeCrop ?? imagescriptCropAnalyzer)(new Uint8Array(await res.arrayBuffer()));
    } catch (e) {
      return refusal("write", "crop_guard_failed", "Could not analyze the source photo for the crop guard; nothing changed.", { ...base, detail: clip(errMsg(e), 300) });
    }
    if (analysis.safe.ok) {
      cropGuard.crop = analysis.safe.crop; cropGuard.content = analysis.safe.content; cropGuard.size = [analysis.width, analysis.height];
      plan = { edit: { op: "crop", params: { ...analysis.safe.crop } }, source_url: plan.source_url, fingerprint: editFingerprint({ op: "crop", params: { ...analysis.safe.crop } }, plan.source_url) };
      if (lost.fps.includes(plan.fingerprint)) return refusal("write", "no_untried_edit", "The safe border crop already lost on this listing.", base);
    } else {
      const next = chooseEdit(live.imageUrls, [...lost.fps, plan.fingerprint], editOpts);
      if (!next || str(next.edit.op) === "crop") return refusal("write", "crop_skipped_" + analysis.safe.reason, "Crop skipped: " + analysis.safe.reason + ".", base);
      plan = next;
      cropGuard.crop_skipped = analysis.safe.reason;
    }
  }
  if (Object.keys(cropGuard).length) base.crop_guard = cropGuard;
  const role = champ.data ? "challenger" : "initial";
  const editList = editListFor(plan.edit);
  // Plan 67 start gate (click): refuse before any trial or write.
  {
    const sg = await startGateForWrite(deps.service, {
      sku: expSku, lever: EXPERIMENT_LEVER, change_kind: str(plan.edit.op), platform: "ebay", is_test: isTest,
      source: IMAGE_AUTO_MODE, log: !dryRun,
    });
    if (!sg.allowed) return refusal("write", "visibility_first", "Start gate: this listing is too quiet to reach the data target within 30 days; routed to visibility first. Nothing changed.", { ...base, hold_reason: "visibility_first", projected_days: sg.projected_days, written: false });
  }
  const dedupeKey = "photo:fwd:" + productId + ":" + plan.fingerprint + (isTest ? ":test:" + nowMs : "");  base.edit = plan.edit;
  base.role = role;
  if (dryRun) return { status: 200, body: { ok: true, mode: IMAGE_AUTO_MODE, action: "write", written: false, preview: true, ...base, source_url: plan.source_url, before_urls: live.imageUrls } };

  const ins = await service.from(TRIALS_TABLE).insert({
    product_id: productId, sku, channel: "ebay", kind: "forward", role, edit_type: str(plan.edit.op), status: "drafted", is_test: isTest,
    source_url: plan.source_url, edit_list: editList, provenance: PROVENANCE_REAL, before_urls: live.imageUrls,
    before_fingerprint: setFingerprint(live.imageUrls), validation: { edit_fingerprint: plan.fingerprint }, dedupe_key: dedupeKey,
    champion_id: champ.data?.id ?? null,
  }).select("id").maybeSingle();
  if (ins.error || !ins.data) return refusal("write", "trial_insert_failed", "Could not record the trial (duplicate or table missing).", { ...base, detail: ins.error ? errMsg(ins.error) : "no row" });
  const trialId: string = ins.data.id;
  base.trial_id = trialId;
  const refuse = async (code: string, detail: string) => {
    await patchTrial(service, trialId, { status: "refused", refusal_reason: code, last_error: clip(detail, 500), validation: { edit_fingerprint: plan.fingerprint, refused: code } }, errors);
    return refusal("write", code, "Candidate refused: " + code + ".", { ...base, detail: clip(detail, 300) });
  };

  // 6) Build candidate from the listing's own real photo.
  let afterUrls: string[];
  let outputUrl: string | null = null;
  let contentHash: string | null = null;
  let enc: EncodedPhoto | null = null;
  const op = str(plan.edit.op);
  if (op === "reorder") {
    afterUrls = applyReorder(live.imageUrls, (plan.edit.params as { order: number[] }).order);
  } else if (op === "append") {
    // Plan 62: one unused real photo from the product pool, added as-is (no pixels changed, no upload).
    afterUrls = [...live.imageUrls, plan.source_url];
  } else {
    const fetchImpl = deps.fetchImpl ?? fetch;
    let src: Uint8Array;
    try {
      const res = await fetchImpl(plan.source_url);
      if (!res.ok) return await refuse("source_fetch_failed", "HTTP " + res.status);
      src = new Uint8Array(await res.arrayBuffer());
    } catch (e) {
      return await refuse("source_fetch_failed", errMsg(e));
    }
    try {
      enc = await (deps.encode ?? imagescriptEncoder)(src, plan.edit);
    } catch (e) {
      return await refuse("encode_failed", errMsg(e));
    }
    contentHash = bytesHash(enc.bytes);
    const path = UPLOAD_PREFIX + "/" + productId + "/" + trialId + ".jpg";
    const up = await service.storage.from(PUBLIC_BUCKET).upload(path, enc.bytes, { contentType: "image/jpeg", upsert: false });
    if (up.error) return await refuse("upload_failed", errMsg(up.error));
    outputUrl = str(service.storage.from(PUBLIC_BUCKET).getPublicUrl(path)?.data?.publicUrl);
    if (!outputUrl) return await refuse("upload_failed", "no public url");
    afterUrls = live.imageUrls.map((u) => (u === plan.source_url ? outputUrl as string : u));
  }

  // 7) Provenance + truth check (core). Anything not derived from a real item photo is discarded.
  const truth = truthFor(plan.edit, enc);
  const chk = checkCandidate({
    provenance: PROVENANCE_REAL, source_url: plan.source_url, edit_list: editList, output_format: (op === "reorder" || op === "append") ? null : OUTPUT_FORMAT,
    output_url: outputUrl, after_urls: afterUrls, content_hash: contentHash, generated: false, truth: truth as never,
  }, { urls: live.imageUrls, real_photo_pool: pool });
  if (!chk.ok) return await refuse(chk.reason, "checkCandidate");
  const afterFp = setFingerprint(afterUrls);

  // 8) ONE update_item: new image set + live quantity only.
  const w = await writeSet(deps, sku, afterUrls, live.quantity, live);
  if (!w.ok) {
    await service.from("brain_act_log").insert({ act_type: ACT_TYPE, product_id: productId, sku, lever: EXPERIMENT_LEVER, status: "failed", error: w.error, created_by: null });
    await patchTrial(service, trialId, { status: "failed", output_format: (op === "reorder" || op === "append") ? null : OUTPUT_FORMAT, after_urls: afterUrls, last_error: w.error, attempt_count: 1 }, errors);
    return refusal("write", "update_failed", "eBay did not accept the photo change; the old set should still be live.", { ...base, detail: w.error });
  }
  const writtenAt = isoAt((deps.now ?? Date.now)());

  // 9) Read back, before/after log, experiment, site copy.
  const back = await getLive(deps, sku, groupKey);
  const readBackOk = back.ok && setFingerprint(back.imageUrls) === afterFp;
  const { data: actRow, error: actErr } = await service.from("brain_act_log").insert({
    act_type: ACT_TYPE, product_id: productId, sku, lever: EXPERIMENT_LEVER, status: "applied", error: null, created_by: null,
    before_text: JSON.stringify(live.imageUrls), after_text: JSON.stringify(afterUrls),
  }).select("id").maybeSingle();
  if (actErr) errors.push("act_log_insert_failed: " + errMsg(actErr));
  const actLogId: string | null = actRow?.id ?? null;

  let experimentId: string | null = null;
  const windowDays = windowFor(EXPERIMENT_LEVER);
  if (readBackOk) {
    try {
      const p = await proposeOrMatchExperiment(service, matchedExperimentId, {
        sku: expSku, lever: EXPERIMENT_LEVER, platform: "ebay",
        hypothesis: "A clearer real-photo set (" + op + ") lifts settled profit on " + sku,
        change_text: "photo " + op + " (" + live.imageUrls.length + " photos)",
        before_patch: { imageUrls: live.imageUrls }, after_patch: { imageUrls: afterUrls },
        actor: OPTIMIZER_ACTOR, rationale: "brain/51 image_auto trial " + trialId,
        dedupe_key: "experiment:image-auto:" + trialId, is_test: isTest, window_days: windowDays,
        policy_flags: { plan: "brain/51", source: IMAGE_AUTO_MODE, trial_id: trialId, role, fingerprint: plan.fingerprint, edit: op },
      });
      if (p.ok) {
        experimentId = p.experiment_id;
        await activateExperiment(service, { experiment_id: p.experiment_id, act_log_id: actLogId, before_patch: { imageUrls: live.imageUrls }, after_patch: { imageUrls: afterUrls }, window_days: windowDays });
      } else {
        errors.push("experiment_refused: " + p.refused);
      }
    } catch (e) {
      errors.push("experiment_failed: " + errMsg(e));
    }
  }
  await patchTrial(service, trialId, {
    status: readBackOk ? "live" : "readback_failed", output_format: (op === "reorder" || op === "append") ? null : OUTPUT_FORMAT,
    after_urls: afterUrls, after_fingerprint: isTest ? null : afterFp, written_at: writtenAt, read_back_at: readBackOk ? isoAt((deps.now ?? Date.now)()) : null,
    act_log_id: actLogId, experiment_id: experimentId, attempt_count: 1,
    validation: { edit_fingerprint: plan.fingerprint, truth, output_url: outputUrl, content_hash: contentHash, quantity_from_get_item: live.quantity },
    last_error: readBackOk ? (errors.length ? clip(errors.join("; "), 500) : null) : "readback_mismatch",
  }, errors);
  const site = readBackOk
    ? await copySetToSite(deps, { productId, sku, set: afterUrls, flags: gate.flags, sourceTrialId: trialId, isTest, dryRun: false, reason: "apply" }, errors)
    : { copied: false, skip: "readback_failed" };
  let health: unknown = null;
  if (!readBackOk) health = await writePhotoOptimizeHealthNote(service, { reason: "read-back after photo write did not match", skus: [sku] }, nowMs);
  return {
    status: 200,
    body: {
      ok: true, mode: IMAGE_AUTO_MODE, action: "write", written: true, read_back: readBackOk, ...base,
      source_url: plan.source_url, output_url: outputUrl, before_urls: live.imageUrls, after_urls: afterUrls,
      act_log_id: actLogId, experiment_id: experimentId, window_days: windowDays, site, health,
      ...(errors.length ? { bookkeeping_errors: errors } : {}),
    },
  };
}

// ---------------------------------------------------------------------------
// Restore (eBay + site) of one forward trial
// ---------------------------------------------------------------------------

async function restoreTrial(
  deps: ImageAutoDeps,
  // deno-lint-ignore no-explicit-any
  t: any,
  restoreUrls: string[],
  reason: string,
  flags: ReturnType<typeof readFlags>,
  dryRun: boolean,
  errors: string[],
): Promise<Record<string, unknown>> {
  const service = deps.service;
  const target = await productGroupKey(service, str(t.product_id));
  const sku = listingIdentity(t.sku, target.sku);
  if (isFrozenCoin(sku)) return { restored: false, code: "frozen_coin" };
  const live = await getLive(deps, sku, target.groupKey);
  if (!live.ok) return { restored: false, code: "get_item_failed" };
  const can = canRestore(live.imageUrls, t.after_urls, restoreUrls);
  if (!can.ok) return { restored: false, code: can.reason };
  if (dryRun) return { restored: false, would_restore: restoreUrls };
  const w = await writeSet(deps, sku, restoreUrls, live.quantity, live);
  const nowMs = (deps.now ?? Date.now)();
  await service.from("brain_act_log").insert({
    act_type: RESTORE_ACT_TYPE, product_id: t.product_id, sku, lever: EXPERIMENT_LEVER, status: w.ok ? "applied" : "failed",
    error: w.ok ? null : w.error, created_by: null, undo_of: t.act_log_id ?? null,
    before_text: JSON.stringify(live.imageUrls), after_text: JSON.stringify(restoreUrls),
  });
  if (!w.ok) return { restored: false, code: "restore_write_failed", detail: w.error };
  const back = await getLive(deps, sku, target.groupKey);
  const readBack = back.ok && setFingerprint(back.imageUrls) === setFingerprint(restoreUrls);
  const rt = await service.from(TRIALS_TABLE).insert({
    product_id: t.product_id, sku, channel: "ebay", kind: "restore", role: "restore", status: readBack ? "restored" : "readback_failed",
    is_test: t.is_test === true, before_urls: live.imageUrls, after_urls: restoreUrls, after_fingerprint: setFingerprint(restoreUrls),
    restore_of_trial_id: t.id, dedupe_key: "photo:restore:" + t.id, written_at: isoAt(nowMs), restored_at: isoAt(nowMs),
    validation: { reason },
  }).select("id").maybeSingle();
  if (rt.error) errors.push("restore_trial_insert_failed: " + errMsg(rt.error));
  const site = await restoreSite(deps, str(t.id), false, errors);
  if (!site.restored && site.skip === "no_site_copy") {
    // Undo after a site copy that never happened: copy the restored eBay set only if sync is on (no-op when already equal).
    Object.assign(site, await copySetToSite(deps, { productId: t.product_id, sku, set: restoreUrls, flags, sourceTrialId: str(t.id), isTest: t.is_test === true, dryRun: false, reason: "restore" }, errors));
  }
  return { restored: true, read_back: readBack, restore_trial_id: rt.data?.id ?? null, site };
}

// ---------------------------------------------------------------------------
// Action: settle (closed experiments -> champion / rest / restore)
// ---------------------------------------------------------------------------

export function verdictOf(e: { outcome?: unknown; closed_reason?: unknown; status?: unknown }): JudgeOutcome | null {
  const o = str(e.outcome);
  if (str(e.status) === "cancelled" || o === "cancelled") return "cancelled";
  if (o === "revert") return /early_harm/.test(str(e.closed_reason)) ? "early_harm" : "revert";
  if (o === "keep") return "keep";
  if (o === "inconclusive") return "inconclusive";
  return null;
}

export async function runImageAutoSettle(deps: ImageAutoDeps, b: Record<string, unknown>): Promise<AutoResult> {
  const service = deps.service;
  const nowMs = (deps.now ?? Date.now)();
  const dryRun = b.dry_run === true;
  const errors: string[] = [];
  const items: Array<Record<string, unknown>> = [];
  let q = service.from(TRIALS_TABLE)
    .select("id, product_id, sku, role, edit_type, status, is_test, before_urls, after_urls, after_fingerprint, validation, experiment_id, act_log_id, champion_id")
    .eq("kind", "forward").eq("channel", "ebay").eq("status", "live").not("experiment_id", "is", null);
  if (b.include_test !== true) q = q.eq("is_test", false);
  const tr = await q.order("written_at", { ascending: true }).limit(100);
  if (tr.error) return { status: 500, body: { ok: false, mode: IMAGE_AUTO_MODE, action: "settle", error: "trials_unavailable", detail: errMsg(tr.error) } };
  const trials = (tr.data ?? []) as any[];
  if (!trials.length) return { status: 200, body: { ok: true, mode: IMAGE_AUTO_MODE, action: "settle", dry_run: dryRun, closed: 0, items } };
  const ex = await service.from("brain_experiments").select("id, status, outcome, closed_reason, metrics_after, window_ends_at")
    .in("id", trials.map((t) => str(t.experiment_id))).in("status", CLOSED_EXPERIMENT_STATUSES);
  if (ex.error) return { status: 500, body: { ok: false, mode: IMAGE_AUTO_MODE, action: "settle", error: "experiments_unreadable", detail: errMsg(ex.error) } };
  const closed = new Map((ex.data ?? []).map((e: any) => [str(e.id), e]));
  const gate = await loadRestoreGate(service, nowMs);

  for (const t of trials) {
    const e: any = closed.get(str(t.experiment_id));
    if (!e) continue;
    const verdict = verdictOf(e);
    const item: Record<string, unknown> = { trial_id: t.id, sku: t.sku, verdict, role: t.role };
    items.push(item);
    if (!verdict) { item.result = "unknown_outcome"; continue; }
    const ppuCents = num(e.metrics_after?.profit_per_unit_cents);
    const ppu = ppuCents === null ? null : ppuCents / 100;
    const champ = await service.from(CHAMPIONS_TABLE).select("id, champion_urls, profit_per_unit, challenges_lost").eq("product_id", t.product_id).eq("channel", "ebay").maybeSingle();
    if (champ.error) { item.result = "champion_unreadable"; continue; }
    const windowEnd = Date.parse(str(e.window_ends_at)) || nowMs;
    const d = championDecision({ outcome: verdict, role: str(t.role) === "challenger" ? "challenger" : "initial", fingerprint: str(t.validation?.edit_fingerprint), beforeUrls: t.before_urls, championUrls: champ.data?.champion_urls, windowEndMs: windowEnd, primary: t.edit_type }); // plan 62: brighten-only keep/inconclusive is not rested
    item.action = d.action;
    if (dryRun) continue;
    const decided = { experiment_outcome: verdict, decided_at: isoAt(nowMs), profit_per_unit_after: ppu, champion_profit_per_unit: num(champ.data?.profit_per_unit) };
    if (verdict === "cancelled") {
      await patchTrial(service, t.id, { ...decided, status: "inconclusive" }, errors);
      item.result = "cancelled_rest";
      continue;
    }
    if (d.action === "crown" || d.action === "rest") {
      const row = {
        product_id: t.product_id, sku: t.sku, channel: "ebay", champion_urls: urls(t.after_urls), champion_fingerprint: str(t.after_fingerprint) || setFingerprint(t.after_urls),
        outcome: d.champion_outcome, profit_per_unit: ppu, source_trial_id: t.id, source_experiment_id: e.id,
        crowned_at: isoAt(nowMs), next_challenge_at: isoAt(d.next_challenge_at ?? nowMs), last_challenge_at: champ.data ? isoAt(nowMs) : null,
      };
      const up = await service.from(CHAMPIONS_TABLE).upsert(row, { onConflict: "product_id,channel" });
      if (up.error) errors.push(str(t.id) + " champion_upsert: " + errMsg(up.error));
      await patchTrial(service, t.id, { ...decided, status: d.action === "crown" ? "kept" : "inconclusive" }, errors);
      item.result = d.action;
      continue;
    }
    if (d.action === "restore_champion" || d.action === "restore_before") {
      if (!gate.ok) { item.result = gate.code; continue; } // trial stays live; next run retries
      const r = await restoreTrial(deps, t, d.restore_urls ?? [], "settle:" + verdict, gate.flags, false, errors);
      item.result = r.restored ? "restored" : r.code;
      item.restore = r;
      const lostStatus = d.action === "restore_champion" ? "lost" : "reverted";
      if (r.restored || r.code === "edited_elsewhere") {
        await patchTrial(service, t.id, { ...decided, status: lostStatus, restored_at: r.restored ? isoAt(nowMs) : null, skip_reason: r.restored ? null : "edited_elsewhere" }, errors);
        if (d.action === "restore_champion" && champ.data) {
          const { error } = await service.from(CHAMPIONS_TABLE).update({
            challenges_lost: (num(champ.data.challenges_lost) ?? 0) + 1, last_challenge_at: isoAt(nowMs), next_challenge_at: isoAt(d.next_challenge_at ?? nowMs),
          }).eq("id", champ.data.id);
          if (error) errors.push(str(t.id) + " champion_update: " + errMsg(error));
        }
      } else {
        errors.push(str(t.id) + " restore: " + str(r.code));
      }
    }
  }
  let health: unknown = null;
  if (!dryRun && errors.length) health = await writePhotoOptimizeHealthNote(service, { reason: "settle had errors", failures: errors }, nowMs);
  return { status: 200, body: { ok: true, mode: IMAGE_AUTO_MODE, action: "settle", dry_run: dryRun, closed: items.length, items, health, ...(errors.length ? { errors } : {}) } };
}

// ---------------------------------------------------------------------------
// Action: restore (one forward trial back to before_urls; cancels its experiment)
// ---------------------------------------------------------------------------

export async function runImageAutoRestore(deps: ImageAutoDeps, b: Record<string, unknown>): Promise<AutoResult> {
  const service = deps.service;
  const nowMs = (deps.now ?? Date.now)();
  const trialId = str(b.trial_id);
  const dryRun = b.dry_run === true;
  const errors: string[] = [];
  if (!UUID_RE.test(trialId)) return { status: 400, body: { ok: false, mode: IMAGE_AUTO_MODE, action: "restore", error: "invalid_trial_id" } };
  const gate = await loadRestoreGate(service, nowMs);
  if (!gate.ok) return refusal("restore", gate.code, gate.reason);
  const r = await service.from(TRIALS_TABLE).select("id, product_id, sku, status, is_test, before_urls, after_urls, experiment_id, act_log_id").eq("id", trialId).eq("kind", "forward").maybeSingle();
  if (r.error || !r.data) return refusal("restore", "trial_not_found", "No forward photo trial with that id.");
  const t = r.data;
  if (!["live", "readback_failed", "kept", "inconclusive"].includes(str(t.status))) return refusal("restore", "trial_not_live", "Trial is " + str(t.status) + ".");
  const out = await restoreTrial(deps, t, urls(t.before_urls), "manual_restore", gate.flags, dryRun, errors);
  if (out.restored) {
    await patchTrial(service, t.id, { status: "restored", restored_at: isoAt(nowMs) }, errors);
    if (t.experiment_id) {
      const { error } = await service.from("brain_experiments").update({ status: "cancelled", status_note: "image_auto_restore" }).eq("id", t.experiment_id).in("status", ["proposed", "active"]);
      if (error) errors.push("experiment_cancel_failed: " + errMsg(error));
    }
  }
  return { status: 200, body: { ok: out.restored === true || dryRun, mode: IMAGE_AUTO_MODE, action: "restore", dry_run: dryRun, trial_id: trialId, ...out, ...(errors.length ? { errors } : {}) } };
}

// ---------------------------------------------------------------------------
// Entry
// ---------------------------------------------------------------------------

/** brain-safe-act image_auto entry (caller already checked cron secret / exact service key). */
export async function runImageAuto(deps: ImageAutoDeps, body: unknown): Promise<AutoResult> {
  const b = body && typeof body === "object" && !Array.isArray(body) ? body as Record<string, unknown> : {};
  const action = str(b.action) || "write";
  try {
    if (action === "pick") return await runImageAutoPick(deps, b);
    if (action === "write") return await runImageAutoWrite(deps, b);
    if (action === "settle") return await runImageAutoSettle(deps, b);
    if (action === "restore") return await runImageAutoRestore(deps, b);
    return { status: 400, body: { ok: false, mode: IMAGE_AUTO_MODE, error: "invalid_action", reason: 'action must be "pick", "write", "settle" or "restore".' } };
  } catch (e) {
    const nowMs = (deps.now ?? Date.now)();
    const health = b.dry_run === true ? null : await writePhotoOptimizeHealthNote(deps.service, { reason: "image_auto " + action + " threw", failures: [errMsg(e)] }, nowMs);
    return { status: 500, body: { ok: false, mode: IMAGE_AUTO_MODE, action, error: "image_auto_failed", detail: clip(errMsg(e), 500), health } };
  }
}
