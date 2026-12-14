// KK Brain parcel automation -- pure receive checklist rules (brain/31-parcel-automation phase 3).
// Pure: no Deno, no URL imports, no node: imports, no DB client, no carrier API.
// Builds a brain_parcel_receipts row from phone counts: shortfall per parcel_import_items.id,
// charged grams = COALESCE(actual_charged_weight_grams, xls_charged_weight_grams), weight delta.
// It NEVER receives stock and never changes stock or channel quantities. Receive stays the
// existing admin action, tapped by a person, and only after a receipt exists (canReceive).

import { easternDay } from "./brainParcelEta.ts";

export const RECEIPT_DEDUPE_PREFIX = "parcel-receipt:";
export const MAX_DAMAGE_NOTE = 2000;

export interface ImportItemRow {
  id?: string | null;
  quantity?: number | string | null;
}

export interface WeightInfo {
  actual_charged_weight_grams?: number | string | null;
  xls_charged_weight_grams?: number | string | null;
}

export interface ItemCount {
  item_id: string;
  expected: number;
  counted: number;
  short: number;
  over: number;
}

export interface ShortfallResult {
  ok: boolean;
  errors: string[];
  lines: ItemCount[];
  expected_units: number;
  counted_units: number;
  shortfall_units: number;
  over_units: number;
  unknown_item_ids: string[];
}

export interface ReceiptInput {
  parcel_import_id: string;
  items: ImportItemRow[];
  counts: Record<string, number | string | null | undefined>;
  weights?: WeightInfo | null;
  actual_weight_grams?: number | string | null;
  damage_note?: string | null;
  saved_by?: string | null;
  now: Date | string | number;
}

export interface ReceiptRow {
  parcel_import_id: string;
  receipt_day: string;
  counts: Record<string, number>;
  expected_units: number;
  counted_units: number;
  shortfall_units: number;
  damage_note: string | null;
  actual_weight_grams: number | null;
  charged_grams: number | null;
  weight_delta_grams: number | null;
  saved_by: string | null;
  dedupe_key: string;
}

export interface ReceiptResult {
  ok: boolean;
  errors: string[];
  row: ReceiptRow | null;
  shortfall: ShortfallResult | null;
}

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** COALESCE(actual_charged_weight_grams, xls_charged_weight_grams); negative or junk counts as missing. */
export function chargedGrams(w: WeightInfo | null | undefined): number | null {
  const a = num(w?.actual_charged_weight_grams);
  if (a !== null && a >= 0) return a;
  const x = num(w?.xls_charged_weight_grams);
  if (x !== null && x >= 0) return x;
  return null;
}

/** actual - charged, rounded to 0.01 g; null when either is missing. */
export function weightDelta(actual: number | null, charged: number | null): number | null {
  if (actual === null || charged === null) return null;
  return round2(actual - charged);
}

/** Per-item shortfall. Counts must be whole numbers >= 0 and keyed by a known parcel_import_items.id. */
export function countShortfall(items: ImportItemRow[], counts: Record<string, unknown>): ShortfallResult {
  const errors: string[] = [];
  const expectedById = new Map<string, number>();
  for (const it of items ?? []) {
    const id = String(it?.id ?? "").trim();
    if (!id) continue;
    const q = num(it.quantity);
    expectedById.set(id, (expectedById.get(id) ?? 0) + (q !== null && q > 0 ? Math.floor(q) : 0));
  }
  const unknown: string[] = [];
  for (const k of Object.keys(counts ?? {})) if (!expectedById.has(k)) unknown.push(k);
  if (unknown.length) errors.push("unknown item ids: " + unknown.join(","));
  const lines: ItemCount[] = [];
  let exp = 0, cnt = 0, short = 0, over = 0;
  for (const [id, expected] of expectedById) {
    const raw = (counts ?? {})[id];
    let counted = 0;
    if (raw !== undefined && raw !== null && raw !== "") {
      const c = num(raw);
      if (c === null || c < 0 || !Number.isInteger(c)) { errors.push("bad count for " + id); continue; }
      counted = c;
    }
    const s = Math.max(0, expected - counted), o = Math.max(0, counted - expected);
    lines.push({ item_id: id, expected, counted, short: s, over: o });
    exp += expected; cnt += counted; short += s; over += o;
  }
  if (!expectedById.size) errors.push("no import items");
  return {
    ok: errors.length === 0, errors, lines,
    expected_units: exp, counted_units: cnt, shortfall_units: short, over_units: over,
    unknown_item_ids: unknown,
  };
}

export function receiptDedupeKey(parcelImportId: string, now: Date | string | number): string {
  return RECEIPT_DEDUPE_PREFIX + parcelImportId + ":" + easternDay(now);
}

/** Build the brain_parcel_receipts row. Returns errors instead of a row on bad input. */
export function buildReceipt(input: ReceiptInput): ReceiptResult {
  const errors: string[] = [];
  const importId = String(input?.parcel_import_id ?? "").trim();
  if (!importId) errors.push("parcel_import_id required");
  const sf = countShortfall(input?.items ?? [], input?.counts ?? {});
  errors.push(...sf.errors);
  let actual: number | null = null;
  if (input?.actual_weight_grams !== undefined && input?.actual_weight_grams !== null && input?.actual_weight_grams !== "") {
    actual = num(input.actual_weight_grams);
    if (actual === null || actual < 0) { errors.push("bad actual_weight_grams"); actual = null; }
  }
  const note = input?.damage_note == null ? null : String(input.damage_note).trim().slice(0, MAX_DAMAGE_NOTE) || null;
  let day = "";
  try { day = easternDay(input.now); } catch { errors.push("invalid now"); }
  if (errors.length) return { ok: false, errors, row: null, shortfall: sf };
  const charged = chargedGrams(input.weights);
  const counts: Record<string, number> = {};
  for (const l of sf.lines) counts[l.item_id] = l.counted;
  return {
    ok: true, errors: [], shortfall: sf,
    row: {
      parcel_import_id: importId,
      receipt_day: day,
      counts,
      expected_units: sf.expected_units,
      counted_units: sf.counted_units,
      shortfall_units: sf.shortfall_units,
      damage_note: note,
      actual_weight_grams: actual === null ? null : round2(actual),
      charged_grams: charged === null ? null : round2(charged),
      weight_delta_grams: weightDelta(actual === null ? null : round2(actual), charged === null ? null : round2(charged)),
      saved_by: input.saved_by ?? null,
      dedupe_key: RECEIPT_DEDUPE_PREFIX + importId + ":" + day,
    },
  };
}

/** Receive button gate: enabled only when at least one receipt exists for this import and it is not received yet. */
export function canReceive(
  parcelImportId: string,
  receipts: { parcel_import_id?: string | null }[] | null | undefined,
  inventoryReceivedAt?: string | null,
): boolean {
  if (!parcelImportId || inventoryReceivedAt) return false;
  return (receipts ?? []).some((r) => String(r?.parcel_import_id ?? "") === parcelImportId);
}
