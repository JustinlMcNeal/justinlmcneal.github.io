/** Supabase client for the Parcel Planner (next-parcel wishlist + restock suggestions). */

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "/js/config/env.js";

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const PLAN_SELECT =
  "id, title, product_id, variant_label, supplier_url, unit_price_cny, qty, unit_weight_g, seller_freight_cny, target_price_usd, status, notes, created_at, source, owner_edited, dismissed_until, line_kind, price_source, weight_source, brain_reason, incoming_parcel_id, ordered_at, provisional_landed_usd, actual_landed_usd, products(code, name, supplier_url, catalog_image_url, primary_image_url, product_variants(title, option_value, is_active, sort_order))";

/** @param {{ includeOrdered?: boolean }} [opts] */
export async function fetchPlanItems({ includeOrdered = false } = {}) {
  const statuses = includeOrdered ? ["planned", "ordered"] : ["planned"];
  const { data, error } = await supabase
    .from("parcel_plan_items")
    .select(PLAN_SELECT)
    .in("status", statuses)
    .order("created_at", { ascending: true });
  if (error && /source|owner_edited|column/i.test(error.message || "")) {
    const fallback = await supabase
      .from("parcel_plan_items")
      .select("id, title, product_id, variant_label, supplier_url, unit_price_cny, qty, unit_weight_g, seller_freight_cny, target_price_usd, status, notes, created_at, products(code, catalog_image_url, primary_image_url, product_variants(title, option_value, is_active, sort_order))")
      .in("status", statuses)
      .order("created_at", { ascending: true });
    if (fallback.error) throw new Error(fallback.error.message || "Load plan failed");
    return fallback.data || [];
  }
  if (error) throw new Error(error.message || "Load plan failed");
  return data || [];
}

/** @param {object} row */
export async function insertPlanItem(row) {
  const { data, error } = await supabase
    .from("parcel_plan_items")
    .insert(row)
    .select(PLAN_SELECT)
    .single();
  if (error) throw new Error(error.message || "Add item failed");
  return data;
}

/** @param {string} id @param {object} patch */
export async function updatePlanItem(id, patch) {
  const { error } = await supabase.from("parcel_plan_items").update(patch).eq("id", id);
  if (error) throw new Error(error.message || "Update failed");
}

/** @param {string} id */
export async function deletePlanItem(id) {
  const { error } = await supabase.from("parcel_plan_items").delete().eq("id", id);
  if (error) throw new Error(error.message || "Delete failed");
}

/** @param {string[]} ids */
export async function markPlanItemsOrdered(ids, extra = {}) {
  if (!ids.length) return;
  const { error } = await supabase
    .from("parcel_plan_items")
    .update({ status: "ordered", ordered_at: extra.ordered_at ?? new Date().toISOString(), incoming_parcel_id: extra.incoming_parcel_id ?? null, provisional_landed_usd: extra.provisional_landed_usd ?? null })
    .in("id", ids);
  if (error) throw new Error(error.message || "Mark ordered failed");
}

export async function markPlanItemsOrderedWithCost(rows) {
  for (const row of rows) {
    const { error } = await supabase
      .from("parcel_plan_items")
      .update({
        status: "ordered",
        ordered_at: row.ordered_at,
        incoming_parcel_id: row.incoming_parcel_id,
        provisional_landed_usd: row.provisional_landed_usd,
      })
      .eq("id", row.id);
    if (error) throw new Error(error.message || "Mark ordered failed");
  }
}

export async function fetchRestockSuggestions() {
  const { data, error } = await supabase.rpc("parcel_planner_restock_suggestions", {
    p_window_days: 90,
    p_cover_days: 60,
  });
  if (error) throw new Error(error.message || "Restock suggestions failed");
  return data || [];
}

/** Past parcels used to fit the shipping cost model. */
export async function fetchShippingHistory() {
  const { data, error } = await supabase
    .from("parcel_imports")
    .select(
      "parcel_id, imported_at, xls_parcel_weight_grams, actual_parcel_weight_grams, xls_charged_weight_grams, actual_charged_weight_grams, xls_shipment_fee_cny, actual_shipment_fee_cny, xls_service_fee_cny, actual_service_fee_cny, effective_fx_rate, xls_total_item_fee_cny",
    )
    .is("voided_at", null)
    .order("imported_at", { ascending: true });
  if (error) throw new Error(error.message || "Shipping history failed");
  return data || [];
}

/** @param {string} query */
export async function searchProductsForPlan(query) {
  const q = query.trim().replace(/[,()%*\\]/g, " ").trim();
  if (!q) return [];
  const { data, error } = await supabase
    .from("products")
    .select("id, code, name, supplier_url, weight_g, price, ebay_price_cents")
    .or(`code.ilike.%${q}%,name.ilike.%${q}%`)
    .order("code")
    .limit(8);
  if (error) throw new Error(error.message || "Product search failed");
  return data || [];
}

/**
 * Most recent Baestao line for a product (unit price + per-unit inbound weight).
 * @param {string} productId
 * @returns {Promise<{ unitPriceCny: number, unitWeightG: number|null } | null>}
 */
export async function fetchLastPurchase(productId) {
  const { data, error } = await supabase
    .from("parcel_import_item_mappings")
    .select("parcel_import_items(unit_price_cny, item_weight_grams, quantity, created_at)")
    .eq("product_id", productId)
    .limit(50);
  if (error) throw new Error(error.message || "Last purchase lookup failed");
  const rows = (data || [])
    .map((r) => r.parcel_import_items)
    .filter(Boolean)
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  const last = rows[0];
  if (!last) return null;
  const qty = Number(last.quantity) || 0;
  const weight = Number(last.item_weight_grams) || 0;
  return {
    unitPriceCny: Number(last.unit_price_cny) || 0,
    unitWeightG: qty > 0 && weight > 0 ? Math.round((weight / qty) * 10) / 10 : null,
  };
}

/**
 * Latest KK Brain restock parcel proposal (bell theme "restock", plan brain/13 phase 8).
 * Read-only: admin SELECT on brain_notifications. Brain never orders.
 * @returns {Promise<object | null>}
 */
export async function fetchLatestRestockProposal() {
  const { data, error } = await supabase
    .from("brain_notifications")
    .select("id, theme, severity, title, detail, propose, payload, created_for_date, created_at, dismissed_at, acted_at")
    .eq("theme", "restock")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message || "Load Brain restock proposal failed");
  return data || null;
}

/**
 * Brain's low-cover candidates (same RPC + 45-day cover the restock proposal uses).
 * @returns {Promise<object[]>}
 */
export async function fetchBrainRestockCover() {
  const v2 = await supabase.rpc("brain_restock_cover_v2", { p_cover_days: 45 });
  if (!v2.error) return v2.data || [];
  const { data, error } = await supabase.rpc("brain_restock_cover", { p_cover_days: 45 });
  if (error) throw new Error(error.message || "Load Brain restock candidates failed");
  return data || [];
}

export async function fetchDraftConfig() {
  const { data, error } = await supabase
    .from("brain_parcel_draft_config")
    .select("auto_draft_enabled, dismiss_snooze_days, quote_max_age_days, warehouse_days_default")
    .eq("id", 1)
    .maybeSingle();
  if (error) throw new Error(error.message || "Load draft config failed");
  return data || { auto_draft_enabled: false, dismiss_snooze_days: 14, quote_max_age_days: 180, warehouse_days_default: 7 };
}

export async function insertProductQuote(row) {
  const { data, error } = await supabase
    .from("brain_product_quotes")
    .insert(row)
    .select("id, product_id, unit_price_cny, seller_freight_cny, weight_g, created_at")
    .single();
  if (error) throw new Error(error.message || "Save quote failed");
  return data;
}

export async function fetchLatestQuote(productId) {
  const { data, error } = await supabase
    .from("brain_product_quotes")
    .select("id, product_id, unit_price_cny, seller_freight_cny, weight_g, created_at")
    .eq("product_id", productId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message || "Read quote failed");
  return data || null;
}

export async function dismissCrewPlanItem(id, dismissedUntil) {
  const { error } = await supabase
    .from("parcel_plan_items")
    .update({ status: "removed", dismissed_until: dismissedUntil })
    .eq("id", id)
    .eq("source", "brain");
  if (error) throw new Error(error.message || "Remove crew row failed");
}

export async function createIncomingParcel(name) {
  const { data, error } = await supabase
    .from("brain_incoming_parcels")
    .insert({ name, status: "ordered", ordered_at: new Date().toISOString() })
    .select("id, name, status, ordered_at")
    .single();
  if (error) throw new Error(error.message || "Create incoming parcel failed");
  return data;
}

export async function fetchOpenIncomingParcels() {
  const { data, error } = await supabase
    .from("brain_incoming_parcels")
    .select("id, name, status, ordered_at")
    .in("status", ["ordered", "at_warehouse", "shipped", "delivered"])
    .order("ordered_at", { ascending: false });
  if (error) throw new Error(error.message || "Load incoming parcels failed");
  return data || [];
}

export async function invokeParcelDraft({ dryRun = false } = {}) {
  const { data, error } = await supabase.functions.invoke("brain-ebay-pulse", {
    body: { mode: "parcel_draft", dry_run: dryRun },
  });
  if (error) throw new Error(error.message || "Refresh draft failed");
  return data;
}

export async function fetchProductSupplier(productId) {
  const { data, error } = await supabase.from("products").select("id, supplier_url").eq("id", productId).maybeSingle();
  if (error) throw new Error(error.message || "Load supplier failed");
  return data?.supplier_url || null;
}
