/**
 * KK Brain parcel trial-slot helper (brain/19-new-item-sourcing phase 8).
 *
 * Pure module: zero Deno, zero URL imports, zero node: imports, no network, no DB, no writes.
 * Imports only the pure sibling modules brainTrialMath.ts and brainTrialPolicy.ts.
 *
 * Input: rows Justin shortlisted (pasted candidate + policy verdict + landed math).
 * Output: at most 4 trial SKUs totaling at most about $50, with landed fields the plan 13
 * parcel proposal can attach to its empty trial slots (parcelProposalCore.ts trialReserve).
 *
 * Rules:
 * - More than 4 eligible rows, or a total trial cost over the cap, refuses the WHOLE set.
 *   Nothing is trimmed to fit; Justin re-picks.
 * - Cap is min(opts.capUsd, 50). Opts can lower caps, never raise them.
 * - A row whose channel is ebay is included only when its direct products read had
 *   ebay_do_not_list === false AND the policy channel fit cleared it. Anything else is excluded.
 * - Refused policy rows, invalid math, and flagged liquid/electronic rows Justin did not
 *   shortlist himself are excluded with a reason.
 * - This helper never writes an order, never pays, never calls a supplier. places_order is always false.
 */

import { type TrialMathResult } from "./brainTrialMath.ts";
import {
  TRIAL_CAP_USD,
  TRIAL_MAX_SKUS,
  type TrialCandidateInput,
  type TrialChannel,
  type TrialPolicyResult,
} from "./brainTrialPolicy.ts";

export interface TrialSlotRow {
  input: TrialCandidateInput;
  policy: TrialPolicyResult;
  math: TrialMathResult;
  /** ebay_do_not_list from the caller's own direct products read. Only false clears eBay. */
  ebay_do_not_list?: boolean | null;
  /** Unit CNY as pasted, for the proposal line. Optional. */
  unit_cny?: number | null;
}

export interface TrialSlotLine {
  kind: "trial";
  working_name: string;
  product_code: string | null;
  source: string | null;
  channel: TrialChannel;
  qty: number;
  unit_cny: number | null;
  landed_cny: number;
  landed_usd: number;
  ship_per_unit_usd: number;
  trial_cost_usd: number;
  budget_usd: number;
  sell_usd: number | null;
  profit_usd: number | null;
  verdict: TrialMathResult["verdict"];
  bundle_note: string;
  hard_no_flags: string[];
  channel_reason: string;
}

export interface TrialSlotExcluded {
  working_name: string;
  reason: string;
}

export type TrialSlotResult =
  | {
    ok: true;
    count: number;
    total_usd: number;
    cap_usd: number;
    max_skus: number;
    slots: TrialSlotLine[];
    excluded: TrialSlotExcluded[];
    places_order: false;
  }
  | {
    ok: false;
    reason: string;
    count: number;
    total_usd: number;
    cap_usd: number;
    max_skus: number;
    slots: [];
    excluded: TrialSlotExcluded[];
    places_order: false;
  };

const isNum = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
const toCents = (n: number): number => Math.round(n * 100);

/** Sum of the parcel proposal's empty trial-slot budgets, capped at $50. Missing = $50. */
export function trialBudgetFromProposal(trialSlots?: Array<{ kind?: string; budget_usd?: number | null }> | null): number {
  if (!Array.isArray(trialSlots) || trialSlots.length === 0) return TRIAL_CAP_USD;
  let c = 0;
  for (const s of trialSlots) {
    if (s && s.kind === "trial" && isNum(s.budget_usd) && s.budget_usd > 0) c += toCents(s.budget_usd);
  }
  return c > 0 ? Math.min(c, toCents(TRIAL_CAP_USD)) / 100 : TRIAL_CAP_USD;
}

/** Why a row cannot take a trial slot, or null when it can. */
export function slotExclusion(row: TrialSlotRow): string | null {
  if (!row || !row.input || !row.policy || !row.math) return "incomplete row";
  if (!String(row.input.working_name == null ? "" : row.input.working_name).trim()) return "missing working_name";
  if (row.policy.refused) return "policy refused";
  if (row.policy.needs_owner_shortlist && row.input.owner_shortlisted !== true) {
    return "flagged liquid/electronic needs owner shortlist";
  }
  if (!row.math.ok) return "invalid landed math";
  if (!isNum(row.math.trialCostUsd) || row.math.trialCostUsd <= 0) return "missing trial cost";
  const fit = row.policy.channel_fit;
  if (!fit) return "missing channel fit";
  if (fit.channel === "ebay") {
    if (row.ebay_do_not_list !== false) return "ebay row without ebay_do_not_list === false";
    if (!fit.ebay_eligible) return "ebay row without clearance";
  }
  return null;
}

function toLine(row: TrialSlotRow): TrialSlotLine {
  const m = row.math;
  return {
    kind: "trial",
    working_name: String(row.input.working_name).trim(),
    product_code: row.input.product_code ? String(row.input.product_code) : null,
    source: row.input.source ? String(row.input.source) : null,
    channel: row.policy.channel_fit.channel,
    qty: m.qty,
    unit_cny: isNum(row.unit_cny) ? row.unit_cny : null,
    landed_cny: m.landedCny,
    landed_usd: m.landedUsd,
    ship_per_unit_usd: m.shipPerUnitUsd,
    trial_cost_usd: m.trialCostUsd,
    budget_usd: m.trialCostUsd,
    sell_usd: m.sellUsd,
    profit_usd: m.profitUsd,
    verdict: m.verdict,
    bundle_note: m.bundleNote,
    hard_no_flags: [...(row.policy.hard_no_flags || [])],
    channel_reason: row.policy.channel_fit.reason,
  };
}

/**
 * Fill the parcel trial slots from shortlisted rows.
 * Excludes ineligible rows (with reasons), then refuses the whole set if more than
 * maxSkus remain, the total trial cost is over the cap, or nothing remains.
 */
export function buildTrialSlots(
  rows: TrialSlotRow[],
  opts: { maxSkus?: number | null; capUsd?: number | null } = {},
): TrialSlotResult {
  const maxSkus = Math.max(0, Math.min(isNum(opts.maxSkus) ? Math.floor(opts.maxSkus) : TRIAL_MAX_SKUS, TRIAL_MAX_SKUS));
  const capCents = Math.max(0, Math.min(toCents(isNum(opts.capUsd) ? opts.capUsd : TRIAL_CAP_USD), toCents(TRIAL_CAP_USD)));
  const capUsd = capCents / 100;
  const excluded: TrialSlotExcluded[] = [];
  const keep: TrialSlotRow[] = [];
  for (const r of Array.isArray(rows) ? rows : []) {
    const why = slotExclusion(r);
    if (why) excluded.push({ working_name: String(r && r.input && r.input.working_name || ""), reason: why });
    else keep.push(r);
  }
  let totalCents = 0;
  for (const r of keep) totalCents += toCents(r.math.trialCostUsd);
  const refuse = (reason: string): TrialSlotResult => ({
    ok: false, reason, count: keep.length, total_usd: totalCents / 100, cap_usd: capUsd, max_skus: maxSkus,
    slots: [], excluded, places_order: false,
  });
  if (keep.length === 0) return refuse("no eligible shortlisted rows");
  if (keep.length > maxSkus) return refuse("over " + maxSkus + " SKUs");
  if (totalCents > capCents) return refuse("over $" + capUsd + " cap");
  return {
    ok: true, count: keep.length, total_usd: totalCents / 100, cap_usd: capUsd, max_skus: maxSkus,
    slots: keep.map(toLine), excluded, places_order: false,
  };
}
