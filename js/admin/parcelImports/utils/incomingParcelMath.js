/** Browser mirror of supabase/functions/_shared/incomingParcelCore.ts (GitHub Pages cannot load .ts). */

export const FALLBACK_MODEL = { fixedCny: 300, perKgCny: 55, volumeFactor: 1.25, fxRate: 7.21 };
const MIN_CHARGED_KG = 0.5;
const DAY_MS = 86400000;
const FLOW = ["ordered", "at_warehouse", "shipped", "delivered", "received"];

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const pos = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
};
const toMs = (v) => {
  if (v == null || v === "") return null;
  const ms = v instanceof Date ? v.getTime() : Date.parse(String(v));
  return Number.isFinite(ms) ? ms : null;
};

export function nextStatuses(status) {
  const cur = String(status || "");
  if (cur === "received" || cur === "cancelled") return [];
  const i = FLOW.indexOf(cur);
  if (i < 0) return [];
  const out = [];
  if (i < FLOW.length - 1) out.push(FLOW[i + 1]);
  out.push("cancelled");
  return out;
}

function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function etaFor(parcel, history, doorDays, cfg) {
  const door = pos(doorDays) ?? 7;
  const fallback = pos(cfg?.warehouse_days_default) ?? 7;
  const samples = [];
  for (const h of history || []) {
    const a = toMs(h.ordered_at);
    const b = toMs(h.shipped_at);
    if (a != null && b != null && b >= a) samples.push((b - a) / DAY_MS);
  }
  const warehouse = samples.length >= 3 ? median(samples) : fallback;
  const status = String(parcel?.status || "ordered");
  const shipped = toMs(parcel?.shipped_at);
  if ((status === "shipped" || status === "delivered" || status === "received") && shipped != null) {
    return { eta_date: new Date(shipped + door * DAY_MS).toISOString().slice(0, 10), label: "estimate" };
  }
  const ordered = toMs(parcel?.ordered_at);
  if (ordered == null) return { eta_date: null, label: "estimate" };
  return { eta_date: new Date(ordered + (warehouse + door) * DAY_MS).toISOString().slice(0, 10), label: "estimate" };
}

export function provisionalLanded(lines, model) {
  const m = {
    fixedCny: pos(model?.fixedCny) ?? FALLBACK_MODEL.fixedCny,
    perKgCny: pos(model?.perKgCny) ?? FALLBACK_MODEL.perKgCny,
    volumeFactor: pos(model?.volumeFactor) ?? FALLBACK_MODEL.volumeFactor,
    fxRate: pos(model?.fxRate) ?? FALLBACK_MODEL.fxRate,
  };
  const items = Array.isArray(lines) ? lines : [];
  const rawG = items.reduce((s, it) => s + num(it.unit_weight_g) * Math.max(num(it.qty), 0), 0);
  const chargedKg = (rawG * m.volumeFactor) / 1000;
  const shipCny = items.length ? m.fixedCny + m.perKgCny * Math.max(chargedKg, MIN_CHARGED_KG) : 0;
  const units = items.reduce((s, it) => s + num(it.qty), 0);
  const rows = items.map((it) => {
    const qty = Math.max(num(it.qty), 1);
    const weight = num(it.unit_weight_g);
    const shipPerUnitCny = rawG > 0 ? shipCny * (weight / rawG) : units > 0 ? shipCny / units : 0;
    const landedUsd = (num(it.unit_price_cny) + num(it.seller_freight_cny) / qty + shipPerUnitCny) / m.fxRate;
    const sell = pos(it.target_price_usd) ?? pos(it.sell_price_usd);
    return { id: it.id ?? null, product_id: it.product_id ?? null, landedUsd, marginUsd: sell != null ? sell - landedUsd : null };
  });
  return { shipCny, shipUsd: shipCny / m.fxRate, rows };
}

export function estimateVsActual(lines, cpiLines) {
  const actualByProduct = new Map();
  for (const c of cpiLines || []) {
    const actual = pos(c.actual_landed_usd) ?? pos(c.landed_cpi_usd);
    if (c.product_id && actual != null) actualByProduct.set(String(c.product_id), actual);
  }
  return (lines || []).map((line) => {
    const estimate = pos(line.provisional_landed_usd);
    const actual = line.product_id ? actualByProduct.get(String(line.product_id)) ?? null : null;
    return { product_id: line.product_id ?? null, estimate, actual, delta: estimate != null && actual != null ? actual - estimate : null };
  });
}

export function matchImportToIncoming(importMappings, openParcels) {
  const want = new Set((importMappings || []).map((m) => String(m.product_id || "")).filter(Boolean));
  let best = { parcel_id: null, overlap: 0 };
  for (const p of openParcels || []) {
    const ids = new Set([...(p.product_ids || []), ...((p.lines || []).map((l) => l.product_id))].filter(Boolean).map(String));
    let overlap = 0;
    for (const id of ids) if (want.has(id)) overlap += 1;
    if (overlap > best.overlap) best = { parcel_id: p.id, overlap };
  }
  return best;
}
