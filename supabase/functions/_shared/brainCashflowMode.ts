// KK Brain plan 37 phase 3 -- pulse mode:"cashflow" runner (read-only).
// Reads one v_brain_cashflow_30d row and returns the forecast plus a read-only "can we afford X" answer.
// Writes ZERO rows (no bell, no decision, no settings) even when brain_settings.cash_alerts_enabled is true.
// No spend, no order, no bank connector. Cash in = trailing 30d contribution, not a bank balance.

import { affordAnswer, forecastSummary, gateWhatIf, NOT_BANK_LABEL, parseAmountCents, type AffordKind, type CashflowRow } from "./cashflowAfford.ts";

export const CASHFLOW_MODE = "cashflow" as const;
export type CashflowMode = typeof CASHFLOW_MODE;
export const CASHFLOW_VIEW = "v_brain_cashflow_30d";

export function isCashflowMode(v: unknown): v is CashflowMode {
  return v === CASHFLOW_MODE;
}

function kindOf(v: unknown): AffordKind {
  return v === "tool" || v === "other" ? v : "parcel";
}

// deno-lint-ignore no-explicit-any
type Sb = { from: (t: string) => any };

export async function runCashflowMode(
  sb: Sb,
  opts: { body?: Record<string, unknown> | null },
): Promise<{ http: number; body: Record<string, unknown> }> {
  const body = opts.body ?? {};
  const dryRun = body.dry_run === true;
  const { data, error } = await sb.from(CASHFLOW_VIEW).select("*").limit(1).maybeSingle();
  if (error) {
    return { http: 500, body: { ok: false, mode: CASHFLOW_MODE, error: "cashflow_view_failed", detail: String(error.message ?? error), written: 0, dry_run: dryRun } };
  }
  const row = (data ?? {}) as CashflowRow & Record<string, unknown>;
  const amount = parseAmountCents(body.amount_cents);
  const afford = amount === null ? null : affordAnswer(row, amount, kindOf(body.kind));
  const whatIfDelta = parseAmountCents(body.what_if_cents);
  return {
    http: 200,
    body: {
      ok: true,
      mode: CASHFLOW_MODE,
      dry_run: dryRun,
      read_only: true,
      written: 0,
      label: NOT_BANK_LABEL,
      view_found: data != null,
      view: data ?? null,
      forecast: forecastSummary(row),
      afford,
      gate_what_if: whatIfDelta === null ? null : gateWhatIf(row.trailing_profit_cents, whatIfDelta),
    },
  };
}
