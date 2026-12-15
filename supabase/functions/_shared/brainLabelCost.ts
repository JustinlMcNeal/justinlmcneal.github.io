// KK Brain plan 60 phase 3 -- pulse mode "label_cost" (light, propose-only).
// Reads v_brain_label_cost (phase 2 view), picks the cheapest confirmed service per SKU
// through _shared/labelServicePick.ts and returns the label spend report plus up to
// LABEL_PICK_MAX_PER_RUN propose-only "label_service_pick" decision rows, one per SKU
// (dedupe_key label_service_pick:<SKU>, idempotent through insertDecision).
// dry_run => zero writes. Never buys a label, never writes a listing, never inserts a bell,
// no theme. Blocked SKUs (do-not-list, backorder, frozen coins, unknown) are never proposed.

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { DecisionInsert } from "./brainLogCore.ts";
import { CONFIRMED_FLAT_SKUS, ENVELOPE_LABEL_CENTS, normSku, pickLabelService, type LabelPick } from "./labelServicePick.ts";

export const LABEL_COST_MODE = "label_cost";
export const LABEL_COST_VIEW = "v_brain_label_cost";
export const LABEL_PICK_KIND = "label_service_pick";
export const LABEL_PICK_LEVER = "shipping";
export const LABEL_PICK_ACTOR = "brain-ebay-pulse:label_cost";
export const LABEL_PICK_MAX_PER_RUN = 10;
export const LABEL_COST_VIEW_COLS =
  "sku, product_name, ebay_orders, labels_paid, label_spend_cents, avg_label_cents, net_profit_cents, " +
  "product_weight_g, service_mix, light_tier, blocked, blocked_reason, item_price_cents, envelope_candidate, " +
  "cheapest_eligible_service, saving_per_order_cents, saving_total_cents";

export type LabelCostRow = {
  sku: string | null;
  product_name?: string | null;
  ebay_orders?: number | null;
  labels_paid?: number | null;
  label_spend_cents?: number | null;
  avg_label_cents?: number | null;
  net_profit_cents?: number | null;
  product_weight_g?: number | string | null;
  service_mix?: Record<string, number> | null;
  light_tier?: boolean | null;
  blocked?: boolean | null;
  blocked_reason?: string | null;
  item_price_cents?: number | null;
  envelope_candidate?: boolean | null;
  cheapest_eligible_service?: string | null;
  saving_per_order_cents?: number | null;
  saving_total_cents?: number | null;
};

export type LabelProposal = { row: LabelCostRow; pick: LabelPick; est_saving_total_cents: number };
export type LabelSkip = { key: string; reason: string };
export type InsertDecisionFn = (sb: SupabaseClient, row: DecisionInsert) => Promise<{ id: string; created: boolean }>;

const n = (v: unknown): number => {
  const x = typeof v === "number" ? v : Number(v);
  return Number.isFinite(x) ? x : 0;
};

export function labelPickDedupeKey(sku: unknown): string {
  return LABEL_PICK_KIND + ":" + normSku(sku);
}

/** Totals for the report (cents). Blocked rows count in spend, never in saving. */
export function buildLabelCostReport(rows: LabelCostRow[]) {
  const r = {
    skus: rows.length, ebay_orders: 0, labels_paid: 0, label_spend_cents: 0, net_profit_cents: 0,
    light_tier_skus: 0, light_tier_label_spend_cents: 0, blocked_skus: 0, saving_total_cents: 0,
    label_spend_vs_net: null as number | null,
  };
  for (const row of rows) {
    r.ebay_orders += n(row.ebay_orders);
    r.labels_paid += n(row.labels_paid);
    r.label_spend_cents += n(row.label_spend_cents);
    r.net_profit_cents += n(row.net_profit_cents);
    if (row.light_tier) { r.light_tier_skus++; r.light_tier_label_spend_cents += n(row.label_spend_cents); }
    if (row.blocked) r.blocked_skus++;
    else r.saving_total_cents += n(row.saving_total_cents);
  }
  r.label_spend_vs_net = r.net_profit_cents > 0 ? Math.round((r.label_spend_cents / r.net_profit_cents) * 100) / 100 : null;
  return r;
}

/** One row -> pick. Blocked / unknown rows refuse before the picker runs. */
export function pickForRow(row: LabelCostRow, confirmedFlat: readonly string[] = CONFIRMED_FLAT_SKUS): LabelPick {
  const sku = normSku(row.sku);
  if (row.blocked || row.blocked_reason) {
    return { sku, verdict: "refuse", service: null, tier: null, saving_per_order_cents: 0, reason: "blocked: " + (row.blocked_reason || "blocked"), buys_label: false };
  }
  return pickLabelService({
    sku: row.sku, weight_g: row.product_weight_g ?? null, price_cents: row.item_price_cents ?? null,
    avg_label_cents: row.avg_label_cents ?? null,
  }, { confirmedFlat });
}

/** Propose only switch / needs_check, one per SKU, biggest estimated saving first, capped. */
export function selectLabelProposals(rows: LabelCostRow[], confirmedFlat: readonly string[] = CONFIRMED_FLAT_SKUS, cap = LABEL_PICK_MAX_PER_RUN) {
  const seen = new Set<string>();
  const out: LabelProposal[] = [];
  const skipped: LabelSkip[] = [];
  for (const row of rows) {
    const key = normSku(row.sku);
    if (!key) { skipped.push({ key: "", reason: "missing_sku" }); continue; }
    if (seen.has(key)) { skipped.push({ key, reason: "duplicate_sku" }); continue; }
    seen.add(key);
    const pick = pickForRow(row, confirmedFlat);
    if (pick.verdict === "refuse") { skipped.push({ key, reason: pick.reason }); continue; }
    if (pick.verdict === "keep") continue;
    const perOrder = pick.verdict === "switch"
      ? pick.saving_per_order_cents
      : Math.max(n(row.avg_label_cents) - ENVELOPE_LABEL_CENTS, 0);
    out.push({ row, pick, est_saving_total_cents: perOrder * n(row.labels_paid) });
  }
  out.sort((a, b) => b.est_saving_total_cents - a.est_saving_total_cents || normSku(a.row.sku).localeCompare(normSku(b.row.sku)));
  for (const p of out.slice(cap)) skipped.push({ key: normSku(p.row.sku), reason: "cap" });
  return { proposals: out.slice(0, cap), skipped };
}

const usd = (c: number) => "$" + (c / 100).toFixed(2);

export function buildLabelPickDecision(p: LabelProposal): DecisionInsert {
  const sku = normSku(p.row.sku);
  const key = labelPickDedupeKey(sku);
  const proposal = p.pick.verdict === "switch"
    ? "Buy " + p.pick.service + " next time for " + sku + " (save ~" + usd(p.pick.saving_per_order_cents) + " per label)"
    : "Confirm " + sku + " ships flat (<= 1/4 in); if so buy eBay Standard Envelope next time (est. ~" + usd(Math.max(n(p.row.avg_label_cents) - ENVELOPE_LABEL_CENTS, 0)) + " per label)";
  return {
    actor: LABEL_PICK_ACTOR,
    lever: LABEL_PICK_LEVER,
    usage_class: "light",
    status: "proposed",
    sku,
    platform: "ebay",
    proposal,
    rationale: p.pick.reason + "; avg label " + usd(n(p.row.avg_label_cents)) + " over " + n(p.row.labels_paid) + " labels",
    metrics_before: {
      kind: LABEL_PICK_KIND, verdict: p.pick.verdict, service: p.pick.service, tier: p.pick.tier,
      avg_label_cents: p.row.avg_label_cents ?? null, labels_paid: p.row.labels_paid ?? null,
      label_spend_cents: p.row.label_spend_cents ?? null, net_profit_cents: p.row.net_profit_cents ?? null,
      product_weight_g: p.row.product_weight_g ?? null, est_saving_total_cents: p.est_saving_total_cents,
    },
    policy_flags: { propose_only: true, buys_label: false, listing_write: false },
    dedupe_key: key,
    issue_key: key,
    is_test: false,
  };
}

/** Pulse mode "label_cost". dry_run => zero writes. Decisions only (no bell, no listing, no label). */
export async function runLabelCost(
  service: SupabaseClient,
  opts: { dryRun: boolean; insertDecision: InsertDecisionFn; confirmedFlat?: readonly string[] },
): Promise<{ http: number; body: Record<string, unknown> }> {
  const base = { mode: LABEL_COST_MODE, dry_run: opts.dryRun, cap: LABEL_PICK_MAX_PER_RUN, buys_label: false, listing_write: false };
  const read = await service.from(LABEL_COST_VIEW).select(LABEL_COST_VIEW_COLS);
  if (read.error) {
    return { http: 500, body: { ok: false, ...base, error: "label_cost_view_read_failed", detail: read.error.message, written: 0 } };
  }
  const rows = ((read.data || []) as LabelCostRow[]);
  const report = buildLabelCostReport(rows);
  const { proposals, skipped } = selectLabelProposals(rows, opts.confirmedFlat ?? CONFIRMED_FLAT_SKUS);
  const proposed: Record<string, unknown>[] = [];
  let written = 0;
  for (const p of proposals) {
    const decision = buildLabelPickDecision(p);
    if (opts.dryRun) { proposed.push({ ...decision, decision_id: null }); continue; }
    try {
      const res = await opts.insertDecision(service, decision);
      if (res.created) written++;
      proposed.push({ ...decision, decision_id: res.id, created: res.created });
    } catch (e) {
      skipped.push({ key: decision.sku ?? "", reason: "decision_failed: " + (e instanceof Error ? e.message : String(e)) });
    }
  }
  return { http: 200, body: { ok: true, ...base, report, rows, proposed, skipped, written } };
}
