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

function ms(t: string | number | Date): number {
  return t instanceof Date ? t.getTime() : typeof t === "number" ? t : Date.parse(t);
}

/** Single-SKU, zero unmapped lines, not cancelled before ship, ordered inside [from, to]. */
export function eligibleOrders(
  orders: readonly WindowOrder[],
  sku: string,
  from?: string | number | Date | null,
  to?: string | number | Date | null,
): WindowOrder[] {
  const lo = from == null ? -Infinity : ms(from);
  const hi = to == null ? Infinity : ms(to);
  return orders.filter((o) => {
    const t = ms(o.ordered_at);
    return (
      Number.isFinite(t) &&
      t >= lo &&
      t <= hi &&
      isSingleSkuOrder(o, sku) &&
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
}): { harm: boolean; harm_reason: string | null; losing_orders: number; settled_net_profit_cents: number } {
  const settled = eligibleOrders(input.orders, input.sku, input.started_at, input.until).filter((o) =>
    isSettledFinanceStatus(o.finance_status)
  );
  let losing = 0;
  let net = 0;
  for (const o of settled) {
    const p = netProfitCents(o);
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
}): { hold: boolean; settlement_grace_until: string | null; unsettled_orders: number } {
  const end = ms(input.window_ends_at);
  const now = ms(input.now);
  const graceUntil = end + SETTLEMENT_GRACE_HOURS * 3600_000;
  const unsettled = eligibleOrders(input.orders, input.sku, input.started_at, input.window_ends_at).filter(
    (o) => !isSettledFinanceStatus(o.finance_status),
  ).length;
  const hold = !input.harm && now >= end && now < graceUntil && unsettled > 0;
  return { hold, settlement_grace_until: unsettled > 0 && !input.harm ? new Date(graceUntil).toISOString() : null, unsettled_orders: unsettled };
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
  metrics_after: {
    window_days: number;
    window_orders: number;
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

function keepMet(
  units: number,
  upd: number,
  ppu: number | null,
  baseUpd: number,
  basePpu: number | null,
  ctr: CtrInput | undefined,
): boolean {
  const wired = ctrWired(ctr);
  if (wired && (ctr!.ctr_after as number) >= KEEP_UNITS_LIFT * (ctr!.ctr_before as number) && (ppu === null || ppu >= 0)) {
    return true;
  }
  if (units < KEEP_MIN_UNITS || ppu === null) return false;
  const base = Math.max(0, Number(baseUpd) || 0);
  if (upd >= KEEP_UNITS_LIFT * base && ppu >= 0) return true;
  if (basePpu !== null && Number.isFinite(basePpu) && upd >= KEEP_UNITS_FLOOR_RATIO * base) {
    const up15 = basePpu > 0 && ppu >= KEEP_PROFIT_LIFT * basePpu;
    const up50 = ppu >= basePpu + KEEP_PROFIT_LIFT_CENTS;
    if ((up15 || up50) && ppu >= 0) return true;
  }
  return false;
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

  const eligible = eligibleOrders(input.orders, input.sku, start, until);
  const settled = eligible.filter((o) => isSettledFinanceStatus(o.finance_status));
  const units = settled.reduce((a, o) => a + (Number(o.units) || 0), 0);
  const net = settled.reduce((a, o) => a + netProfitCents(o), 0);
  const ppu = units > 0 ? Math.round(net / units) : null;
  const upd = units / (now >= end ? windowDays : elapsedDays);

  const harmCheck = checkEarlyHarm({ sku: input.sku, orders: input.orders, started_at: start, until, ctr: input.ctr });
  const grace = checkSettlementGrace({
    sku: input.sku,
    orders: input.orders,
    started_at: start,
    window_ends_at: end,
    now,
    harm: harmCheck.harm,
  });

  const metrics_after = {
    window_days: Math.round(windowDays * 100) / 100,
    window_orders: settled.length,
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
      : input.stockout_in_window
        ? "stockout_in_window"
        : null;

  if (contamination) {
    const atEnd = now >= end;
    if (
      atEnd &&
      !harmCheck.harm &&
      keepMet(units, upd, ppu, input.baseline_units_per_day, input.baseline_profit_per_unit_cents, input.ctr)
    ) {
      return close("keep", "window_keep", { contamination_reason: contamination });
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
  if (keepMet(units, upd, ppu, input.baseline_units_per_day, input.baseline_profit_per_unit_cents, input.ctr)) {
    return close("keep", "window_keep");
  }
  const ctrOn = ctrWired(input.ctr);
  return close("inconclusive", !ctrOn && units < KEEP_MIN_UNITS ? "sample_below_floor" : "no_clear_signal");
}
