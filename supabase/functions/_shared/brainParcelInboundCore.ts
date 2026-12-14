// KK Brain parcel automation -- pure rules for the brain-ebay-pulse parcel modes (brain/31-parcel-automation phase 4).
// Pure: imports only the phase 3 pure modules. No Deno, no URL imports, no node: imports, no DB client.
// The DB runner (brainParcelInbound.ts) reads rows, calls these, and writes.
//   parcel_inbound        late scan + receive-gap scan; theme parcel_late, one bell per parcel per Eastern day.
//                         Receive gap is counted only: theme parcel_not_received stays plan 30's.
//   parcel_tracking_save  validates one brain_parcel_tracking row (upsert by parcel_import_id).
//   parcel_receipt_save   builds one brain_parcel_receipts row via buildReceipt (never changes stock).
// Bells link to the phone page through payload.url (adminNav honors same-site payload.url).

import {
  easternDay,
  EASTERN_TZ,
  inboundFailDedupeKey,
  normalizeShipper,
  PARCEL_LATE_STATUSES,
  PARCEL_LATE_THEME,
  PARCEL_TRACKING_STATUSES,
  type LateParcel,
  type ParcelTrackingStatus,
  type TrackingRow,
} from "./brainParcelEta.ts";

export const PARCEL_INBOUND_MODE = "parcel_inbound";
export const PARCEL_TRACKING_SAVE_MODE = "parcel_tracking_save";
export const PARCEL_RECEIPT_SAVE_MODE = "parcel_receipt_save";
export const PARCEL_MODES = [PARCEL_INBOUND_MODE, PARCEL_TRACKING_SAVE_MODE, PARCEL_RECEIPT_SAVE_MODE] as const;
export type ParcelMode = typeof PARCEL_MODES[number];

export const PARCEL_RECEIVE_PAGE = "/pages/admin/parcel-receive.html";
export const PARCEL_INBOUND_ACTOR = "parcel_inbound";
export const PARCEL_LATE_LEVER = "parcel_late";
/** Cron '30 11,12 * * *' covers 7:30 AM ET in EST and EDT; a cron run proceeds only when the Eastern hour is 7. */
export const PARCEL_INBOUND_RUN_HOUR_ET = 7;
export const PARCEL_INBOUND_FAIL_ISSUE = "parcel-inbound-fail";
export const MAX_TRACKING_NUMBER = 120;
export const MAX_TRACKING_NOTE = 1000;
export const TRACKING_COLS = "parcel_import_id, tracking_number, shipper, status, shipped_at, arrived_at";
export const IMPORT_COLS = "id, parcel_id, status, voided_at, inventory_received_at";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isParcelMode(v: unknown): v is ParcelMode {
  return typeof v === "string" && (PARCEL_MODES as readonly string[]).includes(v);
}

export function isUuid(v: unknown): boolean {
  return typeof v === "string" && UUID_RE.test(v.trim());
}

/** Eastern wall-clock hour 0-23. */
export function easternHour(now: Date | string | number): number {
  const d = now instanceof Date ? now : new Date(now);
  const h = new Intl.DateTimeFormat("en-US", { timeZone: EASTERN_TZ, hour: "2-digit", hourCycle: "h23" }).format(d);
  return Number(h) % 24;
}

/** Cron calls run only in the 7 AM ET hour (unless force). Admin / service calls always run. */
export function shouldRunInbound(opts: { isCron: boolean; force?: boolean; now: Date | string | number }): boolean {
  if (!opts.isCron || opts.force === true) return true;
  return easternHour(opts.now) === PARCEL_INBOUND_RUN_HOUR_ET;
}

export interface ImportRow {
  id?: string | null;
  parcel_id?: string | null;
  status?: string | null;
  voided_at?: string | null;
  inventory_received_at?: string | null;
}

/** Open tracking rows (label_created / in_transit) on approved, not voided imports, with parcel id and received stamp. */
export function joinOpenTracking(tracking: TrackingRow[] | null | undefined, imports: ImportRow[] | null | undefined): TrackingRow[] {
  const byId = new Map<string, ImportRow>();
  for (const i of imports ?? []) if (i?.id) byId.set(String(i.id), i);
  const out: TrackingRow[] = [];
  for (const t of tracking ?? []) {
    const st = String(t?.status ?? "").toLowerCase();
    if (!(PARCEL_LATE_STATUSES as readonly string[]).includes(st)) continue;
    const imp = byId.get(String(t?.parcel_import_id ?? ""));
    if (!imp || imp.status !== "approved" || imp.voided_at) continue;
    out.push({ ...t, parcel_id: imp.parcel_id ?? null, inventory_received_at: imp.inventory_received_at ?? null });
  }
  return out;
}

export function receivePageUrl(parcelImportId: string): string {
  return PARCEL_RECEIVE_PAGE + "?import=" + encodeURIComponent(parcelImportId);
}

/** Decision + bell rows for one late parcel. Bell dedupe parcel-late:<import>:<eastern day>. */
export function buildLateRows(late: LateParcel, etDate: string) {
  const label = late.parcel_id || late.parcel_import_id.slice(0, 8);
  const title = "Parcel " + label + " is late";
  const body = "Shipped " + late.shipped_at.slice(0, 10) + " via " + late.shipper + ", expected by "
    + late.expected_door_at.slice(0, 10) + " (" + late.door_days + " door days, " + late.door_basis + "), now "
    + late.days_late + " days late. Check tracking and update it on the receive page.";
  const issueKey = "parcel-late:" + late.parcel_import_id;
  return {
    decision: {
      actor: PARCEL_INBOUND_ACTOR,
      lever: PARCEL_LATE_LEVER,
      usage_class: "light",
      status: "proposed",
      sku: null,
      platform: "ebay",
      dedupe_key: late.bell_dedupe_key,
      issue_key: issueKey,
      proposal: body,
      rationale: title,
      metrics_before: {
        plan: "brain/31", parcel_import_id: late.parcel_import_id, status: late.status,
        expected_door_at: late.expected_door_at, days_late: late.days_late, door_basis: late.door_basis,
      },
    },
    bell: {
      dedupe_key: late.bell_dedupe_key,
      theme: PARCEL_LATE_THEME,
      severity: "action",
      sku: null,
      title,
      detail: body,
      propose: body,
      created_for_date: etDate,
      payload: {
        item_id: issueKey,
        propose_only: true,
        apply: false,
        can_confirm: false,
        url: receivePageUrl(late.parcel_import_id),
        parcel_import_id: late.parcel_import_id,
        parcel_id: late.parcel_id,
        tracking_number: late.tracking_number,
        shipper: late.shipper,
        status: late.status,
        shipped_at: late.shipped_at,
        expected_door_at: late.expected_door_at,
        door_days: late.door_days,
        door_basis: late.door_basis,
        days_late: late.days_late,
        source: PARCEL_INBOUND_MODE,
      },
    },
  };
}

/** Health decision + bell for a failed scan. Dedupe parcel-inbound-fail:<eastern day>. */
export function buildInboundHealthRows(errors: string[], now: Date | string | number) {
  const day = easternDay(now);
  const dedupe = inboundFailDedupeKey(now);
  const errs = errors.map((e) => String(e).slice(0, 200)).slice(0, 10);
  const title = "Parcel inbound scan failed";
  const detail = ("The daily parcel late / receive-gap scan could not read its data (" + errs.join("; ") + "). No late bells were written.").slice(0, 900);
  const propose = "Check brain_parcel_tracking, v_brain_parcel_receive_gap and the brain-ebay-pulse logs; the next daily run retries.";
  return {
    day,
    decision: {
      actor: PARCEL_INBOUND_ACTOR,
      lever: "health",
      usage_class: "light",
      status: "proposed",
      platform: "ebay",
      dedupe_key: dedupe,
      issue_key: PARCEL_INBOUND_FAIL_ISSUE,
      proposal: propose,
      rationale: detail,
      metrics_before: { plan: "brain/31", errors: errs },
    },
    bell: {
      dedupe_key: dedupe,
      theme: "health",
      severity: "action",
      sku: null,
      title,
      detail,
      propose,
      created_for_date: day,
      payload: { item_id: PARCEL_INBOUND_FAIL_ISSUE, propose_only: true, plan: "brain/31", errors: errs, url: PARCEL_RECEIVE_PAGE },
    },
  };
}

export interface TrackingInput {
  parcel_import_id?: unknown;
  tracking_number?: unknown;
  shipper?: unknown;
  status?: unknown;
  shipped_at?: unknown;
  arrived_at?: unknown;
  note?: unknown;
}

export interface TrackingSaveRow {
  parcel_import_id: string;
  tracking_number: string | null;
  shipper: string;
  status: ParcelTrackingStatus;
  shipped_at: string | null;
  arrived_at: string | null;
  note: string | null;
}

function isoOrNull(v: unknown, field: string, errors: string[]): string | null {
  if (v === null || v === undefined || v === "") return null;
  const ms = Date.parse(String(v));
  if (!Number.isFinite(ms)) { errors.push("bad " + field); return null; }
  return new Date(ms).toISOString();
}

/** Validate one tracking save. Strict status list; shipper lowercased; arrived >= shipped. */
export function validateTrackingInput(input: TrackingInput | null | undefined): { ok: boolean; errors: string[]; row: TrackingSaveRow | null } {
  const errors: string[] = [];
  const id = typeof input?.parcel_import_id === "string" ? input.parcel_import_id.trim() : "";
  if (!isUuid(id)) errors.push("parcel_import_id must be a uuid");
  const rawStatus = String(input?.status ?? "unknown").trim().toLowerCase() || "unknown";
  if (!(PARCEL_TRACKING_STATUSES as readonly string[]).includes(rawStatus)) errors.push("status must be one of " + PARCEL_TRACKING_STATUSES.join("|"));
  const tn = input?.tracking_number == null ? "" : String(input.tracking_number).trim();
  if (tn.length > MAX_TRACKING_NUMBER) errors.push("tracking_number too long");
  const shipped = isoOrNull(input?.shipped_at, "shipped_at", errors);
  const arrived = isoOrNull(input?.arrived_at, "arrived_at", errors);
  if (shipped && arrived && Date.parse(arrived) < Date.parse(shipped)) errors.push("arrived_at before shipped_at");
  const note = input?.note == null ? "" : String(input.note).trim().slice(0, MAX_TRACKING_NOTE);
  if (errors.length) return { ok: false, errors, row: null };
  return {
    ok: true, errors: [],
    row: {
      parcel_import_id: id,
      tracking_number: tn || null,
      shipper: normalizeShipper(input?.shipper == null ? "" : String(input.shipper)),
      status: rawStatus as ParcelTrackingStatus,
      shipped_at: shipped,
      arrived_at: arrived,
      note: note || null,
    },
  };
}

/** Import must exist and not be voided before tracking or a receipt is saved. */
export function importSaveRefusal(imp: ImportRow | null | undefined): string | null {
  if (!imp || !imp.id) return "import_not_found";
  if (imp.voided_at) return "import_voided";
  return null;
}