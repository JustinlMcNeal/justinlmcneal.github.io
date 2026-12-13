/**
 * KK Brain plan 48 -- sale channel qty sync pure core.
 * No Deno, URL, network or node: imports. Used by the sale sync worker, orchestrator
 * and targets (wired in phase 4) and by scripts/brain/48-sale-channel-qty-sync-selftest.mjs.
 */

import type { SaleChannelTargetResult, SaleSyncQueueStatus } from "./saleChannelSyncTypes.ts";

export type SyncDirection = "lower" | "raise" | "match";
export type CoreSyncStatus = "success" | "dry_run" | "partial" | "skipped" | "failed";

export const SALE_SYNC_RETRY_BACKOFF_SECONDS: readonly number[] = [30, 60, 120, 300, 600];
export const SALE_SYNC_STUCK_PROCESSING_MS = 15 * 60 * 1000;
export const SALE_SYNC_STALE_PENDING_MS = 30 * 60 * 1000;
export const SALE_SYNC_DEFAULT_RAISE_CAP = 50;
export const SALE_SYNC_RAISE_DEFERRED_HINT = "raise_deferred";
export const SALE_SYNC_SUPERSEDED = "superseded";
export const SALE_SYNC_ALREADY_MATCHED = "already_matched";
export const AMAZON_GATE_OFF_HINT = "sale_sync_gate_off";
export const AMAZON_AUTH_PAUSED_HINT = "sale_sync_amazon_auth_paused";
export const HEALTH_DEAD_PREFIX = "sale-channel-sync-dead";
export const HEALTH_STALE_PREFIX = "sale-channel-sync-stale";

function toFiniteNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function clampQty(n: number): number {
  return Math.max(0, Math.floor(n));
}

// ---------- current quantity ----------

export type CurrentQtyInput = {
  /** available_qty_nonneg from v_inventory_channel_sync_candidates (null when the row is missing). */
  viewQty?: unknown;
  /** get_channel_sync_available_qty(variant_id) fallback (may be negative; covers virtual bundles). */
  fnQty?: unknown;
};

export type CurrentQtyChoice =
  | { ok: true; qty: number; source: "view" | "function" }
  | { ok: false; error: "current_qty_read_failed" };

/** Pick current sellable at send time: view first, else function clamped at 0. Missing both = failed. */
export function chooseCurrentSellableQty(input: CurrentQtyInput): CurrentQtyChoice {
  const view = toFiniteNumber(input.viewQty);
  if (view !== null) return { ok: true, qty: clampQty(view), source: "view" };
  const fn = toFiniteNumber(input.fnQty);
  if (fn !== null) return { ok: true, qty: clampQty(fn), source: "function" };
  return { ok: false, error: "current_qty_read_failed" };
}

// ---------- direction ----------

/**
 * Direction of a push from the listing's current channel qty to the target (current sellable).
 * Unknown listing qty: zero target is a lower (oversell first); otherwise a guarded raise.
 */
export function resolveSyncDirection(listingQty: unknown, targetQty: number): SyncDirection {
  const target = clampQty(targetQty);
  const listing = toFiniteNumber(listingQty);
  if (listing === null) return target === 0 ? "lower" : "raise";
  const cur = clampQty(listing);
  if (cur === target) return "match";
  return target < cur ? "lower" : "raise";
}

export function isAlreadyMatched(listingQty: unknown, targetQty: number): boolean {
  const listing = toFiniteNumber(listingQty);
  return listing !== null && clampQty(listing) === clampQty(targetQty);
}

// ---------- guards ----------

export type RaiseGuardInput = {
  ebayDoNotList?: boolean | null;
  siteOnlyBackorder?: boolean | null;
  listingActive?: boolean | null;
  actsEnabled?: boolean | null;
  raisesToday?: unknown;
  raiseCap?: unknown;
};

export type GuardDecision =
  | { allowed: true }
  | {
    allowed: false;
    reason:
      | "do_not_list"
      | "site_only_backorder"
      | "listing_inactive"
      | "acts_disabled"
      | "raise_cap_reached";
    hint: string;
  };

export function resolveRaiseCap(raiseCap: unknown): number {
  const n = toFiniteNumber(raiseCap);
  return n === null || n < 0 ? SALE_SYNC_DEFAULT_RAISE_CAP : Math.floor(n);
}

/** A raise needs: not do-not-list, not site-only backorder, active listing, acts_enabled, under the daily cap. */
export function evaluateRaiseGuard(input: RaiseGuardInput): GuardDecision {
  const hint = SALE_SYNC_RAISE_DEFERRED_HINT;
  if (input.ebayDoNotList === true) return { allowed: false, reason: "do_not_list", hint };
  if (input.siteOnlyBackorder === true) return { allowed: false, reason: "site_only_backorder", hint };
  if (input.listingActive !== true) return { allowed: false, reason: "listing_inactive", hint };
  if (input.actsEnabled !== true) return { allowed: false, reason: "acts_disabled", hint };
  const today = toFiniteNumber(input.raisesToday) ?? 0;
  if (today >= resolveRaiseCap(input.raiseCap)) return { allowed: false, reason: "raise_cap_reached", hint };
  return { allowed: true };
}

/** Lowers are never capped or gated by flags or acts_enabled; only an ended listing is skipped. */
export function evaluateLowerGuard(input: { listingActive?: boolean | null }): GuardDecision {
  if (input.listingActive === false) {
    return { allowed: false, reason: "listing_inactive", hint: "listing_inactive" };
  }
  return { allowed: true };
}

/** Raise target is never above current sellable. */
export function boundRaiseTarget(requestedQty: number, currentSellable: number): number {
  return Math.min(clampQty(requestedQty), clampQty(currentSellable));
}

// ---------- ordering ----------

export type OrderableJob = {
  queuedQty?: unknown;
  direction?: SyncDirection | null;
  availableAt?: string | null;
  createdAt?: string | null;
};

function directionRank(d: SyncDirection | null | undefined): number {
  if (d === "lower") return 0;
  if (d === "match" || d === null || d === undefined) return 1;
  return 2;
}

function timeOf(s: string | null | undefined): number {
  const t = s ? Date.parse(s) : NaN;
  return Number.isFinite(t) ? t : Number.MAX_SAFE_INTEGER;
}

/** Zero stock first, then lowers, then lowest queued qty, then available_at, created_at. Stable copy. */
export function sortJobsForSend<T extends OrderableJob>(jobs: readonly T[]): T[] {
  return jobs
    .map((job, i) => ({ job, i }))
    .sort((a, b) => {
      const qa = toFiniteNumber(a.job.queuedQty);
      const qb = toFiniteNumber(b.job.queuedQty);
      const za = qa !== null && qa <= 0 ? 0 : 1;
      const zb = qb !== null && qb <= 0 ? 0 : 1;
      if (za !== zb) return za - zb;
      const da = directionRank(a.job.direction);
      const db = directionRank(b.job.direction);
      if (da !== db) return da - db;
      const va = qa === null ? Number.MAX_SAFE_INTEGER : qa;
      const vb = qb === null ? Number.MAX_SAFE_INTEGER : qb;
      if (va !== vb) return va - vb;
      const ta = timeOf(a.job.availableAt) - timeOf(b.job.availableAt);
      if (ta !== 0) return ta;
      const ca = timeOf(a.job.createdAt) - timeOf(b.job.createdAt);
      if (ca !== 0) return ca;
      return a.i - b.i;
    })
    .map((x) => x.job);
}

// ---------- results and status ----------

function resultText(r: SaleChannelTargetResult): string {
  return [r.message, ...(r.warnings ?? []), ...(r.errors ?? [])].join(" ");
}

/** Amazon paused (gate off dry run, or auth paused skip) counts as skipped. */
export function isAmazonPausedResult(r: SaleChannelTargetResult): boolean {
  if (r.channel !== "amazon") return false;
  const text = resultText(r);
  if (r.status === "dry_run" && text.includes(AMAZON_GATE_OFF_HINT)) return true;
  if (r.status === "skipped" && text.includes(AMAZON_AUTH_PAUSED_HINT)) return true;
  return false;
}

/** Already-matched skips (eBay cache at target, variation child, Amazon at target) count as success. */
export function normalizeTargetResult(r: SaleChannelTargetResult): SaleChannelTargetResult {
  if (isAmazonPausedResult(r)) return { ...r, status: "skipped" };
  if (r.status === "skipped" && /already[_ ]matched/i.test(resultText(r))) {
    return { ...r, status: "success" };
  }
  return r;
}

export function alreadyMatchedResult(
  channel: SaleChannelTargetResult["channel"],
  path: string,
  qty: number,
): SaleChannelTargetResult {
  return { channel, path, status: "success", message: SALE_SYNC_ALREADY_MATCHED + " qty=" + clampQty(qty) };
}

/**
 * Any failed = failed. One success plus a manual-review target = partial. Any success = success.
 * Otherwise dry_run if any dry run, else skipped.
 */
export function aggregateCoreSyncStatus(results: readonly SaleChannelTargetResult[]): CoreSyncStatus {
  if (!results.length) return "skipped";
  const statuses = results.map((r) => normalizeTargetResult(r).status);
  if (statuses.includes("failed")) return "failed";
  const hasSuccess = statuses.includes("success");
  if (hasSuccess && statuses.includes("manual")) return "partial";
  if (hasSuccess) return "success";
  if (statuses.includes("dry_run")) return "dry_run";
  return "skipped";
}

export function mapCoreStatusToQueueStatus(status: CoreSyncStatus): SaleSyncQueueStatus {
  if (status === "success") return "succeeded";
  if (status === "dry_run") return "dry_run";
  if (status === "partial") return "partial";
  if (status === "skipped") return "skipped";
  return "failed";
}

// ---------- retry ----------

export type RetryDecision =
  | { status: "pending"; delaySeconds: number; availableAt: string }
  | { status: "dead" };

/** attempts = attempts made including this failure. Dead at maxAttempts. */
export function nextRetry(attempts: number, maxAttempts: number, now: Date = new Date()): RetryDecision {
  const made = Math.max(1, Math.floor(toFiniteNumber(attempts) ?? 1));
  const max = Math.max(1, Math.floor(toFiniteNumber(maxAttempts) ?? 5));
  if (made >= max) return { status: "dead" };
  const table = SALE_SYNC_RETRY_BACKOFF_SECONDS;
  const delaySeconds = table[Math.min(made - 1, table.length - 1)];
  return { status: "pending", delaySeconds, availableAt: new Date(now.getTime() + delaySeconds * 1000).toISOString() };
}

// ---------- stuck and stale ----------

export function isStuckProcessing(
  status: string,
  lockedAt: string | null | undefined,
  now: Date = new Date(),
): boolean {
  if (status !== "processing") return false;
  const t = lockedAt ? Date.parse(lockedAt) : NaN;
  if (!Number.isFinite(t)) return true;
  return now.getTime() - t >= SALE_SYNC_STUCK_PROCESSING_MS;
}

export function isStalePending(
  status: string,
  createdAt: string | null | undefined,
  now: Date = new Date(),
): boolean {
  if (status !== "pending") return false;
  const t = createdAt ? Date.parse(createdAt) : NaN;
  return Number.isFinite(t) && now.getTime() - t > SALE_SYNC_STALE_PENDING_MS;
}

// ---------- health and keys ----------

/** YYYY-MM-DD in America/New_York. */
export function easternDate(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function easternHour(now: Date = new Date()): number {
  const h = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "2-digit", hourCycle: "h23" })
    .format(now);
  return Number(h) % 24;
}

export function healthDedupeKey(kind: "dead" | "stale", now: Date = new Date()): string {
  return (kind === "dead" ? HEALTH_DEAD_PREFIX : HEALTH_STALE_PREFIX) + ":" + easternDate(now);
}

export function buildDriftIdempotencyKey(variantId: string, now: Date = new Date()): string {
  return "drift:" + variantId + ":" + easternDate(now) + ":" + easternHour(now);
}
