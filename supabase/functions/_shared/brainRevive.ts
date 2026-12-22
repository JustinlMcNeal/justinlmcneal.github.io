/**
 * KK Brain revive workflow — Supabase orchestrator (brain/08-revive-workflow phase 5).
 *
 * runRevivePass(service, { dryRun, includeTest, cap }) walks REVIVE-CHECKLIST.md
 * one lever at a time on genuinely quiet eBay listings, using the pure state
 * machine in ./brainReviveCore.ts.
 * Plan 58 phase 2: a step whose optimizer flag is on is HANDED OFF with no proposal (decision
 * 'approved' + the plan 45 experiment slot the optimizer activates + one info bell per SKU);
 * a step whose optimizer is off waits and writes nothing. Only propose_end stays a proposal.
 * Bell rows use one undated key per SKU (reviveSkuBellKey); a new pass updates that row.
 * Pre-58 notes (historical):
 *   - step proposal  -> 1 brain_decisions row (actor 'revive', status 'proposed')
 *                       + 1 proposed brain_experiments row + 1 'revive' bell row
 *   - propose_end    -> 1 brain_decisions row (lever 'propose_end') + package
 *                       stamped on the cycle's latest experiment + 1 'action' bell row
 *   - graduate       -> next_action 'continue' stamped on the cycle's latest row
 * It never moves an experiment to 'active', never calls a marketplace, and never
 * takes a listing down (humans do that).
 *
 * Plan 50 (brain/50-revive-relist phase 4): revive itself still writes no listing.
 * When a step's optimizer auto flag is on, the pass hands that step to plan 49
 * (title -> listing_auto) or plan 54 (price / ads / Best Offer -> price_auto_apply)
 * through opts.handoff; those optimizers own floors, caps, churn limits, the write
 * and restores. A matching proposed row may be activated by them (plan 45 rule).
 * Frozen coins are never selected; a seasonal off-season SKU is held before step 1.
 * Handoffs share the cap of 5 new actions per pass. dryRun => no handoff call. dryRun => zero writes (preview only).
 * A quiet pass (nothing to do) writes zero rows.
 *
 * Schema notes (README "Phase 1 findings"):
 *   - brain_experiments.relaunch_week is BOOLEAN NOT NULL: nightly Revive writes
 *     false (the "null"/no-relaunch value for this column).
 *   - products.site_only_backorder may not exist yet: products are read with
 *     select("*") and the flag is read dynamically (only === true counts).
 *   - reviews.product_id is the TEXT product code (joined to products.code).
 *   - brain_notifications has no is_test column: is_test smoke bell rows use a
 *     'smoke-' dedupe_key and created_for_date '2000-01-01'.
 *
 * Erasable TypeScript only; no runtime URL imports (type-only supabase import,
 * same as brainLog.ts / brainExperiment.ts).
 */

import { snoozeKey } from "./brainChoiceCore.ts";
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  buildProposeEndPackage,
  checklistStep,
  collectCycleSkips,
  countNonCancelledSales,
  DAY_MS,
  evaluateReviveEligibility,
  isOpenRow,
  isStuckReviveHandoffSlot,
  reviveHandoffDeclined,
  REVIVE_HANDOFF_DECLINED,
  REVIVE_HANDOFF_UNAPPLIED,
  landedCpi,
  type LandedCpi,
  parseReviveStep,
  REVIVE_NIGHTLY_CAP,
  REVIVE_QUIET_DAYS_LONG,
  isFrozenCoin,
  openExperimentGate,
  reviveActionKey,
  reviveSkuBellKey,
  reviveStepDisposition,
  routeForLever,
  seasonHold,
  type ReviveAutoFlags,
  type ReviveRoute,
  type ReviveAction,
  type ReviveBundleRule,
  type ReviveExperimentRow,
  type ReviveLeverContext,
  type ReviveReview,
  type ReviveSale,
  type ReviveSkip,
  resolveNextReviveAction,
} from "./brainReviveCore.ts";
import { canonicalLever, loadSellableByProductId, loadSkuScores } from "./brainExperiment.ts";
import { insertDecision, transitionDecision } from "./brainLog.ts";
import { easternDateKey } from "./brainPulseUtils.ts";

// Re-export the pure core so callers import one module.
export * from "./brainReviveCore.ts";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

export const REVIVE_ACTOR = "revive";
export const REVIVE_THEME = "revive";
export const REVIVE_PRODUCT_LIMIT = 500;
export const SMOKE_BELL_DATE = "2000-01-01";
export const SMOKE_PREFIX = "smoke-";

const PAGE_SIZE = 1000;
const IN_CHUNK = 150;
const MAX_PAGES = 100;

/** Postgres / PostgREST codes meaning "relation or column is not there (yet)". */
const MISSING_SOURCE_CODES = new Set(["42P01", "42703", "PGRST205", "PGRST204", "PGRST200", "PGRST202", "PGRST100"]);

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type RevivePassOptions = {
  dryRun?: boolean;
  /** Smoke isolation: read and write only is_test = true experiment/decision rows. */
  includeTest?: boolean;
  /** Max new proposals (step + propose_end) per pass. Default 5. */
  cap?: number;
  /** Optional SKU allow-list (smoke runs). */
  skus?: string[] | null;
  now?: Date;
  /** Plan 50: optimizer auto flags (brain_settings). Absent => all off (proposal only). */
  flags?: ReviveAutoFlags | null;
  /** Plan 50: starts the plan 49 / plan 54 optimizer for one SKU. Absent => proposal only. */
  handoff?: ReviveHandoff | null;
};

export type ReviveApplyRoute = Exclude<ReviveRoute, { route: "proposal_only" }>;

export type ReviveHandoffRequest = {
  sku: string;
  product_id: string;
  step: number | null;
  lever: string;
  route: ReviveApplyRoute;
  experiment_id: string | null;
  dry_run: boolean;
};

/** ok = the optimizer answered (a refusal is ok); applied = it wrote the change. */
export type ReviveHandoffResult = { ok: boolean; applied: boolean; code: string; refused?: boolean };

export type ReviveHandoff = (req: ReviveHandoffRequest) => Promise<ReviveHandoffResult>;

export type ReviveSourceStatus = "ok" | "missing" | "error";

export type RevivePreviewItem = {
  sku: string;
  cycle_key: string;
  kind: "propose_step" | "propose_end" | "graduate" | "handoff" | "handoff_step" | "optimizer_off" | "release_stuck_slot";
  route?: string;
  handoff?: ReviveHandoffResult | null;
  step?: number;
  lever?: string;
  attempt?: number;
  next_action?: string;
  dedupe_key?: string;
  ebay_score: number | null;
  skips: ReviveSkip[];
  written: boolean;
  decision_id?: string | null;
  experiment_id?: string | null;
  notification_key?: string | null;
  note?: string;
};

export type RevivePassResult = {
  ok: true;
  dry_run: boolean;
  include_test: boolean;
  cap: number;
  scanned: number;
  started_cycles: number;
  /** Step proposals (always 0 since plan 58: steps hand off or wait). */
  proposals: number;
  /** Plan 58: steps handed straight to an optimizer (no proposal row). */
  handoff_steps: number;
  /** Plan 58: steps waiting because the optimizer's own flag is off (no write). */
  optimizer_off: number;
  propose_ends: number;
  graduated: number;
  paused: Record<string, number>;
  blocked: Record<string, number>;
  over_cap: number;
  rows_written: number;
  /** Plan 50: optimizer calls made, changes applied, and failed calls (SKU + code). */
  handoffs: number;
  applied: number;
  handoff_failures: string[];
  sources: Record<string, ReviveSourceStatus>;
  items: RevivePreviewItem[];
};

type Row = Record<string, unknown>;

// deno-lint-ignore no-explicit-any
type QueryFactory = () => any;

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

function errText(e: unknown): string {
  if (!e) return "unknown error";
  if (typeof e === "object" && e && "message" in e) return String((e as { message?: unknown }).message);
  return String(e);
}

function errCode(e: unknown): string {
  if (e && typeof e === "object" && "code" in e) return String((e as { code?: unknown }).code ?? "");
  return "";
}

/** True for "relation/view/column does not exist" style errors (optional sources degrade). */
export function isMissingSourceError(e: unknown): boolean {
  if (MISSING_SOURCE_CODES.has(errCode(e))) return true;
  return /does not exist|could not find|schema cache/i.test(errText(e));
}

function str(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const s = String(v);
  return s === "" ? null : s;
}

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

class SourceError extends Error {
  pg: unknown;
  constructor(label: string, pg: unknown) {
    super("brain_revive: " + label + ": " + errText(pg));
    this.pg = pg;
  }
}

/** Paginated .range() read; the factory must apply a deterministic ORDER BY. */
async function readAllPages(label: string, factory: QueryFactory): Promise<Row[]> {
  const out: Row[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const from = page * PAGE_SIZE;
    const res = await factory().range(from, from + PAGE_SIZE - 1);
    if (res.error) throw new SourceError(label, res.error);
    const rows = (res.data ?? []) as Row[];
    out.push(...rows);
    if (rows.length < PAGE_SIZE) return out;
  }
  throw new Error("brain_revive: " + label + ": exceeded " + MAX_PAGES + " pages");
}

/** 150-id chunked .in() read, each chunk paginated. */
async function readInChunks(label: string, ids: string[], factory: (ids: string[]) => ReturnType<QueryFactory>): Promise<Row[]> {
  const out: Row[] = [];
  for (const part of chunk(ids, IN_CHUNK)) out.push(...(await readAllPages(label, () => factory(part))));
  return out;
}

/** Optional source: any error degrades to [] (status 'missing' for absent view/column, else 'error'). */
async function optionalRows(
  sources: Record<string, ReviveSourceStatus>,
  label: string,
  load: () => Promise<Row[]>,
): Promise<Row[]> {
  try {
    const rows = await load();
    sources[label] = "ok";
    return rows;
  } catch (e) {
    const pg = e instanceof SourceError ? e.pg : e;
    sources[label] = isMissingSourceError(pg) ? "missing" : "error";
    return [];
  }
}

function bump(m: Record<string, number>, k: string): void {
  m[k] = (m[k] ?? 0) + 1;
}

function asSkips(v: unknown): ReviveSkip[] {
  return Array.isArray(v) ? (v.filter((s) => s && typeof s === "object") as ReviveSkip[]) : [];
}

function cycleKeyOf(r: Row | ReviveExperimentRow): string | null {
  const pf = (r as Row).policy_flags;
  if (!pf || typeof pf !== "object") return null;
  const k = (pf as Row).revive_cycle_key;
  return typeof k === "string" && k.trim() ? k.trim() : null;
}

function rowStart(r: Row): number {
  for (const k of ["started_at", "created_at", "updated_at"]) {
    const t = Date.parse(String(r[k] ?? ""));
    if (Number.isFinite(t)) return t;
  }
  return 0;
}

function toExperimentRow(r: Row): ReviveExperimentRow {
  return {
    id: str(r.id) ?? undefined,
    sku: str(r.sku) ?? undefined,
    lever: String(r.lever ?? ""),
    status: String(r.status ?? ""),
    revive_step: (r.revive_step as string | null) ?? null,
    outcome: str(r.outcome),
    closed_reason: str(r.closed_reason),
    next_action: str(r.next_action),
    relaunch_week: r.relaunch_week === true,
    skips: asSkips(r.skips),
    policy_flags: (r.policy_flags && typeof r.policy_flags === "object" ? r.policy_flags : {}) as Record<string, unknown>,
    started_at: str(r.started_at),
    closed_at: str(r.closed_at),
    updated_at: str(r.updated_at),
    created_at: str(r.created_at),
  };
}

/** 'smoke-' prefix for is_test keys (decisions + bell), so live keys never collide with smoke rows. */
function keyFor(base: string, isTest: boolean): string {
  return isTest ? SMOKE_PREFIX + base : base;
}

export function reviveStepDedupeKey(sku: string, cycleKey: string, step: number, lever: string, attempt: number): string {
  const canon = canonicalLever(lever) ?? lever;
  return "revive-step:" + sku + ":" + cycleKey + ":" + step + ":" + canon + ":" + attempt;
}

/** Plan 50 health: one decision per Eastern day when a revive pass fails. */
export function reviveFailDedupeKey(now: Date = new Date()): string {
  return "revive-fail:" + easternDateKey(now);
}

/** One health decision + bell per Eastern day (dedupe revive-fail:<date>). Never throws; dryRun writes nothing. */
export async function writeReviveFailHealth(
  sb: SupabaseClient,
  info: { dry_run: boolean; errors: string[] },
  now: Date = new Date(),
): Promise<{ written: boolean; dedupe_key: string; decision_id: string | null; error: string | null }> {
  const dedupeKey = reviveFailDedupeKey(now);
  if (info.dry_run) return { written: false, dedupe_key: dedupeKey, decision_id: null, error: null };
  const errors = info.errors.slice(0, 5).map((s) => String(s).slice(0, 300));
  const title = "Revive pass failed";
  const detail = "The nightly revive pass hit " + info.errors.length + " error(s): " + (errors.join("; ") || "unknown") + ". Revive ended no listing.";
  const propose = "Check brain-ebay-pulse evaluate logs (revive_error / revive.handoff_failures), fix the cause, then re-run mode evaluate with dry_run first.";
  try {
    const d = await insertDecision(sb, {
      actor: REVIVE_ACTOR,
      lever: "health",
      usage_class: "light",
      status: "proposed",
      platform: "ebay",
      dedupe_key: dedupeKey,
      issue_key: "revive-fail",
      proposal: propose,
      rationale: detail,
      metrics_before: { plan: "brain/50", errors },
    });
    const { data, error } = await sb
      .from("brain_notifications")
      .upsert({
        dedupe_key: dedupeKey,
        theme: "health",
        severity: "action",
        sku: null,
        title,
        detail,
        propose,
        created_for_date: easternDateKey(now),
        decision_id: d.id,
        payload: { item_id: "revive-fail", propose_only: true, plan: "brain/50", errors },
      }, { onConflict: "dedupe_key", ignoreDuplicates: true })
      .select("dedupe_key");
    if (error) return { written: false, dedupe_key: dedupeKey, decision_id: d.id, error: "health_bell: " + errText(error) };
    return { written: Array.isArray(data) && data.length > 0, dedupe_key: dedupeKey, decision_id: d.id, error: null };
  } catch (e) {
    return { written: false, dedupe_key: dedupeKey, decision_id: null, error: "health: " + errText(e) };
  }
}

export function reviveProposeEndKey(sku: string, cycleKey: string): string {
  return "revive-propose-end:" + sku + ":" + cycleKey;
}

/** Bell dedupe_key + created_for_date: live rows are date-scoped, is_test rows are smoke-dated. */
export function reviveBellKey(decisionKey: string, isTest: boolean, today: string, sku?: string | null): { dedupe_key: string; created_for_date: string } {
  if (isTest) {
    const k = decisionKey.startsWith(SMOKE_PREFIX) ? decisionKey : SMOKE_PREFIX + decisionKey;
    return { dedupe_key: k, created_for_date: SMOKE_BELL_DATE };
  }
  // Plan 58: one live row per SKU, no date in the key.
  if (sku && String(sku).trim()) return { dedupe_key: reviveSkuBellKey(String(sku)), created_for_date: today };
  return { dedupe_key: today + ":" + decisionKey, created_for_date: today };
}

// ---------------------------------------------------------------------------
// Loaders (first-party tables only)
// ---------------------------------------------------------------------------

type ProductRow = {
  id: string;
  code: string;
  name: string | null;
  ebay_status: string | null;
  ebay_do_not_list: boolean | null;
  site_only_backorder: boolean;
  ebay_price_cents: number | null;
  price_usd: number | null;
  unit_cost_usd: number | null;
  weight_g: number | null;
  created_at: string | null;
};

async function loadReviveProducts(sb: SupabaseClient, skus: string[] | null): Promise<ProductRow[]> {
  // select("*") so a missing pre-Plan-17 site_only_backorder column can never throw 42703.
  let q = sb
    .from("products")
    .select("*")
    .eq("ebay_status", "active")
    .eq("ebay_do_not_list", false);
  if (skus && skus.length) q = q.in("code", skus);
  const { data, error } = await q.order("code", { ascending: true }).limit(REVIVE_PRODUCT_LIMIT);
  if (error) throw new SourceError("products", error);
  const out: ProductRow[] = [];
  for (const r of (data ?? []) as Row[]) {
    const id = str(r.id);
    const code = str(r.code);
    if (!id || !code) continue;
    out.push({
      id,
      code,
      name: str(r.name),
      ebay_status: str(r.ebay_status),
      // Fail closed: only an explicit false passes.
      ebay_do_not_list: r.ebay_do_not_list === false ? false : r.ebay_do_not_list === true ? true : null,
      // Dynamic read: absent column => undefined => not backorder.
      site_only_backorder: r["site_only_backorder"] === true,
      ebay_price_cents: num(r.ebay_price_cents),
      price_usd: num(r.price),
      unit_cost_usd: num(r.unit_cost),
      weight_g: num(r.weight_g),
      created_at: str(r.created_at),
    });
  }
  return out;
}

/** product_id -> ebay_listing_inventory_cache.created_at values (Plan 06 GREATEST age input). */
async function loadCacheCreatedAts(sb: SupabaseClient, productIds: string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  if (!productIds.length) return out;
  const rows = await readInChunks("ebay_listing_inventory_cache", productIds, (ids) =>
    sb
      .from("ebay_listing_inventory_cache")
      .select("product_id, created_at")
      .in("product_id", ids)
      .order("product_id", { ascending: true })
      .order("created_at", { ascending: true })
  );
  for (const r of rows) {
    const pid = str(r.product_id);
    const at = str(r.created_at);
    if (!pid || !at) continue;
    const list = out.get(pid) ?? [];
    list.push(at);
    out.set(pid, list);
  }
  return out;
}

/** SKU -> 90d eBay sales (v_ebay_product_recent_sales + orders_raw refund fields). */
async function loadRecentSales(sb: SupabaseClient, skus: Set<string>, now: Date): Promise<Map<string, ReviveSale[]>> {
  const out = new Map<string, ReviveSale[]>();
  if (!skus.size) return out;
  const since = new Date(now.getTime() - REVIVE_QUIET_DAYS_LONG * DAY_MS);
  const sales = await readAllPages("v_ebay_product_recent_sales", () =>
    sb
      .from("v_ebay_product_recent_sales")
      .select("product_code, kk_order_id, sold_at")
      .gte("sold_at", since.toISOString())
      .lte("sold_at", now.toISOString())
      .order("sold_at", { ascending: true })
      .order("kk_order_id", { ascending: true })
      .order("product_code", { ascending: true })
  );
  const lines: { sku: string; oid: string | null; sold_at: string }[] = [];
  for (const r of sales) {
    const sku = str(r.product_code);
    const at = str(r.sold_at);
    if (!sku || !at || !skus.has(sku)) continue;
    lines.push({ sku, oid: str(r.kk_order_id), sold_at: at });
  }
  const orderIds = [...new Set(lines.map((l) => l.oid).filter(Boolean) as string[])].sort();
  const refundBy = new Map<string, { refund_status: string | null; refund_reason: string | null }>();
  if (orderIds.length) {
    const raw = await readInChunks("orders_raw", orderIds, (ids) =>
      sb
        .from("orders_raw")
        .select("kk_order_id, stripe_checkout_session_id, refund_status, refund_reason")
        .in("kk_order_id", ids)
        .order("kk_order_id", { ascending: true })
        .order("stripe_checkout_session_id", { ascending: true })
    );
    for (const r of raw) {
      const oid = str(r.kk_order_id);
      if (!oid || refundBy.has(oid)) continue;
      refundBy.set(oid, { refund_status: str(r.refund_status), refund_reason: str(r.refund_reason) });
    }
  }
  for (const l of lines) {
    const refund = l.oid ? refundBy.get(l.oid) : undefined;
    const list = out.get(l.sku) ?? [];
    list.push({ sold_at: l.sold_at, refund_status: refund?.refund_status ?? null, refund_reason: refund?.refund_reason ?? null });
    out.set(l.sku, list);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Writers (skipped entirely in dryRun)
// ---------------------------------------------------------------------------

type BellInput = {
  decisionKey: string;
  isTest: boolean;
  today: string;
  severity: "warn" | "action";
  sku: string;
  title: string;
  detail: string;
  propose: string;
  decisionId: string;
  payload: Record<string, unknown>;
};

/**
 * Plan 58: one 'revive' bell row per SKU. A new pass UPDATES the SKU's row (re-opens it with the
 * new step) instead of opening another, then dismisses any other open revive row for the SKU.
 * Smoke rows keep their own keys and the old ignore-duplicates behaviour. Returns its dedupe_key.
 */
async function upsertReviveBell(sb: SupabaseClient, b: BellInput): Promise<string> {
  const k = reviveBellKey(b.decisionKey, b.isTest, b.today, b.sku);
  const live = !b.isTest;
  const row = {
    dedupe_key: k.dedupe_key,
    theme: REVIVE_THEME,
    severity: b.severity,
    sku: b.sku,
    title: b.title,
    detail: b.detail,
    propose: b.propose,
    decision_id: b.decisionId,
    created_for_date: k.created_for_date,
    payload: {
      source: "brain-revive",
      item_id: b.decisionKey,
      propose_only: true,
      is_test: b.isTest,
      ...b.payload,
    },
    ...(live ? { dismissed_at: null, acted_at: null, created_at: new Date().toISOString() } : {}),
  };
  const { error } = await sb.from("brain_notifications").upsert(row, { onConflict: "dedupe_key", ignoreDuplicates: !live });
  if (error) throw new Error("brain_revive: bell upsert failed: " + errText(error));
  if (live) {
    const sup = await sb
      .from("brain_notifications")
      .update({ dismissed_at: new Date().toISOString() })
      .eq("theme", REVIVE_THEME)
      .eq("sku", b.sku)
      .is("dismissed_at", null)
      .neq("dedupe_key", k.dedupe_key);
    if (sup.error) throw new Error("brain_revive: bell supersede failed: " + errText(sup.error));
  }
  return k.dedupe_key;
}

async function existingDecisionKeys(sb: SupabaseClient, keys: string[]): Promise<Set<string>> {
  const out = new Set<string>();
  if (!keys.length) return out;
  const rows = await readInChunks("brain_decisions", keys, (ids) =>
    sb.from("brain_decisions").select("id, dedupe_key").in("dedupe_key", ids).order("id", { ascending: true })
  );
  for (const r of rows) {
    const k = str(r.dedupe_key);
    if (k) out.add(k);
  }
  return out;
}

// ---------------------------------------------------------------------------
// runRevivePass
// ---------------------------------------------------------------------------

type SkuWork = {
  product: ProductRow;
  score: number | null;
  cycleKey: string;
  isNewCycle: boolean;
  cycleRows: Row[];
  action: ReviveAction;
  cpi: LandedCpi;
  sellable: number;
};

export async function runRevivePass(service: SupabaseClient, opts: RevivePassOptions = {}): Promise<RevivePassResult> {
  const dryRun = opts.dryRun === true;
  const isTest = opts.includeTest === true;
  const capRaw = num(opts.cap);
  const cap = capRaw === null ? REVIVE_NIGHTLY_CAP : Math.max(0, Math.min(REVIVE_NIGHTLY_CAP, Math.floor(capRaw)));
  const now = opts.now instanceof Date ? opts.now : new Date();
  const nowIso = now.toISOString();
  const today = easternDateKey(now);
  const sources: Record<string, ReviveSourceStatus> = {};
  const skuFilter = Array.isArray(opts.skus) ? [...new Set(opts.skus.map((s) => String(s).trim()).filter(Boolean))] : null;

  const result: RevivePassResult = {
    ok: true,
    dry_run: dryRun,
    include_test: isTest,
    cap,
    scanned: 0,
    started_cycles: 0,
    proposals: 0,
    handoff_steps: 0,
    optimizer_off: 0,
    propose_ends: 0,
    graduated: 0,
    paused: {},
    blocked: {},
    over_cap: 0,
    rows_written: 0,
    handoffs: 0,
    applied: 0,
    handoff_failures: [],
    sources,
    items: [],
  };
  // Smoke runs never call an optimizer (is_test isolation).
  const flags: ReviveAutoFlags = isTest ? {} : (opts.flags ?? {});
  const handoff = isTest ? null : (opts.handoff ?? null);
  const actionKeys = new Set<string>();
  // Release an unapplied auto-handoff slot as skipped so the cycle is not locked open.
  const releaseSlot = async (item: RevivePreviewItem, experimentId: string | null, reason: string): Promise<void> => {
    if (!experimentId || dryRun) return;
    const { data, error } = await service
      .from("brain_experiments")
      .update({ status: "skipped", closed_reason: reason, status_note: reason + (item.handoff?.code ? ": " + item.handoff.code.slice(0, 120) : ""), closed_at: nowIso })
      .eq("id", experimentId)
      .eq("status", "proposed")
      .is("started_at", null)
      .eq("is_test", isTest)
      .select("id");
    if (error) {
      item.note = "slot_release_failed: " + errText(error).slice(0, 120);
      return;
    }
    if (Array.isArray(data) && data.length) {
      item.note = "slot_released:" + reason;
      result.rows_written += 1;
    }
  };
  const callHandoff = async (item: RevivePreviewItem, req: ReviveHandoffRequest): Promise<void> => {
    if (!handoff) {
      item.note = "handoff_unavailable";
      return;
    }
    try {
      const r = await handoff(req);
      item.handoff = r;
      result.handoffs += 1;
      if (r.applied) result.applied += 1;
      if (!r.ok) result.handoff_failures.push(req.sku + " " + req.lever + " " + r.code);
    } catch (e) {
      item.handoff = { ok: false, applied: false, code: "handoff_threw" };
      result.handoffs += 1;
      result.handoff_failures.push(req.sku + " " + req.lever + " handoff_threw: " + errText(e).slice(0, 200));
    }
    if (reviveHandoffDeclined(req.route.route, item.handoff)) await releaseSlot(item, req.experiment_id, REVIVE_HANDOFF_DECLINED);
  };

  // ---- Required sources (throw: caller fails open around the whole pass) ----
  const allProducts = await loadReviveProducts(service, skuFilter);
  sources.products = "ok";
  const products = allProducts.filter((p) => {
    if (p.ebay_do_not_list !== false) {
      bump(result.blocked, "ebay_do_not_list");
      return false;
    }
    if (p.site_only_backorder) {
      bump(result.blocked, "site_only_backorder");
      return false;
    }
    if (isFrozenCoin(p.code)) {
      bump(result.blocked, "frozen_coin");
      return false;
    }
    return true;
  });
  result.scanned = products.length;
  if (!products.length) return result;

  const codes = products.map((p) => p.code).sort();
  const productIds = products.map((p) => p.id).sort();
  const skuSet = new Set(codes);

  const cacheBy = await loadCacheCreatedAts(service, productIds);
  sources.ebay_listing_inventory_cache = "ok";
  const sellableBy = await loadSellableByProductId(service, productIds);
  sources.v_inventory_channel_sync_candidates = "ok";
  const salesBy = await loadRecentSales(service, skuSet, now);
  sources.v_ebay_product_recent_sales = "ok";

  const experimentRows = await readInChunks("brain_experiments", codes, (ids) =>
    service
      .from("brain_experiments")
      .select(
        "id, sku, platform, lever, status, outcome, closed_reason, next_action, relaunch_week, revive_step, skips, package, policy_flags, decision_id, started_at, closed_at, created_at, updated_at, is_test",
      )
      .in("sku", ids)
      .eq("is_test", isTest)
      .order("sku", { ascending: true })
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
  );
  sources.brain_experiments = "ok";
  const expBy = new Map<string, Row[]>();
  for (const r of experimentRows) {
    const sku = str(r.sku);
    if (!sku) continue;
    const list = expBy.get(sku) ?? [];
    list.push(r);
    expBy.set(sku, list);
  }

  const endRows = await readInChunks("brain_decisions", codes, (ids) =>
    service
      .from("brain_decisions")
      .select("id, sku, dedupe_key, status, updated_at, is_test")
      .eq("lever", "propose_end")
      .eq("is_test", isTest)
      .in("sku", ids)
      .order("id", { ascending: true })
  );
  sources.brain_decisions = "ok";
  const endKeys = new Set<string>();
  const lastEndDismissedBy = new Map<string, string>();
  for (const r of endRows) {
    const k = str(r.dedupe_key);
    if (k) endKeys.add(k);
    const sku = str(r.sku);
    const at = str(r.updated_at);
    if (sku && at && r.status === "dismissed") {
      const prev = lastEndDismissedBy.get(sku);
      if (!prev || Date.parse(at) > Date.parse(prev)) lastEndDismissedBy.set(sku, at);
    }
  }

  // ---- Optional sources (fail open; never throw) ----
  const variantRows = await optionalRows(sources, "product_variants", () =>
    readInChunks("product_variants", productIds, (ids) =>
      service
        .from("product_variants")
        .select("id, product_id, unit_cost_override_cents, stock")
        .in("product_id", ids)
        .order("id", { ascending: true })
    )
  );
  const overrideBy = new Map<string, number>();
  const productByVariant = new Map<string, string>();
  for (const v of variantRows) {
    const pid = str(v.product_id);
    const vid = str(v.id);
    if (!pid) continue;
    if (vid) productByVariant.set(vid, pid);
    const o = num(v.unit_cost_override_cents);
    // Conservative: the highest landed CPI across variants (never invent margin).
    if (o !== null && o > 0) overrideBy.set(pid, Math.max(overrideBy.get(pid) ?? 0, o));
  }

  const bundleRows = await optionalRows(sources, "inventory_bundle_rules", () =>
    readAllPages("inventory_bundle_rules", () =>
      service
        .from("inventory_bundle_rules")
        .select("id, bundle_variant_id, rule_type, is_active")
        .eq("rule_type", "virtual_bundle")
        .order("id", { ascending: true })
    )
  );
  const bundlesBy = new Map<string, ReviveBundleRule[]>();
  for (const b of bundleRows) {
    const pid = productByVariant.get(str(b.bundle_variant_id) ?? "");
    if (!pid) continue;
    const list = bundlesBy.get(pid) ?? [];
    list.push({ rule_type: str(b.rule_type), is_active: b.is_active === false ? false : true });
    bundlesBy.set(pid, list);
  }

  // reviews: product_id (TEXT code), rating, status ONLY — zero PII.
  const reviewRows = await optionalRows(sources, "reviews", () =>
    readInChunks("reviews", codes, (ids) =>
      service
        .from("reviews")
        .select("product_id, rating, status")
        .in("product_id", ids)
        .lte("rating", 2)
        .order("product_id", { ascending: true })
        .order("rating", { ascending: true })
    )
  );
  const reviewsBy = new Map<string, ReviveReview[]>();
  for (const r of reviewRows) {
    const code = str(r.product_id);
    if (!code || r.status === "rejected") continue;
    const list = reviewsBy.get(code) ?? [];
    list.push({ product_id: code, rating: num(r.rating) });
    reviewsBy.set(code, list);
  }

  let scores = new Map<string, Record<string, unknown>>();
  try {
    scores = await loadSkuScores(service, codes);
    sources.brain_sku_scores = scores.size ? "ok" : "missing";
  } catch {
    sources.brain_sku_scores = "error";
  }

  // Plan 32 view; absent today => fail open (season lever skips as not_seasonal_sku).
  const seasonRows = await optionalRows(sources, "v_brain_sku_in_season", () =>
    readInChunks("v_brain_sku_in_season", codes, (ids) => service.from("v_brain_sku_in_season").select("*").in("sku", ids).order("sku", { ascending: true }))
  );
  const seasonBy = new Map<string, { seasonal: boolean | null; in_season: boolean | null }>();
  for (const r of seasonRows) {
    const sku = str(r.sku);
    if (!sku) continue;
    const seasonal = r.seasonal === true || r.is_seasonal === true ? true : r.seasonal === false || r.is_seasonal === false ? false : null;
    const inSeason = r.in_season === true || r.is_in_season === true ? true : r.in_season === false || r.is_in_season === false ? false : null;
    seasonBy.set(sku, { seasonal: seasonal ?? true, in_season: inSeason });
  }

  // Release stuck auto-handoff slots (proposed, never activated, older than REVIVE_HANDOFF_SLOT_MAX_DAYS)
  // as skipped before the state machine runs, so the cycle can move to its next lever.
  for (const r of experimentRows) {
    if (!isStuckReviveHandoffSlot({ status: String(r.status ?? ""), policy_flags: (r.policy_flags ?? {}) as Record<string, unknown>, created_at: str(r.created_at), started_at: str(r.started_at) }, now)) continue;
    const item: RevivePreviewItem = { sku: str(r.sku) ?? "", cycle_key: cycleKeyOf(r) ?? "", kind: "release_stuck_slot", lever: String(r.lever ?? ""), ebay_score: null, skips: [], written: false, experiment_id: str(r.id), note: "stuck_handoff_slot" };
    result.items.push(item);
    if (dryRun) continue;
    await releaseSlot(item, str(r.id), REVIVE_HANDOFF_UNAPPLIED);
    if (item.note === "slot_released:" + REVIVE_HANDOFF_UNAPPLIED) {
      r.status = "skipped";
      r.closed_reason = REVIVE_HANDOFF_UNAPPLIED;
      r.closed_at = nowIso;
      item.written = true;
    }
  }

  // ---- Per-SKU state machine (pure) ----
  const work: SkuWork[] = [];
  // Plan 50: open matching proposals whose optimizer is on (plan 45 match rule).
  const handoffWork: { product: ProductRow; score: number | null; cycleKey: string; row: Row; route: ReviveApplyRoute; lever: string }[] = [];
  for (const p of products) {
    const rows = expBy.get(p.code) ?? [];
    const sales = salesBy.get(p.code) ?? [];
    const sellable = sellableBy.get(p.id) ?? 0;
    const scoreRaw = scores.get(p.code)?.score_ebay;
    const score = typeof scoreRaw === "number" && Number.isFinite(scoreRaw) ? scoreRaw : null;
    const override = overrideBy.get(p.id);
    const cpi = landedCpi({ unit_cost_usd: p.unit_cost_usd, unit_cost_override_cents: override ?? null, weight_g: p.weight_g });
    const ctx: ReviveLeverContext = {
      sku: p.code,
      ebay_price_cents: p.ebay_price_cents,
      cpi,
      current_ad_rate: null,
      bundle_rules: bundlesBy.get(p.id) ?? [],
      season: seasonBy.get(p.code) ?? null,
      reviews: reviewsBy.get(p.code) ?? [],
    };

    // Latest revive cycle on the SKU (by cycle key, then row time).
    const reviveRows = rows.filter((r) => cycleKeyOf(r) !== null);
    let latestKey: string | null = null;
    for (const r of reviveRows) {
      const k = cycleKeyOf(r) as string;
      if (latestKey === null || k > latestKey) latestKey = k;
    }
    const cycleRows = latestKey ? reviveRows.filter((r) => cycleKeyOf(r) === latestKey).sort((a, b) => rowStart(a) - rowStart(b) || (parseReviveStep(a.revive_step) ?? 0) - (parseReviveStep(b.revive_step) ?? 0)) : [];
    const cycleClosed = cycleRows.some((r) => r.next_action === "continue");
    const liveCycle = latestKey !== null && cycleRows.length > 0 && !cycleClosed;

    // Any open (proposed/active) row on the SKU, revive or not, waits.
    const openOther = rows.some((r) => isOpenRow({ status: String(r.status ?? "") }) && !cycleRows.includes(r));

    if (liveCycle) {
      const cycleKey = latestKey as string;
      if (openOther) {
        bump(result.paused, "open_experiment");
        continue;
      }
      // A non-cancelled sale since the cycle started also graduates (not only 30d).
      const sinceDays = Math.max(1, Math.ceil((now.getTime() - Date.parse(cycleKey + "T00:00:00Z")) / DAY_MS));
      const soldSinceStart = Number.isFinite(sinceDays) && countNonCancelledSales(sales, now, sinceDays) > 0;
      if (!soldSinceStart && sellable > 0) {
        const openCycle = cycleRows.filter((r) => isOpenRow({ status: String(r.status ?? "") }));
        if (openCycle.length === 1 && openCycle[0].status === "proposed") {
          const lev = canonicalLever(openCycle[0].lever) ?? String(openCycle[0].lever ?? "");
          const gate = openExperimentGate(cycleRows.map(toExperimentRow), lev);
          const route = routeForLever(lev, flags);
          if (!gate.blocked && route.route !== "proposal_only") {
            handoffWork.push({ product: p, score, cycleKey, row: openCycle[0], route, lever: lev });
            continue;
          }
        }
      }
      const action = soldSinceStart
        ? ({ action: "graduate", next_action: "continue", reason: "sale_30d", tried_count: 0, owner_dismissed_count: 0, skipped_count: 0, skips: collectCycleSkips(cycleRows.map(toExperimentRow)) } as ReviveAction)
        : resolveNextReviveAction({ sku: p.code, now, sellable_qty: sellable, sales, cycle_rows: cycleRows.map(toExperimentRow), ctx });
      work.push({ product: p, score, cycleKey, isNewCycle: false, cycleRows, action, cpi, sellable });
      continue;
    }

    // No live cycle: start only on the full eligibility gate.
    const elig = evaluateReviveEligibility({
      product: {
        code: p.code,
        ebay_status: p.ebay_status,
        ebay_do_not_list: p.ebay_do_not_list,
        site_only_backorder: p.site_only_backorder,
        created_at: p.created_at,
      },
      cache_created_ats: cacheBy.get(p.id) ?? [],
      sellable_qty: sellable,
      sales,
      experiments: rows.map(toExperimentRow),
      now,
    });
    if (!elig.eligible) {
      bump(result.blocked, elig.reasons[0] ?? "ineligible");
      continue;
    }
    // Season first: a seasonal SKU out of season (or unknown) is held before step 1.
    if (seasonHold(seasonBy.get(p.code) ?? null).hold) {
      bump(result.paused, "season_hold");
      continue;
    }
    const cycleKey = today;
    if (latestKey !== null && latestKey >= cycleKey) {
      // A cycle already closed today; wait for tomorrow rather than reuse its key.
      bump(result.paused, "cycle_closed_today");
      continue;
    }
    const action = resolveNextReviveAction({ sku: p.code, now, sellable_qty: sellable, sales, cycle_rows: [], ctx });
    work.push({ product: p, score, cycleKey, isNewCycle: true, cycleRows: [], action, cpi, sellable });
  }

  // Worst eBay score first (ASC NULLS LAST), then sku ASC.
  work.sort((a, b) => {
    if (a.score === null && b.score !== null) return 1;
    if (a.score !== null && b.score === null) return -1;
    if (a.score !== null && b.score !== null && a.score !== b.score) return a.score - b.score;
    return a.product.code < b.product.code ? -1 : a.product.code > b.product.code ? 1 : 0;
  });

  // Pre-read step keys so idempotent re-runs (and dry-run previews) count 0 writes.
  const plannedStepKeys: string[] = [];
  for (const w of work) {
    if (w.action.action === "propose_step") {
      plannedStepKeys.push(keyFor(reviveStepDedupeKey(w.product.code, w.cycleKey, w.action.step, w.action.lever, w.action.retry + 1), isTest));
    }
  }
  const existingStepKeys = await existingDecisionKeys(service, plannedStepKeys);

  let used = 0;
  for (const w of work) {
    const p = w.product;
    const a = w.action;
    const latest = w.cycleRows.length ? w.cycleRows[w.cycleRows.length - 1] : null;

    if (a.action === "pause") {
      bump(result.paused, a.reason);
      continue;
    }
    if (a.action === "blocked_no_trials") {
      bump(result.blocked, "blocked_no_trials");
      continue;
    }

    if (a.action === "graduate") {
      if (!latest || latest.next_action === "continue") continue;
      const item: RevivePreviewItem = {
        sku: p.code,
        cycle_key: w.cycleKey,
        kind: "graduate",
        next_action: "continue",
        ebay_score: w.score,
        skips: a.skips,
        written: false,
        experiment_id: str(latest.id),
        note: a.reason,
      };
      if (!dryRun) {
        const { error } = await service
          .from("brain_experiments")
          .update({ next_action: "continue" })
          .eq("id", String(latest.id))
          .eq("is_test", isTest);
        if (error) throw new Error("brain_revive: graduate stamp failed: " + errText(error));
        item.written = true;
        result.rows_written += 1;
      }
      result.graduated += 1;
      result.items.push(item);
      continue;
    }

    if (a.action === "propose_step") {
      const attempt = a.retry + 1;
      const lever = canonicalLever(a.lever) ?? a.lever;
      const decisionKey = keyFor(reviveStepDedupeKey(p.code, w.cycleKey, a.step, lever, attempt), isTest);
      if (existingStepKeys.has(decisionKey)) continue; // already proposed: idempotent, 0 writes
      const actionKey = reviveActionKey(p.code, lever, today);
      if (actionKeys.has(actionKey)) continue;
      const route = routeForLever(lever, flags);
      // Plan 58: no proposal. Optimizer off => the step waits for its flag; nothing is written.
      const disp = reviveStepDisposition(route);
      if (disp.kind === "optimizer_off") {
        bump(result.paused, "optimizer_off:" + disp.reason);
        result.optimizer_off += 1;
        result.items.push({ sku: p.code, cycle_key: w.cycleKey, kind: "optimizer_off", step: a.step, lever, ebay_score: w.score, skips: a.skips, written: false, route: route.route, note: disp.reason });
        continue;
      }
      if (used >= cap) {
        result.over_cap += 1;
        continue;
      }
      used += 1;
      actionKeys.add(actionKey);
      const step = checklistStep(a.step);
      const item: RevivePreviewItem = {
        sku: p.code,
        cycle_key: w.cycleKey,
        kind: "handoff_step",
        step: a.step,
        lever,
        attempt,
        next_action: a.next_action,
        dedupe_key: decisionKey,
        ebay_score: w.score,
        skips: a.skips,
        written: false,
        route: route.route,
      };
      if (w.isNewCycle) result.started_cycles += 1;
      result.handoff_steps += 1;
      result.items.push(item);
      if (dryRun) continue;

      const proposal = "Revive " + p.code + " step " + a.step + " (" + (step?.token ?? lever) + "): handed to " + route.route + " (" + lever + ")";
      const rationale =
        "90d-quiet in-stock eBay listing (cycle " + w.cycleKey + "). " +
        (a.hold ? "Hold: " + a.next_action + ". " : "") +
        (a.skips.length ? "Skipped so far: " + a.skips.map((s) => s.step + ":" + s.reason).join(", ") + "." : "No skips yet.");
      const policy_flags: Record<string, unknown> = {
        ...a.policy_flags,
        revive: true,
        revive_cycle_key: w.cycleKey,
        revive_attempt: attempt,
        propose_only: false,
        auto_handoff: true,
        revive_route: route.route,
      };
      // Plan 58: an automatic handoff, logged as approved (not a proposal waiting on Justin).
      const decision = await insertDecision(service, {
        actor: REVIVE_ACTOR,
        lever,
        usage_class: "light",
        status: "approved",
        sku: p.code,
        platform: "ebay",
        proposal,
        rationale,
        policy_flags,
        dedupe_key: decisionKey,
        is_test: isTest,
      });
      item.decision_id = decision.id;
      if (!decision.created) continue; // lost a race to another pass: nothing else to write
      result.rows_written += 1;

      const expRow: Record<string, unknown> = {
        sku: p.code,
        platform: "ebay",
        lever,
        hypothesis: "Revive step " + a.step + ": " + lever + " may restart sales on a 90d-quiet listing",
        status: "proposed",
        decision_id: decision.id,
        window_days: a.window_days,
        is_test: isTest,
        relaunch_week: false,
        package: null,
        revive_step: a.revive_step,
        next_action: a.next_action,
        skips: a.skips,
        policy_flags,
      };
      const ins = await service.from("brain_experiments").insert(expRow).select("id").single();
      if (ins.error || !ins.data) {
        if (errCode(ins.error) === "23505") {
          // One-open-per-SKU index: another experiment opened meanwhile. Close our proposal.
          try {
            await transitionDecision(service, decision.id, "dismissed", "refused:open_experiment");
          } catch {
            // already moved by a concurrent caller
          }
          item.note = "open_experiment_race";
          continue;
        }
        throw new Error("brain_revive: experiment insert failed: " + errText(ins.error));
      }
      item.experiment_id = (ins.data as { id: string }).id;
      result.rows_written += 1;

      item.notification_key = await upsertReviveBell(service, {
        decisionKey,
        isTest,
        today,
        severity: "info",
        sku: p.code,
        title: "Revive " + p.code + ": step " + a.step + " " + lever + " handed to optimizer",
        detail: rationale,
        propose: "No action needed. " + proposal + "; it runs under that optimizer's own flags, caps and floor.",
        decisionId: decision.id,
        payload: { kind: "revive_step", cycle_key: w.cycleKey, step: a.step, lever, attempt, experiment_id: item.experiment_id, route: route.route, propose_only: false, auto_handoff: true },
      });
      result.rows_written += 1;
      item.written = true;
      // Plan 50/58: start the optimizer for this step (it activates the matching proposed experiment slot).
      if (route.route !== "proposal_only") {
        await callHandoff(item, { sku: p.code, product_id: p.id, step: a.step, lever, route, experiment_id: item.experiment_id ?? null, dry_run: false });
      }
      continue;
    }

    if (a.action === "propose_end") {
      const decisionKey = keyFor(reviveProposeEndKey(p.code, w.cycleKey), isTest);
      if (endKeys.has(decisionKey)) continue; // idempotent per cycle
      if (!latest) continue;
      const cycleExp = w.cycleRows.map(toExperimentRow);
      const steps_log = w.cycleRows.map((r) => ({
        step: parseReviveStep(r.revive_step),
        lever: str(r.lever),
        status: str(r.status),
        outcome: str(r.outcome),
        closed_reason: str(r.closed_reason),
        next_action: str(r.next_action),
        at: str(r.closed_at) ?? str(r.updated_at) ?? str(r.created_at),
      }));
      // Final cycle skips = stored skips + resolver skips (keeps trailing steps 7-8).
      const finalCycleSkips = collectCycleSkips([...cycleExp, { lever: "propose_end", status: "proposed", skips: a.skips }]);
      const pkg = buildProposeEndPackage({
        sku: p.code,
        platform: "ebay",
        cycle_key: w.cycleKey,
        tried_count: a.tried_count,
        owner_dismissed_count: a.owner_dismissed_count,
        skips: finalCycleSkips,
        steps_log,
        sellable_qty: w.sellable,
        site_price_usd: p.price_usd,
        cpi: w.cpi,
        last_propose_end_dismissed_at: lastEndDismissedBy.get(p.code) ?? null,
        now,
      });
      if (!pkg.ok) {
        bump(result.blocked, pkg.reason);
        continue;
      }
      if (used >= cap) {
        result.over_cap += 1;
        continue;
      }
      used += 1;
      const item: RevivePreviewItem = {
        sku: p.code,
        cycle_key: w.cycleKey,
        kind: "propose_end",
        lever: "propose_end",
        next_action: "propose_end",
        dedupe_key: decisionKey,
        ebay_score: w.score,
        skips: pkg.skips,
        written: false,
        experiment_id: str(latest.id),
      };
      result.propose_ends += 1;
      result.items.push(item);
      if (dryRun) continue;

      // brain/63 phase 3: a Deny on Activity snoozes sku|propose_end for 14 days; skip while it is live (fails open).
      if (!isTest) {
        const sz = await service.from("brain_choice_snoozes").select("snooze_key, until").eq("snooze_key", snoozeKey(p.code, "propose_end")).gt("until", nowIso).limit(1);
        if (!sz.error && Array.isArray(sz.data) && sz.data.length) { item.note = "snoozed (denied on Activity)"; continue; }
      }
      const proposal = "Revive " + p.code + ": all levers done for cycle " + w.cycleKey + ". Consider ending the eBay listing (human decision only).";
      const fire = pkg.package.site_fire_sale_option;
      const rationale =
        "Tried " + pkg.package.tried_count + ", owner-dismissed " + pkg.package.owner_dismissed_count + ", skipped " + pkg.package.skipped_count +
        ". Stop restocking. KK site 20%-off option " + (fire.eligible ? "clears" : "does not clear") + " the ~$2 bar (" + fire.reason + "). " +
        pkg.package.human_end_notice;
      const decision = await insertDecision(service, {
        actor: REVIVE_ACTOR,
        lever: "propose_end",
        usage_class: "light",
        status: "proposed",
        sku: p.code,
        platform: "ebay",
        proposal,
        rationale,
        policy_flags: { revive: true, revive_cycle_key: w.cycleKey, propose_only: true, experiment_id: str(latest.id) },
        dedupe_key: decisionKey,
        is_test: isTest,
      });
      item.decision_id = decision.id;
      if (!decision.created) continue;
      result.rows_written += 1;

      const stamp = {
        next_action: "propose_end",
        skips: pkg.skips,
        package: { ...pkg.package, decision_id: decision.id, dedupe_key: decisionKey },
      };
      const up = await service.from("brain_experiments").update(stamp).eq("id", String(latest.id)).eq("is_test", isTest);
      if (up.error) throw new Error("brain_revive: propose_end stamp failed: " + errText(up.error));
      result.rows_written += 1;

      item.notification_key = await upsertReviveBell(service, {
        decisionKey,
        isTest,
        today,
        severity: "action",
        sku: p.code,
        title: "Revive " + p.code + ": propose end (you decide)",
        detail: rationale,
        propose: "Review the package. Brain will not end the listing; do it by hand only if you agree.",
        decisionId: decision.id,
        payload: {
          kind: "revive_propose_end",
          // brain/63 phase 3: Approve/Deny on Activity. Approve = accepted + eBay link (never auto-end); Deny = 14-day snooze.
          choice_kind: "propose_end",
          propose_only: false,
          auto_end: false,
          snooze_key: snoozeKey(p.code, "propose_end"),
          listing_id: str((p as Record<string, unknown>).ebay_listing_id) || null,
          cycle_key: w.cycleKey,
          experiment_id: str(latest.id),
          restock_recommendation: pkg.package.restock_recommendation,
          site_fire_sale_eligible: fire.eligible,
          proposed_at: nowIso,
        },
      });
      result.rows_written += 1;
      item.written = true;
      continue;
    }
  }

  // Plan 50: hand waiting matching proposals to their optimizer (shares the cap). A waiting
  // proposal is never counted as a try; only the optimizer's applied change is.
  handoffWork.sort((a, b) => {
    if (a.score === null && b.score !== null) return 1;
    if (a.score !== null && b.score === null) return -1;
    if (a.score !== null && b.score !== null && a.score !== b.score) return a.score - b.score;
    return a.product.code < b.product.code ? -1 : a.product.code > b.product.code ? 1 : 0;
  });
  for (const h of handoffWork) {
    const actionKey = reviveActionKey(h.product.code, h.lever, today);
    if (actionKeys.has(actionKey)) continue;
    if (used >= cap) {
      result.over_cap += 1;
      continue;
    }
    used += 1;
    actionKeys.add(actionKey);
    const item: RevivePreviewItem = {
      sku: h.product.code,
      cycle_key: h.cycleKey,
      kind: "handoff",
      step: parseReviveStep(h.row.revive_step) ?? undefined,
      lever: h.lever,
      ebay_score: h.score,
      skips: asSkips(h.row.skips),
      written: false,
      experiment_id: str(h.row.id),
      route: h.route.route,
    };
    result.items.push(item);
    if (dryRun) continue;
    await callHandoff(item, { sku: h.product.code, product_id: h.product.id, step: item.step ?? null, lever: h.lever, route: h.route, experiment_id: str(h.row.id), dry_run: false });
  }

  return result;
}
