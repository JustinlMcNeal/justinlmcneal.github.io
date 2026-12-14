/**
 * Parcel receive page data access (brain/31-parcel-automation phase 4).
 * Reads use admin RLS. Saves go through brain-ebay-pulse modes parcel_tracking_save / parcel_receipt_save.
 * Receive uses the existing receive_parcel_import_inventory wrapper, only from a person's tap.
 */

import { getSb } from "/js/admin/brain/client.js";
import { receiveParcelImportInventory } from "/js/admin/parcelImports/api/inventoryReceiveApi.js";
import {
  IMPORT_COLUMNS, ITEM_COLUMNS, MAX_IMPORTS, PULSE_FN, RECEIPT_COLUMNS, TRACKING_COLUMNS, pulseMessage,
} from "../state/constants.js";

/** Approved, not voided, not received imports (newest first). */
export async function loadOpenImports() {
  const { data, error } = await getSb().from("parcel_imports").select(IMPORT_COLUMNS)
    .eq("status", "approved").is("voided_at", null).is("inventory_received_at", null)
    .order("approved_at", { ascending: false }).limit(MAX_IMPORTS);
  if (error) throw new Error(error.message || "Could not load parcel imports");
  return data || [];
}

/** One import with items, tracking (may be null) and receipts. Missing plan 31 tables => empty, flagged. */
export async function loadImportDetail(importId) {
  const sb = getSb();
  const [imp, items, tracking, receipts] = await Promise.all([
    sb.from("parcel_imports").select(IMPORT_COLUMNS).eq("id", importId).maybeSingle(),
    sb.from("parcel_import_items").select(ITEM_COLUMNS).eq("parcel_import_id", importId).order("row_number", { ascending: true }),
    sb.from("brain_parcel_tracking").select(TRACKING_COLUMNS).eq("parcel_import_id", importId).maybeSingle(),
    sb.from("brain_parcel_receipts").select(RECEIPT_COLUMNS).eq("parcel_import_id", importId).order("created_at", { ascending: false }).limit(10),
  ]);
  if (imp.error) throw new Error(imp.error.message || "Could not load the import");
  if (items.error) throw new Error(items.error.message || "Could not load items");
  return {
    imp: imp.data || null,
    items: items.data || [],
    tracking: tracking.error ? null : tracking.data || null,
    receipts: receipts.error ? [] : receipts.data || [],
    trackingError: tracking.error ? tracking.error.message || "tracking unavailable" : null,
    receiptsError: receipts.error ? receipts.error.message || "receipts unavailable" : null,
  };
}

/** POST to brain-ebay-pulse. Returns { ok, data, message }. Never retries. */
export async function invokePulse(body) {
  try {
    const { data, error } = await getSb().functions.invoke(PULSE_FN, { body });
    if (!error) {
      const res = data && typeof data === "object" ? data : null;
      const ok = Boolean(res && res.ok === true);
      return { ok, data: res, message: ok ? "Saved." : pulseMessage(res) };
    }
    let res = null;
    const ctx = error.context;
    if (ctx && typeof ctx.json === "function") {
      res = await ctx.json().catch(() => null);
      if (!res && ctx.status === 401) res = { ok: false, error: "unauthorized" };
      if (!res && ctx.status === 403) res = { ok: false, error: "forbidden" };
    }
    return { ok: false, data: res, message: pulseMessage(res, error.message) };
  } catch (err) {
    console.debug("[parcel-receive] pulse unavailable:", err);
    return { ok: false, data: null, message: "Brain pulse is unavailable right now." };
  }
}

/** A person's tap only. Existing admin RPC; stable idempotency key per import. */
export async function receiveImport(importId) {
  return receiveParcelImportInventory(importId, { idempotencyKey: "parcel_receive_page:" + importId });
}