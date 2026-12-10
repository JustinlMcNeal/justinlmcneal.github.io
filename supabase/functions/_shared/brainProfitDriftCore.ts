/**
 * KK Brain profit drift — pure compare (brain/25-profit-sot-audit phase 8).
 *
 * Compares v_brain_order_profit_parts.profit_cents to v_order_summary_plus.profit_cents
 * for the trailing 30 days. A break is any session off by more than 1 cent (a null on
 * one side and a number on the other counts; null on both is pending, not a break),
 * a session present in only one view, or 30-day totals that differ by more than 100 cents.
 * Output is counts and cents only (no session ids, no buyer data).
 *
 * Pure module: zero Deno, zero URL imports, zero node: imports, no I/O.
 */

export const PROFIT_DRIFT_ISSUE_KEY = "profit-drift";
export const PROFIT_DRIFT_WINDOW_DAYS = 30;
export const PROFIT_DRIFT_SESSION_TOLERANCE_CENTS = 1;
export const PROFIT_DRIFT_TOTAL_TOLERANCE_CENTS = 100;

export type ProfitRow = { stripe_checkout_session_id: string | null; profit_cents: number | string | null };

export type ProfitDriftResult = {
  window_days: number;
  parts_count: number;
  summary_count: number;
  parts_total_cents: number;
  summary_total_cents: number;
  total_diff_cents: number;
  pending_count: number;
  sessions_off: number;
  sessions_missing_in_parts: number;
  sessions_missing_in_summary: number;
  max_session_diff_cents: number;
  session_tolerance_cents: number;
  total_tolerance_cents: number;
  broken: boolean;
};

/** Dedupe key for the one health bell + decision: YYYY-MM-DD:profit-drift (America/New_York date). */
export function profitDriftDedupeKey(etDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(etDate)) throw new Error("profit_drift: bad ET date " + etDate);
  return etDate + ":" + PROFIT_DRIFT_ISSUE_KEY;
}

function cents(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n) : null;
}

function toMap(rows: ProfitRow[]): Map<string, number | null> {
  const m = new Map<string, number | null>();
  for (const r of rows || []) {
    const id = r && typeof r.stripe_checkout_session_id === "string" ? r.stripe_checkout_session_id : "";
    if (!id) continue;
    m.set(id, cents(r.profit_cents));
  }
  return m;
}

function total(m: Map<string, number | null>): number {
  let t = 0;
  for (const v of m.values()) if (v !== null) t += v;
  return t;
}

export function compareProfitDrift(parts: ProfitRow[], summary: ProfitRow[]): ProfitDriftResult {
  const p = toMap(parts);
  const s = toMap(summary);
  let pending = 0, off = 0, missParts = 0, missSummary = 0, maxDiff = 0;
  for (const [id, sv] of s) {
    if (!p.has(id)) { missParts++; continue; }
    const pv = p.get(id) ?? null;
    if (pv === null && sv === null) { pending++; continue; }
    if (pv === null || sv === null) { off++; continue; }
    const d = Math.abs(pv - sv);
    if (d > maxDiff) maxDiff = d;
    if (d > PROFIT_DRIFT_SESSION_TOLERANCE_CENTS) off++;
  }
  for (const id of p.keys()) if (!s.has(id)) missSummary++;
  const pt = total(p);
  const st = total(s);
  const diff = pt - st;
  const broken = off > 0 || missParts > 0 || missSummary > 0 || Math.abs(diff) > PROFIT_DRIFT_TOTAL_TOLERANCE_CENTS;
  return {
    window_days: PROFIT_DRIFT_WINDOW_DAYS,
    parts_count: p.size,
    summary_count: s.size,
    parts_total_cents: pt,
    summary_total_cents: st,
    total_diff_cents: diff,
    pending_count: pending,
    sessions_off: off,
    sessions_missing_in_parts: missParts,
    sessions_missing_in_summary: missSummary,
    max_session_diff_cents: maxDiff,
    session_tolerance_cents: PROFIT_DRIFT_SESSION_TOLERANCE_CENTS,
    total_tolerance_cents: PROFIT_DRIFT_TOTAL_TOLERANCE_CENTS,
    broken,
  };
}
