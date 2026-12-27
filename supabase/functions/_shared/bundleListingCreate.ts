// KK Brain bundle listing create -- shell, publish, holds and nightly (brain/53-bundle-listing-create phase 4).
// Used by brain-safe-act mode bundle_create_auto (runBundleCreateAuto) and brain-ebay-pulse mode
// bundle_listing_create (runBundleListingCreatePulse).
// No Deno, no URL imports, no node: imports. The Supabase client, insertDecision and the plan 52 publish
// step (brain-safe-act handleListingCreateAuto) are injected by the caller, so this file stays testable in Node.
// Pure pack rules live in ./bundleListingCreateCore.ts and are reused here, never re-implemented.
// Never ends, withdraws, reprices or relists a listing. eBay + KK site only (never Amazon).

import { conservativeLabelUsd, conservativeLandedUsd, orderLineCpiUsd } from "./brainPriceFloor.ts";
import { loadPaidLabelBySku, paidLabelForSku } from "./brainPaidLabel.ts";
import { closeResolvedBundleArtifacts } from "./bundleListingCleanup.ts";
import {
  BUNDLE_LISTING_ACT,
  BUNDLE_LISTING_FLAG,
  BUNDLE_LISTING_MODE,
  BUNDLE_LISTING_THEME,
  HEALTH_FAIL_PREFIX,
  NIGHTLY_PACK_CAP,
  chooseKind,
  decidePack,
  easternDate,
  healthDedupeKey,
  holdBellDedupeKey,
  isFrozenCoin,
  isLockedPack,
  normCode,
  estimatePackQtyFromMembers,
  packQty,
  packStockHold,
  variantPackReason,
  planSamePackOptions,
  holdProposeText,
  packAspectsFromSingle,
  packAspectSectionRows,
  PACK_ASPECT_SECTION,
  preserveReviveLastResult,
  specificsSkuCandidates,
  shellCodeFor,
  type Decision,
  type GuardMember,
  type MemberUnitCost,
  type PackKind,
} from "./bundleListingCreateCore.ts";
// brain/66-listing-diagnosis-agent phase 12: pack creates run only for the single's reviewed pack lever.
import { diagnosisEasternDate, gateMultiBuyPackWrites, loadMultiBuyPackDiagnoses } from "./listingDiagnosisMultiBuyPackConsumer.ts";

// ---------- Constants ----------

export const BUNDLE_CREATE_AUTO_MODE = BUNDLE_LISTING_ACT; // "bundle_create_auto" on brain-safe-act
export const PULSE_MODE = BUNDLE_LISTING_MODE; // "bundle_listing_create" on brain-ebay-pulse
export const CRON_JOB_NAME = "brain-bundle-listing-create-daily";
export const CRON_SCHEDULE = "30 9,10 * * *";
export const NIGHTLY_RUN_HOUR_ET = 5;
export const CRON_TIMEOUT_MS = 120_000;
/** brain-ebay-pulse -> brain-safe-act call budget (under the 120000 ms cron timeout). */
export const PULSE_CALL_TIMEOUT_MS = 110_000;
/** Pack price = 90% of the singles bought separately, rounded down to x.99 (then checked against the floor). */
export const PACK_PRICE_FACTOR = 0.9;
export const PROFIT_CHECK_LOOKBACK_DAYS = 90;
/** Candidates looked at per run (marks first, then profit-check singles). */
export const CANDIDATE_POOL = 8;
/** A profit-check single with a closed mark row (refused / skipped / published) is not re-tried for this long. */
export const RECHECK_DAYS = 14;
export const ACTOR = "brain-bundle-listing-create";
export const QTY_RPC = "get_channel_sync_available_qty";
export const MARKS_TABLE = "brain_bundle_pack_marks";
export const OPEN_MARK_STATUSES: readonly string[] = ["marked", "checking", "held"];
export const OPEN_EXPERIMENT_STATUSES: readonly string[] = ["proposed", "active"];
/** A pack mark queued by Revive (plan 58 queueReviveBundleMark writes last_result.by = "revive"). */
export function isReviveQueuedMark(m: { last_result?: unknown }): boolean {
  const lr = m?.last_result && typeof m.last_result === "object" ? (m.last_result as Record<string, unknown>) : {};
  return str(lr.by).toLowerCase() === "revive";
}
/**
 * Justin 2026-12-23: a queued Revive pack mark bypasses only the diagnosed pack-lever routing
 * (reviewed lever not pack, e.g. healthy / category). Diagnosis holds, protected, frozen, family freeze and
 * open-experiment skips still apply, and processCandidate keeps do-not-list, stock, floor and profit guards.
 */
export function reviveMarkBypassesDiagnosis(c: { reviveQueued?: boolean }, diagnosis: { held: unknown }, skipReason: string | undefined): boolean {
  return c.reviveQueued === true && !diagnosis.held && typeof skipReason === "string" && skipReason.startsWith("lever_");
}
/** Revive's own proposed bundle row for the single is the queued pack request, not a blocking experiment (same rule as listingDiagnosisMode.ts). */
export function isReviveBundleQueueRow(e: { status?: unknown; lever?: unknown; policy_flags?: unknown }): boolean {
  if (String(e?.status ?? "").trim() !== "proposed" || String(e?.lever ?? "").trim() !== "bundle") return false;
  const f = e?.policy_flags && typeof e.policy_flags === "object" ? (e.policy_flags as Record<string, unknown>) : {};
  return f.revive === true && f.revive_route === "plan53_bundle_mark";
}
export const EBAY_TITLE_MAX = 80;
const LIVE_STATUSES = ["active", "listed", "published"];

// ---------- Small pure helpers (exported for the selftest) ----------

function str(v: unknown): string {
  return v === null || v === undefined ? "" : String(v).trim();
}
function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}
function errMsg(e: unknown): string {
  if (e && typeof e === "object" && "message" in e) return String((e as { message: unknown }).message);
  return String(e);
}
function clip(s: string, n: number): string {
  return s.length <= n ? s : s.slice(0, n);
}

export function easternHour(nowMs: number): number {
  return Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", hourCycle: "h23" }).format(new Date(nowMs)));
}

/** The cron fires at 09:30 and 10:30 UTC; only the one that is 5 AM ET runs. dry_run and force skip the guard. */
export function shouldRunAtHour(nowMs: number, opts: { dryRun?: boolean; force?: boolean } = {}): boolean {
  if (opts.dryRun === true || opts.force === true) return true;
  return easternHour(nowMs) === NIGHTLY_RUN_HOUR_ET;
}

export function isLiveStatus(status: unknown): boolean {
  return LIVE_STATUSES.includes(str(status).toLowerCase());
}

/** Single price in cents: eBay price first, then the site price. */
export function singlePriceCents(p: Record<string, unknown> | null | undefined): number | null {
  const c = num(p?.ebay_price_cents);
  if (c !== null && c > 0) return Math.round(c);
  const usd = num(p?.price);
  return usd !== null && usd > 0 ? Math.round(usd * 100) : null;
}

/** Landed cost per unit (USD): variant unit_cost_override_cents, else product unit_cost. Unknown -> null (refuse). */
export function landedUsd(p: Record<string, unknown> | null | undefined, v?: Record<string, unknown> | null): number | null {
  const productCpi = orderLineCpiUsd(p?.unit_cost, null, p?.weight_g);
  const variantCpi = v ? orderLineCpiUsd(p?.unit_cost, v.unit_cost_override_cents, v.weight_g_override ?? p?.weight_g) : null;
  return conservativeLandedUsd(p ?? null, v ? [v] : []) ?? productCpi ?? variantCpi;
}

/** 90% of the singles total, rounded down to x.99. Any unknown single price -> null. */
export function packPriceCents(members: readonly MemberUnitCost[]): number | null {
  if (!members.length) return null;
  let total = 0;
  for (const m of members) {
    const sp = num(m.singlePriceCents);
    if (sp === null || sp <= 0) return null;
    total += sp * m.qty;
  }
  const dollars = Math.floor((total * PACK_PRICE_FACTOR) / 100);
  const cents = dollars * 100 - 1;
  return cents > 0 ? cents : null;
}

/** Pack title within the eBay 80-character limit (word boundary). */
export function packTitle(kind: PackKind, names: readonly string[], qty = 2): string {
  const clean = names.map((n) => str(n).replace(/\s+/g, " ")).filter(Boolean);
  const raw = kind === "same_2pack" ? `${qty}-Pack ${clean[0] ?? ""}` : `Bundle of ${clean.length}: ${clean.join(" + ")}`;
  if (raw.length <= EBAY_TITLE_MAX) return raw.trim();
  const cut = raw.slice(0, EBAY_TITLE_MAX);
  const sp = cut.lastIndexOf(" ");
  return (sp > 20 ? cut.slice(0, sp) : cut).trim();
}

/** Mixed pack code: <single>-<other numbers>B (like KK-0067-0069B). Frozen or locked codes -> null. */
export function mixedPackCode(single: unknown, others: readonly unknown[]): string | null {
  const s = normCode(single);
  const rest = others.map(normCode).filter((c) => c && c !== s).map((c) => c.replace(/^KK-/, ""));
  if (!s || !rest.length) return null;
  const code = `${s}-${rest.join("-")}B`;
  if (isFrozenCoin(code) || isLockedPack(code)) return null;
  return code;
}

export function slugFor(code: string, title: string): string {
  const base = `${code} ${title}`.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return clip(base, 90).replace(/-+$/g, "");
}


// ---------------------------------------------------------------------------
// Specifics gap fix (2026-12-14): copy the single's live eBay item specifics onto the pack shell.
// ---------------------------------------------------------------------------

function aspectsPresent(a: Record<string, unknown> | null | undefined): a is Record<string, unknown> {
  return !!a && typeof a === "object" && Object.keys(a).length > 0;
}

async function readAspectsForSku(deps: BundleAutoDeps, sku: string): Promise<Record<string, unknown> | null> {
  if (!deps.readItem || !sku) return null;
  try {
    const r = await deps.readItem(sku);
    return r.ok && aspectsPresent(r.aspects) ? r.aspects : null;
  } catch {
    return null;
  }
}

/** Exported for the selftest. Parent SKU first; variation-group singles fall back to a child inventory SKU. */
export async function loadPackSpecifics(
  // deno-lint-ignore no-explicit-any
  service: any, deps: BundleAutoDeps, single: Record<string, unknown>, shell: Record<string, unknown> | null,
  packCode: string, kind: { kind: string; members: Array<{ code: string; qty: number }> }, memberProducts: Record<string, unknown>[],
  variationAxis?: string | null,
): Promise<{ ok: true; aspects: Record<string, string[]>; added: string[] } | { ok: false; reason: string }> {
  let singleAspects: Record<string, unknown> | null = null;
  const parentSku = str(single.ebay_sku) || str(single.code);
  if (parentSku) singleAspects = await readAspectsForSku(deps, parentSku);
  if (!singleAspects) {
    // Variation groups have no inventory item on the parent code (KK-0014 404s); child SKUs do.
    let cacheRows: Array<{ ebay_sku?: unknown; listing_status?: unknown }> = [];
    let variantOptionValues: unknown[] = [];
    try {
      if (single.id) {
        const cache = await service.from("ebay_listing_inventory_cache").select("ebay_sku, listing_status").eq("product_id", single.id);
        if (!cache.error && Array.isArray(cache.data)) cacheRows = cache.data;
        const vr = await service.from("product_variants").select("option_value, is_active").eq("product_id", single.id);
        if (!vr.error && Array.isArray(vr.data)) {
          variantOptionValues = vr.data.filter((v: { is_active?: unknown }) => v.is_active !== false).map((v: { option_value?: unknown }) => v.option_value);
        }
      }
    } catch { /* keep parent miss; children stay empty */ }
    const childSkus = specificsSkuCandidates({
      ebaySku: single.ebay_sku, code: single.code, groupKey: single.ebay_item_group_key,
      cacheRows, variantOptionValues,
    }).filter((s) => s.toLowerCase() !== parentSku.toLowerCase());
    for (const sku of childSkus) {
      singleAspects = await readAspectsForSku(deps, sku);
      if (singleAspects) break;
    }
  }
  if (!singleAspects && shell?.id) {
    // Fall back to specifics already stored on the pack shell.
    const ex = await service.from("product_section_items").select("content").eq("product_id", shell.id).eq("section", PACK_ASPECT_SECTION);
    const stored: Record<string, string[]> = {};
    for (const r of ex.data || []) { const m = /^([^:]{1,65})\s*:\s*(.+)$/.exec(str(r.content)); if (m) (stored[m[1].trim()] ||= []).push(m[2].trim()); }
    if (Object.keys(stored).length) singleAspects = stored;
  }
  let names: string[] = [];
  const cat = str(single.ebay_category_id);
  if (cat) {
    const cc = await service.from("ebay_category_cache").select("aspects").eq("category_id", cat).maybeSingle();
    const arr = Array.isArray(cc.data?.aspects) ? cc.data.aspects : [];
    // deno-lint-ignore no-explicit-any
    names = arr.map((a: any) => str(a?.name ?? a?.localizedAspectName)).filter(Boolean);
  }
  const nameOf = new Map(memberProducts.map((p) => [normCode(p.code), str(p.name)]));
  const memberNames = kind.members.map((m) => nameOf.get(normCode(m.code)) || m.code);
  const memberQtyTotal = kind.members.reduce((s, m) => s + (Number(m.qty) || 0), 0);
  return packAspectsFromSingle({ singleAspects, categoryAspectNames: names, packCode, kind: kind.kind, memberNames, memberQtyTotal, variationAxis: variationAxis || null });
}

// deno-lint-ignore no-explicit-any
async function writePackSpecifics(service: any, packProductId: string, aspects: Record<string, string[]>): Promise<string | null> {
  const del = await service.from("product_section_items").delete().eq("product_id", packProductId).eq("section", PACK_ASPECT_SECTION);
  if (del.error) return errMsg(del.error);
  const rows = packAspectSectionRows(packProductId, aspects);
  if (!rows.length) return null;
  const ins = await service.from("product_section_items").insert(rows);
  return ins.error ? errMsg(ins.error) : null;
}

export interface ShellMember { productId: string; variantId: string; qty: number }

/** Missing pack product row (inactive until publish; do-not-list false only after every member passed the guards). */
export function buildShellProduct(i: {
  packCode: string;
  title: string;
  priceCents: number;
  landedUsdSum: number;
  weightGSum: number | null;
  ebayCategoryId: unknown;
  categoryId: unknown;
  photos: readonly string[];
}): Record<string, unknown> {
  return {
    code: i.packCode,
    name: i.title,
    slug: slugFor(i.packCode, i.title),
    price: Math.round(i.priceCents) / 100,
    ebay_price_cents: Math.round(i.priceCents),
    unit_cost: Math.round(i.landedUsdSum * 100) / 100,
    weight_g: i.weightGSum,
    ebay_category_id: str(i.ebayCategoryId) || null,
    category_id: str(i.categoryId) || null,
    primary_image_url: i.photos[0] ?? null,
    catalog_image_url: i.photos[0] ?? null,
    ebay_do_not_list: false,
    site_only_backorder: false,
    is_active: false,
  };
}

/** The one pack variant. stock stays 0: pack stock comes only from the virtual bundle rules (plan 48 sync). */
export function buildShellVariant(productId: string, packCode: string, kind: PackKind, landedUsdSum: number): Record<string, unknown> {
  return {
    product_id: productId,
    option_name: "Pack",
    option_value: kind === "same_2pack" ? "2-Pack" : "Bundle",
    sku: packCode,
    stock: 0,
    is_active: true,
    is_default: true,
    sort_order: 0,
    unit_cost_override_cents: Math.round(landedUsdSum * 100),
  };
}

/** One pack option for a variation pack (color or size). SKU is <pack>-<suffix>; stock stays 0. */
export function buildShellOptionVariant(
  productId: string, packCode: string, option: { optionName: string; optionValue: string; skuSuffix: string; previewImageUrl?: string | null },
  landedUsdSum: number, sortOrder: number, isDefault: boolean,
): Record<string, unknown> {
  return {
    product_id: productId,
    option_name: option.optionName,
    option_value: option.optionValue,
    sku: packCode + "-" + option.skuSuffix,
    stock: 0,
    is_active: true,
    is_default: isDefault,
    sort_order: sortOrder,
    unit_cost_override_cents: Math.round(landedUsdSum * 100),
    preview_image_url: option.previewImageUrl || null,
  };
}

/** Active virtual_bundle rules: one row per component variant (repeated members are summed). */
export function buildBundleRules(packVariantId: string, members: readonly ShellMember[]): Record<string, unknown>[] {
  const byVariant = new Map<string, number>();
  for (const m of members) {
    if (!m.variantId || m.variantId === packVariantId) continue;
    byVariant.set(m.variantId, (byVariant.get(m.variantId) ?? 0) + m.qty);
  }
  return [...byVariant.entries()].map(([variantId, qty]) => ({
    bundle_variant_id: packVariantId,
    component_variant_id: variantId,
    component_qty: qty,
    rule_type: "virtual_bundle",
    is_active: true,
    notes: "brain/53 bundle listing create",
  }));
}

/** One brain-safe-act listing_create_auto reply -> published / held / skipped / refused / error. */
export function classifyPublish(r: { http: number | null; body: Record<string, unknown> | null } | null | undefined): {
  outcome: "published" | "held" | "skipped" | "refused" | "error";
  reason: string | null;
} {
  if (!r || !r.body) return { outcome: "error", reason: "no_response" };
  const b = r.body;
  const outcome = str(b.outcome);
  const reason = str(b.reason) || str(b.error) || null;
  if (outcome === "published") return { outcome: "published", reason };
  if (outcome === "held") return { outcome: "held", reason };
  if (outcome === "skipped") return { outcome: "skipped", reason };
  if (b.ok === false && reason && r.http !== null && r.http < 500) return { outcome: "refused", reason };
  return { outcome: "error", reason: reason || (r.http ? "http_" + r.http : "error") };
}

/** Mark status for a decision (refusals are stored; a cap skip leaves an open mark open). */
export function markStatusFor(d: Decision): string | null {
  if (d.action === "refuse") return "refused";
  if (d.action === "hold") return "held";
  if (d.action === "skip") return d.reason === "cap_reached" ? null : "skipped";
  return "checking";
}

// ---------- Settings gate ----------

export interface GateRow { acts_enabled?: unknown; act_type_enabled?: unknown; daily_caps?: unknown }
export type BundleGate = { ok: true; cap: number } | { ok: false; code: string; reason: string };

/** Kill switch, act_type_enabled.bundle_listing_auto (is_test smoke skips only the flag), daily cap (never above 2). */
export function bundleGate(row: GateRow | null | undefined, opts: { isTest: boolean }): BundleGate {
  if (!row) return { ok: false, code: "settings_unavailable", reason: "brain_settings could not be read." };
  if (row.acts_enabled !== true) return { ok: false, code: "kill_switch_off", reason: "Brain acts are off (kill switch)." };
  const flags = row.act_type_enabled && typeof row.act_type_enabled === "object" ? row.act_type_enabled as Record<string, unknown> : {};
  if (!opts.isTest && flags[BUNDLE_LISTING_FLAG] !== true) {
    return { ok: false, code: "act_type_disabled", reason: `act_type_enabled.${BUNDLE_LISTING_FLAG} is not true.` };
  }
  const caps = row.daily_caps && typeof row.daily_caps === "object" ? row.daily_caps as Record<string, unknown> : {};
  const c = num(caps[BUNDLE_LISTING_FLAG]);
  if (c === null || c < 0) return { ok: false, code: "daily_cap_unconfigured", reason: `daily_caps.${BUNDLE_LISTING_FLAG} is not set.` };
  return { ok: true, cap: Math.min(NIGHTLY_PACK_CAP, Math.floor(c)) };
}

// ---------- I/O (injected client) ----------

// deno-lint-ignore no-explicit-any
type Svc = any;
// deno-lint-ignore no-explicit-any
type InsertDecision = (service: any, row: Record<string, unknown>) => Promise<{ id: string | null } | { id?: string | null }>;

export interface BundleAutoDeps {
  /** brain-safe-act handleListingCreateAuto for the pack product (plan 52 path; pack bypasses go-live only). */
  publish: (packProductId: string, opts: { isTest: boolean }) => Promise<{ http: number | null; body: Record<string, unknown> | null }>;
  insertDecision?: InsertDecision;
  nowMs?: number;
  /** Read-only eBay inventory item read (ebay-manage-listing get_item) for the single's live specifics. */
  readItem?: (sku: string) => Promise<{ ok: boolean; aspects: Record<string, unknown> | null }>;
}

interface Candidate {
  markId: string | null;
  singleProductId: string;
  source: "team_mark" | "profit_check";
  markedKind: string | null;
  memberIds: string[];
  singleSales: number | null;
  /** Queued by Revive (plan 58): last_result.by = revive. */
  reviveQueued?: boolean;
  /** Last mark last_result, so later writes can keep by = revive. */
  lastResult?: unknown;
}

interface Item {
  single: string | null;
  pack_code: string | null;
  source: string;
  outcome: string;
  reason?: string | null;
  detail?: string | null;
  price_cents?: number | null;
  floor_cents?: number | null;
  qty?: number | null;
  shell?: string | null;
  specifics?: Record<string, unknown> | null;
  bell?: boolean;
}

async function writeBell(service: Svc, deps: BundleAutoDeps, i: {
  packKey: string; sku: string | null; reason: string; detail: string | null; isTest: boolean; nowMs: number;
}): Promise<boolean> {
  const dedupeKey = holdBellDedupeKey(i.packKey, i.nowMs);
  const title = `Bundle pack ${i.packKey} is on hold`;
  const detail = clip(`The automatic bundle listing for ${i.packKey} is waiting: ${i.reason}${i.detail ? " (" + i.detail + ")" : ""}.`, 900);
  const propose = holdProposeText(i.reason, i.detail);
  try {
    // brain/63 phase 3: one live hold row per pack. A later day updates the open hold (history kept), not a new copy.
    const nowIso = new Date(i.nowMs).toISOString();
    // Leave off / Deny snoozes <sku>|bundle_draft 14 days (fails open when the snooze table is not applied).
    if (i.sku && !i.isTest) {
      const sz = await service.from("brain_choice_snoozes").select("snooze_key").eq("snooze_key", String(i.sku).toUpperCase() + "|" + BUNDLE_LISTING_THEME).gt("until", nowIso).limit(1);
      if (!sz.error && Array.isArray(sz.data) && sz.data.length) return false;
    }
    const ob = await service.from("brain_notifications").select("id, decision_id, title, detail, payload, created_at")
      .eq("theme", BUNDLE_LISTING_THEME).eq("payload->>item_id", i.packKey).eq("payload->>kind", "bundle_listing_hold")
      .is("dismissed_at", null).is("acted_at", null).order("created_at", { ascending: false }).limit(1);
    const cur = !ob.error && Array.isArray(ob.data) && ob.data.length ? ob.data[0] : null;
    if (cur && !i.isTest) {
      const prev = cur.payload && typeof cur.payload === "object" ? cur.payload : {};
      const hist = Array.isArray(prev.history) ? prev.history : [];
      const changed = cur.title !== title || cur.detail !== detail;
      const payload = { ...prev, reason: i.reason, detail: i.detail, history: changed ? [{ at: cur.created_at ?? null, title: cur.title ?? null, detail: cur.detail ?? null }, ...hist].slice(0, 10) : hist, last_seen: nowIso };
      const up = await service.from("brain_notifications").update({ title, detail, propose, payload, created_at: nowIso, created_for_date: easternDate(i.nowMs) }).eq("id", cur.id);
      if (!up.error && cur.decision_id) await service.from("brain_decisions").update({ ts: nowIso, proposal: propose, rationale: detail }).eq("id", cur.decision_id).eq("status", "proposed");
      if (!up.error) return false;
    }
    let decisionId: string | null = null;
    if (deps.insertDecision) {
      const res = await deps.insertDecision(service, {
        actor: ACTOR, lever: "new_bundle", usage_class: "light", status: "proposed", platform: "ebay",
        dedupe_key: dedupeKey, issue_key: "bundle-listing-create-hold:" + i.packKey, proposal: propose, rationale: detail,
        metrics_before: { plan: "brain/53", reason: i.reason, detail: i.detail, is_test: i.isTest },
      });
      decisionId = (res && typeof res.id === "string") ? res.id : null;
    }
    const { data, error } = await service.from("brain_notifications").upsert({
      dedupe_key: dedupeKey, theme: BUNDLE_LISTING_THEME, severity: "info", sku: i.sku, title, detail, propose,
      created_for_date: easternDate(i.nowMs), decision_id: decisionId,
      payload: { item_id: i.packKey, kind: "bundle_listing_hold", plan: "brain/53", propose_only: true, reason: i.reason, detail: i.detail, is_test: i.isTest },
    }, { onConflict: "dedupe_key", ignoreDuplicates: true }).select("dedupe_key");
    return !error && Array.isArray(data) && data.length > 0;
  } catch {
    return false;
  }
}

/** One health note per Eastern day for a failed run (dedupe bundle-listing-create-fail:<eastern_date>). Never throws. */
export async function writeBundleHealthNote(service: Svc, insertDecision: InsertDecision | undefined, failures: readonly string[], nowMs: number): Promise<{ written: boolean; dedupe_key: string; error: string | null }> {
  const dedupeKey = healthDedupeKey(nowMs);
  const list = failures.map((f) => clip(f, 160)).slice(0, 10);
  const title = "Bundle listing create needs a look";
  const detail = clip("The automatic bundle pack run hit a problem: " + list.join("; "), 900);
  const propose = "Check brain_bundle_pack_marks (last_result) and the brain-safe-act bundle_create_auto logs; fix, then let the 5:30 AM ET run retry.";
  try {
    let decisionId: string | null = null;
    if (insertDecision) {
      const res = await insertDecision(service, {
        actor: ACTOR, lever: "health", usage_class: "light", status: "proposed", platform: "ebay",
        dedupe_key: dedupeKey, issue_key: HEALTH_FAIL_PREFIX, proposal: propose, rationale: detail,
        metrics_before: { plan: "brain/53", failures: list },
      });
      decisionId = (res && typeof res.id === "string") ? res.id : null;
    }
    const { data, error } = await service.from("brain_notifications").upsert({
      dedupe_key: dedupeKey, theme: "health", severity: "action", sku: null, title, detail, propose,
      created_for_date: easternDate(nowMs), decision_id: decisionId,
      payload: { item_id: HEALTH_FAIL_PREFIX, propose_only: true, plan: "brain/53", failures: list },
    }, { onConflict: "dedupe_key", ignoreDuplicates: true }).select("dedupe_key");
    if (error) return { written: false, dedupe_key: dedupeKey, error: errMsg(error) };
    return { written: Array.isArray(data) && data.length > 0, dedupe_key: dedupeKey, error: null };
  } catch (e) {
    return { written: false, dedupe_key: dedupeKey, error: errMsg(e) };
  }
}

async function countPublishedTonight(service: Svc, nowMs: number): Promise<number | null> {
  const since = new Date(nowMs - 36 * 3600 * 1000).toISOString();
  const r = await service.from(MARKS_TABLE).select("id, updated_at").in("status", ["created", "published"]).gte("updated_at", since);
  if (r.error) return null;
  const today = easternDate(nowMs);
  // deno-lint-ignore no-explicit-any
  return (r.data || []).filter((m: any) => easternDate(Date.parse(m.updated_at)) === today).length;
}

async function loadCandidates(service: Svc, b: Record<string, unknown>, nowMs: number, failures: string[]): Promise<Candidate[]> {
  const out: Candidate[] = [];
  const markId = str(b.mark_id);
  let mq = service.from(MARKS_TABLE).select("id, single_product_id, member_product_ids, kind, source, status, last_result");
  mq = markId ? mq.eq("id", markId) : mq.in("status", [...OPEN_MARK_STATUSES]).order("created_at", { ascending: true }).limit(CANDIDATE_POOL);
  const marks = await mq;
  if (marks.error) failures.push("marks_read: " + errMsg(marks.error));
  for (const m of (marks.data || [])) {
    if (!OPEN_MARK_STATUSES.includes(str(m.status))) continue;
    out.push({
      markId: m.id, singleProductId: m.single_product_id, source: m.source === "profit_check" ? "profit_check" : "team_mark",
      markedKind: str(m.kind) || null, memberIds: Array.isArray(m.member_product_ids) ? m.member_product_ids : [], singleSales: null,
      reviveQueued: isReviveQueuedMark(m), lastResult: m.last_result,
    });
  }
  // Profit-check marks (held/checking from an earlier night) still need their single's sale count.
  const needSales = out.some((c) => c.source === "profit_check");
  if ((markId || out.length >= CANDIDATE_POOL) && !needSales) return out.slice(0, CANDIDATE_POOL);

  // Profit check: live singles with at least one non-cancelled eBay sale in the lookback window.
  const since = new Date(nowMs - PROFIT_CHECK_LOOKBACK_DAYS * 86400 * 1000).toISOString();
  const sales = await service.from("v_ebay_product_recent_sales").select("product_code, quantity").gte("sold_at", since).limit(1000);
  if (sales.error) { failures.push("sales_read: " + errMsg(sales.error)); return out; }
  const soldBy = new Map<string, number>();
  for (const s of (sales.data || [])) {
    const c = normCode(s.product_code);
    if (!c || c.endsWith("B") || isFrozenCoin(c) || isLockedPack(c)) continue;
    soldBy.set(c, (soldBy.get(c) ?? 0) + Math.max(1, num(s.quantity) ?? 1));
  }
  if (needSales) {
    const pm = await service.from("products").select("id, code").in("id", out.filter((c) => c.source === "profit_check").map((c) => c.singleProductId));
    if (pm.error) failures.push("mark_products_read: " + errMsg(pm.error));
    // deno-lint-ignore no-explicit-any
    const codeById = new Map<string, string>((pm.data || []).map((p: any) => [p.id, normCode(p.code)]));
    for (const c of out) if (c.source === "profit_check" && c.singleSales == null) c.singleSales = soldBy.get(codeById.get(c.singleProductId) ?? "") ?? 0;
  }
  if (markId || out.length >= CANDIDATE_POOL) return out.slice(0, CANDIDATE_POOL);
  const codes = [...soldBy.keys()];
  if (!codes.length) return out;
  const prods = await service.from("products").select("id, code, ebay_status, ebay_do_not_list, site_only_backorder")
    .in("code", codes).eq("ebay_do_not_list", false).eq("site_only_backorder", false);
  if (prods.error) { failures.push("products_read: " + errMsg(prods.error)); return out; }
  // deno-lint-ignore no-explicit-any
  const live = (prods.data || []).filter((p: any) => isLiveStatus(p.ebay_status));
  if (!live.length) return out;
  const recent = await service.from(MARKS_TABLE).select("single_product_id, status, updated_at")
    // deno-lint-ignore no-explicit-any
    .in("single_product_id", live.map((p: any) => p.id)).gte("updated_at", new Date(nowMs - RECHECK_DAYS * 86400 * 1000).toISOString());
  if (recent.error) { failures.push("marks_recent_read: " + errMsg(recent.error)); return out; }
  // deno-lint-ignore no-explicit-any
  const seen = new Set<string>([...out.map((c) => c.singleProductId), ...(recent.data || []).map((r: any) => r.single_product_id)]);
  // deno-lint-ignore no-explicit-any
  live.sort((a: any, c: any) => (soldBy.get(normCode(c.code)) ?? 0) - (soldBy.get(normCode(a.code)) ?? 0));
  for (const p of live) {
    if (out.length >= CANDIDATE_POOL) break;
    if (seen.has(p.id)) continue;
    out.push({ markId: null, singleProductId: p.id, source: "profit_check", markedKind: "same_2pack", memberIds: [p.id, p.id], singleSales: soldBy.get(normCode(p.code)) ?? 0 });
  }
  return out;
}

function lastResultFor(c: Candidate, last: Record<string, unknown>): Record<string, unknown> {
  return preserveReviveLastResult(c.lastResult ?? (c.reviveQueued ? { by: "revive", plan: "brain/58" } : null), last);
}

async function saveMark(service: Svc, c: Candidate, patch: Record<string, unknown>, isTest: boolean): Promise<{ id: string | null; error: string | null }> {
  const row = { ...patch, is_test: isTest };
  if (row.last_result && typeof row.last_result === "object") {
    row.last_result = lastResultFor(c, row.last_result as Record<string, unknown>);
    c.lastResult = row.last_result;
  }
  if (c.markId) {
    const r = await service.from(MARKS_TABLE).update(row).eq("id", c.markId);
    return { id: c.markId, error: r.error ? errMsg(r.error) : null };
  }
  const r = await service.from(MARKS_TABLE).insert({
    single_product_id: c.singleProductId, member_product_ids: c.memberIds, kind: "same_2pack", source: "profit_check", ...row,
  }).select("id").maybeSingle();
  if (r.error) return { id: null, error: errMsg(r.error) };
  c.markId = r.data?.id ?? null;
  return { id: c.markId, error: null };
}

async function photosFor(service: Svc, products: Record<string, unknown>[]): Promise<string[]> {
  const ids = products.map((p) => String(p.id));
  const gal = await service.from("product_gallery_images").select("product_id, url, position, is_active").in("product_id", ids);
  // deno-lint-ignore no-explicit-any
  const rows: any[] = gal.error ? [] : (gal.data || []);
  const out: unknown[] = [];
  for (const p of products) {
    out.push(p.primary_image_url, p.catalog_image_url);
    rows.filter((g) => g.product_id === p.id && g.is_active !== false)
      .sort((a, c) => Number(a.position ?? 0) - Number(c.position ?? 0))
      .forEach((g) => out.push(g.url));
  }
  return out.map(str).filter((u, i, a) => u && a.indexOf(u) === i);
}

async function processCandidate(service: Svc, deps: BundleAutoDeps, c: Candidate, ctx: {
  dryRun: boolean; isTest: boolean; nowMs: number; createdTonight: number; cap: number; failures: string[];
}): Promise<Item & { published?: boolean }> {
  const item: Item = { single: null, pack_code: null, source: c.source, outcome: "skipped" };
  const sp = await service.from("products").select("*").eq("id", c.singleProductId).maybeSingle();
  if (sp.error) { ctx.failures.push("single_read: " + errMsg(sp.error)); return { ...item, outcome: "error", reason: "single_read_failed" }; }
  const single = sp.data;
  if (!single) return { ...item, reason: "single_not_found" };
  item.single = str(single.code) || null;

  // Kind and members (same-item 2-pack preferred; mixed only from a team mark).
  const otherIds = [...new Set(c.memberIds.filter((id) => id && id !== single.id))];
  let others: Record<string, unknown>[] = [];
  if (otherIds.length) {
    const o = await service.from("products").select("*").in("id", otherIds);
    if (o.error) { ctx.failures.push("members_read: " + errMsg(o.error)); return { ...item, outcome: "error", reason: "members_read_failed" }; }
    others = o.data || [];
    if (others.length !== otherIds.length) return { ...item, outcome: "refused", reason: "do_not_list", detail: "member_missing" };
  }
  const kind = chooseKind({ source: c.source, markedKind: c.markedKind, singleCode: single.code, mixedWith: others.map((p) => str(p.code)) });
  if (!kind.ok) return { ...item, outcome: "refused", reason: kind.reason };
  const byCode = new Map<string, Record<string, unknown>>([[normCode(single.code), single], ...others.map((p): [string, Record<string, unknown>] => [normCode(p.code), p])]);
  const memberProducts = kind.members.map((m) => byCode.get(normCode(m.code))).filter(Boolean) as Record<string, unknown>[];

  // One active variant per member product.
  const vr = await service.from("product_variants").select("id, product_id, is_active, option_name, option_value, preview_image_url, unit_cost_override_cents, weight_g_override").in("product_id", memberProducts.map((p) => p.id));
  if (vr.error) { ctx.failures.push("variants_read: " + errMsg(vr.error)); return { ...item, outcome: "error", reason: "variants_read_failed" }; }
  // deno-lint-ignore no-explicit-any
  const activeVariants: any[] = (vr.data || []).filter((v: any) => v.is_active !== false);
  const variantOf = new Map<string, Record<string, unknown>>();
  const variantsOf = new Map<string, Record<string, unknown>[]>();
  let variantProblem: string | null = null;
  let variantReason: { reason: string; detail: string } | null = null;
  for (const p of memberProducts) {
    const vs = activeVariants.filter((v) => v.product_id === p.id);
    variantsOf.set(String(p.id), vs);
    // 0 variants = no_stock. Mixed + multi-variant still holds. Same-item 2+ variants become a variation pack.
    const vr2 = variantPackReason(p.code, vs.length, kind.kind);
    if (vr2) { variantProblem = vr2.detail; variantReason = vr2; }
    else if (vs.length === 1) variantOf.set(String(p.id), vs[0]);
    else if (vs.length > 1) variantOf.set(String(p.id), vs[0]);
  }
  let samePackPlan: ReturnType<typeof planSamePackOptions> | null = null;
  if (!variantProblem && kind.kind === "same_2pack") {
    const vs = variantsOf.get(String(single.id)) ?? [];
    if (vs.length > 1) {
      const withQty: Array<Record<string, unknown>> = [];
      for (const v of vs) {
        let available: unknown = null;
        try {
          const r = await service.rpc(QTY_RPC, { p_variant_id: v.id });
          available = r.error ? null : (Array.isArray(r.data) ? r.data[0] : r.data);
        } catch { available = null; }
        withQty.push({ ...v, available });
      }
      samePackPlan = planSamePackOptions(single.code, withQty, kind.members[0]?.qty ?? 2);
      if (!samePackPlan.ok) { variantProblem = samePackPlan.detail; variantReason = { reason: samePackPlan.reason, detail: samePackPlan.detail }; }
    }
  }

  // Pack code and shell (create when missing, reuse a free unlisted one, never a locked pack).
  const packCode = kind.kind === "same_2pack" ? normCode(single.code) + "B" : mixedPackCode(single.code, others.map((p) => p.code));
  if (!packCode) return { ...item, outcome: "refused", reason: "locked_pack" };
  item.pack_code = packCode;
  const sh = await service.from("products").select("*").eq("code", packCode).maybeSingle();
  if (sh.error) { ctx.failures.push("shell_read: " + errMsg(sh.error)); return { ...item, outcome: "error", reason: "shell_read_failed" }; }
  // deno-lint-ignore no-explicit-any
  let shell: any = sh.data ?? null;
  if (!shell && kind.kind === "same_2pack" && !shellCodeFor(single.code, [])) return { ...item, outcome: "refused", reason: "locked_pack" };

  // Open experiments (fail closed on a read error).
  const ex = await service.from("brain_experiments").select("sku, lever, status, policy_flags").in("sku", [...byCode.keys(), packCode]).in("status", [...OPEN_EXPERIMENT_STATUSES]).eq("is_test", false);
  // The single's own Revive proposed bundle row is the queued pack request, not a blocking experiment.
  const openSkus = new Set<string>(ex.error ? [...byCode.keys(), packCode] : (ex.data || []).filter((r: { sku: unknown; lever: unknown; status: unknown; policy_flags: unknown }) => !(normCode(r.sku) === normCode(single.code) && isReviveBundleQueueRow(r))).map((r: { sku: unknown }) => normCode(r.sku)));

  const guardMembers: GuardMember[] = memberProducts.map((p) => ({
    code: str(p.code), name: str(p.name),
    ebayDoNotList: p.ebay_do_not_list === false ? false : true,
    backorder: p.site_only_backorder === true || p.is_backorder === true,
    hackOrder: p.is_hack_order === true || str(p.fulfillment_type).toLowerCase().includes("hack"),
    openExperiment: openSkus.has(normCode(p.code)),
  }));
  const labelKeys = memberProducts.flatMap((p) => [str(p.code), str(p.ebay_sku)]).filter(Boolean);
  const paidLabels = labelKeys.length ? await loadPaidLabelBySku(service, labelKeys) : { bySku: new Map(), error: null };
  if (paidLabels.error) {
    ctx.failures.push(paidLabels.error);
    return { ...item, outcome: "error", reason: "label_cost_unreadable" };
  }
  const units: MemberUnitCost[] = kind.members.map((m) => {
    const p = byCode.get(normCode(m.code)) ?? {};
    const paid = paidLabelForSku(paidLabels.bySku, p.code, p.ebay_sku);
    const vs = variantsOf.get(String(p.id)) ?? [];
    let landed: number | null = vs.length ? null : landedUsd(p, variantOf.get(String(p.id)) ?? null);
    for (const v of vs) {
      const c = landedUsd(p, v);
      if (c === null) { landed = null; break; }
      landed = landed === null ? c : Math.max(landed, c);
    }
    return { code: m.code, qty: m.qty, landedUsd: landed, labelUsd: conservativeLabelUsd(p.weight_g, paid.avgUsd, paid.lastUsd), weightG: num(p.weight_g), singlePriceCents: singlePriceCents(p) };
  });
  const priceCents = packPriceCents(units) ?? 0;
  const title = packTitle(kind.kind, memberProducts.map((p) => str(p.name)), kind.members[0]?.qty ?? 2);
  const photos = await photosFor(service, memberProducts);
  let weightSum: number | null = 0;
  for (const u of units) { const w = num(u.weightG); weightSum = w === null || weightSum === null ? null : weightSum + w * u.qty; }
  const landedSum = units.reduce((s, u) => s + (num(u.landedUsd) ?? 0) * u.qty, 0);
  const fields = { title, categoryId: str(single.ebay_category_id), priceCents, weightG: weightSum, condition: "NEW" };
  item.price_cents = priceCents || null;

  const decideWith = (qty: { data?: unknown; error?: unknown } | null) => decidePack({
    start: { source: c.source, singleLive: isLiveStatus(single.ebay_status), singleSales: c.singleSales, packActive: !!shell && isLiveStatus(shell.ebay_status) },
    guards: { packCode, packTitle: title, packDoNotList: shell ? shell.ebay_do_not_list : false, members: guardMembers },
    worth: { packPriceCents: priceCents, members: units, adPct: 0 },
    photos, qty, fields, createdTonight: ctx.createdTonight,
  });

  // Pre-check with a placeholder qty: a failing guard, floor or photo never creates a shell.
  const pre = decideWith({ data: 1 });
  if (pre.action === "publish" && variantProblem) {
    return await recordHold(service, deps, c, item, ctx, variantReason?.reason ?? "missing_required_field", variantProblem, packCode, single.code);
  }
  if (pre.action !== "publish") return await recordDecision(service, deps, c, item, ctx, pre, packCode, single.code);
  item.floor_cents = pre.floorCents;
  if (shell && isLockedPack(shell.code)) return { ...item, outcome: "refused", reason: "locked_pack" };
  // Specifics gap fix: pack specifics are copied from the single's live eBay item.
  // Same-item multi-variant packs omit the variation axis (Color/Size) so one child value is not fixed on the pack.
  const singleVars = variantsOf.get(String(single.id)) ?? [];
  const variationAxis = kind.kind === "same_2pack" && singleVars.length > 1
    ? (str(singleVars[0]?.option_name) || (samePackPlan && samePackPlan.ok ? samePackPlan.options[0]?.optionName : "") || null)
    : null;
  const specifics = await loadPackSpecifics(service, deps, single, shell, packCode, kind, memberProducts, variationAxis);
  item.specifics = specifics.ok ? { copied: Object.keys(specifics.aspects).length, added: specifics.added } : { error: specifics.reason };
  if (ctx.dryRun) {
    // Qty guard check (read-only): plan 48 available packs for an existing shell, else estimated from member availability.
    let dryQty: number | null = null;
    try {
      let pv: string | null = null;
      if (shell?.id) {
        const sv = await service.from("product_variants").select("id, is_active").eq("product_id", shell.id);
        // deno-lint-ignore no-explicit-any
        const act = (sv.data || []).filter((v: any) => v.is_active !== false);
        if (!sv.error && act.length === 1) pv = String(act[0].id);
      }
      if (pv && !(samePackPlan && samePackPlan.ok && samePackPlan.options.length > 1)) {
        dryQty = packQty(await service.rpc(QTY_RPC, { p_variant_id: pv }));
      } else if (samePackPlan && samePackPlan.ok) {
        dryQty = samePackPlan.totalPacks !== null && samePackPlan.totalPacks > 0 ? samePackPlan.totalPacks : null;
      } else {
        const ms: Array<{ available: unknown; qty: number }> = [];
        for (const m of kind.members) {
          const vid = String(variantOf.get(String((byCode.get(normCode(m.code)) ?? {}).id))?.id ?? "");
          const r = vid ? await service.rpc(QTY_RPC, { p_variant_id: vid }) : { error: "no_variant" };
          ms.push({ available: r.error ? null : (Array.isArray(r.data) ? r.data[0] : r.data), qty: m.qty });
        }
        const est = estimatePackQtyFromMembers(ms);
        dryQty = est !== null && est > 0 ? est : null;
      }
    } catch { dryQty = null; }
    item.qty = dryQty;
    if (!specifics.ok) return { ...item, outcome: "would_hold", reason: "missing_specifics", detail: specifics.reason, shell: shell ? "reuse" : "create" };
    // Variant / option problems keep their true reason even when pack qty is also 0.
    if (variantReason) return { ...item, outcome: "would_hold", reason: variantReason.reason, detail: variantReason.detail, shell: shell ? "reuse" : "create" };
    if (dryQty === null) return { ...item, outcome: "would_hold", reason: "no_stock", detail: "plan 48 available packs under 1 or unreadable", shell: shell ? "reuse" : "create" };
    return { ...item, outcome: "would_publish", shell: shell ? "reuse" : "create" };
  }
  if (!specifics.ok) return await recordHold(service, deps, c, item, ctx, "missing_required_field", "missing_specifics: " + specifics.reason, packCode, single.code);

  const m0 = await saveMark(service, c, { status: "checking", pack_code: packCode, floor_cents_sum: pre.floorCents, price_cents: priceCents, last_result: { step: "checking" } }, ctx.isTest);
  if (m0.error) { ctx.failures.push("mark_write: " + m0.error); return { ...item, outcome: "error", reason: "mark_write_failed" }; }

  // Shell: product + pack variant(s) + active virtual_bundle rules. Same-item multi-variant singles get one pack option per color or size.
  const variationPack = !!(samePackPlan && samePackPlan.ok && samePackPlan.options.length > 1);
  let packVariantId: string | null = null;
  const packVariantIds: string[] = [];
  if (!shell) {
    const ins = await service.from("products").insert(buildShellProduct({
      packCode, title, priceCents, landedUsdSum: landedSum, weightGSum: weightSum, ebayCategoryId: single.ebay_category_id, categoryId: single.category_id, photos,
    })).select("*").maybeSingle();
    if (ins.error || !ins.data) { ctx.failures.push("shell_create: " + errMsg(ins.error ?? "no row")); return { ...item, outcome: "error", reason: "shell_create_failed" }; }
    shell = ins.data;
    item.shell = "created";
    const gal = photos.slice(1, 12).map((url, i) => ({ product_id: shell.id, url, position: i + 1, is_active: true }));
    if (gal.length) {
      const g = await service.from("product_gallery_images").insert(gal);
      if (g.error) ctx.failures.push("shell_gallery: " + errMsg(g.error));
    }
  } else {
    item.shell = "reuse";
  }
  const sv = await service.from("product_variants").select("id, is_active, option_name, option_value, sku").eq("product_id", shell.id);
  if (sv.error) { ctx.failures.push("shell_variant_read: " + errMsg(sv.error)); return { ...item, outcome: "error", reason: "shell_variant_read_failed" }; }
  // deno-lint-ignore no-explicit-any
  let shellVariants: any[] = (sv.data || []).filter((v: any) => v.is_active !== false);
  const vsNow = new Date().toISOString();
  const enableVirtual = async (id: string) => service.from("inventory_bundle_variant_settings").upsert({
    bundle_variant_id: id, is_virtual_enabled: true, mode: "live",
    independent_stock_acknowledged: true, independent_stock_acknowledged_at: vsNow,
    independent_stock_ack_note: packCode + " parent stock stays 0; sells via member components only",
    live_ready_acknowledged: true, notes: "brain/53 bundle listing create: qty = floor(member avail / qty)",
  }, { onConflict: "bundle_variant_id" });

  if (variationPack && samePackPlan && samePackPlan.ok) {
    const wanted = new Set(samePackPlan.options.map((o) => o.optionValue.toLowerCase()));
    for (const v of shellVariants) {
      const val = str(v.option_value).toLowerCase();
      if (!wanted.has(val)) {
        const off = await service.from("product_variants").update({ is_active: false }).eq("id", v.id);
        if (off.error) { ctx.failures.push("shell_variant_retire: " + errMsg(off.error)); return { ...item, outcome: "error", reason: "shell_variant_retire_failed" }; }
      }
    }
    shellVariants = shellVariants.filter((v) => wanted.has(str(v.option_value).toLowerCase()));
    const byValue = new Map(shellVariants.map((v) => [str(v.option_value).toLowerCase(), v]));
    for (let i = 0; i < samePackPlan.options.length; i++) {
      const opt = samePackPlan.options[i];
      let packVid = byValue.get(opt.optionValue.toLowerCase())?.id ?? null;
      if (!packVid) {
        const vi = await service.from("product_variants").insert(buildShellOptionVariant(shell.id, packCode, opt, landedSum, i, i === 0)).select("id").maybeSingle();
        if (vi.error || !vi.data) { ctx.failures.push("shell_variant_create: " + errMsg(vi.error ?? "no row")); return { ...item, outcome: "error", reason: "shell_variant_create_failed" }; }
        packVid = vi.data.id;
      }
      packVariantIds.push(String(packVid));
      const rules = buildBundleRules(String(packVid), [{ productId: String(single.id), variantId: opt.variantId, qty: kind.members[0]?.qty ?? 2 }]);
      const ru = await service.from("inventory_bundle_rules").upsert(rules, { onConflict: "bundle_variant_id,component_variant_id" });
      if (ru.error) { ctx.failures.push("bundle_rules: " + errMsg(ru.error)); return { ...item, outcome: "error", reason: "bundle_rules_failed" }; }
      const vs = await enableVirtual(String(packVid));
      if (vs.error) { ctx.failures.push("bundle_variant_settings: " + errMsg(vs.error)); return { ...item, outcome: "error", reason: "bundle_settings_failed" }; }
    }
    packVariantId = packVariantIds[0] ?? null;
  } else {
    const members: ShellMember[] = kind.members.map((m) => {
      const p = byCode.get(normCode(m.code)) ?? {};
      return { productId: String(p.id), variantId: String(variantOf.get(String(p.id))?.id ?? ""), qty: m.qty };
    });
    if (shellVariants.length > 1) return await recordHold(service, deps, c, item, ctx, "missing_required_field", "pack_variant_ambiguous", packCode, single.code);
    if (shellVariants.length === 1) packVariantId = shellVariants[0].id;
    else {
      const vi = await service.from("product_variants").insert(buildShellVariant(shell.id, packCode, kind.kind, landedSum)).select("id").maybeSingle();
      if (vi.error || !vi.data) { ctx.failures.push("shell_variant_create: " + errMsg(vi.error ?? "no row")); return { ...item, outcome: "error", reason: "shell_variant_create_failed" }; }
      packVariantId = vi.data.id;
    }
    packVariantIds.push(String(packVariantId));
    const rules = buildBundleRules(packVariantId as string, members);
    const ru = await service.from("inventory_bundle_rules").upsert(rules, { onConflict: "bundle_variant_id,component_variant_id" });
    if (ru.error) { ctx.failures.push("bundle_rules: " + errMsg(ru.error)); return { ...item, outcome: "error", reason: "bundle_rules_failed" }; }
    const vs = await enableVirtual(packVariantId as string);
    if (vs.error) { ctx.failures.push("bundle_variant_settings: " + errMsg(vs.error)); return { ...item, outcome: "error", reason: "bundle_settings_failed" }; }
  }
  const specWrite = await writePackSpecifics(service, String(shell.id), specifics.aspects);
  if (specWrite) { ctx.failures.push("pack_specifics: " + specWrite); return { ...item, outcome: "error", reason: "pack_specifics_failed" }; }
  await saveMark(service, c, { status: "created", pack_product_id: shell.id, last_result: { step: "shell_ready", shell: item.shell, variation_pack: variationPack } }, ctx.isTest);

  // Pack quantity: only plan 48 get_channel_sync_available_qty. Variation packs sum per-option packs; 0-pack options stay unsellable.
  let qtyRes: { data?: unknown; error?: unknown };
  try {
    if (variationPack) {
      let sum = 0;
      let anyErr: unknown = null;
      for (const id of packVariantIds) {
        const r = await service.rpc(QTY_RPC, { p_variant_id: id });
        if (r.error) { anyErr = r.error; break; }
        const n = packQty(r);
        if (n !== null) sum += n;
      }
      qtyRes = anyErr ? { error: anyErr } : { data: sum };
    } else {
      qtyRes = await service.rpc(QTY_RPC, { p_variant_id: packVariantId });
    }
  } catch (e) {
    qtyRes = { error: errMsg(e) };
  }
  const final = decideWith(qtyRes);
  if (final.action === "hold" && final.reason === "no_stock") {
    // brain/63 phase 3: say why. Members with stock but pack qty 0 = pack_qty_unsynced (never lists at 0 either way).
    let est: number | null = null;
    try {
      if (samePackPlan && samePackPlan.ok) est = samePackPlan.totalPacks;
      else {
        const ms: Array<{ available: unknown; qty: number }> = [];
        for (const m of kind.members) {
          const vid = String(variantOf.get(String((byCode.get(normCode(m.code)) ?? {}).id))?.id ?? "");
          const r = vid ? await service.rpc(QTY_RPC, { p_variant_id: vid }) : { error: "no_variant" };
          ms.push({ available: r.error ? null : (Array.isArray(r.data) ? r.data[0] : r.data), qty: m.qty });
        }
        est = estimatePackQtyFromMembers(ms);
      }
    } catch { est = null; }
    const sh2 = packStockHold(packQty(qtyRes), est);
    if (sh2) return await recordHold(service, deps, c, item, ctx, sh2.reason, sh2.detail, packCode, single.code);
  }
  if (final.action !== "publish") return await recordDecision(service, deps, c, item, ctx, final, packCode, single.code);
  item.qty = final.qty;

  // Publish via the existing plan 52 listing create path (eBay), then the KK site (is_active).
  const pub = classifyPublish(await deps.publish(String(shell.id), { isTest: ctx.isTest }));
  if (pub.outcome === "published") {
    const act = await service.from("products").update({ is_active: true }).eq("id", shell.id);
    if (act.error) ctx.failures.push("site_activate: " + errMsg(act.error));
    await saveMark(service, c, { status: "published", hold_reason: null, last_result: { step: "published", qty: final.qty, site: !act.error } }, ctx.isTest);
    await closeResolvedBundleArtifacts(service, { packKey: packCode, singleSku: str(single.code) || null, outcome: "published", reason: packCode, isTest: ctx.isTest, nowMs: ctx.nowMs });
    return { ...item, outcome: "published", published: true };
  }
  if (pub.outcome === "error") ctx.failures.push(`publish ${packCode}: ${pub.reason ?? "error"}`);
  return await recordHold(service, deps, c, item, ctx, "missing_required_field", `publish_${pub.outcome}: ${pub.reason ?? ""}`.trim(), packCode, single.code);
}

async function recordHold(service: Svc, deps: BundleAutoDeps, c: Candidate, item: Item, ctx: { dryRun: boolean; isTest: boolean; nowMs: number; failures: string[] }, reason: string, detail: string | null, packKey: string, sku: unknown): Promise<Item> {
  if (ctx.dryRun) return { ...item, outcome: "held", reason, detail };
  const m = await saveMark(service, c, { status: "held", hold_reason: reason, last_result: { step: "held", reason, detail } }, ctx.isTest);
  if (m.error) ctx.failures.push("mark_write: " + m.error);
  const bell = await writeBell(service, deps, { packKey, sku: str(sku) || null, reason, detail, isTest: ctx.isTest, nowMs: ctx.nowMs });
  return { ...item, outcome: "held", reason, detail, bell };
}

async function recordDecision(service: Svc, deps: BundleAutoDeps, c: Candidate, item: Item, ctx: { dryRun: boolean; isTest: boolean; nowMs: number; failures: string[] }, d: Decision, packKey: string, sku: unknown): Promise<Item> {
  if (d.action === "hold") return await recordHold(service, deps, c, item, ctx, d.reason, d.detail ?? null, packKey, sku);
  const status = markStatusFor(d);
  const reason = d.action === "publish" ? null : d.reason;
  const out: Item = { ...item, outcome: d.action === "refuse" ? "refused" : "skipped", reason };
  if (ctx.dryRun || !status) return out;
  // A profit-check single that is merely not ready yet (not live / no sale) writes no row.
  if (!c.markId && d.action === "skip") return out;
  const m = await saveMark(service, c, d.action === "refuse"
    ? { status, refuse_reason: reason, last_result: { step: "refused", reason, code: d.code ?? null } }
    : { status, last_result: { step: "skipped", reason } }, ctx.isTest);
  if (m.error) ctx.failures.push("mark_write: " + m.error);
  if (d.action === "refuse" || d.action === "skip") {
    await closeResolvedBundleArtifacts(service, { packKey, singleSku: str(sku) || null, outcome: d.action === "refuse" ? "refused" : "skipped", reason, isTest: ctx.isTest, nowMs: ctx.nowMs });
  }
  return out;
}

/**
 * brain-safe-act bundle_create_auto { dry_run?, is_test?, mark_id? }. Caller already checked the cron secret /
 * service key (401 otherwise) and the away gate. Fail closed on settings; at most 2 packs per night
 * (is_test: at most 1). Never ends, reprices or relists a listing.
 */
/** Plan 66 phase 12: keep only candidates whose single has today's reviewed lever pack. Unreadable = hold all. */
async function gatePackCandidates(service: Svc, cands: readonly Candidate[], nowMs: number): Promise<{
  diagDate: string; held: { reason: string; missing: string[] } | null; allowedIds: Set<string>; skipById: Map<string, string>; codeById: Map<string, string>;
}> {
  const diagDate = diagnosisEasternDate(nowMs);
  const out = { diagDate, held: null as { reason: string; missing: string[] } | null, allowedIds: new Set<string>(), skipById: new Map<string, string>(), codeById: new Map<string, string>() };
  if (!cands.length) return out;
  const rows = await loadMultiBuyPackDiagnoses(service, diagDate);
  let products: Record<string, unknown>[] = [];
  try {
    const ids = [...new Set(cands.map((c) => c.singleProductId))];
    const cols = "id, code, ebay_sku, ebay_status, ebay_do_not_list, site_only_backorder, ebay_item_group_key";
    const [act, sing] = await Promise.all([
      service.from("products").select(cols).eq("ebay_status", "active").limit(5000),
      service.from("products").select(cols).in("id", ids),
    ]);
    if (act.error || sing.error) throw new Error(errMsg(act.error || sing.error));
    const byId = new Map<string, Record<string, unknown>>();
    for (const p of [...(act.data || []), ...(sing.data || [])]) byId.set(str(p.id), p);
    products = [...byId.values()];
  } catch {
    out.held = { reason: "products_unreadable", missing: [] };
    return out;
  }
  for (const p of products) out.codeById.set(str(p.id), str(p.code));
  // deno-lint-ignore no-explicit-any
  const g = gateMultiBuyPackWrites(cands.map((c) => ({ product_id: c.singleProductId, sku: out.codeById.get(c.singleProductId) ?? null, kind: "pack" })), rows, products as any);
  out.held = g.held;
  for (const w of g.writes) out.allowedIds.add(str(w.product_id));
  for (const c of cands) {
    const k = (out.codeById.get(c.singleProductId) ?? "").trim().toUpperCase();
    const why = g.skipBy[k] ?? g.skipBy[c.singleProductId];
    if (why) out.skipById.set(c.singleProductId, why);
  }
  return out;
}

export async function runBundleCreateAuto(service: Svc, body: unknown, deps: BundleAutoDeps): Promise<{ status: number; body: Record<string, unknown> }> {
  const nowMs = deps.nowMs ?? Date.now();
  const b = body && typeof body === "object" ? body as Record<string, unknown> : {};
  const dryRun = b.dry_run === true;
  const isTest = b.is_test === true;
  const base: Record<string, unknown> = { ok: true, plan: "brain/53", mode: BUNDLE_CREATE_AUTO_MODE, dry_run: dryRun, is_test: isTest, et_date: easternDate(nowMs) };
  const failures: string[] = [];

  const st = await service.from("brain_settings").select("acts_enabled, act_type_enabled, daily_caps").eq("id", 1).maybeSingle();
  const gate = bundleGate(st.error ? null : st.data, { isTest });
  if (!gate.ok && !dryRun) return { status: 200, body: { ...base, ok: false, error: gate.code, reason: gate.reason, published: 0 } };
  const cap = gate.ok ? (isTest ? Math.min(1, gate.cap) : gate.cap) : NIGHTLY_PACK_CAP;

  const already = await countPublishedTonight(service, nowMs);
  if (already === null) failures.push("cap_count_unreadable");
  let createdTonight = already ?? cap; // unreadable count = treat as full (fail closed)

  const loaded = await loadCandidates(service, b, nowMs, failures);
  const items: Item[] = [];
  // Plan 66 phase 12: diagnosis gate. Missing diagnosis holds every pack create; other reviewed levers skip.
  // Pack profit check, floor and the nightly cap stay in processCandidate / bundleGate.
  const diagnosis = await gatePackCandidates(service, loaded, nowMs);
  const candidates = loaded.filter((c) => diagnosis.allowedIds.has(c.singleProductId)
    || reviveMarkBypassesDiagnosis(c, diagnosis, diagnosis.skipById.get(c.singleProductId)));
  for (const c of loaded) if (!candidates.includes(c)) {
    items.push({ single: diagnosis.codeById.get(c.singleProductId) ?? null, pack_code: null, source: c.source, outcome: "skipped",
      reason: diagnosis.held ? "diagnosis_hold:" + diagnosis.held.reason : "diagnosis_" + (diagnosis.skipById.get(c.singleProductId) ?? "skip") });
  }
  let published = 0;
  for (const c of candidates) {
    if (createdTonight >= cap) { items.push({ single: null, pack_code: null, source: c.source, outcome: "skipped", reason: "cap_reached" }); break; }
    try {
      const r = await processCandidate(service, deps, c, { dryRun, isTest, nowMs, createdTonight, cap, failures });
      if (r.published) { published++; createdTonight++; }
      delete r.published;
      items.push(r);
    } catch (e) {
      failures.push("candidate: " + errMsg(e));
      items.push({ single: null, pack_code: null, source: c.source, outcome: "error", reason: clip(errMsg(e), 200) });
    }
  }

  let health: Record<string, unknown> | null = null;
  if (failures.length && !dryRun) health = await writeBundleHealthNote(service, deps.insertDecision, failures, nowMs);
  const count = (o: string) => items.filter((i) => i.outcome === o).length;
  return {
    status: 200,
    body: {
      ...base, gate: gate.ok ? "open" : gate.code, cap, created_tonight: createdTonight, candidates: candidates.length,
      diagnosis: { diag_date: diagnosis.diagDate, held: diagnosis.held, loaded: loaded.length, allowed: candidates.length },
      published, held: count("held"), refused: count("refused"), skipped: count("skipped"), would_publish: count("would_publish"),
      items, failures, health,
    },
  };
}

// ---------- brain-ebay-pulse mode bundle_listing_create ----------

export async function callBundleCreateAuto(supabaseUrl: string, serviceKey: string, cronSecret: string | undefined, body: Record<string, unknown>): Promise<{ http: number | null; body: Record<string, unknown> | null; error: string | null }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), PULSE_CALL_TIMEOUT_MS);
  try {
    const headers: Record<string, string> = { "content-type": "application/json", authorization: "Bearer " + serviceKey };
    if (cronSecret) headers["x-cron-secret"] = cronSecret;
    const res = await fetch(supabaseUrl + "/functions/v1/brain-safe-act", {
      method: "POST", headers, body: JSON.stringify({ ...body, mode: BUNDLE_CREATE_AUTO_MODE }), signal: ctrl.signal,
    });
    const text = await res.text();
    let parsed: unknown = null;
    try { parsed = JSON.parse(text); } catch { parsed = null; }
    const obj = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Record<string, unknown> : null;
    return { http: res.status, body: obj, error: obj ? null : "non_json_response" };
  } catch (e) {
    return { http: null, body: null, error: ctrl.signal.aborted ? "timeout" : errMsg(e) };
  } finally {
    clearTimeout(timer);
  }
}

/** Pulse runner: 5 AM ET guard (dry_run / force skip it), one bundle_create_auto call, health note if the call failed. */
export async function runBundleListingCreatePulse(service: Svc, opts: {
  dryRun: boolean; force: boolean; isTest: boolean; markId?: string | null;
  supabaseUrl: string; serviceKey: string; cronSecret: string | undefined; insertDecision?: InsertDecision; nowMs?: number;
}): Promise<{ http: number; body: Record<string, unknown> }> {
  const nowMs = opts.nowMs ?? Date.now();
  const base = { mode: PULSE_MODE, dry_run: opts.dryRun, et_date: easternDate(nowMs), et_hour: easternHour(nowMs) };
  if (!shouldRunAtHour(nowMs, { dryRun: opts.dryRun, force: opts.force })) {
    return { http: 200, body: { ok: true, ...base, skipped: "not_run_hour", run_hour_et: NIGHTLY_RUN_HOUR_ET, published: 0 } };
  }
  const payload: Record<string, unknown> = { dry_run: opts.dryRun, is_test: opts.isTest };
  if (opts.markId) payload.mark_id = opts.markId;
  const r = await callBundleCreateAuto(opts.supabaseUrl, opts.serviceKey, opts.cronSecret, payload);
  const failed = r.http === null || r.http >= 500 || r.http === 401 || r.http === 403 || !r.body;
  let health: Record<string, unknown> | null = null;
  if (failed && !opts.dryRun) {
    health = await writeBundleHealthNote(service, opts.insertDecision, ["bundle_create_auto " + (r.http ?? "no_http") + ": " + (r.error ?? str(r.body?.error))], nowMs);
  }
  return { http: failed ? 502 : 200, body: { ok: !failed && r.body?.ok !== false, ...base, safe_act_http: r.http, result: r.body, error: r.error, health } };
}
