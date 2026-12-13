// KK Brain image pipeline — Pulse gap scan planner (brain/29-image-pipeline phase 7).
// Pure: no Deno, no URL imports, no node: imports, no DB client, no eBay, no image API.
// brain-ebay-pulse mode "image_gap_scan" feeds it rows it already read and does the
// writes itself (policy check -> do-not-list check -> decision -> bell).
// Selection / ranking / dedupe / daily cap live here so Node can self-test them.

import { buildImageGapFromViewRow, type ImageGapViewGap, type ImageGapViewRow } from "./brainImageGap.ts";

export const IMAGE_GAP_SCAN_MODE = "image_gap_scan";
export const IMAGE_DRAFT_THEME = "image_draft";
export const IMAGE_LEVER = "image";
export const IMAGE_GAP_ACTOR = "image_gap_scan";
/** At most this many image_draft bells per ET day (counts bells already stored today). */
export const IMAGE_DRAFT_DAILY_CAP = 3;
/** Columns read from v_brain_image_gaps (20270216_v_brain_image_gaps.sql). */
export const IMAGE_GAP_VIEW_COLS =
  "product_id, missing_primary, missing_catalog, missing_hover, active_variant_count, variants_missing_preview, missing_variant_preview, active_gallery_count, ebay_do_not_list, ebay_status";

export interface ScanProductRow {
  id?: string | null;
  code?: string | null;
  ebay_sku?: string | null;
}

/** v_brain_sku_scores_heat subset. */
export interface ScanHeatRow {
  sku?: string | null;
  product_id?: string | null;
  ebay_score?: number | string | null;
  overall_score?: number | string | null;
}

/** v_ebay_listing_workspace subset. */
export interface ScanWorkspaceRow {
  product_id?: string | null;
  sold_qty_30d?: number | string | null;
}

export interface ImageGapCandidate {
  product_id: string;
  sku: string;
  gaps: ImageGapViewGap[];
  /** ebay_score, else overall_score, else null (unscored ranks last). */
  score: number | null;
  score_source: "ebay_score" | "overall_score" | null;
  sold_qty_30d: number;
}

function num(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v);
  return null;
}

function clean(v: unknown): string {
  if (typeof v !== "string") return "";
  return v.replace(/\b(?:https?:\/\/|www\.)\S+/gi, "").replace(/[\u0000-\u001f\u007f<>:]/g, "").trim();
}

/** SKU for a product: ebay_sku, else products.code. Empty -> null (no bell without a SKU). */
export function skuForProduct(p: ScanProductRow | null | undefined): string | null {
  if (!p) return null;
  return clean(p.ebay_sku) || clean(p.code) || null;
}

/** Idempotent bell / decision key: one per SKU per ET day. */
export function imageDraftDedupeKey(sku: string, etDate: string): string {
  return IMAGE_DRAFT_THEME + ":" + clean(sku) + ":" + String(etDate);
}

export function imageDraftIssueKey(sku: string): string {
  return IMAGE_DRAFT_THEME + ":" + clean(sku);
}

/** Slots left today. Unknown / bad count fails closed (0). */
export function remainingImageDraftSlots(existingToday: unknown, cap: number = IMAGE_DRAFT_DAILY_CAP): number {
  const n = num(existingToday);
  if (n === null || n < 0) return 0;
  return Math.max(0, Math.min(cap, IMAGE_DRAFT_DAILY_CAP) - Math.floor(n));
}

/**
 * Do-not-list clearance from the edge function's own products lookup.
 * True ONLY when there is no error and products.ebay_do_not_list === false.
 * null / undefined / true / missing row / lookup error => refuse.
 * Never derive clearance from an "empty on error" do-not-list id set.
 */
export function doNotListCleared(lookup: { data?: { ebay_do_not_list?: unknown } | null; error?: unknown } | null | undefined): boolean {
  if (!lookup || lookup.error) return false;
  const d = lookup.data;
  if (!d || typeof d !== "object") return false;
  return d.ebay_do_not_list === false;
}

/**
 * Gap rows -> ranked candidates. Only rows with at least one gap and a resolvable SKU.
 * Rank: score desc (ebay_score, else overall_score; null last), then sold_qty_30d desc, then sku asc.
 */
export function rankImageGapCandidates(input: {
  gapRows: ImageGapViewRow[] | null | undefined;
  products: ScanProductRow[] | null | undefined;
  heat?: ScanHeatRow[] | null;
  workspace?: ScanWorkspaceRow[] | null;
}): ImageGapCandidate[] {
  const prodById = new Map<string, ScanProductRow>();
  for (const p of input.products || []) if (p && typeof p.id === "string") prodById.set(p.id, p);
  const heatByPid = new Map<string, ScanHeatRow>();
  const heatBySku = new Map<string, ScanHeatRow>();
  for (const h of input.heat || []) {
    if (!h) continue;
    if (typeof h.product_id === "string" && h.product_id) heatByPid.set(h.product_id, h);
    const s = clean(h.sku);
    if (s) heatBySku.set(s, h);
  }
  const soldByPid = new Map<string, number>();
  for (const w of input.workspace || []) {
    if (!w || typeof w.product_id !== "string") continue;
    soldByPid.set(w.product_id, num(w.sold_qty_30d) ?? 0);
  }

  const out: ImageGapCandidate[] = [];
  const seen = new Set<string>();
  for (const row of input.gapRows || []) {
    const gap = buildImageGapFromViewRow(row);
    if (!gap.product_id || gap.gaps.length === 0) continue;
    const sku = skuForProduct(prodById.get(gap.product_id));
    if (!sku || seen.has(sku)) continue;
    seen.add(sku);
    const h = heatBySku.get(sku) || heatByPid.get(gap.product_id) || null;
    const eb = h ? num(h.ebay_score) : null;
    const ov = h ? num(h.overall_score) : null;
    out.push({
      product_id: gap.product_id,
      sku,
      gaps: gap.gaps,
      score: eb !== null ? eb : ov,
      score_source: eb !== null ? "ebay_score" : ov !== null ? "overall_score" : null,
      sold_qty_30d: soldByPid.get(gap.product_id) ?? 0,
    });
  }
  out.sort((a, b) => {
    if (a.score !== b.score) {
      if (a.score === null) return 1;
      if (b.score === null) return -1;
      return b.score - a.score;
    }
    if (a.sold_qty_30d !== b.sold_qty_30d) return b.sold_qty_30d - a.sold_qty_30d;
    return a.sku < b.sku ? -1 : a.sku > b.sku ? 1 : 0;
  });
  return out;
}

/** Drop candidates already belled today (idempotent re-run). Order kept. */
export function filterNewCandidates(cands: ImageGapCandidate[], existingKeys: Iterable<string>, etDate: string): ImageGapCandidate[] {
  const have = new Set(existingKeys);
  return (cands || []).filter((c) => !have.has(imageDraftDedupeKey(c.sku, etDate)));
}

export interface ImageDraftDecisionRow {
  actor: string;
  lever: string;
  usage_class: "light";
  status: "proposed";
  sku: string;
  platform: "ebay";
  dedupe_key: string;
  issue_key: string;
  proposal: string;
  rationale: string;
  metrics_before: Record<string, unknown>;
}

export interface ImageDraftBellRow {
  dedupe_key: string;
  theme: string;
  severity: "info";
  sku: string;
  title: string;
  detail: string;
  propose: string;
  created_for_date: string;
  payload: Record<string, unknown>;
}

const GAP_LABEL: Record<string, string> = {
  missing_catalog_image: "catalog image",
  missing_primary_image: "primary image",
  missing_hover_image: "hover image",
  no_active_gallery_images: "gallery images",
  variant_missing_preview: "variant previews",
};

/** Decision (proposed, lever image) + bell (theme image_draft, propose only). No URLs. */
export function buildImageDraftRows(c: ImageGapCandidate, etDate: string): { decision: ImageDraftDecisionRow; bell: ImageDraftBellRow } {
  const key = imageDraftDedupeKey(c.sku, etDate);
  const labels = c.gaps.map((g) => GAP_LABEL[g.code] || g.code);
  const title = "Image gap: " + c.sku;
  const detail = "Missing " + labels.join(", ") + " (from v_brain_image_gaps). Score " +
    (c.score === null ? "n/a" : String(c.score) + " (" + c.score_source + ")") + ", sold 30d " + c.sold_qty_30d + ".";
  const propose = "Propose only: draft the missing shots for " + c.sku + " (role left for Justin). Nothing is uploaded to eBay.";
  return {
    decision: {
      actor: IMAGE_GAP_ACTOR,
      lever: IMAGE_LEVER,
      usage_class: "light",
      status: "proposed",
      sku: c.sku,
      platform: "ebay",
      dedupe_key: key,
      issue_key: imageDraftIssueKey(c.sku),
      proposal: propose,
      rationale: detail,
      metrics_before: { gaps: c.gaps, score: c.score, score_source: c.score_source, sold_qty_30d: c.sold_qty_30d },
    },
    bell: {
      dedupe_key: key,
      theme: IMAGE_DRAFT_THEME,
      severity: "info",
      sku: c.sku,
      title,
      detail,
      propose,
      created_for_date: etDate,
      payload: {
        item_id: imageDraftIssueKey(c.sku),
        propose_only: true,
        apply: false,
        product_id: c.product_id,
        gaps: c.gaps,
        requested_role: null,
        score: c.score,
        score_source: c.score_source,
        sold_qty_30d: c.sold_qty_30d,
      },
    },
  };
}
