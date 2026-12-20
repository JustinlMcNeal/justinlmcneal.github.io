// KK Brain plan 66 listing diagnosis -- phase 8: title and description consumer.
// Pure filter over the plan 49 nightly text picks (buildNightlyCandidates). No Deno, no node:*, no network.
//   - Reviewed lever = reviewed_lever when review_status is confirmed or changed and reviewed_lever is set,
//     else the diagnosis lever (migration 20270256 contract; phase 7 review columns). Same rule for rank.
//   - Only listings whose reviewed lever is title or description are kept, ordered by reviewed diagnosis rank,
//     inside the existing candidate pool (content cap). The pick lever is forced to the reviewed lever.
//   - Missing diagnosis (no rows today, unreadable rows, or an active unprotected listing without a row)
//     holds the whole text run: no picks.
//   - Family freeze (evidence.family_frozen_levers / teach_only / excluded role) and one open experiment still hold.

import { normSku, FROZEN_COIN_CODES } from "./listingDiagnosisCore.ts";

export const TEXT_LEVERS_DIAGNOSED: readonly string[] = ["title", "description"];
const TEXT_FIELD: Record<string, "ebay_title" | "ebay_description"> = { title: "ebay_title", description: "ebay_description" };

export interface DiagnosisConsumerRow {
  sku: string;
  cause?: string | null;
  lever: string | null;
  rank: number | null;
  review_status?: string | null;
  reviewed_lever?: string | null;
  reviewed_rank?: number | null;
  ebay_item_group_key?: string | null;
  evidence?: Record<string, unknown> | null;
}

export interface ConsumerProduct {
  id: string;
  code?: string | null;
  ebay_sku?: string | null;
  ebay_status?: string | null;
  ebay_do_not_list?: boolean | null;
  site_only_backorder?: boolean | null;
  ebay_item_group_key?: string | null;
}

export interface TextPickLike {
  product_id: string;
  sku: string;
  lever: string;
  role: string;
}

const str = (v: unknown): string => String(v ?? "").trim();
const low = (v: unknown): string => str(v).toLowerCase();
const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
};
const arr = (v: unknown): string[] => Array.isArray(v) ? v.map((x) => normSku(x)).filter(Boolean) : [];
const lowArr = (v: unknown): string[] => Array.isArray(v) ? v.map((x) => low(x)).filter(Boolean) : [];
const reviewed = (r: DiagnosisConsumerRow): boolean => r.review_status === "confirmed" || r.review_status === "changed";

/** Reviewed lever per the phase 7 / migration contract; null = no lever (hold row). */
export function reviewedLever(r: DiagnosisConsumerRow): string | null {
  if (reviewed(r) && str(r.reviewed_lever)) return low(r.reviewed_lever);
  return low(r.lever) || null;
}

/** Reviewed rank per the same contract; falls back to the diagnosis rank. */
export function reviewedRank(r: DiagnosisConsumerRow): number {
  const rr = reviewed(r) ? num(r.reviewed_rank) : null;
  return rr ?? num(r.rank) ?? Number.MAX_SAFE_INTEGER;
}

function rowKeys(r: DiagnosisConsumerRow): string[] {
  const keys = new Set<string>([normSku(r.sku), ...arr(r.evidence?.variation_skus)]);
  if (str(r.ebay_item_group_key)) keys.add("GROUP:" + normSku(r.ebay_item_group_key));
  keys.delete("");
  return [...keys];
}

function productKeys(p: ConsumerProduct): string[] {
  const keys = [normSku(p.code), normSku(p.ebay_sku)].filter(Boolean);
  if (str(p.ebay_item_group_key)) keys.push("GROUP:" + normSku(p.ebay_item_group_key));
  return keys;
}

/** Protected listings get no diagnosis row by design (phase 6), so they are not "missing". */
function expectsDiagnosis(p: ConsumerProduct): boolean {
  if (str(p.ebay_status).toLowerCase() !== "active") return false;
  if (p.ebay_do_not_list !== false) return false;
  if (p.site_only_backorder === true) return false;
  const codes = [normSku(p.code), normSku(p.ebay_sku)];
  return !codes.some((c) => (FROZEN_COIN_CODES as readonly string[]).includes(c));
}

export interface TextDiagnosisIndex { byKey: Map<string, DiagnosisConsumerRow>; }

export function indexDiagnoses(rows: readonly DiagnosisConsumerRow[]): TextDiagnosisIndex {
  const byKey = new Map<string, DiagnosisConsumerRow>();
  for (const r of rows) for (const k of rowKeys(r)) if (!byKey.has(k)) byKey.set(k, r);
  return { byKey };
}

export function findDiagnosis(idx: TextDiagnosisIndex, p: ConsumerProduct): DiagnosisConsumerRow | null {
  for (const k of productKeys(p)) { const r = idx.byKey.get(k); if (r) return r; }
  return null;
}

/**
 * Hold check for the whole text run. rows null = diagnosis unreadable (table missing, read error).
 * Returns the hold reason, or null when the run may proceed.
 */
export function textDiagnosisHold(rows: readonly DiagnosisConsumerRow[] | null, products: readonly ConsumerProduct[]): { reason: string; missing: string[] } | null {
  if (rows === null) return { reason: "diagnosis_unreadable", missing: [] };
  if (!rows.length) return { reason: "no_diagnosis_today", missing: [] };
  const idx = indexDiagnoses(rows);
  const missing = products.filter((p) => expectsDiagnosis(p) && !findDiagnosis(idx, p)).map((p) => str(p.code) || str(p.ebay_sku));
  return missing.length ? { reason: "missing_diagnosis", missing } : null;
}

export interface DiagnosedTextPick extends TextPickLike {
  diagnosis_rank: number;
  reviewed_lever: string;
}

/**
 * Keep picks whose reviewed lever is title or description, force the pick lever to that reviewed lever,
 * drop family-frozen / teach-only / open-experiment diagnosis rows, order by reviewed diagnosis rank,
 * and keep the existing candidate pool size.
 */
export function applyTextDiagnosis<T extends TextPickLike>(
  picks: readonly T[],
  rows: readonly DiagnosisConsumerRow[],
  products: readonly ConsumerProduct[],
  pool: number,
): { picks: Array<T & DiagnosedTextPick>; skipped: Record<string, number> } {
  const idx = indexDiagnoses(rows);
  const prodById = new Map(products.map((p) => [str(p.id), p]));
  const skipped: Record<string, number> = {};
  const skip = (r: string) => { skipped[r] = (skipped[r] ?? 0) + 1; };
  const kept: Array<T & DiagnosedTextPick> = [];
  for (const p of picks) {
    const prod = prodById.get(str(p.product_id)) ?? { id: p.product_id, ebay_sku: p.sku, code: p.sku };
    const d = findDiagnosis(idx, prod) ?? idx.byKey.get(normSku(p.sku)) ?? null;
    if (!d) { skip("no_diagnosis_row"); continue; }
    const lever = reviewedLever(d);
    if (!lever || !TEXT_LEVERS_DIAGNOSED.includes(lever)) { skip("lever_" + (lever ?? "none")); continue; }
    const ev = d.evidence ?? {};
    if (lowArr(ev.family_frozen_levers).includes(lever)) { skip("family_freeze"); continue; }
    const role = low(ev.family_role);
    if (role === "teach_only" || role === "excluded") { skip("family_" + role); continue; }
    if (ev.open_experiment || d.cause === "open_experiment") { skip("open_experiment"); continue; }
    kept.push({ ...p, lever: TEXT_FIELD[lever], diagnosis_rank: reviewedRank(d), reviewed_lever: lever });
  }
  kept.sort((a, b) => a.diagnosis_rank - b.diagnosis_rank || a.sku.localeCompare(b.sku));
  return { picks: kept.slice(0, Math.max(0, Math.floor(pool))), skipped };
}
