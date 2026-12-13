/**
 * KK Brain restock raise acts (brain/30-restock-raise-acts phase 4): raise and relist rules.
 *
 * Pure decision module for the qty RAISE side. The plan 04 lower path is untouched: the old
 * lower confirm still returns raise_not_allowed. brain-safe-act wires these rules in phase 6
 * (raise_preview / raise_confirm / raise_undo / relist_preview).
 *
 * Rules:
 *   - Fail closed unless ebay_do_not_list === false (null, undefined, true, or a lookup error refuse).
 *   - The checkSiteBackorderGuard decision is an input (qty_set for a raise, relist for ended);
 *     flagged and unreadable refuse.
 *   - Virtual bundle rule with live deduction off refuses. Unknown sellable refuses.
 *   - Ended status (copy of ENDED_STATUSES) is a relist proposal, never a raise patch.
 *   - Active listing raises only when sellable > live qty. Target equals sellable, never above it.
 *
 * No Deno, no URL imports, no node: imports, no network, no windowFor, no day counts.
 */

export const RAISE_ACT_TYPE = "ebay_qty_raise";
export const RAISE_UNDO_ACT_TYPE = "ebay_qty_raise_undo";
export const QTY_RAISE_SCAN_DAILY_BELL_CAP = 5;

/** Copy of the private ENDED_STATUSES in inventoryEbaySyncUtils.ts (self-test locks the copy). */
export const ENDED_STATUSES: ReadonlySet<string> = new Set(["ended", "out_of_stock", "withdrawn", "inactive"]);

/** Refusal / outcome codes locked by the plan README (phase 6 uses the same set). */
export const QTY_RAISE_REFUSAL_CODES = {
  raise_not_allowed: "Old lower confirm saw a target above cache (lower path stays lower-only).",
  already_matched: "Sellable is already at or below live/cache qty; nothing to raise.",
  act_type_disabled: "Act type ebay_qty_raise is disabled in brain_settings.",
  kill_switch_off: "brain_settings acts_enabled is not true.",
  daily_cap_unconfigured: "daily_caps.ebay_qty_raise is missing.",
  daily_cap_reached: "daily_caps.ebay_qty_raise reached for today.",
  settings_unavailable: "brain_settings could not be read.",
  do_not_list: "products.ebay_do_not_list is true.",
  do_not_list_unknown: "products.ebay_do_not_list is not exactly false.",
  do_not_list_lookup_failed: "Do-not-list lookup errored; empty-on-error is not clearance.",
  policy_blocked: "checkBrainPolicy blocked this SKU.",
  site_backorder_refused: "Site-only backorder guard refused (flagged or unreadable).",
  live_deduction_off: "Virtual bundle rule present and live deduction is off.",
  sellable_unknown: "Sellable qty could not be read.",
  ended_relist_proposal: "Listing status is ended; relist proposal only, never a raise patch.",
  live_patch_disabled: "EBAY_ENABLE_LIVE_QUANTITY_PATCH is not the string true.",
  live_qty_changed: "Live qty no longer matches the expected value.",
  live_qty_unreadable: "Live qty could not be read.",
  decision_log_failed: "Decision write failed; no patch.",
} as const;

export type QtyRaiseCode = keyof typeof QTY_RAISE_REFUSAL_CODES;

export type BackorderAction = "relist" | "qty_set" | "end";
export type BackorderFlag = "flagged" | "clear" | "unreadable";

/** Shape-compatible subset of SiteBackorderDecision from siteBackorderGuard.ts. */
export interface BackorderDecisionInput {
  allowed: boolean;
  flag: BackorderFlag;
  reason?: string;
}

export interface QtyRaiseInput {
  listingStatus: string | null | undefined;
  liveQty: unknown;
  sellableQty: unknown;
  ebayDoNotList: unknown;
  doNotListLookupFailed?: boolean;
  /** Action the guard was called with (qty_set for raise, relist for ended). */
  backorderAction: BackorderAction | null | undefined;
  backorderDecision: BackorderDecisionInput | null | undefined;
  hasVirtualBundleRule?: boolean;
  liveDeductionEnabled?: boolean | null;
}

export type QtyRaiseOutcome =
  | { outcome: "raise"; code: null; actType: typeof RAISE_ACT_TYPE; beforeQty: number; targetQty: number }
  | { outcome: "relist_proposal"; code: "ended_relist_proposal"; status: string; targetQty: number }
  | { outcome: "refuse"; code: QtyRaiseCode; detail: string };

function toQty(v: unknown): number | null {
  if (v === null || v === undefined || v === "" || typeof v === "boolean") return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.floor(n);
}

export function normalizeStatus(s: unknown): string {
  return typeof s === "string" ? s.trim().toLowerCase() : "";
}

export function isEndedStatus(s: unknown): boolean {
  return ENDED_STATUSES.has(normalizeStatus(s));
}

/** Which action the backorder guard must be called with for this listing status. */
export function expectedBackorderAction(status: unknown): BackorderAction {
  return isEndedStatus(status) ? "relist" : "qty_set";
}

function refuse(code: QtyRaiseCode, detail: string): QtyRaiseOutcome {
  return { outcome: "refuse", code, detail };
}

/** Do-not-list gate: only exactly false clears. */
export function checkDoNotList(flag: unknown, lookupFailed?: boolean): QtyRaiseOutcome | null {
  if (lookupFailed) return refuse("do_not_list_lookup_failed", "lookup_error");
  if (flag === true) return refuse("do_not_list", "ebay_do_not_list_true");
  if (flag !== false) return refuse("do_not_list_unknown", "ebay_do_not_list_not_false");
  return null;
}

/** Pure raise / relist decision. Never returns a target above sellable. */
export function decideQtyRaise(input: QtyRaiseInput): QtyRaiseOutcome {
  const dnl = checkDoNotList(input.ebayDoNotList, input.doNotListLookupFailed);
  if (dnl) return dnl;

  const status = normalizeStatus(input.listingStatus);
  const wantAction = expectedBackorderAction(status);
  const bo = input.backorderDecision;
  if (!bo) return refuse("site_backorder_refused", "guard_decision_missing");
  if (input.backorderAction !== wantAction) return refuse("site_backorder_refused", "guard_action_mismatch");
  if (bo.flag === "flagged") return refuse("site_backorder_refused", bo.reason || "flagged");
  if (bo.flag !== "clear") return refuse("site_backorder_refused", bo.reason || "unreadable");
  if (bo.allowed !== true) return refuse("site_backorder_refused", bo.reason || "not_allowed");

  if (input.hasVirtualBundleRule && input.liveDeductionEnabled !== true) {
    return refuse("live_deduction_off", "virtual_bundle_live_deduction_off");
  }

  const sellable = toQty(input.sellableQty);
  if (sellable === null) return refuse("sellable_unknown", "sellable_unreadable");

  if (isEndedStatus(status)) {
    if (sellable <= 0) return refuse("already_matched", "no_sellable_to_relist");
    return { outcome: "relist_proposal", code: "ended_relist_proposal", status, targetQty: sellable };
  }

  const live = toQty(input.liveQty);
  if (live === null) return refuse("live_qty_unreadable", "live_qty_unreadable");
  if (sellable <= live) return refuse("already_matched", "sellable_not_above_live");

  const target = Math.min(sellable, sellable);
  return { outcome: "raise", code: null, actType: RAISE_ACT_TYPE, beforeQty: live, targetQty: target };
}
