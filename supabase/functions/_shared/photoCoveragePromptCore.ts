/**
 * KK Brain listing photo coverage — pure prompt builder (plan brain/68 phase 5).
 * Pure module: no Deno, no node: imports, no network, no LLM call.
 * Source of truth: docs/plans/brain/68-listing-photo-coverage/SHOTS.md (confirmed 2026-12-20).
 */

import {
  PRODUCT_TYPE_LABELS,
  SHOT_LABELS,
  type PhotoLabelRow,
  type ProductType,
  type ShotType,
} from "./photoCoverageCore.ts";

export const SHARED_PRESERVATION =
  "Preserve the product's real shape, colors, materials, proportions, and visible details exactly as shown in the reference image. Do not alter the product design, color, layout, or included parts. Do not add the Karry Kraze logo unless it appears in the reference image. Use a square 1:1 composition.";

export const KK_BRAND_STYLE =
  "KARRY KRAZE brand direction: cute, trendy, and fashion-forward; bold black-and-white foundation with brand pink (#F58F86) and peach (#F6DCC6) as subtle accents only; heavy uppercase sans-serif typography with wide letter-spacing, high contrast (black on white or white on black), and clean 4px black borders on callout chips where appropriate; mobile-readable and uncluttered";

export const REFERENCE_PREFS: Record<ShotType, readonly ShotType[]> = {
  main: ["main", "top_down", "angle_3_4"],
  angle_3_4: ["main", "side_angle"],
  side_angle: ["main", "angle_3_4"],
  back: ["main", "angle_3_4"],
  top_down: ["main", "included_items"],
  detail_primary: ["main", "angle_3_4"],
  detail_hardware: ["main", "detail_primary"],
  scale: ["main", "top_down"],
  included_items: ["main", "top_down"],
  lifestyle: ["main", "angle_3_4"],
  packaging: ["main", "included_items"],
  infographic: ["main", "detail_primary"],
  condition: ["main", "detail_primary"],
};

const SCALE_CONTEXT_BY_TYPE: Record<ProductType, string> = {
  charms_keychains: "held in a hand or placed next to a smartphone for size reference",
  hats_headwear: "on a mannequin head or beside a standard ruler for size reference",
  bags_belts: "worn on a shoulder/torso or placed next to a smartphone for size reference",
  jewelry_pins: "held in a hand or placed next to a smartphone for size reference",
  coins_collectibles: "held in a hand or placed next to a standard ruler for size reference",
  plush_novelty: "held in a hand or placed next to a smartphone for size reference",
  general: "held in a hand or placed next to a smartphone for size reference",
};

const LIFESTYLE_CONTEXT_BY_TYPE: Record<ProductType, string> = {
  charms_keychains: "clipped naturally to a tote bag or keyring in bright daylight",
  hats_headwear: "worn naturally in bright daylight showing fit and knit texture",
  bags_belts: "carried or styled naturally with a clean neutral outfit",
  jewelry_pins: "worn or pinned cleanly on a jacket or collar in bright natural light",
  coins_collectibles: "displayed neatly on a clean desk or collector stand",
  plush_novelty: "held or displayed naturally on a clean desk or shelf",
  general: "styled naturally in everyday use",
};

export interface ProductFactsInput {
  title: string;
  product_type: ProductType;
  aspects?: Record<string, string | string[]> | null;
  included_items?: string | null;
  dimensions?: string | null;
  condition?: string | null;
  scale_context_override?: string | null;
  lifestyle_context_override?: string | null;
}

export interface BuiltShotPrompt {
  shot_type: ShotType;
  shot_label: string;
  prompt: string;
  reference_urls: string[];
  reference_labels: ShotType[];
  what_to_upload: string;
}

const SKIP_ASPECT_KEYS = new Set(["brand", "mpn", "vintage", "department"]);

export function formatProductFacts(aspects?: Record<string, string | string[]> | null): string {
  if (!aspects || typeof aspects !== "object") return "Match the reference photo exactly";
  const parts: string[] = [];
  for (const [k, raw] of Object.entries(aspects)) {
    if (SKIP_ASPECT_KEYS.has(k.trim().toLowerCase())) continue;
    const vals = Array.isArray(raw) ? raw.filter(Boolean) : raw ? [String(raw)] : [];
    if (!vals.length) continue;
    parts.push(`${k}: ${vals.join(", ")}`);
  }
  return parts.length ? parts.join("; ") : "Match the reference photo exactly";
}

export function pickReferencePhotos(
  shotType: ShotType,
  liveUrls: string[],
  labels: PhotoLabelRow[],
  maxRefs = 2,
): { urls: string[]; labels: ShotType[] } {
  const liveSet = new Set((liveUrls || []).filter(Boolean));
  const byShot = new Map<ShotType, string>();
  for (const l of labels || []) {
    if (l && liveSet.has(l.live_url) && !byShot.has(l.shot_type)) {
      byShot.set(l.shot_type, l.live_url);
    }
  }
  const prefs = REFERENCE_PREFS[shotType] ?? ["main"];
  const urls: string[] = [];
  const chosenLabels: ShotType[] = [];
  for (const p of prefs) {
    const u = byShot.get(p);
    if (u && !urls.includes(u)) {
      urls.push(u);
      chosenLabels.push(p);
      if (urls.length >= maxRefs) break;
    }
  }
  if (urls.length === 0 && liveUrls.length > 0) {
    urls.push(liveUrls[0]);
    chosenLabels.push("main");
  }
  return { urls, labels: chosenLabels };
}

export function buildShotPrompt(
  shotType: ShotType,
  facts: ProductFactsInput,
  liveUrls: string[],
  labels: PhotoLabelRow[],
): BuiltShotPrompt {
  const title = String(facts.title || "").trim() || "this product";
  const typeLabel = PRODUCT_TYPE_LABELS[facts.product_type] ?? "Product";
  const factsLine = formatProductFacts(facts.aspects);
  const includedLine = String(facts.included_items || "").trim() || `every piece included with "${title}"`;
  const dims = String(facts.dimensions || "").trim();
  const dimensionsLine = dims ? `Dimensions: ${dims}. ` : "";
  const scaleContext = String(facts.scale_context_override || "").trim() || SCALE_CONTEXT_BY_TYPE[facts.product_type] || SCALE_CONTEXT_BY_TYPE.general;
  const lifestyleContext = String(facts.lifestyle_context_override || "").trim() || LIFESTYLE_CONTEXT_BY_TYPE[facts.product_type] || LIFESTYLE_CONTEXT_BY_TYPE.general;
  const refs = pickReferencePhotos(shotType, liveUrls, labels);
  const isNew = String(facts.condition || "NEW").trim().toUpperCase() === "NEW";
  const originHint = !isNew && (shotType === "main" || shotType === "condition")
    ? "real camera photo only, >= 500 px"
    : "real or generated, >= 500 px";

  let prompt = "";
  let whatToUpload = "";

  switch (shotType) {
    case "main":
      prompt = `Create a clean marketplace main product image for "${title}" (${typeLabel}) using the provided reference photo. Show only the product on a pure white background (#FFFFFF), centered, fully visible with no cropping, filling about 85% of the frame at a natural slight angle. Use bright, soft, even lighting with minimal natural shadow. Product facts: ${factsLine}. ${SHARED_PRESERVATION} Do not add text, logos, badges, props, hands, packaging, decorative backgrounds, borders, pink/peach accents, or extra objects.`;
      whatToUpload = `Upload a 1:1 white-background main hero photo of "${title}" (${originHint}).`;
      break;
    case "angle_3_4":
      prompt = `Create a clean secondary marketplace product photo showing a natural three-quarter angle of "${title}" (${typeLabel}) using the provided reference photo. Show depth, form, and silhouette clearly on a pure white (#FFFFFF) or very light neutral background with bright, soft, even lighting and minimal shadow. Product facts: ${factsLine}. ${SHARED_PRESERVATION} Do not add text, logos, badges, unrelated props, hands, or clutter.`;
      whatToUpload = `Upload a 1:1 three-quarter angle photo of "${title}" (${originHint}).`;
      break;
    case "side_angle":
      prompt = `Create a clean secondary marketplace product photo showing the side profile / opposite angle of "${title}" (${typeLabel}) using the provided reference photo. Clearly show side depth, thickness, and attachment or strap profile on a pure white (#FFFFFF) or very light neutral background with bright, soft, even lighting and minimal shadow. Product facts: ${factsLine}. ${SHARED_PRESERVATION} Do not add text, logos, badges, unrelated props, hands, or clutter.`;
      whatToUpload = `Upload a 1:1 side-profile photo of "${title}" (${originHint}).`;
      break;
    case "back":
      prompt = `Create a clean secondary marketplace product photo showing the back / reverse side of "${title}" (${typeLabel}) using the provided reference photo. Clearly show rear stitching, back finish, reverse design, or closure/clasp details on a pure white (#FFFFFF) or very light neutral background with bright, soft, even lighting and minimal shadow. Product facts: ${factsLine}. ${SHARED_PRESERVATION} Do not add text, logos, badges, unrelated props, hands, or clutter.`;
      whatToUpload = `Upload a 1:1 back/reverse photo of "${title}" (${originHint}).`;
      break;
    case "top_down":
      prompt = `Create a clean secondary e-commerce product image for "${title}" (${typeLabel}) using the provided reference photo. Show the full item from a straight-down top view on a pure white background (#FFFFFF), centered and fully visible with no cropping so all parts and defining details are easy to see at a glance. Use bright, soft, even lighting with minimal shadow. Product facts: ${factsLine}. ${SHARED_PRESERVATION} Do not add text, logos, badges, props, hands, packaging, borders, brand color blocks, pink/peach backgrounds, or extra objects — keep it marketplace-clean.`;
      whatToUpload = `Upload a 1:1 straight-down flat-lay photo of "${title}" (${originHint}).`;
      break;
    case "detail_primary":
      prompt = `Create a secondary close-up product detail image for "${title}" (${typeLabel}) using the provided reference photo. Frame tightly on the most visually interesting focal feature, material, and texture on a pure white or very light clean background with sharp, bright, soft even lighting and minimal shadow. Product facts: ${factsLine}. Optional minimal callout text in ${KK_BRAND_STYLE}: one short uppercase headline highlighting the main detail and a concise supporting feature line. ${SHARED_PRESERVATION} Do not add clutter, unrelated props, hands, or extra objects.`;
      whatToUpload = `Upload a 1:1 close-up detail photo of "${title}" (${originHint}).`;
      break;
    case "detail_hardware":
      prompt = `Create a secondary close-up hardware and construction detail image for "${title}" (${typeLabel}) using the provided reference photo. Frame tightly on the clasp, keyring, zipper, chain, stitching, or closure mechanism on a pure white or very light clean background with sharp, bright, soft even lighting and minimal shadow. Product facts: ${factsLine}. Optional minimal callout text in ${KK_BRAND_STYLE} naming the hardware or closure cleanly. ${SHARED_PRESERVATION} Do not add clutter, unrelated props, hands, or extra objects.`;
      whatToUpload = `Upload a 1:1 hardware close-up of "${title}" (${originHint}).`;
      break;
    case "scale":
      prompt = `Create a secondary size-and-scale marketplace photo for "${title}" (${typeLabel}) using the provided reference photo. Keep the product as the main focus and show it in a clear, true-to-life size context: ${scaleContext}. Do not recategorize the product or turn it into a different item type. Use a clean, uncluttered white, soft peach (#F6DCC6), blush, or light neutral background with bright, soft, even lighting. Product facts: ${factsLine}. ${dimensionsLine}Add minimal mobile-readable text in ${KK_BRAND_STYLE}: a short uppercase size headline ("TRUE-TO-LIFE SCALE" or "COMPACT SIZE") and a plain supporting line naming the size comparison. ${SHARED_PRESERVATION} Do not add excessive decoration, unrelated props, logos, or badges.`;
      whatToUpload = `Upload a 1:1 scale photo of "${title}" ${scaleContext} (${originHint}).`;
      break;
    case "included_items":
      prompt = `Create a clean secondary marketplace photo showing all included items for "${title}" (${typeLabel}) using the provided reference photo. Arrange every included piece neatly on a pure white background (#FFFFFF) with no cropping so buyers can see everything they receive at a glance: ${includedLine}. Use bright, soft, even lighting with minimal shadow. Product facts: ${factsLine}. ${SHARED_PRESERVATION} Do not add fake parts, extra pieces, unrelated props, hands, or clutter.`;
      whatToUpload = `Upload a 1:1 all-included-items photo of "${title}" (${originHint}).`;
      break;
    case "lifestyle":
      prompt = `Create a secondary lifestyle marketplace photo for "${title}" (${typeLabel}) using the provided reference photo. Show the exact product styled naturally in real-world use: ${lifestyleContext}. Keep the product as the clear focal point in KARRY KRAZE brand atmosphere: cute, trendy, fashion-forward, bright, and shoppable on a clean white, soft peach (#F6DCC6), blush pink, or light neutral background with soft, even lighting and minimal harsh shadows. Product facts: ${factsLine}. ${SHARED_PRESERVATION} Do not add excessive props, clutter, logos, badges, or distracting elements.`;
      whatToUpload = `Upload a 1:1 lifestyle photo of "${title}" ${lifestyleContext} (${originHint}).`;
      break;
    case "packaging":
      prompt = `Create a clean secondary marketplace photo showing "${title}" (${typeLabel}) neatly presented with its included packaging or pouch using the provided reference photo. Use a pure white or soft light-neutral background with bright, soft, even lighting and minimal shadow. Product facts: ${factsLine}. ${SHARED_PRESERVATION} Do not add fake branded boxes, unrelated props, or extra items not included with the order.`;
      whatToUpload = `Upload a 1:1 packaging photo of "${title}" (${originHint}).`;
      break;
    case "infographic":
      prompt = `Create a clean secondary e-commerce feature infographic for "${title}" (${typeLabel}) using the provided reference photo. Use a white or soft peach/blush light-neutral background with bright lighting and sharp product focus. Style with ${KK_BRAND_STYLE} (4px black borders on callout chips, subtle pink accent underline on the main headline, ~6px soft offset shadow). Include a short uppercase headline and 3 concise feature callouts from these product facts: ${factsLine}. ${dimensionsLine}${SHARED_PRESERVATION} Do not add fake claims, unrelated props, extra product pieces, or clutter.`;
      whatToUpload = `Upload a 1:1 feature infographic of "${title}" (${originHint}).`;
      break;
    case "condition":
      prompt = `Real camera photo required (do not AI-generate for non-New items). Photograph "${title}" (${typeLabel}) in bright, even natural light showing true surface condition and any wear, marks, or open-box packaging clearly and honestly.`;
      whatToUpload = `Upload a real camera condition photo of "${title}" (${originHint}).`;
      break;
  }

  return {
    shot_type: shotType,
    shot_label: SHOT_LABELS[shotType],
    prompt,
    reference_urls: refs.urls,
    reference_labels: refs.labels,
    what_to_upload: whatToUpload,
  };
}
