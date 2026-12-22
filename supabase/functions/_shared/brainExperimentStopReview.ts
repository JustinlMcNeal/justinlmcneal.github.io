/**
 * KK Brain data-based experiment stops — nightly v2 review + start fields / start gate
 * (brain/67-data-based-experiment-stops phase 3, old phases 6 and 7).
 *
 * Spec: docs/plans/brain/67-data-based-experiment-stops/RULES.md sections 3, 4, 7-11.
 *
 * - reviewV2: pure verdict for one rules_version = 2 row. It takes the UNCHANGED v1
 *   judgment (judgeExperiment) only for its harm / contamination signals, so the harm
 *   math is not touched, then applies the stop core's min / target / cap / settlement
 *   decision and the v2 keep bar. v1 rows never reach this function.
 * - v2StartFields / v2ActivationFields: what a start path writes for a v2 row.
 * - checkStartGate: reads the listing's trailing daily traffic and applies the start gate
 *   (click, conversion, money). A refusal is logged by the caller with hold reason
 *   visibility_first; nothing is started.
 *
 * Imports only the plan 67 stop modules (no Deno, node:, or network). Node 24 imports it directly.
 */

import {
  VISIBILITY_FIRST,
  addDays,
  adjustedLift,
  classifyExperiment,
  etDate,
  judgeV2,
  startGate,
  stepSpec,
  stopDecision,
  stopProgress,
  v2Window,
  type ChangeKind,
  type FunnelStep,
  type PeriodTotals,
  type StopMetric,
  type TrafficDay,
} from "./brainExperimentStopCore.ts";
import type { LoadedStopInputs, ReadClient } from "./brainExperimentStopLoad.ts";

export { VISIBILITY_FIRST };

export interface V2Row {
  sku?: string | null;
  platform?: string | null;
  lever?: string | null;
  change_text?: string | null;
  rules_version?: number | string | null;
  funnel_step?: string | null;
  stop_metric?: string | null;
  sample_target?: number | string | null;
  min_ends_at?: string | null;
  cap_ends_at?: string | null;
  started_at?: string | null;
  policy_flags?: unknown;
}

/** rules_version = 2 (number or numeric string). Missing / 1 = v1, runs exactly as today. */
export function isV2Row(e: { rules_version?: unknown } | null | undefined): boolean {
  return !!e && Number(e.rules_version) === 2;
}

function pf(row: V2Row): Record<string, unknown> {
  const f = row.policy_flags;
  return f && typeof f === "object" && !Array.isArray(f) ? (f as Record<string, unknown>) : {};
}

/** Change kind + step for a stored row (lever + change_text / optimizer field in policy_flags). */
export function rowClassification(row: V2Row) {
  const f = pf(row);
  const hint = f.listing_lever ?? f.edit ?? f.change_kind ?? null;
  return classifyExperiment({ lever: row.lever, change_text: row.change_text, change_kind: hint, platform: row.platform });
}

// ------------------------------------------------------------------
// Nightly review (old phase 6)
// ------------------------------------------------------------------

export interface V1Signals {
  harm: boolean;
  harm_reason: string | null;
  contamination_reason: string | null;
  closed_reason: string | null;
  outcome: string | null;
  metrics_after: { profit_per_unit_cents: number | null; unsettled_orders: number };
}

export interface ProfitOrder {
  ordered_at: string | number | Date;
  finance_status?: string | null;
  profit_cents: number;
}

export interface ReviewV2Input {
  row: V2Row;
  now: string | number | Date;
  v1: V1Signals;
  loaded: LoadedStopInputs | null;
  load_error?: string | null;
  /** Settled, share-allocated orders for the SKU (money step profit per impression). */
  settled_orders?: readonly ProfitOrder[];
}

export interface ReviewV2Result {
  action: "hold" | "close";
  outcome: "keep" | "revert" | "inconclusive" | null;
  status: "active" | "kept" | "reverted" | "inconclusive";
  closed_reason: string | null;
  harm: boolean;
  harm_reason: string | null;
  contamination_reason: string | null;
  settlement_grace_until: string | null;
  sample_progress: number | null;
  comparison: Record<string, unknown> | null;
  decision_reason: string;
  funnel_step: FunnelStep | null;
}

const MONEY_STEPS = new Set<FunnelStep>(["money"]);

function profitBetween(orders: readonly ProfitOrder[] | undefined, from: string, to: string): number {
  let sum = 0;
  for (const o of orders ?? []) {
    const d = etDate(o.ordered_at);
    if (d >= from && d <= to) sum += Number(o.profit_cents) || 0;
  }
  return sum;
}

export function reviewV2(i: ReviewV2Input): ReviewV2Result {
  const row = i.row;
  const cls = rowClassification(row);
  const step = (row.funnel_step as FunnelStep | null) || cls?.step || null;
  const spec = step ? stepSpec(step) : null;
  const metric = ((row.stop_metric as StopMetric | null) || spec?.stop_metric || "clicks") as StopMetric;
  const target = Number(row.sample_target ?? spec?.sample_target ?? 0) || 0;
  const startedAt = String(row.started_at ?? "");
  const w = v2Window(startedAt || i.now);

  const base = {
    harm: false,
    harm_reason: null as string | null,
    contamination_reason: null as string | null,
    settlement_grace_until: null as string | null,
    sample_progress: null as number | null,
    comparison: null as Record<string, unknown> | null,
    funnel_step: step,
  };
  const hold = (reason: string, extra: Partial<ReviewV2Result> = {}): ReviewV2Result => ({
    ...base, action: "hold", outcome: null, status: "active", closed_reason: reason, decision_reason: reason, ...extra,
  });
  const close = (
    outcome: "keep" | "revert" | "inconclusive",
    reason: string,
    extra: Partial<ReviewV2Result> = {},
  ): ReviewV2Result => ({
    ...base,
    action: "close",
    outcome,
    status: outcome === "keep" ? "kept" : outcome === "revert" ? "reverted" : "inconclusive",
    closed_reason: reason,
    decision_reason: reason,
    ...extra,
  });

  // 1) Contamination and early harm: unchanged v1 behavior (harm math untouched).
  if (i.v1.contamination_reason) {
    return close("inconclusive", "contaminated", { contamination_reason: i.v1.contamination_reason });
  }

  const loaded = i.loaded;
  const progress = loaded ? stopProgress(metric, loaded.after.totals) : null;
  let comparison: Record<string, unknown> | null = null;
  if (loaded) {
    comparison = {
      basis: loaded.group.basis,
      members: loaded.group.members,
      before: { from: loaded.before.from, to: loaded.before.to, thin: loaded.before.thin },
      after: { from: loaded.after.from, to: loaded.after.to },
      judged_at: new Date(typeof i.now === "number" ? i.now : Date.parse(String(i.now instanceof Date ? i.now.toISOString() : i.now))).toISOString(),
    };
  }
  base.sample_progress = progress;
  base.comparison = comparison;

  // Early harm: the unchanged v1 harm check (mid-window early_harm_stop, or harm at the v1 window end).
  if (i.v1.harm) {
    const reason = i.v1.closed_reason === "window_harm" ? "window_harm" : "early_harm_stop";
    return close("revert", reason, { harm: true, harm_reason: i.v1.harm_reason });
  }

  if (!loaded || progress == null) {
    // Traffic unreadable: never close on missing data; hold and surface the error.
    return hold("stop_inputs_unreadable", { decision_reason: "stop_inputs_unreadable:" + (i.load_error ?? "none") });
  }

  const money = step != null && MONEY_STEPS.has(step);
  const d = stopDecision({
    started_at: startedAt,
    now: i.now,
    progress,
    target,
    min_ends_at: row.min_ends_at ?? w.min_ends_at,
    cap_ends_at: row.cap_ends_at ?? w.cap_ends_at,
    settlement: money ? { unsettled_orders: i.v1.metrics_after.unsettled_orders, grace_hours: 48 } : null,
  });

  if (d.action === "hold") {
    return hold(d.reason, d.settlement_grace_until ? { settlement_grace_until: d.settlement_grace_until } : {});
  }
  if (d.action === "close") {
    return close("inconclusive", "not_enough_traffic");
  }

  // judge at target
  const before: PeriodTotals = { ...loaded.before.totals };
  const after: PeriodTotals = { ...loaded.after.totals };
  let groupBefore: PeriodTotals | null = loaded.group_before ? { ...loaded.group_before } : null;
  let groupAfter: PeriodTotals | null = loaded.group_after ? { ...loaded.group_after } : null;
  if (money) {
    before.profit_cents = profitBetween(i.settled_orders, loaded.before.from, loaded.before.to);
    after.profit_cents = profitBetween(i.settled_orders, loaded.after.from, loaded.after.to);
    // Comparison members' settled profit is not loaded: money uses the raw ratio ("no comparison group").
    groupBefore = null;
    groupAfter = null;
  }
  const lift = adjustedLift({ step: step ?? "click", listing_before: before, listing_after: after, group_before: groupBefore, group_after: groupAfter });
  const kind: ChangeKind = cls?.kind ?? "unknown";
  const j = judgeV2({
    kind,
    cost_class: cls?.cost_class ?? null,
    change_text: row.change_text,
    adjusted_lift: lift.adjusted_lift,
    harm: i.v1.harm,
    harm_reason: i.v1.harm ? (i.v1.closed_reason ?? "window_harm") : null,
    profit_per_unit_cents: i.v1.metrics_after.profit_per_unit_cents,
    no_comparison_group: lift.no_comparison_group,
    thin_baseline: loaded.before.thin,
  });
  const cmp = {
    ...(comparison ?? {}),
    judged_metric: spec?.judged_metric ?? null,
    listing_before: lift.listing_before,
    listing_after: lift.listing_after,
    listing_ratio: lift.listing_ratio,
    group_before: lift.group_before,
    group_after: lift.group_after,
    group_ratio: lift.group_ratio,
    adjusted_lift: lift.adjusted_lift,
    no_comparison_group: lift.no_comparison_group,
    thin_baseline: loaded.before.thin,
    notes: lift.notes,
    verdict: j.closed_reason,
  };
  return close(j.outcome, j.closed_reason, {
    comparison: cmp,
    harm: j.harm,
    harm_reason: j.harm ? (i.v1.harm_reason ?? (j.closed_reason === "window_harm" ? "negative_profit_per_unit" : j.closed_reason)) : null,
  });
}

// ------------------------------------------------------------------
// Start fields + start gate (old phase 7)
// ------------------------------------------------------------------

/** Proposal-time v2 fields (no clock yet); null when the lever / platform stays v1. */
export function v2StartFields(input: {
  lever: unknown; change_text?: unknown; change_kind?: unknown; platform?: unknown;
}): Record<string, unknown> | null {
  const cls = classifyExperiment(input);
  if (!cls) return null;
  return { rules_version: 2, funnel_step: cls.step, stop_metric: cls.stop_metric, sample_target: cls.sample_target };
}

/** Activation-time v2 fields: min = start + 7d, cap = start + 30d, window_ends_at = cap. */
export function v2ActivationFields(input: {
  lever: unknown; change_text?: unknown; change_kind?: unknown; platform?: unknown;
}, startedAt: string | number | Date): Record<string, unknown> | null {
  const f = v2StartFields(input);
  if (!f) return null;
  const w = v2Window(startedAt);
  return { ...f, min_ends_at: w.min_ends_at, cap_ends_at: w.cap_ends_at, window_ends_at: w.window_ends_at };
}

export interface StartGateResult {
  gated: boolean;
  allowed: boolean;
  hold_reason: string | null;
  step: FunnelStep | null;
  pace_per_day: number | null;
  projected_days: number | null;
  error?: string | null;
}

/**
 * Start gate for one prospective start. Visibility steps and v1 levers are not gated.
 * Reads daily traffic for the listing (product code or eBay SKU). Unreadable traffic fails closed.
 */
export async function checkStartGate(sb: ReadClient, input: {
  sku: string;
  lever: unknown;
  change_text?: unknown;
  change_kind?: unknown;
  platform?: unknown;
  now?: Date;
}): Promise<StartGateResult> {
  const cls = classifyExperiment(input);
  if (!cls || cls.step === "visibility") {
    return { gated: false, allowed: true, hold_reason: null, step: cls?.step ?? null, pace_per_day: null, projected_days: null };
  }
  const sku = String(input.sku ?? "").trim();
  try {
    const prod = await sb.from("products").select("code, ebay_sku, ebay_listing_id").eq("code", sku);
    let rowsP = (prod.data ?? []) as Array<{ code?: string | null; ebay_sku?: string | null; ebay_listing_id?: string | null }>;
    if (prod.error) throw new Error(prod.error.message ?? "products");
    if (!rowsP.length) {
      const alt = await sb.from("products").select("code, ebay_sku, ebay_listing_id").eq("ebay_sku", sku);
      if (alt.error) throw new Error(alt.error.message ?? "products");
      rowsP = (alt.data ?? []) as typeof rowsP;
    }
    const p = rowsP[0] ?? null;
    const keys = [...new Set([sku, p?.code, p?.ebay_sku].filter((x): x is string => !!x))];
    const since = addDays(etDate(input.now ?? new Date()), -16);
    const t = await sb.from("brain_ebay_listing_traffic")
      .select("listing_id, product_code, metric_date, impressions, views, search_impressions, search_views, click_through_rate, transactions")
      .gte("metric_date", since);
    if (t.error) throw new Error(t.error.message ?? "traffic");
    const all = (Array.isArray(t.data) ? t.data : []) as Array<TrafficDay & { listing_id?: string | null; product_code?: string | null }>;
    let last: string | null = null;
    const dates = new Set<string>();
    for (const r of all) {
      const d = String(r.metric_date).slice(0, 10);
      dates.add(d);
      if (!last || d > last) last = d;
    }
    const lid = p?.ebay_listing_id ? String(p.ebay_listing_id) : null;
    const mine = all
      .filter((r) => (lid && String(r.listing_id ?? "") === lid) || keys.includes(String(r.product_code ?? "").trim()))
      .map((r) => ({ ...r, metric_date: String(r.metric_date).slice(0, 10) }));
    // No imported traffic at all (import not running): the gate cannot judge pace, so it does not refuse.
    if (!last) return { gated: false, allowed: true, hold_reason: null, step: cls.step, pace_per_day: null, projected_days: null };
    const asOf = last ?? etDate(input.now ?? new Date());
    const g = startGate({ step: cls.step, rows: mine, as_of: asOf, imported_days: Math.min(14, dates.size) || null });
    return { gated: true, allowed: g.allowed, hold_reason: g.hold_reason, step: cls.step, pace_per_day: g.pace_per_day, projected_days: g.projected_days };
  } catch (e) {
    return { gated: true, allowed: false, hold_reason: VISIBILITY_FIRST, step: cls.step, pace_per_day: null, projected_days: null, error: e instanceof Error ? e.message : String(e) };
  }
}
