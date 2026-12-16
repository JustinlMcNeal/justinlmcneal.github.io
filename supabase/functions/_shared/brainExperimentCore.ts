/**
 * KK Brain learning loop — pure rules core (brain/07-learning-loop phase 3).
 *
 * No imports on purpose: Deno edge functions import this through
 * brainExperiment.ts (phase 6), and
 * `node scripts/brain/brain-experiment-selftest.mjs` imports it directly
 * (Node 24 strips the types). Erasable TypeScript only: no enums, no
 * namespaces, no parameter properties, no Deno / esm.sh / marketplace /
 * Supabase imports. Zero I/O: every function is a pure decision on inputs.
 *
 * Mirrors the plan README "Decisions / Locked" table and the Decision
 * status map. The DB guard (20261220_brain_experiments.sql) is the real
 * enforcer for status moves; this gives callers an early, readable answer.
 *
 * brain/45-experiment-review phase 2 adds: mixed-cart share rule (line
 * revenue share, equal split when revenue is missing or zero), one
 * thin-window extension then `sample_below_floor`, the zero-baseline keep
 * rule (`window_keep_from_zero_baseline`), and sticky stockout memory
 * (`policy_flags.stockout_seen`).
 */

// ------------------------------------------------------------------
// Levers & windows
// ------------------------------------------------------------------

export const CANONICAL_LEVERS = [
  "image",
  "title",
  "price",
  "ads",
  "bundle",
  "ship_offer",
  "relaunch",
  "season",
  "supplier",
] as const;

export type CanonicalLever = (typeof CANONICAL_LEVERS)[number];

/** Alias map across Plans 07/08/14/15/16/29 lever tokens. */
export const LEVER_ALIASES: Readonly<Record<string, CanonicalLever>> = Object.freeze({
  image: "image",
  images: "image",
  title: "title",
  ebay_title: "title",
  description: "title",
  ebay_description: "title",
  aspects: "title",
  ebay_aspects: "title",
  price: "price",
  ebay_price: "price",
  ads: "ads",
  ebay_ads: "ads",
  bundle: "bundle",
  bundle_discount: "bundle",
  ship_offer: "ship_offer",
  best_offer: "ship_offer",
  relaunch: "relaunch",
  season: "season",
  supplier: "supplier",
});

/** Canonical lever for a token (case/space/dash tolerant), or null if unknown. */
export function canonicalLever(token: unknown): CanonicalLever | null {
  if (typeof token !== "string") return null;
  const key = token.trim().toLowerCase().replace(/[\s-]+/g, "_");
  return Object.prototype.hasOwnProperty.call(LEVER_ALIASES, key) ? LEVER_ALIASES[key] : null;
}

/** Window range per canonical lever (days). season/supplier have no window. */
export const WINDOW_RANGES: Readonly<Record<CanonicalLever, { min: number; max: number; default: number } | null>> =
  Object.freeze({
    image: { min: 7, max: 10, default: 10 },
    title: { min: 10, max: 14, default: 14 },
    price: { min: 14, max: 21, default: 21 },
    ads: { min: 14, max: 21, default: 21 },
    bundle: { min: 14, max: 21, default: 21 },
    ship_offer: { min: 14, max: 21, default: 21 },
    relaunch: { min: 14, max: 14, default: 14 },
    season: null,
    supplier: null,
  });

/** Default window days for a lever token; null for season/supplier/unknown. */
export function windowFor(token: unknown): number | null {
  const lever = canonicalLever(token);
  if (!lever) return null;
  const r = WINDOW_RANGES[lever];
  return r ? r.default : null;
}

/** Levers that change a marketplace listing's sales (need sellable stock > 0 to propose). */
export function isMarketplaceSalesLever(token: unknown): boolean {
  const lever = canonicalLever(token);
  return lever !== null && lever !== "season" && lever !== "supplier";
}

/** Matches the DB: lower(trim(regexp_replace(change_text, '\s+', ' ', 'g'))). Null for empty. */
export function normalizeChangeFingerprint(changeText: unknown): string | null {
  if (typeof changeText !== "string") return null;
  const fp = changeText.replace(/\s+/g, " ").trim().toLowerCase();
  return fp.length ? fp : null;
}

// ------------------------------------------------------------------
// Experiment statuses
// ------------------------------------------------------------------

export const EXPERIMENT_STATUSES = [
  "proposed",
  "active",
  "kept",
  "reverted",
  "inconclusive",
  "skipped",
  "cancelled",
] as const;

export type ExperimentStatus = (typeof EXPERIMENT_STATUSES)[number];
export type ExperimentOutcome = "keep" | "revert" | "inconclusive";

/** skipped = pre-activate policy skip; cancelled = post-propose withdraw. */
export const EXPERIMENT_MOVES: Readonly<Record<ExperimentStatus, readonly ExperimentStatus[]>> = Object.freeze({
  proposed: Object.freeze(["active", "skipped", "cancelled"] as ExperimentStatus[]),
  active: Object.freeze(["kept", "reverted", "inconclusive", "cancelled"] as ExperimentStatus[]),
  kept: Object.freeze([] as ExperimentStatus[]),
  reverted: Object.freeze([] as ExperimentStatus[]),
  inconclusive: Object.freeze([] as ExperimentStatus[]),
  skipped: Object.freeze([] as ExperimentStatus[]),
  cancelled: Object.freeze([] as ExperimentStatus[]),
});

export function isExperimentStatus(s: unknown): s is ExperimentStatus {
  return typeof s === "string" && (EXPERIMENT_STATUSES as readonly string[]).includes(s);
}

/**
 * True only for a legal move. Pass the lever to also enforce the guard's
 * "season / supplier never go active" rule.
 */
export function canMoveExperiment(from: unknown, to: unknown, lever?: unknown): boolean {
  if (!isExperimentStatus(from) || !isExperimentStatus(to)) return false;
  if (!EXPERIMENT_MOVES[from].includes(to)) return false;
  if (to === "active" && lever !== undefined) {
    const l = canonicalLever(lever);
    if (l === null || l === "season" || l === "supplier") return false;
  }
  return true;
}

/** Closed experiment status for an outcome (keep -> kept, ...). */
export function statusForOutcome(outcome: ExperimentOutcome): ExperimentStatus {
  if (outcome === "keep") return "kept";
  if (outcome === "revert") return "reverted";
  return "inconclusive";
}

/** brain_decisions status per the Decision status map (brainLog guard-safe). */
export function decisionStatusForOutcome(
  outcome: ExperimentOutcome | "refused",
): "acted" | "reverted" | "inconclusive" | "dismissed" {
  if (outcome === "keep") return "acted";
  if (outcome === "revert") return "reverted";
  if (outcome === "inconclusive") return "inconclusive";
  if (outcome === "refused") return "dismissed";
  throw new Error(`brain_experiment: unknown outcome "${String(outcome)}"`);
}

// ------------------------------------------------------------------
// Finance / order helpers (Plan 06 + v_order_summary_plus parity)
// ------------------------------------------------------------------

export const SETTLED_FINANCE_STATUSES = ["complete", "estimated_no_ad_fee"] as const;

/** complete or estimated_no_ad_fee (organic / 0%-ad eBay orders count as settled). */
export function isSettledFinanceStatus(s: unknown): boolean {
  return typeof s === "string" && (SETTLED_FINANCE_STATUSES as readonly string[]).includes(s);
}

/** Plan 65: a settled finance row counts toward experiment profit only after label cost is known (> 0). */
export function ebayLabelKnown(financeStatus: unknown, labelCostCents: unknown): boolean {
  if (!isSettledFinanceStatus(financeStatus)) return false;
  const n = typeof labelCostCents === "number" ? labelCostCents : Number(labelCostCents);
  return Number.isFinite(n) && n > 0;
}

/**
 * Plan 65: keep never fires on negative labeled profit per unit, nor when the only
 * window sales are still label-pending (no labeled profit yet = not a win).
 */
export function keepBlockedByLabel(ppu: number | null, unsettledOrders: number): boolean {
  if (ppu !== null && ppu < 0) return true;
  return ppu === null && (Number(unsettledOrders) || 0) > 0;
}

/** One eBay order touching the experiment SKU (joined v_ebay_order_profit + orders_raw + line_items_raw). */
export interface WindowOrder {
  order_id: string;
  ordered_at: string | number | Date;
  finance_status: string | null;
  /** product_code of every line (duplicates allowed: multi-variant single-SKU orders). */
  product_codes: readonly string[];
  /** Units of the experiment SKU in this order. */
  units: number;
  /** Pre-refund order profit in cents (v_ebay_order_profit). */
  profit_cents: number;
  refund_status?: string | null;
  refund_reason?: string | null;
  refund_amount_cents?: number | null;
  /** True when any line_items_raw row for the bridged session has product_id IS NULL. */
  has_unmapped_line?: boolean;
  /**
   * Plan 45: line revenue in cents summed per product_code (mixed-cart share
   * rule). Missing / zero total -> equal split across distinct codes.
   */
  line_revenue_cents?: Readonly<Record<string, number>> | null;
}

/** refund_status = 'full' AND COALESCE(refund_reason, 'cancelled_before_ship') = 'cancelled_before_ship'. */
export function isCancelledBeforeShip(o: Pick<WindowOrder, "refund_status" | "refund_reason">): boolean {
  return o.refund_status === "full" && (o.refund_reason ?? "cancelled_before_ship") === "cancelled_before_ship";
}

/** Profit minus post-ship refund_amount_cents (pre-ship cancels are excluded upstream). */
export function netProfitCents(o: WindowOrder): number {
  const base = Number(o.profit_cents) || 0;
  if (isCancelledBeforeShip(o)) return base;
  const refund = Number(o.refund_amount_cents) || 0;
  return refund > 0 ? base - refund : base;
}

/** COUNT(DISTINCT product_code) = 1 and that code is the SKU. */
export function isSingleSkuOrder(o: WindowOrder, sku: string): boolean {
  const codes = new Set((o.product_codes ?? []).filter((c) => typeof c === "string" && c.length));
  return codes.size === 1 && codes.has(sku);
}

/** Distinct non-empty product codes on the order. */
export function orderCodes(o: Pick<WindowOrder, "product_codes">): string[] {
  return [...new Set((o.product_codes ?? []).filter((c) => typeof c === "string" && c.length))];
}

/**
 * Plan 45 mixed cart: the order holds the SKU plus at least one other code
 * and every line is mapped (no unmapped line).
 */
export function isMixedCartOrder(o: WindowOrder, sku: string): boolean {
  const codes = orderCodes(o);
  return codes.length > 1 && codes.includes(sku) && !o.has_unmapped_line;
}

/**
 * Share of the order credited to the SKU: 1 for a single-SKU order; for a
 * mixed cart, SKU line revenue / total line revenue; equal split across
 * distinct codes when revenue is missing, non-finite or totals zero.
 * 0 when the SKU is not on the order.
 */
export function skuShare(o: WindowOrder, sku: string): number {
  const codes = orderCodes(o);
  if (!codes.includes(sku)) return 0;
  if (codes.length === 1) return 1;
  const rev = o.line_revenue_cents ?? null;
  if (rev) {
    let total = 0;
    let ok = true;
    for (const code of codes) {
      const v = Number(rev[code]);
      if (!Number.isFinite(v) || v < 0) {
        ok = false;
        break;
      }
      total += v;
    }
    if (ok && total > 0) return Number(rev[sku]) / total;
  }
  return 1 / codes.length;
}

/** Refund-netted profit allocated to the SKU by skuShare (rounded cents). */
export function allocatedNetProfitCents(o: WindowOrder, sku: string): number {
  const net = netProfitCents(o);
  const share = skuShare(o, sku);
  if (share === 1) return net;
  return Math.round(net * share);
}

function ms(t: string | number | Date): number {
  return t instanceof Date ? t.getTime() : typeof t === "number" ? t : Date.parse(t);
}

/**
 * Zero unmapped lines, not cancelled before ship, ordered inside [from, to],
 * and single-SKU — or, with opts.mixedCarts (plan 45 judge default), a mixed
 * cart holding the SKU with every line mapped.
 */
export function eligibleOrders(
  orders: readonly WindowOrder[],
  sku: string,
  from?: string | number | Date | null,
  to?: string | number | Date | null,
  opts?: { mixedCarts?: boolean },
): WindowOrder[] {
  const mixed = opts?.mixedCarts === true;
  const lo = from == null ? -Infinity : ms(from);
  const hi = to == null ? Infinity : ms(to);
  return orders.filter((o) => {
    const t = ms(o.ordered_at);
    return (
      Number.isFinite(t) &&
      t >= lo &&
      t <= hi &&
      (isSingleSkuOrder(o, sku) || (mixed && isMixedCartOrder(o, sku))) &&
      !o.has_unmapped_line &&
      !isCancelledBeforeShip(o)
    );
  });
}

// ------------------------------------------------------------------
// Stretch, early harm, settlement grace
// ------------------------------------------------------------------

export const STRETCH_STEP_DAYS = 7;

/**
 * impressions null/unwired -> 0 days + 'impressions_unwired'. Wired and below
 * floor -> +7d, capped at capDays (default windowDays + 7). Otherwise 0.
 */
export function computeStretch(input: {
  impressions: number | null | undefined;
  floor: number;
  windowDays: number;
  capDays?: number;
  currentStretchDays?: number;
}): { stretch_days: number; stretch_reason: string | null } {
  const cur = Math.max(0, Number(input.currentStretchDays) || 0);
  if (typeof input.impressions !== "number" || !Number.isFinite(input.impressions)) {
    return { stretch_days: cur, stretch_reason: "impressions_unwired" };
  }
  if (input.impressions >= input.floor) return { stretch_days: cur, stretch_reason: cur ? "impressions_below_floor" : null };
  const cap = input.capDays ?? input.windowDays + STRETCH_STEP_DAYS;
  const room = Math.max(0, cap - input.windowDays - cur);
  const add = Math.min(STRETCH_STEP_DAYS, room);
  return { stretch_days: cur + add, stretch_reason: add > 0 || cur > 0 ? "impressions_below_floor" : "stretch_cap_reached" };
}

export const EARLY_HARM_MIN_LOSING_ORDERS = 2;
export const EARLY_HARM_NET_LOSS_CENTS = -200;
export const CTR_HARM_RATIO = 0.5;
export const CTR_MIN_IMPRESSIONS = 200;

export interface CtrInput {
  ctr_before?: number | null;
  ctr_after?: number | null;
  impressions_after?: number | null;
}

function ctrWired(c: CtrInput | undefined): boolean {
  return (
    !!c &&
    typeof c.ctr_before === "number" &&
    typeof c.ctr_after === "number" &&
    typeof c.impressions_after === "number" &&
    c.impressions_after >= CTR_MIN_IMPRESSIONS
  );
}

/** Mid-window clear-harm check on settled, eligible, refund-netted orders. */
export function checkEarlyHarm(input: {
  sku: string;
  orders: readonly WindowOrder[];
  started_at?: string | number | Date | null;
  until?: string | number | Date | null;
  ctr?: CtrInput;
  /** Plan 45: include mapped mixed carts with share-allocated profit. */
  mixed_carts?: boolean;
}): { harm: boolean; harm_reason: string | null; losing_orders: number; settled_net_profit_cents: number } {
  const settled = eligibleOrders(input.orders, input.sku, input.started_at, input.until, {
    mixedCarts: input.mixed_carts === true,
  }).filter((o) => isSettledFinanceStatus(o.finance_status));
  let losing = 0;
  let net = 0;
  for (const o of settled) {
    const p = allocatedNetProfitCents(o, input.sku);
    net += p;
    if (p < 0) losing++;
  }
  let reason: string | null = null;
  if (losing >= EARLY_HARM_MIN_LOSING_ORDERS) reason = "losing_orders";
  else if (settled.length > 0 && net <= EARLY_HARM_NET_LOSS_CENTS) reason = "window_net_loss";
  else if (ctrWired(input.ctr) && (input.ctr!.ctr_after as number) < CTR_HARM_RATIO * (input.ctr!.ctr_before as number)) {
    reason = "ctr_drop";
  }
  return { harm: reason !== null, harm_reason: reason, losing_orders: losing, settled_net_profit_cents: net };
}

export const SETTLEMENT_GRACE_HOURS = 48;

/**
 * At/after window_ends_at with no harm yet: hold up to window_ends_at + 48h
 * while unsettled eligible window orders exist.
 */
export function checkSettlementGrace(input: {
  sku: string;
  orders: readonly WindowOrder[];
  started_at: string | number | Date;
  window_ends_at: string | number | Date;
  now: string | number | Date;
  harm: boolean;
  mixed_carts?: boolean;
}): { hold: boolean; settlement_grace_until: string | null; unsettled_orders: number } {
  const end = ms(input.window_ends_at);
  const now = ms(input.now);
  const graceUntil = end + SETTLEMENT_GRACE_HOURS * 3600_000;
  const unsettled = eligibleOrders(input.orders, input.sku, input.started_at, input.window_ends_at, {
    mixedCarts: input.mixed_carts === true,
  }).filter(
    (o) => !isSettledFinanceStatus(o.finance_status),
  ).length;
  const hold = !input.harm && now >= end && now < graceUntil && unsettled > 0;
  return { hold, settlement_grace_until: unsettled > 0 && !input.harm ? new Date(graceUntil).toISOString() : null, unsettled_orders: unsettled };
}

// ------------------------------------------------------------------
// Stockout memory (plan 45)
// ------------------------------------------------------------------

/** True when policy_flags.stockout_seen is true (sticky contamination). */
export function stockoutSeen(policyFlags: unknown): boolean {
  return !!policyFlags && typeof policyFlags === "object" && (policyFlags as Record<string, unknown>).stockout_seen === true;
}

/**
 * Next policy_flags after a nightly check. Sets stockout_seen = true when
 * sellable qty <= 0 on a non-dry evaluate of an active row. Never clears it
 * (restock does not undo contamination). Returns changed=false when nothing
 * new should be written.
 */
export function nextPolicyFlags(input: {
  policy_flags: unknown;
  sellable_qty: number | null | undefined;
  dry_run: boolean;
  status: unknown;
}): { policy_flags: Record<string, unknown>; changed: boolean } {
  const cur: Record<string, unknown> =
    input.policy_flags && typeof input.policy_flags === "object" && !Array.isArray(input.policy_flags)
      ? { ...(input.policy_flags as Record<string, unknown>) }
      : {};
  const qty = input.sellable_qty;
  const out = typeof qty === "number" && Number.isFinite(qty) && qty <= 0;
  if (input.dry_run || input.status !== "active" || !out || cur.stockout_seen === true) {
    return { policy_flags: cur, changed: false };
  }
  cur.stockout_seen = true;
  return { policy_flags: cur, changed: true };
}

// ------------------------------------------------------------------
// Judge
// ------------------------------------------------------------------

export const KEEP_MIN_UNITS = 2;
export const KEEP_UNITS_LIFT = 1.15;
export const KEEP_PROFIT_LIFT = 1.15;
export const KEEP_PROFIT_LIFT_CENTS = 50;
export const KEEP_UNITS_FLOOR_RATIO = 0.85;
const DAY_MS = 86_400_000;

export interface JudgeInput {
  sku: string;
  started_at: string | number | Date;
  window_ends_at: string | number | Date;
  now: string | number | Date;
  /** Baseline per-day units and per-unit profit (metrics_before / brain_sku_scores). */
  baseline_units_per_day: number;
  baseline_profit_per_unit_cents: number | null;
  orders: readonly WindowOrder[];
  /** products.ebay_do_not_list now (fail closed: anything but false = flagged). */
  ebay_do_not_list?: boolean | null;
  /** Sellable qty hit 0 at any point inside the window. */
  stockout_in_window?: boolean;
  /** Plan 45: persisted policy_flags.stockout_seen (sticky; restock does not clear). */
  stockout_seen?: boolean;
  /** Plan 45: the one thin-window extension was already used (policy_flags.thin_extended). */
  thin_extended?: boolean;
  /** Plan 45: lever maximum window days (WINDOW_RANGES[lever].max); extension never passes it. */
  max_window_days?: number | null;
  /** Plan 45: include mapped mixed carts by share rule (default true). */
  mixed_carts?: boolean;
  ctr?: CtrInput;
}

export interface Judgment {
  action: "hold" | "close";
  outcome: ExperimentOutcome | null;
  status: ExperimentStatus;
  closed_reason: string | null;
  harm: boolean;
  harm_reason: string | null;
  contamination_reason: string | null;
  settlement_grace_until: string | null;
  /** Plan 45: new window_ends_at when the thin window extends once; else null. */
  extend_window_ends_at: string | null;
  metrics_after: {
    window_days: number;
    window_orders: number;
    /** Plan 45: settled mixed carts counted by share rule. */
    mixed_cart_orders: number;
    window_units: number;
    units_per_day: number;
    window_net_profit_cents: number;
    profit_per_unit_cents: number | null;
    unsettled_orders: number;
    losing_orders: number;
    ctr_before: number | null;
    ctr_after: number | null;
    impressions_after: number | null;
  };
}

/**
 * Keep reason or null. Plan 45 zero-baseline rule: baseline units/day 0 can
 * never keep through the 15% unit lift; keep only with window units >= 2 and
 * profit/unit >= 0 -> 'window_keep_from_zero_baseline' (harm checked by caller).
 */
export function keepReason(
  units: number,
  upd: number,
  ppu: number | null,
  baseUpd: number,
  basePpu: number | null,
  ctr: CtrInput | undefined,
): "window_keep" | "window_keep_from_zero_baseline" | null {
  const wired = ctrWired(ctr);
  if (wired && (ctr!.ctr_after as number) >= KEEP_UNITS_LIFT * (ctr!.ctr_before as number) && (ppu === null || ppu >= 0)) {
    return "window_keep";
  }
  if (units < KEEP_MIN_UNITS || ppu === null) return null;
  const base = Math.max(0, Number(baseUpd) || 0);
  if (base <= 0) return ppu >= 0 ? "window_keep_from_zero_baseline" : null;
  if (upd >= KEEP_UNITS_LIFT * base && ppu >= 0) return "window_keep";
  if (basePpu !== null && Number.isFinite(basePpu) && upd >= KEEP_UNITS_FLOOR_RATIO * base) {
    const up15 = basePpu > 0 && ppu >= KEEP_PROFIT_LIFT * basePpu;
    const up50 = ppu >= basePpu + KEEP_PROFIT_LIFT_CENTS;
    if ((up15 || up50) && ppu >= 0) return "window_keep";
  }
  return null;
}

/**
 * Plan 45 thin-window extension target: window_ends_at + 7 days, capped at
 * started_at + max_window_days (when given). Null when no room is left.
 */
export function thinExtensionEnd(input: {
  started_at: string | number | Date;
  window_ends_at: string | number | Date;
  max_window_days?: number | null;
}): string | null {
  const start = ms(input.started_at);
  const end = ms(input.window_ends_at);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  let target = end + STRETCH_STEP_DAYS * DAY_MS;
  const max = Number(input.max_window_days);
  if (input.max_window_days != null && Number.isFinite(max) && max > 0) target = Math.min(target, start + max * DAY_MS);
  return target > end ? new Date(target).toISOString() : null;
}

/**
 * Nightly verdict for one active experiment.
 * - Contamination (do-not-list flagged / stockout in window) never yields
 *   revert: close inconclusive unless keep is already clearly met at close.
 * - Mid-window clear harm closes revert early ('early_harm_stop').
 * - At window end: settlement grace hold, then revert (profit/unit < 0),
 *   keep (rules above), else inconclusive.
 */
export function judgeExperiment(input: JudgeInput): Judgment {
  const start = ms(input.started_at);
  const end = ms(input.window_ends_at);
  const now = ms(input.now);
  const until = Math.min(now, end);
  const windowDays = Math.max(1, (end - start) / DAY_MS);
  const elapsedDays = Math.max(1, (until - start) / DAY_MS);

  const mixed = input.mixed_carts !== false;
  const eligible = eligibleOrders(input.orders, input.sku, start, until, { mixedCarts: mixed });
  const settled = eligible.filter((o) => isSettledFinanceStatus(o.finance_status));
  const units = settled.reduce((a, o) => a + (Number(o.units) || 0), 0);
  const net = settled.reduce((a, o) => a + allocatedNetProfitCents(o, input.sku), 0);
  const mixedCount = settled.filter((o) => !isSingleSkuOrder(o, input.sku)).length;
  const ppu = units > 0 ? Math.round(net / units) : null;
  const upd = units / (now >= end ? windowDays : elapsedDays);

  const harmCheck = checkEarlyHarm({
    sku: input.sku,
    orders: input.orders,
    started_at: start,
    until,
    ctr: input.ctr,
    mixed_carts: mixed,
  });
  const grace = checkSettlementGrace({
    sku: input.sku,
    orders: input.orders,
    started_at: start,
    window_ends_at: end,
    now,
    harm: harmCheck.harm,
    mixed_carts: mixed,
  });

  const metrics_after = {
    window_days: Math.round(windowDays * 100) / 100,
    window_orders: settled.length,
    mixed_cart_orders: mixedCount,
    window_units: units,
    units_per_day: Math.round(upd * 1000) / 1000,
    window_net_profit_cents: net,
    profit_per_unit_cents: ppu,
    unsettled_orders: grace.unsettled_orders,
    losing_orders: harmCheck.losing_orders,
    ctr_before: input.ctr?.ctr_before ?? null,
    ctr_after: input.ctr?.ctr_after ?? null,
    impressions_after: input.ctr?.impressions_after ?? null,
  };

  const base = {
    harm: harmCheck.harm,
    harm_reason: harmCheck.harm_reason,
    contamination_reason: null as string | null,
    settlement_grace_until: null as string | null,
    extend_window_ends_at: null as string | null,
    metrics_after,
  };
  const close = (outcome: ExperimentOutcome, closed_reason: string, extra: Partial<Judgment> = {}): Judgment => ({
    ...base,
    action: "close",
    outcome,
    status: statusForOutcome(outcome),
    closed_reason,
    ...extra,
  });
  const hold = (closed_reason: string | null, extra: Partial<Judgment> = {}): Judgment => ({
    ...base,
    action: "hold",
    outcome: null,
    status: "active",
    closed_reason,
    ...extra,
  });

  const contamination =
    input.ebay_do_not_list !== false && input.ebay_do_not_list !== undefined
      ? "do_not_list_flagged"
      : input.stockout_in_window || input.stockout_seen === true
        ? "stockout_in_window"
        : null;

  if (contamination) {
    const atEnd = now >= end;
    const kr = keepReason(units, upd, ppu, input.baseline_units_per_day, input.baseline_profit_per_unit_cents, input.ctr);
    if (atEnd && !harmCheck.harm && kr && !keepBlockedByLabel(ppu, grace.unsettled_orders)) {
      return close("keep", kr, { contamination_reason: contamination });
    }
    return close("inconclusive", "contaminated", { contamination_reason: contamination });
  }

  if (now < end) {
    if (harmCheck.harm) return close("revert", "early_harm_stop");
    return hold("in_window");
  }

  if (!harmCheck.harm && grace.hold) {
    return hold("settlement_grace", { settlement_grace_until: grace.settlement_grace_until });
  }

  if (harmCheck.harm) return close("revert", "window_harm");
  if (ppu !== null && ppu < 0) {
    return close("revert", "window_harm", { harm: true, harm_reason: "negative_profit_per_unit" });
  }
  if (units < KEEP_MIN_UNITS) {
    // Plan 45 thin sample: extend once (up to the lever max), then close.
    if (input.thin_extended !== true) {
      const ext = thinExtensionEnd({ started_at: start, window_ends_at: end, max_window_days: input.max_window_days });
      if (ext) return hold("thin_window_extended", { extend_window_ends_at: ext });
    }
    return close("inconclusive", "sample_below_floor");
  }
  const kr = keepReason(units, upd, ppu, input.baseline_units_per_day, input.baseline_profit_per_unit_cents, input.ctr);
  if (kr && keepBlockedByLabel(ppu, grace.unsettled_orders)) return close("inconclusive", "label_pending");
  if (kr) return close("keep", kr);
  return close("inconclusive", "no_clear_signal");
}

// ------------------------------------------------------------------
// Matching proposal (brain/45-experiment-review phase 4)
// ------------------------------------------------------------------

/** One open (proposed/active) real experiment row as the confirm paths read it. */
export interface OpenExperimentLite {
  id?: string | null;
  sku?: string | null;
  status?: string | null;
  lever?: string | null;
}

export type OpenExperimentRefusal =
  | "active_experiment_open"
  | "different_lever_open"
  | "multiple_open"
  | "lever_unknown"
  | "row_unreadable";

export type OpenExperimentMatch =
  | { ok: true; matches: Record<string, string> }
  | { ok: false; code: OpenExperimentRefusal; sku: string; experiment_id: string | null };

/**
 * Locked match rule for a confirmed change. Per SKU: no open real row -> proceed;
 * exactly one open row that is proposed with the same canonical lever -> proceed and
 * return it in matches (the caller activates it after a successful write); an
 * active row, a different lever, or more than one open row -> refuse.
 */
export function matchOpenExperiments(
  rows: readonly OpenExperimentLite[] | null | undefined,
  lever: unknown,
): OpenExperimentMatch {
  const want = canonicalLever(lever);
  const bySku = new Map<string, OpenExperimentLite[]>();
  for (const r of rows ?? []) {
    const st = String(r?.status ?? "");
    if (st !== "proposed" && st !== "active") continue;
    const s = String(r?.sku ?? "").trim();
    const list = bySku.get(s) ?? [];
    list.push(r);
    bySku.set(s, list);
  }
  const idOf = (r: OpenExperimentLite | undefined): string | null => (r && r.id ? String(r.id) : null);
  const matches: Record<string, string> = {};
  for (const [s, list] of bySku) {
    const act = list.find((r) => r.status === "active");
    if (act) return { ok: false, code: "active_experiment_open", sku: s, experiment_id: idOf(act) };
    if (list.length > 1) return { ok: false, code: "multiple_open", sku: s, experiment_id: idOf(list[0]) };
    const only = list[0];
    if (!want) return { ok: false, code: "lever_unknown", sku: s, experiment_id: idOf(only) };
    if (canonicalLever(only.lever) !== want) return { ok: false, code: "different_lever_open", sku: s, experiment_id: idOf(only) };
    const id = idOf(only);
    if (!id || !s) return { ok: false, code: "row_unreadable", sku: s, experiment_id: id };
    matches[s] = id;
  }
  return { ok: true, matches };
}

