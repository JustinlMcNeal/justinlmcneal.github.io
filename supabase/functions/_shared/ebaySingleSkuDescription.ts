// Single-SKU description routing (2026-12-23).
// eBay caps inventory item product.description at 1-4000 chars (error 25718), but offer.listingDescription
// allows up to 500k and is what buyers see on a single-SKU listing when set. Long or Karry Kraze themed
// HTML therefore goes to the offer, and product.description gets a short plain-text summary.
// Pure: no Deno, no node:, no network.

export const EBAY_PRODUCT_DESCRIPTION_MAX = 4000;
export const KK_THEME_MARKER = 'data-kk-theme="v1"';

export function isThemedDescription(v: unknown): boolean {
  return typeof v === "string" && v.includes(KK_THEME_MARKER);
}

/** True when the description must live on offer.listingDescription instead of product.description. */
export function needsOfferListingDescription(v: unknown): boolean {
  if (typeof v !== "string") return false;
  return v.length > EBAY_PRODUCT_DESCRIPTION_MAX || isThemedDescription(v);
}

function decodeBasicEntities(s: string): string {
  return s
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&mdash;/gi, "-")
    .replace(/&ndash;/gi, "-");
}

/**
 * Plain-text summary for product.description: tags stripped (never leaves a partial tag), whitespace
 * collapsed, never empty, and at most `max` chars cut at a word boundary.
 */
export function plainDescriptionSummary(
  html: unknown,
  fallback?: unknown,
  max: number = EBAY_PRODUCT_DESCRIPTION_MAX,
): string {
  const src = typeof html === "string" ? html : "";
  let text = src
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<\s*(script|style)\b[\s\S]*?<\s*\/\s*\1\s*>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/<[^>]*$/g, " ");
  text = decodeBasicEntities(text).replace(/\s+/g, " ").trim();
  if (!text) {
    const fb = typeof fallback === "string" ? fallback.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim() : "";
    text = fb || "See item description.";
  }
  if (text.length > max) {
    let cut = text.slice(0, max);
    const sp = cut.lastIndexOf(" ");
    if (sp > Math.floor(max * 0.6)) cut = cut.slice(0, sp);
    text = cut.trim();
  }
  return text || "See item description.";
}
