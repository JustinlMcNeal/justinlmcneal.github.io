/**
 * KK Brain SKU score — first-party DB loader + writer (brain/06-sku-score phase 6).
 *
 * Reads first-party tables/views only (no marketplace calls), feeds the pure
 * core in brainScoreCore.ts, and (unless dry_run) writes brain_sku_scores,
 * brain_sku_score_history, prunes orphan SKUs, and logs ONE light summary
 * decision (actor sku-score, approved -> acted, NOT is_test).
 *
 * Imports: ./brainScoreCore.ts, ./brainLog.ts, and a type-only SupabaseClient.
 * No Node builtin imports and no runtime CDN imports, so Node 24 can import
 * this file directly (types are erased) as well as the edge runtime.
 *
 * Fail-safe: any required source read error, or an empty products table,
 * returns { ok: false, error } and writes nothing.
 */

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  COEFFICIENTS_VERSION,
  computeSkuScores,
  type ScoreBundleRule,
  type ScoreOrderMeta,
  type ScoreProduct,
  type ScoreSalesLine,
  type ScoreVariantStock,
  scoreDistribution,
  scoreKey,
  type SkuScoreRow,
  validateScoreRow,
} from "./brainScoreCore.ts";
import { insertDecision, transitionDecision } from "./brainLog.ts";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const DAY_MS = 86_400_000;
const PAGE_SIZE = 1000;
const IN_CHUNK = 150;
const WRITE_CHUNK = 500;
const MAX_PAGES = 200; // 200k rows: hard stop against a runaway loop
export const SCORE_STALE_WARN_HOURS = 48;
export const SCORE_STALE_FALLBACK_HOURS = 168;
export const SKU_SCORE_ACTOR = "sku-score";
const HISTORY_PLATFORMS = new Set(["overall", "ebay"]);
const HISTORY_STATES = new Set(["scored", "excluded"]);

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

type Row = Record<string, unknown>;

function errText(e: unknown): string {
  if (!e) return "unknown error";
  if (typeof e === "object" && e && "message" in e) return String((e as { message?: unknown }).message);
  return String(e);
}

function str(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const s = String(v);
  return s === "" ? null : s;
}

function numOrNull(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

function boolOrNull(v: unknown): boolean | null {
  if (v === true || v === false) return v;
  return null;
}

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

function norm(s: unknown): string {
  return String(s ?? "").trim().toLowerCase();
}

/** America/New_York calendar date (YYYY-MM-DD), same as brainPulseUtils.easternDateKey. */
export function easternScoreDate(d: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** YYYY-MM-DD minus n calendar days (pure date math, no TZ drift). */
export function shiftDateKey(dateKey: string, days: number): string {
  const t = Date.parse(dateKey + "T12:00:00Z");
  return new Date(t + days * DAY_MS).toISOString().slice(0, 10);
}

class SourceError extends Error {}

function must<T>(label: string, res: { data: T | null; error: unknown }): T {
  if (res.error) throw new SourceError(label + ": " + errText(res.error));
  return (res.data ?? ([] as unknown as T)) as T;
}

// deno-lint-ignore no-explicit-any
type QueryFactory = () => any;

/**
 * Paginated .range() read. The factory must apply a deterministic ORDER BY
 * (unique tie-breakers) so pages never overlap or drift.
 */
async function readAllPages(label: string, factory: QueryFactory): Promise<Row[]> {
  const out: Row[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const from = page * PAGE_SIZE;
    const res = await factory().range(from, from + PAGE_SIZE - 1);
    const rows = must<Row[]>(label, res);
    out.push(...rows);
    if (rows.length < PAGE_SIZE) return out;
  }
  throw new SourceError(label + ": exceeded " + MAX_PAGES + " pages");
}

/** 150-ID chunked .in() read; each chunk is itself paginated for safety. */
async function readInChunks(
  label: string,
  ids: string[],
  factory: (chunkIds: string[]) => ReturnType<QueryFactory>,
): Promise<Row[]> {
  const out: Row[] = [];
  for (const ids_ of chunk(ids, IN_CHUNK)) {
    out.push(...(await readAllPages(label, () => factory(ids_))));
  }
  return out;
}

// ---------------------------------------------------------------------------
// Load
// ---------------------------------------------------------------------------

export type SkuScoreSources = {
  products: ScoreProduct[];
  salesLines: ScoreSalesLine[];
  orders: ScoreOrderMeta[];
  variants: ScoreVariantStock[];
  bundleRules: ScoreBundleRule[];
  prevScores: Record<string, number | null>;
  scores7d: Record<string, number | null>;
  existingSkus: string[];
  counts: Record<string, number>;
};

/** Reads every first-party source. Throws SourceError on any read error. */
export async function loadSkuScoreSources(
  sb: SupabaseClient,
  now: Date,
  scoreDate: string,
): Promise<SkuScoreSources> {
  // 1. products (all, active + inactive; core handles inactive).
  const productRows = await readAllPages("products", () =>
    sb
      .from("products")
      .select(
        "id, code, name, is_active, created_at, ebay_status, ebay_sku, ebay_offer_id, ebay_listing_id, ebay_category_id, ebay_price_cents, ebay_volume_promo_id, ebay_do_not_list",
      )
      .order("id", { ascending: true })
  );

  // 2. product_variants (bundle side + component side mapping).
  const variantRows = await readAllPages("product_variants", () =>
    sb
      .from("product_variants")
      .select("id, product_id, sku, option_value, is_active")
      .order("id", { ascending: true })
  );

  // 3. product_gallery_images (active count per product, as v_ebay_listing_workspace).
  const galleryRows = await readAllPages("product_gallery_images", () =>
    sb
      .from("product_gallery_images")
      .select("id, product_id, is_active")
      .order("id", { ascending: true })
  );

  // 4. ebay_listing_inventory_cache (MIN(created_at) per product for 14d grace).
  const cacheRows = await readAllPages("ebay_listing_inventory_cache", () =>
    sb
      .from("ebay_listing_inventory_cache")
      .select("id, product_id, created_at")
      .order("id", { ascending: true })
  );

  // 5. v_inventory_channel_sync_candidates (per-variant sellable + eBay qty).
  const stockRows = await readAllPages("v_inventory_channel_sync_candidates", () =>
    sb
      .from("v_inventory_channel_sync_candidates")
      .select("variant_id, product_id, available_qty_nonneg, ebay_current_qty, is_active")
      .order("variant_id", { ascending: true })
  );

  // 6. inventory_bundle_rules (virtual bundles only).
  const ruleRows = await readAllPages("inventory_bundle_rules", () =>
    sb
      .from("inventory_bundle_rules")
      .select("id, bundle_variant_id, component_variant_id, component_qty, rule_type, is_active")
      .order("id", { ascending: true })
  );

  // 7. v_ebay_product_recent_sales, 90d, deterministic order.
  const since = new Date(now.getTime() - 90 * DAY_MS).toISOString();
  const salesRows = await readAllPages("v_ebay_product_recent_sales", () =>
    sb
      .from("v_ebay_product_recent_sales")
      .select("product_code, kk_order_id, sold_at, quantity, variant_title")
      .gte("sold_at", since)
      .order("sold_at", { ascending: false })
      .order("kk_order_id", { ascending: true })
      .order("product_code", { ascending: true })
      .order("variant_title", { ascending: true, nullsFirst: true })
  );

  const salesLines: ScoreSalesLine[] = [];
  for (const r of salesRows) {
    const code = str(r.product_code);
    const oid = str(r.kk_order_id);
    const soldAt = str(r.sold_at);
    if (!code || !oid || !soldAt) continue;
    salesLines.push({
      product_code: code,
      kk_order_id: oid,
      sold_at: soldAt,
      quantity: numOrNull(r.quantity) ?? 0,
      variant_title: str(r.variant_title),
    });
  }
  const orderIds = [...new Set(salesLines.map((l) => l.kk_order_id))].sort();

  // 8. v_ebay_order_profit (deduped by kk_order_id, prefer settled).
  const profitRows = orderIds.length
    ? await readInChunks("v_ebay_order_profit", orderIds, (ids) =>
      sb
        .from("v_ebay_order_profit")
        .select("kk_order_id, stripe_checkout_session_id, finance_status, ebay_net_profit_cents")
        .in("kk_order_id", ids)
        .order("kk_order_id", { ascending: true })
        .order("stripe_checkout_session_id", { ascending: true })
    )
    : [];

  // 9. orders_raw (refund fields + kk_order_id -> stripe_checkout_session_id bridge).
  const orderRawRows = orderIds.length
    ? await readInChunks("orders_raw", orderIds, (ids) =>
      sb
        .from("orders_raw")
        .select("stripe_checkout_session_id, kk_order_id, refund_status, refund_reason, refund_amount_cents")
        .in("kk_order_id", ids)
        .order("kk_order_id", { ascending: true })
        .order("stripe_checkout_session_id", { ascending: true })
    )
    : [];

  const sessionsByOrder = new Map<string, Set<string>>();
  const addSession = (oid: string | null, sid: string | null) => {
    if (!oid || !sid) return;
    let s = sessionsByOrder.get(oid);
    if (!s) sessionsByOrder.set(oid, (s = new Set()));
    s.add(sid);
  };
  for (const r of orderRawRows) addSession(str(r.kk_order_id), str(r.stripe_checkout_session_id));
  for (const r of profitRows) addSession(str(r.kk_order_id), str(r.stripe_checkout_session_id));
  const sessionIds = [...new Set([...sessionsByOrder.values()].flatMap((s) => [...s]))].sort();

  // 10. line_items_raw: hop 2 — any unmapped (product_id IS NULL) line per session.
  const unmappedRows = sessionIds.length
    ? await readInChunks("line_items_raw", sessionIds, (ids) =>
      sb
        .from("line_items_raw")
        .select("stripe_checkout_session_id")
        .in("stripe_checkout_session_id", ids)
        .is("product_id", null)
        .order("stripe_checkout_session_id", { ascending: true })
    )
    : [];
  const unmappedSessions = new Set(unmappedRows.map((r) => str(r.stripe_checkout_session_id)).filter(Boolean) as string[]);

  // 11. current scores (delta_prev) + history within 7 ET days (delta_7d).
  const currentRows = await readAllPages("brain_sku_scores", () =>
    sb
      .from("brain_sku_scores")
      .select("sku, platform, score")
      .order("sku", { ascending: true })
      .order("platform", { ascending: true })
  );
  const d7 = shiftDateKey(scoreDate, -7);
  const historyRows = await readAllPages("brain_sku_score_history", () =>
    sb
      .from("brain_sku_score_history")
      .select("sku, platform, score, score_date")
      .gte("score_date", d7)
      .lt("score_date", scoreDate)
      .order("score_date", { ascending: true })
      .order("sku", { ascending: true })
      .order("platform", { ascending: true })
  );

  // ---- Assemble products ----
  const galleryCount = new Map<string, number>();
  for (const g of galleryRows) {
    const pid = str(g.product_id);
    if (!pid || g.is_active !== true) continue;
    galleryCount.set(pid, (galleryCount.get(pid) ?? 0) + 1);
  }
  const cacheMin = new Map<string, string>();
  for (const c of cacheRows) {
    const pid = str(c.product_id);
    const at = str(c.created_at);
    if (!pid || !at) continue;
    const prev = cacheMin.get(pid);
    if (!prev || Date.parse(at) < Date.parse(prev)) cacheMin.set(pid, at);
  }
  const products: ScoreProduct[] = [];
  for (const p of productRows) {
    const id = str(p.id);
    const code = str(p.code);
    if (!id || !code) continue;
    products.push({
      id,
      code,
      name: str(p.name),
      is_active: boolOrNull(p.is_active),
      created_at: str(p.created_at),
      ebay_status: str(p.ebay_status),
      ebay_sku: str(p.ebay_sku),
      ebay_offer_id: str(p.ebay_offer_id),
      ebay_listing_id: str(p.ebay_listing_id),
      ebay_category_id: str(p.ebay_category_id),
      ebay_price_cents: numOrNull(p.ebay_price_cents),
      ebay_volume_promo_id: str(p.ebay_volume_promo_id),
      // Fail closed: only a literal false lets eBay score (core rule).
      ebay_do_not_list: boolOrNull(p.ebay_do_not_list),
      gallery_count: galleryCount.get(id) ?? 0,
      ebay_cache_created_at: cacheMin.get(id) ?? null,
    });
  }

  // ---- Variants / stock ----
  const variantById = new Map<string, { product_id: string; option_value: string | null; sku: string | null; is_active: boolean | null }>();
  for (const v of variantRows) {
    const id = str(v.id);
    const pid = str(v.product_id);
    if (!id || !pid) continue;
    variantById.set(id, { product_id: pid, option_value: str(v.option_value), sku: str(v.sku), is_active: boolOrNull(v.is_active) });
  }
  const variants: ScoreVariantStock[] = [];
  for (const s of stockRows) {
    const pid = str(s.product_id);
    if (!pid || s.is_active === false) continue;
    variants.push({
      product_id: pid,
      variant_id: str(s.variant_id),
      available_qty_nonneg: numOrNull(s.available_qty_nonneg) ?? 0,
      ebay_current_qty: numOrNull(s.ebay_current_qty),
    });
  }

  // ---- Bundle rules: virtual_bundle only, mapped variant -> product. ----
  // Core groups per (bundle_variant_id, component_product_id) first and
  // matches sales variant_title to the bundle variant title, else averages
  // across distinct bundle variants, so multi-variant bundles never multiply.
  const salesTitlesByCode = new Map<string, Set<string>>();
  for (const l of salesLines) {
    if (!l.variant_title) continue;
    let s = salesTitlesByCode.get(l.product_code);
    if (!s) salesTitlesByCode.set(l.product_code, (s = new Set()));
    s.add(norm(l.variant_title));
  }
  const codeById = new Map(products.map((p) => [p.id, p.code] as const));
  const bundleRules: ScoreBundleRule[] = [];
  for (const r of ruleRows) {
    if (norm(r.rule_type) !== "virtual_bundle") continue;
    const bvid = str(r.bundle_variant_id);
    const cvid = str(r.component_variant_id);
    if (!bvid || !cvid) continue;
    const bv = variantById.get(bvid);
    const cv = variantById.get(cvid);
    if (!bv || !cv) continue;
    // Title used to match v_ebay_product_recent_sales.variant_title:
    // prefer option_value, fall back to the variant sku if that is what sales carry.
    const titles = salesTitlesByCode.get(codeById.get(bv.product_id) ?? "") ?? new Set<string>();
    let title = bv.option_value;
    if (bv.sku && !(title && titles.has(norm(title))) && titles.has(norm(bv.sku))) title = bv.sku;
    bundleRules.push({
      bundle_variant_id: bvid,
      bundle_product_id: bv.product_id,
      bundle_variant_title: title,
      component_product_id: cv.product_id,
      component_qty: numOrNull(r.component_qty) ?? 1,
      is_active: r.is_active === false || bv.is_active === false ? false : true,
    });
  }

  // ---- Orders: profit (deduped, settled preferred) + refunds + unmapped. ----
  const profitByOrder = new Map<string, Row>();
  const settled = (fs: unknown) => {
    const s = norm(fs);
    return s === "complete" || s === "estimated_no_ad_fee";
  };
  for (const r of profitRows) {
    const oid = str(r.kk_order_id);
    if (!oid) continue;
    const prev = profitByOrder.get(oid);
    if (!prev || (!settled(prev.finance_status) && settled(r.finance_status))) profitByOrder.set(oid, r);
  }
  const refundByOrder = new Map<string, Row>();
  for (const r of orderRawRows) {
    const oid = str(r.kk_order_id);
    if (!oid) continue;
    const prev = refundByOrder.get(oid);
    const hasRefund = (x: Row | undefined) => !!x && (str(x.refund_status) !== null || (numOrNull(x.refund_amount_cents) ?? 0) > 0);
    if (!prev || (!hasRefund(prev) && hasRefund(r))) refundByOrder.set(oid, r);
  }
  const orders: ScoreOrderMeta[] = orderIds.map((oid) => {
    const pr = profitByOrder.get(oid);
    const rr = refundByOrder.get(oid);
    const sessions = sessionsByOrder.get(oid) ?? new Set<string>();
    let unmapped = false;
    for (const sid of sessions) if (unmappedSessions.has(sid)) unmapped = true;
    return {
      kk_order_id: oid,
      finance_status: pr ? str(pr.finance_status) : null,
      ebay_net_profit_cents: pr ? numOrNull(pr.ebay_net_profit_cents) : null,
      refund_status: rr ? str(rr.refund_status) : null,
      refund_reason: rr ? str(rr.refund_reason) : null,
      refund_amount_cents: rr ? numOrNull(rr.refund_amount_cents) : null,
      has_unmapped_line: unmapped,
    };
  });

  // ---- Deltas ----
  const prevScores: Record<string, number | null> = {};
  const existing = new Set<string>();
  for (const r of currentRows) {
    const sku = str(r.sku);
    const plat = str(r.platform);
    if (!sku || !plat) continue;
    existing.add(sku);
    prevScores[scoreKey(sku, plat)] = numOrNull(r.score);
  }
  // Earliest history row inside the 7-day window = closest to "7 days ago".
  const scores7d: Record<string, number | null> = {};
  for (const r of historyRows) {
    const sku = str(r.sku);
    const plat = str(r.platform);
    if (!sku || !plat) continue;
    const k = scoreKey(sku, plat);
    if (!(k in scores7d)) scores7d[k] = numOrNull(r.score);
  }

  return {
    products,
    salesLines,
    orders,
    variants,
    bundleRules,
    prevScores,
    scores7d,
    existingSkus: [...existing].sort(),
    counts: {
      products: products.length,
      product_variants: variantRows.length,
      gallery_rows: galleryRows.length,
      cache_rows: cacheRows.length,
      stock_rows: variants.length,
      virtual_bundle_rules: bundleRules.length,
      sales_lines_90d: salesLines.length,
      orders_90d: orderIds.length,
      profit_rows: profitByOrder.size,
      orders_raw_rows: refundByOrder.size,
      unmapped_sessions: unmappedSessions.size,
      prev_score_rows: currentRows.length,
      history_rows_7d: historyRows.length,
    },
  };
}

// ---------------------------------------------------------------------------
// Run (dry_run or real)
// ---------------------------------------------------------------------------

export type RunSkuScoreOptions = { dryRun?: boolean; now?: Date };

export type SkuScoreBrief = { sku: string; score: number | null; top_drag: unknown; confidence: string };

export type RunSkuScoreResult = {
  ok: boolean;
  mode: "score";
  dry_run: boolean;
  score_date?: string;
  coefficients_version: string;
  error?: string;
  source_counts?: Record<string, number>;
  counts?: Record<string, Record<string, number>>;
  distribution?: { overall: ReturnType<typeof scoreDistribution>; ebay: ReturnType<typeof scoreDistribution> };
  top5?: SkuScoreBrief[];
  bottom5?: SkuScoreBrief[];
  excluded?: { sku: string; reason: unknown }[];
  virtual_bundles?: string[];
  written?: { scores: number; history: number; pruned: number };
  decision_id?: string | null;
  decision_created?: boolean;
  decision_status?: string;
  decision_error?: string;
};

function brief(r: SkuScoreRow): SkuScoreBrief {
  return { sku: r.sku, score: r.score, top_drag: r.why.top_drag ?? null, confidence: r.confidence };
}

function summarize(rows: SkuScoreRow[]) {
  const counts: Record<string, Record<string, number>> = {};
  for (const r of rows) {
    const c = (counts[r.platform] ??= {});
    c[r.state] = (c[r.state] ?? 0) + 1;
  }
  const overall = rows.filter((r) => r.platform === "overall");
  const ebay = rows.filter((r) => r.platform === "ebay");
  const scoredOverall = overall
    .filter((r) => r.state === "scored" && typeof r.score === "number")
    .sort((a, b) => (a.score as number) - (b.score as number) || a.sku.localeCompare(b.sku));
  return {
    counts,
    distribution: {
      overall: scoreDistribution(overall.map((r) => r.score)),
      ebay: scoreDistribution(ebay.map((r) => r.score)),
    },
    top5: scoredOverall.slice(-5).reverse().map(brief),
    bottom5: scoredOverall.slice(0, 5).map(brief),
    excluded: ebay.filter((r) => r.state === "excluded").map((r) => ({ sku: r.sku, reason: r.why.excluded ?? null })),
    virtual_bundles: overall.filter((r) => r.why.is_virtual_bundle === true).map((r) => r.sku),
  };
}

/**
 * Compute every SKU score. dry_run writes nothing. A real run upserts
 * brain_sku_scores + history (overall/ebay, scored/excluded only), prunes
 * orphans, and logs one light summary decision (fail-open).
 */
export async function runSkuScore(sb: SupabaseClient, opts: RunSkuScoreOptions = {}): Promise<RunSkuScoreResult> {
  const now = opts.now ?? new Date();
  const dryRun = opts.dryRun === true;
  const scoreDate = easternScoreDate(now);
  const base = { mode: "score" as const, dry_run: dryRun, score_date: scoreDate, coefficients_version: COEFFICIENTS_VERSION };

  let src: SkuScoreSources;
  try {
    src = await loadSkuScoreSources(sb, now, scoreDate);
  } catch (e) {
    return { ...base, ok: false, error: "source_read_failed: " + errText(e) };
  }
  if (src.products.length === 0) {
    return { ...base, ok: false, error: "products_empty: refusing to score or write", source_counts: src.counts };
  }

  let rows: SkuScoreRow[];
  try {
    rows = computeSkuScores({
      nowIso: now.toISOString(),
      products: src.products,
      salesLines: src.salesLines,
      orders: src.orders,
      variants: src.variants,
      bundleRules: src.bundleRules,
      prevScores: src.prevScores,
      scores7d: src.scores7d,
    });
  } catch (e) {
    return { ...base, ok: false, error: "compute_failed: " + errText(e), source_counts: src.counts };
  }
  const invalid = rows.map((r) => [r, validateScoreRow(r)] as const).filter(([, e]) => e !== null);
  if (invalid.length) {
    const [r, e] = invalid[0];
    return { ...base, ok: false, error: "invalid_row " + r.sku + "|" + r.platform + ": " + e, source_counts: src.counts };
  }

  const summary = summarize(rows);
  if (dryRun) {
    return { ...base, ok: true, source_counts: src.counts, ...summary, written: { scores: 0, history: 0, pruned: 0 } };
  }

  // ---- Writes ----
  const computedAt = now.toISOString();
  const scoreRows = rows.map((r) => ({
    sku: r.sku,
    product_id: r.product_id,
    platform: r.platform,
    state: r.state,
    score: r.score,
    confidence: r.confidence,
    delta_prev: r.delta_prev,
    delta_7d: r.delta_7d,
    subscores: r.subscores,
    why: r.why,
    coefficients_version: r.coefficients_version,
    computed_at: computedAt,
  }));
  const historyRows = rows
    .filter((r) => HISTORY_PLATFORMS.has(r.platform) && HISTORY_STATES.has(r.state))
    .map((r) => ({
      score_date: scoreDate,
      sku: r.sku,
      platform: r.platform,
      state: r.state,
      score: r.score,
      confidence: r.confidence,
      subscores: r.subscores,
      why: r.why,
      coefficients_version: r.coefficients_version,
      computed_at: computedAt,
    }));

  let written = 0;
  let historyWritten = 0;
  let pruned = 0;
  try {
    for (const part of chunk(scoreRows, WRITE_CHUNK)) {
      const { error } = await sb.from("brain_sku_scores").upsert(part, { onConflict: "sku,platform" });
      if (error) throw new Error("brain_sku_scores upsert: " + errText(error));
      written += part.length;
    }
    for (const part of chunk(historyRows, WRITE_CHUNK)) {
      const { error } = await sb.from("brain_sku_score_history").upsert(part, { onConflict: "sku,platform,score_date" });
      if (error) throw new Error("brain_sku_score_history upsert: " + errText(error));
      historyWritten += part.length;
    }
    const live = new Set(src.products.map((p) => p.code));
    const orphans = src.existingSkus.filter((s) => !live.has(s));
    for (const part of chunk(orphans, IN_CHUNK)) {
      const { error } = await sb.from("brain_sku_scores").delete().in("sku", part);
      if (error) throw new Error("brain_sku_scores prune: " + errText(error));
      pruned += part.length;
    }
  } catch (e) {
    return {
      ...base,
      ok: false,
      error: "write_failed: " + errText(e),
      source_counts: src.counts,
      ...summary,
      written: { scores: written, history: historyWritten, pruned },
    };
  }

  // ---- One light summary decision (fail-open) ----
  const out: RunSkuScoreResult = {
    ...base,
    ok: true,
    source_counts: src.counts,
    ...summary,
    written: { scores: written, history: historyWritten, pruned },
    decision_id: null,
  };
  try {
    const metrics = {
      score_date: scoreDate,
      coefficients_version: COEFFICIENTS_VERSION,
      counts: summary.counts,
      distribution: summary.distribution,
      excluded_count: summary.excluded.length,
      written: out.written,
    };
    const ins = await insertDecision(sb, {
      actor: SKU_SCORE_ACTOR,
      lever: "score",
      usage_class: "light",
      status: "approved",
      platform: "ebay",
      proposal: "Nightly SKU score refresh " + scoreDate,
      rationale: "brain-ebay-pulse mode:score wrote " + written + " score rows and " + historyWritten + " history rows (" + COEFFICIENTS_VERSION + ").",
      metrics_after: metrics,
      dedupe_key: "sku-score:" + scoreDate,
      is_test: false,
    });
    out.decision_id = ins.id;
    out.decision_created = ins.created;
    const { data, error } = await sb.from("brain_decisions").select("status").eq("id", ins.id).maybeSingle();
    if (error) throw new Error("decision status read: " + errText(error));
    const status = String((data as { status?: unknown } | null)?.status ?? "");
    if (status === "approved") {
      await transitionDecision(sb, ins.id, "acted", "sku scores written " + scoreDate, { metrics_after: metrics });
      out.decision_status = "acted";
    } else {
      out.decision_status = status; // already acted (same-day re-run): no-op
    }
  } catch (e) {
    out.decision_error = errText(e);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Pulse reader (fail-open)
// ---------------------------------------------------------------------------

export type PulseSkuScoreMeta = {
  score: number | null;
  state: string;
  top_drag: string | null;
  coefficients_version: string | null;
  computed_at: string | null;
};

export type PulseSkuScores = {
  status: "ok" | "stale" | "missing" | "error";
  /** sku -> overall score (null when not scored). Pass to rankPulseItemsByScore. */
  scores: Map<string, number | null>;
  meta: Map<string, PulseSkuScoreMeta>;
  scored_items: number;
  age_hours: number | null;
  staleWarn: boolean;
  staleFallback: boolean;
  coefficients_version: string | null;
  error?: string;
};

/**
 * Overall scores for Pulse ranking. Never throws: on any error it returns an
 * empty map so Pulse keeps sensor order. >48h = staleWarn, >168h = staleFallback.
 */
export async function loadSkuScoresForPulse(sb: SupabaseClient, now: Date = new Date()): Promise<PulseSkuScores> {
  const empty = (status: PulseSkuScores["status"], error?: string): PulseSkuScores => ({
    status,
    scores: new Map(),
    meta: new Map(),
    scored_items: 0,
    age_hours: null,
    staleWarn: status !== "ok",
    staleFallback: true,
    coefficients_version: null,
    ...(error ? { error } : {}),
  });
  try {
    const rows = await readAllPages("brain_sku_scores", () =>
      sb
        .from("brain_sku_scores")
        .select("sku, score, state, why, coefficients_version, computed_at")
        .eq("platform", "overall")
        .order("sku", { ascending: true })
    );
    if (!rows.length) return empty("missing");
    const scores = new Map<string, number | null>();
    const meta = new Map<string, PulseSkuScoreMeta>();
    let newest: number | null = null;
    let version: string | null = null;
    let scored = 0;
    for (const r of rows) {
      const sku = str(r.sku);
      if (!sku) continue;
      const state = str(r.state) ?? "unscored";
      const score = state === "scored" ? numOrNull(r.score) : null;
      if (score !== null) scored += 1;
      const at = str(r.computed_at);
      const t = at ? Date.parse(at) : NaN;
      if (Number.isFinite(t) && (newest === null || t > newest)) {
        newest = t;
        version = str(r.coefficients_version);
      }
      const why = (r.why && typeof r.why === "object" ? r.why : {}) as Record<string, unknown>;
      scores.set(sku, score);
      meta.set(sku, {
        score,
        state,
        top_drag: str(why.top_drag),
        coefficients_version: str(r.coefficients_version),
        computed_at: at,
      });
    }
    const ageHours = newest === null ? null : Math.round(((now.getTime() - newest) / 3_600_000) * 100) / 100;
    const staleWarn = ageHours === null || ageHours > SCORE_STALE_WARN_HOURS;
    const staleFallback = ageHours === null || ageHours > SCORE_STALE_FALLBACK_HOURS;
    return {
      status: staleWarn ? "stale" : "ok",
      scores,
      meta,
      scored_items: scored,
      age_hours: ageHours,
      staleWarn,
      staleFallback,
      coefficients_version: version,
    };
  } catch (e) {
    return empty("error", errText(e));
  }
}
