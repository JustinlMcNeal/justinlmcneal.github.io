/**
 * Parcel receive page constants and pure helpers (brain/31-parcel-automation phase 4).
 * Pure: no DOM, no network. Mirrors _shared/brainParcelEta.ts / brainParcelReceive.ts rules.
 */

export const PULSE_FN = "brain-ebay-pulse";
export const TRACKING_SAVE_MODE = "parcel_tracking_save";
export const RECEIPT_SAVE_MODE = "parcel_receipt_save";
export const TRACKING_STATUSES = ["label_created", "in_transit", "delivered", "exception", "unknown"];
export const STATUS_LABELS = {
  label_created: "Label created",
  in_transit: "In transit",
  delivered: "Delivered",
  exception: "Exception",
  unknown: "Unknown",
};
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const IMPORT_COLUMNS = "id, parcel_id, status, approved_at, voided_at, inventory_received_at, actual_charged_weight_grams, xls_charged_weight_grams";
export const ITEM_COLUMNS = "id, row_number, source_item_name, quantity";
export const TRACKING_COLUMNS = "parcel_import_id, tracking_number, shipper, status, shipped_at, arrived_at, note, updated_at";
export const RECEIPT_COLUMNS = "id, parcel_import_id, receipt_day, counts, expected_units, counted_units, shortfall_units, damage_note, actual_weight_grams, charged_grams, weight_delta_grams, created_at";
export const MAX_IMPORTS = 25;

/** Plain words for pulse refusal codes. */
export const PULSE_ERRORS = {
  invalid_input: "Some fields are not valid.",
  import_not_found: "That parcel import was not found.",
  import_voided: "That parcel import is voided.",
  admin_required: "Admins only.",
  tracking_save_failed: "Tracking could not be saved.",
  receipt_save_failed: "Checklist could not be saved.",
  import_read_failed: "Could not read the parcel import.",
  items_read_failed: "Could not read the parcel items.",
  internal_error: "Unexpected error. Nothing else was changed.",
  unauthorized: "Sign in as an admin first.",
  forbidden: "Admins only.",
};

export function pulseMessage(res, fallback) {
  const code = res && typeof res.error === "string" ? res.error : "";
  const plain = PULSE_ERRORS[code] || "";
  const errs = res && Array.isArray(res.errors) && res.errors.length ? " (" + res.errors.join("; ") + ")" : "";
  return (plain || fallback || "Save failed.") + errs;
}

/** COALESCE(actual_charged_weight_grams, xls_charged_weight_grams). */
export function chargedGrams(imp) {
  for (const k of ["actual_charged_weight_grams", "xls_charged_weight_grams"]) {
    const v = imp ? imp[k] : null;
    if (v === null || v === undefined || v === "") continue;
    const n = Number(v);
    if (Number.isFinite(n) && n >= 0) return n;
  }
  return null;
}

/** datetime-local value -> ISO, or null. */
export function localToIso(v) {
  if (!v) return null;
  const ms = Date.parse(v);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

/** ISO -> datetime-local value in the browser zone. */
export function isoToLocal(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "";
  const p = (n) => String(n).padStart(2, "0");
  return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + "T" + p(d.getHours()) + ":" + p(d.getMinutes());
}

export function buildTrackingBody(importId, f) {
  return {
    mode: TRACKING_SAVE_MODE,
    parcel_import_id: String(importId),
    tracking_number: f.trackingNumber ? String(f.trackingNumber).trim() : null,
    shipper: f.shipper ? String(f.shipper).trim().toLowerCase() : "unknown",
    status: TRACKING_STATUSES.includes(f.status) ? f.status : "unknown",
    shipped_at: localToIso(f.shippedAt),
    arrived_at: localToIso(f.arrivedAt),
    note: f.note ? String(f.note).trim() : null,
  };
}

/** counts keyed by parcel_import_items.id (whole numbers >= 0; blanks skipped). */
export function buildReceiptBody(importId, counts, actualWeight, damageNote) {
  const clean = {};
  for (const [id, v] of Object.entries(counts || {})) {
    if (v === "" || v === null || v === undefined) continue;
    clean[id] = Number(v);
  }
  return {
    mode: RECEIPT_SAVE_MODE,
    parcel_import_id: String(importId),
    counts: clean,
    actual_weight_grams: actualWeight === "" || actualWeight === null || actualWeight === undefined ? null : Number(actualWeight),
    damage_note: damageNote ? String(damageNote).trim() : null,
  };
}

/** Receive is enabled only when a receipt exists and the import is not received yet (mirrors canReceive). */
export function canReceive(imp, receipts) {
  if (!imp || !imp.id || imp.inventory_received_at || imp.voided_at || imp.status !== "approved") return false;
  return (receipts || []).some((r) => String(r && r.parcel_import_id) === String(imp.id));
}

export function fmtWhen(iso) {
  return iso ? new Date(iso).toLocaleString("en-US", { timeZone: "America/New_York" }) + " ET" : "";
}

export function fmtGrams(n) {
  return n === null || n === undefined || n === "" ? "?" : Number(n).toFixed(0) + " g";
}