/**
 * KK Brain data-based experiment stops — traffic + comparison loader
 * (brain/67-data-based-experiment-stops phase 2, old phase 5).
 *
 * Reads (SELECT only, never writes) daily brain_ebay_listing_traffic for the
 * experiment listing (before + after) and for comparison candidates, and
 * marks candidates that had a write or an open experiment in either period
 * (brain_experiments, brain_act_log), or are do-not-list, frozen, backorder,
 * or 0-stock. Returns the shapes brainExperimentStopCore.ts consumes.
 *
 * The client is passed in (structural type), so this file imports nothing:
 * no Deno, no node:, no network, no esm.sh. Node 24 imports it directly.
 */

import {
  FROZEN_SKUS,
  addDays,
  baselineLookback,
  etDate,
  isFrozenSku,
  normSku,
  pickComparisonGroup,
  sumTraffic,
  type ComparisonCandidate,
  type PeriodTotals,
  type StopMetric,
  type TrafficDay,
} from "./brainExperimentStopCore.ts";

/** Minimal read-only slice of the Supabase query builder. */
export interface ReadQuery extends PromiseLike<{ data: unknown; error: { message?: string } | null }> {
  select(columns: string): ReadQuery;
  eq(column: string, value: unknown): ReadQuery;
  gte(column: string, value: unknown): ReadQuery;
  lte(column: string, value: unknown): ReadQuery;
  in(column: string, values: readonly unknown[]): ReadQuery;
  not(column: string, operator: string, value: unknown): ReadQuery;
}
export interface ReadClient {
  from(table: string): ReadQuery;
}

export interface LoadInput {
  sku: string;
  started_at: string | number | Date;
  metric: StopMetric;
  target: number;
  /** Last imported traffic date; defaults to the latest stored date. */
  last_imported_date?: string | null;
}

export interface TrafficRow extends TrafficDay {
  listing_id?: string | null;
  product_code?: string | null;
}

export interface LoadedStopInputs {
  sku: string;
  category_id: string | null;
  before: { from: string; to: string; days: number; thin: boolean; totals: PeriodTotals };
  after: { from: string; to: string; totals: PeriodTotals; progress_rows: TrafficDay[] };
  listing_rows: TrafficDay[];
  impressions_30d: number;
  candidates: ComparisonCandidate[];
  group: { basis: "category" | "band" | "none"; members: string[] };
  /** Per member: its daily rows, for pooling over the same before / after dates. */
  member_rows: Record<string, TrafficDay[]>;
  group_before: PeriodTotals | null;
  group_after: PeriodTotals | null;
  excluded: Record<string, string>;
}

async function rows<T>(q: ReadQuery, what: string): Promise<T[]> {
  const { data, error } = await q;
  if (error) throw new Error("stop_load:" + what + ":" + (error.message ?? "error"));
  return Array.isArray(data) ? (data as T[]) : [];
}

interface ProductRow {
  id: string;
  code: string | null;
  ebay_listing_id: string | null;
  ebay_category_id: string | number | null;
  ebay_status: string | null;
  ebay_do_not_list: boolean | null;
  site_only_backorder: boolean | null;
}

function inRange(ts: unknown, from: string, to: string): boolean {
  if (ts == null) return false;
  const d = etDate(ts as string);
  return d >= from && d <= to;
}

export async function loadStopInputs(sb: ReadClient, input: LoadInput): Promise<LoadedStopInputs> {
  const self = normSku(input.sku);
  const startDate = etDate(input.started_at);

  const products = await rows<ProductRow>(
    sb.from("products")
      .select("id, code, ebay_listing_id, ebay_category_id, ebay_status, ebay_do_not_list, site_only_backorder")
      .eq("ebay_status", "active")
      .not("ebay_listing_id", "is", null),
    "products",
  );
  const me = products.find((p) => normSku(p.code) === self) ?? null;

  // Widest read: 60-day look-back plus the 30-day trailing band, through the after period.
  const readFrom = addDays(startDate, -(60 + 30));
  const traffic = await rows<TrafficRow>(
    sb.from("brain_ebay_listing_traffic")
      .select("listing_id, product_code, metric_date, impressions, views, search_impressions, search_views, click_through_rate, transactions")
      .gte("metric_date", readFrom),
    "traffic",
  );
  let lastImported = input.last_imported_date ? String(input.last_imported_date).slice(0, 10) : null;
  if (!lastImported) {
    for (const t of traffic) {
      const d = String(t.metric_date).slice(0, 10);
      if (!lastImported || d > lastImported) lastImported = d;
    }
  }
  const afterTo = lastImported && lastImported >= startDate ? lastImported : startDate;

  const byListing = new Map<string, TrafficRow[]>();
  const listingOfCode = new Map<string, string>();
  for (const p of products) if (p.code && p.ebay_listing_id) listingOfCode.set(normSku(p.code), String(p.ebay_listing_id));
  for (const t of traffic) {
    const key = t.listing_id ? String(t.listing_id) : (listingOfCode.get(normSku(t.product_code)) ?? "");
    if (!key) continue;
    const arr = byListing.get(key) ?? [];
    arr.push({ ...t, metric_date: String(t.metric_date).slice(0, 10) });
    byListing.set(key, arr);
  }
  const rowsFor = (code: unknown, listingId: unknown): TrafficDay[] => {
    const lid = listingId ? String(listingId) : listingOfCode.get(normSku(code));
    return lid ? (byListing.get(lid) ?? []) : [];
  };

  const listingRows = rowsFor(input.sku, me?.ebay_listing_id);
  const base = baselineLookback({ started_at: input.started_at, metric: input.metric, target: input.target, rows: listingRows });
  const beforeFrom = base.from;
  const beforeTo = base.to;

  // Writes and open experiments in [before.from, after.to].
  const experiments = await rows<{ sku: string | null; status: string | null; started_at: string | null; created_at: string | null; closed_at: string | null; is_test: boolean | null }>(
    sb.from("brain_experiments").select("sku, status, started_at, created_at, closed_at, is_test"),
    "experiments",
  );
  const acts = await rows<{ sku: string | null; status: string | null; created_at: string | null }>(
    sb.from("brain_act_log").select("sku, status, created_at").in("status", ["applied", "undone"]),
    "act_log",
  );
  const openExp = new Set<string>();
  const written = new Set<string>();
  for (const e of experiments) {
    if (e.is_test === true || !e.sku) continue;
    const k = normSku(e.sku);
    const st = String(e.status ?? "");
    if (st === "proposed" || st === "active") openExp.add(k);
    if (st === "proposed" || st === "skipped") continue; // never written on the channel
    const began = e.started_at ?? e.created_at;
    // Overlaps the window when it started on/before the window end and is still open or closed on/after the window start.
    const beganD = began ? etDate(began) : null;
    const endD = e.closed_at ? etDate(e.closed_at) : null;
    if (beganD && beganD <= afterTo && (endD == null || endD >= beforeFrom)) written.add(k);
  }
  for (const a of acts) {
    if (a.sku && inRange(a.created_at, beforeFrom, afterTo)) written.add(normSku(a.sku));
  }

  // Stock: greater of KK variant available (channel sync candidates) and active eBay cache qty.
  const stock = new Map<string, number>();
  const pidToCode = new Map<string, string>();
  for (const p of products) if (p.code) pidToCode.set(String(p.id), normSku(p.code));
  const cand = await rows<{ product_id: string | null; available_qty_nonneg: number | null }>(
    sb.from("v_inventory_channel_sync_candidates").select("product_id, available_qty_nonneg"),
    "stock_candidates",
  );
  for (const c of cand) {
    const k = c.product_id ? pidToCode.get(String(c.product_id)) : undefined;
    if (k) stock.set(k, Math.max(stock.get(k) ?? 0, Number(c.available_qty_nonneg) || 0));
  }
  const cache = await rows<{ product_id: string | null; available_qty: number | null; listing_status: string | null }>(
    sb.from("ebay_listing_inventory_cache").select("product_id, available_qty, listing_status"),
    "stock_cache",
  );
  for (const c of cache) {
    const k = c.product_id ? pidToCode.get(String(c.product_id)) : undefined;
    if (k && String(c.listing_status ?? "").toLowerCase() === "active") {
      stock.set(k, Math.max(stock.get(k) ?? 0, Number(c.available_qty) || 0));
    }
  }

  const trailing30From = addDays(afterTo, -29);
  const imp30 = (rs: TrafficDay[]) => sumTraffic(rs, trailing30From, afterTo).impressions;

  const candidates: ComparisonCandidate[] = [];
  const excluded: Record<string, string> = {};
  const memberRows: Record<string, TrafficDay[]> = {};
  for (const p of products) {
    const k = normSku(p.code);
    if (!k || k === self) continue;
    const rs = rowsFor(p.code, p.ebay_listing_id);
    const c: ComparisonCandidate = {
      sku: k,
      category_id: p.ebay_category_id ?? null,
      impressions_30d: imp30(rs),
      do_not_list: p.ebay_do_not_list === true,
      frozen: isFrozenSku(k) || FROZEN_SKUS.includes(k),
      backorder: p.site_only_backorder === true,
      stock: stock.get(k) ?? 0,
      written_in_period: written.has(k),
      open_experiment: openExp.has(k),
    };
    candidates.push(c);
    memberRows[k] = rs;
    const why = c.do_not_list ? "do_not_list" : c.frozen ? "frozen" : c.backorder ? "backorder"
      : !(Number(c.stock) > 0) ? "zero_stock" : c.open_experiment ? "open_experiment"
      : c.written_in_period ? "written_in_period" : null;
    if (why) excluded[k] = why;
  }

  const listing = { sku: self, category_id: me?.ebay_category_id ?? null, impressions_30d: imp30(listingRows) };
  const group = pickComparisonGroup(listing, candidates);
  let groupBefore: PeriodTotals | null = null;
  let groupAfter: PeriodTotals | null = null;
  if (group.members.length > 0) {
    const pooled: TrafficDay[] = [];
    for (const m of group.members) {
      const byDate = new Map<string, TrafficDay>();
      for (const r of memberRows[m] ?? []) byDate.set(r.metric_date, r);
      for (const r of byDate.values()) pooled.push(r);
    }
    // Pool by summing per date across members.
    const sumByDate = (from: string, to: string): PeriodTotals => {
      const agg = new Map<string, { metric_date: string; impressions: number; views: number; transactions: number; search_impressions: number; search_views: number }>();
      for (const m of group.members) {
        for (const r of memberRows[m] ?? []) {
          if (r.metric_date < from || r.metric_date > to) continue;
          const a = agg.get(r.metric_date) ?? { metric_date: r.metric_date, impressions: 0, views: 0, transactions: 0, search_impressions: 0, search_views: 0 };
          a.impressions += Number(r.impressions) || 0;
          a.views += Number(r.views) || 0;
          a.transactions += Number(r.transactions) || 0;
          const sImp = Number(r.search_impressions) || 0;
          a.search_impressions += sImp;
          if (r.search_views !== null && r.search_views !== undefined) {
            a.search_views += Number(r.search_views) || 0;
          } else if (r.search_impressions !== null && r.search_impressions !== undefined) {
            a.search_views += sImp * (Number(r.click_through_rate) || 0);
          }
          agg.set(r.metric_date, a);
        }
      }
      return sumTraffic([...agg.values()], from, to);
    };
    groupBefore = sumByDate(beforeFrom, beforeTo);
    groupAfter = sumByDate(startDate, afterTo);
  }

  return {
    sku: self,
    category_id: listing.category_id == null ? null : String(listing.category_id),
    before: { from: beforeFrom, to: beforeTo, days: base.days, thin: base.thin, totals: sumTraffic(listingRows, beforeFrom, beforeTo) },
    after: { from: startDate, to: afterTo, totals: sumTraffic(listingRows, startDate, afterTo), progress_rows: listingRows.filter((r) => r.metric_date >= startDate && r.metric_date <= afterTo) },
    listing_rows: listingRows,
    impressions_30d: listing.impressions_30d,
    candidates,
    group,
    member_rows: Object.fromEntries(group.members.map((m) => [m, memberRows[m] ?? []])),
    group_before: groupBefore,
    group_after: groupAfter,
    excluded,
  };
}
