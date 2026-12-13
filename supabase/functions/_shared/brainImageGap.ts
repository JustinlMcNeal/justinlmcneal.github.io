// KK Brain listing acts — image-gap proposal module (brain/14-listing-acts phase 6).
// Pure: no Deno, no URL imports, no node: imports, no eBay client, no image API.
// Reads only DB image columns named in the plan 14 phase 1 findings and returns a
// PROPOSE-ONLY gap. Never returns a URL to upload or send. Image gaps have no Apply.

/** Real products image columns (phase 1 findings). */
export interface GapProductRow {
  code?: string | null;
  ebay_sku?: string | null;
  catalog_image_url?: string | null;
  catalog_hover_url?: string | null;
  primary_image_url?: string | null;
}

/** Real product_variants image column (phase 1 findings). */
export interface GapVariantRow {
  sku?: string | null;
  preview_image_url?: string | null;
}

/** Real product_gallery_images columns (phase 1 findings). */
export interface GapGalleryRow {
  variant_id?: string | null;
  url?: string | null;
  position?: number | null;
  is_active?: boolean | null;
}

export interface ImageGapInput {
  product: GapProductRow | null | undefined;
  variants?: GapVariantRow[] | null;
  /** product_gallery_images rows; null/undefined = not read. */
  gallery?: GapGalleryRow[] | null;
  /** v_ebay_listing_workspace.gallery_image_count; null/undefined = not read. */
  galleryImageCount?: number | null;
}

export type ImageGapCode =
  | "missing_catalog_image"
  | "missing_primary_image"
  | "missing_hover_image"
  | "no_active_gallery_images"
  | "variant_missing_preview";

export interface ImageGap {
  code: ImageGapCode;
  /** Column the gap was read from (never a URL). */
  column: string;
  /** Variant SKU when the gap is per-variant. */
  sku?: string;
}

export interface ImageGapProposal {
  /** Always true: image gaps are proposals only, never an act. */
  proposeOnly: true;
  /** Always false: the bell shows no Apply button for image gaps. */
  apply: false;
  sku: string | null;
  gaps: ImageGap[];
  /** Human notes, e.g. that the eBay gallery was not read. Never contains a URL. */
  notes: string[];
  reason: string;
}

export const EBAY_GALLERY_NOT_READ = "eBay gallery was not read (live images are only on eBay); gap is from KK DB columns only";
export const DB_GALLERY_UNKNOWN = "gallery unknown: product_gallery_images / gallery_image_count not read";

function has(v: unknown): boolean {
  return typeof v === "string" && v.trim().length > 0;
}

function cleanSku(v: unknown): string {
  if (typeof v !== "string") return "";
  return v.replace(/\b(?:https?:\/\/|www\.)\S+/gi, "").replace(/[\u0000-\u001f\u007f<>]/g, "").trim();
}

/** Build a propose-only image-gap proposal. Never calls eBay or an image API. Never returns URLs. */
export function buildImageGap(input: ImageGapInput): ImageGapProposal {
  const notes: string[] = [EBAY_GALLERY_NOT_READ];
  const gaps: ImageGap[] = [];
  const product = input?.product;
  if (!product || typeof product !== "object") {
    return { proposeOnly: true, apply: false, sku: null, gaps, notes, reason: "missing product row; no gap computed" };
  }
  const sku = cleanSku(product.ebay_sku) || cleanSku(product.code) || null;

  if (!has(product.catalog_image_url)) gaps.push({ code: "missing_catalog_image", column: "products.catalog_image_url" });
  if (!has(product.primary_image_url)) gaps.push({ code: "missing_primary_image", column: "products.primary_image_url" });
  if (!has(product.catalog_hover_url)) gaps.push({ code: "missing_hover_image", column: "products.catalog_hover_url" });

  for (const v of input.variants || []) {
    if (!v || typeof v !== "object") continue;
    if (!has(v.preview_image_url)) {
      const vs = cleanSku(v.sku);
      gaps.push(vs
        ? { code: "variant_missing_preview", column: "product_variants.preview_image_url", sku: vs }
        : { code: "variant_missing_preview", column: "product_variants.preview_image_url" });
    }
  }

  const galleryRead = Array.isArray(input.gallery);
  const countRead = typeof input.galleryImageCount === "number" && Number.isFinite(input.galleryImageCount);
  if (!galleryRead && !countRead) {
    notes.push(DB_GALLERY_UNKNOWN);
  } else {
    const activeRows = galleryRead
      ? (input.gallery as GapGalleryRow[]).filter((g) => g && g.is_active !== false && has(g.url)).length
      : 0;
    const count = countRead ? Math.max(activeRows, input.galleryImageCount as number) : activeRows;
    if (count <= 0) {
      gaps.push({
        code: "no_active_gallery_images",
        column: galleryRead ? "product_gallery_images.url" : "v_ebay_listing_workspace.gallery_image_count",
      });
    }
  }

  const reason = gaps.length
    ? "propose only: " + gaps.length + " image gap(s) from KK DB columns; images are parked until the creative decision"
    : "no image gap in KK DB columns";
  return { proposeOnly: true, apply: false, sku, gaps, notes, reason };
}

// ---------------------------------------------------------------------------
// brain/29-image-pipeline phase 6 — gap detector from a v_brain_image_gaps row.
// Input is one row of the plan 29 phase 3 view (20270216_v_brain_image_gaps.sql).
// Output is a PROPOSE-ONLY gap: which confirmed view field is missing, with the
// requested shot role left null (roles are job labels on brain_image_jobs; there
// is no role column). Never returns a URL list for eBay. No network.
// ---------------------------------------------------------------------------

/** One row of public.v_brain_image_gaps (phase 3 view; confirmed columns only). */
export interface ImageGapViewRow {
  product_id?: string | null;
  missing_primary?: boolean | null;
  missing_catalog?: boolean | null;
  missing_hover?: boolean | null;
  active_variant_count?: number | string | null;
  variants_missing_preview?: number | string | null;
  missing_variant_preview?: boolean | null;
  active_gallery_count?: number | string | null;
  ebay_do_not_list?: boolean | null;
  ebay_status?: string | null;
}

/** View field that signals the gap (a column of v_brain_image_gaps, never a URL). */
export type ImageGapViewField =
  | "missing_primary"
  | "missing_catalog"
  | "missing_hover"
  | "missing_variant_preview"
  | "active_gallery_count";

export interface ImageGapViewGap {
  /** Same code family as buildImageGap. */
  code: ImageGapCode;
  /** v_brain_image_gaps column the gap was read from. */
  field: ImageGapViewField;
  /** Requested shot role: always null here; Justin or a later phase picks it. */
  requested_role: null;
  /** Active variants missing a preview (only for variant_missing_preview). */
  count?: number;
}

export interface ImageGapViewProposal {
  /** Always true: a gap is a proposal, never an act. */
  proposeOnly: true;
  /** Always false: no Apply from the gap detector. */
  apply: false;
  product_id: string | null;
  gaps: ImageGapViewGap[];
  /** Requested role for the proposal: always null. */
  requested_role: null;
  /** Pass-through of the view value (may be null). */
  ebay_do_not_list: boolean | null;
  /** True only when ebay_do_not_list === false. Null / missing / true = not eligible (fail closed). */
  ebay_eligible: boolean;
  ebay_status: string | null;
  /** Human notes (unknown fields, do-not-list). Never contains a URL. */
  notes: string[];
  reason: string;
}

export const VIEW_DO_NOT_LIST_BLOCKED = "ebay_do_not_list is true: never propose this SKU for eBay";
export const VIEW_DO_NOT_LIST_UNKNOWN = "ebay_do_not_list is not false (null or unread): not eligible for eBay (fail closed)";

function cleanId(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.replace(/\b(?:https?:\/\/|www\.)\S+/gi, "").replace(/[\u0000-\u001f\u007f<>]/g, "").trim();
  return s.length ? s : null;
}

function toCount(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && /^\s*-?\d+\s*$/.test(v)) return Number(v.trim());
  return null;
}

/**
 * Build a propose-only gap from one v_brain_image_gaps row.
 * Reads only the phase 3 view columns. Never calls eBay or an image API. Never returns URLs.
 */
export function buildImageGapFromViewRow(row: ImageGapViewRow | null | undefined): ImageGapViewProposal {
  const notes: string[] = [];
  const gaps: ImageGapViewGap[] = [];
  if (!row || typeof row !== "object") {
    return {
      proposeOnly: true, apply: false, product_id: null, gaps, requested_role: null,
      ebay_do_not_list: null, ebay_eligible: false, ebay_status: null,
      notes: [VIEW_DO_NOT_LIST_UNKNOWN], reason: "missing gap-view row; no gap computed",
    };
  }

  const flag = (field: "missing_primary" | "missing_catalog" | "missing_hover", code: ImageGapCode) => {
    const v = row[field];
    if (v === true) gaps.push({ code, field, requested_role: null });
    else if (v !== false) notes.push(field + " unknown (not a boolean)");
  };
  flag("missing_catalog", "missing_catalog_image");
  flag("missing_primary", "missing_primary_image");
  flag("missing_hover", "missing_hover_image");

  const missingPreview = toCount(row.variants_missing_preview);
  if (row.missing_variant_preview === true || (missingPreview !== null && missingPreview > 0)) {
    const g: ImageGapViewGap = { code: "variant_missing_preview", field: "missing_variant_preview", requested_role: null };
    if (missingPreview !== null && missingPreview > 0) g.count = missingPreview;
    gaps.push(g);
  } else if (row.missing_variant_preview !== false && missingPreview === null) {
    notes.push("missing_variant_preview unknown (not a boolean)");
  }

  const galleryCount = toCount(row.active_gallery_count);
  if (galleryCount === null) notes.push("active_gallery_count unknown (not a number)");
  else if (galleryCount <= 0) gaps.push({ code: "no_active_gallery_images", field: "active_gallery_count", requested_role: null });

  const dnl = row.ebay_do_not_list;
  const ebay_do_not_list = dnl === true ? true : dnl === false ? false : null;
  const ebay_eligible = dnl === false;
  if (dnl === true) notes.push(VIEW_DO_NOT_LIST_BLOCKED);
  else if (!ebay_eligible) notes.push(VIEW_DO_NOT_LIST_UNKNOWN);

  const ebay_status = cleanId(row.ebay_status);
  const reason = gaps.length
    ? "propose only: " + gaps.length + " image gap(s) from v_brain_image_gaps; requested role left null"
      + (ebay_eligible ? "" : "; not eligible for eBay")
    : "no image gap in v_brain_image_gaps";
  return {
    proposeOnly: true, apply: false, product_id: cleanId(row.product_id), gaps, requested_role: null,
    ebay_do_not_list, ebay_eligible, ebay_status, notes, reason,
  };
}
