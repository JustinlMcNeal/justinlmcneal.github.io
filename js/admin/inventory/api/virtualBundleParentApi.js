/**
 * Live virtual bundle parent lookup for channel fan-out (Phase 10AC).
 */

import { getSupabaseClient } from "/js/shared/supabaseClient.js";
import { requireAuthenticatedSession } from "./inventoryApi.js";

/**
 * @typedef {Object} LiveVirtualBundleParent
 * @property {string} bundleVariantId
 * @property {string|null} productId
 * @property {string|null} sku
 * @property {number} virtualBundleAvailable
 */

/**
 * @param {string} componentVariantId
 * @returns {Promise<LiveVirtualBundleParent[]>}
 */
export async function listLiveVirtualBundleParentsForComponent(componentVariantId) {
  const id = String(componentVariantId || "").trim();
  if (!id) return [];

  await requireAuthenticatedSession();
  const { data, error } = await getSupabaseClient().rpc(
    "list_live_virtual_bundle_parents_for_component",
    { p_component_variant_id: id },
  );

  if (error) throw new Error(error.message || "Failed to list virtual bundle parents");

  return (data || [])
    .map((row) => ({
      bundleVariantId: String(row.bundle_variant_id || ""),
      productId: row.product_id ? String(row.product_id) : null,
      sku: row.sku != null ? String(row.sku) : null,
      virtualBundleAvailable: Math.max(0, Math.trunc(Number(row.virtual_bundle_available ?? 0))),
    }))
    .filter((p) => Boolean(p.bundleVariantId));
}
