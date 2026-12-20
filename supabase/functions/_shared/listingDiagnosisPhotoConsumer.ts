// KK Brain plan 66 listing diagnosis -- phase 9: photo consumer.
// Pure filter over the plan 51 image_auto pick list. No Deno, no node:*, no network.
// Reuses the phase 8 reviewed-lever / reviewed-rank / hold rules (listingDiagnosisTextConsumer.ts).
//   - Only picks whose reviewed lever is photos are kept, ordered by reviewed diagnosis rank,
//     inside the existing nightly photo cap (MAX_WRITES_PER_NIGHT).
//   - Missing diagnosis (no rows today, unreadable rows, or an active unprotected listing without a row)
//     holds the whole photo run: no picks.
//   - Family freeze (evidence.family_frozen_levers / teach_only / excluded role) and one open experiment still hold.
//   - Matching site photo copy stays on the plan 51 write path (unchanged).

import { normSku } from "./listingDiagnosisCore.ts";
import {
  findDiagnosis,
  indexDiagnoses,
  reviewedLever,
  reviewedRank,
  textDiagnosisHold,
  type ConsumerProduct,
  type DiagnosisConsumerRow,
} from "./listingDiagnosisTextConsumer.ts";

export { textDiagnosisHold as photoDiagnosisHold };
export type { ConsumerProduct, DiagnosisConsumerRow };

export const PHOTO_LEVER_DIAGNOSED = "photos";

export interface PhotoPickLike {
  product_id: unknown;
  sku?: unknown;
}

const str = (v: unknown): string => String(v ?? "").trim();
const low = (v: unknown): string => str(v).toLowerCase();
const lowArr = (v: unknown): string[] => Array.isArray(v) ? v.map((x) => low(x)).filter(Boolean) : [];

export interface DiagnosedPhotoPick {
  diagnosis_rank: number;
  reviewed_lever: string;
}

/**
 * Keep picks whose reviewed lever is photos, drop family-frozen / teach-only / open-experiment diagnosis rows,
 * order by reviewed diagnosis rank, and keep at most the existing nightly photo cap.
 */
export function applyPhotoDiagnosis<T extends PhotoPickLike>(
  picks: readonly T[],
  rows: readonly DiagnosisConsumerRow[],
  products: readonly ConsumerProduct[],
  cap: number,
): { picks: Array<T & DiagnosedPhotoPick>; skipped: Record<string, number> } {
  const idx = indexDiagnoses(rows);
  const prodById = new Map(products.map((p) => [str(p.id), p]));
  const skipped: Record<string, number> = {};
  const skip = (r: string) => { skipped[r] = (skipped[r] ?? 0) + 1; };
  const kept: Array<T & DiagnosedPhotoPick> = [];
  for (const p of picks) {
    const prod = prodById.get(str(p.product_id)) ?? { id: str(p.product_id), ebay_sku: str(p.sku), code: str(p.sku) };
    const d = findDiagnosis(idx, prod) ?? idx.byKey.get(normSku(p.sku)) ?? null;
    if (!d) { skip("no_diagnosis_row"); continue; }
    const lever = reviewedLever(d);
    if (lever !== PHOTO_LEVER_DIAGNOSED) { skip("lever_" + (lever ?? "none")); continue; }
    const ev = d.evidence ?? {};
    if (lowArr(ev.family_frozen_levers).includes(lever)) { skip("family_freeze"); continue; }
    const role = low(ev.family_role);
    if (role === "teach_only" || role === "excluded") { skip("family_" + role); continue; }
    if (ev.open_experiment || d.cause === "open_experiment") { skip("open_experiment"); continue; }
    kept.push({ ...p, diagnosis_rank: reviewedRank(d), reviewed_lever: lever });
  }
  kept.sort((a, b) => a.diagnosis_rank - b.diagnosis_rank || str(a.sku).localeCompare(str(b.sku)));
  return { picks: kept.slice(0, Math.max(0, Math.floor(cap))), skipped };
}
