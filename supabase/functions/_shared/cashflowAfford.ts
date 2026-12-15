// KK Brain plan 37 phase 2 -- cashflow afford math (pure).
// No IO, no Supabase, no spend, no order. Mirrors v_brain_cashflow_30d.
// Cash in = trailing 30d profit_cents contribution, NOT a bank balance.

export const SAFE_CAP_MAX_CENTS = 50000; // $500
export const SAFE_CAP_SHARE = 0.5;
export const GATES_CENTS = [10000, 15000, 20000] as const; // $100 / $150 / $200
export const NOT_BANK_LABEL = "Contribution, not cash in the bank.";

export type CashflowRow = {
  trailing_profit_cents?: number | string | null;
  planned_parcel_cents?: number | string | null;
  tools_cents_30d?: number | string | null;
};

export type AffordKind = "parcel" | "tool" | "other";

export type AffordAnswer = {
  kind: AffordKind;
  amount_cents: number;
  verdict: "allow" | "refuse";
  cap_cents: number;
  shortfall_cents: number;
  reason: string;
  read_only: true;
  label: string;
};

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "" || typeof v === "boolean") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

export function dollars(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  return sign + "$" + (Math.abs(cents) / 100).toFixed(2);
}

/** min($500, 50% of trailing profit); 0 when profit missing, zero, or negative. */
export function safeParcelCapCents(trailingProfitCents: unknown): number {
  const p = num(trailingProfitCents);
  if (p === null || p <= 0) return 0;
  return Math.min(SAFE_CAP_MAX_CENTS, Math.floor(p * SAFE_CAP_SHARE));
}

export function runRateCentsPerDay(trailingProfitCents: unknown): number | null {
  const p = num(trailingProfitCents);
  if (p === null) return null;
  return Math.round((p / 30) * 100) / 100;
}

export function cashOutCents(row: CashflowRow): number {
  return Math.max(0, num(row.planned_parcel_cents) ?? 0) + Math.max(0, num(row.tools_cents_30d) ?? 0);
}

/** (trailing - cash out) / run rate, floored at 0; null when run rate <= 0 or missing. */
export function coverageDays(row: CashflowRow): number | null {
  const p = num(row.trailing_profit_cents);
  const rr = runRateCentsPerDay(p);
  if (p === null || rr === null || rr <= 0) return null;
  return Math.max(0, Math.floor((p - cashOutCents(row)) / rr));
}

/** Amount still needed for each monthly gate (0 when reached). */
export function gateDistances(trailingProfitCents: unknown): { gate_cents: number; gap_cents: number; met: boolean }[] {
  const p = num(trailingProfitCents) ?? 0;
  return GATES_CENTS.map((g) => ({ gate_cents: g, gap_cents: Math.max(0, g - p), met: p >= g }));
}

/** What-if: gates if trailing profit moved by deltaCents (e.g. a planned sale). */
export function gateWhatIf(trailingProfitCents: unknown, deltaCents: unknown) {
  const p = num(trailingProfitCents) ?? 0;
  const d = num(deltaCents) ?? 0;
  return gateDistances(p + d);
}

export function parseAmountCents(v: unknown): number | null {
  const n = num(v);
  if (n === null || n <= 0) return null;
  return Math.round(n);
}

/**
 * Read-only "can we afford X". Parcel/other: allow only when amount <= safe cap,
 * otherwise refuse with the shortfall. Tools: not in the gate, but still checked
 * against the cap so a $0-profit month refuses everything.
 */
export function affordAnswer(row: CashflowRow, amountCentsIn: unknown, kind: AffordKind = "parcel"): AffordAnswer {
  const cap = safeParcelCapCents(row.trailing_profit_cents);
  const amount = parseAmountCents(amountCentsIn);
  if (amount === null) {
    return { kind, amount_cents: 0, verdict: "refuse", cap_cents: cap, shortfall_cents: 0,
      reason: "No valid amount given.", read_only: true, label: NOT_BANK_LABEL };
  }
  if (cap <= 0) {
    return { kind, amount_cents: amount, verdict: "refuse", cap_cents: 0, shortfall_cents: amount,
      reason: "Safe cap is $0: trailing 30d profit is missing, zero, or negative.", read_only: true, label: NOT_BANK_LABEL };
  }
  if (amount > cap) {
    return { kind, amount_cents: amount, verdict: "refuse", cap_cents: cap, shortfall_cents: amount - cap,
      reason: dollars(amount) + " is over the safe cap " + dollars(cap) + " by " + dollars(amount - cap) + ".",
      read_only: true, label: NOT_BANK_LABEL };
  }
  return { kind, amount_cents: amount, verdict: "allow", cap_cents: cap, shortfall_cents: 0,
    reason: dollars(amount) + " fits the safe cap " + dollars(cap) + (kind === "tool" ? " (tools are not in the gate)." : "."),
    read_only: true, label: NOT_BANK_LABEL };
}

/** Full forecast summary from one v_brain_cashflow_30d row. */
export function forecastSummary(row: CashflowRow) {
  return {
    trailing_profit_cents: num(row.trailing_profit_cents),
    run_rate_cents_per_day: runRateCentsPerDay(row.trailing_profit_cents),
    cash_out_cents: cashOutCents(row),
    coverage_days: coverageDays(row),
    safe_parcel_cap_cents: safeParcelCapCents(row.trailing_profit_cents),
    gates: gateDistances(row.trailing_profit_cents),
    label: NOT_BANK_LABEL,
  };
}
