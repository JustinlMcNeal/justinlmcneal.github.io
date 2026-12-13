/** Phase 061B — Sale channel sync shared types and helpers (plan 48: current-qty push, core status rules). */

import {
  aggregateCoreSyncStatus,
  mapCoreStatusToQueueStatus,
  type SyncDirection,
} from "./saleChannelSyncCore.ts";

export type SaleSourceChannel = "kk" | "amazon" | "ebay";
export type SaleTargetChannel = "amazon" | "ebay";

export type SaleSyncQueueStatus =
  | "pending"
  | "processing"
  | "succeeded"
  | "dry_run"
  | "skipped"
  | "partial"
  | "failed"
  | "dead";

export type SaleChannelTargetResult = {
  channel: SaleTargetChannel;
  path: string;
  status: "success" | "dry_run" | "skipped" | "manual" | "failed";
  message: string;
  runId?: string;
  errors?: string[];
  warnings?: string[];
};

export type SaleSyncTriggerSource = "sale" | "sale_release" | "drift";

export type SaleChannelSyncInput = {
  sourceChannel: SaleSourceChannel;
  productId: string;
  variantId: string;
  /** Queued qty (hold-time record). Plan 48: the push reads current sellable at send time instead. */
  availableQty: number;
  externalOrderId: string;
  externalLineId: string;
  holdActionId?: string;
  reservationId?: string;
  idempotencyKey: string;
  preview?: boolean;
  /** Plan 48: job target_channels (drift jobs are eBay only). Empty = all channels. */
  targetChannels?: SaleTargetChannel[];
  syncContext?: {
    trigger_source: SaleSyncTriggerSource;
    trigger_reference_type: "order_line" | "drift_scan";
    trigger_reference_id: string;
    stock_reservation_id?: string;
    orchestration_id?: string;
  };
};

export type SaleChannelSyncOutput = {
  status: "success" | "dry_run" | "partial" | "skipped" | "failed";
  sourceChannel: SaleSourceChannel;
  variantId: string;
  /** Qty actually pushed (current sellable at send time). */
  availableQty: number;
  results: SaleChannelTargetResult[];
  idempotencyKey: string;
  issueHints?: string[];
  /** Plan 48: queued (enqueue record) qty, pushed qty, direction, and a hint such as raise_deferred. */
  queuedQty?: number;
  pushedQty?: number;
  direction?: SyncDirection;
  qtySource?: "view" | "function";
  hint?: string;
};

export function buildSalePushIdempotencyKey(
  sourceChannel: string,
  externalOrderId: string,
  externalLineId: string,
): string {
  return `sale:${sourceChannel}:${externalOrderId}:${externalLineId}:push`;
}

/** Idempotency key for channel re-push after cancel/refund release (061C.2). */
export function buildSaleReleasePushIdempotencyKey(
  sourceChannel: string,
  externalOrderId: string,
  externalLineId: string,
): string {
  return `sale:${sourceChannel}:${externalOrderId}:${externalLineId}:release_push`;
}

export function buildSalePushTargetIdempotencyKey(
  baseKey: string,
  targetChannel: SaleTargetChannel,
): string {
  return `${baseKey}:${targetChannel}`;
}

/**
 * Align KK available to every marketplace listing.
 *
 * Source-channel auto-decrements only account for that channel's own sale.
 * Other reservations (or multi-hold OOS) can leave the source qty too high,
 * so we always reconcile Amazon + eBay — including the sale source.
 */
export function resolveSaleTargetChannels(
  _sourceChannel: SaleSourceChannel,
): SaleTargetChannel[] {
  return ["amazon", "ebay"];
}

/** Plan 48: keep only known channels from a job's target_channels; empty or unknown = all. */
export function filterSaleTargetChannels(
  sourceChannel: SaleSourceChannel,
  requested: readonly unknown[] | null | undefined,
): SaleTargetChannel[] {
  const all = resolveSaleTargetChannels(sourceChannel);
  const wanted = (requested || []).map((c) => String(c || "").trim().toLowerCase());
  const picked = all.filter((c) => wanted.includes(c));
  return picked.length ? picked : all;
}

/**
 * Plan 48 status rules (saleChannelSyncCore): any failed = failed; Amazon gate-off dry run or
 * auth-paused skip counts as skipped; already matched = success; success + manual = partial.
 */
export function aggregateSaleSyncStatus(
  results: SaleChannelTargetResult[],
): SaleChannelSyncOutput["status"] {
  return aggregateCoreSyncStatus(results);
}

export function mapOrchestratorStatusToQueueStatus(
  status: SaleChannelSyncOutput["status"],
): SaleSyncQueueStatus {
  return mapCoreStatusToQueueStatus(status);
}
