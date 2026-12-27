// KK Brain bundle listing create -- pure pack rules (brain/53-bundle-listing-create phase 3).
// Pure module: no Deno, no URL imports, no node: imports, no I/O, no network.
// Only sibling pure imports: plan 16 profit math, plan 54 hard floor, plan 52 IP/VeRO matcher and real-photo filter.
// Money is integer cents unless a name ends in Usd. Ad rates are percent points (8 = 8%).

import { conservativeLabelUsd, evaluatePriceFloor } from "./brainPriceFloor.ts";
import { hardFloorCents, minMarginUsd } from "./priceOfferOptimizeCore.ts";
import { filterRealPhotos, matchIpRisk } from "./listingCreateAfterReceiveCore.ts";

// ---------- Constants (README Locked decisions, audit 2026-12-14) ----------

export const BUNDLE_LISTING_MODE = "bundle_listing_create";
export const BUNDLE_LISTING_ACT = "bundle_create_auto";
export const BUNDLE_LISTING_FLAG = "bundle_listing_auto";
export const BUNDLE_LISTING_THEME = "bundle_draft";
export const HOLD_BELL_PREFIX = "bundle-listing-create-hold";
export const HEALTH_FAIL_PREFIX = "bundle-listing-create-fail";
export const NIGHTLY_PACK_CAP = 2;
export const PROFIT_BAR_USD = 2;
export const SAME_PACK_SIZE = 2;
export const MIXED_MAX_MEMBERS = 3;
export const PACK_CODE_SUFFIX = "B";

export const FROZEN_COIN_CODES: readonly string[] = ["KK-0025", "KK-0034", "KK-0034B", "KK-0054"];
export const LOCKED_PACK_CODES: readonly string[] = ["KK-0016B", "KK-0017B", "KK-0059B"];

export type PackSource = "team_mark" | "profit_check";
export type PackKind = "same_2pack" | "mixed";

/** Refusals: the pack never lists. First match wins, in this order. */
export const REFUSE_REASON_ORDER = [
  "frozen_coin", "locked_pack", "do_not_list", "backorder", "open_experiment", "ip_risk",
  "floor_unknown", "below_floor", "not_worth_selling",
] as const;
export type RefuseReason = (typeof REFUSE_REASON_ORDER)[number];

/** Holds: the pack waits with one bell per Eastern day. */
export const HOLD_REASON_ORDER = ["no_real_photos", "no_stock", "missing_required_field", "variation_pack_needed", "pack_qty_unsynced"] as const;
export type HoldReason = (typeof HOLD_REASON_ORDER)[number];

/** Skips: not a candidate yet (or already done). No bell. */
export const SKIP_REASON_ORDER = ["single_not_live", "no_sale", "pack_already_active", "cap_reached"] as const;
export type SkipReason = (typeof SKIP_REASON_ORDER)[number];

const isNum = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
const r2 = (n: number): number => Math.round(n * 100) / 100;
function str(v: unknown): string { return v === null || v === undefined ? "" : String(v).trim(); }
function toNum(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

export function normCode(code: unknown): string { return str(code).toUpperCase(); }
export function isFrozenCoin(code: unknown): boolean { return FROZEN_COIN_CODES.includes(normCode(code)); }
export function isLockedPack(code: unknown): boolean { return LOCKED_PACK_CODES.includes(normCode(code)); }

// ---------- Who / when ----------

export interface StartInput {
  source: PackSource | string;
  singleLive: boolean;
  /** Non-cancelled sales of the single (profit-check packs need at least one). */
  singleSales?: number | null;
  /** Pack listing already active on eBay or site. */
  packActive?: boolean;
}
export type StartResult = { ok: true } | { ok: false; reason: SkipReason | "bad_source" };

/** A pack starts only after the single is live; team marks still go through the profit check later. */
export function canStart(i: StartInput): StartResult {
  if (i.source !== "team_mark" && i.source !== "profit_check") return { ok: false, reason: "bad_source" };
  if (i.packActive === true) return { ok: false, reason: "pack_already_active" };
  if (i.singleLive !== true) return { ok: false, reason: "single_not_live" };
  if (i.source === "profit_check") {
    const s = toNum(i.singleSales);
    if (s === null || s < 1) return { ok: false, reason: "no_sale" };
  }
  return { ok: true };
}

// ---------- Kind ----------

export interface KindInput {
  source: PackSource | string;
  markedKind?: PackKind | string | null;
  singleCode: string;
  /** Other member codes for a mixed pack (excluding the single). */
  mixedWith?: readonly string[] | null;
  /** Expected profit of the mixed pack per sale (USD), when known. */
  mixedProfitUsd?: number | null;
}
export interface PackMember { code: string; qty: number; }
export type KindResult = { ok: true; kind: PackKind; members: PackMember[] } | { ok: false; reason: "bad_members" };

/** Same-item 2-pack preferred. Mixed only when marked, or clearly worth it (profit at least twice the bar). Max 3 distinct members. */
export function chooseKind(i: KindInput): KindResult {
  const single = normCode(i.singleCode);
  if (!single) return { ok: false, reason: "bad_members" };
  const others = Array.from(new Set((i.mixedWith ?? []).map(normCode).filter((c) => c && c !== single)));
  const markedMixed = i.source === "team_mark" && i.markedKind === "mixed";
  const clearlyWorth = isNum(i.mixedProfitUsd) && i.mixedProfitUsd >= 2 * PROFIT_BAR_USD;
  if (others.length > 0 && (markedMixed || clearlyWorth)) {
    if (others.length + 1 > MIXED_MAX_MEMBERS) return { ok: false, reason: "bad_members" };
    return { ok: true, kind: "mixed", members: [{ code: single, qty: 1 }, ...others.map((code) => ({ code, qty: 1 }))] };
  }
  if (markedMixed) return { ok: false, reason: "bad_members" };
  return { ok: true, kind: "same_2pack", members: [{ code: single, qty: SAME_PACK_SIZE }] };
}

// ---------- Shell code ----------

/** Same-item 2-pack code is <single>B when free. Locked or taken codes return null (no reuse). */
export function shellCodeFor(singleCode: unknown, takenCodes: readonly unknown[] = []): string | null {
  const s = normCode(singleCode);
  if (!s || s.endsWith(PACK_CODE_SUFFIX)) return null;
  const code = s + PACK_CODE_SUFFIX;
  if (isLockedPack(code) || isFrozenCoin(code)) return null;
  if (takenCodes.map(normCode).includes(code)) return null;
  return code;
}

// ---------- Floor and worth ----------

export interface MemberUnitCost {
  code: string;
  qty: number;
  landedUsd: number | null | undefined;
  labelUsd?: number | null;
  weightG?: number | null;
  /** Current single price in cents (for the beats-singles check). */
  singlePriceCents?: number | null;
}

/** Sum of plan 54 hard floors per member unit. Any unknown member floor -> null (refuse). */
export function summedFloorCents(members: readonly MemberUnitCost[], channel: "ebay" | "site", adPct = 0): number | null {
  if (!members.length) return null;
  let sum = 0;
  for (const m of members) {
    const qty = toNum(m.qty);
    if (qty === null || qty < 1 || !Number.isInteger(qty)) return null;
    const f = hardFloorCents({ channel, landedUsd: m.landedUsd ?? null, labelUsd: m.labelUsd ?? null, weightG: m.weightG ?? null, adPct });
    if (f === null) return null;
    sum += f * qty;
  }
  return sum;
}

export interface WorthInput {
  packPriceCents: number;
  members: readonly MemberUnitCost[];
  /** Pack outbound label; estimated from summed member weight when missing. */
  packLabelUsd?: number | null;
  adPct?: number | null;
}
export type WorthResult =
  | { ok: true; floorCents: number; packProfitUsd: number; singlesProfitUsd: number }
  | { ok: false; reason: "floor_unknown" | "below_floor" | "not_worth_selling"; floorCents: number | null; packProfitUsd: number | null; singlesProfitUsd: number | null };

/**
 * Worth selling = price above the summed plan 54 eBay floor AND plan 15 bar:
 * expected pack profit >= $2 and at least the profit of selling the members as separate singles.
 */
export function checkWorth(i: WorthInput): WorthResult {
  const adPct = isNum(i.adPct) && i.adPct >= 0 ? i.adPct : 0;
  const floor = summedFloorCents(i.members, "ebay", adPct);
  if (floor === null) return { ok: false, reason: "floor_unknown", floorCents: null, packProfitUsd: null, singlesProfitUsd: null };
  if (!isNum(i.packPriceCents) || i.packPriceCents <= floor) {
    return { ok: false, reason: "below_floor", floorCents: floor, packProfitUsd: null, singlesProfitUsd: null };
  }
  let landed = 0, weight = 0, weightKnown = true, singles = 0, singlesKnown = true;
  for (const m of i.members) {
    landed += (m.landedUsd as number) * m.qty;
    const w = toNum(m.weightG);
    if (w === null || w <= 0) weightKnown = false; else weight += w * m.qty;
    const sp = toNum(m.singlePriceCents);
    if (sp === null || sp <= 0) { singlesKnown = false; continue; }
    const f = evaluatePriceFloor({ priceCents: sp, adPct, label: m.labelUsd ?? null, weightG: m.weightG ?? null, landed: m.landedUsd as number });
    if (f.profit === null) singlesKnown = false; else singles += f.profit * m.qty;
  }
  // Plan 65: pack label = max(weight-tier estimate, any paid pack label); missing both refuses.
  const label = conservativeLabelUsd(weightKnown ? weight : null, isNum(i.packLabelUsd) && i.packLabelUsd >= 0 ? i.packLabelUsd : null);
  if (label === null) return { ok: false, reason: "floor_unknown", floorCents: floor, packProfitUsd: null, singlesProfitUsd: null };
  const p = evaluatePriceFloor({ priceCents: i.packPriceCents, adPct, label, landed: r2(landed) });
  if (p.profit === null) return { ok: false, reason: "floor_unknown", floorCents: floor, packProfitUsd: null, singlesProfitUsd: null };
  const packProfit = r2(p.profit);
  const singlesProfit = singlesKnown ? r2(singles) : null;
  if (packProfit < Math.max(PROFIT_BAR_USD, minMarginUsd(r2(landed))) || singlesProfit === null || packProfit < singlesProfit) {
    return { ok: false, reason: "not_worth_selling", floorCents: floor, packProfitUsd: packProfit, singlesProfitUsd: singlesProfit };
  }
  return { ok: true, floorCents: floor, packProfitUsd: packProfit, singlesProfitUsd: singlesProfit };
}

// ---------- Guards ----------

export interface GuardMember {
  code: string;
  name?: string | null;
  /** Must be exactly false to pass (fail closed). */
  ebayDoNotList?: boolean | null;
  backorder?: boolean | null;
  hackOrder?: boolean | null;
  openExperiment?: boolean | null;
}
export interface GuardInput {
  packCode?: string | null;
  packTitle?: string | null;
  packDoNotList?: boolean | null;
  members: readonly GuardMember[];
  /** Item specifics values for the pack listing. */
  specifics?: readonly unknown[] | null;
}
export type GuardResult = { ok: true } | { ok: false; reason: RefuseReason; code: string | null; term?: string | null };

/** Fail-closed guards. Frozen coins, locked packs, DNL, backorder/hack-order, open experiments, VeRO-risk licensed terms. */
export function checkGuards(g: GuardInput): GuardResult {
  const codes = [normCode(g.packCode), ...g.members.map((m) => normCode(m.code))].filter(Boolean);
  for (const c of codes) if (isFrozenCoin(c)) return { ok: false, reason: "frozen_coin", code: c };
  const pc = normCode(g.packCode);
  if (pc && isLockedPack(pc)) return { ok: false, reason: "locked_pack", code: pc };
  if (!g.members.length) return { ok: false, reason: "do_not_list", code: pc || null };
  if (pc && g.packDoNotList !== false) return { ok: false, reason: "do_not_list", code: pc };
  for (const m of g.members) if (m.ebayDoNotList !== false) return { ok: false, reason: "do_not_list", code: normCode(m.code) };
  for (const m of g.members) if (m.backorder === true || m.hackOrder === true) return { ok: false, reason: "backorder", code: normCode(m.code) };
  for (const m of g.members) if (m.openExperiment === true) return { ok: false, reason: "open_experiment", code: normCode(m.code) };
  const texts: Array<[string | null, unknown]> = [[pc || null, g.packTitle], ...g.members.map((m): [string | null, unknown] => [normCode(m.code), m.name]), ...(g.specifics ?? []).map((s): [string | null, unknown] => [pc || null, s])];
  for (const [code, t] of texts) {
    const ip = matchIpRisk(t);
    if (ip.risk) return { ok: false, reason: "ip_risk", code, term: ip.term };
  }
  return { ok: true };
}

// ---------- Photos, stock, required fields ----------

/** Real member photos only (never generated). */
export function packPhotos(memberPhotoUrls: readonly unknown[] | null | undefined): string[] {
  return filterRealPhotos(memberPhotoUrls);
}

/** Pack quantity from plan 48 get_channel_sync_available_qty. Null, error or <= 0 holds. */
export function packQty(r: { data?: unknown; error?: unknown } | null | undefined): number | null {
  if (!r || r.error) return null;
  const n = toNum(Array.isArray(r.data) ? r.data[0] : r.data);
  if (n === null || n <= 0) return null;
  return Math.floor(n);
}

export const REQUIRED_FIELDS = ["title", "categoryId", "priceCents", "weightG", "condition"] as const;

export function missingRequired(f: Record<string, unknown>): string[] {
  return REQUIRED_FIELDS.filter((k) => {
    const v = f[k];
    if (k === "priceCents" || k === "weightG") { const n = toNum(v); return n === null || n <= 0; }
    return str(v) === "";
  });
}

export type HoldResult = { hold: false } | { hold: true; reason: HoldReason; detail?: string };

export function holdReason(i: { photos: readonly string[]; qty: number | null; fields: Record<string, unknown> }): HoldResult {
  if (!i.photos.length) return { hold: true, reason: "no_real_photos" };
  if (i.qty === null || i.qty <= 0) return { hold: true, reason: "no_stock" };
  const miss = missingRequired(i.fields);
  if (miss.length) return { hold: true, reason: "missing_required_field", detail: miss.join(",") };
  return { hold: false };
}

// ---------- Cap and dedupe ----------

/** At most NIGHTLY_PACK_CAP pack listings per night. */
export function capRemaining(createdTonight: number): number {
  const n = isNum(createdTonight) && createdTonight > 0 ? Math.floor(createdTonight) : 0;
  return Math.max(0, NIGHTLY_PACK_CAP - n);
}

export function easternDate(ms: number): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
}
export function holdBellDedupeKey(packKey: string, ms: number): string { return HOLD_BELL_PREFIX + ":" + str(packKey) + ":" + easternDate(ms); }
export function healthDedupeKey(ms: number): string { return HEALTH_FAIL_PREFIX + ":" + easternDate(ms); }

// ---------- One-shot decision ----------

export interface DecideInput {
  start: StartInput;
  guards: GuardInput;
  worth: WorthInput;
  photos: readonly unknown[];
  qty: { data?: unknown; error?: unknown } | null | undefined;
  fields: Record<string, unknown>;
  createdTonight: number;
}
export type Decision =
  | { action: "skip"; reason: SkipReason | "bad_source" }
  | { action: "refuse"; reason: RefuseReason; code?: string | null }
  | { action: "hold"; reason: HoldReason; detail?: string }
  | { action: "publish"; qty: number; photos: string[]; floorCents: number; packProfitUsd: number };

/** Order: start -> guards -> floor/worth -> holds -> cap. Publish without Confirm when everything passes. */
export function decidePack(i: DecideInput): Decision {
  const s = canStart(i.start);
  if (!s.ok) return { action: "skip", reason: s.reason };
  const g = checkGuards(i.guards);
  if (!g.ok) return { action: "refuse", reason: g.reason, code: g.code };
  const w = checkWorth(i.worth);
  if (!w.ok) return { action: "refuse", reason: w.reason };
  const photos = packPhotos(i.photos);
  const qty = packQty(i.qty);
  const h = holdReason({ photos, qty, fields: i.fields });
  if (h.hold) return { action: "hold", reason: h.reason, detail: h.detail };
  if (capRemaining(i.createdTonight) <= 0) return { action: "skip", reason: "cap_reached" };
  return { action: "publish", qty: qty as number, photos, floorCents: w.floorCents, packProfitUsd: w.packProfitUsd };
}

// ---------------------------------------------------------------------------
// Pack item specifics (2026-12-14 gap fix): copy the single's live eBay specifics.
// ---------------------------------------------------------------------------

export const PACK_ASPECT_SECTION = "ebay_aspect";
export const PACK_BUNDLE_ASPECTS = ["Bundle Description", "Number in Pack", "Set Includes"] as const;

export type PackAspectsResult = { ok: true; aspects: Record<string, string[]>; added: string[] } | { ok: false; reason: string };

function aspectValues(v: unknown): string[] {
  const arr = Array.isArray(v) ? v : [v];
  return arr.map((x) => (x === null || x === undefined ? "" : String(x).trim())).filter(Boolean);
}

const INACTIVE_CACHE_STATUSES = ["ended", "withdrawn", "inactive"];

/**
 * SKUs to try when copying live specifics. Parent ebay_sku / code first. A variation-group single
 * (group key or 2+ option values) then tries active cache child SKUs, then constructed child SKUs
 * (`<code>-<first 6 A-Z0-9 of the option value>`). Never invents a SKU that is not the parent, a cache
 * row, or a child of a known option value.
 */
export function specificsSkuCandidates(i: {
  ebaySku?: unknown;
  code?: unknown;
  groupKey?: unknown;
  cacheRows?: ReadonlyArray<{ ebay_sku?: unknown; listing_status?: unknown }> | null;
  variantOptionValues?: readonly unknown[] | null;
}): string[] {
  const out: string[] = [];
  const add = (v: unknown) => {
    const s = str(v);
    if (s && !out.some((x) => x.toLowerCase() === s.toLowerCase())) out.push(s);
  };
  add(i.ebaySku);
  add(i.code);
  const code = str(i.code);
  const values = (Array.isArray(i.variantOptionValues) ? i.variantOptionValues : []).map(str).filter(Boolean);
  const isGroup = !!str(i.groupKey) || values.length > 1;
  if (!isGroup) return out;
  for (const r of Array.isArray(i.cacheRows) ? i.cacheRows : []) {
    const st = str(r?.listing_status).toLowerCase();
    if (INACTIVE_CACHE_STATUSES.includes(st)) continue;
    add(r?.ebay_sku);
  }
  if (code) for (const v of values) {
    const sfx = packOptionSkuSuffix(v);
    if (sfx) add(code + "-" + sfx);
  }
  return out;
}

/** Drop the pack's variation axis (Color or Size) so one child's value is not stamped on the whole pack. */
export function omitVariationAxisFromAspects(
  aspects: Record<string, string[]> | null | undefined,
  axis: unknown,
): Record<string, string[]> {
  const src = aspects && typeof aspects === "object" ? aspects : {};
  const a = str(axis).toLowerCase();
  if (!a) return { ...src };
  const out: Record<string, string[]> = {};
  for (const [k, v] of Object.entries(src)) {
    if (k.trim().toLowerCase() === a) continue;
    out[k] = v;
  }
  return out;
}

/**
 * Keep last_result.by = revive (and plan) when a later status write would otherwise replace last_result.
 * isReviveQueuedMark only looks at last_result.by.
 */
export function preserveReviveLastResult(prev: unknown, next: Record<string, unknown>): Record<string, unknown> {
  const lr = prev && typeof prev === "object" ? prev as Record<string, unknown> : {};
  if (str(lr.by).toLowerCase() !== "revive") return next;
  const out: Record<string, unknown> = { ...next, by: "revive" };
  if (str(lr.plan)) out.plan = str(lr.plan);
  return out;
}

/**
 * Pack specifics = the single's live eBay specifics (copied as-is), with MPN set to the pack code when the single had an MPN.
 * Bundle aspects are set only when the category lists them: Bundle Description, Number in Pack, Set Includes.
 * Never adds a Brand that the single did not have. Returns ok false when the single has no specifics to copy.
 * When variationAxis is set (same-item variation pack), that axis is omitted so one child's Color or Size is not a fixed pack aspect.
 */
export function packAspectsFromSingle(i: {
  singleAspects: Record<string, unknown> | null | undefined;
  categoryAspectNames: readonly string[];
  packCode: string;
  kind: string;
  memberNames: readonly string[];
  memberQtyTotal: number;
  variationAxis?: string | null;
}): PackAspectsResult {
  const src = i.singleAspects && typeof i.singleAspects === "object" ? i.singleAspects : {};
  const copied: Record<string, string[]> = {};
  for (const [k, v] of Object.entries(src)) {
    const vals = aspectValues(v);
    if (k.trim() && vals.length) copied[k.trim()] = vals;
  }
  if (!Object.keys(copied).length) return { ok: false, reason: "single_specifics_unavailable" };
  const out = omitVariationAxisFromAspects(copied, i.variationAxis);
  if (!Object.keys(out).length) return { ok: false, reason: "single_specifics_unavailable" };
  const findKey = (name: string) => Object.keys(out).find((k) => k.toLowerCase() === name.toLowerCase());
  const mpnKey = findKey("MPN");
  if (mpnKey) out[mpnKey] = [i.packCode];
  const names = i.categoryAspectNames.map((n) => String(n ?? "").trim()).filter(Boolean);
  const catHas = (name: string) => names.some((n) => n.toLowerCase() === name.toLowerCase());
  const count = Math.max(1, Math.floor(i.memberQtyTotal || 1));
  const members = i.memberNames.map((n) => String(n ?? "").trim()).filter(Boolean);
  const added: string[] = [];
  if (catHas("Number in Pack") && !findKey("Number in Pack")) { out["Number in Pack"] = [String(count)]; added.push("Number in Pack"); }
  if (catHas("Bundle Description") && !findKey("Bundle Description")) {
    out["Bundle Description"] = [i.kind === "same_2pack" ? `${count} x ${members[0] ?? "item"}` : members.join(" + ") || `${count} items`];
    added.push("Bundle Description");
  }
  if (catHas("Set Includes") && !findKey("Set Includes")) {
    out["Set Includes"] = [i.kind === "same_2pack" ? `${count} x ${members[0] ?? "item"}` : members.join(", ") || `${count} items`];
    added.push("Set Includes");
  }
  return { ok: true, aspects: out, added };
}

/** Section rows that store pack specifics on the pack product (one row per value). */
export function packAspectSectionRows(productId: string, aspects: Record<string, string[]>): Array<{ product_id: string; section: string; content: string; position: number }> {
  const rows: Array<{ product_id: string; section: string; content: string; position: number }> = [];
  let pos = 0;
  for (const [k, vals] of Object.entries(aspects)) for (const v of vals) rows.push({ product_id: productId, section: PACK_ASPECT_SECTION, content: `${k}: ${v}`, position: pos++ });
  return rows;
}

/** Dry-run estimate before a pack shell exists: packs = min over members of floor(member available / member qty). Null if any member qty is unreadable. */
export function estimatePackQtyFromMembers(members: ReadonlyArray<{ available: unknown; qty: number }>): number | null {
  if (!members.length) return null;
  let packs: number | null = null;
  for (const m of members) {
    const a = toNum(m.available);
    const q = toNum(m.qty);
    if (a === null || q === null || q <= 0) return null;
    const n = Math.floor(Math.max(0, a) / q);
    packs = packs === null ? n : Math.min(packs, n);
  }
  return packs;
}

// ---------------------------------------------------------------------------
// brain/63-activity-choices phase 3: true hold reasons (no fake "missing field").
// ---------------------------------------------------------------------------

/**
 * 0 active variants = no_stock. 1 active variant = a single pack (null). 2+ active variants on a same-item
 * pack are listed as a variation pack (one option per color or size) instead of holding. Mixed packs with
 * a multi-variant member still hold as variation_pack_needed.
 */
export function variantPackReason(code: unknown, activeVariants: number, kind: PackKind | string = "same_2pack"): { reason: HoldReason; detail: string } | null {
  const n = isNum(activeVariants) ? Math.max(0, Math.floor(activeVariants)) : 0;
  if (n === 1) return null;
  if (n === 0) return { reason: "no_stock", detail: normCode(code) + " has no active variant" };
  if (kind === "mixed") {
    return { reason: "variation_pack_needed", detail: normCode(code) + " has " + n + " active variants; a mixed pack cannot list those as one variation option" };
  }
  return null;
}

/** First 6 A-Z0-9 of an option value, matching plan 28 groupVariantSku. */
export function packOptionSkuSuffix(value: unknown): string {
  return str(value).toUpperCase().replace(/[^A-Z0-9]/g, "").substring(0, 6);
}

/** Packs one variant can make: floor(available / pack size). Null when qty is unreadable. Never invents stock. */
export function packsFromAvailable(available: unknown, packSize: number = SAME_PACK_SIZE): number | null {
  const a = toNum(available);
  const q = toNum(packSize);
  if (a === null || q === null || q <= 0) return null;
  return Math.floor(Math.max(0, a) / q);
}

export interface PackOptionInput {
  id?: unknown;
  option_name?: unknown;
  option_value?: unknown;
  is_active?: unknown;
  available?: unknown;
  preview_image_url?: unknown;
}

export interface PackOption {
  variantId: string;
  optionName: string;
  optionValue: string;
  skuSuffix: string;
  packs: number | null;
  previewImageUrl: string | null;
}

export type SamePackPlan =
  | { ok: true; mode: "single" | "group"; options: PackOption[]; buyable: PackOption[]; totalPacks: number | null }
  | { ok: false; reason: HoldReason; detail: string };

/**
 * Same-item pack options from the single's active variants. One option per color or size.
 * An option with 0 packs is kept on the shell but is not buyable. Total packs is the sum of option packs.
 */
export function planSamePackOptions(code: unknown, variants: readonly PackOptionInput[] | null | undefined, packSize: number = SAME_PACK_SIZE): SamePackPlan {
  const active = (Array.isArray(variants) ? variants : []).filter((v) => v && v.is_active !== false);
  if (!active.length) return { ok: false, reason: "no_stock", detail: normCode(code) + " has no active variant" };
  const options: PackOption[] = [];
  if (active.length === 1) {
    const packs = packsFromAvailable(active[0].available, packSize);
    options.push({
      variantId: str(active[0].id), optionName: str(active[0].option_name) || "Pack", optionValue: str(active[0].option_value) || "2-Pack",
      skuSuffix: "", packs, previewImageUrl: str(active[0].preview_image_url) || null,
    });
    return { ok: true, mode: "single", options, buyable: packs !== null && packs > 0 ? options : [], totalPacks: packs };
  }
  const names = new Set(active.map((v) => str(v.option_name).toLowerCase() || "color"));
  if (names.size > 1) {
    return { ok: false, reason: "variation_pack_needed", detail: normCode(code) + " variants use mixed option names; a variation pack needs one option name (color or size)" };
  }
  const seen = new Set<string>();
  const optionName = str(active[0].option_name) || "Color";
  for (const v of active) {
    const value = str(v.option_value);
    const sfx = packOptionSkuSuffix(value);
    if (!value || !sfx) return { ok: false, reason: "variation_pack_needed", detail: normCode(code) + " has a variant with no option value" };
    if (seen.has(sfx)) return { ok: false, reason: "variation_pack_needed", detail: normCode(code) + " variant SKU suffix collision on " + sfx };
    seen.add(sfx);
    options.push({
      variantId: str(v.id), optionName, optionValue: value, skuSuffix: sfx,
      packs: packsFromAvailable(v.available, packSize), previewImageUrl: str(v.preview_image_url) || null,
    });
  }
  if (options.some((o) => o.packs === null)) {
    return { ok: false, reason: "no_stock", detail: normCode(code) + " variant pack qty is unreadable" };
  }
  const buyable = options.filter((o) => (o.packs ?? 0) > 0);
  const totalPacks = options.reduce((s, o) => s + (o.packs ?? 0), 0);
  if (!buyable.length) return { ok: false, reason: "no_stock", detail: normCode(code) + " has no variant with enough stock for one " + packSize + "-pack" };
  return { ok: true, mode: buyable.length >= 2 ? "group" : "single", options, buyable, totalPacks };
}

/** Activity propose line for a remaining hold: the real reason, never the generic missing-piece sentence. */
export function holdProposeText(reason: unknown, detail?: unknown): string {
  const r = str(reason);
  const d = str(detail);
  const retry = " The 5:30 AM ET run retries.";
  if (r === "no_real_photos") return "Add real photos of this item (never generated images)." + retry;
  if (r === "no_stock") return (d || "Restock so at least one pack can be made from current stock.") + retry;
  if (r === "missing_required_field") return "Fill the missing listing field" + (d ? " (" + d + ")" : "") + "." + retry;
  if (r === "variation_pack_needed") return (d || "This pack still needs a variation listing, one option per color or size.") + retry;
  if (r === "pack_qty_unsynced") return (d || "Pack quantity is not synced yet even though members have stock.") + retry;
  return (d || r || "The pack is waiting on a remaining hold.") + retry;
}

/**
 * Pack stock hold with the true reason. Plan 48 pack qty > 0 -> null (no hold). Pack qty 0 while the members could
 * fill packs -> pack_qty_unsynced (virtual bundle not live yet); members really empty -> no_stock. Never lists at 0.
 */
export function packStockHold(packQty: number | null, memberEstimate: number | null): { reason: HoldReason; detail: string } | null {
  if (packQty !== null && packQty > 0) return null;
  if (memberEstimate !== null && memberEstimate > 0) {
    return { reason: "pack_qty_unsynced", detail: "members cover " + memberEstimate + " pack(s) but plan 48 pack qty is 0 (virtual bundle not counted yet)" };
  }
  return { reason: "no_stock", detail: "members have no sellable stock for a pack" };
}
