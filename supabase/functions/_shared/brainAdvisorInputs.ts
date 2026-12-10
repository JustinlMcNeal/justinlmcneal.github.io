/**
 * KK Brain Advisor — input gather (brain/18-advisor phase 3).
 *
 * Pure module. Zero Deno, zero URL imports, zero node: imports, no network,
 * no model call. The caller injects an AdvisorReader (a thin wrapper over a
 * Supabase client, written later); this file only shapes and checks the rows.
 * Imports only the two pure cores (both import nothing):
 *   - brainExperimentCore.ts  isSettledFinanceStatus (complete | estimated_no_ad_fee)
 *   - brainGovernorCore.ts    HEAVY_USAGE_LIMIT_PCT (70)
 *
 * Fail closed: if a required table or brain_settings cannot be read (error,
 * null data, non-array, missing settings row, malformed usage) the loader
 * throws AdvisorInputError. It never swaps in an empty list and calls that
 * success. An empty array that the DB really returned is a quiet week, not
 * a missing table.
 *
 * Table / column names come from the plan README "Phase 1 findings".
 * Profit mirrors the Orders page (js/admin/lineItemsOrders renderTable.js
 * resolveChannelProfit): eBay uses ebay_net_profit_cents only when
 * finance_status is settled; 'estimated' is null (never guessed); otherwise
 * the v_order_summary_plus profit_cents. Amazon uses amazon_net_profit_cents
 * when complete or partial. One profit figure, no second formula.
 * is_test decisions and experiments are skipped. Suggestions only: nothing
 * here writes a row, a setting, or a marketplace.
 */

import { isSettledFinanceStatus } from "./brainExperimentCore.ts";
import { HEAVY_USAGE_LIMIT_PCT } from "./brainGovernorCore.ts";

// ---------------------------------------------------------------
// Constants
// ---------------------------------------------------------------

/** FISCAL gates (~monthly combined profit): Grok/Brain, Amazon API, Creative. */
export const ADVISOR_GATES = Object.freeze([
  Object.freeze({ key: "grok_brain", label: "Grok / Brain", cents: 10000 }),
  Object.freeze({ key: "amazon_api", label: "Amazon API", cents: 15000 }),
  Object.freeze({ key: "creative", label: "Creative", cents: 20000 }),
]);

/** Weekly digest lookback for decisions / experiments. */
export const ADVISOR_LOOKBACK_DAYS = 7;
/** FISCAL soft sale bar: trailing ~30d Orders profit. */
export const ADVISOR_PROFIT_DAYS = 30;
/** Max score movers kept in the packet. */
export const ADVISOR_SCORE_MOVERS = 10;

export const ADVISOR_TABLES = Object.freeze({
  decisions: "brain_decisions",
  scores: "brain_sku_scores",
  experiments: "brain_experiments",
  settings: "brain_settings",
  orders: "v_order_summary_plus",
  ebayFinance: "v_ebay_order_profit",
  amazonFinance: "v_amazon_order_profit",
});

export const DECISION_COLUMNS =
  "id, ts, actor, sku, platform, lever, status, status_note, usage_class, is_test, decided_at";
export const SCORE_COLUMNS = "sku, platform, state, score, confidence, delta_prev, delta_7d, computed_at";
export const EXPERIMENT_COLUMNS =
  "id, sku, platform, lever, status, outcome, closed_reason, harm, is_test, closed_at, updated_at";
export const SETTINGS_COLUMNS = "id, usage_week_pct, usage_entered_at";
export const ORDER_COLUMNS = "stripe_checkout_session_id, order_date, profit_cents";
export const EBAY_FINANCE_COLUMNS = "stripe_checkout_session_id, finance_status, ebay_net_profit_cents";
export const AMAZON_FINANCE_COLUMNS = "stripe_checkout_session_id, finance_status, amazon_net_profit_cents";

// ---------------------------------------------------------------
// Types
// ---------------------------------------------------------------

export type ReadResult<T> = { data: T | null; error: unknown };
type Row = Record<string, unknown>;

/** Injected reads (supabase-js style { data, error }). The module itself has no I/O. */
export interface AdvisorReader {
  decisionsSince(sinceIso: string): Promise<ReadResult<Row[]>>;
  skuScores(): Promise<ReadResult<Row[]>>;
  experimentsSince(sinceIso: string): Promise<ReadResult<Row[]>>;
  settings(): Promise<ReadResult<Row | null>>;
  ordersSince(sinceIso: string): Promise<ReadResult<Row[]>>;
  ebayFinance(sessionIds: string[]): Promise<ReadResult<Row[]>>;
  amazonFinance(sessionIds: string[]): Promise<ReadResult<Row[]>>;
}

export interface AdvisorPacket {
  generated_at: string;
  since: string;
  profit_since: string;
  usage: { usage_week_pct: number | null; usage_entered_at: string | null; heavy_allowed: boolean; skip_reason: string | null };
  decisions: { total: number; by_status: Record<string, number>; by_lever: Record<string, number>; failed: Row[] };
  score_moves: { sku: string; platform: string; state: string | null; score: number | null; delta_7d: number }[];
  experiments: { closed: number; by_outcome: Record<string, number>; harm: number; open: number };
  profit: {
    trailing_days: number;
    orders_counted: number;
    orders_pending: number;
    profit_cents: number;
    gates: { key: string; label: string; cents: number; cleared: boolean; gap_cents: number }[];
  };
  quiet_week: boolean;
}

export class AdvisorInputError extends Error {
  table: string;
  constructor(table: string, reason: string) {
    super("advisor input unreadable: " + table + " (" + reason + ")");
    this.name = "AdvisorInputError";
    this.table = table;
  }
}

// ---------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------

function errMsg(e: unknown): string {
  if (e && typeof e === "object" && "message" in e) return String((e as { message: unknown }).message);
  return String(e);
}

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

function str(v: unknown): string | null {
  return typeof v === "string" && v.length ? v : null;
}

function bump(m: Record<string, number>, k: string): void {
  m[k] = (m[k] ?? 0) + 1;
}

/** Rows or throw. null / non-array / error = table unreadable, never "empty". */
export function requireRows(table: string, res: ReadResult<Row[]> | null | undefined): Row[] {
  if (!res || typeof res !== "object") throw new AdvisorInputError(table, "no_result");
  if (res.error) throw new AdvisorInputError(table, errMsg(res.error));
  if (!Array.isArray(res.data)) throw new AdvisorInputError(table, "no_rows_array");
  return res.data;
}

async function readRows(table: string, p: () => Promise<ReadResult<Row[]>>): Promise<Row[]> {
  let res: ReadResult<Row[]>;
  try {
    res = await p();
  } catch (e) {
    throw new AdvisorInputError(table, errMsg(e));
  }
  return requireRows(table, res);
}

// ---------------------------------------------------------------
// Pure shaping
// ---------------------------------------------------------------

/** brain_settings singleton -> usage verdict. Missing / malformed row throws (fail closed). */
export function parseAdvisorUsage(res: ReadResult<Row | null> | null | undefined): AdvisorPacket["usage"] {
  const t = ADVISOR_TABLES.settings;
  if (!res || typeof res !== "object") throw new AdvisorInputError(t, "no_result");
  if (res.error) throw new AdvisorInputError(t, errMsg(res.error));
  const row = res.data;
  if (!row || typeof row !== "object" || Array.isArray(row)) throw new AdvisorInputError(t, "settings_missing");
  if (row.id !== undefined && row.id !== 1) throw new AdvisorInputError(t, "settings_wrong_id");
  let pct: number | null = null;
  if (row.usage_week_pct !== null && row.usage_week_pct !== undefined) {
    pct = num(row.usage_week_pct);
    if (pct === null || pct < 0 || pct > 100) throw new AdvisorInputError(t, "usage_week_pct_malformed");
  }
  const entered = str(row.usage_entered_at);
  const heavy = pct !== null && pct < HEAVY_USAGE_LIMIT_PCT;
  const skip = pct === null ? "usage_week_pct_null" : heavy ? null : "usage_week_pct_gte_" + HEAVY_USAGE_LIMIT_PCT;
  return { usage_week_pct: pct, usage_entered_at: entered, heavy_allowed: heavy, skip_reason: skip };
}

export function summarizeDecisions(rows: Row[]): AdvisorPacket["decisions"] {
  const by_status: Record<string, number> = {};
  const by_lever: Record<string, number> = {};
  const failed: Row[] = [];
  let total = 0;
  for (const r of rows) {
    if (r.is_test === true) continue;
    total++;
    const s = str(r.status) ?? "unknown";
    bump(by_status, s);
    bump(by_lever, str(r.lever) ?? "other");
    if (s === "failed" && failed.length < 10) {
      failed.push({ id: r.id, sku: r.sku, platform: r.platform, lever: r.lever, status_note: r.status_note });
    }
  }
  return { total, by_status, by_lever, failed };
}

export function summarizeScoreMoves(rows: Row[], limit: number = ADVISOR_SCORE_MOVERS): AdvisorPacket["score_moves"] {
  const out: AdvisorPacket["score_moves"] = [];
  for (const r of rows) {
    const d = num(r.delta_7d);
    const sku = str(r.sku);
    if (d === null || d === 0 || !sku) continue;
    out.push({ sku, platform: str(r.platform) ?? "overall", state: str(r.state), score: num(r.score), delta_7d: d });
  }
  out.sort((a, b) => Math.abs(b.delta_7d) - Math.abs(a.delta_7d) || a.sku.localeCompare(b.sku));
  return out.slice(0, limit);
}

export function summarizeExperiments(rows: Row[]): AdvisorPacket["experiments"] {
  const by_outcome: Record<string, number> = {};
  let closed = 0, harm = 0, open = 0;
  for (const r of rows) {
    if (r.is_test === true) continue;
    if (r.harm === true) harm++;
    if (r.closed_at) {
      closed++;
      bump(by_outcome, str(r.outcome) ?? "none");
    } else open++;
  }
  return { closed, by_outcome, harm, open };
}

/**
 * Orders-page profit for one order (resolveChannelProfit parity).
 * Returns null when the profit is unknown (eBay 'estimated': ad fee pending).
 */
export function resolveOrderProfitCents(order: Row, ebay?: Row | null, amazon?: Row | null): number | null {
  const sid = str(order.stripe_checkout_session_id) ?? "";
  const view = num(order.profit_cents);
  if (sid.startsWith("ebay_api_") && ebay) {
    const st = str(ebay.finance_status) ?? "missing";
    const net = num(ebay.ebay_net_profit_cents);
    if (isSettledFinanceStatus(st) && net !== null) return net;
    if (st === "estimated") return null;
    return view;
  }
  if (sid.startsWith("amazon_") && amazon) {
    const st = str(amazon.finance_status) ?? "missing";
    const net = num(amazon.amazon_net_profit_cents);
    if ((st === "complete" || st === "partial") && net !== null) return net;
    return view;
  }
  return view;
}

export function summarizeProfit(
  orders: Row[],
  ebayRows: Row[],
  amazonRows: Row[],
  trailingDays: number = ADVISOR_PROFIT_DAYS,
): AdvisorPacket["profit"] {
  const ebay = new Map<string, Row>();
  for (const r of ebayRows) {
    const sid = str(r.stripe_checkout_session_id);
    if (!sid) continue;
    const prev = ebay.get(sid);
    if (!prev || (!isSettledFinanceStatus(prev.finance_status) && isSettledFinanceStatus(r.finance_status))) ebay.set(sid, r);
  }
  const amazon = new Map<string, Row>();
  for (const r of amazonRows) {
    const sid = str(r.stripe_checkout_session_id);
    if (sid && !amazon.has(sid)) amazon.set(sid, r);
  }
  let cents = 0, counted = 0, pending = 0;
  for (const o of orders) {
    const sid = str(o.stripe_checkout_session_id);
    if (!sid) continue;
    const p = resolveOrderProfitCents(o, ebay.get(sid), amazon.get(sid));
    if (p === null) { pending++; continue; }
    cents += p;
    counted++;
  }
  const gates = ADVISOR_GATES.map((g) => ({
    key: g.key,
    label: g.label,
    cents: g.cents,
    cleared: cents >= g.cents,
    gap_cents: Math.max(0, g.cents - cents),
  }));
  return { trailing_days: trailingDays, orders_counted: counted, orders_pending: pending, profit_cents: cents, gates };
}

// ---------------------------------------------------------------
// Loader
// ---------------------------------------------------------------

function daysAgoIso(now: Date, days: number): string {
  return new Date(now.getTime() - days * 24 * 3600 * 1000).toISOString();
}

/**
 * Read-only advisor packet. Throws AdvisorInputError when any required table
 * or brain_settings cannot be read. Never writes, never calls a model.
 */
export async function loadAdvisorInputs(
  reader: AdvisorReader,
  opts: { now?: Date; lookbackDays?: number; profitDays?: number } = {},
): Promise<AdvisorPacket> {
  if (!reader || typeof reader !== "object") throw new AdvisorInputError("reader", "missing_reader");
  const now = opts.now ?? new Date();
  const lookback = opts.lookbackDays ?? ADVISOR_LOOKBACK_DAYS;
  const profitDays = opts.profitDays ?? ADVISOR_PROFIT_DAYS;
  const since = daysAgoIso(now, lookback);
  const profitSince = daysAgoIso(now, profitDays);

  let settingsRes: ReadResult<Row | null>;
  try {
    settingsRes = await reader.settings();
  } catch (e) {
    throw new AdvisorInputError(ADVISOR_TABLES.settings, errMsg(e));
  }
  const usage = parseAdvisorUsage(settingsRes);

  const [decisions, scores, experiments, orders] = await Promise.all([
    readRows(ADVISOR_TABLES.decisions, () => reader.decisionsSince(since)),
    readRows(ADVISOR_TABLES.scores, () => reader.skuScores()),
    readRows(ADVISOR_TABLES.experiments, () => reader.experimentsSince(since)),
    readRows(ADVISOR_TABLES.orders, () => reader.ordersSince(profitSince)),
  ]);

  const sids = [...new Set(orders.map((o) => str(o.stripe_checkout_session_id)).filter(Boolean) as string[])].sort();
  const ebayIds = sids.filter((s) => s.startsWith("ebay_api_"));
  const amazonIds = sids.filter((s) => s.startsWith("amazon_"));
  const [ebayRows, amazonRows] = await Promise.all([
    ebayIds.length ? readRows(ADVISOR_TABLES.ebayFinance, () => reader.ebayFinance(ebayIds)) : Promise.resolve([] as Row[]),
    amazonIds.length ? readRows(ADVISOR_TABLES.amazonFinance, () => reader.amazonFinance(amazonIds)) : Promise.resolve([] as Row[]),
  ]);

  const d = summarizeDecisions(decisions);
  const moves = summarizeScoreMoves(scores);
  const x = summarizeExperiments(experiments);
  const profit = summarizeProfit(orders, ebayRows, amazonRows, profitDays);
  const quiet = d.total === 0 && moves.length === 0 && x.closed === 0 && x.open === 0 && profit.orders_counted === 0;

  return {
    generated_at: now.toISOString(),
    since,
    profit_since: profitSince,
    usage,
    decisions: d,
    score_moves: moves,
    experiments: x,
    profit,
    quiet_week: quiet,
  };
}
