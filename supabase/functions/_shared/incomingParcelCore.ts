// KK Brain plan 73 — pure Incoming parcel rules.
// Browser-importable: no Deno, no https://, no node: imports.
// Shipping formula matches js/admin/parcelImports/utils/parcelPlanMath.js
// (reimplemented; that file is not imported or edited).

export const INCOMING_STATUSES = [
  "ordered",
  "at_warehouse",
  "shipped",
  "delivered",
  "received",
  "cancelled",
] as const;
export type IncomingStatus = typeof INCOMING_STATUSES[number];

export const FALLBACK_MODEL = { fixedCny: 300, perKgCny: 55, volumeFactor: 1.25, fxRate: 7.21 } as const;
export const MIN_CHARGED_KG = 0.5;
export const DEFAULT_WAREHOUSE_DAYS = 7;
export const DEFAULT_DOOR_DAYS = 7;
export const MIN_HISTORY_FOR_MEDIAN = 3;

const DAY_MS = 86400000;
const FLOW: IncomingStatus[] = ["ordered", "at_warehouse", "shipped", "delivered", "received"];

const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const pos = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
};
const toMs = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const ms = v instanceof Date ? v.getTime() : typeof v === "number" ? v : Date.parse(String(v));
  return Number.isFinite(ms) ? ms : null;
};
const isoDate = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

export type ShippingModel = { fixedCny: number; perKgCny: number; volumeFactor: number; fxRate: number };

export type IncomingParcel = {
  id?: string | null;
  name?: string | null;
  status?: string | null;
  ordered_at?: string | Date | null;
  shipped_at?: string | Date | null;
  delivered_at?: string | Date | null;
  shipper?: string | null;
};

export type IncomingHistoryRow = {
  ordered_at?: string | Date | null;
  shipped_at?: string | Date | null;
  warehouse_days?: number | null;
};

export type IncomingLine = {
  id?: string | null;
  product_id?: string | null;
  qty?: number | null;
  unit_price_cny?: number | null;
  unit_weight_g?: number | null;
  seller_freight_cny?: number | null;
  target_price_usd?: number | null;
  sell_price_usd?: number | null;
  provisional_landed_usd?: number | null;
};

export type CpiLine = {
  product_id?: string | null;
  parcel_import_item_id?: string | null;
  landed_cpi_usd?: number | null;
  actual_landed_usd?: number | null;
};

export type ImportMapping = { product_id?: string | null };
export type OpenIncoming = { id: string; product_ids?: string[] | null; lines?: { product_id?: string | null }[] | null };

export function resolveModel(m?: Partial<ShippingModel> | null): ShippingModel {
  return {
    fixedCny: pos(m?.fixedCny) ?? FALLBACK_MODEL.fixedCny,
    perKgCny: pos(m?.perKgCny) ?? FALLBACK_MODEL.perKgCny,
    volumeFactor: pos(m?.volumeFactor) ?? FALLBACK_MODEL.volumeFactor,
    fxRate: pos(m?.fxRate) ?? FALLBACK_MODEL.fxRate,
  };
}

export function shippingCnyForKg(chargedKg: number, m: { fixedCny: number; perKgCny: number }): number {
  return m.fixedCny + m.perKgCny * Math.max(num(chargedKg), MIN_CHARGED_KG);
}

/** Legal next statuses. Justin sets them; received is also set when the linked import is received. */
export function nextStatuses(status: string | null | undefined): IncomingStatus[] {
  const cur = String(status ?? "").trim() as IncomingStatus;
  if (cur === "received" || cur === "cancelled") return [];
  const i = FLOW.indexOf(cur);
  if (i < 0) return [];
  const out: IncomingStatus[] = [];
  if (i < FLOW.length - 1) out.push(FLOW[i + 1]);
  out.push("cancelled");
  return out;
}

function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function warehouseDays(history: IncomingHistoryRow[] | null | undefined, fallback: number): { days: number; basis: string } {
  const samples: number[] = [];
  for (const h of history ?? []) {
    if (pos(h.warehouse_days) !== null) {
      samples.push(pos(h.warehouse_days) as number);
      continue;
    }
    const a = toMs(h.ordered_at);
    const b = toMs(h.shipped_at);
    if (a !== null && b !== null && b >= a) samples.push((b - a) / DAY_MS);
  }
  if (samples.length >= MIN_HISTORY_FOR_MEDIAN) {
    return { days: median(samples) as number, basis: "history_median" };
  }
  return { days: fallback, basis: "default" };
}

/**
 * ETA as a date plus "estimate".
 * Before ship: ordered_at + warehouse days + plan 31 door days.
 * After shipped: shipped_at + door days.
 */
export function etaFor(
  parcel: IncomingParcel | null | undefined,
  history: IncomingHistoryRow[] | null | undefined,
  doorDays: number | null | undefined,
  cfg?: { warehouse_days_default?: number | null } | null,
): { eta_date: string | null; label: string; warehouse_days: number; door_days: number; basis: string } {
  const door = pos(doorDays) ?? DEFAULT_DOOR_DAYS;
  const fallback = pos(cfg?.warehouse_days_default) ?? DEFAULT_WAREHOUSE_DAYS;
  const wh = warehouseDays(history, fallback);
  const status = String(parcel?.status ?? "ordered");
  const shipped = toMs(parcel?.shipped_at ?? null);
  if ((status === "shipped" || status === "delivered" || status === "received") && shipped !== null) {
    const ms = shipped + door * DAY_MS;
    return { eta_date: isoDate(ms), label: "estimate", warehouse_days: wh.days, door_days: door, basis: "door_after_ship" };
  }
  const ordered = toMs(parcel?.ordered_at ?? null);
  if (ordered === null) {
    return { eta_date: null, label: "estimate", warehouse_days: wh.days, door_days: door, basis: wh.basis };
  }
  const ms = ordered + (wh.days + door) * DAY_MS;
  return { eta_date: isoDate(ms), label: "estimate", warehouse_days: wh.days, door_days: door, basis: wh.basis };
}

/** Parcel Planner landed $/unit: (¥ unit + freight/qty + weight share of shipping) / FX. */
export function provisionalLanded(
  lines: IncomingLine[] | null | undefined,
  model?: Partial<ShippingModel> | null,
): {
  shipCny: number;
  shipUsd: number;
  rows: { id: string | null; product_id: string | null; landedUsd: number; shipShareUsd: number; marginUsd: number | null }[];
} {
  const m = resolveModel(model);
  const items = Array.isArray(lines) ? lines : [];
  const rawG = items.reduce((s, it) => s + num(it.unit_weight_g) * Math.max(num(it.qty), 0), 0);
  const chargedKg = (rawG * m.volumeFactor) / 1000;
  const shipCny = items.length ? shippingCnyForKg(chargedKg, m) : 0;
  const units = items.reduce((s, it) => s + num(it.qty), 0);
  const rows = items.map((it) => {
    const qty = Math.max(num(it.qty), 1);
    const weight = num(it.unit_weight_g);
    const shipPerUnitCny = rawG > 0 ? shipCny * (weight / rawG) : units > 0 ? shipCny / units : 0;
    const landedCny = num(it.unit_price_cny) + num(it.seller_freight_cny) / qty + shipPerUnitCny;
    const landedUsd = landedCny / m.fxRate;
    const sell = pos(it.target_price_usd) ?? pos(it.sell_price_usd);
    return {
      id: it.id ?? null,
      product_id: it.product_id ?? null,
      landedUsd,
      shipShareUsd: shipPerUnitCny / m.fxRate,
      marginUsd: sell !== null ? sell - landedUsd : null,
    };
  });
  return { shipCny, shipUsd: shipCny / m.fxRate, rows };
}

export function estimateVsActual(
  lines: IncomingLine[] | null | undefined,
  cpiLines: CpiLine[] | null | undefined,
): { product_id: string | null; estimate: number | null; actual: number | null; delta: number | null }[] {
  const actualByProduct = new Map<string, number>();
  for (const c of cpiLines ?? []) {
    const id = c.product_id ? String(c.product_id) : "";
    const actual = pos(c.actual_landed_usd) ?? pos(c.landed_cpi_usd);
    if (id && actual !== null) actualByProduct.set(id, actual);
  }
  return (lines ?? []).map((line) => {
    const estimate = pos(line.provisional_landed_usd);
    const actual = line.product_id ? actualByProduct.get(String(line.product_id)) ?? null : null;
    return {
      product_id: line.product_id ?? null,
      estimate,
      actual,
      delta: estimate !== null && actual !== null ? actual - estimate : null,
    };
  });
}

/** Pick the open incoming parcel whose product set overlaps the import mappings most. */
export function matchImportToIncoming(
  importMappings: ImportMapping[] | null | undefined,
  openParcels: OpenIncoming[] | null | undefined,
): { parcel_id: string | null; overlap: number } {
  const want = new Set(
    (importMappings ?? []).map((m) => String(m.product_id ?? "")).filter(Boolean),
  );
  let best: { parcel_id: string | null; overlap: number } = { parcel_id: null, overlap: 0 };
  for (const p of openParcels ?? []) {
    const ids = new Set<string>();
    for (const id of p.product_ids ?? []) if (id) ids.add(String(id));
    for (const line of p.lines ?? []) if (line?.product_id) ids.add(String(line.product_id));
    let overlap = 0;
    for (const id of ids) if (want.has(id)) overlap += 1;
    if (overlap > best.overlap) best = { parcel_id: p.id, overlap };
  }
  return best;
}
