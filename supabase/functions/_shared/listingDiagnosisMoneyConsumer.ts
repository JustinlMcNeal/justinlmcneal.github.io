// KK Brain plan 66 listing diagnosis -- phase 10: price, ads, Best Offer, site price consumer.
// Pure filter over the plan 54 nightly money picks (buildPriceNightlyCandidates). No Deno, no node:*, no network.
// Reuses the phase 8 reviewed-lever / reviewed-rank / hold rules (listingDiagnosisTextConsumer.ts).
//   - eBay pick: kept only when the reviewed lever is a money lever (price, ads, best_offer); the call lever is
//     forced to that reviewed lever (ebay_price / ebay_ads / ebay_best_offer), so price_auto_apply cannot pick another.
//   - Site pick (site_price): kept only when the same product is an active eBay listing that is also on the site
//     (diagnosis on_site, or products.is_active) and the reviewed lever is price (matching site price, CAUSES.md).
//     Site-only products have no diagnosis row and are skipped.
//   - Unlabeled profit (label_pending cause or note) does not open a profit-cause money write.
//   - Under-floor raise and thin-profit hold stay on the plan 65 write path (priceOfferOptimizeCore, unchanged).
//   - Family freeze (evidence.family_frozen_levers / teach_only / excluded role) and one open experiment still hold.
//   - Ordered by reviewed diagnosis rank (eBay before its matching site price), inside the existing candidate pool.
//   - Missing diagnosis (no rows today, unreadable rows, or an active unprotected listing without a row)
//     holds the whole money run: no picks.

import { normSku, PROFIT_CAUSES } from "./listingDiagnosisCore.ts";
import {
  findDiagnosis,
  indexDiagnoses,
  reviewedLever,
  reviewedRank,
  textDiagnosisHold,
  type ConsumerProduct,
  type DiagnosisConsumerRow,
} from "./listingDiagnosisTextConsumer.ts";

export { textDiagnosisHold as moneyDiagnosisHold };
export type { ConsumerProduct, DiagnosisConsumerRow };

export const MONEY_LEVERS_DIAGNOSED: readonly string[] = ["price", "ads", "best_offer"];
const EBAY_LEVER_FOR: Record<string, "ebay_price" | "ebay_ads" | "ebay_best_offer"> = {
  price: "ebay_price",
  ads: "ebay_ads",
  best_offer: "ebay_best_offer",
};

export interface MoneyDiagnosisRow extends DiagnosisConsumerRow {
  on_site?: boolean | null;
  label_status?: string | null;
  hold_reason?: string | null;
}

export interface MoneyProduct extends ConsumerProduct {
  is_active?: boolean | null;
}

export interface MoneyPickLike {
  product_id: string;
  sku: string;
  channel: "ebay" | "site";
  lever: string | null;
}

const str = (v: unknown): string => String(v ?? "").trim();
const low = (v: unknown): string => str(v).toLowerCase();
const lowArr = (v: unknown): string[] => Array.isArray(v) ? v.map((x) => low(x)).filter(Boolean) : [];

/** Newest sale label cost unknown: label_pending cause, pending label_status, or a label_pending hold note. */
export function isLabelPending(d: MoneyDiagnosisRow): boolean {
  if (low(d.cause) === "label_pending" || low(d.label_status) === "pending") return true;
  if (low(d.hold_reason).includes("label_pending")) return true;
  return lowArr(d.evidence?.hold_notes).some((n) => n.includes("label_pending"));
}

function onSite(d: MoneyDiagnosisRow, p: MoneyProduct | undefined): boolean {
  if (typeof d.on_site === "boolean") return d.on_site;
  return p?.is_active === true;
}

export interface DiagnosedMoneyPick {
  diagnosis_rank: number;
  reviewed_lever: string;
}

/**
 * Keep money picks that match the listing's reviewed money lever (site price only as the matching site price of a
 * reviewed price lever on a product also on the site), drop label-pending profit causes, family-frozen / teach-only /
 * open-experiment rows, order by reviewed diagnosis rank, and keep the existing candidate pool size.
 */
export function applyMoneyDiagnosis<T extends MoneyPickLike>(
  picks: readonly T[],
  rows: readonly MoneyDiagnosisRow[],
  products: readonly MoneyProduct[],
  pool: number,
): { picks: Array<T & DiagnosedMoneyPick>; skipped: Record<string, number> } {
  const idx = indexDiagnoses(rows);
  const prodById = new Map(products.map((p) => [str(p.id), p]));
  const skipped: Record<string, number> = {};
  const skip = (r: string) => { skipped[r] = (skipped[r] ?? 0) + 1; };
  const kept: Array<T & DiagnosedMoneyPick & { _site: number }> = [];
  for (const p of picks) {
    const prod = prodById.get(str(p.product_id));
    const d = (prod ? findDiagnosis(idx, prod) : null) ?? idx.byKey.get(normSku(p.sku)) ?? null;
    if (!d) { skip("no_diagnosis_row"); continue; }
    const lever = reviewedLever(d);
    if (!lever || !MONEY_LEVERS_DIAGNOSED.includes(lever)) { skip("lever_" + (lever ?? "none")); continue; }
    if (p.channel === "site") {
      if (lever !== "price") { skip("site_price_lever_" + lever); continue; }
      if (low(prod?.ebay_status) !== "active") { skip("site_only"); continue; }
      if (!onSite(d, prod)) { skip("site_price_not_on_site"); continue; }
    }
    if (isLabelPending(d) && (PROFIT_CAUSES as readonly string[]).includes(low(d.cause))) { skip("label_pending_profit"); continue; }
    const ev = d.evidence ?? {};
    if (lowArr(ev.family_frozen_levers).includes(lever)) { skip("family_freeze"); continue; }
    const role = low(ev.family_role);
    if (role === "teach_only" || role === "excluded") { skip("family_" + role); continue; }
    if (ev.open_experiment || d.cause === "open_experiment") { skip("open_experiment"); continue; }
    const callLever = p.channel === "site" ? "site_price" : EBAY_LEVER_FOR[lever];
    kept.push({ ...p, lever: callLever, diagnosis_rank: reviewedRank(d), reviewed_lever: lever, _site: p.channel === "site" ? 1 : 0 });
  }
  kept.sort((a, b) => a.diagnosis_rank - b.diagnosis_rank || a._site - b._site || str(a.sku).localeCompare(str(b.sku)));
  return { picks: kept.slice(0, Math.max(0, Math.floor(pool))).map(({ _site, ...rest }) => rest as unknown as T & DiagnosedMoneyPick), skipped };
}
