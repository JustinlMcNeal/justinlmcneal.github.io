/**
 * KK Brain plan 47 -- eBay order and finance sync pure core.
 * No Deno, URL, network or node: imports. Used by ebay-sync-orders, ebay-sync-finances
 * (wired in phases 4 and 5) and by scripts/brain/47-ebay-order-finance-sync-selftest.mjs.
 */

export type SyncJob = "orders" | "finances";
export type SyncTrigger = "cron" | "poll" | "manual" | "after_orders" | "catchup";
export type FinanceStatus = "settled" | "partial" | "pending" | "refunded";

export const POLL_WINDOW_HOURS = 6;
export const FOLLOW_ON_FINANCE_MIN_AGE_MS = 30 * 60 * 1000;
export const FOLLOW_ON_FINANCE_DAYS_BACK = 30;
export const CATCHUP_FINANCE_DAYS_BACK = 90;
export const DAYS_BACK_MIN = 1;
export const DAYS_BACK_MAX = 90;
export const DAYS_BACK_DEFAULT = 3;
export const OLDER_OPEN_REFRESH_LIMIT = 25;
export const LOCK_STALE_MS = 10 * 60 * 1000;
export const RETRY_MAX_TRIES = 3;
export const RETRY_BACKOFF_MS: readonly number[] = [2000, 5000];
export const RETRY_AFTER_CAP_MS = 20000;
export const FINANCE_STALE_MS = 6 * 60 * 60 * 1000;
export const POLL_STALE_MS = 30 * 60 * 1000;
export const RUN_ERROR_MAX_CHARS = 300;

export const HEALTH_KEY_PREFIX = {
  order_fail: "ebay-order-sync-fail",
  finance_fail: "ebay-finance-sync-fail",
  finance_stale: "ebay-finance-sync-stale",
  poll_stale: "ebay-order-poll-stale",
  unmatched_lines: "ebay-unmatched-lines",
} as const;
export type HealthKind = keyof typeof HEALTH_KEY_PREFIX;

function toMs(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  if (value instanceof Date) return Number.isFinite(value.getTime()) ? value.getTime() : null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const ms = Date.parse(String(value));
  return Number.isFinite(ms) ? ms : null;
}

function toNum(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

// ---------- order windows ----------

/** Clamp days_back / daysBack to 1..90 (default 3). */
export function clampDaysBack(body: { days_back?: unknown; daysBack?: unknown } | null | undefined, fallback = DAYS_BACK_DEFAULT): number {
  const raw = toNum(body?.days_back ?? body?.daysBack);
  const n = raw === null ? fallback : Math.floor(raw);
  return Math.min(DAYS_BACK_MAX, Math.max(DAYS_BACK_MIN, n));
}

export type OrderWindow = { fromIso: string; toIso: string; filters: string[] };

function windowFor(fromMs: number, toMs: number): OrderWindow {
  const fromIso = new Date(fromMs).toISOString();
  const toIso = new Date(toMs).toISOString();
  return {
    fromIso,
    toIso,
    filters: ["creationdate:[" + fromIso + ".." + toIso + "]", "lastmodifieddate:[" + fromIso + ".." + toIso + "]"],
  };
}

/** Poll: orders created or modified in the last 6 hours (two eBay filters, merged by orderId). */
export function pollWindow(nowMs: number): OrderWindow {
  return windowFor(nowMs - POLL_WINDOW_HOURS * 3600 * 1000, nowMs);
}

/** Full / manual: orders created or modified within days_back. */
export function fullWindow(nowMs: number, daysBack: number): OrderWindow {
  const d = Math.min(DAYS_BACK_MAX, Math.max(DAYS_BACK_MIN, Math.floor(daysBack)));
  return windowFor(nowMs - d * 86400 * 1000, nowMs);
}

type OrderLike = { orderId?: string | null; lastModifiedDate?: string | null };

/** Merge order lists by orderId; on duplicates keep the most recently modified copy. Order of first sight kept. */
export function mergeOrdersById<T extends OrderLike>(...lists: (T[] | null | undefined)[]): T[] {
  const byId = new Map<string, T>();
  for (const list of lists) {
    for (const o of list ?? []) {
      const id = o?.orderId ? String(o.orderId) : "";
      if (!id) continue;
      const prev = byId.get(id);
      if (!prev) { byId.set(id, o); continue; }
      const a = toMs(prev.lastModifiedDate) ?? -Infinity;
      const b = toMs(o.lastModifiedDate) ?? -Infinity;
      if (b > a) byId.set(id, o);
    }
  }
  return [...byId.values()];
}

export type OlderOpenCandidate = { session_id: string; label_status?: string | null; tracking_number?: string | null; created_at?: string | null };

/** Full runs: up to 25 ebay_api_ orders, oldest first, pending/label_purchased or shipped/label_purchased without tracking. */
export function pickOlderOpenOrders(rows: OlderOpenCandidate[], excludeOrderIds: Iterable<string> = [], limit = OLDER_OPEN_REFRESH_LIMIT): string[] {
  const skip = new Set(excludeOrderIds);
  const picked = rows
    .filter((r) => typeof r.session_id === "string" && r.session_id.startsWith("ebay_api_"))
    .filter((r) => {
      const st = String(r.label_status ?? "").toLowerCase();
      const noTracking = !String(r.tracking_number ?? "").trim();
      return st === "pending" || st === "label_purchased" || (st === "shipped" && noTracking);
    })
    .sort((a, b) => (toMs(a.created_at) ?? 0) - (toMs(b.created_at) ?? 0))
    .map((r) => r.session_id.slice("ebay_api_".length))
    .filter((id) => id && !skip.has(id));
  return [...new Set(picked)].slice(0, Math.max(0, limit));
}

// ---------- existing-order shipment refresh (phase 4) ----------

/** One eBay shipping fulfillment (subset of /order/{id}/shipping_fulfillment). */
export type EbayFulfillmentLike = {
  shipmentTrackingNumber?: string | null;
  shippingCarrierCode?: string | null;
  shippingServiceCode?: string | null;
  shippedDate?: string | null;
};

export type ExistingShipmentRow = {
  label_status?: string | null;
  tracking_number?: string | null;
  carrier?: string | null;
  service?: string | null;
  shipped_at?: string | null;
};

/**
 * Plan 47: shipment patch for an existing order. Never includes label_cost_cents.
 * Never moves status backwards (keeps "delivered" when eBay says FULFILLED). Tracking fields are written only
 * when eBay returns them and they differ.
 */
export function buildExistingShipmentPatch(
  existing: ExistingShipmentRow | null,
  labelStatus: string,
  ff: EbayFulfillmentLike | null,
): { patch: Record<string, unknown>; statusChanged: boolean; trackingChanged: boolean } {
  const patch: Record<string, unknown> = {};
  const cur = String(existing?.label_status || "");
  let nextStatus = labelStatus;
  // Never move a shipment backwards (delivered > shipped > label_purchased > pending); cancel always wins.
  const rank: Record<string, number> = { pending: 0, label_purchased: 1, shipped: 2, delivered: 3 };
  if (labelStatus !== "cancelled" && cur in rank && labelStatus in rank && rank[cur] > rank[labelStatus]) nextStatus = cur;
  const statusChanged = cur !== nextStatus;
  if (statusChanged) patch.label_status = nextStatus;

  let trackingChanged = false;
  const setIf = (col: keyof ExistingShipmentRow, value: string | null | undefined) => {
    const v = String(value ?? "").trim();
    if (!v) return;
    if (String(existing?.[col] ?? "").trim() === v) return;
    patch[col] = v;
    trackingChanged = true;
  };
  if (ff) {
    setIf("tracking_number", ff.shipmentTrackingNumber);
    setIf("carrier", ff.shippingCarrierCode);
    setIf("service", ff.shippingServiceCode);
    const shipped = String(ff.shippedDate ?? "").trim();
    if (shipped) {
      const a = Date.parse(shipped);
      const b = Date.parse(String(existing?.shipped_at ?? ""));
      if (!Number.isFinite(b) || (Number.isFinite(a) && a !== b)) {
        patch.shipped_at = shipped;
        trackingChanged = true;
      }
    }
  }
  if ("label_cost_cents" in patch) delete patch.label_cost_cents;
  return { patch, statusChanged, trackingChanged };
}

/** True when an existing shipment should have its eBay fulfillments fetched. */
export function needsFulfillmentFetch(existing: ExistingShipmentRow | null, labelStatus: string): boolean {
  if (labelStatus !== "shipped" && labelStatus !== "label_purchased") return false;
  if (!existing) return true;
  if (!String(existing.tracking_number ?? "").trim()) return true;
  if (!String(existing.shipped_at ?? "").trim()) return true;
  const cur = String(existing.label_status ?? "");
  return cur !== labelStatus && cur !== "delivered" && !(cur === "shipped" && labelStatus === "label_purchased");
}

// ---------- follow-on finance ----------

export type FollowOnInput = {
  trigger: SyncTrigger;
  orderSyncOk: boolean;
  /** HTTP status of the order sync (409 = lock held). */
  orderStatus?: number;
  ebayDisconnected?: boolean;
  changedOrders?: number;
  lastFinanceSuccessAt?: unknown;
  nowMs: number;
};

export function shouldRunFollowOnFinance(i: FollowOnInput): { run: boolean; reason: string } {
  if (!i.orderSyncOk) return { run: false, reason: "order_sync_failed" };
  if (i.orderStatus === 409) return { run: false, reason: "sync_in_progress" };
  if (i.ebayDisconnected) return { run: false, reason: "ebay_disconnected" };
  if (i.trigger === "cron" || i.trigger === "manual") return { run: true, reason: "after_full_sync" };
  if (i.trigger === "poll") {
    if (!(Number(i.changedOrders ?? 0) >= 1)) return { run: false, reason: "poll_no_changes" };
    const last = toMs(i.lastFinanceSuccessAt);
    if (last !== null && i.nowMs - last < FOLLOW_ON_FINANCE_MIN_AGE_MS) return { run: false, reason: "finance_recent" };
    return { run: true, reason: "poll_changed_orders" };
  }
  return { run: false, reason: "trigger_not_eligible" };
}

// ---------- finance session link ----------

/** Pick the order session for a finance row: exactly one ebay_api_<id>, else exactly one ebay_<id>; else null. */
export function chooseFinanceSession(orderId: string | null | undefined, sessionIds: (string | null | undefined)[]): { sessionId: string | null; reason: string } {
  const id = String(orderId ?? "").trim();
  if (!id) return { sessionId: null, reason: "no_order_id" };
  const api = sessionIds.filter((s) => s === "ebay_api_" + id);
  if (api.length === 1) return { sessionId: api[0] as string, reason: "ebay_api" };
  if (api.length > 1) return { sessionId: null, reason: "ambiguous" };
  const legacy = sessionIds.filter((s) => s === "ebay_" + id);
  if (legacy.length === 1) return { sessionId: legacy[0] as string, reason: "ebay_legacy" };
  if (legacy.length > 1) return { sessionId: null, reason: "ambiguous" };
  return { sessionId: null, reason: "no_match" };
}

// ---------- label cost ----------

export type FinanceTxLike = {
  transactionType?: string | null;
  bookingEntry?: string | null;
  orderId?: string | null;
  amount?: { value?: unknown } | null;
  references?: { referenceId?: string | null; referenceType?: string | null }[] | null;
};

/** orderId, else the references entry with referenceType ORDER_ID. */
export function labelOrderId(tx: FinanceTxLike): string | null {
  if (tx?.orderId) return String(tx.orderId);
  const ref = (tx?.references ?? []).find((r) => String(r?.referenceType ?? "").toUpperCase() === "ORDER_ID" && r?.referenceId);
  return ref?.referenceId ? String(ref.referenceId) : null;
}

function amountCents(tx: FinanceTxLike): number {
  const v = toNum(tx?.amount?.value);
  return v === null ? 0 : Math.round(Math.abs(v) * 100);
}

/** Net SHIPPING_LABEL cost per order in cents: debits minus credits, not below 0. */
export function netLabelCostByOrder(txs: FinanceTxLike[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const tx of txs ?? []) {
    if (String(tx?.transactionType ?? "").toUpperCase() !== "SHIPPING_LABEL") continue;
    const oid = labelOrderId(tx);
    if (!oid) continue;
    const sign = String(tx.bookingEntry ?? "DEBIT").toUpperCase() === "CREDIT" ? -1 : 1;
    out.set(oid, (out.get(oid) ?? 0) + sign * amountCents(tx));
  }
  for (const [k, v] of out) out.set(k, Math.max(0, v));
  return out;
}

/** Write label cost only when the shipment exists, is not a Shippo label, and the value differs. */
export function shouldWriteLabelCost(i: { shipmentExists: boolean; shippoTransactionId?: string | null; currentCents?: unknown; netCents: number }): boolean {
  if (!i.shipmentExists) return false;
  if (String(i.shippoTransactionId ?? "").trim()) return false;
  const cur = toNum(i.currentCents);
  return cur === null ? true : Math.round(cur) !== Math.round(i.netCents);
}

/** Known when cost > 0, or cost is 0/null and the label is not shipped or label_purchased. */
export function isLabelKnown(i: { labelCostCents?: unknown; labelStatus?: string | null }): boolean {
  const c = toNum(i.labelCostCents);
  if (c !== null && c > 0) return true;
  const st = String(i.labelStatus ?? "").toLowerCase();
  return st !== "shipped" && st !== "label_purchased";
}

export function financeStatus(i: { hasSale: boolean; labelKnown: boolean; refundedOrCanceled?: boolean }): FinanceStatus {
  if (i.refundedOrCanceled) return "refunded";
  if (!i.hasSale) return "pending";
  return i.labelKnown ? "settled" : "partial";
}

// ---------- SALE rows ----------

export type SaleRowLike = { transaction_type?: string | null; transaction_date?: unknown; synced_at?: unknown };

/** Latest SALE row by transaction_date, then synced_at. */
export function latestSaleRow<T extends SaleRowLike>(rows: T[]): T | null {
  let best: T | null = null;
  for (const r of rows ?? []) {
    if (String(r?.transaction_type ?? "SALE").toUpperCase() !== "SALE") continue;
    if (!best) { best = r; continue; }
    const td = (toMs(r.transaction_date) ?? -Infinity) - (toMs(best.transaction_date) ?? -Infinity);
    if (td > 0 || (td === 0 && (toMs(r.synced_at) ?? -Infinity) > (toMs(best.synced_at) ?? -Infinity))) best = r;
  }
  return best;
}

// ---------- monthly fees ----------

/** Update the month row when the total differs; never replace with a smaller partial-window total. */
export function monthFeeUpdate(i: { existingCents?: unknown; recomputedCents: number; windowCoversMonth: boolean }): { write: boolean; reason: string } {
  const cur = toNum(i.existingCents);
  const next = Math.round(i.recomputedCents);
  if (cur === null) return { write: true, reason: "new_month" };
  if (Math.round(cur) === next) return { write: false, reason: "unchanged" };
  if (next < cur && !i.windowCoversMonth) return { write: false, reason: "smaller_partial_total" };
  return { write: true, reason: "changed" };
}

// ---------- locks ----------

export function isLockStale(lockedAt: unknown, nowMs: number, staleMs = LOCK_STALE_MS): boolean {
  const t = toMs(lockedAt);
  return t === null || nowMs - t >= staleMs;
}

export function canAcquireLock(existing: { owner?: string | null; locked_at?: unknown } | null | undefined, owner: string, nowMs: number): boolean {
  if (!existing || !existing.owner) return true;
  if (existing.owner === owner) return true;
  return isLockStale(existing.locked_at, nowMs);
}

// ---------- retries ----------

export function isRetryableStatus(status: number): boolean {
  return status === 429 || (status >= 500 && status <= 599);
}

/** Delay before retry number "attempt" (1 = first retry). Retry-After (seconds or HTTP date) capped at 20 s, else 2 s then 5 s. */
export function retryDelayMs(attempt: number, retryAfter?: string | null, nowMs = 0): number {
  if (retryAfter !== null && retryAfter !== undefined && String(retryAfter).trim() !== "") {
    const s = String(retryAfter).trim();
    let ms: number | null = null;
    if (/^\d+(\.\d+)?$/.test(s)) ms = Number(s) * 1000;
    else {
      const d = Date.parse(s);
      if (Number.isFinite(d)) ms = d - nowMs;
    }
    if (ms !== null && Number.isFinite(ms)) return Math.min(RETRY_AFTER_CAP_MS, Math.max(0, Math.round(ms)));
  }
  const idx = Math.min(RETRY_BACKOFF_MS.length - 1, Math.max(0, attempt - 1));
  return RETRY_BACKOFF_MS[idx];
}

/** attempt = tries already made (1 after the first call). */
export function shouldRetry(status: number, attempt: number): boolean {
  return isRetryableStatus(status) && attempt < RETRY_MAX_TRIES;
}

// ---------- health ----------

export function easternDate(nowMs: number): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(nowMs));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return get("year") + "-" + get("month") + "-" + get("day");
}

export function healthDedupeKey(kind: HealthKind, nowMs: number): string {
  return HEALTH_KEY_PREFIX[kind] + ":" + easternDate(nowMs);
}

export function isFinanceStale(lastSuccessAt: unknown, nowMs: number): boolean {
  const t = toMs(lastSuccessAt);
  return t === null || nowMs - t > FINANCE_STALE_MS;
}

export function isPollStale(lastPollSuccessAt: unknown, nowMs: number, pollCronActive: boolean): boolean {
  if (!pollCronActive) return false;
  const t = toMs(lastPollSuccessAt);
  return t === null || nowMs - t > POLL_STALE_MS;
}

/** Trim a run error to 300 chars, dropping bearer tokens. */
export function runErrorText(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? "");
  return raw.replace(/Bearer\s+[A-Za-z0-9._~+\/=-]+/gi, "Bearer [redacted]").slice(0, RUN_ERROR_MAX_CHARS);
}
