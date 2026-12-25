// KK Brain plan 61 (ebay-visibility-triage) phase 2 -- pure visibility triage rules.
// Cohort, lost-click ranking and cause/owner rules from phase 1 VISIBILITY-FINDINGS.md.
// Pure: no IO, no imports. Refuses do-not-list, backorder and frozen coins.
// Owners: 49 text, 51 photo, 54 price, 61 phase 5 category/aspects, 48 qty sync, none.

export type Cohort = "A" | "B" | "M";
export type Cause = "category" | "aspects" | "title_front" | "price" | "photo" | "policy" | "stock" | "other";
export type Owner = "49" | "51" | "54" | "61" | "48" | "none";

export interface TriageRow {
  sku?: string | null;
  impressions_30d?: number | null;
  views_30d?: number | null;
  ebay_do_not_list?: boolean | null;
  site_only_backorder?: boolean | null;
  gallery_image_count?: number | null;
  issue_flags?: string[] | string | null;
  ebay_qty?: number | null;
  site_stock?: number | null;
  is_new?: boolean | null;
  is_duplicate?: boolean | null;
  category_suspect?: boolean | null;
  missing_required_aspects?: number | null;
  price_high?: boolean | null;
}

export interface TriageResult {
  sku: string | null;
  verdict: "rank" | "refuse";
  cohort: Cohort | null;
  ctr: number | null;
  lost_clicks: number;
  cause: Cause | null;
  owner: Owner | null;
  reason: string;
  writes_listing: false;
}

export const COHORT_A_MIN = 500;
export const COHORT_B_MAX = 50;
export const BENCH_MIN_IMPRESSIONS = 100;
export const LOW_IMAGE_MAX = 3;
export const WINDOW_MIN_DAYS = 7;
export const FROZEN_SKUS: readonly string[] = ["KK-0025", "KK-0034", "KK-0034B", "KK-0054"];
// Phase 1 suspects (verify with get_item before any phase 5 fix).
export const CATEGORY_SUSPECTS: readonly string[] = ["KK-0018", "KK-0019", "KK-0009", "KK-0028", "KK-0099"];
export const ASPECT_SUSPECTS: readonly string[] = ["KK-0031", "KK-0029", "KK-0020", "KK-0051"];

const num = (v: unknown): number => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

export function normSku(sku: unknown): string {
  return typeof sku === "string" ? sku.trim().toUpperCase().replace(/_/g, "-") : "";
}

export function isFrozen(sku: unknown): boolean {
  return FROZEN_SKUS.includes(normSku(sku));
}

export function blockedReason(row: TriageRow): string | null {
  if (!normSku(row?.sku)) return "missing sku";
  if (row.ebay_do_not_list) return "do-not-list";
  if (row.site_only_backorder) return "backorder";
  if (isFrozen(row.sku)) return "frozen coin";
  return null;
}

export function cohortOf(impressions: unknown): Cohort {
  const i = num(impressions);
  if (i >= COHORT_A_MIN) return "A";
  if (i < COHORT_B_MAX) return "B";
  return "M";
}

export function ctrOf(row: TriageRow): number | null {
  const i = num(row?.impressions_30d);
  return i > 0 ? num(row.views_30d) / i : null;
}

// 75th percentile ctr of our own unblocked listings with >= 100 impressions; falls back to pooled ctr.
export function bestQuartileCtr(rows: TriageRow[]): number {
  const ok = (rows || []).filter((r) => !blockedReason(r));
  const ctrs = ok.filter((r) => num(r.impressions_30d) >= BENCH_MIN_IMPRESSIONS)
    .map((r) => ctrOf(r) as number).sort((a, b) => a - b);
  if (ctrs.length) {
    const pos = 0.75 * (ctrs.length - 1);
    const lo = Math.floor(pos), hi = Math.ceil(pos);
    return ctrs[lo] + (ctrs[hi] - ctrs[lo]) * (pos - lo);
  }
  const imp = ok.reduce((s, r) => s + num(r.impressions_30d), 0);
  return imp > 0 ? ok.reduce((s, r) => s + num(r.views_30d), 0) / imp : 0;
}

export function lostClicks(row: TriageRow, bench: number): number {
  return Math.max(Math.round(num(row?.impressions_30d) * num(bench)) - num(row?.views_30d), 0);
}

function hasFlag(row: TriageRow, flag: string): boolean {
  const f = row.issue_flags;
  if (Array.isArray(f)) return f.includes(flag);
  return typeof f === "string" && f.includes(flag);
}

function lowImage(row: TriageRow): boolean {
  if (hasFlag(row, "low_image_count")) return true;
  return row.gallery_image_count != null && num(row.gallery_image_count) <= LOW_IMAGE_MAX;
}

// Cause rules (phase 1): cohort A/M lose clicks -> photo, price, title front;
// cohort B is listing state -> stock, new/duplicate, category, aspects, photo, title front.
export function causeFor(row: TriageRow, bench: number): { cause: Cause; owner: Owner; reason: string } {
  const sku = normSku(row.sku);
  const cohort = cohortOf(row.impressions_30d);
  const ctr = ctrOf(row);
  const ebayQty = row.ebay_qty == null ? null : Number(row.ebay_qty);
  const siteStock = row.site_stock == null ? null : Number(row.site_stock);
  if (ebayQty === 0 && siteStock != null && siteStock > 0) return { cause: "stock", owner: "48", reason: "eBay qty 0 vs site stock " + siteStock + " (qty sync)" };
  if (ebayQty === 0 || siteStock === 0) return { cause: "stock", owner: "none", reason: "out of stock" };
  if (row.is_duplicate) return { cause: "other", owner: "none", reason: "duplicate listing" };
  if (cohort === "B") {
    if (row.is_new) return { cause: "other", owner: "none", reason: "new listing, too early" };
    if (row.category_suspect || CATEGORY_SUSPECTS.includes(sku)) return { cause: "category", owner: "61", reason: "looks miscategorised (verify with get_item)" };
    if (num(row.missing_required_aspects) > 0 || ASPECT_SUSPECTS.includes(sku)) return { cause: "aspects", owner: "61", reason: "required item specifics to check" };
    if (lowImage(row)) return { cause: "photo", owner: "51", reason: "low image count" };
    return { cause: "title_front", owner: "49", reason: "low impressions; title front" };
  }
  if (lowImage(row)) return { cause: "photo", owner: "51", reason: "low image count" };
  if (row.price_high) return { cause: "price", owner: "54", reason: "price above position" };
  if (ctr != null && num(bench) > 0 && ctr < num(bench) / 2) return { cause: "title_front", owner: "49", reason: "click-through under half of best quartile" };
  return { cause: "other", owner: "none", reason: "no fix signal" };
}

export function triageOne(row: TriageRow, bench: number): TriageResult {
  const sku = normSku(row?.sku) || null;
  const block = blockedReason(row || {});
  if (block) return { sku, verdict: "refuse", cohort: null, ctr: null, lost_clicks: 0, cause: null, owner: null, reason: block, writes_listing: false };
  const c = causeFor(row, bench);
  return { sku, verdict: "rank", cohort: cohortOf(row.impressions_30d), ctr: ctrOf(row), lost_clicks: lostClicks(row, bench), cause: c.cause, owner: c.owner, reason: c.reason, writes_listing: false };
}

// Ranked queue: refused rows dropped, sorted by lost clicks then impressions then sku.
export function rankQueue(rows: TriageRow[], opts: { limit?: number } = {}): { bench: number; queue: TriageResult[]; refused: TriageResult[] } {
  const bench = bestQuartileCtr(rows || []);
  const all = (rows || []).map((r) => ({ r, t: triageOne(r, bench) }));
  const refused = all.filter((x) => x.t.verdict === "refuse").map((x) => x.t);
  const queue = all.filter((x) => x.t.verdict === "rank")
    .sort((a, b) => b.t.lost_clicks - a.t.lost_clicks || num(b.r.impressions_30d) - num(a.r.impressions_30d) || String(a.t.sku).localeCompare(String(b.t.sku)))
    .map((x) => x.t);
  const limit = opts.limit && opts.limit > 0 ? opts.limit : queue.length;
  return { bench, queue: queue.slice(0, limit), refused };
}

export function windowOk(trafficDays: unknown): boolean {
  return num(trafficDays) >= WINDOW_MIN_DAYS;
}
