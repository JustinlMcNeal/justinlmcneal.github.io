/**
 * Phase 061B.2 — Sale-triggered cross-channel qty push orchestrator (no stock writes).
 * Plan 48 (brain/48-sale-channel-qty-sync phase 4): reads current sellable at send time,
 * resolves a null product id, computes direction (lower / raise / match), and guards raises
 * (do-not-list, site-only backorder, active listing, acts_enabled kill switch, daily
 * daily_caps.sale_sync_raise). Lowers are never capped or gated by acts_enabled.
 */

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { parseInventorySyncRunContext } from "./inventoryAmazonSyncUtils.ts";
import { runSaleAmazonTarget } from "./saleChannelSyncAmazonTarget.ts";
import { runSaleEbayTarget } from "./saleChannelSyncEbayTarget.ts";
import type { SaleSyncQueueJob } from "./saleSyncQueue.ts";
import {
  boundRaiseTarget,
  chooseCurrentSellableQty,
  evaluateRaiseGuard,
  resolveRaiseCap,
  resolveSyncDirection,
  SALE_SYNC_RAISE_DEFERRED_HINT,
  type SyncDirection,
} from "./saleChannelSyncCore.ts";
import {
  aggregateSaleSyncStatus,
  buildSalePushIdempotencyKey,
  filterSaleTargetChannels,
  resolveSaleTargetChannels,
  type SaleChannelSyncInput,
  type SaleChannelSyncOutput,
  type SaleChannelTargetResult,
  type SaleSourceChannel,
  type SaleSyncTriggerSource,
  type SaleTargetChannel,
} from "./saleChannelSyncTypes.ts";

/** Raises counted inside one worker run (raises_today only counts finished jobs). */
export type SaleSyncRaiseRunState = { raisesThisRun: number };

export type RunSaleChannelSyncOptions = {
  preview?: boolean;
  raiseState?: SaleSyncRaiseRunState;
};

const INACTIVE_EBAY_STATUSES = new Set(["not_listed", "ended", "out_of_stock", "withdrawn", "inactive"]);

function isSaleSyncEnabled(): boolean {
  return Deno.env.get("SALE_CHANNEL_SYNC_ENABLED") === "true";
}

function amazonLiveEnabled(): boolean {
  return Deno.env.get("AMAZON_ENABLE_LIVE_PATCH") === "true";
}

function ebayLiveEnabled(): boolean {
  return Deno.env.get("EBAY_ENABLE_LIVE_QUANTITY_PATCH") === "true";
}

function errText(e: unknown): string {
  if (!e) return "unknown error";
  if (typeof e === "object" && e && "message" in e) return String((e as { message?: unknown }).message);
  return String(e);
}

function buildSyncContext(input: SaleChannelSyncInput) {
  const base = input.syncContext ?? {
    trigger_source: "sale" as const,
    trigger_reference_type: "order_line" as const,
    trigger_reference_id: `${input.externalOrderId}:${input.externalLineId}`,
    stock_reservation_id: input.reservationId,
    orchestration_id: input.idempotencyKey,
  };
  return parseInventorySyncRunContext(base);
}

export function saleSyncInputFromQueueJob(job: SaleSyncQueueJob): SaleChannelSyncInput {
  const ctx = (job.sync_context || {}) as Record<string, unknown>;
  const triggerSource: SaleSyncTriggerSource = ctx.trigger_source === "sale_release"
    ? "sale_release"
    : ctx.trigger_source === "drift"
    ? "drift"
    : "sale";
  return {
    sourceChannel: job.source_channel,
    productId: String(job.product_id || ""),
    variantId: job.variant_id,
    availableQty: job.available_qty,
    externalOrderId: String(job.external_order_id || ""),
    externalLineId: String(job.external_line_id || ""),
    holdActionId: job.hold_action_id ?? undefined,
    reservationId: job.reservation_id ?? undefined,
    idempotencyKey: job.push_idempotency_key,
    targetChannels: filterSaleTargetChannels(job.source_channel, job.target_channels),
    syncContext: {
      trigger_source: triggerSource,
      trigger_reference_type: triggerSource === "drift" ? "drift_scan" : "order_line",
      trigger_reference_id: String(ctx.trigger_reference_id || `${job.external_order_id}:${job.external_line_id}`),
      stock_reservation_id: job.reservation_id ?? undefined,
      orchestration_id: job.push_idempotency_key,
    },
  };
}

type CandidateRow = {
  product_id?: string | null;
  available_qty_nonneg?: number | null;
  ebay_current_qty?: number | null;
  amazon_current_qty?: number | null;
  ebay_listing_id?: string | null;
  ebay_listing_status?: string | null;
  ebay_sync_action?: string | null;
};

/** Current sellable at send time: view available_qty_nonneg, else GREATEST(get_channel_sync_available_qty, 0). */
async function readCurrentState(
  supabase: SupabaseClient,
  variantId: string,
): Promise<
  | { ok: true; qty: number; source: "view" | "function"; row: CandidateRow | null }
  | { ok: false; error: string }
> {
  const { data, error } = await supabase
    .from("v_inventory_channel_sync_candidates")
    .select("product_id, available_qty_nonneg, ebay_current_qty, amazon_current_qty, ebay_listing_id, ebay_listing_status, ebay_sync_action")
    .eq("variant_id", variantId)
    .limit(1);
  if (error) return { ok: false, error: "current_qty_read_failed: " + errText(error) };
  const row = ((data || []) as CandidateRow[])[0] ?? null;

  let fnQty: unknown = undefined;
  if (row?.available_qty_nonneg == null) {
    const { data: fn, error: fnErr } = await supabase.rpc("get_channel_sync_available_qty", { p_variant_id: variantId });
    if (fnErr) return { ok: false, error: "current_qty_read_failed: " + errText(fnErr) };
    fnQty = fn;
  }
  const choice = chooseCurrentSellableQty({ viewQty: row?.available_qty_nonneg, fnQty });
  if (!choice.ok) return { ok: false, error: choice.error };
  return { ok: true, qty: choice.qty, source: choice.source, row };
}

/** Null job product_id: read product_variants.product_id (a failed read fails the job so it retries). */
async function resolveProductId(
  supabase: SupabaseClient,
  input: SaleChannelSyncInput,
  row: CandidateRow | null,
): Promise<{ ok: true; productId: string } | { ok: false; error: string }> {
  const given = String(input.productId || "").trim();
  if (given) return { ok: true, productId: given };
  const { data, error } = await supabase
    .from("product_variants")
    .select("product_id")
    .eq("id", input.variantId)
    .maybeSingle();
  if (error) return { ok: false, error: "product_id_read_failed: " + errText(error) };
  const pid = String((data as { product_id?: string | null } | null)?.product_id || row?.product_id || "").trim();
  if (!pid) return { ok: false, error: "product_id_missing" };
  return { ok: true, productId: pid };
}

function isEbayListingActive(row: CandidateRow | null): boolean {
  if (!row) return false;
  if (!String(row.ebay_listing_id || "").trim()) return false;
  if (row.ebay_sync_action === "ended_needs_relist") return false;
  const status = String(row.ebay_listing_status || "not_listed").trim().toLowerCase();
  return !INACTIVE_EBAY_STATUSES.has(status);
}

/** Raise guard inputs, read fail closed (any read error defers the raise). */
async function checkRaiseAllowed(
  supabase: SupabaseClient,
  productId: string,
  row: CandidateRow | null,
  state: SaleSyncRaiseRunState,
): Promise<{ allowed: true } | { allowed: false; reason: string }> {
  const [prod, settings, today] = await Promise.all([
    supabase.from("products").select("ebay_do_not_list, site_only_backorder").eq("id", productId).maybeSingle(),
    supabase.from("brain_settings").select("acts_enabled, daily_caps").eq("id", 1).maybeSingle(),
    supabase.rpc("sale_sync_raises_today"),
  ]);
  if (prod.error || !prod.data) return { allowed: false, reason: "product_flags_unreadable" };
  if (settings.error || !settings.data) return { allowed: false, reason: "brain_settings_unreadable" };
  if (today.error) return { allowed: false, reason: "raises_today_unreadable" };
  const p = prod.data as { ebay_do_not_list?: boolean | null; site_only_backorder?: boolean | null };
  const s = settings.data as { acts_enabled?: boolean | null; daily_caps?: Record<string, unknown> | null };
  const raisesToday = Number(today.data ?? 0) + Math.max(0, state.raisesThisRun);
  const decision = evaluateRaiseGuard({
    // Do-not-list fails closed: a null flag counts as do-not-list.
    ebayDoNotList: p.ebay_do_not_list !== false,
    siteOnlyBackorder: p.site_only_backorder === true,
    listingActive: isEbayListingActive(row),
    actsEnabled: s.acts_enabled === true,
    raisesToday,
    raiseCap: resolveRaiseCap((s.daily_caps || {})["sale_sync_raise"]),
  });
  return decision.allowed ? { allowed: true } : { allowed: false, reason: decision.reason };
}

export async function runSaleChannelSync(
  supabase: SupabaseClient,
  input: SaleChannelSyncInput,
  options: RunSaleChannelSyncOptions = {},
): Promise<SaleChannelSyncOutput> {
  const issueHints: string[] = [];
  const idempotencyKey = input.idempotencyKey?.trim()
    || buildSalePushIdempotencyKey(input.sourceChannel, input.externalOrderId, input.externalLineId);
  const queuedQty = Math.trunc(Number(input.availableQty));

  const base = {
    sourceChannel: input.sourceChannel,
    variantId: input.variantId,
    idempotencyKey,
    queuedQty: Number.isFinite(queuedQty) ? queuedQty : undefined,
  };

  if (!isSaleSyncEnabled()) {
    return {
      ...base,
      status: "skipped",
      availableQty: input.availableQty,
      results: [],
      issueHints: ["sale_sync_disabled"],
    };
  }

  // Plan 48: push current sellable at send time, never the hold-time number.
  const current = await readCurrentState(supabase, input.variantId);
  if (!current.ok) {
    return { ...base, status: "failed", availableQty: input.availableQty, results: [], issueHints: [current.error] };
  }
  const product = await resolveProductId(supabase, input, current.row);
  if (!product.ok) {
    return { ...base, status: "failed", availableQty: current.qty, results: [], issueHints: [product.error] };
  }

  const listingQty = current.row?.ebay_current_qty ?? current.row?.amazon_current_qty ?? null;
  const direction: SyncDirection = resolveSyncDirection(listingQty, current.qty);
  let qty = current.qty;
  const state = options.raiseState ?? { raisesThisRun: 0 };

  if (direction === "raise") {
    const guard = await checkRaiseAllowed(supabase, product.productId, current.row, state);
    if (!guard.allowed) {
      return {
        ...base,
        status: "skipped",
        availableQty: qty,
        pushedQty: undefined,
        direction,
        qtySource: current.source,
        hint: SALE_SYNC_RAISE_DEFERRED_HINT,
        results: [],
        issueHints: [SALE_SYNC_RAISE_DEFERRED_HINT, guard.reason],
      };
    }
    qty = boundRaiseTarget(qty, current.qty);
  }

  const preview = options.preview === true;
  const syncContext = buildSyncContext({ ...input, idempotencyKey });
  const targets: SaleTargetChannel[] = input.targetChannels?.length
    ? input.targetChannels
    : resolveSaleTargetChannels(input.sourceChannel);
  const results: SaleChannelTargetResult[] = [];

  for (const channel of targets) {
    if (channel === "amazon") {
      results.push(await runSaleAmazonTarget({
        supabase,
        variantId: input.variantId,
        productId: product.productId,
        availableQty: qty,
        preview,
        liveEnabled: amazonLiveEnabled(),
        syncContext,
        orchestrationId: idempotencyKey,
      }));
    } else if (channel === "ebay") {
      results.push(await runSaleEbayTarget({
        supabase,
        variantId: input.variantId,
        productId: product.productId,
        availableQty: qty,
        preview,
        liveEnabled: ebayLiveEnabled(),
        syncContext,
        orchestrationId: idempotencyKey,
      }));
    }
  }

  for (const r of results) {
    for (const w of r.warnings || []) {
      if (!issueHints.includes(w)) issueHints.push(w);
    }
  }

  const status = aggregateSaleSyncStatus(results);
  if (direction === "raise" && !preview && (status === "success" || status === "partial")) {
    state.raisesThisRun++;
  }

  return {
    ...base,
    status,
    availableQty: qty,
    pushedQty: qty,
    direction,
    qtySource: current.source,
    results,
    issueHints: issueHints.length ? issueHints : undefined,
  };
}

export function resolveTargetsForSource(source: SaleSourceChannel): SaleTargetChannel[] {
  return resolveSaleTargetChannels(source);
}
