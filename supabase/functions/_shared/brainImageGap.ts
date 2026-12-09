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
