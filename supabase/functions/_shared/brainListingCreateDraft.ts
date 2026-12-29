import { renderKarryKrazeEbayDescription, KK_EBAY_STORE_URL } from "./ebayDescriptionTheme.ts";
/**
 * KK Brain listing creation pipeline -- eBay draft builder (brain/28-listing-creation-pipeline phase 6).
 * Pure module: no Deno, no URL imports, no node: imports, no I/O, no network, no eBay calls.
 * - Requires products.code and a landed cost (variant unit_cost_override_cents, else products.unit_cost USD).
 * - Price only through evaluatePriceFloor (brainPriceFloor.ts). A refused floor blocks the draft.
 * - The caller (brain-safe-act) passes the checkBrainPolicy result and a backorderBlocked boolean.
 *   This module does not import the backorder guard or the do-not-list helper.
 * - ebay_do_not_list must be exactly false. true, null, or missing refuses the eBay draft (site may stay).
 * - Bundle variants only from inventory_bundle_rules rows with rule_type = 'virtual_bundle'.
 * - Image order per INTAKE.md: primary, catalog, then active product_gallery_images. Zero images refuses.
 */

import { conservativeLandedUsd, evaluatePriceFloor, minPriceForHardFloor, orderLineCpiUsd } from "./brainPriceFloor.ts";
import type { FloorResult } from "./brainPriceFloor.ts";
import type { BrainPolicyResult } from "./brainPolicy.ts";

export const LISTING_CREATE_THEME = "listing_create";
export const LISTING_CREATE_LEVER = "relaunch";
export const LISTING_DRAFT_CHANNEL = "ebay";
export const VIRTUAL_BUNDLE_RULE_TYPE = "virtual_bundle";
export const MAX_DRAFT_IMAGES = 24;

export type DraftRefusal =
  | "missing_code"
  | "missing_landed_cost"
  | "do_not_list"
  | "policy_blocked"
  | "policy_unreadable"
  | "backorder_blocked"
  | "floor_refused"
  | "no_images";

export interface DraftProductRow {
  id?: string | null;
  code?: string | null;
  name?: string | null;
  description?: string | null;
  unit_cost?: number | string | null;
  weight_g?: number | string | null;
  ebay_do_not_list?: boolean | null;
  primary_image_url?: string | null;
  catalog_image_url?: string | null;
}

export interface DraftVariantRow {
  id?: string | null;
  unit_cost_override_cents?: number | string | null;
}

export interface DraftGalleryRow {
  url?: string | null;
  is_active?: boolean | null;
  sort_order?: number | null;
  position?: number | null;
}

/** product_section_items row (section description | sizing | care, content text). */
export interface DraftSectionRow {
  section?: string | null;
  content?: string | null;
  position?: number | null;
}

export interface DraftBundleRuleRow {
  bundle_variant_id?: string | null;
  component_variant_id?: string | null;
  component_qty?: number | string | null;
  rule_type?: string | null;
  is_active?: boolean | null;
}

export interface BuildListingDraftInput {
  product: DraftProductRow | null | undefined;
  variant?: DraftVariantRow | null;
  gallery?: DraftGalleryRow[] | null;
  bundleRules?: DraftBundleRuleRow[] | null;
  /** product_section_items rows: build the listing description when products has none. */
  sections?: DraftSectionRow[] | null;
  /** Variation listings: color values shown in the description (in order). */
  variationValues?: string[] | null;
  /** Proposed eBay price (cents preferred). */
  priceCents?: number | null;
  price?: number | null;
  adRate?: number | null;
  label?: number | null;
  /** Standard Envelope rule (brainPriceFloor LabelShipContext). */
  standardEnvelope?: boolean | null;
  envelopePaidUsd?: number | null;
  /** Plan 65: conservative landed CPI (max of product + active variant CPI) from the caller. Null refuses; undefined keeps the product/variant CPI. */
  landed?: number | null;
  bundleProfit?: number | null;
  /** checkBrainPolicy result from the caller (channel ebay). Missing refuses. */
  policy: BrainPolicyResult | null | undefined;
  /** From checkSiteBackorderGuard (action relist) in the caller. flagged or unreadable = true. */
  backorderBlocked: boolean | null | undefined;
}

export interface DraftBundleVariant {
  bundle_variant_id: string;
  component_variant_id: string | null;
  component_qty: number;
}

export interface ListingDraft {
  code: string;
  product_id: string | null;
  variant_id: string | null;
  title: string;
  description: string;
  price: number;
  landed: number;
  images: string[];
  bundle_variants: DraftBundleVariant[];
  single_sku: boolean;
}

export interface BuildListingDraftResult {
  ok: boolean;
  refused: boolean;
  refusals: DraftRefusal[];
  /** First refusal, for the decision note. */
  refusal: DraftRefusal | null;
  theme: string;
  lever: string;
  channel: string;
  floor: FloorResult | null;
  policyWarns: string[];
  draft: ListingDraft | null;
}

const isNum = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);

function toNum(v: unknown): number | null {
  if (isNum(v)) return v;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function str(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

/** Landed CPI USD: max of product default CPI and the variant override CPI. Null when cost is missing. */
export function resolveLandedCost(product: DraftProductRow | null | undefined, variant?: DraftVariantRow | null): number | null {
  if (!product) return null;
  if (variant) return conservativeLandedUsd(product, [variant]);
  return orderLineCpiUsd(product.unit_cost, null, product.weight_g) ?? conservativeLandedUsd(product, []);
}

/** INTAKE.md order: primary, catalog, then active gallery rows (sorted). De-duplicated. */
export function orderDraftImages(product: DraftProductRow | null | undefined, gallery?: DraftGalleryRow[] | null): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (u: unknown) => {
    const s = str(u);
    if (s && !seen.has(s)) { seen.add(s); out.push(s); }
  };
  add(product?.primary_image_url);
  add(product?.catalog_image_url);
  const rows = (Array.isArray(gallery) ? gallery : [])
    .map((g, i) => ({ g, i }))
    .filter(({ g }) => g && g.is_active !== false);
  const key = (g: DraftGalleryRow, i: number) => isNum(g.sort_order) ? g.sort_order : isNum(g.position) ? g.position : 1e9 + i;
  rows.sort((a, b) => key(a.g, a.i) - key(b.g, b.i) || a.i - b.i);
  for (const { g } of rows) add(g.url);
  return out.slice(0, MAX_DRAFT_IMAGES);
}

/** Bundle variants only from rule_type = 'virtual_bundle' (active). Zero rows = single SKU. */
export function selectVirtualBundleVariants(rules?: DraftBundleRuleRow[] | null): DraftBundleVariant[] {
  const out: DraftBundleVariant[] = [];
  for (const r of Array.isArray(rules) ? rules : []) {
    if (!r || r.rule_type !== VIRTUAL_BUNDLE_RULE_TYPE) continue;
    if (r.is_active === false) continue;
    const bundleId = str(r.bundle_variant_id);
    const qty = toNum(r.component_qty);
    if (!bundleId || qty == null || qty <= 0) continue;
    out.push({ bundle_variant_id: bundleId, component_variant_id: str(r.component_variant_id) || null, component_qty: Math.trunc(qty) });
  }
  return out;
}

/** Build one eBay draft payload or refuse. Never calls eBay. */
export function buildListingDraft(input: BuildListingDraftInput): BuildListingDraftResult {
  const refusals: DraftRefusal[] = [];
  const product = input?.product ?? null;
  const code = str(product?.code);
  if (!code) refusals.push("missing_code");

  const resolvedLanded = resolveLandedCost(product, input?.variant ?? null);
  const landed = input?.landed === undefined ? resolvedLanded : (isNum(input.landed) ? Math.max(resolvedLanded ?? input.landed, input.landed) : null);
  if (landed == null) refusals.push("missing_landed_cost");

  if (!product || product.ebay_do_not_list !== false) refusals.push("do_not_list");

  const policy = input?.policy;
  const policyWarns: string[] = [];
  if (!policy || typeof policy.allowed !== "boolean") refusals.push("policy_unreadable");
  else {
    if (policy.allowed !== true || (Array.isArray(policy.blocks) && policy.blocks.length > 0)) refusals.push("policy_blocked");
    for (const w of Array.isArray(policy.warns) ? policy.warns : []) if (w && w.propose) policyWarns.push(String(w.propose));
  }

  if (input?.backorderBlocked !== false) refusals.push("backorder_blocked");

  let floor: FloorResult | null = null;
  if (landed != null) {
    floor = evaluatePriceFloor({
      priceCents: isNum(input?.priceCents) ? input.priceCents : null,
      price: isNum(input?.price) ? input.price : null,
      adRate: isNum(input?.adRate) ? input.adRate : null,
      label: isNum(input?.label) ? input.label : null,
      weightG: toNum(product?.weight_g),
      standardEnvelope: input?.standardEnvelope ?? null,
      envelopePaidUsd: input?.envelopePaidUsd ?? null,
      landed,
      bundleProfit: isNum(input?.bundleProfit) ? input.bundleProfit : null,
    });
    if (floor.refused) refusals.push("floor_refused");
    else {
      const hard = minPriceForHardFloor({
        adRate: isNum(input?.adRate) ? input.adRate : 0,
        label: isNum(input?.label) ? input.label : null,
        weightG: toNum(product?.weight_g),
      standardEnvelope: input?.standardEnvelope ?? null,
      envelopePaidUsd: input?.envelopePaidUsd ?? null,
        landed,
      });
      const priceUsd = isNum(input?.priceCents) ? input.priceCents / 100 : (isNum(input?.price) ? input.price : floor.price);
      if (hard == null || priceUsd == null || priceUsd + 1e-9 < hard) refusals.push("floor_refused");
    }
  } else {
    refusals.push("floor_refused");
  }

  const images = orderDraftImages(product, input?.gallery ?? null);
  if (images.length === 0) refusals.push("no_images");

  const bundle = selectVirtualBundleVariants(input?.bundleRules ?? null);
  const refused = refusals.length > 0;
  const draft: ListingDraft | null = refused || !floor || floor.price == null || landed == null ? null : {
    code,
    product_id: str(product?.id) || null,
    variant_id: str(input?.variant?.id) || null,
    title: str(product?.name) || code,
    description: str(product?.description) || buildListingDescription(product, input?.sections ?? null, input?.variationValues ?? null),
    price: floor.price,
    landed,
    images,
    bundle_variants: bundle,
    single_sku: bundle.length === 0,
  };
  return {
    ok: !refused && draft != null,
    refused: refused || draft == null,
    refusals,
    refusal: refusals[0] ?? null,
    theme: LISTING_CREATE_THEME,
    lever: LISTING_CREATE_LEVER,
    channel: LISTING_DRAFT_CHANNEL,
    floor,
    policyWarns,
    draft,
  };
}

// ---------------------------------------------------------------------------
// Listing description (phase 14 fix, 2026-12-13): eBay refuses to publish without a description
// (errorId 25016). products has no description column, so the text is built from the admin product
// sections (product_section_items: description, sizing, care), plus condition and a shipping note.
// Only facts already on the KK product page; no brand or IP claims are added. HTML-escaped.
// 2026-12-23: rendered through the shared Karry Kraze theme (_shared/ebayDescriptionTheme.ts): header card,
// trust strip, highlights (description lines), specs grid (sizing lines), color options, care/shipping.
// ---------------------------------------------------------------------------

export const EBAY_DESCRIPTION_MAX = 24000;

function sectionLines(sections: DraftSectionRow[] | null | undefined, name: string): string[] {
  return (Array.isArray(sections) ? sections : [])
    .map((r, i) => ({ r, i }))
    .filter(({ r }) => r && str(r.section).toLowerCase() === name && str(r.content))
    .sort((a, b) => (isNum(a.r.position) ? a.r.position : 1e9 + a.i) - (isNum(b.r.position) ? b.r.position : 1e9 + b.i))
    .map(({ r }) => str(r.content));
}

function specFromLine(line: string): { label: string; value: string } {
  const m = /^([^:]{1,40}):\s*(.+)$/.exec(line);
  return m ? { label: m[1].trim(), value: m[2].trim() } : { label: "Details", value: line };
}

/** Karry Kraze themed HTML description from product sections. Always non-empty (title + condition + shipping). */
export function buildListingDescription(
  product: DraftProductRow | null | undefined,
  sections?: DraftSectionRow[] | null,
  variationValues?: string[] | null,
): string {
  const title = str(product?.name) || str(product?.code) || "Item";
  let features = sectionLines(sections, "description");
  const details = sectionLines(sections, "sizing");
  const care = sectionLines(sections, "care");
  const colors = (Array.isArray(variationValues) ? variationValues : []).map(str).filter(Boolean);
  const render = () => renderKarryKrazeEbayDescription({
    headline: title,
    highlightsTitle: "Features",
    highlights: features,
    specs: details.map(specFromLine),
    colors,
    colorsNote: "Choose your color from the menu.",
    care,
    storeUrl: KK_EBAY_STORE_URL,
  });
  let html = render();
  // Over the cap: drop trailing feature lines (never slice HTML mid-tag).
  while (html.length > EBAY_DESCRIPTION_MAX && features.length > 0) {
    features = features.slice(0, -1);
    html = render();
  }
  return html;
}

// ---------------------------------------------------------------------------
// Variation (multi-color) listings (phase 14, 2026-12-13). Same SKU convention as the admin push modal
// (js/admin/ebayListings/variantPanel.js getCheckedVariants): <code>-<first 6 A-Z0-9 of the option value>,
// group key <code>-GROUP, variesBy the option name (Color). Variants with channel qty <= 0 are left out
// (eBay group offers need qty > 0 to publish); a group needs at least two variants with stock.
// ---------------------------------------------------------------------------

export const GROUP_MIN_VARIANTS = 2;

export interface GroupVariantInput {
  id?: string | null;
  option_name?: string | null;
  option_value?: string | null;
  unit_cost_override_cents?: number | string | null;
  preview_image_url?: string | null;
  is_active?: boolean | null;
  qty?: number | null;
}

export interface GroupVariantPlanRow {
  variant_id: string;
  value: string;
  sku: string;
  qty: number;
  images: string[];
}

export interface GroupPlan {
  ok: boolean;
  refusal: "group_too_few_variants" | "group_sku_collision" | "group_option_mismatch" | null;
  group_key: string;
  aspect: string;
  included: GroupVariantPlanRow[];
  excluded: Array<{ variant_id: string; value: string; reason: string }>;
}

export function groupVariantSku(code: string, value: string): string {
  const suffix = str(value).toUpperCase().replace(/[^A-Z0-9]/g, "").substring(0, 6);
  return code + "-" + suffix;
}

export function groupKeyFor(code: string): string {
  return code + "-GROUP";
}

/** The active variant with the highest landed cost (the floor is checked against the worst case). */
export function pickFloorVariant(product: DraftProductRow | null | undefined, variants: GroupVariantInput[] | null | undefined): GroupVariantInput | null {
  let best: GroupVariantInput | null = null;
  let bestCost = -1;
  for (const v of Array.isArray(variants) ? variants : []) {
    if (!v || v.is_active === false) continue;
    const c = resolveLandedCost(product, v as DraftVariantRow);
    const cost = c == null ? Number.POSITIVE_INFINITY : c;
    if (cost > bestCost) { best = v; bestCost = cost; }
  }
  return best;
}

/** Plan one variation listing: include variants with qty > 0, per-variant SKU and images. Never calls eBay. */
export function planGroupVariants(
  code: string,
  variants: GroupVariantInput[] | null | undefined,
  gallery?: Array<DraftGalleryRow & { variant_id?: string | null }> | null,
): GroupPlan {
  const included: GroupVariantPlanRow[] = [];
  const excluded: Array<{ variant_id: string; value: string; reason: string }> = [];
  const active = (Array.isArray(variants) ? variants : []).filter((v) => v && v.is_active !== false);
  const names = new Set(active.map((v) => str(v.option_name) || "Color"));
  const aspect = names.size === 1 ? [...names][0] : "Color";
  const plan: GroupPlan = { ok: false, refusal: null, group_key: groupKeyFor(code), aspect, included, excluded };
  if (names.size > 1) { plan.refusal = "group_option_mismatch"; return plan; }
  const seen = new Set<string>();
  for (const v of active) {
    const id = str(v.id);
    const value = str(v.option_value);
    const qty = isNum(v.qty) ? Math.trunc(v.qty) : 0;
    if (!id || !value) { excluded.push({ variant_id: id, value, reason: "missing_option_value" }); continue; }
    if (qty <= 0) { excluded.push({ variant_id: id, value, reason: "no_stock" }); continue; }
    const sku = groupVariantSku(code, value);
    if (seen.has(sku)) { plan.refusal = "group_sku_collision"; return plan; }
    seen.add(sku);
    const imgs: string[] = [];
    const add = (u: unknown) => { const x = str(u); if (x && !imgs.includes(x)) imgs.push(x); };
    add(v.preview_image_url);
    const rows = (Array.isArray(gallery) ? gallery : []).filter((g) => g && g.is_active !== false && str(g.variant_id) === id);
    rows.sort((a, b) => (isNum(a.position) ? a.position : 1e9) - (isNum(b.position) ? b.position : 1e9));
    for (const g of rows) add(g.url);
    included.push({ variant_id: id, value, sku, qty, images: imgs.slice(0, MAX_DRAFT_IMAGES) });
  }
  if (included.length < GROUP_MIN_VARIANTS) { plan.refusal = "group_too_few_variants"; return plan; }
  plan.ok = true;
  return plan;
}

// ---------------------------------------------------------------------------
// Item specifics (phase 14, 2026-12-13): eBay refuses to publish without the category's required
// specifics (e.g. Color + Size for belts 3003; Style + Type for bracelets 261987). Only facts already in the
// product (title, option value, sizing/description sections). Brand is "Unbranded" (no brand claim).
// ---------------------------------------------------------------------------

const EBAY_STANDARD_COLORS = ["Beige", "Black", "Blue", "Brown", "Clear", "Gold", "Gray", "Green", "Ivory", "Multicolor", "Orange", "Pink", "Purple", "Red", "Silver", "White", "Yellow"];
const COLOR_SYNONYMS: Record<string, string> = { noir: "Black", jet: "Black", steel: "Silver", grey: "Gray", "rose gold": "Gold", gunmetal: "Gray" };

/** Option value -> eBay color (standard name when it clearly is one; otherwise the value as written). */
export function normalizeEbayColor(value: string | null | undefined): string {
  const v = str(value);
  if (!v) return "";
  const std = EBAY_STANDARD_COLORS.find((c) => c.toLowerCase() === v.toLowerCase());
  if (std) return std;
  const syn = COLOR_SYNONYMS[v.toLowerCase()];
  return syn || v;
}

export function buildListingAspects(
  product: DraftProductRow | null | undefined,
  sections?: DraftSectionRow[] | null,
  colorValue?: string | null,
): Record<string, string[]> {
  const title = str(product?.name);
  const lower = title.toLowerCase();
  const lines = [...sectionLines(sections, "sizing"), ...sectionLines(sections, "description")];
  const out: Record<string, string[]> = { Brand: ["Unbranded"], Department: ["Unisex Adults"] };
  const color = normalizeEbayColor(colorValue);
  if (color) out.Color = [color];
  if (lines.some((l) => /one size/i.test(l))) out.Size = ["One Size"];
  const mat = lines.map((l) => /^material\s*:\s*(.+)$/i.exec(l)).find(Boolean);
  if (mat) out.Material = [mat[1].trim()];
  else if (lines.some((l) => /faux leather/i.test(l))) out.Material = ["Faux Leather"];
  if (/bracelet/.test(lower)) out.Type = ["Bracelet"];
  else if (/belt/.test(lower)) out.Type = ["Belt"];
  else if (/beanie|balaclava|knit hat/.test(lower)) {
    out.Department = ["Women"];
    out.Style = ["Beanie"];
    out.Type = ["Beanie"];
  } else if (/keychain|key chain|charm/.test(lower)) {
    out.Type = ["Keychain"];
  } else if (/plush|plushie/.test(lower)) {
    out.Type = ["Plush"];
  } else if (/necklace|pendant/.test(lower)) {
    out.Type = ["Necklace"];
    out.Style = ["Pendant"];
  } else if (/purse|crossbody|tote|handbag/.test(lower)) {
    out.Department = ["Women"];
    out.Style = [/crossbody/.test(lower) ? "Crossbody" : "Shoulder Bag"];
    out["Exterior Material"] = [/velvet/.test(lower) ? "Velvet" : /leather/.test(lower) ? "Faux Leather" : "Fabric"];
    if (color) out["Exterior Color"] = [color];
    else if (/cherry|red/.test(lower)) out["Exterior Color"] = ["Red"];
    else if (/cream|beige|white/.test(lower)) out["Exterior Color"] = ["Beige"];
    else out["Exterior Color"] = ["Multicolor"];
  } else if (/d[\s-]?ring|clasp|hook|carabiner/.test(lower)) {
    out.Type = ["Key Ring"];
  }
  // Category required Color when no variant color was supplied (e.g. style-named keychain variants).
  if (!out.Color) out.Color = ["Multicolor"];
  if (/bracelet/.test(lower) && /chain/.test(lower)) out.Style = ["Chain"];
  // Values guessed from the title/defaults above; the first copied pack value for a name replaces them.
  const guessed = new Set(Object.keys(out).map((k) => k.toLowerCase()));
  // Plan 53 gap fix (2026-12-14): pack shells store copied eBay specifics as "ebay_aspect" rows ("Name: value").
  for (const line of sectionLines(sections, "ebay_aspect")) {
    const m = /^([^:]{1,65})\s*:\s*(.+)$/.exec(line);
    if (!m) continue;
    const key = m[1].trim(), val = m[2].trim();
    if (!key || !val) continue;
    const existing = Object.keys(out).find((k) => k.toLowerCase() === key.toLowerCase());
    if (!existing) out[key] = [val];
    else if (guessed.delete(existing.toLowerCase())) out[existing] = [val];
    else if (existing === "Brand") { if (out[existing].length === 1 && out[existing][0] === "Unbranded") out[existing] = [val]; else if (!out[existing].includes(val)) out[existing] = [...out[existing], val]; }
    else if (!out[existing].includes(val)) out[existing] = [...out[existing], val];
  }
  return out;
}
