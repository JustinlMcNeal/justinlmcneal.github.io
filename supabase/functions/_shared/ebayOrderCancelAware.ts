// Phase 10O/10P — eBay cancel-aware fulfillment + observation updates + 061C.1 sale release.
// Plan 47 phase 4: existing-order refresh of fulfillment status, tracking, carrier, service and
// shipped_at (never label_cost_cents on an existing shipment) and missing-line insert (only if absent).

import { upsertEbayCancelObservations } from "./marketplaceObservationSync.ts";
import { applyEbaySaleReleasesAfterCancel } from "./marketplaceSaleRelease.ts";
import {
  loadEbayVariantHints,
  ProductVariantHint,
  repairEbayLineItemVariants,
} from "./ebayOrderVariantResolve.ts";
import {
  buildExistingShipmentPatch,
  type EbayFulfillmentLike,
  type ExistingShipmentRow,
  needsFulfillmentFetch,
} from "./ebaySyncCore.ts";
import { ebayLinePriceFields, ebayOrderItemCount } from "./ebayOrderLinePrice.ts";
import { finalizeKkOrderReservations, shouldFinalizeOnLabelStatus } from "./finalizeKkReservations.ts";

export type { EbayFulfillmentLike };

// deno-lint-ignore no-explicit-any
type DbClient = any;

/** eBay cancelStatus.cancelState === CANCELED */
export function isEbayOrderCanceled(order: Record<string, unknown>): boolean {
  const cancelStatus = order.cancelStatus as Record<string, unknown> | undefined;
  const state = String(cancelStatus?.cancelState || "").toUpperCase();
  return state === "CANCELED" || state === "CANCELLED";
}

function toCents(value: unknown): number {
  if (value == null || value === "") return 0;
  const n = typeof value === "number" ? value : parseFloat(String(value));
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}

export type EbayRefundPatch = {
  refund_status: "full" | "partial";
  refund_amount_cents: number;
  refunded_at: string;
  refund_reason: "cancelled_before_ship" | "returned";
  stripe_refund_id: string | null;
};

/** Buyer-facing order total from the Fulfillment API pricing summary. */
export function ebayOrderPaidCents(order: Record<string, unknown>): number {
  const pricingSummary = (order.pricingSummary || {}) as Record<string, unknown>;
  const total = pricingSummary.total as Record<string, unknown> | undefined;
  return toCents(total?.value);
}

/**
 * True when eBay reports a full refund (FULLY_REFUNDED, or refund amount covers what the buyer paid).
 * Partial / goodwill refunds stay false so sale holds remain.
 */
export function isEbayOrderFullyRefunded(
  order: Record<string, unknown>,
  totalPaidCents?: number,
): boolean {
  const paid = Number(totalPaidCents) > 0 ? Number(totalPaidCents) : ebayOrderPaidCents(order);
  return extractEbayRefundPatch(order, paid)?.refund_status === "full";
}

/** Local shipment already left: do not release a sale hold after a later refund. */
export function localShipmentLooksShipped(row: {
  label_status?: unknown;
  tracking_number?: unknown;
} | null | undefined): boolean {
  if (!row) return false;
  if (String(row.label_status || "").toLowerCase() === "shipped") return true;
  return String(row.tracking_number || "").trim() !== "";
}

/**
 * Map eBay Fulfillment payment/refund fields onto orders_raw.refund_*.
 * Prefer line-item refund totals (buyer-facing) over paymentSummary.refunds (often net-to-seller).
 */
export function extractEbayRefundPatch(
  order: Record<string, unknown>,
  totalPaidCents: number,
): EbayRefundPatch | null {
  const pay = String(order.orderPaymentStatus || "").toUpperCase();
  const paymentSummary = (order.paymentSummary || {}) as Record<string, unknown>;
  const summaryRefunds = (paymentSummary.refunds as Record<string, unknown>[]) || [];
  const lineItems = (order.lineItems as Record<string, unknown>[]) || [];
  const lineRefunds = lineItems.flatMap((li) =>
    ((li.refunds as Record<string, unknown>[]) || []),
  );

  let summaryAmount = 0;
  let lineAmount = 0;
  let refundedAt: string | null = null;
  let refundId: string | null = null;

  for (const r of summaryRefunds) {
    const amt = r.amount as Record<string, unknown> | undefined;
    summaryAmount += toCents(amt?.value);
    if (!refundedAt && r.refundDate) refundedAt = String(r.refundDate);
    if (!refundId) {
      refundId = String(r.refundId || r.refundReferenceId || "") || null;
    }
  }
  for (const r of lineRefunds) {
    const amt = r.amount as Record<string, unknown> | undefined;
    lineAmount += toCents(amt?.value);
    if (!refundedAt && r.refundDate) refundedAt = String(r.refundDate);
    if (!refundId) refundId = String(r.refundId || "") || null;
  }

  let amount = lineAmount > 0 ? lineAmount : summaryAmount;
  const fully =
    pay === "FULLY_REFUNDED" ||
    (amount > 0 && totalPaidCents > 0 && amount >= totalPaidCents);
  const partially =
    pay === "PARTIALLY_REFUNDED" ||
    (amount > 0 && totalPaidCents > 0 && amount < totalPaidCents);

  if (!fully && !partially && amount <= 0) return null;
  if (fully && amount <= 0) amount = totalPaidCents;

  const fulfilled = String(order.orderFulfillmentStatus || "").toUpperCase() === "FULFILLED";
  return {
    refund_status: fully ? "full" : "partial",
    refund_amount_cents: amount,
    refunded_at: refundedAt || new Date().toISOString(),
    refund_reason: fulfilled ? "returned" : "cancelled_before_ship",
    stripe_refund_id: refundId ? `ebay_refund_${refundId}` : null,
  };
}

async function applyEbayRefundToOrdersRaw(
  supabase: DbClient,
  sessionId: string,
  order: Record<string, unknown>,
): Promise<boolean> {
  const { data: existing } = await supabase
    .from("orders_raw")
    .select("total_paid_cents, refund_status, refund_amount_cents, refund_reason, stripe_refund_id")
    .eq("stripe_checkout_session_id", sessionId)
    .maybeSingle();
  if (!existing) return false;

  const patch = extractEbayRefundPatch(order, Number(existing.total_paid_cents || 0));
  if (!patch) return false;

  // Don't downgrade a stronger local refund record.
  if (existing.refund_status === "full" && patch.refund_status === "partial") {
    return false;
  }
  if (
    existing.refund_status === patch.refund_status &&
    Number(existing.refund_amount_cents || 0) === patch.refund_amount_cents
  ) {
    return false;
  }

  const update: Record<string, unknown> = {
    refund_status: patch.refund_status,
    refund_amount_cents: patch.refund_amount_cents,
    refunded_at: patch.refunded_at,
    updated_at: new Date().toISOString(),
  };
  if (!existing.refund_reason) update.refund_reason = patch.refund_reason;
  if (!existing.stripe_refund_id && patch.stripe_refund_id) {
    update.stripe_refund_id = patch.stripe_refund_id;
  }

  const { error } = await supabase
    .from("orders_raw")
    .update(update)
    .eq("stripe_checkout_session_id", sessionId);

  if (error) {
    console.error("[ebay-order-update] refund patch failed:", error.message);
    return false;
  }
  return true;
}

export type EbayExistingOrderUpdateResult = {
  found: boolean;
  sessionId: string;
  canceled: boolean;
  refundUpdated: boolean;
  fulfillmentUpdated: boolean;
  variantsRepaired: number;
  /** Plan 47: tracking / carrier / service / shipped_at changed on the shipment. */
  trackingUpdated: boolean;
  /** Plan 47: line_items_raw rows inserted because they were absent. */
  linesInserted: number;
  /** Plan 47: inserted lines with no product match. */
  linesUnmatched: number;
  /** Plan 47: anything on the order changed (status, tracking, refund, lines, variants). */
  changed: boolean;
};

/** Map eBay order state to fulfillment_shipments.label_status. */
export function ebayLabelStatus(order: Record<string, unknown>): string {
  if (isEbayOrderCanceled(order)) return "cancelled";
  const st = String(order.orderFulfillmentStatus || "");
  if (st === "FULFILLED") return "shipped";
  if (st === "IN_PROGRESS") return "label_purchased";
  return "pending";
}

/**
 * When an eBay order already exists, align fulfillment status + cancel observations (10O rules).
 * Also repairs line variant labels when rows still store legacyVariationId.
 * Writes orders_raw.refund_* when eBay reports FULLY/PARTIALLY_REFUNDED or refund rows.
 * Plan 47: refreshes tracking / carrier / service / shipped_at (via opts.fetchFulfillments),
 * never writes label_cost_cents on an existing shipment, and inserts missing lines
 * (via opts.buildLineRow) only when absent.
 */
export async function updateExistingEbayOrderFromApi(
  supabase: DbClient,
  order: Record<string, unknown>,
  opts?: {
    syncSource?: "order_sync" | "webhook" | "finance_sync" | "admin_backfill";
    resolveProductCode?: (title: string) => string | null;
    variantHints?: ProductVariantHint[];
    /** Plan 47: fetch eBay shipping fulfillments for tracking refresh (with retries). */
    fetchFulfillments?: (orderId: string) => Promise<EbayFulfillmentLike[]>;
    /** Plan 47: build a line_items_raw row for a line that is absent. */
    buildLineRow?: (
      sessionId: string,
      item: Record<string, unknown>,
    ) => { row: Record<string, unknown>; matched: boolean };
  },
): Promise<EbayExistingOrderUpdateResult> {
  const orderId = String(order.orderId || "");
  const defaultSessionId = `ebay_api_${orderId}`;
  const isCanceled = isEbayOrderCanceled(order);

  const { data: existing } = await supabase
    .from("orders_raw")
    .select("stripe_checkout_session_id")
    .or(`stripe_checkout_session_id.eq.ebay_${orderId},stripe_checkout_session_id.eq.${defaultSessionId}`)
    .maybeSingle();

  if (!existing) {
    return {
      found: false,
      sessionId: defaultSessionId,
      canceled: isCanceled,
      refundUpdated: false,
      fulfillmentUpdated: false,
      variantsRepaired: 0,
      trackingUpdated: false,
      linesInserted: 0,
      linesUnmatched: 0,
      changed: false,
    };
  }

  const sessionId = String(existing.stripe_checkout_session_id || defaultSessionId);
  const orderFulfillmentStatus = String(order.orderFulfillmentStatus || "");
  const labelStatus = ebayLabelStatus(order);
  const notes = isCanceled
    ? `eBay order canceled (${String((order.cancelStatus as Record<string, unknown>)?.cancelState || "CANCELED")})`
    : `eBay order ${orderId}, fulfillment status: ${orderFulfillmentStatus || "UNKNOWN"}`;

  // Plan 47: read the shipment first so label_cost_cents is never written on an existing row.
  const { data: shipRow, error: shipReadErr } = await supabase
    .from("fulfillment_shipments")
    .select("label_status, tracking_number, carrier, service, shipped_at")
    .eq("stripe_checkout_session_id", sessionId)
    .maybeSingle();
  if (shipReadErr) console.error("[ebay-order-update] shipment read failed:", shipReadErr.message);
  const shipment = (shipRow ?? null) as ExistingShipmentRow | null;

  let ff: EbayFulfillmentLike | null = null;
  if (!isCanceled && opts?.fetchFulfillments && needsFulfillmentFetch(shipment, labelStatus)) {
    try {
      const list = await opts.fetchFulfillments(orderId);
      ff = list.find((f) => String(f?.shipmentTrackingNumber ?? "").trim()) ?? list[0] ?? null;
    } catch (err) {
      console.warn("[ebay-order-update] fulfillment fetch failed:", err instanceof Error ? err.message : String(err));
    }
  }

  const prevLabelStatus = String(shipment?.label_status || "pending");
  let fulfillmentUpdated = false;
  let trackingUpdated = false;
  if (shipment) {
    const { patch, statusChanged, trackingChanged } = buildExistingShipmentPatch(shipment, labelStatus, ff);
    if (Object.keys(patch).length > 0) {
      patch.notes = notes;
      const { error } = await supabase
        .from("fulfillment_shipments")
        .update(patch)
        .eq("stripe_checkout_session_id", sessionId);
      if (error) {
        console.error("[ebay-order-update] shipment update failed:", error.message);
      } else {
        fulfillmentUpdated = statusChanged || trackingChanged;
        trackingUpdated = trackingChanged;
      }
    }
  } else if (!shipReadErr) {
    // No shipment yet: insert one (new row, so a 0 label cost placeholder is fine; finance sets it).
    const row: Record<string, unknown> = {
      stripe_checkout_session_id: sessionId,
      kk_order_id: `EBAY-${orderId}`,
      label_status: labelStatus,
      label_cost_cents: 0,
      carrier: ff?.shippingCarrierCode || "eBay",
      service: ff?.shippingServiceCode || "eBay Shipping",
      tracking_number: ff?.shipmentTrackingNumber || null,
      notes,
    };
    if (ff?.shippedDate) row.shipped_at = ff.shippedDate;
    else if (labelStatus === "shipped") row.shipped_at = order.creationDate as string;
    const { error } = await supabase.from("fulfillment_shipments").insert(row);
    if (error) console.error("[ebay-order-update] shipment insert failed:", error.message);
    else {
      fulfillmentUpdated = true;
      trackingUpdated = !!ff?.shipmentTrackingNumber;
    }
  }

  // Finalize open sale holds immediately when eBay marks an order FULFILLED (ESUS / eBay labels may never fire Shippo webhooks).
  if (!isCanceled && shouldFinalizeOnLabelStatus(labelStatus, prevLabelStatus)) {
    try {
      const ref = String(ff?.shipmentTrackingNumber || shipment?.tracking_number || sessionId);
      const fin = await finalizeKkOrderReservations(supabase, sessionId, ref, "ebay_order_fulfilled");
      if (fin && (fin.finalized_count ?? 0) > 0) {
        console.log("[ebay-order-update] finalized reservations: order=" + orderId + " units=" + fin.finalized_units);
      }
    } catch (finErr) {
      console.error("[ebay-order-update] reservation finalize failed (non-fatal):", finErr instanceof Error ? finErr.message : String(finErr));
    }
  }
  // Plan 47: insert lines that are absent (never touch existing lines here).
  let linesInserted = 0;
  let linesUnmatched = 0;
  if (opts?.buildLineRow) {
    try {
      const lineItems = (order.lineItems as Record<string, unknown>[]) || [];
      const ids = lineItems.map((li) => `ebay_li_${String(li.lineItemId || "").trim()}`).filter((id) => id !== "ebay_li_");
      if (ids.length) {
        const { data: present, error: presErr } = await supabase
          .from("line_items_raw")
          .select("stripe_line_item_id")
          .eq("stripe_checkout_session_id", sessionId)
          .in("stripe_line_item_id", ids);
        if (presErr) throw new Error(presErr.message);
        const have = new Set(((present || []) as { stripe_line_item_id: string }[]).map((r) => r.stripe_line_item_id));
        for (const item of lineItems) {
          const lid = String(item.lineItemId || "").trim();
          if (!lid || have.has(`ebay_li_${lid}`)) continue;
          const { row, matched } = opts.buildLineRow(sessionId, item);
          const { error } = await supabase.from("line_items_raw").insert(row);
          if (error) {
            console.error("[ebay-order-update] missing line insert failed:", error.message);
            continue;
          }
          linesInserted++;
          if (!matched) linesUnmatched++;
        }
      }
    } catch (err) {
      console.error("[ebay-order-update] missing line check failed:", err instanceof Error ? err.message : String(err));
    }
  }

  let pricesRepaired = 0;
  try {
    pricesRepaired = await repairEbayLinePricesAndItemCount(supabase, sessionId, order);
  } catch (err) {
    console.error("[ebay-order-update] line price repair failed:", err);
  }

  let variantsRepaired = 0;
  try {
    const hints = opts?.variantHints ?? await loadEbayVariantHints(supabase);
    const resolveProductCode = opts?.resolveProductCode ?? (() => null);
    variantsRepaired = await repairEbayLineItemVariants(
      supabase,
      sessionId,
      order,
      resolveProductCode,
      hints,
    );
  } catch (err) {
    console.error("[ebay-order-update] Variant repair failed:", err);
  }

  const refundUpdated = await applyEbayRefundToOrdersRaw(supabase, sessionId, order);
  const fullyRefunded = isEbayOrderFullyRefunded(order);
  // Cancel or full refund before ship: release the hold even when the refund was already stored.
  const shouldReleaseHold = isCanceled || fullyRefunded;

  if (isCanceled) {
    const lineItems = (order.lineItems as Record<string, unknown>[]) || [];
    await upsertEbayCancelObservations(supabase, {
      sourceOrderId: sessionId,
      observedAt: String(order.creationDate || new Date().toISOString()),
      orderPayload: order,
      lineItemIds: lineItems.map((item) => String(item.lineItemId || "")).filter(Boolean),
      syncSource: opts?.syncSource ?? "order_sync",
    });
  }

  if (shouldReleaseHold) {
    const { data: shipNow } = await supabase
      .from("fulfillment_shipments")
      .select("label_status, tracking_number")
      .eq("stripe_checkout_session_id", sessionId)
      .maybeSingle();
    await applyEbaySaleReleasesAfterCancel(supabase, order, sessionId, shouldReleaseHold, {
      reason: isCanceled
        ? "eBay order canceled before ship (061C.1)"
        : "eBay full refund before ship",
      source: isCanceled ? "ebay_cancel_061c1" : "ebay_full_refund_before_ship",
      localShipped: localShipmentLooksShipped(shipNow),
    });
  }

  return {
    found: true,
    sessionId,
    canceled: isCanceled,
    refundUpdated,
    fulfillmentUpdated,
    variantsRepaired,
    trackingUpdated,
    linesInserted,
    linesUnmatched,
    changed: fulfillmentUpdated || trackingUpdated || refundUpdated || linesInserted > 0 || variantsRepaired > 0 || pricesRepaired > 0,
  };
}

/** Rewrite stored unit prices from eBay line totals, and store quantity as the item count. */
async function repairEbayLinePricesAndItemCount(
  supabase: DbClient,
  sessionId: string,
  order: Record<string, unknown>,
): Promise<number> {
  const lineItems = (order.lineItems as Record<string, unknown>[]) || [];
  let repaired = 0;
  for (const item of lineItems) {
    const lid = String(item.lineItemId || "").trim();
    if (!lid) continue;
    const prices = ebayLinePriceFields(item);
    const { data: existing, error: readErr } = await supabase
      .from("line_items_raw")
      .select("quantity, unit_price_cents, post_discount_unit_price_cents")
      .eq("stripe_checkout_session_id", sessionId)
      .eq("stripe_line_item_id", `ebay_li_${lid}`)
      .maybeSingle();
    if (readErr || !existing) continue;
    const same =
      Number(existing.quantity) === prices.quantity &&
      Number(existing.unit_price_cents) === prices.unit_price_cents &&
      Number(existing.post_discount_unit_price_cents) === prices.post_discount_unit_price_cents;
    if (same) continue;
    const { error } = await supabase
      .from("line_items_raw")
      .update({
        quantity: prices.quantity,
        unit_price_cents: prices.unit_price_cents,
        post_discount_unit_price_cents: prices.post_discount_unit_price_cents,
      })
      .eq("stripe_checkout_session_id", sessionId)
      .eq("stripe_line_item_id", `ebay_li_${lid}`);
    if (error) {
      console.error("[ebay-order-update] line price update failed:", error.message);
      continue;
    }
    repaired++;
  }

  const itemCount = ebayOrderItemCount(lineItems);
  if (itemCount > 0) {
    const { data: orderRow } = await supabase
      .from("orders_raw")
      .select("total_items")
      .eq("stripe_checkout_session_id", sessionId)
      .maybeSingle();
    if (orderRow && Number(orderRow.total_items) !== itemCount) {
      const { error } = await supabase
        .from("orders_raw")
        .update({ total_items: itemCount })
        .eq("stripe_checkout_session_id", sessionId);
      if (error) console.error("[ebay-order-update] total_items update failed:", error.message);
      else repaired++;
    }
  }
  return repaired;
}
