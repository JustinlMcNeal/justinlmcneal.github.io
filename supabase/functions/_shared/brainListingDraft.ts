import { wrapLegacyDescriptionInTheme } from "./ebayDescriptionTheme.ts";
// KK Brain listing acts — text draft module (brain/14-listing-acts phase 5).
// Pure: no Deno, no URL imports, no node: imports, no model call, no eBay client.
// Builds ONE template draft (title OR description OR aspects) from DB product fields
// named in the plan 14 phase 1 findings. Justin edits the draft; nothing here writes anywhere.
// Never returns image URLs.

export type ListingLever = "ebay_title" | "ebay_description" | "ebay_aspects";

export const LISTING_LEVERS: readonly ListingLever[] = ["ebay_title", "ebay_description", "ebay_aspects"];

/** eBay title hard limit. */
export const EBAY_TITLE_MAX = 80;

/** Real columns only (phase 1 findings). products has no eBay title, description, or aspects column. */
export interface DraftProductRow {
  name?: string | null;
  code?: string | null;
  ebay_sku?: string | null;
  ebay_category_id?: string | null;
}

/** Real product_variants columns (phase 1 findings). */
export interface DraftVariantRow {
  title?: string | null;
  sku?: string | null;
  option_name?: string | null;
  option_value?: string | null;
  option_values?: unknown;
}

export interface DraftInput {
  product: DraftProductRow | null | undefined;
  lever: string;
  variants?: DraftVariantRow[] | null;
}

export interface ListingDraft {
  lever: ListingLever | null;
  /** Live eBay text is only on eBay (no DB column), so before is always null here. Confirm fills it from get_item. */
  before: string | null;
  /** Template text Justin can read and edit; null when refused. aspects = JSON of Record<string,string[]>. */
  after: string | null;
  reason: string;
}

const URL_RE = /\b(?:https?:\/\/|www\.)\S+/gi;
// Local deny wording from DO-NOT-LIST.md. Phase 4 guard is the real gate; this only stops drafting it.
const DENY_RE = /heads\s*i\s*get\s*tail|trader\s*joe/i;

export function isListingLever(v: unknown): v is ListingLever {
  return typeof v === "string" && (LISTING_LEVERS as readonly string[]).includes(v);
}

export function cleanText(s: unknown): string {
  if (typeof s !== "string") return "";
  return s.replace(URL_RE, " ").replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim();
}

/** Trim to max chars on a word boundary when possible. */
export function trimToWords(s: string, max: number): string {
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  const sp = cut.lastIndexOf(" ");
  return (sp >= Math.floor(max * 0.6) ? cut.slice(0, sp) : cut).replace(/[\s,;:\-|/]+$/, "");
}

function optionPairs(v: DraftVariantRow): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  const ov = v.option_values;
  if (ov && typeof ov === "object" && !Array.isArray(ov)) {
    for (const [k, val] of Object.entries(ov as Record<string, unknown>)) {
      const name = cleanText(k);
      const value = cleanText(typeof val === "number" ? String(val) : val);
      if (name && value) out.push([name, value]);
    }
  }
  if (out.length === 0) {
    const name = cleanText(v.option_name);
    const value = cleanText(v.option_value);
    if (name && value) out.push([name, value]);
  }
  return out;
}

/** Option name -> unique values, from variant rows. */
export function collectAspects(variants: DraftVariantRow[] | null | undefined): Record<string, string[]> {
  const map: Record<string, string[]> = {};
  for (const v of variants || []) {
    if (!v) continue;
    for (const [name, value] of optionPairs(v)) {
      const key = name.charAt(0).toUpperCase() + name.slice(1);
      const list = map[key] || (map[key] = []);
      if (!list.some((x) => x.toLowerCase() === value.toLowerCase())) list.push(value);
    }
  }
  return map;
}

function refuse(lever: ListingLever | null, reason: string): ListingDraft {
  return { lever, before: null, after: null, reason };
}

export function draftTitle(product: DraftProductRow, variants?: DraftVariantRow[] | null): string {
  const base = cleanText(product.name);
  const aspects = collectAspects(variants);
  const extras: string[] = [];
  for (const vals of Object.values(aspects)) {
    if (vals.length === 1 && !base.toLowerCase().includes(vals[0].toLowerCase())) extras.push(vals[0]);
  }
  return trimToWords([base, ...extras].filter(Boolean).join(" "), EBAY_TITLE_MAX);
}

export function draftDescription(product: DraftProductRow, variants?: DraftVariantRow[] | null): string {
  const name = cleanText(product.name);
  const lines: string[] = [name];
  const aspects = collectAspects(variants);
  const keys = Object.keys(aspects);
  if (keys.length) {
    lines.push("");
    lines.push("Options:");
    for (const k of keys) lines.push("- " + k + ": " + aspects[k].join(", "));
  }
  const sku = cleanText(product.ebay_sku) || cleanText(product.code);
  if (sku) {
    lines.push("");
    lines.push("SKU: " + sku);
  }
  return lines.join("\n");
}

/**
 * Karry Kraze themed HTML description draft (2026-12-23): the plain template text above, rendered through
 * the shared theme (_shared/ebayDescriptionTheme.ts) so ebay_description drafts keep the brand design.
 * No links here (drafts stay URL-free); the store link is added by the themed listing-create path.
 */
export function draftThemedDescription(product: DraftProductRow, variants?: DraftVariantRow[] | null): string {
  return wrapLegacyDescriptionInTheme(draftDescription(product, variants), { headline: cleanText(product.name), storeUrl: null });
}

/** Build one template draft for one lever. Never calls a model or eBay. Never includes image URLs. */
export function buildListingDraft(input: DraftInput): ListingDraft {
  const lever = isListingLever(input?.lever) ? input.lever : null;
  if (!lever) return refuse(null, "lever must be one of " + LISTING_LEVERS.join(", "));
  const product = input.product;
  if (!product || typeof product !== "object") return refuse(lever, "missing product row");
  const name = cleanText(product.name);
  if (!name) return refuse(lever, "product has no name to draft from");
  if (DENY_RE.test(name)) return refuse(lever, "deny-list wording (DO-NOT-LIST.md)");

  let after: string;
  let reason: string;
  if (lever === "ebay_title") {
    after = draftTitle(product, input.variants);
    reason = "template title from products.name + single-value variant options, max " + EBAY_TITLE_MAX + " chars; live title is only on eBay";
  } else if (lever === "ebay_description") {
    after = draftThemedDescription(product, input.variants);
    reason = "template description from products.name, variant options, and SKU, in the Karry Kraze description theme; live description is only on eBay";
  } else {
    const aspects = collectAspects(input.variants);
    if (Object.keys(aspects).length === 0) return refuse(lever, "no variant options to draft aspects from");
    after = JSON.stringify(aspects);
    reason = "aspects from product_variants option names/values; live aspects are only on eBay";
  }
  after = after.replace(URL_RE, "").trim();
  if (!after) return refuse(lever, "empty draft");
  if (DENY_RE.test(after)) return refuse(lever, "deny-list wording (DO-NOT-LIST.md)");
  return { lever, before: null, after, reason };
}
