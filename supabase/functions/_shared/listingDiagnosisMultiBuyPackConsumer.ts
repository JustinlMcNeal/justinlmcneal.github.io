// KK Brain plan 66 listing diagnosis -- phase 12: multi-buy and pack handoff.
// Pure gate for the plan 58 multi-buy write (runQtyMultiBuyAuto, create_volume_discount) and the plan 53 pack create
// (runBundleCreateAuto). No Deno, no node:*, no network.
// Reuses the phase 8 reviewed-lever / reviewed-rank / hold rules (listingDiagnosisTextConsumer.ts).
//   - Plan 70 phase 6: multi-buy is store hygiene. A multi_buy candidate passes without a diagnosis row or lever, is not
//     held by a missing diagnosis, and is not held by an unrelated open experiment (brainQtyMultiBuyCore waits only for
//     open price / best_offer / ads). Family freeze (when a row exists), do-not-list, backorder and frozen coins still skip.
//   - A pack create proceeds only when the single's reviewed lever is pack. Other reviewed levers skip.
//   - Missing diagnosis (no rows today, unreadable rows, or an active unprotected listing without a row) holds every
//     pack write.
//   - Pack: family freeze (evidence.family_frozen_levers / teach_only / excluded role) and one open experiment still hold.
//   - Do-not-list, backorder and frozen coins are refused.
//   - Floor, pack profit check and the existing caps stay in the plan 58 / plan 53 paths (this gate only narrows).
//   - Qty sync / qty lower, revive and seller offers are NOT gated here; they keep their own paths.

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

export { textDiagnosisHold as multiBuyPackDiagnosisHold };
export type { ConsumerProduct, DiagnosisConsumerRow };

export const MULTI_BUY_PACK_LEVERS: readonly string[] = ["multi_buy", "pack"];
export type MultiBuyPackKind = "multi_buy" | "pack";

export interface MultiBuyPackCandidate {
  sku?: unknown;
  product_id?: unknown;
  /** "multi_buy" (plan 58 volume discount) or "pack" (plan 53 pack create). */
  kind: unknown;
}

export interface DiagnosedMultiBuyPack {
  diagnosis_rank: number;
  reviewed_lever: string;
  write_kind: MultiBuyPackKind;
  /** Plan 70: true for multi-buy hygiene (no diagnosis lever, no experiment). */
  hygiene?: boolean;
}

/** Plan 70: sort rank for a hygiene multi-buy candidate without a diagnosis row (after every ranked row). */
export const HYGIENE_UNRANKED = 1_000_000_000;

export interface MultiBuyPackGateResult<T> {
  held: { reason: string; missing: string[] } | null;
  writes: Array<T & DiagnosedMultiBuyPack>;
  skipped: Record<string, number>;
  /** Per-candidate skip reason, keyed by normalized sku (or product id when no sku). */
  skipBy: Record<string, string>;
}

const str = (v: unknown): string => String(v ?? "").trim();
const low = (v: unknown): string => str(v).toLowerCase();
const lowArr = (v: unknown): string[] => Array.isArray(v) ? v.map((x) => low(x)).filter(Boolean) : [];

export function multiBuyPackKind(kind: unknown): MultiBuyPackKind | null {
  const k = low(kind).replace(/[\s-]+/g, "_");
  if (k === "multi_buy" || k === "multibuy" || k === "volume_discount") return "multi_buy";
  if (k === "pack" || k === "bundle_pack" || k === "bundle") return "pack";
  return null;
}

/**
 * Gate multi-buy / pack write candidates against today's diagnosis.
 * held != null means no pack write may run (multi-buy hygiene still passes, plan 70). Writes are the allowed candidates in
 * reviewed diagnosis rank (hygiene multi-buy without a row sorts last). Caps are not applied here: the existing plan 58 / plan 53 caps still cut the list.
 */
export function gateMultiBuyPackWrites<T extends MultiBuyPackCandidate>(
  candidates: readonly T[],
  rows: readonly DiagnosisConsumerRow[] | null,
  products: readonly ConsumerProduct[],
): MultiBuyPackGateResult<T> {
  const skipped: Record<string, number> = {};
  const skipBy: Record<string, string> = {};
  const held0 = textDiagnosisHold(rows, products);
  const held = held0 || !rows ? held0 ?? { reason: "diagnosis_unreadable", missing: [] } : null;

  const idx = indexDiagnoses(rows ?? []);
  const prodById = new Map(products.map((p) => [str(p.id), p]));
  const prodBySku = new Map<string, ConsumerProduct>();
  for (const p of products) for (const k of [normSku(p.code), normSku(p.ebay_sku)]) if (k && !prodBySku.has(k)) prodBySku.set(k, p);
  const kept: Array<T & DiagnosedMultiBuyPack> = [];

  for (const c of candidates) {
    const prod = (c.product_id !== undefined && c.product_id !== null ? prodById.get(str(c.product_id)) : undefined) ?? prodBySku.get(normSku(c.sku));
    const sku = normSku(c.sku) || normSku(prod?.code);
    const key = sku || str(c.product_id);
    const skip = (r: string) => { skipped[r] = (skipped[r] ?? 0) + 1; skipBy[key] = r; };
    if (prod && (prod.ebay_do_not_list !== false || prod.site_only_backorder === true)) { skip("protected"); continue; }
    if ((sku && isFrozen(sku)) || (prod && (isFrozen(prod.code) || isFrozen(prod.ebay_sku)))) { skip("frozen_coin"); continue; }
    const kind = multiBuyPackKind(c.kind);
    if (!kind) { skip("not_multi_buy_or_pack"); continue; }
    const d = (prod ? findDiagnosis(idx, prod) : null) ?? (sku ? idx.byKey.get(sku) : undefined) ?? null;
    if (kind === "multi_buy") {
      // Plan 70: hygiene -- no lever, hold, or open-experiment check here; family freeze still applies when a row exists.
      const ev = d?.evidence ?? {};
      if (lowArr(ev.family_frozen_levers).includes("multi_buy")) { skip("family_freeze"); continue; }
      const role = low(ev.family_role);
      if (role === "teach_only" || role === "excluded") { skip("family_" + role); continue; }
      kept.push({ ...c, diagnosis_rank: d ? reviewedRank(d) : HYGIENE_UNRANKED, reviewed_lever: "multi_buy", write_kind: kind, hygiene: true });
      continue;
    }
    if (held) { skip("diagnosis_hold"); continue; }
    if (!d) { skip("no_diagnosis_row"); continue; }
    const lever = reviewedLever(d);
    if (lever !== kind) { skip("lever_" + (lever ?? "none")); continue; }
    const ev = d.evidence ?? {};
    if (lowArr(ev.family_frozen_levers).includes(lever)) { skip("family_freeze"); continue; }
    const role = low(ev.family_role);
    if (role === "teach_only" || role === "excluded") { skip("family_" + role); continue; }
    if (ev.open_experiment || d.cause === "open_experiment") { skip("open_experiment"); continue; }
    kept.push({ ...c, diagnosis_rank: reviewedRank(d), reviewed_lever: lever, write_kind: kind });
  }
  kept.sort((a, b) => a.diagnosis_rank - b.diagnosis_rank || str(a.sku).localeCompare(str(b.sku)));
  return { held, writes: kept, skipped, skipBy };
}

/** Single-write check: proceed only when the candidate survives the gate. */
export function multiBuyPackWriteAllowed<T extends MultiBuyPackCandidate>(
  candidate: T,
  rows: readonly DiagnosisConsumerRow[] | null,
  products: readonly ConsumerProduct[],
): { allow: boolean; reason: string | null; diagnosis_rank: number | null } {
  const r = gateMultiBuyPackWrites([candidate], rows, products);
  if (r.writes.length) return { allow: true, reason: null, diagnosis_rank: r.writes[0].diagnosis_rank };
  if (r.held && multiBuyPackKind(candidate.kind) === "pack") return { allow: false, reason: "held:" + r.held.reason, diagnosis_rank: null };
  if (r.writes.length) return { allow: true, reason: null, diagnosis_rank: r.writes[0].diagnosis_rank };
  return { allow: false, reason: Object.values(r.skipBy)[0] ?? "skipped", diagnosis_rank: null };
}

/** Eastern date (YYYY-MM-DD) used as diag_date by the 3:15 AM ET diagnosis. */
export function diagnosisEasternDate(nowMs: number): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(nowMs));
}

export const DIAGNOSIS_SELECT = "sku, cause, lever, rank, review_status, reviewed_lever, reviewed_rank, ebay_item_group_key, evidence";

/** Today's diagnosis rows through an injected Supabase client. Null = unreadable (fail closed: the writes hold). */
// deno-lint-ignore no-explicit-any
export async function loadMultiBuyPackDiagnoses(sb: any, diagDate: string): Promise<DiagnosisConsumerRow[] | null> {
  try {
    const r = await sb.from("brain_listing_diagnoses").select(DIAGNOSIS_SELECT).eq("diag_date", diagDate).limit(5000);
    if (r.error) return null;
    return (r.data ?? []) as DiagnosisConsumerRow[];
  } catch {
    return null;
  }
}
