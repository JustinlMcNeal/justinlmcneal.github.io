/** Phase 061B.2 — Amazon target for sale-triggered channel sync. */

import {
  candidatesToPatchItems,
  createInventorySyncRun,
  finalizeInventorySyncRun,
  loadAmazonSyncCandidates,
  logInventorySyncResult,
  processPerListingQuantityPatches,
  type AmazonSyncCandidate,
  type InventorySyncRunContext,
} from "./inventoryAmazonSyncUtils.ts";
import {
  hasActiveAmazonSellerConnection,
  readSyncEnvConfig,
} from "./amazonSyncAccountUtils.ts";
import type { SaleChannelTargetResult } from "./saleChannelSyncTypes.ts";
import { checkSiteBackorderGuard } from "./siteBackorderGuard.ts";
import { alreadyMatchedResult, isAlreadyMatched } from "./saleChannelSyncCore.ts";

export type SaleAmazonTargetInput = {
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

/** Actions that may receive a sale-triggered qty align (including OOS zero). */
const SALE_AMAZON_QTY_ACTIONS = new Set(["update_qty", "inactive_can_update"]);

async function loadAmazonSaleQtyCandidate(
  // deno-lint-ignore no-explicit-any
  supabase: any,
  variantId: string,
): Promise<{ row: AmazonSyncCandidate | null; action: string | null; isAfn: boolean }> {
  const { data: row } = await supabase
    .from("v_inventory_channel_sync_candidates")
    .select(
      [
        "variant_id",
        "product_id",
        "amazon_listing_id",
        "amazon_seller_sku",
        "amazon_current_qty",
        "available_qty",
        "available_qty_nonneg",
        "internal_sku",
        "product_label",
        "amazon_sync_action",
        "amazon_is_afn",
      ].join(","),
    )
    .eq("variant_id", variantId)
    .maybeSingle();

  if (!row) return { row: null, action: null, isAfn: false };
  return {
    row: row as AmazonSyncCandidate,
    action: typeof row.amazon_sync_action === "string" ? row.amazon_sync_action : null,
    isAfn: row.amazon_is_afn === true,
  };
}

export async function runSaleAmazonTarget(
  input: SaleAmazonTargetInput,
): Promise<SaleChannelTargetResult> {
  const path = "amazon_update_qty";
  const warnings: string[] = [];

  if (!input.liveEnabled) {
    return {
      channel: "amazon",
      path,
      status: "dry_run",
      message: "Amazon live patch disabled (AMAZON_ENABLE_LIVE_PATCH) — dry_run only.",
      warnings: ["sale_sync_gate_off"],
    };
  }

  const connected = await hasActiveAmazonSellerConnection(input.supabase);
  if (!connected) {
    return {
      channel: "amazon",
      path,
      status: "skipped",
      message: "Amazon SP-API paused (seller disconnected) — skip sale sync push.",
      warnings: ["sale_sync_amazon_auth_paused"],
    };
  }

  const effectivePreview = input.preview || !input.liveEnabled;
  const loaded = await loadAmazonSaleQtyCandidate(input.supabase, input.variantId);

  if (loaded.isAfn) {
    return {
      channel: "amazon",
      path,
      status: "skipped",
      message: "Amazon AFN/FBA — skip sale sync push.",
    };
  }

  if (loaded.action && !SALE_AMAZON_QTY_ACTIONS.has(loaded.action)) {
    return {
      channel: "amazon",
      path,
      status: "manual",
      message: `Amazon sync action ${loaded.action} — manual review required.`,
      warnings: ["sale_sync_mapping_manual"],
    };
  }

  let candidates: AmazonSyncCandidate[] = [];
  if (loaded.action === "update_qty") {
    candidates = await loadAmazonSyncCandidates(input.supabase, {
      variantIds: [input.variantId],
      limit: 1,
    });
  } else if (
    loaded.action === "inactive_can_update" &&
    loaded.row?.amazon_listing_id &&
    String(loaded.row.amazon_seller_sku || "").trim()
  ) {
    // Inactive listings still expose FBM qty — align to available (incl. 0) without offer-restore.
    candidates = [loaded.row];
    warnings.push("sale_sync_inactive_qty_align");
  }

  if (!candidates.length) {
    return {
      channel: "amazon",
      path,
      status: "manual",
      message: "No Amazon FBM qty candidate for variant.",
      warnings: ["sale_sync_mapping_manual"],
    };
  }

  const targetQty = Math.max(0, Math.trunc(input.availableQty));
  const patchItems = candidatesToPatchItems(candidates).map((item) => ({
    ...item,
    quantity: targetQty,
  }));

  // brain/17-site-pod phase 6: refuse qty raise on site_only_backorder SKUs (fail closed); lowers toward 0 stay allowed.
  const currentQtys = candidates.map((c) => c.amazon_current_qty);
  const siteBackorder = await checkSiteBackorderGuard(input.supabase, {
    productId: input.productId,
    action: "qty_set",
    currentQty: currentQtys.some((q) => q == null) ? null : Math.min(...(currentQtys as number[])),
    targetQty,
  });
  if (!siteBackorder.allowed) {
    return {
      channel: "amazon",
      path: "site_only_backorder",
      status: "skipped",
      message: siteBackorder.message,
      warnings: [siteBackorder.reason],
    };
  }

  // Plan 48: Amazon already at target with live patching on = success, skip the write.
  if (!effectivePreview && currentQtys.length && currentQtys.every((q) => isAlreadyMatched(q, targetQty))) {
    return alreadyMatchedResult("amazon", path, targetQty);
  }

  const now = new Date().toISOString();
  const run = await createInventorySyncRun(input.supabase, {
    channel: "amazon",
    mode: effectivePreview ? "dry_run" : "push",
    candidateCount: patchItems.length,
    notes: loaded.action === "inactive_can_update"
      ? "Sale-triggered Amazon inactive FBM qty align (061B)"
      : "Sale-triggered Amazon FBM qty push (061B)",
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
      channel: "amazon",
      path,
      status: "dry_run",
      message: `Amazon qty push preview — target ${targetQty}.`,
      runId: run?.id ?? undefined,
      warnings: warnings.length
        ? warnings
        : (input.liveEnabled ? undefined : ["sale_sync_gate_off"]),
    };
  }

  const syncEnv = readSyncEnvConfig();
  const { results, summary } = await processPerListingQuantityPatches({
    client: input.supabase,
    items: patchItems,
    preview: false,
    syncEnv,
    now,
  });

  if (run?.id) {
    for (const r of results) {
      const cand = candidates.find((c) => String(c.amazon_listing_id) === String(r.amazonListingId));
      await logInventorySyncResult(input.supabase, {
        runId: run.id,
        variantId: cand?.variant_id ?? input.variantId,
        productId: cand?.product_id ?? input.productId,
        amazonListingId: r.amazonListingId,
        sellerSku: cand?.amazon_seller_sku ?? null,
        previousQty: cand?.amazon_current_qty ?? null,
        targetQty,
        status: r.status === "success" ? "success" : r.status === "skipped" ? "skipped" : "failed",
        action: loaded.action === "inactive_can_update" ? "inactive_qty_align" : "update_qty",
        errorMessage: r.error ?? null,
        responseRef: r.responseRef ?? null,
      });
    }
    await finalizeInventorySyncRun(input.supabase, run.id, summary, now);
  }

  if (summary.succeeded > 0) {
    return {
      channel: "amazon",
      path,
      status: "success",
      message: `Amazon qty pushed to ${targetQty}.`,
      runId: run?.id ?? undefined,
      warnings: warnings.length ? warnings : undefined,
    };
  }

  return {
    channel: "amazon",
    path,
    status: "failed",
    message: "Amazon sale sync push failed.",
    runId: run?.id ?? undefined,
    errors: results.map((r) => r.error).filter(Boolean) as string[],
    warnings: ["sale_sync_push_failed"],
  };
}
