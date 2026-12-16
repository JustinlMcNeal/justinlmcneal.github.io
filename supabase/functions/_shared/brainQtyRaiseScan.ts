// KK Brain restock raise acts — Pulse raise scan planner (brain/30-restock-raise-acts phase 9).
// Pure: no Deno, no URL imports, no node: imports, no DB client, no eBay, no carrier.
// brain-ebay-pulse mode "qty_raise_scan" feeds it rows it already read and does the writes
// itself (policy check -> do-not-list check -> decision via brainLog -> bell). Selection,
// ranking (sold_30d), per-day dedupe, and the daily bell cap live here so Node can self-test them.
// Every bell is propose only. raise_confirm in brain-safe-act recomputes everything at confirm.

import { checkDoNotList, isEndedStatus, QTY_RAISE_SCAN_DAILY_BELL_CAP, RAISE_ACT_TYPE } from "./brainQtyRaise.ts";
import {
  buildParcelReceiveGapPayload,
  PARCEL_NOT_RECEIVED_LEVER,
  PARCEL_NOT_RECEIVED_THEME,
  PARCEL_RECEIVE_GAP_DAYS,
  type ParcelReceiveGap,
} from "./brainParcelReceiveGap.ts";

export const QTY_RAISE_SCAN_MODE = "qty_raise_scan";
export const QTY_RAISE_THEME = "qty_raise";
/** THEME_LEVERS.qty_raise (phase 6 owns THEME_LEVERS; this is only the value it maps to). */
export const QTY_RAISE_LEVER = "qty";
export const QTY_RAISE_SCAN_ACTOR = "qty_raise_scan";
export const QTY_RAISE_VIEW = "v_brain_qty_raise_candidates";
/** Columns read from v_brain_qty_raise_candidates (20270217_v_brain_qty_raise_candidates.sql). */
export const QTY_RAISE_VIEW_COLS =
  "variant_id, product_id, product_label, internal_sku, sellable_qty, ebay_qty, raise_gap, ebay_sku, ebay_listing_status, is_variation_child, ebay_do_not_list, site_only_backorder, sold_30d";

export interface QtyRaiseViewRow {
  variant_id?: string | null;
  product_id?: string | null;
  product_label?: string | null;
  internal_sku?: string | null;
  sellable_qty?: number | string | null;
  ebay_qty?: number | string | null;
  raise_gap?: number | string | null;
  ebay_sku?: string | null;
  ebay_listing_status?: string | null;
  is_variation_child?: boolean | null;
  ebay_do_not_list?: boolean | null;
  site_only_backorder?: boolean | null;
  sold_30d?: number | string | null;
}

export interface QtyRaiseCandidate {
  variant_id: string;
  product_id: string;
  sku: string;
  label: string;
  ebay_qty: number;
  sellable_qty: number;
  raise_gap: number;
  sold_30d: number;
  is_variation_child: boolean;
}

function num(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v);
  return null;
}

function qty(v: unknown): number | null {
  const n = num(v);
  if (n === null || n < 0) return null;
  return Math.floor(n);
}

function clean(v: unknown): string {
  if (typeof v !== "string") return "";
  return v.replace(/\b(?:https?:\/\/|www\.)\S+/gi, "").replace(/[\u0000-\u001f\u007f<>]/g, "").trim();
}

/** Idempotent bell / decision key: one per variant per ET day. */
export function qtyRaiseScanDedupeKey(variantId: string, etDate: string): string {
  return QTY_RAISE_THEME + ":" + clean(variantId) + ":" + clean(String(etDate));
}

/** Same issue key brain-safe-act raise_preview uses, so scan and preview proposals line up. */
export function qtyRaiseIssueKey(variantId: string): string {
  return "qty-raise-" + clean(variantId);
}

/** Slots left today. Unknown / bad count fails closed (0). Never above the named cap. */
export function remainingQtyRaiseSlots(existingToday: unknown, cap: number = QTY_RAISE_SCAN_DAILY_BELL_CAP): number {
  const n = num(existingToday);
  if (n === null || n < 0) return 0;
  const c = typeof cap === "number" && Number.isFinite(cap) ? Math.min(cap, QTY_RAISE_SCAN_DAILY_BELL_CAP) : QTY_RAISE_SCAN_DAILY_BELL_CAP;
  return Math.max(0, Math.floor(c) - Math.floor(n));
}

/**
 * Do-not-list clearance from the edge function's own products lookup.
 * True ONLY with no error and products.ebay_do_not_list === false (checkDoNotList from brainQtyRaise).
 * Never derive clearance from an empty-on-error do-not-list id set.
 */
export function qtyRaiseDoNotListCleared(lookup: { data?: { ebay_do_not_list?: unknown } | null; error?: unknown } | null | undefined): boolean {
  if (!lookup || lookup.error) return false;
  const d = lookup.data;
  if (!d || typeof d !== "object") return false;
  return checkDoNotList(d.ebay_do_not_list, false) === null;
}

/**
 * View rows -> ranked candidates. Fail closed per row: only ebay_do_not_list === false,
 * site_only_backorder not true, not an ended status, both qtys readable, sellable > eBay qty.
 * One row per variant (first seen). Rank: sold_30d desc, raise_gap desc, sku asc.
 */
export function rankQtyRaiseCandidates(rows: QtyRaiseViewRow[] | null | undefined): QtyRaiseCandidate[] {
  const out: QtyRaiseCandidate[] = [];
  const seen = new Set<string>();
  for (const r of rows || []) {
    if (!r || typeof r !== "object") continue;
    const vid = clean(r.variant_id);
    const pid = clean(r.product_id);
    if (!vid || !pid || seen.has(vid)) continue;
    if (r.ebay_do_not_list !== false) continue;
    if (r.site_only_backorder === true) continue;
    if (isEndedStatus(r.ebay_listing_status)) continue;
    const live = qty(r.ebay_qty);
    const sellable = qty(r.sellable_qty);
    if (live === null || sellable === null || sellable <= live) continue;
    const sku = clean(r.ebay_sku) || clean(r.internal_sku);
    if (!sku) continue;
    seen.add(vid);
    out.push({
      variant_id: vid,
      product_id: pid,
      sku,
      label: clean(r.product_label) || sku,
      ebay_qty: live,
      sellable_qty: sellable,
      raise_gap: sellable - live,
      sold_30d: qty(r.sold_30d) ?? 0,
      is_variation_child: r.is_variation_child === true,
    });
  }
  out.sort((a, b) => {
    if (a.sold_30d !== b.sold_30d) return b.sold_30d - a.sold_30d;
    if (a.raise_gap !== b.raise_gap) return b.raise_gap - a.raise_gap;
    return a.sku < b.sku ? -1 : a.sku > b.sku ? 1 : 0;
  });
  return out;
}

/** Drop candidates already belled today (idempotent re-run). Order kept. */
export function filterNewQtyRaise(cands: QtyRaiseCandidate[], existingKeys: Iterable<string>, etDate: string): QtyRaiseCandidate[] {
  const have = new Set(existingKeys);
  return (cands || []).filter((c) => !have.has(qtyRaiseScanDedupeKey(c.variant_id, etDate)));
}

export interface ScanDecisionRow {
  actor: string;
  lever: string;
  usage_class: "light";
  status: "proposed";
  sku: string | null;
  platform: "ebay";
  dedupe_key: string;
  issue_key: string;
  proposal: string;
  rationale: string;
  metrics_before: Record<string, unknown>;
}

export interface ScanBellRow {
  dedupe_key: string;
  theme: string;
  severity: "action" | "info";
  sku: string | null;
  title: string;
  detail: string;
  propose: string;
  created_for_date: string;
  payload: Record<string, unknown>;
}

/** Decision (proposed, lever qty) + qty_raise bell (propose only; raise_confirm recomputes). */
export function buildQtyRaiseScanRows(c: QtyRaiseCandidate, etDate: string): { decision: ScanDecisionRow; bell: ScanBellRow } {
  const key = qtyRaiseScanDedupeKey(c.variant_id, etDate);
  const title = "Raise eBay qty " + c.sku + ": " + c.ebay_qty + " -> " + c.sellable_qty;
  const detail = "Admin sellable is " + c.sellable_qty + "; eBay shows " + c.ebay_qty + ". Sold 30d " + c.sold_30d + ". One listing, one variant.";
  const propose = "Propose only: open the raise page to raise " + c.sku + " from " + c.ebay_qty + " to " + c.sellable_qty +
    " (never above sellable). Confirm re-checks everything; Undo restores " + c.ebay_qty + ".";
  return {
    decision: {
      actor: QTY_RAISE_SCAN_ACTOR,
      lever: QTY_RAISE_LEVER,
      usage_class: "light",
      status: "proposed",
      sku: c.sku,
      platform: "ebay",
      dedupe_key: key,
      issue_key: qtyRaiseIssueKey(c.variant_id),
      proposal: propose,
      rationale: detail,
      metrics_before: { ebay_qty: c.ebay_qty, sellable_qty: c.sellable_qty, sold_30d: c.sold_30d },
    },
    bell: {
      dedupe_key: key,
      theme: QTY_RAISE_THEME,
      severity: "action",
      sku: c.sku,
      title,
      detail,
      propose,
      created_for_date: etDate,
      payload: {
        kind: "qty_raise",
        item_id: qtyRaiseIssueKey(c.variant_id),
        act_type: RAISE_ACT_TYPE,
        propose_only: true,
        apply: false,
        can_confirm: true,
        product_id: c.product_id,
        variant_id: c.variant_id,
        sku: c.sku,
        before_qty: c.ebay_qty,
        after_qty: c.sellable_qty,
        sold_30d: c.sold_30d,
        is_variation_child: c.is_variation_child,
        source: QTY_RAISE_SCAN_MODE,
      },
    },
  };
}

/** Decision (proposed, lever restock_parcel) + parcel_not_received bell (propose only, no Confirm). */
export function buildParcelGapScanRows(gap: ParcelReceiveGap, etDate: string): { decision: ScanDecisionRow; bell: ScanBellRow } {
  const p = buildParcelReceiveGapPayload(gap, etDate, PARCEL_RECEIVE_GAP_DAYS);
  return {
    decision: {
      actor: QTY_RAISE_SCAN_ACTOR,
      lever: PARCEL_NOT_RECEIVED_LEVER,
      usage_class: "light",
      status: "proposed",
      sku: null,
      platform: "ebay",
      dedupe_key: p.dedupe_key,
      issue_key: p.issue_key,
      proposal: p.body,
      rationale: p.title,
      metrics_before: { parcel_import_id: gap.parcel_import_id, rule: gap.rule, days_waiting: gap.days_waiting },
    },
    bell: {
      dedupe_key: p.dedupe_key,
      theme: PARCEL_NOT_RECEIVED_THEME,
      severity: "info",
      sku: null,
      title: p.title,
      detail: p.body,
      propose: p.body,
      created_for_date: etDate,
      payload: {
        item_id: p.issue_key,
        propose_only: true,
        apply: false,
        can_confirm: false,
        lever: p.lever,
        ...p.data,
        source: QTY_RAISE_SCAN_MODE,
        // brain/63 phase 3: Activity shows Receive (deep link to Parcel Import) + Deny (14-day snooze). No Approve, no order.
        choice_kind: "parcel_receive",
        snooze_key: "parcel|" + String(gap.parcel_import_id).toLowerCase(),
        url: "/pages/admin/parcel-import.html?parcel_import_id=" + encodeURIComponent(String(gap.parcel_import_id)),
      },
    },
  };
}

/** Postgres / PostgREST "relation missing" (plan 31 view not applied yet) vs any other read error. */
export function isRelationMissingError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { code?: unknown; message?: unknown };
  const code = typeof e.code === "string" ? e.code : "";
  if (code === "42P01" || code === "PGRST205") return true;
  const msg = typeof e.message === "string" ? e.message : "";
  return /does not exist|could not find the table/i.test(msg);
}
