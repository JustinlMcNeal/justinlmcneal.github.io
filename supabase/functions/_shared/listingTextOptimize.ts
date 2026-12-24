import { wrapLegacyDescriptionInTheme } from "./ebayDescriptionTheme.ts";
/**
 * KK Brain plan 49 -- listing text optimizer, I/O layer (brain/49-listing-text-optimizer phase 4).
 *
 * Used by brain-safe-act mode listing_auto (cron secret or exact service key only). The pure rules live in
 * listingTextOptimizeCore.ts; this module does the reads, the one model draft, the one eBay field write,
 * the read back, the trial / act / decision / experiment bookkeeping, and the restore + champion updates
 * when a pipeline experiment closes. No Deno, no node: imports, no URL imports (type-only SupabaseClient is
 * not needed: the client is passed in as `any`). Secrets (OpenAI key) and the eBay route
 * (callManageListing -> ebay-manage-listing get_item / update_item, or get_item_group /
 * update_item_group for variation groups) are injected by brain-safe-act.
 *
 * Actions (body.action):
 *   write   (default) { product_id, lever?, after_text?, is_test?, dry_run? }
 *           guards -> get_item -> draft (model, unless after_text) -> validate -> ONE field update_item
 *           -> read back -> trial + act log + decision -> propose + activate one title-lever experiment.
 *   settle  { dry_run?, limit? } for live pipeline trials whose experiment closed: restore on revert / early
 *           harm / challenger loss (only if live text still equals after_text), champion on keep, 14-day rest
 *           on inconclusive.
 *   restore { trial_id, dry_run? } put one forward trial's before_text back (smoke cleanup), only if live
 *           text still equals after_text; cancels its still-active experiment.
 *
 * Hard rules kept here: do-not-list fails closed (products flag + brainListingGuard deny codes), no
 * site-only backorder, no end/delete action, one text field per write (quantity is the live quantity
 * from get_item on a single SKU, never changed; group writes keep the live group fields and only
 * replace the one text field), never price / ads, never invent counts (brief carries only data we
 * hold; comps and traffic marked absent), no buyer names anywhere. Variation groups write through
 * the inventory item group; a missing parent ebay_sku uses the product code as identity.
 */

import {
  ACT_TYPE,
  chooseLever,
  championDue,
  checkEligibility,
  decideOnClose,
  draftsAllowed,
  easternDate,
  EXPERIMENT_LEVER,
  fingerprint,
  healthDedupeKey,
  HEALTH_FAIL_PREFIX,
  retryDelayMs,
  sameText,
  SAFE_ACT_MODE,
  TEXT_LEVERS,
  type TextLever,
  TITLE_MAX,
  validateDraft,
  type Verdict,
  writeDedupeKey,
} from "./listingTextOptimizeCore.ts";
import { checkDoNotList, loadListingGuardRow } from "./brainListingGuard.ts";
import { buildUpdateItemBody, readLiveListing } from "./brainListingAct.ts";
import { checkActGate, countActWritesToday, easternDayStartIso, hasGlobalCap, loadGovernorState } from "./brainGovernor.ts";
import { applyScaledDailyCap, contentDailyCap, countActiveEbayListings } from "./optimizerDailyCap.ts";
import {
  activateExperiment,
  baselineFromOrders,
  loadSellableByProductId,
  loadSkuScores,
  loadWindowOrders,
  gateOpenExperimentForWrite, proposeOrMatchExperiment, startGateForWrite,
  windowFor,
} from "./brainExperiment.ts";
import { insertDecision, transitionDecision } from "./brainLog.ts";
import {
  familyCloneRefusal, familyPolicyFlags, type FamilyTextPlan, familyTransferRow, isMissingFamilyTable, loadFamilyTextContext,
  planFamilyText, titleFacts,
} from "./familyListingLearningText.ts";

// ---------------------------------------------------------------------------
// Constants and types
// ---------------------------------------------------------------------------

export const LISTING_AUTO_MODE = SAFE_ACT_MODE; // "listing_auto"
export const RESTORE_ACT_TYPE = "ebay_listing_text_auto_restore";
export const TRIALS_TABLE = "brain_listing_text_trials";
export const CHAMPIONS_TABLE = "brain_listing_text_champions";
export const OPTIMIZER_ACTOR = "listing-text-optimizer";
export const DRAFT_MODEL = "gpt-5-mini";
/** brain/49 phase 7: used only when DRAFT_MODEL returns 404 (model not available to the edge OpenAI key). */
export const DRAFT_MODEL_FALLBACK = "gpt-4o-mini";
export const BRIEF_PROFIT_DAYS = 90;
const DAY_MS = 86_400_000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MODEL_TIMEOUT_MS = 45_000;
const BRIEF_TEXT_MAX = 4000;
const DESCRIPTION_DRAFT_MAX = 6000;
/** Trial statuses that mean "this forward text went live" (idempotency: never written twice). */
const WRITTEN_STATUSES = ["written", "readback_failed", "live", "kept", "reverted", "lost", "inconclusive", "restored"];
const LOST_STATUSES = ["reverted", "lost"];

export type ManageResult = { httpStatus: number; data: any; threw: string | null };

export type PolicyCheck = (i: { productId: string; sku: string; text: string; isTest: boolean }) => Promise<
  { ok: true } | { ok: false; code: string; reason: string; detail?: unknown }
>;

export type ListingAutoDeps = {
  // deno-lint-ignore no-explicit-any
  service: any;
  /** brain-safe-act callManageListing (guard-checked: listing_auto actions). */
  callManageListing: (body: Record<string, unknown>) => Promise<ManageResult>;
  /** Plan 27 policy guard on the drafted text (fail closed in the caller). Optional. */
  policyCheck?: PolicyCheck;
  openaiKey?: string | null;
  fetchImpl?: typeof fetch;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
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
function defaultSleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

// ---------------------------------------------------------------------------
// Live listing read (both text fields + aspects + qty)
// ---------------------------------------------------------------------------

export type GroupSnap = {
  key: string;
  title: string;
  description: string;
  imageUrls: string[];
  aspects: unknown;
  variantSKUs: string[];
  variesBy: unknown;
};

export type LiveText =
  | { ok: true; title: string | null; description: string | null; aspects: unknown; quantity: number; group?: GroupSnap }
  | { ok: false; code: string; detail: string };

const LISTING_AUTO_EBAY_ACTIONS = ["get_item", "update_item", "get_item_group", "update_item_group"] as const;

/** listing_auto may read/write a variation group. Manual listing_confirm stays on checkEbayAction. */
export function checkListingAutoEbayAction(action: unknown): { ok: true } | { ok: false; reason: string } {
  const a = str(action);
  if (!a) return { ok: false, reason: "ebay_action_missing" };
  if (!(LISTING_AUTO_EBAY_ACTIONS as readonly string[]).includes(a)) return { ok: false, reason: "ebay_action_not_allowed:" + a };
  return { ok: true };
}

export function listingIdentity(ebaySku: unknown, code: unknown): string {
  return str(ebaySku) || str(code);
}

function stringList(v: unknown): string[] {
  return Array.isArray(v) ? v.map((x) => str(x)).filter(Boolean) : [];
}

function readLiveGroup(resp: unknown, key: string): LiveText {
  const r = resp as { success?: unknown; itemGroup?: Record<string, unknown>; error?: unknown } | null;
  if (!r || r.success !== true || !r.itemGroup || typeof r.itemGroup !== "object") {
    return { ok: false, code: "get_item_group_failed", detail: clip(r?.error ?? "no item group", 300) };
  }
  const g = r.itemGroup;
  const variantSKUs = stringList(g.variantSKUs);
  if (!variantSKUs.length) return { ok: false, code: "group_variants_missing", detail: key };
  const imageUrls = stringList(g.imageUrls);
  const title = g.title == null ? null : String(g.title);
  const description = g.description == null ? null : String(g.description);
  return {
    ok: true,
    title,
    description,
    aspects: g.aspects ?? null,
    quantity: 1,
    group: {
      key,
      title: str(title),
      description: description == null ? "" : description,
      imageUrls,
      aspects: g.aspects ?? {},
      variantSKUs,
      variesBy: g.variesBy ?? {},
    },
  };
}

export function readLiveText(resp: unknown): LiveText {
  const t = readLiveListing(resp, "ebay_title");
  if (!t.ok) return { ok: false, code: t.code, detail: str(t.detail) };
  const d = readLiveListing(resp, "ebay_description");
  if (!d.ok) return { ok: false, code: d.code, detail: str(d.detail) };
  const item = (resp as { item?: { product?: Record<string, unknown> } }).item;
  return { ok: true, title: t.beforeText, description: d.beforeText, aspects: item?.product?.aspects ?? null, quantity: t.quantity };
}

export function liveFieldText(live: Extract<LiveText, { ok: true }>, lever: TextLever): string | null {
  return lever === "ebay_title" ? live.title : live.description;
}

function manageOk(r: ManageResult): boolean {
  return !r.threw && r.httpStatus >= 200 && r.httpStatus < 300 && r.data?.success === true;
}

/** Retryable status for a failed manage call: network / thrown -> 0, else the HTTP status (or an upstream status in data). */
function failureStatus(r: ManageResult): number {
  if (r.threw) return /^ebay_action_/.test(r.threw) ? -1 : 0;
  const up = num(r.data?.status ?? r.data?.ebay_status ?? r.data?.http_status);
  if (r.httpStatus >= 200 && r.httpStatus < 300 && up !== null && up >= 400) return up;
  return r.httpStatus;
}

/** get_item with 429/5xx/network retries (up to 2 more, backoff from the core). */
export async function getItemWithRetry(deps: ListingAutoDeps, sku: string): Promise<{ live: LiveText; attempts: number }> {
  const sleep = deps.sleep ?? defaultSleep;
  let attempt = 0;
  for (;;) {
    const r = await deps.callManageListing({ action: "get_item", sku });
    if (manageOk(r)) return { live: readLiveText(r.data), attempts: attempt + 1 };
    const delay = retryDelayMs(failureStatus(r), attempt);
    if (delay === null) {
      return { live: { ok: false, code: "get_item_failed", detail: clip(r.threw ?? `HTTP ${r.httpStatus} ${str(r.data?.error)}`, 300) }, attempts: attempt + 1 };
    }
    await sleep(delay);
    attempt++;
  }
}

/**
 * ONE update_item (one text field + live qty) with 429/5xx/network retries. Before every retry the live
 * listing is re-read with get_item: when it already shows afterText the write is treated as done (no
 * second write), and the retry uses the freshly read quantity.
 */
export async function writeFieldWithRetry(
  deps: ListingAutoDeps,
  i: { sku: string; lever: TextLever; afterText: string; quantity: number },
): Promise<{ ok: true; attempts: number; alreadyLive: boolean } | { ok: false; attempts: number; error: string }> {
  const sleep = deps.sleep ?? defaultSleep;
  let quantity = i.quantity;
  let attempt = 0;
  for (;;) {
    const built = buildUpdateItemBody({ sku: i.sku, lever: i.lever, afterText: i.afterText, quantity });
    if (!built.ok) return { ok: false, attempts: attempt, error: "unsafe_update_body: " + built.code };
    const allowed = checkListingAutoEbayAction(built.body.action);
    if (!allowed.ok) return { ok: false, attempts: attempt, error: allowed.reason };
    const put = await deps.callManageListing(built.body as unknown as Record<string, unknown>);
    if (manageOk(put)) return { ok: true, attempts: attempt + 1, alreadyLive: false };
    const delay = retryDelayMs(failureStatus(put), attempt);
    const error = clip("update_failed: " + (put.threw ?? `HTTP ${put.httpStatus} ${str(put.data?.error)}`), 500);
    if (delay === null) return { ok: false, attempts: attempt + 1, error };
    await sleep(delay);
    attempt++;
    const re = await getItemWithRetry(deps, i.sku);
    if (!re.live.ok) return { ok: false, attempts: attempt, error: error + "; reread_failed: " + re.live.code };
    if (sameText(liveFieldText(re.live, i.lever), i.afterText)) return { ok: true, attempts: attempt, alreadyLive: true };
    quantity = re.live.quantity;
  }
}

/** get_item, or get_item_group when the product is a variation group. */
export async function getListingLive(deps: ListingAutoDeps, sku: string, groupKey: string): Promise<{ live: LiveText; attempts: number }> {
  if (!groupKey) return getItemWithRetry(deps, sku);
  const sleep = deps.sleep ?? defaultSleep;
  let attempt = 0;
  for (;;) {
    const r = await deps.callManageListing({ action: "get_item_group", inventoryItemGroupKey: groupKey });
    if (manageOk(r)) return { live: readLiveGroup(r.data, groupKey), attempts: attempt + 1 };
    const delay = retryDelayMs(failureStatus(r), attempt);
    if (delay === null) {
      return { live: { ok: false, code: "get_item_group_failed", detail: clip(r.threw ?? `HTTP ${r.httpStatus} ${str(r.data?.error)}`, 300) }, attempts: attempt + 1 };
    }
    await sleep(delay);
    attempt++;
  }
}

export async function writeGroupFieldWithRetry(
  deps: ListingAutoDeps,
  i: { lever: TextLever; afterText: string; live: Extract<LiveText, { ok: true }> },
): Promise<{ ok: true; attempts: number; alreadyLive: boolean } | { ok: false; attempts: number; error: string }> {
  const group = i.live.group;
  if (!group || !group.title || !group.variantSKUs.length) return { ok: false, attempts: 0, error: "group_snapshot_incomplete" };
  const sleep = deps.sleep ?? defaultSleep;
  let attempt = 0;
  for (;;) {
    const body = {
      action: "update_item_group",
      inventoryItemGroupKey: group.key,
      title: i.lever === "ebay_title" ? i.afterText : group.title,
      description: i.lever === "ebay_description" ? i.afterText : group.description,
      imageUrls: group.imageUrls,
      aspects: group.aspects,
      variantSKUs: group.variantSKUs,
      variesBy: group.variesBy,
    };
    const allowed = checkListingAutoEbayAction(body.action);
    if (!allowed.ok) return { ok: false, attempts: attempt, error: allowed.reason };
    const put = await deps.callManageListing(body);
    if (manageOk(put)) return { ok: true, attempts: attempt + 1, alreadyLive: false };
    const delay = retryDelayMs(failureStatus(put), attempt);
    const error = clip("update_failed: " + (put.threw ?? `HTTP ${put.httpStatus} ${str(put.data?.error)}`), 500);
    if (delay === null) return { ok: false, attempts: attempt + 1, error };
    await sleep(delay);
    attempt++;
    const re = await getListingLive(deps, "", group.key);
    if (!re.live.ok) return { ok: false, attempts: attempt, error: error + "; reread_failed: " + re.live.code };
    if (sameText(liveFieldText(re.live, i.lever), i.afterText)) return { ok: true, attempts: attempt, alreadyLive: true };
    if (re.live.group) group.title = re.live.group.title, group.description = re.live.group.description, group.imageUrls = re.live.group.imageUrls, group.aspects = re.live.group.aspects, group.variantSKUs = re.live.group.variantSKUs, group.variesBy = re.live.group.variesBy;
  }
}

async function writeListingField(
  deps: ListingAutoDeps,
  i: { sku: string; lever: TextLever; afterText: string; quantity: number; live: Extract<LiveText, { ok: true }> },
): Promise<{ ok: true; attempts: number; alreadyLive: boolean } | { ok: false; attempts: number; error: string }> {
  if (i.live.group) return writeGroupFieldWithRetry(deps, { lever: i.lever, afterText: i.afterText, live: i.live });
  return writeFieldWithRetry(deps, { sku: i.sku, lever: i.lever, afterText: i.afterText, quantity: i.quantity });
}

async function productGroupKey(service: ListingAutoDeps["service"], productId: string): Promise<string> {
  if (!productId) return "";
  const pr = await service.from("products").select("ebay_item_group_key, code, ebay_sku").eq("id", productId).maybeSingle();
  return str(pr.data?.ebay_item_group_key);
}

// ---------------------------------------------------------------------------
// Brief + model draft
// ---------------------------------------------------------------------------

export type Brief = Record<string, unknown>;

/** Data brief for one SKU and lever. Only data we hold; comps / traffic / own sold prices marked absent. Never counts we do not have. */
export function buildBrief(i: {
  lever: TextLever;
  sku: string;
  product: { name?: unknown; code?: unknown };
  variants?: Array<Record<string, unknown>> | null;
  live: { title: string | null; description: string | null; aspects: unknown };
  score?: Record<string, unknown> | null;
  profit90?: { units: number | null; profit_per_unit_cents: number | null; orders: number | null } | null;
  keptFingerprints?: string[];
  lostFingerprints?: string[];
  championText?: string | null;
}): Brief {
  const options: string[] = [];
  for (const v of i.variants ?? []) {
    for (const k of ["title", "option_name", "option_value"]) {
      const s = str(v?.[k]);
      if (s && !options.includes(s)) options.push(s);
    }
    const ov = v?.option_values;
    if (ov && typeof ov === "object") {
      for (const val of Object.values(ov as Record<string, unknown>)) {
        const s = str(val);
        if (s && !options.includes(s)) options.push(s);
      }
    }
  }
  const p = i.profit90 ?? null;
  return {
    lever: i.lever,
    field: i.lever === "ebay_title" ? "title" : "description",
    sku: i.sku,
    product_name: str(i.product.name),
    variant_options: options.slice(0, 30),
    item_specifics: i.live.aspects ?? null,
    live_title: str(i.live.title),
    live_description: clip(i.live.description, BRIEF_TEXT_MAX),
    champion_text: i.championText ? clip(i.championText, BRIEF_TEXT_MAX) : null,
    ebay_score: i.score ?? null,
    trailing_90d: p && p.units !== null
      ? { units: p.units, orders: p.orders, settled_profit_per_unit_usd: p.profit_per_unit_cents === null ? null : Math.round(p.profit_per_unit_cents) / 100 }
      : { status: "absent" },
    kept_fingerprints: (i.keptFingerprints ?? []).slice(0, 20),
    lost_fingerprints: (i.lostFingerprints ?? []).slice(0, 20),
    comps: { status: "absent", note: "no comps table (plan 33 not built)" },
    traffic: { status: "absent", note: "no traffic table (plan 44 not built)" },
    own_sold_prices: { status: "absent" },
  };
}

/** Facts the accuracy check accepts (product name, options, specifics, SKU, live text). */
export function briefFacts(b: Brief): unknown[] {
  return [b.product_name, ...((b.variant_options as unknown[]) ?? []), b.item_specifics ?? "", b.sku, b.live_title, b.live_description];
}

export function buildDraftMessages(brief: Brief, lever: TextLever): Array<{ role: string; content: string }> {
  const field = lever === "ebay_title" ? "title" : "description";
  const rules = [
    "You write ONE eBay listing " + field + " for a small seller. Return JSON only: {\"text\": \"...\"}.",
    lever === "ebay_title"
      ? "Title: plain text, at most " + TITLE_MAX + " characters, no HTML, most important search words first, no repeated word more than twice."
      : "Description: short, accurate, simple HTML allowed (<p>, <ul>, <li>, <br>, <b>) and no scripts, links or images.",
    "Use ONLY facts in the brief (product name, variant options, item specifics, live text). Never invent a color, material, size, count, pack size, brand or feature.",
    "No brand names, licensed characters, car makers, military terms, 'genuine'/'authentic' claims, or replica wording.",
    "No promotional claims (best, cheap, L@@K, wow, sale, free shipping, guaranteed, #1), no ALL CAPS words, no URLs, emails, phone numbers or store names.",
    "Write something different from the live text and from any lost fingerprints. If you cannot improve it honestly, return the live text unchanged.",
    "If the brief has family_prior, use its shape with THIS listing's own facts and live text only. Never copy family_prior.teacher_example or any other listing's title.",
  ].join("\n");
  return [
    { role: "system", content: rules },
    { role: "user", content: JSON.stringify(brief) },
  ];
}

/** Model output -> drafted text, or null. */
export function parseModelDraft(raw: unknown, lever: TextLever): string | null {
  let s = str(raw);
  if (!s) return null;
  if (s.startsWith("```")) s = s.replace(/^```(?:json)?\s*\n?/, "").replace(/\n?```\s*$/, "");
  try {
    const j = JSON.parse(s);
    const t = typeof j === "string" ? j : str((j as Record<string, unknown>)?.text ?? (j as Record<string, unknown>)?.[lever] ?? "");
    const out = str(t);
    if (!out) return null;
    return lever === "ebay_description" ? clip(out, DESCRIPTION_DRAFT_MAX) : out;
  } catch {
    return null;
  }
}

export type DraftResult = { ok: true; text: string; model: string } | { ok: false; reason: string; detail?: string };

/**
 * One-field model draft through the existing OpenAI chat path (same endpoint + model as ebay-ai-autofill).
 * Usage gate: no new draft when usage_week_pct is null or >= 70. Any model failure skips the SKU (no template fallback).
 */
export async function draftOneField(deps: ListingAutoDeps, brief: Brief, lever: TextLever, usageWeekPct: unknown): Promise<DraftResult> {
  if (!draftsAllowed(usageWeekPct)) return { ok: false, reason: "usage_gate", detail: "usage_week_pct " + String(usageWeekPct ?? "null") };
  const key = str(deps.openaiKey);
  if (!key) return { ok: false, reason: "model_unconfigured" };
  const f = deps.fetchImpl ?? fetch;
  const ctrl = typeof AbortController === "function" ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), MODEL_TIMEOUT_MS) : null;
  try {
    let usedModel = DRAFT_MODEL;
    const call = (model: string) => f("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        messages: buildDraftMessages(brief, lever),
        max_completion_tokens: 4000,
        response_format: { type: "json_object" },
      }),
      ...(ctrl ? { signal: ctrl.signal } : {}),
    });
    let resp = await call(DRAFT_MODEL);
    if (resp.status === 404) {
      usedModel = DRAFT_MODEL_FALLBACK;
      resp = await call(DRAFT_MODEL_FALLBACK);
    }
    if (!resp.ok) {
      const eb = await resp.json().catch(() => null);
      return { ok: false, reason: "model_failed", detail: clip("HTTP " + resp.status + " " + usedModel + " " + str(eb?.error?.code ?? eb?.error?.type ?? ""), 200) };
    }
    const c = await resp.json().catch(() => null);
    const raw = c?.choices?.[0]?.message?.content || c?.output?.[0]?.content?.[0]?.text || c?.choices?.[0]?.text || "";
    const text = parseModelDraft(raw, lever);
    if (!text) return { ok: false, reason: "model_failed", detail: "empty or invalid JSON" };
    return { ok: true, text, model: usedModel };
  } catch (e) {
    return { ok: false, reason: "model_failed", detail: clip(errMsg(e), 200) };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

// ---------------------------------------------------------------------------
// Health note (decision + bell, one per Eastern day). Never throws; no buyer names.
// ---------------------------------------------------------------------------

export async function writeTextOptimizeHealthNote(
  // deno-lint-ignore no-explicit-any
  service: any,
  info: { reason: string; skus?: string[]; failures?: string[] },
  nowMs: number,
): Promise<{ written: boolean; dedupe_key: string; error: string | null }> {
  const dedupeKey = healthDedupeKey(nowMs);
  const skus = (info.skus ?? []).filter(Boolean).slice(0, 10);
  const failures = (info.failures ?? []).map((f) => clip(f, 160)).slice(0, 10);
  const title = "Listing text optimizer needs a look";
  const detail = clip("The automatic eBay title/description optimizer hit a problem (" + info.reason + (skus.length ? "; SKUs " + skus.join(", ") : "") + ").", 900);
  const propose = "Check brain_listing_text_trials (status readback_failed / failed, last_error) and the listing on eBay; fix, then let the nightly run retry.";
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
      metrics_before: { plan: "brain/49", reason: info.reason, skus, failures },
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
        created_for_date: easternDate(nowMs),
        decision_id: res.id,
        payload: { item_id: HEALTH_FAIL_PREFIX, propose_only: true, plan: "brain/49", reason: info.reason, skus, failures },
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

type Gate = { ok: true; usageWeekPct: unknown; cap: Record<string, unknown> } | { ok: false; code: string; reason: string };

/**
 * Forward-write gate: settings readable, acts_enabled (kill switch), act_type_enabled.ebay_listing_text_auto,
 * daily_caps.ebay_listing_text_auto. is_test smoke may run while the flag is still false (kill switch and
 * cap still apply).
 */
// deno-lint-ignore no-explicit-any
export async function loadForwardGate(service: any, isTest: boolean, nowMs: number): Promise<Gate> {
  const now = new Date(nowMs);
  const state = await loadGovernorState(service, now);
  // deno-lint-ignore no-explicit-any
  let gateState: any = state;
  if (isTest && state?.settingsReadable && state.settings && state.settings.act_type_enabled?.[ACT_TYPE] !== true) {
    gateState = { ...state, settings: { ...state.settings, act_type_enabled: { ...state.settings.act_type_enabled, [ACT_TYPE]: true } } };
  }
  let counts: { used: number; globalUsed: number | null } | null = null;
  if (state?.settingsReadable && state.settings) {
    const c = await countActWritesToday(service, ACT_TYPE, easternDayStartIso(now), hasGlobalCap(state));
    if (c.ok) counts = { used: c.used, globalUsed: c.globalUsed };
  }
  const g = checkActGate(gateState, ACT_TYPE, counts);
  const active = await countActiveEbayListings(service);
  if (active === null) return { ok: false, code: "catalog_count_unavailable", reason: "Could not count active eBay listings, so the write is refused." };
  const scaled = applyScaledDailyCap(g, state.settings?.daily_caps?.[ACT_TYPE], contentDailyCap(active), counts?.used ?? null);
  if (!scaled.ok) return { ok: false, code: scaled.code, reason: scaled.reason };
  return {
    ok: true,
    usageWeekPct: state.settings?.usage_week_pct ?? null,
    cap: { used: scaled.used, limit: scaled.limit, remaining: scaled.remaining, active_listings: active, flag_bypassed_for_test: gateState !== state },
  };
}

/** Restores protect profit: only the kill switch (settings readable + acts_enabled) gates them; no flag, cap or usage gate. */
// deno-lint-ignore no-explicit-any
export async function loadRestoreGate(service: any, nowMs: number): Promise<{ ok: true } | { ok: false; code: string; reason: string }> {
  const state = await loadGovernorState(service, new Date(nowMs));
  if (!state?.settingsReadable || !state.settings) return { ok: false, code: "settings_unavailable", reason: "Brain settings are unreadable, so the restore is refused." };
  if (state.settings.acts_enabled !== true) return { ok: false, code: "kill_switch_off", reason: "The Brain kill switch is off (acts_enabled = false)." };
  return { ok: true };
}

// ---------------------------------------------------------------------------
// DB readers
// ---------------------------------------------------------------------------

const PRODUCT_COLUMNS = "id, code, name, ebay_sku, ebay_status, ebay_do_not_list, ebay_item_group_key, site_only_backorder";

// deno-lint-ignore no-explicit-any
async function loadTrials(service: any, productId: string): Promise<{ rows: any[]; error: string | null }> {
  const r = await service
    .from(TRIALS_TABLE)
    .select("id, field, kind, role, status, is_test, before_text, after_text, after_fingerprint, written_at, dedupe_key, experiment_id, act_log_id, created_at")
    .eq("product_id", productId)
    .order("created_at", { ascending: false })
    .limit(200);
  if (r.error) return { rows: [], error: errMsg(r.error) };
  return { rows: Array.isArray(r.data) ? r.data : [], error: null };
}

// deno-lint-ignore no-explicit-any
async function loadChampions(service: any, productId: string): Promise<{ rows: any[]; error: string | null }> {
  const r = await service
    .from(CHAMPIONS_TABLE)
    .select("id, field, champion_text, champion_fingerprint, outcome, profit_per_unit, next_challenge_at, challenges_lost")
    .eq("product_id", productId);
  if (r.error) return { rows: [], error: errMsg(r.error) };
  return { rows: Array.isArray(r.data) ? r.data : [], error: null };
}

/** Our last recorded live text for a field: newest non-test trial we actually wrote (forward after_text or restore after_text). */
// deno-lint-ignore no-explicit-any
export function recordedText(trials: any[], field: TextLever): string | null {
  const rows = trials
    .filter((t) => t.field === field && t.is_test !== true && t.written_at && WRITTEN_STATUSES.includes(str(t.status)) && str(t.status) !== "readback_failed")
    .sort((a, b) => Date.parse(str(b.written_at)) - Date.parse(str(a.written_at)));
  if (!rows.length) return null;
  const t = rows[0];
  // A forward trial that was later restored: the restore row is newer and carries the live text.
  return str(t.after_text) || null;
}

// deno-lint-ignore no-explicit-any
async function upsertTrial(service: any, row: Record<string, unknown>): Promise<{ id: string | null; existing: any; error: string | null }> {
  const up = await service.from(TRIALS_TABLE).upsert(row, { onConflict: "dedupe_key", ignoreDuplicates: true }).select("id");
  if (up.error) return { id: null, existing: null, error: errMsg(up.error) };
  const rows = Array.isArray(up.data) ? up.data : [];
  if (rows.length) return { id: rows[0].id, existing: null, error: null };
  const ex = await service.from(TRIALS_TABLE).select("id, status, attempt_count, after_text, written_at").eq("dedupe_key", row.dedupe_key).maybeSingle();
  if (ex.error || !ex.data) return { id: null, existing: null, error: ex.error ? errMsg(ex.error) : "trial missing after upsert" };
  return { id: ex.data.id, existing: ex.data, error: null };
}

// deno-lint-ignore no-explicit-any
async function patchTrial(service: any, id: string, patch: Record<string, unknown>, errors: string[]): Promise<void> {
  const { error } = await service.from(TRIALS_TABLE).update(patch).eq("id", id);
  if (error) errors.push("trial_update_failed: " + errMsg(error));
}

// ---------------------------------------------------------------------------
// Action: write (one forward text write)
// ---------------------------------------------------------------------------

function refusal(code: string, reason: string, extra: Record<string, unknown> = {}): AutoResult {
  return { status: 200, body: { ok: false, mode: LISTING_AUTO_MODE, error: code, reason, written: false, ...extra } };
}

export async function runListingAutoWrite(deps: ListingAutoDeps, b: Record<string, unknown>): Promise<AutoResult> {
  const service = deps.service;
  const nowMs = (deps.now ?? Date.now)();
  const productId = str(b.product_id);
  const isTest = b.is_test === true;
  const dryRun = b.dry_run === true;
  const base: Record<string, unknown> = { action: "write", product_id: productId, is_test: isTest, dry_run: dryRun };
  if (!UUID_RE.test(productId)) return { status: 400, body: { ok: false, mode: LISTING_AUTO_MODE, error: "invalid_product_id", reason: "product_id must be a products uuid.", written: false, ...base } };
  const leverReq = b.lever === undefined || b.lever === null || b.lever === "" ? null : str(b.lever);
  if (leverReq !== null && !(TEXT_LEVERS as readonly string[]).includes(leverReq)) {
    return { status: 400, body: { ok: false, mode: LISTING_AUTO_MODE, error: "lever_not_allowed", reason: "lever must be ebay_title or ebay_description.", written: false, ...base } };
  }
  const givenText = typeof b.after_text === "string" ? b.after_text : null;

  // 1) Seatbelts (kill switch, flag unless is_test, cap).
  const gate = await loadForwardGate(service, isTest, nowMs);
  if (!gate.ok) return refusal(gate.code, gate.reason, base);

  // 2) Product + do-not-list (fail closed: products flag and brainListingGuard deny codes) + group + backorder.
  const guard = await loadListingGuardRow(service, productId);
  const dnl = checkDoNotList(guard);
  if (!dnl.ok) return refusal("do_not_list", "This SKU is on the eBay do-not-list or its flag could not be read; nothing was changed.", { ...base, detail: dnl.reason });
  const pr = await service.from("products").select(PRODUCT_COLUMNS).eq("id", productId).maybeSingle();
  if (pr.error || !pr.data) return refusal("product_lookup_failed", "Could not read the product, so nothing was changed.", { ...base, detail: pr.error ? errMsg(pr.error) : "missing" });
  const product = pr.data;
  if (product.site_only_backorder !== false) {
    return refusal("site_only_backorder", "Site-only backorder SKUs (or an unreadable flag) never go to eBay.", base);
  }
  const sku = listingIdentity(product.ebay_sku, product.code);
  const groupKey = str(product.ebay_item_group_key);
  if (!sku) return refusal("no_ebay_sku", "This product has no eBay SKU or product code.", base);
  base.sku = sku;
  if (groupKey) base.ebay_item_group_key = groupKey;

  // 3) Context reads (each fails closed).
  const stock = await loadSellableByProductId(service, [productId]).catch((e: unknown) => ({ error: errMsg(e) }));
  if (!(stock instanceof Map)) return refusal("stock_unreadable", "Could not read sellable stock.", { ...base, detail: (stock as { error: string }).error });
  const expSku = str(product.code) || sku;
  const open = await service.from("brain_experiments").select("id, sku, lever, status").in("sku", [...new Set([expSku, sku].filter(Boolean))]).in("status", ["proposed", "active"]).eq("is_test", false).limit(5);
  if (open.error) return refusal("experiments_unreadable", "Could not check open experiments.", { ...base, detail: errMsg(open.error) });
  const openGate = gateOpenExperimentForWrite(open.data ?? [], EXPERIMENT_LEVER, expSku);
  if (!openGate.ok) return refusal("open_experiment", "Listing is not eligible: open_experiment.", { ...base, detail: openGate.code });
  const matchedExperimentId = openGate.matchedId;
  const trials = await loadTrials(service, productId);
  if (trials.error) return refusal("trials_unavailable", "Could not read brain_listing_text_trials (migration 20270234 applied?).", { ...base, detail: trials.error });
  const champs = await loadChampions(service, productId);
  if (champs.error) return refusal("champions_unavailable", "Could not read brain_listing_text_champions.", { ...base, detail: champs.error });
  const champOf = (f: TextLever) => champs.rows.find((c) => c.field === f) ?? null;

  // 4) Live listing read before anything is drafted or written.
  const got = await getListingLive(deps, sku, groupKey);
  if (!got.live.ok) return refusal("get_item_failed", "Could not read the live eBay listing, so nothing was changed.", { ...base, detail: got.live.code + " " + got.live.detail });
  const live = got.live;

  // 5) Lever: title first; description when the title champion rests or a title draft was refused.
  const tc = champOf("ebay_title");
  const dc = champOf("ebay_description");
  const lever: TextLever | null = (leverReq as TextLever | null) ?? chooseLever({
    titleChampion: !!tc,
    titleChallengeDue: tc ? championDue(tc.next_challenge_at, nowMs) : false,
    titleDraftRefused: b.title_refused === true,
    descriptionChampion: !!dc,
    descriptionChallengeDue: dc ? championDue(dc.next_challenge_at, nowMs) : false,
  });
  if (!lever) return refusal("no_lever_open", "Both fields have resting champions.", base);
  base.lever = lever;
  const champ = champOf(lever);

  // 6) Eligibility (churn, edited_elsewhere, champion rest, stock, open experiment) from the pure core.
  const realTrials = trials.rows.filter((t) => t.is_test !== true);
  const elig = checkEligibility({
    sku,
    product_id: productId,
    code: product.code,
    ebay_status: product.ebay_status,
    ebay_do_not_list: product.ebay_do_not_list,
    site_only_backorder: product.site_only_backorder,
    ebay_item_group_key: product.ebay_item_group_key,
    sellable_qty: stock.get(productId) ?? 0,
    has_open_experiment: false,
    trials: realTrials.filter((t) => t.kind === "forward" && WRITTEN_STATUSES.includes(str(t.status))).map((t) => ({ kind: t.kind, written_at: t.written_at })),
    recorded_title: recordedText(trials.rows, "ebay_title"),
    recorded_description: recordedText(trials.rows, "ebay_description"),
    live_title: live.title,
    live_description: live.description,
    has_champion: !!champ,
    next_challenge_at: champ?.next_challenge_at ?? null,
  }, nowMs);
  if (!elig.ok) return refusal(elig.reason, "Not eligible for an automatic text change: " + elig.reason + ".", base);

  const lostFps = realTrials.filter((t) => t.field === lever && LOST_STATUSES.includes(str(t.status)) && t.after_fingerprint).map((t) => str(t.after_fingerprint));
  const keptFps = champs.rows.filter((c) => c.field === lever).map((c) => str(c.champion_fingerprint));
  const role = champ ? "challenger" : "initial";
  const beforeText = liveFieldText(live, lever);

  // 6b) Plan 64 phase 5: family prior. Missing plan 64 tables (migration 20270252 not applied) = no family behaviour.
  const variantRows = (await service.from("product_variants").select("title, option_name, option_value, option_values").eq("product_id", productId)).data ?? [];
  let fam: FamilyTextPlan = { mode: "none", reason: "not_loaded", family: null };
  let famSiblingTitles: string[] = [];
  {
    const famTarget = {
      sku: expSku, stock: stock.get(productId) ?? 0, ebay_do_not_list: product.ebay_do_not_list === true,
      backorder: product.site_only_backorder !== false, is_variation_group: !!groupKey, live_title: live.title ?? null,
    };
    const ctx = await loadFamilyTextContext(service, { sku: expSku, lever, target: famTarget });
    if (ctx && "error" in ctx) return refusal("family_unreadable", "Could not read the family pattern tables, so nothing was changed.", { ...base, detail: ctx.error });
    if (ctx) {
      famSiblingTitles = ctx.sibling_titles;
      fam = planFamilyText({
        target: ctx.target, lever, patterns: ctx.patterns, refusals: ctx.refusals, probes: ctx.probes,
        near_duplicate_hold: ctx.near_duplicate_hold, member_excluded: ctx.member_excluded, cap_remaining: Number(gate.cap.remaining ?? 1) > 0 ? 1 : 0,
        live_title: live.title ?? null, facts: titleFacts({ product, variants: variantRows, live_title: live.title ?? null }),
        sibling_titles: ctx.sibling_titles, today: easternDate(nowMs),
      });
    }
    base.family = fam.mode === "none" ? { mode: "none", reason: fam.reason } : { mode: fam.mode, family: fam.family, ...(fam.mode === "hold" ? { reason: fam.reason } : { pattern_key: fam.pattern_key }) };
    if (fam.mode === "hold") return refusal("family_hold", "Family hold on this lever: " + fam.reason + ". Nothing was changed.", { ...base, hold_reason: fam.reason, locked: fam.locked });
  }

  // 7) Brief (no invented counts) and one-field draft.
  let score: Record<string, unknown> | null = null;
  let profit90: { units: number | null; profit_per_unit_cents: number | null; orders: number | null } | null = null;
  try {
    score = (await loadSkuScores(service, [sku])).get(sku) ?? null;
  } catch {
    score = null;
  }
  try {
    const from = new Date(nowMs - BRIEF_PROFIT_DAYS * DAY_MS);
    const to = new Date(nowMs);
    const orders = (await loadWindowOrders(service, [sku], from, to)).get(sku) ?? [];
    const bl = baselineFromOrders(sku, orders, from, to);
    profit90 = { units: bl.baseline_units, profit_per_unit_cents: bl.baseline_profit_per_unit_cents, orders: bl.baseline_orders };
  } catch {
    profit90 = null; // marked absent in the brief, never guessed
  }
  const brief = buildBrief({
    lever,
    sku,
    product,
    variants: variantRows,
    live,
    score,
    profit90,
    keptFingerprints: keptFps,
    lostFingerprints: lostFps,
    championText: champ?.champion_text ?? null,
  });
  if (fam.mode === "apply_watch" || fam.mode === "weak_prior") brief.family_prior = fam.hint;

  let draftText: string | null = givenText;
  let model: string | null = givenText !== null ? "provided" : null;
  // A proven title pattern adapted to this SKU's own facts is the change (no model draft needed).
  if (draftText === null && fam.mode === "apply_watch" && lever === "ebay_title" && fam.adapted_title) {
    draftText = fam.adapted_title;
    model = "family_pattern";
  }
  if (draftText === null) {
    if (dryRun) {
      return { status: 200, body: { ok: true, mode: LISTING_AUTO_MODE, ...base, written: false, would_draft: draftsAllowed(gate.usageWeekPct), role, before_text: beforeText, brief_keys: Object.keys(brief), cap: gate.cap } };
    }
    const d = await draftOneField(deps, brief, lever, gate.usageWeekPct);
    if (!d.ok) {
      if (d.reason !== "usage_gate") {
        await upsertTrial(service, {
          product_id: productId, sku, ebay_item_id: null, field: lever, kind: "forward", role, status: "failed", is_test: isTest,
          before_text: beforeText, before_fingerprint: beforeText ? fingerprint(lever, beforeText) : null,
          skip_reason: d.reason, last_error: clip(d.detail ?? d.reason, 500), brief, model: DRAFT_MODEL,
          dedupe_key: "listing-text-draft-failed:" + sku + ":" + lever + ":" + easternDate(nowMs),
        });
      }
      return refusal(d.reason, d.reason === "usage_gate" ? "Weekly usage is unknown or at least 70%, so no new draft." : "The model draft failed; this SKU is skipped (no template fallback).", { ...base, detail: d.detail ?? null, draft_failed: d.reason !== "usage_gate" });
    }
    draftText = d.text;
    model = d.model;
  }

  // 8) Validate with the core rules, then the plan 27 policy guard.
  const v = validateDraft({
    lever,
    draft: draftText,
    liveText: beforeText,
    liveTitle: live.title,
    facts: briefFacts(brief),
    lostFingerprints: lostFps,
    championFingerprint: champ?.champion_fingerprint ?? null,
  });
  if (!v.ok) {
    if (!dryRun) {
      await upsertTrial(service, {
        product_id: productId, sku, field: lever, kind: "forward", role, status: "refused", is_test: isTest,
        before_text: beforeText, after_text: lever === "ebay_title" ? clip(draftText, TITLE_MAX) : clip(draftText, DESCRIPTION_DRAFT_MAX),
        before_fingerprint: beforeText ? fingerprint(lever, beforeText) : null, after_fingerprint: fingerprint(lever, draftText),
        refusal_reason: v.reason, validation: { ok: false, reason: v.reason, detail: v.detail ?? null }, brief, model,
        dedupe_key: "listing-text-refused:" + sku + ":" + lever + ":" + fingerprint(lever, draftText) + ":" + easternDate(nowMs),
      });
    }
    return refusal("draft_refused", "The drafted text failed validation: " + v.reason + ".", { ...base, refusal_reason: v.reason, detail: v.detail ?? null, draft_failed: true, title_refused: lever === "ebay_title" });
  }
  // 2026-12-23: validated description copy is wrapped in the shared Karry Kraze theme before it is written.
  const afterText = lever === "ebay_description" ? wrapLegacyDescriptionInTheme(v.text, { headline: live.title }) : v.text;
  const fp = v.fingerprint;
  // Plan 64: never copy a sibling's live title or the teacher's text.
  {
    const clone = fam.mode === "none" || fam.mode === "hold" ? null : familyCloneRefusal({ lever, text: afterText, sibling_titles: famSiblingTitles, teacher_example: fam.hint.teacher_example });
    if (clone) return refusal("family_clone", "The draft copies another listing's text (" + clone + "); nothing was changed.", { ...base, refusal_reason: clone, draft_failed: true, title_refused: lever === "ebay_title" });
  }
  // Plan 67 start gate (click / conversion): refuse before any trial, decision or write.
  // Plan 64 amendment: a proven family transfer may land on a quiet listing (harm watch, not a keep test).
  if (fam.mode !== "apply_watch") {
    const sg = await startGateForWrite(service, {
      sku: expSku, lever: EXPERIMENT_LEVER, change_kind: lever, platform: "ebay", is_test: isTest,
      source: LISTING_AUTO_MODE, log: !dryRun,
    });
    if (!sg.allowed) return refusal("visibility_first", "Start gate: this listing is too quiet to reach the data target within 30 days; routed to visibility first. Nothing was changed.", { ...base, hold_reason: "visibility_first", projected_days: sg.projected_days, written: false });
  }  if (deps.policyCheck) {
    const pc = await deps.policyCheck({ productId, sku, text: afterText, isTest });
    if (!pc.ok) return refusal(pc.code, pc.reason, { ...base, detail: pc.detail ?? null, draft_failed: true });
  }
  const dedupeKey = writeDedupeKey(sku, lever, fp) + (isTest ? ":test" : "");
  base.fingerprint = fp;
  base.dedupe_key = dedupeKey;
  if (dryRun) {
    return { status: 200, body: { ok: true, mode: LISTING_AUTO_MODE, ...base, written: false, role, before_text: beforeText, after_text: afterText, validation: "passed", cap: gate.cap } };
  }

  // 9) Idempotency: one trial per SKU + lever + fingerprint. A written one is never written again; an
  //    unfinished one (crash or retry after the write) re-reads get_item before writing.
  const pre = await upsertTrial(service, {
    product_id: productId, sku, field: lever, kind: "forward", role, status: "drafted", is_test: isTest,
    before_text: beforeText, after_text: afterText,
    before_fingerprint: beforeText ? fingerprint(lever, beforeText) : null, after_fingerprint: fp,
    validation: { ok: true }, brief, model, champion_id: champ?.id ?? null,
    champion_profit_per_unit: champ ? num(champ.profit_per_unit) : null,
    profit_per_unit_before: profit90?.profit_per_unit_cents === null || profit90?.profit_per_unit_cents === undefined ? null : profit90.profit_per_unit_cents / 100,
    dedupe_key: dedupeKey,
  });
  if (pre.error || !pre.id) return refusal("trial_log_failed", "Could not log the trial before writing, so nothing was changed.", { ...base, detail: pre.error });
  const trialId = pre.id;
  base.trial_id = trialId;
  if (pre.existing && WRITTEN_STATUSES.includes(str(pre.existing.status))) {
    return { status: 200, body: { ok: true, mode: LISTING_AUTO_MODE, ...base, written: false, idempotent: true, trial_status: pre.existing.status } };
  }
  const priorAttempts = num(pre.existing?.attempt_count) ?? 0;

  // Decision (approved: an act with no bell proposal), then the ONE field write.
  const errors: string[] = [];
  let decisionId: string | null = null;
  try {
    const dec = await insertDecision(service, {
      actor: OPTIMIZER_ACTOR,
      lever: EXPERIMENT_LEVER,
      usage_class: "light",
      status: "approved",
      sku,
      platform: "ebay",
      proposal: "Auto " + (lever === "ebay_title" ? "title" : "description") + " revision on " + sku + ": " + clip(afterText, 200),
      rationale: "brain/49 listing_auto (" + role + ")",
      metrics_before: { field: lever, before_text: clip(beforeText, 1000), profit_90d: brief.trailing_90d },
      policy_flags: { plan: "brain/49", source: LISTING_AUTO_MODE, listing_lever: lever, fingerprint: fp, trial_id: trialId, role, ...familyPolicyFlags(fam) },
      dedupe_key: "listing-auto:" + dedupeKey,
      is_test: isTest,
    });
    decisionId = dec.id;
    if (!dec.created) {
      // Retry of an unfinished trial: a decision left failed by the earlier attempt goes back to approved.
      const cur = await service.from("brain_decisions").select("status").eq("id", dec.id).maybeSingle();
      if (cur.data?.status === "failed") await transitionDecision(service, dec.id, "approved", "listing_auto retry");
    }
  } catch (e) {
    await patchTrial(service, trialId, { status: "failed", last_error: clip("decision_log_failed: " + errMsg(e), 500) }, errors);
    return refusal("decision_log_failed", "Could not record the decision, so nothing was changed.", { ...base, detail: errMsg(e) });
  }

  let w: Awaited<ReturnType<typeof writeListingField>>;
  if (pre.existing) {
    // Retry of an unfinished trial: re-read first (a previous call may already have written it).
    const re = await getListingLive(deps, sku, groupKey);
    if (!re.live.ok) return refusal("get_item_failed", "Could not re-read the live listing before a retry.", { ...base, detail: re.live.code });
    w = sameText(liveFieldText(re.live, lever), afterText)
      ? { ok: true, attempts: 0, alreadyLive: true }
      : await writeListingField(deps, { sku, lever, afterText, quantity: re.live.quantity, live: re.live });
  } else {
    w = await writeListingField(deps, { sku, lever, afterText, quantity: live.quantity, live });
  }
  const attempts = priorAttempts + w.attempts;

  if (!w.ok) {
    const { error: logErr } = await service.from("brain_act_log").insert({
      act_type: ACT_TYPE, product_id: productId, sku, lever, before_text: beforeText, after_text: afterText,
      status: "failed", error: w.error, created_by: null, decision_id: decisionId,
    });
    if (logErr) errors.push("act_log_insert_failed: " + errMsg(logErr));
    await patchTrial(service, trialId, { status: "failed", attempt_count: attempts, last_error: w.error }, errors);
    try {
      await transitionDecision(service, decisionId as string, "failed", w.error);
    } catch (e) {
      errors.push("decision_transition_failed: " + errMsg(e));
    }
    return refusal("update_failed", "eBay did not accept the text change; the old text should still be live.", { ...base, detail: w.error, attempts, ...(errors.length ? { bookkeeping_errors: errors } : {}) });
  }

  // 10) Written. Read back, log after, experiment. Bookkeeping errors are reported, never undo the write.
  const writtenAt = isoAt((deps.now ?? Date.now)());
  const back = await getListingLive(deps, sku, groupKey);
  const readBackOk = back.live.ok && sameText(liveFieldText(back.live, lever), afterText);
  const { data: actRow, error: actErr } = await service.from("brain_act_log").insert({
    act_type: ACT_TYPE, product_id: productId, sku, lever, before_text: beforeText, after_text: afterText,
    status: "applied", error: null, created_by: null, decision_id: decisionId,
  }).select("id").maybeSingle();
  if (actErr) errors.push("act_log_insert_failed: " + errMsg(actErr));
  const actLogId: string | null = actRow?.id ?? null;

  let experimentId: string | null = null;
  const windowDays = windowFor(EXPERIMENT_LEVER);
  if (readBackOk) {
    try {
      const p = await proposeOrMatchExperiment(service, matchedExperimentId, {
        sku: expSku,
        lever: EXPERIMENT_LEVER,
        platform: "ebay",
        hypothesis: fam.mode === "apply_watch"
          ? "Family watch: proven " + fam.family + " " + (lever === "ebay_title" ? "title" : "description") + " pattern applied to " + sku + " (harm-only)"
          : "A clearer eBay " + (lever === "ebay_title" ? "title" : "description") + " lifts settled profit on " + sku,
        change_text: (lever === "ebay_title" ? "title" : "description") + ": " + clip(afterText, 200),
        before_patch: { [lever]: beforeText },
        after_patch: { [lever]: afterText },
        actor: OPTIMIZER_ACTOR,
        rationale: "brain/49 listing_auto trial " + trialId,
        dedupe_key: "experiment:listing-auto:" + trialId,
        is_test: isTest,
        window_days: windowDays,
        policy_flags: { plan: "brain/49", source: LISTING_AUTO_MODE, listing_lever: lever, trial_id: trialId, role, fingerprint: fp, ...familyPolicyFlags(fam) },
      });
      if (p.ok) {
        experimentId = p.experiment_id;
        await activateExperiment(service, {
          experiment_id: p.experiment_id,
          act_log_id: actLogId,
          before_patch: { [lever]: beforeText },
          after_patch: { [lever]: afterText },
          window_days: windowDays,
        });
        if (fam.mode === "apply_watch") {
          const tr = await service.from("brain_family_transfers").insert(familyTransferRow(fam, { receiver_sku: expSku, experiment_id: p.experiment_id, before_text: beforeText, after_text: afterText, is_test: isTest }));
          if (tr.error && !isMissingFamilyTable(errMsg(tr.error))) errors.push("family_transfer_log_failed: " + errMsg(tr.error));
        }
      } else {
        errors.push("experiment_refused: " + p.refused + (p.detail ? " (" + p.detail + ")" : ""));
      }
    } catch (e) {
      errors.push("experiment_failed: " + errMsg(e));
    }
  }

  await patchTrial(service, trialId, {
    status: readBackOk ? "live" : "readback_failed",
    attempt_count: attempts,
    written_at: writtenAt,
    read_back_at: readBackOk ? isoAt((deps.now ?? Date.now)()) : null,
    act_log_id: actLogId,
    experiment_id: experimentId,
    last_error: readBackOk ? (errors.length ? clip(errors.join("; "), 500) : null) : clip("readback_mismatch" + (back.live.ok ? "" : ": " + back.live.code), 500),
  }, errors);
  try {
    await transitionDecision(service, decisionId as string, "acted", "listing_auto: " + lever + " on " + sku, {
      metrics_after: { field: lever, after_text: clip(afterText, 1000), act_log_id: actLogId, experiment_id: experimentId, read_back: readBackOk, write: groupKey ? "update_item_group" : "update_item" },
    });
  } catch (e) {
    errors.push("decision_transition_failed: " + errMsg(e));
  }
  let health: unknown = null;
  if (!readBackOk) health = await writeTextOptimizeHealthNote(service, { reason: "read-back after write did not match", skus: [sku] }, nowMs);

  return {
    status: 200,
    body: {
      ok: true,
      mode: LISTING_AUTO_MODE,
      ...base,
      written: true,
      already_live: w.alreadyLive,
      attempts,
      role,
      field: lever,
      before_text: beforeText,
      after_text: afterText,
      read_back: readBackOk,
      act_log_id: actLogId,
      decision_id: decisionId,
      experiment_id: experimentId,
      window_days: windowDays,
      cap: gate.cap,
      ...(health ? { health } : {}),
      ...(errors.length ? { bookkeeping_errors: errors } : {}),
    },
  };
}

// ---------------------------------------------------------------------------
// Restore (shared by settle and the explicit restore action)
// ---------------------------------------------------------------------------

type RestoreOutcome =
  | { ok: true; restored: boolean; skipped?: string; restoreTrialId: string | null; readBack: boolean; actLogId: string | null }
  | { ok: false; code: string; detail: string };

/**
 * Put restoreText back on one field, only when live text still equals the trial's after_text
 * (else skip as edited_elsewhere). Logs a kind=restore trial + a restore act row (undo_of the forward act).
 */
async function restoreField(
  deps: ListingAutoDeps,
  // deno-lint-ignore no-explicit-any
  trial: any,
  restoreText: string,
  reason: string,
  nowMs: number,
  errors: string[],
): Promise<RestoreOutcome> {
  const service = deps.service;
  const lever = trial.field as TextLever;
  const target = await service.from("products").select("code, ebay_sku, ebay_item_group_key").eq("id", str(trial.product_id)).maybeSingle();
  const sku = listingIdentity(trial.sku, listingIdentity(target.data?.ebay_sku, target.data?.code));
  const groupKey = str(target.data?.ebay_item_group_key);
  const got = await getListingLive(deps, sku, groupKey);
  if (!got.live.ok) return { ok: false, code: "get_item_failed", detail: got.live.code + " " + got.live.detail };
  const liveNow = liveFieldText(got.live, lever);
  if (!sameText(liveNow, trial.after_text)) return { ok: true, restored: false, skipped: "edited_elsewhere", restoreTrialId: null, readBack: false, actLogId: null };
  if (!str(restoreText)) return { ok: false, code: "restore_text_missing", detail: "no before/champion text recorded" };
  if (sameText(liveNow, restoreText)) return { ok: true, restored: false, skipped: "already_restored", restoreTrialId: null, readBack: true, actLogId: null };
  // Re-check do-not-list (fail closed) before any write.
  const guard = await loadListingGuardRow(service, str(trial.product_id));
  const dnl = checkDoNotList(guard);
  if (!dnl.ok) return { ok: false, code: "do_not_list", detail: dnl.reason };

  const dedupeKey = "listing-text-restore:" + str(trial.id);
  const pre = await upsertTrial(service, {
    product_id: trial.product_id, sku, field: lever, kind: "restore", role: "restore", status: "drafted", is_test: trial.is_test === true,
    before_text: liveNow, after_text: restoreText,
    before_fingerprint: fingerprint(lever, liveNow), after_fingerprint: fingerprint(lever, restoreText),
    restore_of_trial_id: trial.id, experiment_id: trial.experiment_id ?? null, validation: { restore: true, reason }, dedupe_key: dedupeKey,
  });
  if (pre.error || !pre.id) return { ok: false, code: "trial_log_failed", detail: str(pre.error) };
  if (pre.existing && str(pre.existing.status) === "restored") return { ok: true, restored: false, skipped: "already_restored", restoreTrialId: pre.id, readBack: true, actLogId: null };

  const w = await writeListingField(deps, { sku, lever, afterText: restoreText, quantity: got.live.quantity, live: got.live });
  if (!w.ok) {
    await service.from("brain_act_log").insert({
      act_type: RESTORE_ACT_TYPE, product_id: trial.product_id, sku, lever, before_text: liveNow, after_text: restoreText,
      status: "failed", error: w.error, created_by: null, undo_of: trial.act_log_id ?? null,
    });
    await patchTrial(service, pre.id, { status: "failed", attempt_count: w.attempts, last_error: w.error }, errors);
    return { ok: false, code: "restore_write_failed", detail: w.error };
  }
  const writtenAt = isoAt((deps.now ?? Date.now)());
  const back = await getListingLive(deps, sku, groupKey);
  const readBack = back.live.ok && sameText(liveFieldText(back.live, lever), restoreText);
  const { data: actRow, error: actErr } = await service.from("brain_act_log").insert({
    act_type: RESTORE_ACT_TYPE, product_id: trial.product_id, sku, lever, before_text: liveNow, after_text: restoreText,
    status: "applied", error: null, created_by: null, undo_of: trial.act_log_id ?? null,
  }).select("id").maybeSingle();
  if (actErr) errors.push("restore_act_log_failed: " + errMsg(actErr));
  if (trial.act_log_id) {
    const { error: undoneErr } = await service.from("brain_act_log").update({ status: "undone" }).eq("id", trial.act_log_id).eq("status", "applied");
    if (undoneErr) errors.push("act_log_undone_failed: " + errMsg(undoneErr));
  }
  await patchTrial(service, pre.id, {
    status: readBack ? "restored" : "readback_failed",
    attempt_count: w.attempts,
    written_at: writtenAt,
    read_back_at: readBack ? writtenAt : null,
    restored_at: writtenAt,
    act_log_id: actRow?.id ?? null,
    last_error: readBack ? null : "readback_mismatch",
  }, errors);
  if (!readBack) await writeTextOptimizeHealthNote(service, { reason: "read-back after restore did not match", skus: [sku] }, nowMs);
  return { ok: true, restored: true, restoreTrialId: pre.id, readBack, actLogId: actRow?.id ?? null };
}

/** Mark the experiment's auto revert as executed (policy_flags merge + status_note). Never throws. */
// deno-lint-ignore no-explicit-any
async function markAutoRevertExecuted(service: any, experimentId: string | null, restoreTrialId: string | null, errors: string[]): Promise<void> {
  if (!experimentId) return;
  try {
    const r = await service.from("brain_experiments").select("policy_flags").eq("id", experimentId).maybeSingle();
    const flags = r.data?.policy_flags && typeof r.data.policy_flags === "object" ? r.data.policy_flags : {};
    const { error } = await service.from("brain_experiments").update({
      policy_flags: { ...flags, auto_revert_executed: true, restore_trial_id: restoreTrialId },
      status_note: "auto_revert_executed",
      reverted_on_channel_at: new Date().toISOString(),
    }).eq("id", experimentId);
    if (error) errors.push("experiment_mark_failed: " + errMsg(error));
  } catch (e) {
    errors.push("experiment_mark_failed: " + errMsg(e));
  }
}

// ---------------------------------------------------------------------------
// Action: settle (closed pipeline experiments -> restore / champion / rest)
// ---------------------------------------------------------------------------

export function verdictOf(e: { outcome?: unknown; closed_reason?: unknown; status?: unknown }): Verdict | "cancelled" | null {
  const o = str(e.outcome);
  if (str(e.status) === "cancelled" || o === "cancelled") return "cancelled";
  if (o === "revert") return /early_harm/.test(str(e.closed_reason)) ? "early_harm" : "revert";
  if (o === "keep") return "keep";
  if (o === "inconclusive") return "inconclusive";
  return null;
}

export async function runListingAutoSettle(deps: ListingAutoDeps, b: Record<string, unknown>): Promise<AutoResult> {
  const service = deps.service;
  const nowMs = (deps.now ?? Date.now)();
  const dryRun = b.dry_run === true;
  const includeTest = b.include_test === true;
  const limit = Math.max(1, Math.min(50, Math.floor(num(b.limit) ?? 20)));
  const errors: string[] = [];
  const items: Array<Record<string, unknown>> = [];

  let q = service.from(TRIALS_TABLE)
    .select("id, product_id, sku, field, role, status, is_test, before_text, after_text, after_fingerprint, experiment_id, act_log_id, champion_id, written_at")
    .eq("kind", "forward").eq("status", "live").not("experiment_id", "is", null);
  if (!includeTest) q = q.eq("is_test", false);
  const tr = await q.order("written_at", { ascending: true }).limit(200);
  if (tr.error) {
    const health = dryRun ? null : await writeTextOptimizeHealthNote(service, { reason: "settle run failed: trials unreadable", failures: [errMsg(tr.error)] }, nowMs);
    return { status: 500, body: { ok: false, mode: LISTING_AUTO_MODE, action: "settle", error: "trials_unavailable", detail: errMsg(tr.error), health } };
  }
  const trials = Array.isArray(tr.data) ? tr.data : [];
  if (!trials.length) return { status: 200, body: { ok: true, mode: LISTING_AUTO_MODE, action: "settle", dry_run: dryRun, closed: 0, items } };
  const ids = [...new Set(trials.map((t) => str(t.experiment_id)))];
  const ex = await service.from("brain_experiments")
    .select("id, status, outcome, closed_reason, metrics_after, is_test")
    .in("id", ids).in("status", ["kept", "reverted", "inconclusive", "cancelled"]);
  if (ex.error) {
    const health = dryRun ? null : await writeTextOptimizeHealthNote(service, { reason: "settle run failed: experiments unreadable", failures: [errMsg(ex.error)] }, nowMs);
    return { status: 500, body: { ok: false, mode: LISTING_AUTO_MODE, action: "settle", error: "experiments_unreadable", detail: errMsg(ex.error), health } };
  }
  const closedById = new Map<string, any>((ex.data ?? []).map((e: any) => [str(e.id), e]));
  const restoreGate = await loadRestoreGate(service, nowMs);
  const readbackFails: string[] = [];

  for (const t of trials) {
    if (items.length >= limit) break;
    const e = closedById.get(str(t.experiment_id));
    if (!e) continue;
    const verdict = verdictOf(e);
    const item: Record<string, unknown> = { trial_id: t.id, sku: t.sku, field: t.field, experiment_id: e.id, verdict, role: t.role };
    items.push(item);
    if (!verdict) {
      item.result = "unknown_outcome";
      continue;
    }
    const ppuCents = num(e.metrics_after?.profit_per_unit_cents);
    const trialPpu = ppuCents === null ? null : ppuCents / 100;
    const ch = await service.from(CHAMPIONS_TABLE).select("id, champion_text, champion_fingerprint, profit_per_unit, challenges_lost").eq("product_id", t.product_id).eq("field", t.field).maybeSingle();
    if (ch.error) {
      item.result = "champion_unreadable";
      errors.push(str(t.id) + " champion: " + errMsg(ch.error));
      continue;
    }
    const champ = ch.data ?? null;
    const isChallenger = str(t.role) === "challenger";
    if (verdict === "cancelled") {
      item.result = "cancelled_rest";
      if (!dryRun) await patchTrial(service, t.id, { status: "inconclusive", experiment_outcome: "cancelled", decided_at: isoAt(nowMs), profit_per_unit_after: trialPpu }, errors);
      continue;
    }
    const groupKey = await productGroupKey(service, str(t.product_id));
    const got = await getListingLive(deps, str(t.sku), groupKey);
    if (!got.live.ok) {
      item.result = "get_item_failed";
      errors.push(str(t.id) + " get_item: " + got.live.code);
      continue;
    }
    const outcome = decideOnClose({
      verdict,
      isChallenger,
      liveText: liveFieldText(got.live, t.field),
      afterText: t.after_text,
      beforeText: t.before_text,
      trialProfitPerUnit: trialPpu,
      championText: champ?.champion_text ?? null,
      championProfitPerUnit: champ ? num(champ.profit_per_unit) : null,
      nowMs,
      closedReason: e.closed_reason, // plan 67: v2 close reasons
    });
    item.action = outcome.action;
    if (dryRun) continue;
    const decided = { experiment_outcome: verdict, decided_at: isoAt(nowMs), profit_per_unit_after: trialPpu, champion_profit_per_unit: champ ? num(champ.profit_per_unit) : null };
    const lostStatus = outcome.recordLost === false ? "restored" : isChallenger ? "lost" : "reverted"; // plan 67: neutral_revert is restored, not lost

    if (outcome.action === "restore") {
      if (!restoreGate.ok) {
        item.result = restoreGate.code; // leave the trial live; the next run retries
        continue;
      }
      const r = await restoreField(deps, t, outcome.restoreText, "settle:" + verdict, nowMs, errors);
      if (!r.ok) {
        item.result = r.code;
        errors.push(str(t.id) + " restore: " + r.code + " " + r.detail);
        if (r.code === "restore_write_failed") readbackFails.push(str(t.sku));
        continue;
      }
      if (r.restored && !r.readBack) readbackFails.push(str(t.sku));
      item.result = r.restored ? "restored" : r.skipped;
      item.restore_trial_id = r.restoreTrialId;
      await patchTrial(service, t.id, { ...decided, status: lostStatus, restored_at: r.restored ? isoAt(nowMs) : null, skip_reason: r.skipped ?? null }, errors);
      if (r.restored) await markAutoRevertExecuted(service, str(e.id), r.restoreTrialId, errors);
      item.auto_revert_executed = r.restored;
      if (isChallenger && champ && outcome.recordLost !== false) {
        const { error } = await service.from(CHAMPIONS_TABLE).update({
          challenges_lost: (num(champ.challenges_lost) ?? 0) + 1,
          last_challenge_at: isoAt(nowMs),
          next_challenge_at: isoAt(outcome.nextChallengeAtMs),
        }).eq("id", champ.id);
        if (error) errors.push(str(t.id) + " champion_update: " + errMsg(error));
      }
    } else if (outcome.action === "skip_restore") {
      item.result = "edited_elsewhere";
      await patchTrial(service, t.id, { ...decided, status: lostStatus, skip_reason: "edited_elsewhere" }, errors);
    } else if (outcome.action === "stay") {
      // Plan 67: neutral_keep / not_enough_traffic. The current text stays live; no champion row, no lost fingerprint.
      item.result = str(e.closed_reason) === "not_enough_traffic" ? "not_enough_traffic_stay" : "neutral_stay";
      await patchTrial(service, t.id, { ...decided, status: "inconclusive" }, errors);
    } else if (outcome.action === "champion" || outcome.action === "rest") {
      const isKeep = outcome.action === "champion";
      const row: Record<string, unknown> = {
        product_id: t.product_id,
        sku: t.sku,
        field: t.field,
        champion_text: isKeep ? outcome.championText : str(t.after_text),
        champion_fingerprint: str(t.after_fingerprint) || fingerprint(t.field, t.after_text),
        outcome: isKeep ? "keep" : "inconclusive",
        profit_per_unit: isKeep ? outcome.profitPerUnit : trialPpu,
        units: num(e.metrics_after?.window_units),
        source_trial_id: t.id,
        source_experiment_id: e.id,
        crowned_at: isoAt(nowMs),
        next_challenge_at: isoAt(outcome.nextChallengeAtMs),
        last_challenge_at: isChallenger ? isoAt(nowMs) : null,
      };
      if (str(t.field) === "ebay_title" && str(row.champion_text).length > TITLE_MAX) {
        item.result = "champion_text_too_long";
        continue;
      }
      const { data: up, error } = await service.from(CHAMPIONS_TABLE).upsert(row, { onConflict: "product_id,field" }).select("id").maybeSingle();
      if (error) {
        item.result = "champion_write_failed";
        errors.push(str(t.id) + " champion: " + errMsg(error));
        continue;
      }
      item.result = isKeep ? "champion" : "rest";
      await patchTrial(service, t.id, { ...decided, status: isKeep ? "kept" : "inconclusive", champion_id: up?.id ?? champ?.id ?? null }, errors);
    }
  }

  let health: unknown = null;
  if (!dryRun && (readbackFails.length || errors.length)) {
    health = await writeTextOptimizeHealthNote(service, {
      reason: readbackFails.length ? "restore write or read-back failed" : "settle step errors",
      skus: readbackFails,
      failures: errors,
    }, nowMs);
  }
  return {
    status: 200,
    body: { ok: errors.length === 0, mode: LISTING_AUTO_MODE, action: "settle", dry_run: dryRun, closed: items.length, items, ...(errors.length ? { errors } : {}), ...(health ? { health } : {}) },
  };
}

// ---------------------------------------------------------------------------
// Action: restore (explicit, e.g. the live smoke cleanup)
// ---------------------------------------------------------------------------

export async function runListingAutoRestore(deps: ListingAutoDeps, b: Record<string, unknown>): Promise<AutoResult> {
  const service = deps.service;
  const nowMs = (deps.now ?? Date.now)();
  const trialId = str(b.trial_id);
  const dryRun = b.dry_run === true;
  const base = { action: "restore", trial_id: trialId, dry_run: dryRun };
  if (!UUID_RE.test(trialId)) return { status: 400, body: { ok: false, mode: LISTING_AUTO_MODE, ...base, error: "invalid_trial_id", reason: "trial_id must be a brain_listing_text_trials uuid." } };
  const r = await service.from(TRIALS_TABLE)
    .select("id, product_id, sku, field, kind, role, status, is_test, before_text, after_text, after_fingerprint, experiment_id, act_log_id")
    .eq("id", trialId).maybeSingle();
  if (r.error || !r.data) return refusal("trial_not_found", "Could not read that trial.", { ...base, detail: r.error ? errMsg(r.error) : "missing" });
  const t = r.data;
  if (t.kind !== "forward" || !["live", "readback_failed", "written"].includes(str(t.status))) {
    return refusal("trial_not_restorable", "Only a live forward trial can be restored.", { ...base, trial_status: t.status });
  }
  const gate = await loadRestoreGate(service, nowMs);
  if (!gate.ok) return refusal(gate.code, gate.reason, base);
  if (dryRun) return { status: 200, body: { ok: true, mode: LISTING_AUTO_MODE, ...base, would_restore: true, sku: t.sku, field: t.field } };
  const errors: string[] = [];
  const out = await restoreField(deps, t, str(t.before_text), "explicit_restore", nowMs, errors);
  if (!out.ok) return refusal(out.code, "The restore did not complete.", { ...base, detail: out.detail, ...(errors.length ? { bookkeeping_errors: errors } : {}) });
  if (out.restored || out.skipped === "already_restored") {
    await patchTrial(service, t.id, { status: "restored", restored_at: isoAt(nowMs), skip_reason: out.skipped ?? null }, errors);
    if (t.experiment_id) {
      const { error } = await service.from("brain_experiments").update({ status: "cancelled", status_note: "listing_auto_restore" }).eq("id", t.experiment_id).in("status", ["proposed", "active"]);
      if (error) errors.push("experiment_cancel_failed: " + errMsg(error));
    }
  }
  return {
    status: 200,
    body: { ok: true, mode: LISTING_AUTO_MODE, ...base, sku: t.sku, field: t.field, restored: out.restored, skipped: out.skipped ?? null, read_back: out.readBack, restore_trial_id: out.restoreTrialId, ...(errors.length ? { bookkeeping_errors: errors } : {}) },
  };
}

// ---------------------------------------------------------------------------
// Entry
// ---------------------------------------------------------------------------

/** brain-safe-act listing_auto entry (caller already checked cron secret / exact service key). */
export async function runListingAuto(deps: ListingAutoDeps, body: unknown): Promise<AutoResult> {
  const b = body && typeof body === "object" && !Array.isArray(body) ? body as Record<string, unknown> : {};
  const action = str(b.action) || "write";
  try {
    if (action === "write") return await runListingAutoWrite(deps, b);
    if (action === "settle") return await runListingAutoSettle(deps, b);
    if (action === "restore") return await runListingAutoRestore(deps, b);
    return { status: 400, body: { ok: false, mode: LISTING_AUTO_MODE, error: "invalid_action", reason: 'action must be "write", "settle" or "restore".' } };
  } catch (e) {
    const nowMs = (deps.now ?? Date.now)();
    const health = await writeTextOptimizeHealthNote(deps.service, { reason: "listing_auto " + action + " threw", failures: [errMsg(e)] }, nowMs);
    return { status: 500, body: { ok: false, mode: LISTING_AUTO_MODE, action, error: "listing_auto_failed", detail: clip(errMsg(e), 500), health } };
  }
}

