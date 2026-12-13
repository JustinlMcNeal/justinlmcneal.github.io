// KK Brain restock raise acts — unreceived parcel mismatch (brain/30-restock-raise-acts phase 5).
// Pure: no Deno, no URL imports, no node: imports, no DB client, no carrier, no Baestao.
// The caller (Pulse, a later phase) reads rows and passes them in. This module only
// selects "approved but not received" parcels and builds a propose-only bell payload.
// It never receives stock, never places an order, and never offers a Confirm.

/** Days after approved_at with inventory_received_at still null before we flag it. Single home for this knob. */
export const PARCEL_RECEIVE_GAP_DAYS = 2;
export const PARCEL_NOT_RECEIVED_THEME = "parcel_not_received";
export const PARCEL_NOT_RECEIVED_LEVER = "restock_parcel";
/** Plan 31 view (delivered and inventory_received_at null). Preferred when it exists. */
export const PARCEL_RECEIVE_GAP_VIEW = "v_brain_parcel_receive_gap";
/** Columns the fallback read takes from parcel_imports (20260818 + 20260821 migrations). */
export const PARCEL_IMPORT_GAP_COLS = "id, parcel_id, status, approved_at, inventory_received_at";
export const PARCEL_APPROVED_STATUS = "approved";

const DAY_MS = 86400000;

export interface ParcelImportGapRow {
  id?: string | null;
  parcel_id?: string | null;
  status?: string | null;
  approved_at?: string | null;
  inventory_received_at?: string | null;
}

/** Plan 31 view row. Columns not locked yet, so read the likely names defensively. */
export interface ParcelReceiveGapViewRow {
  parcel_import_id?: string | null;
  id?: string | null;
  parcel_id?: string | null;
  delivered_at?: string | null;
  approved_at?: string | null;
  inventory_received_at?: string | null;
}

export interface ReadResult<T> {
  rows?: T[] | null;
  error?: unknown;
}

export interface ParcelReceiveGapInput {
  /** true = view exists, false = confirmed absent, anything else (null / error) = unknown -> no rows. */
  viewExists?: boolean | null;
  view?: ReadResult<ParcelReceiveGapViewRow> | null;
  imports?: ReadResult<ParcelImportGapRow> | null;
  now: Date | string | number;
  gapDays?: number;
}

export interface ParcelReceiveGap {
  parcel_import_id: string;
  parcel_id: string;
  rule: "delivered_not_received" | "approved_not_received";
  approved_at: string | null;
  delivered_at: string | null;
  days_waiting: number | null;
}

export interface ParcelReceiveGapResult {
  source: "view" | "approved_rule" | "none";
  gaps: ParcelReceiveGap[];
  /** Set when a read failed; gaps is then empty. */
  error: string | null;
}

function clean(v: unknown): string {
  if (typeof v !== "string") return "";
  return v.replace(/[\u0000-\u001f\u007f<>]/g, "").trim();
}

function toMs(v: unknown): number | null {
  if (v instanceof Date) return Number.isFinite(v.getTime()) ? v.getTime() : null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" && v.trim() !== "") {
    const t = Date.parse(v);
    return Number.isFinite(t) ? t : null;
  }
  return null;
}

function isNullish(v: unknown): boolean {
  return v === null || v === undefined;
}

function gapDaysOf(input: unknown): number {
  return typeof input === "number" && Number.isFinite(input) && input >= 0 ? input : PARCEL_RECEIVE_GAP_DAYS;
}

/** Approved, inventory_received_at null, approved_at older than gapDays. Bad dates never match. */
export function isApprovedNotReceived(row: ParcelImportGapRow | null | undefined, now: unknown, gapDays: number = PARCEL_RECEIVE_GAP_DAYS): boolean {
  if (!row || typeof row !== "object") return false;
  if (clean(row.status) !== PARCEL_APPROVED_STATUS) return false;
  if (!isNullish(row.inventory_received_at)) return false;
  const approved = toMs(row.approved_at);
  const nowMs = toMs(now);
  if (approved === null || nowMs === null) return false;
  return nowMs - approved > gapDaysOf(gapDays) * DAY_MS;
}

function daysWaiting(fromMs: number | null, nowMs: number | null): number | null {
  if (fromMs === null || nowMs === null) return null;
  return Math.max(0, Math.floor((nowMs - fromMs) / DAY_MS));
}

/**
 * Pick the gaps. View (delivered-and-not-received) wins when it exists.
 * Any read error, or not knowing whether the view exists, returns no rows. Never receives.
 */
export function selectParcelReceiveGaps(input: ParcelReceiveGapInput): ParcelReceiveGapResult {
  const nowMs = toMs(input && input.now);
  if (nowMs === null) return { source: "none", gaps: [], error: "now_invalid" };
  const days = gapDaysOf(input.gapDays);

  if (input.viewExists === true) {
    const v = input.view;
    if (!v || v.error || !Array.isArray(v.rows)) return { source: "view", gaps: [], error: "view_read_error" };
    const seen = new Set<string>();
    const gaps: ParcelReceiveGap[] = [];
    for (const r of v.rows) {
      if (!r || typeof r !== "object" || !isNullish(r.inventory_received_at)) continue;
      const id = clean(r.parcel_import_id) || clean(r.id);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      gaps.push({
        parcel_import_id: id,
        parcel_id: clean(r.parcel_id) || id,
        rule: "delivered_not_received",
        approved_at: clean(r.approved_at) || null,
        delivered_at: clean(r.delivered_at) || null,
        days_waiting: daysWaiting(toMs(r.delivered_at), nowMs),
      });
    }
    return { source: "view", gaps, error: null };
  }

  if (input.viewExists !== false) return { source: "none", gaps: [], error: "view_existence_unknown" };

  const imp = input.imports;
  if (!imp || imp.error || !Array.isArray(imp.rows)) return { source: "approved_rule", gaps: [], error: "imports_read_error" };
  const seen = new Set<string>();
  const gaps: ParcelReceiveGap[] = [];
  for (const r of imp.rows) {
    if (!isApprovedNotReceived(r, nowMs, days)) continue;
    const id = clean(r.id);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    gaps.push({
      parcel_import_id: id,
      parcel_id: clean(r.parcel_id) || id,
      rule: "approved_not_received",
      approved_at: clean(r.approved_at) || null,
      delivered_at: null,
      days_waiting: daysWaiting(toMs(r.approved_at), nowMs),
    });
  }
  return { source: "approved_rule", gaps, error: null };
}

/** One bell per parcel per ET day. */
export function parcelReceiveGapDedupeKey(parcelImportId: string, etDate: string): string {
  return PARCEL_NOT_RECEIVED_THEME + ":" + clean(parcelImportId) + ":" + clean(String(etDate));
}

export function parcelReceiveGapIssueKey(parcelImportId: string): string {
  return PARCEL_NOT_RECEIVED_THEME + ":" + clean(parcelImportId);
}

export interface ParcelReceiveGapPayload {
  theme: typeof PARCEL_NOT_RECEIVED_THEME;
  lever: typeof PARCEL_NOT_RECEIVED_LEVER;
  propose_only: true;
  can_confirm: false;
  issue_key: string;
  dedupe_key: string;
  title: string;
  body: string;
  data: ParcelReceiveGap & { gap_days: number };
}

/** Propose-only bell payload. No Confirm, no receive, no order. */
export function buildParcelReceiveGapPayload(gap: ParcelReceiveGap, etDate: string, gapDays: number = PARCEL_RECEIVE_GAP_DAYS): ParcelReceiveGapPayload {
  const days = gapDaysOf(gapDays);
  const label = gap.parcel_id || gap.parcel_import_id;
  const waited = gap.days_waiting === null ? "" : " (" + gap.days_waiting + "d)";
  const why = gap.rule === "delivered_not_received"
    ? "Delivered but stock not received in admin" + waited + "."
    : "Approved over " + days + "d ago but stock not received in admin" + waited + ".";
  return {
    theme: PARCEL_NOT_RECEIVED_THEME,
    lever: PARCEL_NOT_RECEIVED_LEVER,
    propose_only: true,
    can_confirm: false,
    issue_key: parcelReceiveGapIssueKey(gap.parcel_import_id),
    dedupe_key: parcelReceiveGapDedupeKey(gap.parcel_import_id, etDate),
    title: "Parcel " + label + " not received",
    body: why + " Check the box, then receive it in Parcel Import.",
    data: { ...gap, gap_days: days },
  };
}
