// KK Brain plan 66 listing diagnosis -- phase 11: category and specifics consumer.
// Pure gate for the plan 61 category / item-specifics write path. No Deno, no node:*, no network.
// Plan 61 has no automated writer: its pulse "visibility" mode is propose-only (listing_write false) and runs at
// 2:15 AM ET, before the 3:15 AM diagnosis, so that clock is left unchanged. The plan 61 writes themselves go
// through ebay-manage-listing (runbook: max 2 listings per day, 6 total, one change per listing). This module is
// the check a plan 61 category / specifics write runs first.
// Reuses the phase 8 reviewed-lever / reviewed-rank / hold rules (listingDiagnosisTextConsumer.ts).
//   - A write proceeds only when the listing's reviewed lever is the matching one: category write needs
//     reviewed lever category; specifics (aspects) write needs reviewed lever item_specifics.
//   - Other reviewed levers skip. Missing diagnosis (no rows today, unreadable rows, or an active unprotected
//     listing without a row) holds every category / specifics write.
//   - Family freeze (evidence.family_frozen_levers / teach_only / excluded role) and one open experiment still hold.
//   - Do-not-list, backorder and frozen coins are refused (plan 61 refusal).
//   - Ordered by reviewed diagnosis rank, inside the existing plan 61 caps.

import { normSku } from "./listingDiagnosisCore.ts";
import { isFrozen } from "./visibilityTriage.ts";
import {
  findDiagnosis,
  indexDiagnoses,
  reviewedLever,
  reviewedRank,
  textDiagnosisHold,
  type ConsumerProduct,
  type DiagnosisConsumerRow,
} from "./listingDiagnosisTextConsumer.ts";

export { textDiagnosisHold as categoryDiagnosisHold };
export type { ConsumerProduct, DiagnosisConsumerRow };

export const PLAN61_CATEGORY_DAILY_CAP = 2;
export const PLAN61_CATEGORY_TOTAL_CAP = 6;
export const CATEGORY_SPECIFICS_LEVERS: readonly string[] = ["category", "item_specifics"];

export type CategoryWriteKind = "category" | "item_specifics";

export interface CategoryWriteCandidate {
  sku: unknown;
  product_id?: unknown;
  /** What the write changes: "category" or "item_specifics" (plan 61 "aspects"). */
  kind: unknown;
}

const str = (v: unknown): string => String(v ?? "").trim();
const low = (v: unknown): string => str(v).toLowerCase();
const lowArr = (v: unknown): string[] => Array.isArray(v) ? v.map((x) => low(x)).filter(Boolean) : [];
const int = (v: unknown): number => { const n = Number(v); return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0; };

/** Plan 61 cause names -> diagnosis lever names. Null for anything that is not a category / specifics write. */
export function writeKind(kind: unknown): CategoryWriteKind | null {
  const k = low(kind);
  if (k === "category") return "category";
  if (k === "aspects" || k === "item_specifics" || k === "specifics") return "item_specifics";
  return null;
}

/** Remaining plan 61 writes: min(2 - written today, 6 - written total), never below 0. Unknown counts = 0 left. */
export function plan61Remaining(writtenToday: unknown, writtenTotal: unknown): number {
  if (writtenToday === null || writtenToday === undefined || writtenTotal === null || writtenTotal === undefined) return 0;
  const t = Number(writtenToday), a = Number(writtenTotal);
  if (!Number.isFinite(t) || !Number.isFinite(a)) return 0;
  return Math.max(0, Math.min(PLAN61_CATEGORY_DAILY_CAP - int(t), PLAN61_CATEGORY_TOTAL_CAP - int(a)));
}

export interface CategoryCapState {
  writtenToday: unknown;
  writtenTotal: unknown;
  /** SKUs that already had their one plan 61 change. */
  changedSkus?: readonly unknown[];
}

export interface DiagnosedCategoryWrite {
  diagnosis_rank: number;
  reviewed_lever: string;
  write_kind: CategoryWriteKind;
}

export interface CategoryGateResult<T> {
  held: { reason: string; missing: string[] } | null;
  writes: Array<T & DiagnosedCategoryWrite>;
  skipped: Record<string, number>;
  remaining: number;
}

/**
 * Gate plan 61 category / specifics write candidates against today's diagnosis.
 * held != null means no write may run. Otherwise writes are the allowed candidates in reviewed diagnosis rank,
 * cut to the remaining plan 61 cap.
 */
export function gateCategorySpecificsWrites<T extends CategoryWriteCandidate>(
  candidates: readonly T[],
  rows: readonly DiagnosisConsumerRow[] | null,
  products: readonly ConsumerProduct[],
  caps: CategoryCapState,
): CategoryGateResult<T> {
  const skipped: Record<string, number> = {};
  const skip = (r: string) => { skipped[r] = (skipped[r] ?? 0) + 1; };
  const remaining = plan61Remaining(caps?.writtenToday, caps?.writtenTotal);
  const held = textDiagnosisHold(rows, products);
  if (held || !rows) return { held: held ?? { reason: "diagnosis_unreadable", missing: [] }, writes: [], skipped, remaining };

  const idx = indexDiagnoses(rows);
  const prodById = new Map(products.map((p) => [str(p.id), p]));
  const prodBySku = new Map<string, ConsumerProduct>();
  for (const p of products) for (const k of [normSku(p.code), normSku(p.ebay_sku)]) if (k && !prodBySku.has(k)) prodBySku.set(k, p);
  const changed = new Set((caps?.changedSkus ?? []).map((s) => normSku(s)).filter(Boolean));
  const seen = new Set<string>();
  const kept: Array<T & DiagnosedCategoryWrite> = [];

  for (const c of candidates) {
    const sku = normSku(c.sku);
    const prod = (c.product_id !== undefined ? prodById.get(str(c.product_id)) : undefined) ?? prodBySku.get(sku);
    if (prod && (prod.ebay_do_not_list !== false || prod.site_only_backorder === true)) { skip("protected"); continue; }
    if (isFrozen(sku) || (prod && (isFrozen(prod.code) || isFrozen(prod.ebay_sku)))) { skip("frozen_coin"); continue; }
    const kind = writeKind(c.kind);
    if (!kind) { skip("not_category_or_specifics"); continue; }
    const d = (prod ? findDiagnosis(idx, prod) : null) ?? idx.byKey.get(sku) ?? null;
    if (!d) { skip("no_diagnosis_row"); continue; }
    const lever = reviewedLever(d);
    if (lever !== kind) { skip("lever_" + (lever ?? "none")); continue; }
    const ev = d.evidence ?? {};
    if (lowArr(ev.family_frozen_levers).includes(lever)) { skip("family_freeze"); continue; }
    const role = low(ev.family_role);
    if (role === "teach_only" || role === "excluded") { skip("family_" + role); continue; }
    if (ev.open_experiment || d.cause === "open_experiment") { skip("open_experiment"); continue; }
    const listingKey = str(d.ebay_item_group_key) ? "GROUP:" + normSku(d.ebay_item_group_key) : (str(d.sku) ? normSku(d.sku) : sku);
    if (changed.has(listingKey) || changed.has(sku)) { skip("one_change_per_listing"); continue; }
    if (seen.has(listingKey)) { skip("one_change_per_listing"); continue; }
    seen.add(listingKey);
    kept.push({ ...c, diagnosis_rank: reviewedRank(d), reviewed_lever: lever, write_kind: kind });
  }
  kept.sort((a, b) => a.diagnosis_rank - b.diagnosis_rank || str(a.sku).localeCompare(str(b.sku)));
  return { held: null, writes: kept.slice(0, remaining), skipped, remaining };
}

/** Single-write check: proceed only when the candidate survives the gate (and fits the caps). */
export function categorySpecificsWriteAllowed<T extends CategoryWriteCandidate>(
  candidate: T,
  rows: readonly DiagnosisConsumerRow[] | null,
  products: readonly ConsumerProduct[],
  caps: CategoryCapState,
): { allow: boolean; reason: string | null; diagnosis_rank: number | null } {
  const r = gateCategorySpecificsWrites([candidate], rows, products, caps);
  if (r.held) return { allow: false, reason: "held:" + r.held.reason, diagnosis_rank: null };
  if (r.writes.length) return { allow: true, reason: null, diagnosis_rank: r.writes[0].diagnosis_rank };
  const why = Object.keys(r.skipped)[0] ?? (r.remaining === 0 ? "plan61_cap" : "skipped");
  return { allow: false, reason: why, diagnosis_rank: null };
}

