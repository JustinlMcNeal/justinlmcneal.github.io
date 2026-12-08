/**
 * Fan-out channel sync to live virtual bundle parents (Phase 10AC).
 */

import { listLiveVirtualBundleParentsForComponent } from "../api/virtualBundleParentApi.js";
import { runChannelSyncForVariant } from "./channelSyncForVariant.js";

const PARENT_SYNC_DELAY_MS = 350;

/**
 * @typedef {Object} VirtualParentSyncResult
 * @property {string} bundleVariantId
 * @property {string|null} sku
 * @property {number} virtualBundleAvailable
 * @property {import('./channelSyncForVariant.js').ChannelSyncForVariantResult|null} sync
 * @property {string|null} error
 */

/**
 * After a component stock change, sync each live virtual parent with virtual qty.
 *
 * @param {Object} params
 * @param {string} params.componentVariantId
 * @param {Record<string, string>|null} [params.syncContext]
 * @param {boolean} [params.dryRunPreview] when true, still runs candidate path (edge dry-run via context)
 * @returns {Promise<{ parents: VirtualParentSyncResult[], messages: string[] }>}
 */
export async function syncLiveVirtualBundleParentsForComponent({
  componentVariantId,
  syncContext = null,
}) {
  const id = String(componentVariantId || "").trim();
  const messages = [];
  /** @type {VirtualParentSyncResult[]} */
  const parents = [];

  if (!id) return { parents, messages };

  let list = [];
  try {
    list = await listLiveVirtualBundleParentsForComponent(id);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    messages.push(`Virtual bundle parent lookup failed: ${msg}`);
    return { parents, messages };
  }

  for (let i = 0; i < list.length; i++) {
    const parent = list[i];
    const label = parent.sku || parent.bundleVariantId;
    const note = `also syncing virtual bundle parent ${label} → ${parent.virtualBundleAvailable}`;
    messages.push(note);

    const parentContext = syncContext
      ? {
          ...syncContext,
          trigger_source: String(syncContext.trigger_source || "adjust") + ":virtual_bundle_parent",
          trigger_reference_type: "virtual_bundle_parent",
          trigger_reference_id: parent.bundleVariantId,
        }
      : {
          trigger_source: "virtual_bundle_parent",
          trigger_reference_type: "virtual_bundle_parent",
          trigger_reference_id: parent.bundleVariantId,
        };

    try {
      // Do not pass stockAfter — parent on-hand is 0; candidate uses virtual_bundle_available.
      const sync = await runChannelSyncForVariant({
        variantId: parent.bundleVariantId,
        stockAfter: null,
        productCodeHint: parent.sku || "",
        syncContext: parentContext,
        skipVirtualParentFanout: true,
      });
      parents.push({
        bundleVariantId: parent.bundleVariantId,
        sku: parent.sku,
        virtualBundleAvailable: parent.virtualBundleAvailable,
        sync,
        error: null,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      parents.push({
        bundleVariantId: parent.bundleVariantId,
        sku: parent.sku,
        virtualBundleAvailable: parent.virtualBundleAvailable,
        sync: null,
        error: msg,
      });
      messages.push(`Virtual bundle parent ${label} sync failed: ${msg}`);
    }

    if (i < list.length - 1) {
      await new Promise((r) => setTimeout(r, PARENT_SYNC_DELAY_MS));
    }
  }

  return { parents, messages };
}
