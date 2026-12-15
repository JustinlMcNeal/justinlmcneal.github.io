/**
 * KK Brain SKU score — first-party DB loader + writer (brain/06-sku-score phase 6,
 * extended by brain/43-sku-score-accuracy phase 4).
 *
 * Plan 43: also loads eBay line prices (multi-SKU share), plan 47 label status
 * (finance_status 'partial' = label unknown), KK site orders + lines (site
 * channel), products.unit_cost (catalog margin context) and
 * products.seasonal_quiet. Writes are idempotent (one current row per
 * sku+platform, one history row per sku+platform+Eastern date), platform gaps
 * >= 20 write one proposed decision per SKU per Eastern day
 * (sku-score-gap:<sku>:<date>), and a failed real run writes one health
 * decision per Eastern day (sku-score-fail:<date>).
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
  type ScoreSiteOrder,
  type ScoreVariantStock,
  gapDedupeKey,
  platformGapCandidates,
  type PlatformGapCandidate,
  scoreDistribution,
  scoreKey,
  type SkuScoreRow,
  validateScoreRow,
} from "./brainScoreCore.ts";
import { insertDecision, transitionDecision } from "./brainLog.ts";
import { annotateReviewSentiment, loadReviewSentiment } from "./brainReviewQuality.ts";
import type { ScoreTraffic } from "./brainScoreCore.ts";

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
const HISTORY_PLATFORMS = new Set(["overall", "ebay", "site"]);
export const SKU_SCORE_FAIL_PREFIX = "sku-score-fail";
export const SKU_SCORE_GAP_PREFIX = "sku-score-gap";
/** Hard cap on gap proposals per run (runaway guard; the rest are counted, not written). */
export const MAX_GAP_PROPOSALS = 100;
/** finance_status written by plan 47 when the shipping label cost is unknown. */
const LABEL_UNKNOWN_STATUS = "partial";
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
// Plan 43: pure line / site helpers (exported for the offline selftest)
// ---------------------------------------------------------------------------

/** line_items_raw rows for sessions (chunked + paginated, deterministic order). */
async function readLineItems(sb: SupabaseClient, label: string, sessionIds: string[]): Promise<Row[]> {
  if (!sessionIds.length) return [];
  return await readInChunks(label, sessionIds, (ids) =>
    sb
      .from("line_items_raw")
      .select("stripe_checkout_session_id, stripe_line_item_id, product_id, quantity, unit_price_cents, post_discount_unit_price_cents")
      .in("stripe_checkout_session_id", ids)
      .order("stripe_checkout_session_id", { ascending: true })
      .order("stripe_line_item_id", { ascending: true })
  );
}

export type ScoreLineItem = {
  product_code: string;
  quantity: number;
  unit_price_cents: number | null;
  post_discount_unit_price_cents: number | null;
};

/** Group mapped line_items_raw rows by session; sessions with any unmapped line go into `unmapped`. */
export function groupLineItems(rows: Row[], unmapped: Set<string>): Map<string, ScoreLineItem[]> {
  const out = new Map<string, ScoreLineItem[]>();
  for (const r of rows) {
    const sid = str(r.stripe_checkout_session_id);
    if (!sid) continue;
    const code = str(r.product_id);
    if (!code) {
      unmapped.add(sid);
      continue;
    }
    let a = out.get(sid);
    if (!a) out.set(sid, (a = []));
    a.push({
      product_code: code,
      quantity: Math.max(0, numOrNull(r.quantity) ?? 0),
      unit_price_cents: numOrNull(r.unit_price_cents),
      post_discount_unit_price_cents: numOrNull(r.post_discount_unit_price_cents),
    });
  }
  return out;
}

function itemRevenue(li: ScoreLineItem): number {
  const unit = li.post_discount_unit_price_cents ?? li.unit_price_cents ?? 0;
  return Math.max(0, li.quantity * unit);
}

/**
 * Stamp each eBay sales line with its paid unit price (line revenue / quantity of
 * the same product in that order's sessions), so the core share rule
 * quantity * COALESCE(post_discount, unit) sees real line revenue. Lines with no
 * priced match keep null prices (core falls back to the quantity share when the
 * whole order has no revenue). Mutates the lines; returns how many got a price.
 */
export function attachLinePrices(
  salesLines: ScoreSalesLine[],
  sessionsByOrder: Map<string, Set<string>>,
  sessionLines: Map<string, ScoreLineItem[]>,
): number {
  const agg = new Map<string, { rev: number; qty: number }>();
  for (const [oid, sids] of sessionsByOrder) {
    for (const sid of [...sids].sort()) {
      for (const li of sessionLines.get(sid) ?? []) {
        const k = oid + "|" + li.product_code;
        const a = agg.get(k) ?? { rev: 0, qty: 0 };
        a.rev += itemRevenue(li);
        a.qty += li.quantity;
        agg.set(k, a);
      }
    }
  }
  let n = 0;
  for (const l of salesLines) {
    const a = agg.get(l.kk_order_id + "|" + l.product_code);
    if (!a || a.qty <= 0) continue;
    l.unit_price_cents = Math.round((a.rev / a.qty) * 100) / 100;
    l.post_discount_unit_price_cents = l.unit_price_cents;
    n += 1;
  }
  return n;
}

/** Refund fix: keep a post-ship site refund flagged when only the amount marks it. */
function siteRefundStatusForFlag(r: Row): string | null {
  const st = str(r.refund_status);
  if ((st === null || st === "" || st.toLowerCase() === "none") && (numOrNull(r.refund_amount_cents) ?? 0) > 0) return "partial";
  return st;
}

/** Site orders + lines for the core (session id = order id; sold_at = order_date). */
export function buildSiteInputs(
  summaryRows: Row[],
  linesBySession: Map<string, ScoreLineItem[]>,
  unmapped: Set<string>,
): { orders: ScoreSiteOrder[]; lines: ScoreSalesLine[] } {
  const orders: ScoreSiteOrder[] = [];
  const lines: ScoreSalesLine[] = [];
  const seen = new Set<string>();
  for (const r of summaryRows) {
    const sid = str(r.stripe_checkout_session_id);
    const at = str(r.order_date);
    if (!sid || !at || seen.has(sid)) continue;
    seen.add(sid);
    orders.push({
      kk_order_id: sid,
      net_profit_cents: numOrNull(r.profit_cents),
      // Refund fix 2026-12-14: site profit_cents (v_order_financials) already subtracts
      // refund_amount_cents, so pass 0 here or the core would subtract the refund twice.
      // Keep the post-ship return flag for the return drag via refund_status.
      refund_status: siteRefundStatusForFlag(r),
      refund_reason: str(r.refund_reason),
      refund_amount_cents: 0,
      has_unmapped_line: unmapped.has(sid),
    });
    for (const li of linesBySession.get(sid) ?? []) {
      lines.push({
        product_code: li.product_code,
        kk_order_id: sid,
        sold_at: at,
        quantity: li.quantity,
        variant_title: null,
        unit_price_cents: li.unit_price_cents,
        post_discount_unit_price_cents: li.post_discount_unit_price_cents,
      });
    }
  }
  return { orders, lines };
}

/** Catalog margin context only (never realized profit): eBay price - landed unit cost. */
export function estimatedMarginCents(priceCents: number | null, unitCostDollars: number | null): number | null {
  if (priceCents === null || unitCostDollars === null || unitCostDollars <= 0) return null;
  return Math.round(priceCents - unitCostDollars * 100);
}

/**
 * Plan 43 storage keys read by v_brain_sku_scores_heat and the Scores tab:
 * why.profit_orders, why.units_90d, why.days_of_cover on every row; the overall
 * row sums its channels (ebay + site) and carries the product's days_of_cover.
 * why.platform_gap is already set on overall by the core. Mutates and returns rows.
 */
export function enrichStorageWhy(rows: SkuScoreRow[]): SkuScoreRow[] {
  const bySku = new Map<string, SkuScoreRow[]>();
  for (const r of rows) {
    let a = bySku.get(r.sku);
    if (!a) bySku.set(r.sku, (a = []));
    a.push(r);
  }
  const n = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
  for (const group of bySku.values()) {
    let orders = 0;
    let units = 0;
    let cover: number | null = null;
    let haveChannel = false;
    for (const r of group) {
      if (r.platform === "overall") continue;
      const po = n(r.why.profit_orders_n);
      const u = n(r.why.units_90d);
      r.why.profit_orders = po;
      if (!("units_90d" in r.why)) r.why.units_90d = null;
      if (!("days_of_cover" in r.why)) r.why.days_of_cover = null;
      if (po !== null) orders += po;
      if (u !== null) units += u;
      if (po !== null || u !== null) haveChannel = true;
      if (cover === null) cover = n(r.why.days_of_cover);
    }
    const o = group.find((r) => r.platform === "overall");
    if (o) {
      o.why.profit_orders = haveChannel ? orders : null;
      o.why.units_90d = haveChannel ? units : null;
      o.why.days_of_cover = cover;
      if (!("platform_gap" in o.why)) o.why.platform_gap = null;
    }
  }
  return rows;
}

/** Dedupe key for the one health decision per Eastern day. */
export function skuScoreFailDedupeKey(scoreDate: string): string {
  return SKU_SCORE_FAIL_PREFIX + ":" + scoreDate;
}

/** Gap proposal row (pure; one per SKU per Eastern day via gapDedupeKey). */
export function gapProposalRow(c: PlatformGapCandidate, scoreDate: string) {
  const pts = Math.round(c.gap * 100) / 100;
  return {
    actor: SKU_SCORE_ACTOR,
    lever: "score",
    usage_class: "light" as const,
    status: "proposed" as const,
    platform: c.to === "site" ? "site" : "ebay",
    sku: c.sku,
    dedupe_key: gapDedupeKey(c.sku, scoreDate),
    issue_key: SKU_SCORE_GAP_PREFIX + ":" + c.sku,
    proposal: "Platform gap " + pts + " pts on " + c.sku + ": " + (c.from ?? "?") + " " + (c.from_score ?? "-") + " vs " +
      (c.to ?? "?") + " " + (c.to_score ?? "-") + ". Review why " + (c.to ?? "the weaker channel") +
      " lags (listing, price, stock) and copy what works. Propose only; nothing changes automatically.",
    rationale: "Nightly SKU score " + scoreDate + " (" + COEFFICIENTS_VERSION + "): platform gap >= 20.",
    metrics_before: { plan: "brain/43", score_date: scoreDate, ...c },
    is_test: false,
  };
}

// ---------------------------------------------------------------------------
// Load
// ---------------------------------------------------------------------------

export type SkuScoreSources = {
  products: ScoreProduct[];
  salesLines: ScoreSalesLine[];
  orders: ScoreOrderMeta[];
  siteSalesLines: ScoreSalesLine[];
  siteOrders: ScoreSiteOrder[];
  variants: ScoreVariantStock[];
  bundleRules: ScoreBundleRule[];
  prevScores: Record<string, number | null>;
  scores7d: Record<string, number | null>;
  existingSkus: string[];
  counts: Record<string, number>;
  /** Plan 44: trailing 90-day traffic; null maps = unwired. */
  traffic: ScoreTraffic;
};

/**
 * Plan 44: trailing 90-day eBay impressions and site product views.
 * Fail open: a missing/unreadable table, no rows, or latest import status
 * scope_missing leaves that map null (unwired). Never invents counts.
 */
export async function loadTrafficCounts(
  sb: SupabaseClient,
  scoreDate: string,
): Promise<{ traffic: ScoreTraffic; counts: Record<string, number>; ebay_status: string }> {
  const since = shiftDateKey(scoreDate, -89);
  let ebay: ScoreTraffic["ebay"] = null;
  let site: ScoreTraffic["site"] = null;
  let ebayStatus = "missing";
  try {
    const statusRows = await readAllPages("brain_traffic_import_status", () =>
      sb.from("brain_traffic_import_status").select("metric_date, status").gte("metric_date", since).order("metric_date", { ascending: true })
    );
    let latest: string | null = null;
    for (const r of statusRows) {
      const d = str(r.metric_date);
      if (d && (latest === null || d >= latest)) {
        latest = d;
        ebayStatus = norm(r.status) || "missing";
      }
    }
  } catch (_e) {
    ebayStatus = "table_missing";
  }
  if (ebayStatus !== "scope_missing" && ebayStatus !== "table_missing") {
    try {
      const rows = await readAllPages("brain_ebay_listing_traffic", () =>
        sb
          .from("brain_ebay_listing_traffic")
          .select("listing_id, product_code, metric_date, impressions, views")
          .gte("metric_date", since)
          .order("listing_id", { ascending: true })
          .order("metric_date", { ascending: true })
      );
      const m: Record<string, { impressions: number; views: number }> = {};
      for (const r of rows) {
        const c = str(r.product_code);
        if (!c) continue;
        const e = (m[c] ??= { impressions: 0, views: 0 });
        e.impressions += numOrNull(r.impressions) ?? 0;
        e.views += numOrNull(r.views) ?? 0;
      }
      if (Object.keys(m).length) ebay = m;
    } catch (_e) {
      ebay = null;
    }
  }
  try {
    const rows = await readAllPages("brain_site_traffic_daily", () =>
      sb
        .from("brain_site_traffic_daily")
        .select("metric_date, path, product_code, page_views")
        .gte("metric_date", since)
        .order("metric_date", { ascending: true })
        .order("path", { ascending: true })
        .order("product_code", { ascending: true })
    );
    if (rows.length) {
      const m: Record<string, number> = {};
      for (const r of rows) {
        const c = str(r.product_code);
        if (!c) continue;
        m[c] = (m[c] ?? 0) + (numOrNull(r.page_views) ?? 0);
      }
      site = m;
    }
  } catch (_e) {
    site = null;
  }
  return {
    traffic: { ebay, site },
    ebay_status: ebayStatus,
    counts: {
      traffic_ebay_wired: ebay ? 1 : 0,
      traffic_ebay_skus: ebay ? Object.keys(ebay).length : 0,
      traffic_ebay_scope_missing: ebayStatus === "scope_missing" ? 1 : 0,
      traffic_site_wired: site ? 1 : 0,
      traffic_site_skus: site ? Object.keys(site).length : 0,
    },
  };
}

/** Reads every first-party source. Throws SourceError on any read error. */
export async function loadSkuScoreSources(
  sb: SupabaseClient,
  now: Date,
  scoreDate: string,
): Promise<SkuScoreSources> {
  // 1. products (all, active + inactive; core handles inactive).
  //    Plan 43: + unit_cost (dollars, catalog margin context) + seasonal_quiet.
  //    seasonal_quiet arrives with migration 20270228; until it is applied the
  //    read retries without it (seasonal_quiet -> false), never fails the run.
  const productCols =
    "id, code, name, is_active, created_at, ebay_status, ebay_sku, ebay_offer_id, ebay_listing_id, ebay_category_id, ebay_price_cents, ebay_volume_promo_id, ebay_do_not_list, unit_cost";
  let seasonalWired = true;
  let productRows: Row[];
  try {
    productRows = await readAllPages("products", () =>
      sb.from("products").select(productCols + ", seasonal_quiet").order("id", { ascending: true })
    );
  } catch (e) {
    if (!/seasonal_quiet/i.test(errText(e))) throw e;
    seasonalWired = false;
    productRows = await readAllPages("products", () =>
      sb.from("products").select(productCols).order("id", { ascending: true })
    );
  }

  // 1b. Plan 32: v_brain_sku_in_season (read only). A tagged SKU whose season
  //     is open keeps its 90-day velocity and is not treated as dead on a quiet
  //     30 days; it rides the existing seasonal_quiet context, no second score.
  //     Absent until 20270219b is applied => fail open (empty set).
  const inSeasonCodes = new Set<string>();
  let inSeasonWired = true;
  try {
    const seasonRows = await readAllPages("v_brain_sku_in_season", () =>
      sb.from("v_brain_sku_in_season").select("code").eq("in_season", true).order("code", { ascending: true })
    );
    for (const r of seasonRows) {
      const c = typeof r.code === "string" ? r.code.trim() : "";
      if (c) inSeasonCodes.add(c);
    }
  } catch (_e) {
    inSeasonWired = false;
  }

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

  // 10. line_items_raw for those sessions: unmapped check (product_id IS NULL)
  //     + plan 43 line revenue for the multi-SKU share rule.
  const ebayItemRows = await readLineItems(sb, "line_items_raw", sessionIds);
  const unmappedSessions = new Set<string>();
  const sessionLines = groupLineItems(ebayItemRows, unmappedSessions);
  const priced = attachLinePrices(salesLines, sessionsByOrder, sessionLines);

  // 10b. Plan 43: KK site orders (cs_live_ sessions, 90d) from the Orders profit
  //      SOT (v_order_summary_plus.profit_cents) + their lines. Separate channel.
  const sinceDate = since.slice(0, 10);
  const siteSummaryRows = await readAllPages("v_order_summary_plus", () =>
    sb
      .from("v_order_summary_plus")
      .select("stripe_checkout_session_id, order_date, profit_cents, refund_status, refund_reason, refund_amount_cents")
      .like("stripe_checkout_session_id", "cs_live_%")
      .gte("order_date", sinceDate)
      .order("stripe_checkout_session_id", { ascending: true })
  );
  const siteSessionIds = [...new Set(siteSummaryRows.map((r) => str(r.stripe_checkout_session_id)).filter(Boolean) as string[])].sort();
  const siteItemRows = await readLineItems(sb, "line_items_raw(site)", siteSessionIds);
  const siteUnmapped = new Set<string>();
  const siteLinesBySession = groupLineItems(siteItemRows, siteUnmapped);
  const site = buildSiteInputs(siteSummaryRows, siteLinesBySession, siteUnmapped);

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
      estimated_unit_margin_cents: estimatedMarginCents(numOrNull(p.ebay_price_cents), numOrNull(p.unit_cost)),
      seasonal_quiet: (seasonalWired && p.seasonal_quiet === true) || inSeasonCodes.has(String(p.code ?? "").trim()),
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
      // Plan 47: 'partial' = label cost unknown -> not fully settled.
      label_known: pr ? norm(pr.finance_status) !== LABEL_UNKNOWN_STATUS : null,
    };
  });

  // ---- Plan 44: trailing 90-day traffic (fail open to unwired) ----
  const trafficLoad = await loadTrafficCounts(sb, scoreDate);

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
    siteSalesLines: site.lines,
    siteOrders: site.orders,
    variants,
    bundleRules,
    prevScores,
    scores7d,
    existingSkus: [...existing].sort(),
    traffic: trafficLoad.traffic,
    counts: {
      ...trafficLoad.counts,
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
      priced_sales_lines: priced,
      site_orders_90d: site.orders.length,
      site_sales_lines_90d: site.lines.length,
      site_unmapped_sessions: siteUnmapped.size,
      seasonal_quiet_wired: seasonalWired ? 1 : 0,
      seasonal_quiet_true: products.filter((p) => p.seasonal_quiet === true).length,
      season_in_season_wired: inSeasonWired ? 1 : 0,
      season_in_season_skus: inSeasonCodes.size,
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
  /** Plan 43: platform gap proposals (dry run: candidates only). */
  gaps?: { candidates: number; created: number; existing: number; skipped: number; errors: number; first_error?: string | null };
  /** Plan 43: health decision written on a failed real run. */
  health?: { decision_id: string | null; created: boolean; dedupe_key: string; error: string | null };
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
 * brain_sku_scores (one row per sku+platform) + history (overall/ebay/site,
 * scored/excluded only, one row per sku+platform+Eastern date), prunes
 * orphans, writes plan 43 gap proposals (one per SKU per Eastern day) and logs
 * one light summary decision (fail-open). Same-day re-runs update, never
 * duplicate. A failed real run writes one health decision per Eastern day.
 */
export async function runSkuScore(sb: SupabaseClient, opts: RunSkuScoreOptions = {}): Promise<RunSkuScoreResult> {
  const now = opts.now ?? new Date();
  let res: RunSkuScoreResult;
  try {
    res = await runSkuScoreInner(sb, { ...opts, now });
  } catch (e) {
    res = {
      ok: false,
      mode: "score",
      dry_run: opts.dryRun === true,
      score_date: easternScoreDate(now),
      coefficients_version: COEFFICIENTS_VERSION,
      error: "unexpected: " + errText(e),
    };
  }
  if (!res.ok && !res.dry_run) res.health = await writeSkuScoreHealth(sb, res.error ?? "unknown error", res.score_date ?? easternScoreDate(now));
  return res;
}

/**
 * Failed real run: ONE health decision per Eastern day (dedupe
 * sku-score-fail:<date>); a second failure the same day reuses it. Never throws.
 */
export async function writeSkuScoreHealth(
  sb: SupabaseClient,
  error: string,
  scoreDate: string,
): Promise<{ decision_id: string | null; created: boolean; dedupe_key: string; error: string | null }> {
  const dedupeKey = skuScoreFailDedupeKey(scoreDate);
  const msg = String(error).slice(0, 300);
  try {
    const d = await insertDecision(sb, {
      actor: SKU_SCORE_ACTOR,
      lever: "health",
      usage_class: "light",
      status: "proposed",
      platform: "ebay",
      dedupe_key: dedupeKey,
      issue_key: SKU_SCORE_FAIL_PREFIX,
      proposal: "Check brain-ebay-pulse mode score logs, fix the cause, then re-run mode score with dry_run first.",
      rationale: "Nightly SKU score " + scoreDate + " failed: " + msg + ". Previous scores were kept; nothing was listed or changed.",
      metrics_before: { plan: "brain/43", score_date: scoreDate, error: msg, coefficients_version: COEFFICIENTS_VERSION },
      is_test: false,
    });
    return { decision_id: d.id, created: d.created, dedupe_key: dedupeKey, error: null };
  } catch (e) {
    return { decision_id: null, created: false, dedupe_key: dedupeKey, error: "health: " + errText(e) };
  }
}

/** Plan 43: one proposed decision per gap SKU per Eastern day. Fail-open per row. */
async function writeGapProposals(sb: SupabaseClient, cands: PlatformGapCandidate[], scoreDate: string) {
  const out = { candidates: cands.length, created: 0, existing: 0, skipped: 0, errors: 0, first_error: null as string | null };
  const sorted = cands.slice().sort((a, b) => b.gap - a.gap || a.sku.localeCompare(b.sku));
  for (const [i, c] of sorted.entries()) {
    if (i >= MAX_GAP_PROPOSALS) {
      out.skipped += 1;
      continue;
    }
    try {
      const r = await insertDecision(sb, gapProposalRow(c, scoreDate));
      if (r.created) out.created += 1;
      else out.existing += 1;
    } catch (e) {
      out.errors += 1;
      out.first_error ??= errText(e);
    }
  }
  return out;
}

async function runSkuScoreInner(sb: SupabaseClient, opts: RunSkuScoreOptions = {}): Promise<RunSkuScoreResult> {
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
      siteSalesLines: src.siteSalesLines,
      siteOrders: src.siteOrders,
      traffic: src.traffic,
    });
    enrichStorageWhy(rows);
  } catch (e) {
    return { ...base, ok: false, error: "compute_failed: " + errText(e), source_counts: src.counts };
  }
  // brain/35 phase 3: why.review_sentiment from v_brain_review_sentiment. Annotation only (no weight or
  // COEFFICIENTS_VERSION change); a missing view or read error leaves review_sentiment null and scoring goes on.
  annotateReviewSentiment(rows, (await loadReviewSentiment(sb)).rows);
  const invalid = rows.map((r) => [r, validateScoreRow(r)] as const).filter(([, e]) => e !== null);
  if (invalid.length) {
    const [r, e] = invalid[0];
    return { ...base, ok: false, error: "invalid_row " + r.sku + "|" + r.platform + ": " + e, source_counts: src.counts };
  }

  const summary = summarize(rows);
  const gapCandidates = platformGapCandidates(rows);
  if (dryRun) {
    return {
      ...base,
      ok: true,
      source_counts: src.counts,
      ...summary,
      gaps: { candidates: gapCandidates.length, created: 0, existing: 0, skipped: 0, errors: 0 },
      written: { scores: 0, history: 0, pruned: 0 },
    };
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
  out.gaps = await writeGapProposals(sb, gapCandidates, scoreDate);
  try {
    const metrics = {
      score_date: scoreDate,
      coefficients_version: COEFFICIENTS_VERSION,
      counts: summary.counts,
      distribution: summary.distribution,
      excluded_count: summary.excluded.length,
      written: out.written,
      gaps: out.gaps,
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
  /** Plan 43 ranking inputs (overall row). Ranking stays severity tier first. */
  confidence: string;
  units_90d: number | null;
  days_of_cover: number | null;
  profit_orders: number | null;
  platform_gap: number | null;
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
        .select("sku, score, state, confidence, why, coefficients_version, computed_at")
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
        confidence: str(r.confidence) ?? "none",
        units_90d: numOrNull(why.units_90d),
        days_of_cover: numOrNull(why.days_of_cover),
        profit_orders: numOrNull(why.profit_orders ?? why.profit_orders_n),
        platform_gap: numOrNull(why.platform_gap),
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
