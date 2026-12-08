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
  canMoveExperiment,
  canonicalLever,
  computeStretch,
  CTR_MIN_IMPRESSIONS,
  decisionStatusForOutcome,
  type ExperimentOutcome,
  isMarketplaceSalesLever,
  isSettledFinanceStatus,
  type Judgment,
  judgeExperiment,
  normalizeChangeFingerprint,
  type WindowOrder,
  windowFor,
} from "./brainExperimentCore.ts";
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
      .select("product_code, kk_order_id, sold_at, quantity, variant_title")
      .gte("sold_at", since.toISOString())
      .lte("sold_at", until.toISOString())
      .order("sold_at", { ascending: true })
      .order("kk_order_id", { ascending: true })
      .order("product_code", { ascending: true })
      .order("variant_title", { ascending: true, nullsFirst: true })
  );

  type Agg = { codes: string[]; soldAt: number; unitsBySku: Map<string, number> };
  const orders = new Map<string, Agg>();
  for (const r of sales) {
    const code = str(r.product_code);
    const oid = str(r.kk_order_id);
    const at = Date.parse(String(r.sold_at ?? ""));
    if (!code || !oid || !Number.isFinite(at)) continue;
    let o = orders.get(oid);
    if (!o) orders.set(oid, (o = { codes: [], soldAt: at, unitsBySku: new Map() }));
    o.codes.push(code);
    o.soldAt = Math.min(o.soldAt, at);
    o.unitsBySku.set(code, (o.unitsBySku.get(code) ?? 0) + (num(r.quantity) ?? 0));
  }
  const orderIds = [...orders.entries()].filter(([, o]) => o.codes.some((c) => wanted.has(c))).map(([id]) => id).sort();
  if (!orderIds.length) return out;

  const profitRows = await readInChunks("v_ebay_order_profit", orderIds, (ids) =>
    sb
      .from("v_ebay_order_profit")
      .select("kk_order_id, stripe_checkout_session_id, finance_status, ebay_net_profit_cents")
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
    for (const sku of new Set(o.codes)) {
      if (!wanted.has(sku)) continue;
      out.get(sku)!.push({
        order_id: oid,
        ordered_at: new Date(o.soldAt).toISOString(),
        // No profit row yet = not settled (counts as unsettled for grace).
        finance_status: p ? str(p.finance_status) : null,
        product_codes: o.codes.slice(),
        units: o.unitsBySku.get(sku) ?? 0,
        profit_cents: num(p?.ebay_net_profit_cents) ?? 0,
        refund_status: raw ? str(raw.refund_status) : null,
        refund_reason: raw ? str(raw.refund_reason) : null,
        refund_amount_cents: raw ? num(raw.refund_amount_cents) : null,
        has_unmapped_line: hasUnmapped,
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
  | "failed_pattern";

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
  const lever = canonicalLever(input.lever);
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

  const windowDays = input.window_days ?? windowFor(lever);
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
    .select("id, sku, platform, lever, status, decision_id, window_days, stretch_days, is_test, before_patch, after_patch, act_log_id")
    .eq("id", input.experiment_id)
    .maybeSingle();
  if (error) throw new Error("brain_experiment: experiment read failed: " + errText(error));
  if (!data) throw new Error("brain_experiment: experiment " + input.experiment_id + " not found");
  const e = data as Row;
  if (!canMoveExperiment(e.status, "active", e.lever)) {
    throw new Error("brain_experiment: cannot activate experiment " + input.experiment_id + " (" + String(e.status) + ", lever " + String(e.lever) + ")");
  }
  const sku = String(e.sku);
  const platform = String(e.platform ?? "ebay");
  const windowDays = input.window_days ?? num(e.window_days) ?? windowFor(e.lever);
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

  const { data: moved, error: moveErr } = await sb
    .from("brain_experiments")
    .update(patch)
    .eq("id", input.experiment_id)
    .eq("status", "proposed")
    .select("id");
  if (moveErr) throw new Error("brain_experiment: activate failed: " + errText(moveErr));
  if (!Array.isArray(moved) || !moved.length) throw new Error("brain_experiment: experiment " + input.experiment_id + " changed status during activate");
  return { id: input.experiment_id, started_at: startedAt, window_ends_at: endsAt, revert_eligible: revertEligible, baseline_snapshot_id: snapshotId };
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
  bells: number;
  writes: number;
  auto_revert_requested: boolean;
  auto_revert_executed: false;
  rows: EvaluatedRow[];
  errors: string[];
};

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
    bells: 0,
    writes: 0,
    auto_revert_requested: opts.autoRevert === true,
    auto_revert_executed: false,
    rows: [],
    errors: [],
  };

  let active: Row[];
  try {
    active = await readAllPages("brain_experiments active", () => {
      let q = sb
        .from("brain_experiments")
        .select(
          "id, sku, platform, lever, status, decision_id, started_at, window_ends_at, settlement_grace_until, metrics_before, change_text, before_patch, after_patch, revert_eligible, act_log_id, is_test",
        )
        .eq("status", "active");
      if (!includeTest) q = q.eq("is_test", false);
      return q.order("id", { ascending: true });
    });
  } catch (e) {
    res.ok = false;
    res.errors.push(errText(e));
    return res;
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
      // Only write when first entering settlement grace (quiet nights stay zero-write).
      if (j.settlement_grace_until && !e.settlement_grace_until) {
        res.grace_marked++;
        if (!dryRun) {
          const { error } = await sb
            .from("brain_experiments")
            .update({ settlement_grace_until: j.settlement_grace_until, status_note: "settlement_grace" })
            .eq("id", id)
            .eq("status", "active");
          if (error) res.errors.push("grace " + id + ": " + errText(error));
          else res.writes++;
        }
      }
      continue;
    }

    const outcome = j.outcome as ExperimentOutcome;
    res.closed++;
    if (outcome === "keep") res.kept++;
    else if (outcome === "revert") res.reverted++;
    else res.inconclusive++;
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
