/**
 * KK Brain listing photo coverage — pure core rules (plan brain/68 phase 4).
 * Pure module: no Deno, no node: imports, no network, no DB.
 * Source of truth: docs/plans/brain/68-listing-photo-coverage/SHOTS.md (confirmed 2026-12-20).
 */

export const SHOT_TYPES = [
  "main",
  "angle_3_4",
  "side_angle",
  "back",
  "top_down",
  "detail_primary",
  "detail_hardware",
  "scale",
  "included_items",
  "lifestyle",
  "packaging",
  "infographic",
  "condition",
] as const;

export type ShotType = (typeof SHOT_TYPES)[number];
export type PhotoOrigin = "real" | "generated";
export type LabelSource = "agent" | "owner" | "upload";

export const SHOT_ORDER: Record<ShotType, number> = {
  main: 1,
  angle_3_4: 2,
  side_angle: 3,
  back: 4,
  top_down: 5,
  detail_primary: 6,
  detail_hardware: 7,
  scale: 8,
  included_items: 9,
  lifestyle: 10,
  packaging: 11,
  infographic: 12,
  condition: 13,
};

export const SHOT_LABELS: Record<ShotType, string> = {
  main: "Main hero",
  angle_3_4: "Three-quarter angle",
  side_angle: "Side / opposite angle",
  back: "Back / reverse",
  top_down: "Top-down flat lay",
  detail_primary: "Primary detail close-up",
  detail_hardware: "Hardware / secondary detail",
  scale: "Scale / size reference",
  included_items: "All included items",
  lifestyle: "Lifestyle / in-use",
  packaging: "Packaging / accessories",
  infographic: "Feature infographic",
  condition: "Condition / imperfection",
};

export const PRODUCT_TYPES = [
  "charms_keychains",
  "hats_headwear",
  "bags_belts",
  "jewelry_pins",
  "coins_collectibles",
  "plush_novelty",
  "general",
] as const;

export type ProductType = (typeof PRODUCT_TYPES)[number];

export const PRODUCT_TYPE_LABELS: Record<ProductType, string> = {
  charms_keychains: "Keychain / Bag Charm",
  hats_headwear: "Hat / Headwear",
  bags_belts: "Bag / Belt",
  jewelry_pins: "Jewelry / Pin",
  coins_collectibles: "Collectible Coin",
  plush_novelty: "Plush / Novelty Toy",
  general: "Product",
};

export const CATEGORY_TO_PRODUCT_TYPE: Record<string, ProductType> = {
  "45237": "charms_keychains",
  "3628": "charms_keychains",
  "45230": "hats_headwear",
  "169291": "bags_belts",
  "3003": "bags_belts",
  "155101": "jewelry_pins",
  "261987": "jewelry_pins",
  "262003": "jewelry_pins",
  "50677": "jewelry_pins",
  "175662": "coins_collectibles",
  "230": "plush_novelty",
  "234": "plush_novelty",
};

export const BASE_REQUIRED_SHOTS: readonly ShotType[] = [
  "main",
  "angle_3_4",
  "back",
  "detail_primary",
  "included_items",
];

export const PRODUCT_TYPE_SHOTS: Record<ProductType, { required: readonly ShotType[]; optional: readonly ShotType[] }> = {
  charms_keychains: {
    required: ["main", "angle_3_4", "back", "detail_primary", "detail_hardware", "scale", "included_items"],
    optional: ["side_angle", "top_down", "lifestyle", "infographic", "packaging"],
  },
  hats_headwear: {
    required: ["main", "angle_3_4", "side_angle", "back", "detail_primary", "included_items", "lifestyle"],
    optional: ["top_down", "detail_hardware", "scale", "infographic", "packaging"],
  },
  bags_belts: {
    required: ["main", "angle_3_4", "side_angle", "back", "detail_primary", "detail_hardware", "scale", "included_items"],
    optional: ["top_down", "lifestyle", "infographic", "packaging"],
  },
  jewelry_pins: {
    required: ["main", "angle_3_4", "back", "detail_primary", "detail_hardware", "scale", "included_items"],
    optional: ["side_angle", "top_down", "lifestyle", "infographic", "packaging"],
  },
  coins_collectibles: {
    required: ["main", "angle_3_4", "back", "detail_primary", "scale", "included_items"],
    optional: ["side_angle", "top_down", "detail_hardware", "lifestyle", "packaging", "infographic"],
  },
  plush_novelty: {
    required: ["main", "angle_3_4", "back", "detail_primary", "scale", "included_items"],
    optional: ["side_angle", "top_down", "detail_hardware", "lifestyle", "infographic", "packaging"],
  },
  general: {
    required: [...BASE_REQUIRED_SHOTS],
    optional: ["side_angle", "top_down", "detail_hardware", "scale", "lifestyle", "packaging", "infographic"],
  },
};

export const USED_REAL_ONLY_SHOTS: readonly ShotType[] = ["main", "condition"];
export const DEFAULT_SLOT_MAX = 24;
export const MAX_OPEN_NEEDS_IMAGE = 5;

export const FROZEN_COVERAGE_SKUS = new Set([
  "KK-0067",
  "KK-0069",
  "KK-0067-0069B",
  "KK-0067B",
  "KK-0025",
  "KK-0034",
  "KK-0034B",
  "KK-0054",
]);

export function isShotType(v: unknown): v is ShotType {
  return typeof v === "string" && (SHOT_TYPES as readonly string[]).includes(v);
}

export function isPhotoOrigin(v: unknown): v is PhotoOrigin {
  return v === "real" || v === "generated";
}

export function productTypeForCategory(categoryId: string | number | null | undefined): ProductType {
  const k = String(categoryId ?? "").trim();
  return CATEGORY_TO_PRODUCT_TYPE[k] ?? "general";
}

export function isNewCondition(condition: string | null | undefined): boolean {
  const c = String(condition ?? "NEW").trim().toUpperCase();
  return c === "" || c === "NEW";
}

export function requiredShotsFor(productType: ProductType, condition?: string | null): ShotType[] {
  const base = [...(PRODUCT_TYPE_SHOTS[productType]?.required ?? BASE_REQUIRED_SHOTS)];
  if (!isNewCondition(condition) && !base.includes("condition")) {
    base.push("condition");
  }
  return base;
}

export function isFrozenOrBlockedSku(sku: string | null | undefined, ebayDoNotList?: boolean | null, backorder?: boolean | null): boolean {
  if (ebayDoNotList === true || backorder === true) return true;
  const norm = String(sku ?? "").trim().toUpperCase().replace(/_/g, "-");
  return FROZEN_COVERAGE_SKUS.has(norm);
}

export function checkUsedRealOnly(
  condition: string | null | undefined,
  shotType: ShotType,
  origin: PhotoOrigin,
): { ok: true } | { ok: false; code: string; reason: string } {
  if (!isNewCondition(condition) && USED_REAL_ONLY_SHOTS.includes(shotType) && origin !== "real") {
    return {
      ok: false,
      code: "used_item_real_only",
      reason: `Non-New listing (${String(condition)}) refuses a generated upload for "${shotType}". Upload a real camera photo instead.`,
    };
  }
  return { ok: true };
}

export interface PhotoLabelRow {
  live_url: string;
  phash?: string | null;
  shot_type: ShotType;
  origin?: PhotoOrigin;
  confirmed_at?: string | null;
  queued_for_add?: boolean;
}

export interface ShotOverrideRow {
  shot_type: ShotType;
  not_applicable: boolean;
}

export interface CoverageInput {
  product_id: string;
  category_id?: string | number | null;
  condition?: string | null;
  live_urls: string[];
  labels: PhotoLabelRow[];
  overrides?: ShotOverrideRow[];
  slot_max?: number;
  queued?: number;
  live_phashes?: Record<string, string>;
}

export interface CoverageResult {
  product_id: string;
  product_type: ProductType;
  live_count: number;
  slot_max: number;
  free_slots: number;
  required: number;
  present: number;
  missing: ShotType[];
  present_shots: ShotType[];
  not_applicable_shots: ShotType[];
  unlabeled: number;
  score: number;
  queued: number;
}

export function computeCoverage(input: CoverageInput): CoverageResult {
  const product_type = productTypeForCategory(input.category_id);
  const slot_max = Math.max(1, Number(input.slot_max ?? DEFAULT_SLOT_MAX) || DEFAULT_SLOT_MAX);
  const liveUrls = [...new Set((input.live_urls || []).filter((u) => typeof u === "string" && u.trim().length > 0))];
  const live_count = liveUrls.length;
  const free_slots = Math.max(0, slot_max - live_count);

  const byUrl = new Map<string, PhotoLabelRow>();
  const byPhash = new Map<string, PhotoLabelRow>();
  for (const l of input.labels || []) {
    if (!l || !isShotType(l.shot_type)) continue;
    if (l.live_url) byUrl.set(l.live_url, l);
    if (l.phash) byPhash.set(l.phash, l);
  }

  const presentSet = new Set<ShotType>();
  let unlabeled = 0;
  for (const u of liveUrls) {
    const match = byUrl.get(u) ?? (input.live_phashes?.[u] ? byPhash.get(input.live_phashes[u]) : undefined);
    if (match) presentSet.add(match.shot_type);
    else unlabeled++;
  }

  const naSet = new Set<ShotType>();
  for (const o of input.overrides || []) {
    if (o && o.not_applicable && isShotType(o.shot_type)) naSet.add(o.shot_type);
  }

  const reqAll = requiredShotsFor(product_type, input.condition);
  const applicable = reqAll.filter((s) => !naSet.has(s));
  const present_shots = applicable.filter((s) => presentSet.has(s));
  const missing = applicable.filter((s) => !presentSet.has(s));

  const required = applicable.length;
  const present = present_shots.length;
  const score = required === 0 ? 1 : Number((present / required).toFixed(4));
  const queued = Math.max(0, Number(input.queued ?? 0) || 0);

  return {
    product_id: input.product_id,
    product_type,
    live_count,
    slot_max,
    free_slots,
    required,
    present,
    missing,
    present_shots,
    not_applicable_shots: [...naSet],
    unlabeled,
    score,
    queued,
  };
}

export function shouldCloseNeedsImage(cov: Pick<CoverageResult, "missing">): boolean {
  return !cov.missing || cov.missing.length === 0;
}

/**
 * Placement position for a new photo of targetShot in liveUrls.
 * Rule: main photo at index 0 NEVER moves when liveUrls is non-empty.
 */
export function insertPositionForShot(
  liveUrls: string[],
  labelsByUrl: Record<string, ShotType> | Map<string, ShotType>,
  targetShot: ShotType,
): number {
  if (!liveUrls || liveUrls.length === 0) return 0;
  const getLabel = (u: string): ShotType | undefined =>
    labelsByUrl instanceof Map ? labelsByUrl.get(u) : labelsByUrl[u];

  const targetOrder = SHOT_ORDER[targetShot];
  if (targetShot === "main") {
    // Main never displaces an existing main at index 0; if index 0 is already main or non-empty,
    // place after index 0 unless caller explicitly replaces main (not used by coverage_add).
    return 1;
  }

  let insertAt = 1; // Always after index 0 (main never moves)
  for (let i = 1; i < liveUrls.length; i++) {
    const lbl = getLabel(liveUrls[i]);
    if (lbl && SHOT_ORDER[lbl] <= targetOrder) {
      insertAt = i + 1;
    } else if (lbl && SHOT_ORDER[lbl] > targetOrder) {
      break;
    } else {
      // Unlabeled secondary photo: advance past it so known higher-order shots still come after
      insertAt = i + 1;
    }
  }
  return Math.max(1, Math.min(insertAt, liveUrls.length));
}

export function buildAfterUrls(
  liveUrls: string[],
  labelsByUrl: Record<string, ShotType> | Map<string, ShotType>,
  newUrl: string,
  targetShot: ShotType,
): string[] {
  const clean = liveUrls.filter((u) => u !== newUrl);
  const pos = insertPositionForShot(clean, labelsByUrl, targetShot);
  const out = [...clean];
  out.splice(pos, 0, newUrl);
  return out;
}

export interface NeedsImageCandidate {
  product_id: string;
  sku: string;
  impressions_30d: number;
  coverage: CoverageResult;
  ebay_do_not_list?: boolean;
  site_only_backorder?: boolean;
  snoozed?: boolean;
}

export function rankNeedsImageCandidates(
  candidates: NeedsImageCandidate[],
  maxOpen = MAX_OPEN_NEEDS_IMAGE,
): NeedsImageCandidate[] {
  return (candidates || [])
    .filter((c) => {
      if (!c || !c.coverage || c.coverage.missing.length === 0) return false;
      if (c.snoozed) return false;
      if (isFrozenOrBlockedSku(c.sku, c.ebay_do_not_list, c.site_only_backorder)) return false;
      if (c.coverage.free_slots <= 0) return false;
      return true;
    })
    .sort((a, b) => {
      const impDiff = (Number(b.impressions_30d) || 0) - (Number(a.impressions_30d) || 0);
      if (impDiff !== 0) return impDiff;
      const gapDiff = b.coverage.missing.length - a.coverage.missing.length;
      if (gapDiff !== 0) return gapDiff;
      return String(a.sku || "").localeCompare(String(b.sku || ""));
    })
    .slice(0, Math.max(0, maxOpen));
}
