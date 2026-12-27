/** Incoming parcels tab — admin RLS reads/writes. Tracking mirror uses plan 31 pulse mode. */

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "/js/config/env.js";

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const PARCEL_SELECT =
  "id, name, ordered_at, status, tracking_number, shipper, shipped_at, delivered_at, parcel_import_id, eta_date, notes, created_at, updated_at";
const LINE_SELECT =
  "id, title, product_id, variant_label, qty, unit_price_cny, unit_weight_g, seller_freight_cny, target_price_usd, status, incoming_parcel_id, provisional_landed_usd, actual_landed_usd, products(code, name)";

export async function fetchIncomingParcels() {
  const { data, error } = await supabase.from("brain_incoming_parcels").select(PARCEL_SELECT).order("ordered_at", { ascending: false });
  if (error) throw new Error(error.message || "Load incoming parcels failed");
  return data || [];
}

export async function fetchIncomingLines(parcelId) {
  const { data, error } = await supabase.from("parcel_plan_items").select(LINE_SELECT).eq("incoming_parcel_id", parcelId).eq("status", "ordered");
  if (error) throw new Error(error.message || "Load incoming lines failed");
  return data || [];
}

export async function updateIncomingParcel(id, patch) {
  const { error } = await supabase.from("brain_incoming_parcels").update(patch).eq("id", id);
  if (error) throw new Error(error.message || "Update incoming parcel failed");
}

export async function fetchApprovedImports() {
  const { data, error } = await supabase
    .from("parcel_imports")
    .select("id, parcel_id, status, approved_at, inventory_received_at")
    .eq("status", "approved")
    .is("voided_at", null)
    .order("approved_at", { ascending: false })
    .limit(30);
  if (error) throw new Error(error.message || "Load imports failed");
  return data || [];
}

export async function fetchImportMappings(importId) {
  const { data, error } = await supabase.from("parcel_import_item_mappings").select("product_id").eq("parcel_import_id", importId);
  if (error) throw new Error(error.message || "Load import mappings failed");
  return data || [];
}

export async function fetchFinalCpiLines(importId) {
  const [{ data: allocs, error: aErr }, { data: maps, error: mErr }] = await Promise.all([
    supabase
      .from("parcel_import_cost_allocations")
      .select("parcel_import_item_id, landed_cpi_usd")
      .eq("parcel_import_id", importId)
      .eq("allocation_run_type", "final"),
    supabase.from("parcel_import_item_mappings").select("parcel_import_item_id, product_id").eq("parcel_import_id", importId),
  ]);
  if (aErr) throw new Error(aErr.message || "Load CPI lines failed");
  if (mErr) throw new Error(mErr.message || "Load import mappings failed");
  const byItem = new Map((maps || []).map((m) => [m.parcel_import_item_id, m.product_id]));
  return (allocs || []).map((r) => ({
    landed_cpi_usd: r.landed_cpi_usd,
    product_id: byItem.get(r.parcel_import_item_id) ?? null,
  }));
}

export async function savePlanActuals(rows) {
  for (const row of rows) {
    if (!row.id || row.actual_landed_usd == null) continue;
    const { error } = await supabase.from("parcel_plan_items").update({ actual_landed_usd: row.actual_landed_usd }).eq("id", row.id);
    if (error) throw new Error(error.message || "Save actual landed failed");
  }
}

export async function mirrorTrackingToPlan31(parcel) {
  if (!parcel?.parcel_import_id) return { ok: false, message: "Link an import first." };
  const statusMap = { ordered: "unknown", at_warehouse: "unknown", shipped: "in_transit", delivered: "delivered", received: "delivered", cancelled: "unknown" };
  const { data, error } = await supabase.functions.invoke("brain-ebay-pulse", {
    body: {
      mode: "parcel_tracking_save",
      parcel_import_id: parcel.parcel_import_id,
      tracking_number: parcel.tracking_number || null,
      shipper: parcel.shipper || "unknown",
      status: statusMap[parcel.status] || "unknown",
      shipped_at: parcel.shipped_at || null,
      arrived_at: parcel.delivered_at || null,
    },
  });
  if (error) throw new Error(error.message || "Mirror tracking failed");
  return data;
}

export async function fetchImportReceivedAt(importId) {
  const { data, error } = await supabase.from("parcel_imports").select("inventory_received_at").eq("id", importId).maybeSingle();
  if (error) throw new Error(error.message || "Load receive stamp failed");
  return data?.inventory_received_at || null;
}
