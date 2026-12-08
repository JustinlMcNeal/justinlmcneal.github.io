// Phase 10AC — Live virtual bundle channel qty helpers (parent fan-out).

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

export type LiveVirtualBundleParent = {
  bundleVariantId: string;
  productId: string | null;
  sku: string | null;
  virtualBundleAvailable: number;
};

/** Live virtual parents that consume this component variant. */
export async function listLiveVirtualBundleParentsForComponent(
  client: SupabaseClient,
  componentVariantId: string,
): Promise<LiveVirtualBundleParent[]> {
  const id = String(componentVariantId || "").trim();
  if (!id) return [];

  const { data, error } = await client.rpc("list_live_virtual_bundle_parents_for_component", {
    p_component_variant_id: id,
  });

  if (error) {
    console.warn(
      `[virtual-bundle-channel] parent lookup failed for ${id}:`,
      error.message,
    );
    return [];
  }

  return (data || []).map((row: Record<string, unknown>) => ({
    bundleVariantId: String(row.bundle_variant_id),
    productId: row.product_id ? String(row.product_id) : null,
    sku: row.sku != null ? String(row.sku) : null,
    virtualBundleAvailable: Math.max(
      0,
      Math.trunc(Number(row.virtual_bundle_available ?? 0)),
    ),
  })).filter((p: LiveVirtualBundleParent) => Boolean(p.bundleVariantId));
}

/** Channel qty for a variant (virtual capacity when live virtual parent). */
export async function getVirtualBundleChannelQty(
  client: SupabaseClient,
  bundleVariantId: string,
): Promise<number | null> {
  const id = String(bundleVariantId || "").trim();
  if (!id) return null;

  const { data, error } = await client.rpc("get_channel_sync_available_qty", {
    p_variant_id: id,
  });

  if (error) {
    console.warn(
      `[virtual-bundle-channel] qty lookup failed for ${id}:`,
      error.message,
    );
    return null;
  }

  const qty = Number(data);
  if (!Number.isFinite(qty)) return null;
  return Math.max(0, Math.trunc(qty));
}
