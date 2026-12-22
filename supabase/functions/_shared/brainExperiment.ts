/**
 * KK Brain learning loop — experiment DB helper (brain/07-learning-loop phase 6).
 *
 * Supabase side of the one-lever-at-a-time experiment lifecycle. Pure rules
 * live in brainExperimentCore.ts (re-exported here, including windowFor for
 * Plan 08). Decisions are written only through brainLog.ts (insertDecision /
 * transitionDecision / recordSnapshot) and obey brainLogCore.ts:
 *   - insertDecision only starts rows at proposed | approved;
 *   - transitionDecision is never called when from === to;
 *   - keep leaves the decision acted and updates status_note + metrics_after.
 *
 * Callers pass a service-role client. This module holds no secrets, reads no
 * env, makes zero HTTP calls of its own, and never calls eBay, a marketplace,
 * or brain-safe-act. auto_revert stays a flag only (Plan 09+).
 *
 * Quiet nights write nothing: evaluateActiveExperiments only writes when a
 * row closes (or first enters settlement grace), and cancelStaleProposals
 * only writes when a stale row exists.
 *
 * Imports: ./brainExperimentCore.ts, ./brainLog.ts, ./brainLogCore.ts and a
 * type-only SupabaseClient, so Node 24 can import this file directly.
 */

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  type CanonicalLever,
  allocatedNetProfitCents,
  canMoveExperiment,
  canonicalLever,
  eligibleOrders,
  computeStretch,
  CTR_MIN_IMPRESSIONS,
  decisionStatusForOutcome,
  type ExperimentOutcome,
  ebayLabelKnown,
  isMarketplaceSalesLever,
  isSettledFinanceStatus,
  type Judgment,
  judgeExperiment,
  matchOpenExperiments,
  nextPolicyFlags,
  normalizeChangeFingerprint,
  stockoutSeen,
  type WindowOrder,
  WINDOW_RANGES,
  windowFor,
} from "./brainExperimentCore.ts";
import { loadStopInputs } from "./brainExperimentStopLoad.ts";
import {
  VISIBILITY_FIRST,
  checkStartGate,
  isV2Row,
  reviewV2,
  v2ActivationFields,
  v2StartFields,
} from "./brainExperimentStopReview.ts";
import { insertDecision, recordSnapshot, transitionDecision } from "./brainLog.ts";
import { canMove, type DecisionStatus, isStatus, LEGAL_MOVES } from "./brainLogCore.ts";

// Plan 08 imports windowFor (and the rest of the core) from here.
export * from "./brainExperimentCore.ts";
export { windowFor };

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const DAY_MS = 86_400_000;
const PAGE_SIZE = 1000;
const IN_CHUNK = 150;
const MAX_PAGES = 200;

export const EXPERIMENT_ACTOR = "learning-loop";
/** Baseline lookback before started_at for metrics_before (days). */
export const BASELINE_LOOKBACK_DAYS = 28;
/** Proposals unactivated this long are swept to cancelled (non season/supplier, NOT is_test). */
export const STALE_PROPOSAL_DAYS = 14;
/** revert_eligible only for an applied ebay_qty_lower act younger than this. */
export const REVERT_ELIGIBLE_DAYS = 7;
/** Impressions floor for stretch (same as the CTR sample floor). Unused while impressions are unwired. */
export const IMPRESSIONS_FLOOR = CTR_MIN_IMPRESSIONS;
export const OPEN_STATUSES = ["proposed", "active"] as const;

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

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

function iso(d: Date | number | string): string {
  return new Date(typeof d === "string" ? Date.parse(d) : d).toISOString();
}

/** America/New_York calendar date (YYYY-MM-DD), same as brainPulseUtils.easternDateKey. */
function easternDateKey(d: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return get("year") + "-" + get("month") + "-" + get("day");
}

// deno-lint-ignore no-explicit-any
type QueryFactory = () => any;

function must<T>(label: string, res: { data: T | null; error: unknown }): T {
  if (res.error) throw new Error("brain_experiment: " + label + ": " + errText(res.error));
  return (res.data ?? ([] as unknown as T)) as T;
}

/** Paginated .range() read; the factory must apply a deterministic ORDER BY. */
async function readAllPages(label: string, factory: QueryFactory): Promise<Row[]> {
  const out: Row[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const from = page * PAGE_SIZE;
    const rows = must<Row[]>(label, await factory().range(from, from + PAGE_SIZE - 1));
    out.push(...rows);
    if (rows.length < PAGE_SIZE) return out;
  }
  throw new Error("brain_experiment: " + label + ": exceeded " + MAX_PAGES + " pages");
}

/** 150-id chunked .in() read, each chunk paginated. */
async function readInChunks(label: string, ids: string[], factory: (ids: string[]) => ReturnType<QueryFactory>): Promise<Row[]> {
  const out: Row[] = [];
  for (const part of chunk(ids, IN_CHUNK)) out.push(...(await readAllPages(label, () => factory(part))));
  return out;
}

// ---------------------------------------------------------------------------
// Source loaders (first-party only; Plan 06 parity)
// ---------------------------------------------------------------------------

export type ProductInfo = { id: string; code: string; ebay_do_not_list: boolean | null };

/** products.code -> { id, ebay_do_not_list } for the given SKUs. */
export async function loadProductsByCode(sb: SupabaseClient, skus: string[]): Promise<Map<string, ProductInfo>> {
  const out = new Map<string, ProductInfo>();
  const codes = [...new Set(skus.filter(Boolean))].sort();
  if (!codes.length) return out;
  const rows = await readInChunks("products", codes, (ids) =>
    sb.from("products").select("id, code, ebay_do_not_list").in("code", ids).order("id", { ascending: true })
  );
  for (const r of rows) {
    const code = str(r.code);
    const id = str(r.id);
    if (!code || !id) continue;
    out.set(code, { id, code, ebay_do_not_list: r.ebay_do_not_list === false ? false : r.ebay_do_not_list === true ? true : null });
  }
  return out;
}

/**
 * Sellable qty per product_id: SUM(v_inventory_channel_sync_candidates.available_qty_nonneg).
 * The view has no products.code column, so this is keyed by product_id only.
 */
export async function loadSellableByProductId(sb: SupabaseClient, productIds: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  const ids = [...new Set(productIds.filter(Boolean))].sort();
  if (!ids.length) return out;
  const rows = await readInChunks("v_inventory_channel_sync_candidates", ids, (part) =>
    sb
      .from("v_inventory_channel_sync_candidates")
      .select("variant_id, product_id, available_qty_nonneg")
      .in("product_id", part)
      .order("variant_id", { ascending: true })
  );
  for (const id of ids) out.set(id, 0);
  for (const r of rows) {
    const pid = str(r.product_id);
    if (!pid) continue;
    out.set(pid, (out.get(pid) ?? 0) + Math.max(0, num(r.available_qty_nonneg) ?? 0));
  }
  return out;
}

/**
 * eBay orders touching each SKU in [since, until], shaped for the core judge:
 * v_ebay_product_recent_sales lines (paginated), v_ebay_order_profit
 * (prefer a settled row per kk_order_id), orders_raw refund + session bridge,
 * and line_items_raw product_id IS NULL via the resolved sessions.
 */
export async function loadWindowOrders(
  sb: SupabaseClient,
  skus: string[],
  since: Date,
  until: Date,
): Promise<Map<string, WindowOrder[]>> {
  const wanted = new Set(skus.filter(Boolean));
  const out = new Map<string, WindowOrder[]>();
  for (const s of wanted) out.set(s, []);
  if (!wanted.size) return out;

  const sales = await readAllPages("v_ebay_product_recent_sales", () =>
    sb
      .from("v_ebay_product_recent_sales")
      .select("product_code, kk_order_id, sold_at, quantity, variant_title, line_total_cents")
      .gte("sold_at", since.toISOString())
      .lte("sold_at", until.toISOString())
      .order("sold_at", { ascending: true })
      .order("kk_order_id", { ascending: true })
      .order("product_code", { ascending: true })
      .order("variant_title", { ascending: true, nullsFirst: true })
  );

  // Plan 45: revenueByCode sums line_total_cents per code; revenueOk=false when any line lacks it
  // (the core then falls back to an equal split across codes).
  type Agg = { codes: string[]; soldAt: number; unitsBySku: Map<string, number>; revenueByCode: Map<string, number>; revenueOk: boolean };
  const orders = new Map<string, Agg>();
  for (const r of sales) {
    const code = str(r.product_code);
    const oid = str(r.kk_order_id);
    const at = Date.parse(String(r.sold_at ?? ""));
    if (!code || !oid || !Number.isFinite(at)) continue;
    let o = orders.get(oid);
    if (!o) orders.set(oid, (o = { codes: [], soldAt: at, unitsBySku: new Map(), revenueByCode: new Map(), revenueOk: true }));
    o.codes.push(code);
    o.soldAt = Math.min(o.soldAt, at);
    o.unitsBySku.set(code, (o.unitsBySku.get(code) ?? 0) + (num(r.quantity) ?? 0));
    const rev = num(r.line_total_cents);
    if (rev === null || rev < 0) o.revenueOk = false;
    else o.revenueByCode.set(code, (o.revenueByCode.get(code) ?? 0) + rev);
  }
  const orderIds = [...orders.entries()].filter(([, o]) => o.codes.some((c) => wanted.has(c))).map(([id]) => id).sort();
  if (!orderIds.length) return out;

  const profitRows = await readInChunks("v_ebay_order_profit", orderIds, (ids) =>
    sb
      .from("v_ebay_order_profit")
      .select("kk_order_id, stripe_checkout_session_id, finance_status, ebay_net_profit_cents, shippo_label_cost_cents")
      .in("kk_order_id", ids)
      .order("kk_order_id", { ascending: true })
      .order("stripe_checkout_session_id", { ascending: true })
  );
  const rawRows = await readInChunks("orders_raw", orderIds, (ids) =>
    sb
      .from("orders_raw")
      .select("stripe_checkout_session_id, kk_order_id, refund_status, refund_reason, refund_amount_cents")
      .in("kk_order_id", ids)
      .order("kk_order_id", { ascending: true })
      .order("stripe_checkout_session_id", { ascending: true })
  );

  const sessions = new Map<string, Set<string>>();
  const addSession = (oid: string | null, sid: string | null) => {
    if (!oid || !sid) return;
    let s = sessions.get(oid);
    if (!s) sessions.set(oid, (s = new Set()));
    s.add(sid);
  };
  const profitBy = new Map<string, Row>();
  for (const r of profitRows) {
    const oid = str(r.kk_order_id);
    if (!oid) continue;
    addSession(oid, str(r.stripe_checkout_session_id));
    const prev = profitBy.get(oid);
    if (!prev || (!isSettledFinanceStatus(prev.finance_status) && isSettledFinanceStatus(r.finance_status))) profitBy.set(oid, r);
  }
  const rawBy = new Map<string, Row>();
  for (const r of rawRows) {
    const oid = str(r.kk_order_id);
    if (!oid) continue;
    addSession(oid, str(r.stripe_checkout_session_id));
    if (!rawBy.has(oid)) rawBy.set(oid, r);
  }

  const sessionIds = [...new Set([...sessions.values()].flatMap((s) => [...s]))].sort();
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
  const unmapped = new Set(unmappedRows.map((r) => str(r.stripe_checkout_session_id)).filter(Boolean) as string[]);

  for (const oid of orderIds) {
    const o = orders.get(oid)!;
    const p = profitBy.get(oid);
    const raw = rawBy.get(oid);
    const hasUnmapped = [...(sessions.get(oid) ?? [])].some((s) => unmapped.has(s));
    const lineRevenue = o.revenueOk ? Object.fromEntries([...o.revenueByCode.entries()].sort(([a], [b]) => a.localeCompare(b))) : null;
    for (const sku of new Set(o.codes)) {
      if (!wanted.has(sku)) continue;
      out.get(sku)!.push({
        order_id: oid,
        ordered_at: new Date(o.soldAt).toISOString(),
        // No profit row yet = not settled (counts as unsettled for grace).
        // Plan 65: complete with label $0 stays pending until postage is known.
        finance_status: p
          ? (Object.prototype.hasOwnProperty.call(p, "shippo_label_cost_cents") && !ebayLabelKnown(p.finance_status, p.shippo_label_cost_cents)
            ? "label_pending"
            : str(p.finance_status))
          : null,
        product_codes: o.codes.slice(),
        units: o.unitsBySku.get(sku) ?? 0,
        profit_cents: num(p?.ebay_net_profit_cents) ?? 0,
        refund_status: raw ? str(raw.refund_status) : null,
        refund_reason: raw ? str(raw.refund_reason) : null,
        refund_amount_cents: raw ? num(raw.refund_amount_cents) : null,
        has_unmapped_line: hasUnmapped,
        line_revenue_cents: lineRevenue,
      });
    }
  }
  return out;
}

/** brain_sku_scores (overall + ebay) per SKU; fail-open (empty map on error). */
export async function loadSkuScores(sb: SupabaseClient, skus: string[]): Promise<Map<string, Record<string, unknown>>> {
  const out = new Map<string, Record<string, unknown>>();
  const codes = [...new Set(skus.filter(Boolean))].sort();
  if (!codes.length) return out;
  try {
    const rows = await readInChunks("brain_sku_scores", codes, (ids) =>
      sb
        .from("brain_sku_scores")
        .select("sku, platform, score, state, confidence, computed_at")
        .in("sku", ids)
        .in("platform", ["overall", "ebay"])
        .order("sku", { ascending: true })
        .order("platform", { ascending: true })
    );
    for (const r of rows) {
      const sku = str(r.sku);
      if (!sku) continue;
      const m = out.get(sku) ?? {};
      m["score_" + String(r.platform)] = num(r.score);
      if (r.platform === "overall") {
        m.score_state = str(r.state);
        m.score_confidence = str(r.confidence);
        m.score_computed_at = str(r.computed_at);
      }
      out.set(sku, m);
    }
  } catch {
    // scores are context only
  }
  return out;
}

/** Baseline per-day units + per-unit profit from settled eligible orders in [from, to). */
export function baselineFromOrders(
  sku: string,
  orders: readonly WindowOrder[],
  from: Date,
  to: Date,
): { baseline_units_per_day: number; baseline_profit_per_unit_cents: number | null; baseline_units: number; baseline_orders: number; baseline_days: number } {
  const days = Math.max(1, (to.getTime() - from.getTime()) / DAY_MS);
  const j = judgeExperiment({
    sku,
    started_at: from,
    window_ends_at: to,
    now: to,
    baseline_units_per_day: 0,
    baseline_profit_per_unit_cents: null,
    orders,
    ebay_do_not_list: false,
  });
  return {
    baseline_units_per_day: Math.round((j.metrics_after.window_units / days) * 1000) / 1000,
    baseline_profit_per_unit_cents: j.metrics_after.profit_per_unit_cents,
    baseline_units: j.metrics_after.window_units,
    baseline_orders: j.metrics_after.window_orders,
    baseline_days: Math.round(days * 100) / 100,
  };
}

// ---------------------------------------------------------------------------
// Decision helpers (brainLogCore-safe)
// ---------------------------------------------------------------------------

/** Shortest legal status path from -> to over LEGAL_MOVES (excludes from). Null when none. */
export function legalDecisionPath(from: DecisionStatus, to: DecisionStatus): DecisionStatus[] | null {
  if (from === to) return [];
  const prev = new Map<DecisionStatus, DecisionStatus>();
  const seen = new Set<DecisionStatus>([from]);
  const queue: DecisionStatus[] = [from];
  // Never route through terminal or failure states to reach a verdict.
  const avoid = new Set<DecisionStatus>(["failed", "dismissed", "expired", "inconclusive"]);
  while (queue.length) {
    const cur = queue.shift()!;
    for (const nxt of LEGAL_MOVES[cur]) {
      if (seen.has(nxt)) continue;
      seen.add(nxt);
      prev.set(nxt, cur);
      if (nxt === to) {
        const path: DecisionStatus[] = [to];
        let p = cur;
        while (p !== from) {
          path.unshift(p);
          p = prev.get(p)!;
        }
        return path;
      }
      if (!avoid.has(nxt)) queue.push(nxt);
    }
  }
  return null;
}

/**
 * Bring the experiment's decision to the outcome status.
 * - already at target, or keep on acted: update status_note + metrics_after directly
 *   (never transitionDecision when from === to);
 * - otherwise step legally with transitionDecision (e.g. approved -> acted -> reverted).
 */
export async function settleDecisionForOutcome(
  sb: SupabaseClient,
  decisionId: string,
  outcome: ExperimentOutcome,
  note: string,
  metricsAfter: Record<string, unknown>,
): Promise<{ from: string; to: string; via: "direct" | "transition"; steps: string[] }> {
  const { data, error } = await sb.from("brain_decisions").select("id, status").eq("id", decisionId).maybeSingle();
  if (error) throw new Error("brain_experiment: decision read failed: " + errText(error));
  if (!data) throw new Error("brain_experiment: decision " + decisionId + " not found");
  const from = (data as { status: unknown }).status;
  if (!isStatus(from)) throw new Error("brain_experiment: decision " + decisionId + " has unknown status " + String(from));
  const target = decisionStatusForOutcome(outcome) as DecisionStatus;

  if (from === target) {
    const { data: upd, error: updErr } = await sb
      .from("brain_decisions")
      .update({ status_note: note, metrics_after: metricsAfter })
      .eq("id", decisionId)
      .eq("status", from)
      .select("id");
    if (updErr) throw new Error("brain_experiment: decision note update failed: " + errText(updErr));
    if (!Array.isArray(upd) || !upd.length) throw new Error("brain_experiment: decision " + decisionId + " changed status during note update");
    return { from, to: from, via: "direct", steps: [] };
  }

  const path = canMove(from, target) ? [target] : legalDecisionPath(from, target);
  if (!path || !path.length) throw new Error("brain_experiment: no legal decision path " + from + " -> " + target);
  for (let i = 0; i < path.length; i++) {
    const last = i === path.length - 1;
    await transitionDecision(sb, decisionId, path[i], last ? note : "experiment_step:" + path[i], last ? { metrics_after: metricsAfter } : {});
  }
  return { from, to: target, via: "transition", steps: path };
}

// ---------------------------------------------------------------------------
// (a) proposeExperiment
// ---------------------------------------------------------------------------

export type ProposeExperimentInput = {
  sku: string;
  lever: string;
  platform?: string;
  hypothesis?: string | null;
  change_text?: string | null;
  before_patch?: Record<string, unknown> | null;
  after_patch?: Record<string, unknown> | null;
  actor?: string;
  rationale?: string | null;
  /** Optional idempotency key for the proposal decision. */
  dedupe_key?: string | null;
  is_test?: boolean;
  window_days?: number | null;
  relaunch_week?: boolean;
  package?: Record<string, unknown> | null;
  revive_step?: string | null;
  next_action?: string | null;
  policy_flags?: Record<string, unknown>;
};

export type RefuseReason =
  | "unknown_lever"
  | "product_not_found"
  | "do_not_list"
  | "stockout"
  | "open_experiment"
  | "failed_pattern"
  /** Plan 67 start gate: projected days to target > 30 (click / conversion / money). */
  | "visibility_first";

export type ProposeExperimentResult =
  | { ok: true; experiment_id: string; decision_id: string; lever: CanonicalLever; window_days: number | null }
  | { ok: false; refused: RefuseReason; decision_id: string | null; detail?: string };

async function logRefusal(
  sb: SupabaseClient,
  input: ProposeExperimentInput,
  lever: string,
  reason: RefuseReason,
  detail: string,
): Promise<string> {
  const { id, created } = await insertDecision(sb, {
    actor: input.actor ?? EXPERIMENT_ACTOR,
    lever,
    usage_class: "light",
    status: "proposed",
    sku: input.sku,
    platform: input.platform ?? "ebay",
    proposal: "Experiment " + lever + " on " + input.sku + (input.change_text ? ": " + input.change_text : ""),
    rationale: input.rationale ?? input.hypothesis ?? null,
    policy_flags: { ...(input.policy_flags ?? {}), experiment: true, refused: reason, refused_detail: detail },
    dedupe_key: input.dedupe_key ?? null,
    is_test: input.is_test === true,
  });
  if (created) await transitionDecision(sb, id, "dismissed", "refused:" + reason);
  return id;
}

/**
 * Propose one experiment. Refuses (logging a proposed -> dismissed decision
 * and inserting zero experiment rows) on: unknown lever, missing product,
 * ebay_do_not_list not strictly false, zero sellable stock for a marketplace
 * sales lever, an open (proposed/active) non-test row on the SKU, or a prior
 * non-test revert with the same (sku, platform, lever, change_fingerprint).
 */
export async function proposeExperiment(sb: SupabaseClient, input: ProposeExperimentInput): Promise<ProposeExperimentResult> {
  const sku = String(input.sku ?? "").trim();
  if (!sku) throw new Error("brain_experiment: sku is required");
  const platform = String(input.platform ?? "ebay").trim().toLowerCase() || "ebay";
  const isTest = input.is_test === true;
// Plan 67: plan 61 category experiments store lever "category" (a visibility step, not a canonical lever).
  const categoryLever = ["category", "ebay_category"].includes(String(input.lever ?? "").trim().toLowerCase());
  const lever = canonicalLever(input.lever) ?? (categoryLever ? ("category" as CanonicalLever) : null);
  const req = { ...input, sku, platform };
  const refuse = async (reason: RefuseReason, detail: string, leverName: string): Promise<ProposeExperimentResult> => ({
    ok: false,
    refused: reason,
    decision_id: await logRefusal(sb, req, leverName, reason, detail),
    detail,
  });

  if (!lever) return refuse("unknown_lever", "lever " + String(input.lever), String(input.lever ?? "other") || "other");

  const products = await loadProductsByCode(sb, [sku]);
  const product = products.get(sku);
  if (!product) return refuse("product_not_found", "no products.code = " + sku, lever);
  // Fail closed: anything but an explicit false is treated as flagged.
  if (product.ebay_do_not_list !== false) return refuse("do_not_list", "ebay_do_not_list = " + String(product.ebay_do_not_list), lever);

  if (isMarketplaceSalesLever(lever)) {
    const stock = await loadSellableByProductId(sb, [product.id]);
    const qty = stock.get(product.id) ?? 0;
    if (qty <= 0) return refuse("stockout", "sellable qty " + qty, lever);
  }

  if (!isTest) {
    const { data: open, error: openErr } = await sb
      .from("brain_experiments")
      .select("id, status")
      .eq("sku", sku)
      .in("status", [...OPEN_STATUSES])
      .eq("is_test", false)
      .limit(1);
    if (openErr) throw new Error("brain_experiment: open check failed: " + errText(openErr));
    if (Array.isArray(open) && open.length) return refuse("open_experiment", "open experiment " + String((open[0] as Row).id), lever);
  }

  const fingerprint = normalizeChangeFingerprint(input.change_text);
  if (fingerprint) {
    const { data: failed, error: failErr } = await sb
      .from("brain_experiments")
      .select("id")
      .eq("sku", sku)
      .eq("platform", platform)
      .eq("lever", lever)
      .eq("change_fingerprint", fingerprint)
      .eq("outcome", "revert")
      .eq("is_test", false)
      .limit(1);
    if (failErr) throw new Error("brain_experiment: failed-pattern check failed: " + errText(failErr));
    if (Array.isArray(failed) && failed.length) return refuse("failed_pattern", "prior revert " + String((failed[0] as Row).id), lever);
  }

  // Plan 67 (old phase 7): start gate before a click / conversion / money proposal opens.
  const kindHint = (input.policy_flags ?? {}) as Record<string, unknown>;
  const hint = kindHint.listing_lever ?? kindHint.edit ?? null;
  const v2Fields = v2StartFields({ lever: input.lever, change_text: input.change_text, change_kind: hint, platform });
  if (v2Fields && kindHint.bypass_visibility_first !== true) {
    const g = await checkStartGate(sb as unknown as Parameters<typeof checkStartGate>[0], {
      sku, lever: input.lever, change_text: input.change_text, change_kind: hint, platform,
    });
    if (g.gated && !g.allowed) {
      return refuse("visibility_first", VISIBILITY_FIRST + ": projected " + String(g.projected_days ?? "inf") + " days to target" + (g.error ? " (" + g.error + ")" : ""), lever);
    }
  }

  const windowDays = input.window_days ?? windowFor(lever) ?? (categoryLever ? 30 : null);
  const decision = await insertDecision(sb, {
    actor: input.actor ?? EXPERIMENT_ACTOR,
    lever,
    usage_class: "light",
    status: "proposed",
    sku,
    platform,
    proposal: "Experiment " + lever + " on " + sku + (input.change_text ? ": " + input.change_text : ""),
    rationale: input.rationale ?? input.hypothesis ?? null,
    policy_flags: { ...(input.policy_flags ?? {}), experiment: true },
    dedupe_key: input.dedupe_key ?? null,
    is_test: isTest,
  });

  const row: Record<string, unknown> = {
    sku,
    platform,
    lever,
    hypothesis: input.hypothesis ?? null,
    change_text: input.change_text ?? null,
    before_patch: input.before_patch ?? null,
    after_patch: input.after_patch ?? null,
    status: "proposed",
    decision_id: decision.id,
    window_days: windowDays,
    is_test: isTest,
    relaunch_week: input.relaunch_week === true || lever === "relaunch",
    package: input.package ?? null,
    revive_step: input.revive_step ?? null,
    next_action: input.next_action ?? null,
    policy_flags: input.policy_flags ?? {},
    ...(v2Fields ?? {}),
  };
  const { data, error } = await sb.from("brain_experiments").insert(row).select("id").single();
  if (error || !data) {
    const code = (error as { code?: string } | null)?.code;
    // Lost a race on the one-open-per-SKU index: close the proposal as a refusal.
    if (code === "23505") {
      try {
        await transitionDecision(sb, decision.id, "dismissed", "refused:open_experiment");
      } catch {
        // decision may already be moved by a concurrent caller
      }
      return { ok: false, refused: "open_experiment", decision_id: decision.id, detail: "unique open index" };
    }
    throw new Error("brain_experiment: experiment insert failed: " + errText(error));
  }
  return { ok: true, experiment_id: (data as { id: string }).id, decision_id: decision.id, lever, window_days: windowDays };
}

// ---------------------------------------------------------------------------
// (b) activateExperiment
// ---------------------------------------------------------------------------

export type ActivateExperimentInput = {
  experiment_id: string;
  act_log_id?: string | null;
  before_patch?: Record<string, unknown> | null;
  after_patch?: Record<string, unknown> | null;
  /** Caller-supplied baseline; otherwise computed from the 28d before start. */
  metrics_before?: Record<string, unknown> | null;
  window_days?: number | null;
  now?: Date;
};

/** True only for an applied ebay_qty_lower act < 7d old with undo_of null and no undo row pointing at it. */
export async function isRevertEligible(sb: SupabaseClient, actLogId: string | null | undefined, now: Date = new Date()): Promise<boolean> {
  if (!actLogId) return false;
  const { data, error } = await sb
    .from("brain_act_log")
    .select("id, act_type, status, undo_of, created_at")
    .eq("id", actLogId)
    .maybeSingle();
  if (error || !data) return false;
  const r = data as Row;
  const at = Date.parse(String(r.created_at ?? ""));
  if (r.act_type !== "ebay_qty_lower" || r.status !== "applied" || r.undo_of != null) return false;
  if (!Number.isFinite(at) || now.getTime() - at >= REVERT_ELIGIBLE_DAYS * DAY_MS) return false;
  const { data: undos, error: undoErr } = await sb.from("brain_act_log").select("id").eq("undo_of", actLogId).limit(1);
  if (undoErr) return false;
  return !(Array.isArray(undos) && undos.length);
}

/**
 * proposed -> active: captures metrics_before (+ experiment_before snapshot),
 * links act_log_id and before/after patches, sets revert_eligible, starts the
 * window clock. Stretch stays 0 with 'impressions_unwired' while impressions are null.
 */
export async function activateExperiment(
  sb: SupabaseClient,
  input: ActivateExperimentInput,
): Promise<{ id: string; started_at: string; window_ends_at: string; revert_eligible: boolean; baseline_snapshot_id: string | null }> {
  const now = input.now ?? new Date();
  const { data, error } = await sb
    .from("brain_experiments")
    .select("id, sku, platform, lever, status, decision_id, window_days, stretch_days, is_test, before_patch, after_patch, act_log_id, change_text, policy_flags")
    .eq("id", input.experiment_id)
    .maybeSingle();
  if (error) throw new Error("brain_experiment: experiment read failed: " + errText(error));
  if (!data) throw new Error("brain_experiment: experiment " + input.experiment_id + " not found");
  const e = data as Row;
  const categoryRow = ["category", "ebay_category"].includes(String(e.lever ?? "").trim().toLowerCase());
  if (!canMoveExperiment(e.status, "active", categoryRow ? "title" : e.lever)) {
    throw new Error("brain_experiment: cannot activate experiment " + input.experiment_id + " (" + String(e.status) + ", lever " + String(e.lever) + ")");
  }
  const sku = String(e.sku);
  const platform = String(e.platform ?? "ebay");
  const windowDays = input.window_days ?? num(e.window_days) ?? windowFor(e.lever) ??
    (["category", "ebay_category"].includes(String(e.lever ?? "").trim().toLowerCase()) ? 30 : null);
  if (!windowDays || windowDays <= 0) throw new Error("brain_experiment: lever " + String(e.lever) + " has no window");

  let metricsBefore: Record<string, unknown>;
  if (input.metrics_before) {
    metricsBefore = { ...input.metrics_before };
  } else {
    const from = new Date(now.getTime() - BASELINE_LOOKBACK_DAYS * DAY_MS);
    const orders = (await loadWindowOrders(sb, [sku], from, now)).get(sku) ?? [];
    const scores = (await loadSkuScores(sb, [sku])).get(sku) ?? {};
    metricsBefore = { ...baselineFromOrders(sku, orders, from, now), ...scores, impressions: null, ctr: null };
  }
  if (!("impressions" in metricsBefore)) metricsBefore.impressions = null;
  metricsBefore.captured_at = now.toISOString();

  const stretch = computeStretch({
    impressions: typeof metricsBefore.impressions === "number" ? metricsBefore.impressions : null,
    floor: IMPRESSIONS_FLOOR,
    windowDays,
    currentStretchDays: 0,
  });
  const actLogId = input.act_log_id ?? str(e.act_log_id);
  const revertEligible = await isRevertEligible(sb, actLogId, now);

  let snapshotId: string | null = null;
  const decisionId = str(e.decision_id);
  if (decisionId) snapshotId = await recordSnapshot(sb, decisionId, "experiment_before", metricsBefore, "experiment_activate", { sku, platform });

  const startedAt = now.toISOString();
  const endsAt = iso(now.getTime() + (windowDays + stretch.stretch_days) * DAY_MS);
  const patch: Record<string, unknown> = {
    status: "active",
    started_at: startedAt,
    window_days: windowDays,
    window_ends_at: endsAt,
    stretch_days: stretch.stretch_days,
    stretch_reason: stretch.stretch_reason,
    metrics_before: metricsBefore,
    baseline_snapshot_id: snapshotId,
    act_log_id: actLogId ?? null,
    revert_eligible: revertEligible,
  };
  if (input.before_patch !== undefined) patch.before_patch = input.before_patch;
  if (input.after_patch !== undefined) patch.after_patch = input.after_patch;
  // Plan 67 (old phase 7): v2 rows start with min = start + 7d, cap = start + 30d, window_ends_at = cap.
  const actFlags = (e.policy_flags ?? {}) as Record<string, unknown>;
  const v2Act = v2ActivationFields({ lever: e.lever, change_text: e.change_text, change_kind: actFlags.listing_lever ?? actFlags.edit ?? null, platform }, startedAt);
  if (v2Act) Object.assign(patch, v2Act);

  const { data: moved, error: moveErr } = await sb
    .from("brain_experiments")
    .update(patch)
    .eq("id", input.experiment_id)
    .eq("status", "proposed")
    .select("id");
  if (moveErr) throw new Error("brain_experiment: activate failed: " + errText(moveErr));
  if (!Array.isArray(moved) || !moved.length) throw new Error("brain_experiment: experiment " + input.experiment_id + " changed status during activate");
  return { id: input.experiment_id, started_at: startedAt, window_ends_at: v2Act ? String(v2Act.window_ends_at) : endsAt, revert_eligible: revertEligible, baseline_snapshot_id: snapshotId };
}

// ---------------------------------------------------------------------------
// Plan 67 (old phase 7): start gate for callers, checked BEFORE the channel write.
// ---------------------------------------------------------------------------

export type StartGateCheck = { allowed: boolean; hold_reason: string | null; step: string | null; projected_days: number | null; decision_id: string | null };

/**
 * Click / conversion / money starts: refuse when trailing pace projects > 30 days to the target.
 * A refusal logs one dismissed decision with hold reason visibility_first (unless log = false)
 * and the caller starts nothing. Visibility steps and v1 levers (relaunch, season, supplier, site) pass.
 */
export async function startGateForWrite(
  sb: SupabaseClient,
  input: { sku: string; lever: unknown; change_text?: unknown; change_kind?: unknown; platform?: unknown; is_test?: boolean; source?: string; log?: boolean },
): Promise<StartGateCheck> {
  const g = await checkStartGate(sb as unknown as Parameters<typeof checkStartGate>[0], input);
  if (!g.gated || g.allowed) return { allowed: true, hold_reason: null, step: g.step, projected_days: g.projected_days, decision_id: null };
  let decisionId: string | null = null;
  if (input.log !== false) {
    try {
      const { id, created } = await insertDecision(sb, {
        actor: EXPERIMENT_ACTOR,
        lever: String(canonicalLever(input.lever) ?? input.lever ?? "other"),
        usage_class: "light",
        status: "proposed",
        sku: input.sku,
        platform: String(input.platform ?? "ebay"),
        proposal: "Experiment " + String(input.lever) + " on " + input.sku + " held: visibility first",
        rationale: "plan 67 start gate: projected " + String(g.projected_days ?? "inf") + " days to target" + (g.error ? " (" + g.error + ")" : ""),
        policy_flags: { experiment: true, hold_reason: VISIBILITY_FIRST, refused: VISIBILITY_FIRST, source: input.source ?? null, step: g.step, pace_per_day: g.pace_per_day, projected_days: g.projected_days },
        is_test: input.is_test === true,
      });
      decisionId = id;
      if (created) await transitionDecision(sb, id, "dismissed", "refused:" + VISIBILITY_FIRST);
    } catch {
      decisionId = null;
    }
  }
  return { allowed: false, hold_reason: VISIBILITY_FIRST, step: g.step, projected_days: g.projected_days, decision_id: decisionId };
}

// ---------------------------------------------------------------------------
// (c) cancelStaleProposals
// ---------------------------------------------------------------------------

/**
 * Sweep non-test proposed rows (not season/supplier) older than 14 days to
 * cancelled, then expire their still-proposed decisions. Zero stale rows =
 * zero writes.
 */
export async function cancelStaleProposals(
  sb: SupabaseClient,
  opts: { now?: Date; dryRun?: boolean } = {},
): Promise<{ stale: number; cancelled: number; decisions_expired: number; ids: string[]; errors: string[] }> {
  const now = opts.now ?? new Date();
  const cutoff = iso(now.getTime() - STALE_PROPOSAL_DAYS * DAY_MS);
  const rows = await readAllPages("brain_experiments stale", () =>
    sb
      .from("brain_experiments")
      .select("id, decision_id, lever, created_at")
      .eq("status", "proposed")
      .eq("is_test", false)
      .not("lever", "in", "(season,supplier)")
      .lt("created_at", cutoff)
      .order("id", { ascending: true })
  );
  const out = { stale: rows.length, cancelled: 0, decisions_expired: 0, ids: [] as string[], errors: [] as string[] };
  if (!rows.length || opts.dryRun) return out;
  for (const r of rows) {
    const id = String(r.id);
    const { data, error } = await sb
      .from("brain_experiments")
      .update({ status: "cancelled", status_note: "stale_proposal_" + STALE_PROPOSAL_DAYS + "d", closed_reason: "stale_proposal" })
      .eq("id", id)
      .eq("status", "proposed")
      .select("id");
    if (error) {
      out.errors.push("cancel " + id + ": " + errText(error));
      continue;
    }
    if (!Array.isArray(data) || !data.length) continue;
    out.cancelled++;
    out.ids.push(id);
    const decisionId = str(r.decision_id);
    if (!decisionId) continue;
    try {
      const { data: d } = await sb.from("brain_decisions").select("status").eq("id", decisionId).maybeSingle();
      if ((d as { status?: string } | null)?.status === "proposed") {
        await transitionDecision(sb, decisionId, "expired", "experiment_stale_proposal");
        out.decisions_expired++;
      }
    } catch (e) {
      out.errors.push("expire decision " + decisionId + ": " + errText(e));
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// (d) autoRevertAllowed
// ---------------------------------------------------------------------------

/**
 * True only when brain_settings (Plan 09 singleton, id = 1) says
 * acts_enabled === true. Missing table/row, read error, or anything else =
 * false. One DB read; zero HTTP / marketplace / brain-safe-act calls.
 */
export async function autoRevertAllowed(sb: SupabaseClient): Promise<boolean> {
  try {
    const { data, error } = await sb.from("brain_settings").select("acts_enabled").eq("id", 1).maybeSingle();
    if (error || !data) return false;
    return (data as { acts_enabled?: unknown }).acts_enabled === true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// (e) evaluateActiveExperiments
// ---------------------------------------------------------------------------

export type EvaluateOptions = {
  now?: Date;
  /** Compute verdicts, write nothing. */
  dryRun?: boolean;
  /** Also evaluate is_test rows (smoke). Default: real rows only. */
  includeTest?: boolean;
  /** Ignored here beyond reporting: Plan 07 never executes a channel revert. */
  autoRevert?: boolean;
};

export type EvaluatedRow = {
  experiment_id: string;
  sku: string;
  lever: string;
  is_test: boolean;
  action: "hold" | "close";
  outcome: ExperimentOutcome | null;
  closed_reason: string | null;
  contamination_reason: string | null;
  settlement_grace_until: string | null;
  /** Plan 45: new window end when the thin window was extended. */
  extended_to?: string | null;
  /** Plan 45: true when skipped because a plan 49/54 pipeline already restored it. */
  skipped_restored?: boolean;
  /** Plan 45: the brain_experiments close write succeeded (non-dry). */
  closed_written?: boolean;
  /** Plan 67: set on rules_version = 2 rows. */
  rules_version?: number;
  sample_progress?: number | null;
  decision_reason?: string | null;
  decision_status?: string | null;
  bell?: "inserted" | "exists" | "skipped" | null;
  error?: string;
};

export type EvaluateResult = {
  ok: boolean;
  dry_run: boolean;
  include_test: boolean;
  evaluated: number;
  held: number;
  closed: number;
  kept: number;
  reverted: number;
  inconclusive: number;
  grace_marked: number;
  /** Plan 45: thin windows extended once tonight. */
  extended: number;
  /** Plan 45: rows that first got policy_flags.stockout_seen tonight (non-dry). */
  stockout_marked: number;
  /** Plan 45: active rows left alone because plans 49/54 already restored them. */
  skipped_restored: number;
  /** Plan 45: closes on real (non-test) rows; drives the morning note. */
  real_closed: number;
  bells: number;
  writes: number;
  auto_revert_requested: boolean;
  auto_revert_executed: false;
  rows: EvaluatedRow[];
  errors: string[];
};

/**
 * Plan 45: true when a plan 49/54 pipeline already restored the channel for this row
 * (reverted_on_channel_at set, or policy_flags.auto_revert_executed / pipeline_restored).
 * The review leaves such rows alone so nothing is restored twice.
 */
export function pipelineRestored(e: Row): boolean {
  if (e.reverted_on_channel_at != null && e.reverted_on_channel_at !== "") return true;
  const pf = e.policy_flags;
  if (!pf || typeof pf !== "object" || Array.isArray(pf)) return false;
  const f = pf as Record<string, unknown>;
  return f.auto_revert_executed === true || f.pipeline_restored === true;
}

function closeNote(outcome: ExperimentOutcome, j: Judgment): string {
  if (outcome === "keep") return "experiment_kept";
  if (outcome === "revert") return "experiment_harm_revert_needed";
  return "experiment_inconclusive" + (j.contamination_reason ? ":" + j.contamination_reason : j.closed_reason ? ":" + j.closed_reason : "");
}

async function upsertRevertBell(
  sb: SupabaseClient,
  e: Row,
  decisionId: string,
  j: Judgment,
  now: Date,
): Promise<"inserted" | "exists"> {
  const sku = String(e.sku);
  const m = j.metrics_after;
  const row = {
    dedupe_key: "experiment-revert:" + decisionId,
    theme: "experiment",
    severity: "action",
    sku,
    title: "Experiment hurt " + sku + " (" + String(e.lever) + ") - undo it",
    detail:
      "Closed " + (j.closed_reason ?? "revert") + (j.harm_reason ? " (" + j.harm_reason + ")" : "") +
      ": " + m.window_units + " units, net " + m.window_net_profit_cents + "c, " +
      (m.profit_per_unit_cents === null ? "n/a" : m.profit_per_unit_cents + "c") + "/unit.",
    propose: "Undo the " + String(e.lever) + " change on " + sku + (e.change_text ? " (" + String(e.change_text) + ")" : "") + ". Auto-revert is off.",
    payload: {
      experiment_id: String(e.id),
      decision_id: decisionId,
      lever: String(e.lever),
      platform: String(e.platform ?? "ebay"),
      change_text: e.change_text ?? null,
      before_patch: e.before_patch ?? null,
      after_patch: e.after_patch ?? null,
      revert_eligible: e.revert_eligible === true,
      act_log_id: e.act_log_id ?? null,
      metrics_after: m,
    },
    created_for_date: easternDateKey(now),
    decision_id: decisionId,
  };
  const { data, error } = await sb
    .from("brain_notifications")
    .upsert(row, { onConflict: "dedupe_key", ignoreDuplicates: true })
    .select("dedupe_key");
  if (error) throw new Error("brain_experiment: revert bell upsert failed: " + errText(error));
  return Array.isArray(data) && data.length ? "inserted" : "exists";
}


/**
 * Plan 67: read the v2 columns when migration 20270253 is applied. Before that the
 * select fails on the missing column, so the review retries with today's column list
 * and every row runs exactly as v1.
 */
let V2_COLS = "";
const V2_SELECT = ", rules_version, funnel_step, stop_metric, sample_target, sample_progress, min_ends_at, cap_ends_at, comparison";

async function reviewV2Row(
  sb: SupabaseClient,
  e: Row,
  j: Judgment,
  ctx: {
    now: Date; dryRun: boolean; isTest: boolean;
    flags: { policy_flags: Record<string, unknown>; changed: boolean };
    sellable: number; orders: WindowOrder[]; scores: Record<string, unknown>; res: EvaluateResult;
  },
): Promise<void> {
  const { now, dryRun, isTest, flags, res } = ctx;
  const id = String(e.id);
  const sku = String(e.sku);
  let loaded: Awaited<ReturnType<typeof loadStopInputs>> | null = null;
  let loadError: string | null = null;
  const cls = v2ActivationFields({ lever: e.lever, change_text: e.change_text, platform: e.platform }, String(e.started_at));
  try {
    loaded = await loadStopInputs(sb as unknown as Parameters<typeof loadStopInputs>[0], {
      sku,
      started_at: String(e.started_at),
      metric: (str(e.stop_metric) ?? (cls?.stop_metric as string | undefined) ?? "clicks") as "clicks" | "views" | "impression_days",
      target: Number(e.sample_target ?? cls?.sample_target ?? 40),
    });
  } catch (err) {
    loadError = errText(err);
    res.errors.push("v2 load " + id + ": " + loadError);
  }
  const settled = eligibleOrders(ctx.orders, sku, null, null, { mixedCarts: true })
    .filter((o) => isSettledFinanceStatus(o.finance_status))
    .map((o) => ({ ordered_at: o.ordered_at, finance_status: o.finance_status, profit_cents: allocatedNetProfitCents(o, sku) }));
  const v = reviewV2({
    row: e as unknown as Parameters<typeof reviewV2>[0]["row"],
    now,
    v1: {
      harm: j.harm, harm_reason: j.harm_reason, contamination_reason: j.contamination_reason,
      closed_reason: j.closed_reason, outcome: j.outcome, metrics_after: j.metrics_after,
    },
    loaded,
    load_error: loadError,
    settled_orders: settled,
  });
  const out: EvaluatedRow = {
    experiment_id: id, sku, lever: String(e.lever), is_test: isTest,
    action: v.action, outcome: v.outcome, closed_reason: v.closed_reason,
    contamination_reason: v.contamination_reason, settlement_grace_until: v.settlement_grace_until,
    rules_version: 2, sample_progress: v.sample_progress, decision_reason: v.decision_reason,
  };
  res.rows.push(out);

  if (v.action === "hold") {
    res.held++;
    if (dryRun) return;
    // Nightly progress write (sample_progress + comparison), plus first entry into settlement grace / new stockout.
    const patch: Record<string, unknown> = {};
    if (v.sample_progress != null) {
      patch.sample_progress = v.sample_progress;
      patch.comparison = v.comparison;
    }
    if (v.settlement_grace_until && !e.settlement_grace_until) {
      res.grace_marked++;
      patch.settlement_grace_until = v.settlement_grace_until;
      patch.status_note = "settlement_grace";
    }
    if (flags.changed) patch.policy_flags = flags.policy_flags;
    if (!Object.keys(patch).length) return;
    const { error } = await sb.from("brain_experiments").update(patch).eq("id", id).eq("status", "active");
    if (error) res.errors.push("v2 progress " + id + ": " + errText(error));
    else res.writes++;
    return;
  }

  const outcome = v.outcome as ExperimentOutcome;
  res.closed++;
  if (outcome === "keep") res.kept++;
  else if (outcome === "revert") res.reverted++;
  else res.inconclusive++;
  if (!isTest) res.real_closed++;
  if (dryRun) return;

  const metricsAfter: Record<string, unknown> = {
    ...j.metrics_after, ...ctx.scores, sellable_qty: ctx.sellable, evaluated_at: now.toISOString(),
    rules_version: 2, comparison: v.comparison,
  };
  const note = closeNote(outcome, { ...j, closed_reason: v.closed_reason, contamination_reason: v.contamination_reason });
  const { data: closed, error: closeErr } = await sb
    .from("brain_experiments")
    .update({
      status: v.status, outcome, status_note: note, closed_reason: v.closed_reason,
      harm: v.harm, harm_reason: v.harm_reason, contamination_reason: v.contamination_reason,
      settlement_grace_until: v.settlement_grace_until ?? e.settlement_grace_until ?? null,
      metrics_after: metricsAfter, policy_flags: flags.policy_flags,
      ...(v.sample_progress != null ? { sample_progress: v.sample_progress, comparison: v.comparison } : {}),
    })
    .eq("id", id).eq("status", "active").select("id");
  if (closeErr) { out.error = "close: " + errText(closeErr); res.errors.push(id + " " + out.error); return; }
  if (!Array.isArray(closed) || !closed.length) { out.error = "close: row no longer active"; res.errors.push(id + " " + out.error); return; }
  res.writes++;
  out.closed_written = true;
  const decisionId = str(e.decision_id);
  if (!decisionId) {
    out.error = "no decision_id: snapshot, decision and bell skipped";
    res.errors.push(id + " " + out.error);
    out.bell = outcome === "revert" && !isTest ? "skipped" : null;
    return;
  }
  try {
    const snapId = await recordSnapshot(sb, decisionId, "experiment_after", metricsAfter, "experiment_eval", { sku, platform: String(e.platform ?? "ebay") });
    res.writes++;
    const { error } = await sb.from("brain_experiments").update({ after_snapshot_id: snapId }).eq("id", id);
    if (error) res.errors.push(id + " after_snapshot_id: " + errText(error));
    else res.writes++;
  } catch (err) {
    res.errors.push(id + " snapshot: " + errText(err));
  }
  try {
    const st = await settleDecisionForOutcome(sb, decisionId, outcome, note, metricsAfter);
    out.decision_status = st.to;
    res.writes += Math.max(1, st.steps.length);
  } catch (err) {
    out.decision_status = null;
    res.errors.push(id + " decision: " + errText(err));
  }
  if (outcome === "revert" && !isTest) {
    try {
      out.bell = await upsertRevertBell(sb, e, decisionId, { ...j, closed_reason: v.closed_reason, harm_reason: v.harm_reason }, now);
      if (out.bell === "inserted") { res.bells++; res.writes++; }
    } catch (err) {
      out.bell = null;
      res.errors.push(id + " bell: " + errText(err));
    }
  }
}

/**
 * Nightly evaluator. Judges every active experiment with the pure core and,
 * unless dryRun: closes the brain_experiments row first (guarded on
 * status = 'active'), records an experiment_after snapshot, settles the
 * linked decision (brainLog-safe), and on a non-test revert upserts one
 * linked action bell (theme experiment, dedupe experiment-revert:<decision_id>).
 * Holds write nothing, except first entry into settlement grace.
 * Never calls eBay or brain-safe-act; auto_revert_executed is always false.
 */
export async function evaluateActiveExperiments(sb: SupabaseClient, opts: EvaluateOptions = {}): Promise<EvaluateResult> {
  const now = opts.now ?? new Date();
  const dryRun = opts.dryRun === true;
  const includeTest = opts.includeTest === true;
  const res: EvaluateResult = {
    ok: true,
    dry_run: dryRun,
    include_test: includeTest,
    evaluated: 0,
    held: 0,
    closed: 0,
    kept: 0,
    reverted: 0,
    inconclusive: 0,
    grace_marked: 0,
    extended: 0,
    stockout_marked: 0,
    skipped_restored: 0,
    real_closed: 0,
    bells: 0,
    writes: 0,
    auto_revert_requested: opts.autoRevert === true,
    auto_revert_executed: false,
    rows: [],
    errors: [],
  };

  V2_COLS = V2_SELECT;

  let active: Row[];
  try {
    active = await readAllPages("brain_experiments active", () => {
      let q = sb
        .from("brain_experiments")
        .select(
          "id, sku, platform, lever, status, decision_id, started_at, window_ends_at, settlement_grace_until, metrics_before, change_text, before_patch, after_patch, revert_eligible, act_log_id, is_test, policy_flags, reverted_on_channel_at" + V2_COLS,
        )
        .eq("status", "active");
      if (!includeTest) q = q.eq("is_test", false);
      return q.order("id", { ascending: true });
    });
  } catch (e) {
    if (!V2_COLS || !/rules_version|column|schema cache/i.test(errText(e))) {
      res.ok = false;
      res.errors.push(errText(e));
      return res;
    }
    // Migration 20270253 not applied yet: read today's columns; every row stays v1.
    V2_COLS = "";
    try {
      active = await readAllPages("brain_experiments active", () => {
        let q = sb
          .from("brain_experiments")
          .select(
            "id, sku, platform, lever, status, decision_id, started_at, window_ends_at, settlement_grace_until, metrics_before, change_text, before_patch, after_patch, revert_eligible, act_log_id, is_test, policy_flags, reverted_on_channel_at",
          )
          .eq("status", "active");
        if (!includeTest) q = q.eq("is_test", false);
        return q.order("id", { ascending: true });
      });
    } catch (e2) {
      res.ok = false;
      res.errors.push(errText(e2));
      return res;
    }
  }
  if (!active.length) return res;

  const skus = [...new Set(active.map((r) => String(r.sku)))].sort();
  let products: Map<string, ProductInfo>;
  let stock: Map<string, number>;
  let ordersBySku: Map<string, WindowOrder[]>;
  let scores: Map<string, Record<string, unknown>>;
  try {
    products = await loadProductsByCode(sb, skus);
    stock = await loadSellableByProductId(sb, [...products.values()].map((p) => p.id));
    const minStart = Math.min(...active.map((r) => Date.parse(String(r.started_at ?? ""))).filter(Number.isFinite));
    const since = new Date(Number.isFinite(minStart) ? minStart : now.getTime() - 30 * DAY_MS);
    ordersBySku = await loadWindowOrders(sb, skus, since, now);
    scores = await loadSkuScores(sb, skus);
  } catch (e) {
    res.ok = false;
    res.errors.push(errText(e));
    return res;
  }

  for (const e of active) {
    const id = String(e.id);
    const sku = String(e.sku);
    const isTest = e.is_test === true;
    const product = products.get(sku);
    const mb = (e.metrics_before ?? {}) as Record<string, unknown>;
    const sellable = product ? stock.get(product.id) ?? 0 : 0;
    res.evaluated++;

    // Plan 45: plans 49/54 restore their own pipeline experiments; never judge or double-restore those.
    if (pipelineRestored(e)) {
      res.skipped_restored++;
      res.rows.push({ experiment_id: id, sku, lever: String(e.lever), is_test: isTest, action: "hold", outcome: null, closed_reason: "pipeline_restored", contamination_reason: null, settlement_grace_until: null, skipped_restored: true });
      continue;
    }

    // Plan 45 stockout memory: sticky policy_flags.stockout_seen, set only on non-dry checks of active rows.
    const flags = nextPolicyFlags({ policy_flags: e.policy_flags, sellable_qty: product ? sellable : null, dry_run: dryRun, status: e.status });
    if (flags.changed) res.stockout_marked++;
    const lever = canonicalLever(e.lever);
    const range = lever ? WINDOW_RANGES[lever] : null;
    let j: Judgment;
    try {
      j = judgeExperiment({
        sku,
        started_at: String(e.started_at),
        window_ends_at: String(e.window_ends_at),
        now,
        baseline_units_per_day: num(mb.baseline_units_per_day) ?? 0,
        baseline_profit_per_unit_cents: num(mb.baseline_profit_per_unit_cents),
        orders: ordersBySku.get(sku) ?? [],
        // Missing product = fail closed (flagged) -> contaminated, never a false revert.
        ebay_do_not_list: product ? product.ebay_do_not_list : null,
        // Current sellable qty is the stock signal we have; 0 = stockout in window.
        stockout_in_window: product ? sellable <= 0 : false,
        stockout_seen: stockoutSeen(flags.policy_flags),
        thin_extended: flags.policy_flags.thin_extended === true,
        max_window_days: range ? range.max : null,
        mixed_carts: true,
        ctr: {
          ctr_before: num(mb.ctr),
          ctr_after: null,
          impressions_after: null,
        },
      });
    } catch (err) {
      res.errors.push("judge " + id + ": " + errText(err));
      res.rows.push({ experiment_id: id, sku, lever: String(e.lever), is_test: isTest, action: "hold", outcome: null, closed_reason: null, contamination_reason: null, settlement_grace_until: null, error: errText(err) });
      continue;
    }

    // Plan 67 (old phase 6): rules_version = 2 rows are judged by the stop core + loader.
    if (V2_COLS && isV2Row(e)) {
      await reviewV2Row(sb, e, j, { now, dryRun, isTest, flags, sellable, orders: ordersBySku.get(sku) ?? [], scores: scores.get(sku) ?? {}, res });
      continue;
    }

    const out: EvaluatedRow = {
      experiment_id: id,
      sku,
      lever: String(e.lever),
      is_test: isTest,
      action: j.action,
      outcome: j.outcome,
      closed_reason: j.closed_reason,
      contamination_reason: j.contamination_reason,
      settlement_grace_until: j.settlement_grace_until,
    };
    res.rows.push(out);

    if (j.action === "hold") {
      res.held++;
      // Writes only on: the one thin-window extension, first entry into settlement grace, or a
      // newly seen stockout. Quiet nights stay zero-write.
      if (j.extend_window_ends_at) {
        res.extended++;
        out.extended_to = j.extend_window_ends_at;
        if (!dryRun) {
          const pf = { ...flags.policy_flags, thin_extended: true, thin_extended_from: String(e.window_ends_at), thin_extended_at: now.toISOString() };
          const { error } = await sb
            .from("brain_experiments")
            .update({ window_ends_at: j.extend_window_ends_at, policy_flags: pf, status_note: "thin_window_extended" })
            .eq("id", id)
            .eq("status", "active");
          if (error) res.errors.push("extend " + id + ": " + errText(error));
          else res.writes++;
        }
      } else if (j.settlement_grace_until && !e.settlement_grace_until) {
        res.grace_marked++;
        if (!dryRun) {
          const patch: Record<string, unknown> = { settlement_grace_until: j.settlement_grace_until, status_note: "settlement_grace" };
          if (flags.changed) patch.policy_flags = flags.policy_flags;
          const { error } = await sb
            .from("brain_experiments")
            .update(patch)
            .eq("id", id)
            .eq("status", "active");
          if (error) res.errors.push("grace " + id + ": " + errText(error));
          else res.writes++;
        }
      } else if (flags.changed && !dryRun) {
        const { error } = await sb
          .from("brain_experiments")
          .update({ policy_flags: flags.policy_flags })
          .eq("id", id)
          .eq("status", "active");
        if (error) res.errors.push("stockout " + id + ": " + errText(error));
        else res.writes++;
      }
      continue;
    }

    const outcome = j.outcome as ExperimentOutcome;
    res.closed++;
    if (outcome === "keep") res.kept++;
    else if (outcome === "revert") res.reverted++;
    else res.inconclusive++;
    if (!isTest) res.real_closed++;
    if (dryRun) continue;

    const metricsAfter: Record<string, unknown> = {
      ...j.metrics_after,
      ...(scores.get(sku) ?? {}),
      sellable_qty: sellable,
      evaluated_at: now.toISOString(),
    };
    const note = closeNote(outcome, j);

    // 1. Close the experiment row first.
    const { data: closed, error: closeErr } = await sb
      .from("brain_experiments")
      .update({
        status: j.status,
        outcome,
        status_note: note,
        closed_reason: j.closed_reason,
        harm: j.harm,
        harm_reason: j.harm_reason,
        contamination_reason: j.contamination_reason,
        settlement_grace_until: j.settlement_grace_until ?? e.settlement_grace_until ?? null,
        metrics_after: metricsAfter,
        policy_flags: flags.policy_flags,
      })
      .eq("id", id)
      .eq("status", "active")
      .select("id");
    if (closeErr) {
      out.error = "close: " + errText(closeErr);
      res.errors.push(id + " " + out.error);
      continue;
    }
    if (!Array.isArray(closed) || !closed.length) {
      out.error = "close: row no longer active";
      res.errors.push(id + " " + out.error);
      continue;
    }
    res.writes++;
    out.closed_written = true;

    const decisionId = str(e.decision_id);
    if (!decisionId) {
      out.error = "no decision_id: snapshot, decision and bell skipped";
      res.errors.push(id + " " + out.error);
      out.bell = outcome === "revert" && !isTest ? "skipped" : null;
      continue;
    }

    // 2. experiment_after snapshot (after_snapshot_id stays editable on terminal rows).
    try {
      const snapId = await recordSnapshot(sb, decisionId, "experiment_after", metricsAfter, "experiment_eval", {
        sku,
        platform: String(e.platform ?? "ebay"),
      });
      res.writes++;
      const { error } = await sb.from("brain_experiments").update({ after_snapshot_id: snapId }).eq("id", id);
      if (error) res.errors.push(id + " after_snapshot_id: " + errText(error));
      else res.writes++;
    } catch (err) {
      res.errors.push(id + " snapshot: " + errText(err));
    }

    // 3. Decision (guard + brainLog safe).
    try {
      const s = await settleDecisionForOutcome(sb, decisionId, outcome, note, metricsAfter);
      out.decision_status = s.to;
      res.writes += Math.max(1, s.steps.length);
    } catch (err) {
      out.decision_status = null;
      res.errors.push(id + " decision: " + errText(err));
    }

    // 4. One linked, idempotent action bell on a real revert.
    if (outcome === "revert" && !isTest) {
      try {
        out.bell = await upsertRevertBell(sb, e, decisionId, j, now);
        if (out.bell === "inserted") {
          res.bells++;
          res.writes++;
        }
      } catch (err) {
        out.bell = null;
        res.errors.push(id + " bell: " + errText(err));
      }
    }
  }

  if (res.errors.length) res.ok = false;
  return res;
}


// ---------------------------------------------------------------------------
// (f) Morning note + failure health (plan 45)
// ---------------------------------------------------------------------------

export const REVIEW_NOTE_PREFIX = "experiment-review";
export const EVAL_FAIL_PREFIX = "experiment-eval-fail";

/** experiment-review:<eastern date> */
export function reviewNoteDedupeKey(now: Date): string {
  return REVIEW_NOTE_PREFIX + ":" + easternDateKey(now);
}

/** experiment-eval-fail:<eastern date> */
export function evalFailDedupeKey(now: Date): string {
  return EVAL_FAIL_PREFIX + ":" + easternDateKey(now);
}

type NoteClose = { experiment_id: string; sku: string; lever: string; outcome: string; closed_reason: string | null };

/** Real (non-test) closes from one evaluate result, stable order. */
export function realClosesFrom(res: Pick<EvaluateResult, "rows">): NoteClose[] {
  return res.rows
    .filter((r) => r.action === "close" && !r.is_test && r.closed_written === true && r.outcome)
    .map((r) => ({ experiment_id: r.experiment_id, sku: r.sku, lever: r.lever, outcome: String(r.outcome), closed_reason: r.closed_reason }))
    .sort((a, b) => a.experiment_id.localeCompare(b.experiment_id));
}

/** Pure: merge tonight's closes into an existing note payload and build title/detail. */
export function buildReviewNote(existingCloses: unknown, closes: NoteClose[], dateKey: string): { title: string; detail: string; closes: NoteClose[] } {
  const merged = new Map<string, NoteClose>();
  if (Array.isArray(existingCloses)) {
    for (const c of existingCloses as NoteClose[]) {
      if (c && typeof c.experiment_id === "string") merged.set(c.experiment_id, c);
    }
  }
  for (const c of closes) merged.set(c.experiment_id, c);
  const all = [...merged.values()].sort((a, b) => a.experiment_id.localeCompare(b.experiment_id));
  const count = (o: string) => all.filter((c) => c.outcome === o).length;
  const title = "Experiment review " + dateKey + ": " + all.length + " closed (" + count("keep") + " keep, " + count("revert") + " revert, " +
    count("inconclusive") + " inconclusive)";
  const lines = all.slice(0, 12).map((c) => c.sku + " " + c.lever + ": " + c.outcome + (c.closed_reason ? " (" + c.closed_reason + ")" : ""));
  if (all.length > 12) lines.push("+" + (all.length - 12) + " more");
  return { title, detail: lines.join("; "), closes: all };
}

/**
 * Morning note: one brain_notifications row per Eastern date (dedupe experiment-review:<date>) when a
 * non-dry review closed at least one real experiment; a later same-day run that closes more updates it.
 * Quiet nights, dry runs and test-only closes write nothing. Never throws.
 */
export async function writeExperimentReviewNote(
  sb: SupabaseClient,
  res: Pick<EvaluateResult, "rows" | "dry_run">,
  now: Date = new Date(),
): Promise<{ written: "inserted" | "updated" | null; dedupe_key: string; closes: number; error: string | null }> {
  const dedupeKey = reviewNoteDedupeKey(now);
  const closes = realClosesFrom(res);
  if (res.dry_run || !closes.length) return { written: null, dedupe_key: dedupeKey, closes: 0, error: null };
  try {
    const dateKey = easternDateKey(now);
    const { data: existing, error: readErr } = await sb
      .from("brain_notifications")
      .select("id, payload")
      .eq("dedupe_key", dedupeKey)
      .maybeSingle();
    if (readErr) return { written: null, dedupe_key: dedupeKey, closes: closes.length, error: "note_read: " + errText(readErr) };
    const prevPayload = (existing?.payload ?? {}) as Record<string, unknown>;
    const note = buildReviewNote(prevPayload.closes, closes, dateKey);
    const payload = { item_id: REVIEW_NOTE_PREFIX, plan: "brain/45", propose_only: true, closes: note.closes, updated_at: now.toISOString() };
    const propose = "Review kept / reverted / inconclusive experiments in Brain > Experiments. Reverts also have their own action bell.";
    if (existing) {
      const { error } = await sb
        .from("brain_notifications")
        .update({ title: note.title, detail: note.detail, propose, payload })
        .eq("id", String((existing as Row).id));
      if (error) return { written: null, dedupe_key: dedupeKey, closes: closes.length, error: "note_update: " + errText(error) };
      return { written: "updated", dedupe_key: dedupeKey, closes: closes.length, error: null };
    }
    const { data, error } = await sb
      .from("brain_notifications")
      .upsert({
        dedupe_key: dedupeKey,
        theme: "experiment",
        severity: "info",
        sku: null,
        title: note.title,
        detail: note.detail,
        propose,
        created_for_date: dateKey,
        payload,
      }, { onConflict: "dedupe_key", ignoreDuplicates: true })
      .select("dedupe_key");
    if (error) return { written: null, dedupe_key: dedupeKey, closes: closes.length, error: "note_insert: " + errText(error) };
    return { written: Array.isArray(data) && data.length ? "inserted" : null, dedupe_key: dedupeKey, closes: closes.length, error: null };
  } catch (e) {
    return { written: null, dedupe_key: dedupeKey, closes: closes.length, error: "note: " + errText(e) };
  }
}

/**
 * Failed non-dry evaluate: ONE health decision (+ bell) per Eastern date, dedupe
 * experiment-eval-fail:<date>. Dry runs write nothing. Never throws.
 */
export async function writeExperimentEvalHealth(
  sb: SupabaseClient,
  info: { dry_run: boolean; errors: string[] },
  now: Date = new Date(),
): Promise<{ written: boolean; dedupe_key: string; decision_id: string | null; error: string | null }> {
  const dedupeKey = evalFailDedupeKey(now);
  if (info.dry_run) return { written: false, dedupe_key: dedupeKey, decision_id: null, error: null };
  const errors = info.errors.slice(0, 5).map((s) => String(s).slice(0, 300));
  const title = "Experiment review failed";
  const detail = "The nightly experiment review hit " + info.errors.length + " error(s): " + (errors.join("; ") || "unknown") + ". No listing was changed.";
  const propose = "Check brain-ebay-pulse evaluate logs, fix the cause, then re-run mode evaluate with dry_run first.";
  try {
    const d = await insertDecision(sb, {
      actor: EXPERIMENT_ACTOR,
      lever: "health",
      usage_class: "light",
      status: "proposed",
      platform: "ebay",
      dedupe_key: dedupeKey,
      issue_key: EVAL_FAIL_PREFIX,
      proposal: propose,
      rationale: detail,
      metrics_before: { plan: "brain/45", errors },
    });
    const { data, error } = await sb
      .from("brain_notifications")
      .upsert({
        dedupe_key: dedupeKey,
        theme: "health",
        severity: "action",
        sku: null,
        title,
        detail,
        propose,
        created_for_date: easternDateKey(now),
        decision_id: d.id,
        payload: { item_id: EVAL_FAIL_PREFIX, propose_only: true, plan: "brain/45", errors },
      }, { onConflict: "dedupe_key", ignoreDuplicates: true })
      .select("dedupe_key");
    if (error) return { written: false, dedupe_key: dedupeKey, decision_id: d.id, error: "health_bell: " + errText(error) };
    return { written: Array.isArray(data) && data.length > 0, dedupe_key: dedupeKey, decision_id: d.id, error: null };
  } catch (e) {
    return { written: false, dedupe_key: dedupeKey, decision_id: null, error: "health: " + errText(e) };
  }
}

// ---------------------------------------------------------------------------
// Matching proposal (brain/45-experiment-review phase 4)
// ---------------------------------------------------------------------------

/**
 * After a confirmed write: when the confirm path matched a waiting proposed row
 * (same SKU, same canonical lever; see matchOpenExperiments), re-read it and hand
 * it back for activateExperiment instead of proposing a second row. Anything that
 * changed since the check (no longer proposed, other SKU or lever) refuses as
 * open_experiment. With no match this is proposeExperiment.
 */
/**
 * Optimizer write gate (per SKU): an active row or a different-lever / multi open refuses;
 * a single proposed row with the same canonical lever is a match to activate after write;
 * no open row is fine (caller proposes fresh). Pass only this SKU's open rows.
 */
export function gateOpenExperimentForWrite(
  rows: readonly { id?: string | null; sku?: string | null; lever?: string | null; status?: string | null }[] | null | undefined,
  lever: unknown,
  sku: string,
): { ok: true; matchedId: string | null } | { ok: false; code: string; experiment_id: string | null } {
  const wantSku = String(sku ?? '').trim();
  const filtered = (rows ?? []).filter((r) => String(r?.sku ?? '').trim() === wantSku);
  const m = matchOpenExperiments(filtered, lever);
  if (!m.ok) return { ok: false, code: m.code, experiment_id: m.experiment_id };
  return { ok: true, matchedId: m.matches[wantSku] ?? null };
}

export async function proposeOrMatchExperiment(
  sb: SupabaseClient,
  matchedId: string | null | undefined,
  input: ProposeExperimentInput,
): Promise<ProposeExperimentResult> {
  if (!matchedId) return proposeExperiment(sb, input);
  // Plan 67 start gate for a matched (waiting) proposal: a refusal logs visibility_first and starts nothing.
  if (((input.policy_flags ?? {}) as Record<string, unknown>).bypass_visibility_first !== true) {
    const mf = (input.policy_flags ?? {}) as Record<string, unknown>;
    const sg = await startGateForWrite(sb, {
      sku: String(input.sku ?? "").trim(), lever: input.lever, change_text: input.change_text,
      change_kind: mf.listing_lever ?? mf.edit ?? null, platform: input.platform ?? "ebay", is_test: input.is_test === true,
      source: "matched_proposal",
    });
    if (!sg.allowed) return { ok: false, refused: "visibility_first", decision_id: sg.decision_id, detail: VISIBILITY_FIRST };
  }
  const want = canonicalLever(input.lever);
  const { data, error } = await sb
    .from("brain_experiments")
    .select("id, sku, lever, status, decision_id, window_days")
    .eq("id", matchedId)
    .maybeSingle();
  if (error || !data) return { ok: false, refused: "open_experiment", decision_id: null, detail: "matched_proposal_unreadable" };
  const row = data as Row;
  if (row.status !== "proposed" || String(row.sku ?? "") !== String(input.sku ?? "").trim() || !want || canonicalLever(row.lever) !== want) {
    return { ok: false, refused: "open_experiment", decision_id: str(row.decision_id), detail: "matched_proposal_changed" };
  }
  return {
    ok: true,
    experiment_id: String(row.id),
    decision_id: str(row.decision_id) ?? "",
    lever: want,
    window_days: input.window_days ?? num(row.window_days) ?? windowFor(want),
  };
}

