// KK Brain parcel automation -- DB runner for brain-ebay-pulse parcel modes (brain/31-parcel-automation phase 4).
// Called only from supabase/functions/brain-ebay-pulse/index.ts (no new Edge function). Deno runtime; no node: imports.
//   parcel_inbound        cron secret or admin. Late scan (pure scanLate) + receive-gap scan (count only).
//                         dry_run => writes nothing. Query error => zero bells, plus ONE health decision/bell per
//                         Eastern day (dedupe parcel-inbound-fail:<date>). parcel_late bells once per parcel per day.
//                         Never writes parcel_not_received (plan 30 owns that theme).
//   parcel_tracking_save  admin (or exact service key; never cron). Upsert brain_parcel_tracking by parcel_import_id.
//   parcel_receipt_save   admin (or exact service key; never cron). Append brain_parcel_receipts, one per import per day.
// Never calls receive_parcel_import_inventory, never changes stock, channel qty or supplier orders, never calls a carrier.

import { insertDecision } from "./brainLog.ts";
import { easternDay, scanLate, type TrackingRow } from "./brainParcelEta.ts";
import { buildReceipt, type ImportItemRow } from "./brainParcelReceive.ts";
import {
  buildInboundHealthRows,
  buildLateRows,
  IMPORT_COLS,
  importSaveRefusal,
  isUuid,
  joinOpenTracking,
  PARCEL_INBOUND_MODE,
  PARCEL_RECEIPT_SAVE_MODE,
  PARCEL_TRACKING_SAVE_MODE,
  shouldRunInbound,
  TRACKING_COLS,
  validateTrackingInput,
  type ImportRow,
  type ParcelMode,
} from "./brainParcelInboundCore.ts";
import { PARCEL_LATE_THEME } from "./brainParcelEta.ts";
import { PARCEL_RECEIVE_GAP_VIEW } from "./brainParcelReceiveGap.ts";

// deno-lint-ignore no-explicit-any
type Db = any;
type Out = { http: number; body: Record<string, unknown> };

export interface ParcelModeCtx {
  isCron: boolean;
  adminUserId: string | null;
  dryRun: boolean;
  body: Record<string, unknown>;
  now?: Date;
}

function errMsg(e: unknown): string {
  if (e instanceof Error) return e.message;
  const m = (e as { message?: unknown })?.message;
  return typeof m === "string" ? m : String(e);
}

/** One health decision + bell per Eastern day (both idempotent on dedupe_key). */
async function writeInboundHealth(service: Db, errors: string[], now: Date) {
  const rows = buildInboundHealthRows(errors, now);
  try {
    const dec = await insertDecision(service, rows.decision);
    const { data, error } = await service.from("brain_notifications")
      .upsert({ ...rows.bell, decision_id: dec.id }, { onConflict: "dedupe_key", ignoreDuplicates: true })
      .select("dedupe_key");
    if (error) return { written: false, dedupe_key: rows.bell.dedupe_key, decision_created: dec.created, error: errMsg(error) };
    return { written: Array.isArray(data) && data.length > 0, dedupe_key: rows.bell.dedupe_key, decision_created: dec.created, error: null };
  } catch (e) {
    return { written: false, dedupe_key: rows.bell.dedupe_key, decision_created: false, error: errMsg(e) };
  }
}

export async function runParcelInbound(service: Db, ctx: ParcelModeCtx): Promise<Out> {
  const now = ctx.now ?? new Date();
  const etDate = easternDay(now);
  const base = { mode: PARCEL_INBOUND_MODE, dry_run: ctx.dryRun, et_date: etDate };
  if (!shouldRunInbound({ isCron: ctx.isCron, force: ctx.body.force === true, now })) {
    return { http: 200, body: { ok: true, ...base, skipped: "not_eastern_run_hour", written: 0 } };
  }
  const errors: string[] = [];

  // ---------- late scan ----------
  const late = { ok: true, candidates: 0, already_today: 0, written: 0, proposed: [] as Array<Record<string, unknown>>, skipped: [] as Array<Record<string, unknown>> };
  lateScan: {
    const tr = await service.from("brain_parcel_tracking").select(TRACKING_COLS);
    if (tr.error) { late.ok = false; errors.push("tracking_read_failed: " + errMsg(tr.error)); break lateScan; }
    const tracking = (tr.data || []) as TrackingRow[];
    const openIds = [...new Set(tracking.map((t) => String(t.parcel_import_id ?? "")).filter(Boolean))];
    let imports: ImportRow[] = [];
    if (openIds.length) {
      const ir = await service.from("parcel_imports").select(IMPORT_COLS).in("id", openIds);
      if (ir.error) { late.ok = false; errors.push("imports_read_failed: " + errMsg(ir.error)); break lateScan; }
      imports = (ir.data || []) as ImportRow[];
    }
    const scan = scanLate({ rows: joinOpenTracking(tracking, imports), history: tracking, now });
    if (!scan.ok) { late.ok = false; errors.push("late_scan_failed: " + (scan.error ?? "unknown")); break lateScan; }
    late.candidates = scan.late.length;
    if (!scan.late.length) break lateScan;
    const today = await service.from("brain_notifications").select("dedupe_key")
      .eq("theme", PARCEL_LATE_THEME).eq("created_for_date", etDate);
    if (today.error) { late.ok = false; errors.push("late_today_read_failed: " + errMsg(today.error)); break lateScan; }
    const have = new Set(((today.data || []) as { dedupe_key: string }[]).map((r) => r.dedupe_key));
    late.already_today = have.size;
    for (const p of scan.late) {
      if (have.has(p.bell_dedupe_key)) continue;
      const rows = buildLateRows(p, etDate);
      if (ctx.dryRun) {
        late.proposed.push({ parcel_import_id: p.parcel_import_id, dedupe_key: p.bell_dedupe_key, days_late: p.days_late, bell_written: false });
        continue;
      }
      let decisionId: string;
      try {
        decisionId = (await insertDecision(service, rows.decision)).id;
      } catch (e) {
        late.skipped.push({ parcel_import_id: p.parcel_import_id, reason: "decision_failed", detail: errMsg(e) });
        continue;
      }
      const { data, error } = await service.from("brain_notifications")
        .upsert({ ...rows.bell, decision_id: decisionId }, { onConflict: "dedupe_key", ignoreDuplicates: true })
        .select("dedupe_key");
      if (error) {
        late.skipped.push({ parcel_import_id: p.parcel_import_id, reason: "bell_failed", detail: errMsg(error) });
        continue;
      }
      const n = (data || []).length;
      late.written += n;
      late.proposed.push({ parcel_import_id: p.parcel_import_id, dedupe_key: p.bell_dedupe_key, decision_id: decisionId, bell_written: n > 0 });
    }
  }

  // ---------- receive gap (count only; parcel_not_received bells are plan 30's) ----------
  const gap = { ok: true, delivered_not_received: 0, parcel_import_ids: [] as string[] };
  {
    const gr = await service.from(PARCEL_RECEIVE_GAP_VIEW).select("parcel_import_id, parcel_id, approved_at, delivered_at, inventory_received_at");
    if (gr.error) { gap.ok = false; errors.push("receive_gap_read_failed: " + errMsg(gr.error)); }
    else {
      const ids = ((gr.data || []) as { parcel_import_id?: string }[]).map((r) => String(r.parcel_import_id ?? "")).filter(Boolean);
      gap.delivered_not_received = ids.length;
      gap.parcel_import_ids = ids.slice(0, 50);
    }
  }

  const ok = late.ok && gap.ok;
  let health: Record<string, unknown> | null = null;
  if (!ok) {
    health = ctx.dryRun
      ? { written: false, would_write: true, dedupe_key: buildInboundHealthRows(errors, now).bell.dedupe_key }
      : await writeInboundHealth(service, errors, now);
  }
  return {
    http: ok ? 200 : 500,
    body: {
      ok, ...base,
      late: { ...late, would_write: ctx.dryRun ? late.proposed.length : undefined },
      receive_gap: gap,
      errors,
      health,
      written: late.written,
    },
  };
}

function refuseCron(mode: ParcelMode, ctx: ParcelModeCtx): Out | null {
  if (ctx.isCron) return { http: 403, body: { ok: false, mode, error: "admin_required", reason: "Save modes need a signed-in admin, not cron.", written: 0 } };
  return null;
}

export async function runParcelTrackingSave(service: Db, ctx: ParcelModeCtx): Promise<Out> {
  const mode = PARCEL_TRACKING_SAVE_MODE;
  const refused = refuseCron(mode, ctx);
  if (refused) return refused;
  const v = validateTrackingInput(ctx.body);
  if (!v.ok || !v.row) return { http: 400, body: { ok: false, mode, error: "invalid_input", errors: v.errors, written: 0 } };
  const imp = await service.from("parcel_imports").select(IMPORT_COLS).eq("id", v.row.parcel_import_id).maybeSingle();
  if (imp.error) return { http: 500, body: { ok: false, mode, error: "import_read_failed", detail: errMsg(imp.error), written: 0 } };
  const refusal = importSaveRefusal(imp.data as ImportRow | null);
  if (refusal) return { http: refusal === "import_not_found" ? 404 : 409, body: { ok: false, mode, error: refusal, written: 0 } };
  const row = { ...v.row, updated_by: ctx.adminUserId, updated_at: new Date().toISOString() };
  if (ctx.dryRun) return { http: 200, body: { ok: true, mode, dry_run: true, row, written: 0 } };
  const { data, error } = await service.from("brain_parcel_tracking")
    .upsert(row, { onConflict: "parcel_import_id" })
    .select("id, parcel_import_id, tracking_number, shipper, status, shipped_at, arrived_at, note, updated_at")
    .maybeSingle();
  if (error) return { http: 500, body: { ok: false, mode, error: "tracking_save_failed", detail: errMsg(error), written: 0 } };
  return { http: 200, body: { ok: true, mode, dry_run: false, tracking: data, written: 1 } };
}

export async function runParcelReceiptSave(service: Db, ctx: ParcelModeCtx): Promise<Out> {
  const mode = PARCEL_RECEIPT_SAVE_MODE;
  const refused = refuseCron(mode, ctx);
  if (refused) return refused;
  const importId = typeof ctx.body.parcel_import_id === "string" ? ctx.body.parcel_import_id.trim() : "";
  if (!isUuid(importId)) return { http: 400, body: { ok: false, mode, error: "invalid_input", errors: ["parcel_import_id must be a uuid"], written: 0 } };
  const imp = await service.from("parcel_imports")
    .select(IMPORT_COLS + ", actual_charged_weight_grams, xls_charged_weight_grams").eq("id", importId).maybeSingle();
  if (imp.error) return { http: 500, body: { ok: false, mode, error: "import_read_failed", detail: errMsg(imp.error), written: 0 } };
  const refusal = importSaveRefusal(imp.data as ImportRow | null);
  if (refusal) return { http: refusal === "import_not_found" ? 404 : 409, body: { ok: false, mode, error: refusal, written: 0 } };
  const items = await service.from("parcel_import_items").select("id, quantity").eq("parcel_import_id", importId);
  if (items.error) return { http: 500, body: { ok: false, mode, error: "items_read_failed", detail: errMsg(items.error), written: 0 } };
  const counts = ctx.body.counts && typeof ctx.body.counts === "object" && !Array.isArray(ctx.body.counts)
    ? ctx.body.counts as Record<string, number | string | null> : {};
  const built = buildReceipt({
    parcel_import_id: importId,
    items: (items.data || []) as ImportItemRow[],
    counts,
    weights: imp.data,
    actual_weight_grams: ctx.body.actual_weight_grams as number | string | null | undefined,
    damage_note: typeof ctx.body.damage_note === "string" ? ctx.body.damage_note : null,
    saved_by: ctx.adminUserId,
    now: ctx.now ?? new Date(),
  });
  if (!built.ok || !built.row) return { http: 400, body: { ok: false, mode, error: "invalid_input", errors: built.errors, written: 0 } };
  const shortfall = built.shortfall
    ? { expected_units: built.shortfall.expected_units, counted_units: built.shortfall.counted_units, shortfall_units: built.shortfall.shortfall_units, over_units: built.shortfall.over_units, unknown_item_ids: built.shortfall.unknown_item_ids }
    : null;
  if (ctx.dryRun) return { http: 200, body: { ok: true, mode, dry_run: true, row: built.row, shortfall, written: 0 } };
  const { data, error } = await service.from("brain_parcel_receipts")
    .upsert(built.row, { onConflict: "dedupe_key", ignoreDuplicates: true })
    .select("id, dedupe_key, created_at");
  if (error) return { http: 500, body: { ok: false, mode, error: "receipt_save_failed", detail: errMsg(error), written: 0 } };
  const wrote = Array.isArray(data) && data.length > 0;
  return {
    http: 200,
    body: {
      ok: true, mode, dry_run: false,
      receipt: wrote ? data[0] : null,
      already_saved_today: !wrote,
      dedupe_key: built.row.dedupe_key,
      shortfall,
      stock_changed: false,
      written: wrote ? 1 : 0,
    },
  };
}

export async function runParcelMode(service: Db, mode: ParcelMode, ctx: ParcelModeCtx): Promise<Out> {
  try {
    if (mode === PARCEL_INBOUND_MODE) return await runParcelInbound(service, ctx);
    if (mode === PARCEL_TRACKING_SAVE_MODE) return await runParcelTrackingSave(service, ctx);
    return await runParcelReceiptSave(service, ctx);
  } catch (e) {
    // Unexpected throw: zero bells. A failed inbound scan still records one health row per day (never on dry_run).
    const detail = errMsg(e);
    let health: Record<string, unknown> | null = null;
    if (mode === PARCEL_INBOUND_MODE && !ctx.dryRun) health = await writeInboundHealth(service, ["unexpected: " + detail], ctx.now ?? new Date());
    return { http: 500, body: { ok: false, mode, error: "internal_error", detail, health, written: 0 } };
  }
}