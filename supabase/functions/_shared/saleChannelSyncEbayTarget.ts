/** Phase 061B.2 — eBay target for sale-triggered channel sync (variation child or single-SKU). */

import { getAccessToken } from "./ebayUtils.ts";
import {
  candidatesToEbayPatchItems,
  loadEbaySyncCandidates,
  processEbayQuantityPatches,
  createInventorySyncRun,
  finalizeInventorySyncRun,
  logInventorySyncResult,
  EBAY_MARKETPLACE_ID,
} from "./inventoryEbaySyncUtils.ts";
import { syncEbayVariationChildQuantity } from "./inventoryEbayVariationSyncUtils.ts";
import type { InventorySyncRunContext } from "./inventoryAmazonSyncUtils.ts";
import type { SaleChannelTargetResult } from "./saleChannelSyncTypes.ts";
import { isEbayDoNotListProduct } from "./ebayDoNotList.ts";
import { checkSiteBackorderGuard } from "./siteBackorderGuard.ts";
import { alreadyMatchedResult, isAlreadyMatched } from "./saleChannelSyncCore.ts";

export type SaleEbayTargetInput = {
  // deno-lint-ignore no-explicit-any
  supabase: any;
  variantId: string;
  productId: string;
  availableQty: number;
  preview: boolean;
  liveEnabled: boolean;
  syncContext: InventorySyncRunContext;
  orchestrationId: string;
};

function isVariationListing(row: Record<string, unknown> | null): boolean {
  if (!row) return false;
  const groupKey = row.ebay_item_group_key;
  const count = Number(row.product_active_variant_count ?? 0);
  return Boolean(groupKey && count > 1);
}

/**
 * offer_not_active = the eBay offer is ended/unpublished (permanent until relist). Record the listing as
 * ended in the local cache so the drift scan stops re-queueing this variant every hour.
 */
async function markEbayCacheEndedForVariant(input: SaleEbayTargetInput): Promise<void> {
  try {
    const { error } = await input.supabase
      .from("ebay_listing_inventory_cache")
      .update({ listing_status: "ended", updated_at: new Date().toISOString() })
      .eq("variant_id", input.variantId);
    if (error) console.warn("[saleChannelSyncEbayTarget] cache ended mark failed:", error.message);
  } catch (e) {
    console.warn("[saleChannelSyncEbayTarget] cache ended mark failed:", e instanceof Error ? e.message : String(e));
  }
}

function isOfferNotActive(errors: readonly unknown[]): boolean {
  return errors.some((e) => /offer_not_active/i.test(String(e ?? "")));
}

function endedOfferResult(path: string, runId: string | undefined): SaleChannelTargetResult {
  return {
    channel: "ebay",
    path,
    status: "skipped",
    message: "eBay offer ended/unpublished (offer_not_active) - nothing to push; cache marked ended so drift stops re-queueing.",
    runId,
    warnings: ["sale_sync_ebay_offer_ended"],
  };
}

async function runVariationChildPath(
  input: SaleEbayTargetInput,
): Promise<SaleChannelTargetResult> {
  const path = "ebay_variation_child_update_qty";
  const targetQty = Math.max(0, Math.trunc(input.availableQty));
  const effectivePreview = input.preview || !input.liveEnabled;

  if (!input.liveEnabled && !input.preview) {
    return {
      channel: "ebay",
      path,
      status: "dry_run",
      message: "eBay live qty patch disabled — dry_run only.",
      warnings: ["sale_sync_gate_off"],
    };
  }

  const result = await syncEbayVariationChildQuantity({
    supabase: input.supabase,
    request: {
      productId: input.productId,
      variantId: input.variantId,
      quantity: targetQty,
      preview: effectivePreview,
      syncContext: input.syncContext,
      requestedBy: null,
    },
    liveEnabled: input.liveEnabled && !input.preview,
  });

  if (result.status === "success") {
    return {
      channel: "ebay",
      path,
      status: "success",
      message: result.message,
      runId: result.runId ?? undefined,
    };
  }
  if (result.status === "dry_run") {
    return {
      channel: "ebay",
      path,
      status: "dry_run",
      message: result.message,
      runId: result.runId ?? undefined,
      warnings: input.liveEnabled ? undefined : ["sale_sync_gate_off"],
    };
  }
  if (result.status === "skipped") {
    // Plan 48: a variation child already at target counts as success (no write needed).
    if (/already match/i.test(String(result.message || ""))) {
      return { ...alreadyMatchedResult("ebay", path, targetQty), runId: result.runId ?? undefined };
    }
    return {
      channel: "ebay",
      path,
      status: "skipped",
      message: result.message,
      runId: result.runId ?? undefined,
    };
  }
  if (result.status === "manual") {
    return {
      channel: "ebay",
      path,
      status: "manual",
      message: result.message,
      runId: result.runId ?? undefined,
      warnings: ["sale_sync_mapping_manual"],
    };
  }
  if (isOfferNotActive([result.error, result.message, result.errorCode])) {
    await markEbayCacheEndedForVariant(input);
    return endedOfferResult(path, result.runId ?? undefined);
  }
  return {
    channel: "ebay",
    path,
    status: "failed",
    message: result.message,
    runId: result.runId ?? undefined,
    errors: result.error ? [result.error] : undefined,
    warnings: ["sale_sync_push_failed"],
  };
}

async function runSingleSkuPath(
  input: SaleEbayTargetInput,
): Promise<SaleChannelTargetResult> {
  const path = "ebay_update_qty";
  const targetQty = Math.max(0, Math.trunc(input.availableQty));
  const effectivePreview = input.preview || !input.liveEnabled;

  if (!input.liveEnabled) {
    return {
      channel: "ebay",
      path,
      status: "dry_run",
      message: "eBay live qty patch disabled (EBAY_ENABLE_LIVE_QUANTITY_PATCH) — dry_run only.",
      warnings: ["sale_sync_gate_off"],
    };
  }

  const candidates = await loadEbaySyncCandidates(input.supabase, {
    variantIds: [input.variantId],
    limit: 1,
  });

  if (!candidates.length) {
    return {
      channel: "ebay",
      path,
      status: "manual",
      message: "No eBay single-SKU update_qty candidate (ended listings require manual relist).",
      warnings: ["sale_sync_mapping_manual"],
    };
  }

  const patchItems = candidatesToEbayPatchItems(candidates).map((item) => ({
    ...item,
    targetQty,
  }));

  const now = new Date().toISOString();
  const run = await createInventorySyncRun(input.supabase, {
    channel: "ebay",
    mode: effectivePreview ? "dry_run" : "push",
    candidateCount: patchItems.length,
    notes: "Sale-triggered eBay single-SKU qty push (061B)",
    triggerSource: input.syncContext.triggerSource ?? "sale",
    triggerReferenceType: input.syncContext.triggerReferenceType ?? "order_line",
    triggerReferenceId: input.syncContext.triggerReferenceId ?? null,
    stockLedgerId: input.syncContext.stockLedgerId ?? null,
    orchestrationId: input.orchestrationId,
  });

  if (effectivePreview) {
    if (run?.id) {
      await finalizeInventorySyncRun(input.supabase, run.id, {
        succeeded: patchItems.length,
        failed: 0,
        skipped: 0,
      }, now);
    }
    return {
      channel: "ebay",
      path,
      status: "dry_run",
      message: `eBay qty push preview — target ${targetQty}.`,
      runId: run?.id ?? undefined,
      warnings: ["sale_sync_gate_off"],
    };
  }

  const accessToken = await getAccessToken(input.supabase);
  const { results, summary } = await processEbayQuantityPatches({
    client: input.supabase,
    accessToken,
    items: patchItems,
    preview: false,
    now,
  });

  if (run?.id) {
    for (const r of results) {
      await logInventorySyncResult(input.supabase, {
        runId: run.id,
        variantId: r.variantId,
        productId: r.productId,
        sellerSku: r.ebaySku,
        marketplaceId: EBAY_MARKETPLACE_ID,
        ebayOfferId: r.offerId,
        ebayListingId: r.listingId,
        previousQty: r.previousQty,
        targetQty: r.targetQty,
        status: r.status,
        action: "update_qty",
        errorCode: r.errorCode ?? null,
        errorMessage: r.error ?? null,
        responseRef: r.responseRef ?? null,
      });
    }
    await finalizeInventorySyncRun(input.supabase, run.id, summary, now);
  }

  if (summary.succeeded > 0) {
    return {
      channel: "ebay",
      path,
      status: "success",
      message: `eBay qty pushed to ${targetQty}.`,
      runId: run?.id ?? undefined,
    };
  }

  const singleErrors = results.flatMap((r) => [r.error, r.errorCode]);
  if (isOfferNotActive(singleErrors)) {
    await markEbayCacheEndedForVariant(input);
    return endedOfferResult(path, run?.id ?? undefined);
  }
  return {
    channel: "ebay",
    path,
    status: "failed",
    message: "eBay sale sync push failed.",
    runId: run?.id ?? undefined,
    errors: results.map((r) => r.error).filter(Boolean) as string[],
    warnings: ["sale_sync_push_failed"],
  };
}

export async function runSaleEbayTarget(
  input: SaleEbayTargetInput,
): Promise<SaleChannelTargetResult> {
  if (await isEbayDoNotListProduct(input.supabase, input.productId)) {
    return {
      channel: "ebay",
      path: "ebay_do_not_list",
      status: "skipped",
      message: "eBay do-not-list — qty/relist skipped for this product.",
    };
  }

  const { data: row } = await input.supabase
    .from("v_inventory_channel_sync_candidates")
    .select("ebay_item_group_key, product_active_variant_count, ebay_sync_action, ebay_current_qty")
    .eq("variant_id", input.variantId)
    .maybeSingle();

  if (row?.ebay_sync_action === "ended_needs_relist") {
    return {
      channel: "ebay",
      path: "ebay_ended_skip",
      status: "manual",
      message: "eBay listing ended — relist not run from sale sync (Adjust/manual).",
      warnings: ["sale_sync_mapping_manual"],
    };
  }

  // Plan 48: eBay cache already at target (current sellable) = success, no write.
  const targetNow = Math.max(0, Math.trunc(input.availableQty));
  if (row && isAlreadyMatched(row.ebay_current_qty, targetNow)) {
    return alreadyMatchedResult("ebay", "ebay_cache_matched", targetNow);
  }

  // brain/17-site-pod phase 6: refuse qty raise on site_only_backorder SKUs (fail closed); lowers toward 0 stay allowed.
  const siteBackorder = await checkSiteBackorderGuard(input.supabase, {
    productId: input.productId,
    action: "qty_set",
    currentQty: row?.ebay_current_qty,
    targetQty: Math.max(0, Math.trunc(input.availableQty)),
  });
  if (!siteBackorder.allowed) {
    return {
      channel: "ebay",
      path: "site_only_backorder",
      status: "skipped",
      message: siteBackorder.message,
      warnings: [siteBackorder.reason],
    };
  }

  if (isVariationListing(row as Record<string, unknown>)) {
    return runVariationChildPath(input);
  }

  return runSingleSkuPath(input);
}
