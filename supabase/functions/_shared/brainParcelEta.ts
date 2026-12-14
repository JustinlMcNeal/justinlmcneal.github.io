// KK Brain parcel automation -- pure door-time (ETA) and late rules (brain/31-parcel-automation phase 3).
// Pure: no Deno, no URL imports, no node: imports, no DB client, no carrier API, no Baestao.
// The caller (brain-ebay-pulse mode parcel_inbound, phase 4) reads rows and passes them in.
// Mirrors the SQL views in 20270218b_brain_parcel_views.sql:
//   door days = median door days for the shipper when it has >= 3 delivered rows, else 7.
//   late      = status label_created | in_transit, not received, now past expected_door_at.
// A read error means "not late" (zero bells). This module never writes anything.

export const BASELINE_DOOR_DAYS = 7;
export const MIN_DELIVERED_FOR_MEDIAN = 3;
export const PARCEL_LATE_THEME = "parcel_late";
export const PARCEL_TRACKING_STATUSES = ["label_created", "in_transit", "delivered", "exception", "unknown"] as const;
export const PARCEL_LATE_STATUSES = ["label_created", "in_transit"] as const;
export const EASTERN_TZ = "America/New_York";

export type ParcelTrackingStatus = typeof PARCEL_TRACKING_STATUSES[number];
export type DoorBasis = "shipper_median" | "baseline_7d";

const DAY_MS = 86400000;

export interface TrackingRow {
  parcel_import_id?: string | null;
  parcel_id?: string | null;
  tracking_number?: string | null;
  shipper?: string | null;
  status?: string | null;
  shipped_at?: string | null;
  arrived_at?: string | null;
  inventory_received_at?: string | null;
}

export interface DoorTime {
  doorDays: number;
  basis: DoorBasis;
  deliveredCount: number;
}

export interface LateParcel {
  parcel_import_id: string;
  parcel_id: string | null;
  tracking_number: string | null;
  shipper: string;
  status: ParcelTrackingStatus;
  shipped_at: string;
  expected_door_at: string;
  door_days: number;
  door_basis: DoorBasis;
  days_late: number;
  bell_dedupe_key: string;
}

export interface LateScanInput {
  /** Open tracking rows to judge. */
  rows?: TrackingRow[] | null;
  /** Tracking history used for shipper medians (may be the same rows). */
  history?: TrackingRow[] | null;
  /** Any read error: the scan returns zero late parcels. */
  error?: unknown;
  now: Date | string | number;
}

export interface LateScanResult {
  ok: boolean;
  late: LateParcel[];
  error: string | null;
}

function toMs(v: Date | string | number | null | undefined): number | null {
  if (v === null || v === undefined || v === "") return null;
  const ms = v instanceof Date ? v.getTime() : typeof v === "number" ? v : Date.parse(v);
  return Number.isFinite(ms) ? ms : null;
}

function round(n: number, places: number): number {
  const f = 10 ** places;
  return Math.round(n * f) / f;
}

export function normalizeShipper(s: string | null | undefined): string {
  const v = String(s ?? "").trim().toLowerCase();
  return v === "" ? "unknown" : v;
}

export function normalizeStatus(s: string | null | undefined): ParcelTrackingStatus {
  const v = String(s ?? "").trim().toLowerCase();
  return (PARCEL_TRACKING_STATUSES as readonly string[]).includes(v) ? v as ParcelTrackingStatus : "unknown";
}

/** Eastern calendar day YYYY-MM-DD for dedupe keys. */
export function easternDay(now: Date | string | number): string {
  const ms = toMs(now);
  if (ms === null) throw new Error("easternDay: invalid date");
  return new Intl.DateTimeFormat("en-CA", { timeZone: EASTERN_TZ, year: "numeric", month: "2-digit", day: "2-digit" })
    .format(new Date(ms));
}

/** Door days for one delivered row, or null if dates are missing or reversed. */
export function rowDoorDays(r: TrackingRow): number | null {
  if (normalizeStatus(r.status) !== "delivered") return null;
  const s = toMs(r.shipped_at), a = toMs(r.arrived_at);
  if (s === null || a === null || a < s) return null;
  return (a - s) / DAY_MS;
}

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const v = [...values].sort((x, y) => x - y);
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

/** Shipper median when it has >= 3 delivered rows, else the 7-day baseline. */
export function doorTimeFor(shipper: string | null | undefined, history: TrackingRow[] | null | undefined): DoorTime {
  const sh = normalizeShipper(shipper);
  const days: number[] = [];
  for (const r of history ?? []) {
    if (normalizeShipper(r.shipper) !== sh) continue;
    const d = rowDoorDays(r);
    if (d !== null) days.push(d);
  }
  const med = median(days);
  if (days.length >= MIN_DELIVERED_FOR_MEDIAN && med !== null) {
    return { doorDays: round(med, 2), basis: "shipper_median", deliveredCount: days.length };
  }
  return { doorDays: BASELINE_DOOR_DAYS, basis: "baseline_7d", deliveredCount: days.length };
}

export function expectedDoorAt(shippedAt: string | null | undefined, doorDays: number): string | null {
  const s = toMs(shippedAt);
  if (s === null || !Number.isFinite(doorDays)) return null;
  return new Date(s + doorDays * DAY_MS).toISOString();
}

export function lateBellDedupeKey(parcelImportId: string, now: Date | string | number): string {
  return "parcel-late:" + parcelImportId + ":" + easternDay(now);
}

export function inboundFailDedupeKey(now: Date | string | number): string {
  return "parcel-inbound-fail:" + easternDay(now);
}

/** True only when status is label_created/in_transit, not received, and now is past expected door time. */
export function isLate(r: TrackingRow, door: DoorTime, now: Date | string | number): boolean {
  const st = normalizeStatus(r.status);
  if (!(PARCEL_LATE_STATUSES as readonly string[]).includes(st)) return false;
  if (r.inventory_received_at) return false;
  const exp = toMs(expectedDoorAt(r.shipped_at, door.doorDays));
  const n = toMs(now);
  if (exp === null || n === null) return false;
  return n > exp;
}

/** Late scan. Any error (or missing rows) returns zero late parcels. One entry per import. */
export function scanLate(input: LateScanInput): LateScanResult {
  if (input.error) {
    const msg = input.error instanceof Error ? input.error.message : String((input.error as { message?: unknown })?.message ?? input.error);
    return { ok: false, late: [], error: msg };
  }
  const n = toMs(input.now);
  if (n === null) return { ok: false, late: [], error: "invalid now" };
  if (!Array.isArray(input.rows)) return { ok: true, late: [], error: null };
  const history = input.history ?? input.rows;
  const seen = new Set<string>();
  const late: LateParcel[] = [];
  for (const r of input.rows) {
    const id = String(r.parcel_import_id ?? "").trim();
    if (!id || seen.has(id)) continue;
    const door = doorTimeFor(r.shipper, history);
    if (!isLate(r, door, n)) continue;
    const exp = expectedDoorAt(r.shipped_at, door.doorDays) as string;
    seen.add(id);
    late.push({
      parcel_import_id: id,
      parcel_id: r.parcel_id ?? null,
      tracking_number: r.tracking_number ?? null,
      shipper: normalizeShipper(r.shipper),
      status: normalizeStatus(r.status),
      shipped_at: new Date(toMs(r.shipped_at) as number).toISOString(),
      expected_door_at: exp,
      door_days: door.doorDays,
      door_basis: door.basis,
      days_late: round((n - (toMs(exp) as number)) / DAY_MS, 1),
      bell_dedupe_key: lateBellDedupeKey(id, n),
    });
  }
  return { ok: true, late, error: null };
}
