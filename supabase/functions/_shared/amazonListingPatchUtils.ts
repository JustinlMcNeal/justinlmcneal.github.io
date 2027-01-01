// patchListingsItem helpers for price/qty updates on existing Amazon listings.

import { signSpApiRequest, spApiHintForHttpStatus } from "./amazonSigV4Utils.ts";
import { checkAmazonMarketplaceBlock } from "./amazonMarketplaceBlock.ts";
import type { AmazonCredentials } from "./amazonPtdAuthUtils.ts";
import { mapAmazonListingIssues } from "./amazonListingPayloadUtils.ts";
import type { ListingsItemRequestBody } from "./amazonListingPayloadUtils.ts";
import { extractLiveOfferPrice } from "./amazonSpApiUtils.ts";

export type ListingCopyPatchInput = {
  title?: string;
  description?: string;
  bulletPoints?: string[];
};

/** Optional catalog quality attrs (e.g. clear WARNING 18448). */
export type ListingQualityPatchInput = {
  material?: string;
  color?: string;
  genericKeyword?: string;
  plantOrAnimalProductType?: string;
  recommendedUsesForProduct?: string;
  specificUsesForProduct?: string;
  /** e.g. "8 x 6 x 4 in" */
  itemDepthWidthHeight?: string;
};

export type ListingPatchInput = {
  price?: number | null;
  quantity?: number | null;
  imageUrls?: string[] | null;
} & ListingCopyPatchInput & ListingQualityPatchInput;

export type PatchOperation = {
  op: "replace" | "delete";
  path: string;
  value?: unknown;
};

export type PatchListingsResult =
  | {
    ok: true;
    httpStatus: number;
    submissionId: string | null;
    submissionStatus: string;
    issues: Record<string, unknown>[];
    rawResponse: Record<string, unknown>;
  }
  | { ok: false; error: string; httpStatus?: number; hint?: string; issues?: Record<string, unknown>[] };

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function isAmazonHostedImageUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return (
      host === "m.media-amazon.com"
      || host.endsWith(".media-amazon.com")
      || host.endsWith(".ssl-images-amazon.com")
      || host.endsWith(".images-amazon.com")
    );
  } catch {
    return false;
  }
}

function parseSpApiResponseIssues(data: Record<string, unknown>): Record<string, unknown>[] {
  const fromIssues = asArray(data.issues)
    .map((entry) => asRecord(entry))
    .filter((entry): entry is Record<string, unknown> => entry !== null);
  if (fromIssues.length) return fromIssues;

  return asArray(data.errors)
    .map((entry) => asRecord(entry))
    .filter((entry): entry is Record<string, unknown> => entry !== null);
}

function firstSpApiErrorMessage(data: Record<string, unknown>): string | undefined {
  for (const issue of parseSpApiResponseIssues(data)) {
    const message = String(issue.message || issue.details || "").trim();
    if (message) return message;
  }
  const topLevel = String(data.message || data.detail || "").trim();
  return topLevel || undefined;
}

function hasCopyPatchInput(input: ListingCopyPatchInput): boolean {
  if (input.title !== undefined) return true;
  if (input.description !== undefined) return true;
  if (input.bulletPoints !== undefined) return true;
  return false;
}

function hasQualityPatchInput(input: ListingQualityPatchInput): boolean {
  return Boolean(
    input.material ||
      input.color ||
      input.genericKeyword ||
      input.plantOrAnimalProductType ||
      input.recommendedUsesForProduct ||
      input.specificUsesForProduct ||
      input.itemDepthWidthHeight,
  );
}

function parseDepthWidthHeightInches(
  text: string,
  marketplaceId: string,
): Record<string, unknown>[] | null {
  const numbers = String(text || "").match(/[\d.]+/g);
  if (!numbers || numbers.length < 3) return null;
  const depth = Number(numbers[0]);
  const width = Number(numbers[1]);
  const height = Number(numbers[2]);
  if (![depth, width, height].every(Number.isFinite)) return null;
  return [{
    marketplace_id: marketplaceId,
    depth: { value: depth, unit: "inches" },
    width: { value: width, unit: "inches" },
    height: { value: height, unit: "inches" },
  }];
}

/** PATCH ops for missing recommended catalog attrs (18448 / enhance listing). */
export function buildListingQualityPatchOperations(
  marketplaceId: string,
  quality: ListingQualityPatchInput,
  languageTag = "en_US",
): PatchOperation[] {
  const patches: PatchOperation[] = [];
  const langValue = (value: string) => [{
    marketplace_id: marketplaceId,
    language_tag: languageTag,
    value,
  }];
  const marketValue = (value: string) => [{
    marketplace_id: marketplaceId,
    value,
  }];

  if (quality.material) {
    patches.push({
      op: "replace",
      path: "/attributes/material",
      value: langValue(quality.material),
    });
  }
  if (quality.color) {
    patches.push({
      op: "replace",
      path: "/attributes/color",
      value: langValue(quality.color),
    });
  }
  if (quality.genericKeyword) {
    patches.push({
      op: "replace",
      path: "/attributes/generic_keyword",
      value: langValue(quality.genericKeyword),
    });
  }
  if (quality.plantOrAnimalProductType) {
    patches.push({
      op: "replace",
      path: "/attributes/plant_or_animal_product_type",
      value: marketValue(quality.plantOrAnimalProductType),
    });
  }
  if (quality.recommendedUsesForProduct) {
    patches.push({
      op: "replace",
      path: "/attributes/recommended_uses_for_product",
      value: langValue(quality.recommendedUsesForProduct),
    });
  }
  if (quality.specificUsesForProduct) {
    patches.push({
      op: "replace",
      path: "/attributes/specific_uses_for_product",
      value: langValue(quality.specificUsesForProduct),
    });
  }
  if (quality.itemDepthWidthHeight) {
    const dims = parseDepthWidthHeightInches(
      quality.itemDepthWidthHeight,
      marketplaceId,
    );
    if (dims) {
      patches.push({
        op: "replace",
        path: "/attributes/item_depth_width_height",
        value: dims,
      });
    }
  }
  return patches;
}

export function validateListingPatchInput(input: ListingPatchInput): {
  ok: true;
  price?: number;
  quantity?: number;
  imageUrls?: string[];
  title?: string;
  description?: string;
  bulletPoints?: string[];
  quality?: ListingQualityPatchInput;
} | { ok: false; error: string } {
  const hasPrice = input.price !== undefined && input.price !== null;
  const hasQty = input.quantity !== undefined && input.quantity !== null;
  const hasImages = input.imageUrls !== undefined && input.imageUrls !== null;
  const hasCopy = hasCopyPatchInput(input);
  const hasQuality = hasQualityPatchInput(input);

  if (!hasPrice && !hasQty && !hasImages && !hasCopy && !hasQuality) {
    return { ok: false, error: "invalid_request" };
  }

  const result: {
    ok: true;
    price?: number;
    quantity?: number;
    imageUrls?: string[];
    title?: string;
    description?: string;
    bulletPoints?: string[];
    quality?: ListingQualityPatchInput;
  } = { ok: true };

  if (hasPrice) {
    const price = Number(input.price);
    if (!Number.isFinite(price) || price < 0) {
      return { ok: false, error: "invalid_price" };
    }
    result.price = Math.round(price * 100) / 100;
  }

  if (hasQty) {
    const quantity = Number(input.quantity);
    if (!Number.isInteger(quantity) || quantity < 0) {
      return { ok: false, error: "invalid_quantity" };
    }
    result.quantity = quantity;
  }

  if (hasImages) {
    const urls = (input.imageUrls || [])
      .map((entry) => String(entry || "").trim())
      .filter((entry) => entry.startsWith("http") && !isAmazonHostedImageUrl(entry))
      .slice(0, 9);
    if (!urls.length) {
      return { ok: false, error: "invalid_image_urls" };
    }
    result.imageUrls = urls;
  }

  if (input.title !== undefined) {
    const title = String(input.title).trim();
    if (!title) return { ok: false, error: "invalid_title" };
    result.title = title;
  }

  if (input.description !== undefined) {
    result.description = String(input.description).trim();
  }

  if (input.bulletPoints !== undefined) {
    const bullets = input.bulletPoints
      .map((entry) => String(entry || "").trim())
      .filter(Boolean)
      .slice(0, 10);
    if (!bullets.length) return { ok: false, error: "invalid_bullet_points" };
    result.bulletPoints = bullets;
  }

  if (hasQuality) {
    const quality: ListingQualityPatchInput = {};
    if (input.material) quality.material = String(input.material).trim();
    if (input.color) quality.color = String(input.color).trim();
    if (input.genericKeyword) {
      quality.genericKeyword = String(input.genericKeyword).trim().slice(0, 250);
    }
    if (input.plantOrAnimalProductType) {
      quality.plantOrAnimalProductType = String(input.plantOrAnimalProductType).trim();
    }
    if (input.recommendedUsesForProduct) {
      quality.recommendedUsesForProduct = String(input.recommendedUsesForProduct).trim();
    }
    if (input.specificUsesForProduct) {
      quality.specificUsesForProduct = String(input.specificUsesForProduct).trim();
    }
    if (input.itemDepthWidthHeight) {
      quality.itemDepthWidthHeight = String(input.itemDepthWidthHeight).trim();
      if (!parseDepthWidthHeightInches(quality.itemDepthWidthHeight, "x")) {
        return { ok: false, error: "invalid_item_depth_width_height" };
      }
    }
    result.quality = quality;
  }

  return result;
}

/** PATCH operations for listing copy (title, description, bullets). */
export function buildListingCopyPatchOperations(
  marketplaceId: string,
  copy: ListingCopyPatchInput,
  languageTag = "en_US",
): PatchOperation[] {
  const patches: PatchOperation[] = [];

  if (copy.title !== undefined) {
    patches.push({
      op: "replace",
      path: "/attributes/item_name",
      value: [{
        marketplace_id: marketplaceId,
        language_tag: languageTag,
        value: copy.title,
      }],
    });
  }

  if (copy.description !== undefined) {
    patches.push({
      op: "replace",
      path: "/attributes/product_description",
      value: [{
        marketplace_id: marketplaceId,
        language_tag: languageTag,
        value: copy.description,
      }],
    });
  }

  if (copy.bulletPoints !== undefined) {
    patches.push({
      op: "replace",
      path: "/attributes/bullet_point",
      value: copy.bulletPoints.map((value) => ({
        marketplace_id: marketplaceId,
        language_tag: languageTag,
        value,
      })),
    });
  }

  return patches;
}

export function isFbaManagedListing(listing: Record<string, unknown>): boolean {
  const channel = String(listing.fulfillment_channel || "").toUpperCase();
  if (channel.includes("AMAZON") || channel === "AFN") return true;
  const fba = Number(listing.fba_fulfillable_quantity);
  const fbm = Number(listing.fbm_quantity);
  return Number.isFinite(fba) && fba > 0 && (!Number.isFinite(fbm) || fbm <= 0);
}

export function normalizeFulfillmentChannelCode(
  channel: string | null | undefined,
): string {
  const upper = String(channel || "").trim().toUpperCase();
  if (!upper || upper === "MERCHANT" || upper === "DEFAULT") return "DEFAULT";
  return upper;
}

export function buildListingPatchOperations(
  marketplaceId: string,
  currency: string,
  patch: { price?: number; quantity?: number },
  fulfillmentChannelCode = "DEFAULT",
): PatchOperation[] {
  const channelCode = normalizeFulfillmentChannelCode(fulfillmentChannelCode);
  const patches: PatchOperation[] = [];

  if (patch.price !== undefined) {
    patches.push({
      op: "replace",
      path: "/attributes/purchasable_offer",
      value: [{
        audience: "ALL",
        marketplace_id: marketplaceId,
        currency: currency || "USD",
        our_price: [{
          schedule: [{ value_with_tax: patch.price }],
        }],
      }],
    });
  }

  if (patch.quantity !== undefined) {
    patches.push({
      op: "replace",
      path: "/attributes/fulfillment_availability",
      value: [{
        fulfillment_channel_code: channelCode,
        quantity: patch.quantity,
        lead_time_to_ship_max_days: 2,
      }],
    });
  }

  return patches;
}

/** PATCH operations for main + secondary product images on a live listing. */
export function buildListingImagePatchOperations(
  marketplaceId: string,
  imageUrls: string[],
): PatchOperation[] {
  const patches: PatchOperation[] = [];
  const main = String(imageUrls[0] || "").trim();
  if (!main) return patches;

  patches.push({
    op: "replace",
    path: "/attributes/main_product_image_locator",
    value: [{
      marketplace_id: marketplaceId,
      media_location: main,
    }],
  });

  // Only replace secondary slots that have new URLs. Do not send bare delete patches —
  // Amazon requires selector values on delete (marketplace_id + media_location) or returns 400.
  for (let slot = 1; slot <= 8; slot += 1) {
    const url = String(imageUrls[slot] || "").trim();
    if (!url.startsWith("http")) continue;
    patches.push({
      op: "replace",
      path: `/attributes/other_product_image_locator_${slot}`,
      value: [{
        marketplace_id: marketplaceId,
        media_location: url,
      }],
    });
  }

  return patches;
}

/** Count secondary image slots currently set on a synced listing. */
export function countAmazonListingSecondaryImages(
  rawListing: unknown,
  marketplaceId = "ATVPDKIKX0DER",
): number {
  const item = rawListing && typeof rawListing === "object"
    ? rawListing as Record<string, unknown>
    : null;
  if (!item) return 0;

  const attrs = item.attributes && typeof item.attributes === "object"
    ? item.attributes as Record<string, unknown>
    : {};

  let count = 0;
  for (let slot = 1; slot <= 8; slot += 1) {
    const rows = attrs[`other_product_image_locator_${slot}`];
    if (!Array.isArray(rows)) continue;
    const hasUrl = rows.some((entry) => {
      const rec = entry && typeof entry === "object"
        ? entry as Record<string, unknown>
        : null;
      if (rec?.marketplace_id && rec.marketplace_id !== marketplaceId) return false;
      return String(rec?.media_location || "").trim().startsWith("http");
    });
    if (hasUrl) count = slot;
  }

  return count;
}

export function listingHasMissingOffer(listing: Record<string, unknown>): boolean {
  const price = Number(listing.price);
  return !Number.isFinite(price) || price <= 0;
}

function listingHasPurchasableOfferAttrs(listing: Record<string, unknown>): boolean {
  const raw = listing.raw_listing && typeof listing.raw_listing === "object"
    ? listing.raw_listing as Record<string, unknown>
    : null;
  const attrs = raw?.attributes && typeof raw.attributes === "object"
    ? raw.attributes as Record<string, unknown>
    : null;
  return Array.isArray(attrs?.purchasable_offer) && attrs.purchasable_offer.length > 0;
}

/**
 * Use LISTING_OFFER_ONLY PUT only for true skeleton / missing-offer restores.
 *
 * Prefer PATCH when purchasable_offer attrs already exist — Amazon PUT fully
 * replaces the listings item and can wipe catalog content (color, bullets, etc.).
 */
export function listingNeedsOfferPut(
  listing: Record<string, unknown>,
  patch: { price?: number } = {},
): boolean {
  if (listing.listing_status_buyable === true) return false;
  if (listingHasPurchasableOfferAttrs(listing)) return false;

  const asin = String(listing.asin || "").trim();
  const marketplaceId = String(listing.marketplace_id || "").trim();

  if (patch.price !== undefined && asin && marketplaceId) {
    const livePrice = extractLiveOfferPrice(listing.raw_listing, marketplaceId);
    if (livePrice !== null && Math.abs(livePrice - patch.price) >= 0.01) {
      return true;
    }
  }

  if (!asin) return listingHasMissingOffer(listing);
  return listingHasMissingOffer(listing);
}

export function buildOfferRestorePutBody(
  listing: Record<string, unknown>,
  patch: { price?: number; quantity?: number },
): { ok: true; body: ListingsItemRequestBody } | { ok: false; error: string } {
  const marketplaceId = String(listing.marketplace_id || "").trim();
  if (!marketplaceId) {
    return { ok: false, error: "listing_not_patchable" };
  }

  const price = patch.price !== undefined
    ? patch.price
    : Number(listing.price);
  if (!Number.isFinite(price) || price <= 0) {
    return { ok: false, error: "invalid_price" };
  }

  const channelCode = normalizeFulfillmentChannelCode(
    String(listing.fulfillment_channel || "DEFAULT"),
  );
  const currency = String(listing.currency || "USD");
  const asin = String(listing.asin || listing.matched_asin || "").trim();
  const attributes: Record<string, unknown> = {
    purchasable_offer: [{
      audience: "ALL",
      marketplace_id: marketplaceId,
      currency,
      our_price: [{
        schedule: [{ value_with_tax: price }],
      }],
    }],
    condition_type: [{ value: "new_new", marketplace_id: marketplaceId }],
    list_price: [{
      marketplace_id: marketplaceId,
      currency,
      value: price,
    }],
  };

  if (asin) {
    attributes.merchant_suggested_asin = [{
      value: asin,
      marketplace_id: marketplaceId,
    }];
  }

  const quantity = patch.quantity !== undefined
    ? patch.quantity
    : Number(listing.fbm_quantity);
  if (Number.isInteger(quantity) && quantity >= 0) {
    attributes.fulfillment_availability = [{
      fulfillment_channel_code: channelCode,
      quantity,
      lead_time_to_ship_max_days: 2,
    }];
  }

  return {
    ok: true,
    body: {
      productType: "PRODUCT",
      requirements: "LISTING_OFFER_ONLY",
      attributes,
    },
  };
}

async function patchListingsItemRequest(params: {
  creds: AmazonCredentials;
  sellerId: string;
  sellerSku: string;
  marketplaceId: string;
  productType: string;
  patches: PatchOperation[];
  mode?: "VALIDATION_PREVIEW";
  userAgent: string;
  failureError: string;
}): Promise<PatchListingsResult> {
  const marketplaceBlock = await checkAmazonMarketplaceBlock(params.sellerSku, params.patches);
  if (marketplaceBlock) return marketplaceBlock;
  const query = new URLSearchParams({ marketplaceIds: params.marketplaceId });
  if (params.mode) query.set("mode", params.mode);

  const url =
    `${params.creds.endpoint}/listings/2021-08-01/items/${encodeURIComponent(params.sellerId)}/${encodeURIComponent(params.sellerSku)}?${query.toString()}`;

  const requestBody = JSON.stringify({
    productType: params.productType,
    patches: params.patches,
  });

  const baseHeaders: Record<string, string> = {
    "x-amz-access-token": params.creds.accessToken,
    "content-type": "application/json",
    "user-agent": params.userAgent,
  };

  if (!params.creds.aws) {
    return { ok: false, error: "server_misconfigured" };
  }

  const fetchHeaders = await signSpApiRequest({
    method: "PATCH",
    url,
    region: params.creds.aws.region,
    service: "execute-api",
    accessKeyId: params.creds.aws.accessKeyId,
    secretAccessKey: params.creds.aws.secretAccessKey,
    sessionToken: params.creds.aws.sessionToken,
    headers: baseHeaders,
    body: requestBody,
  });

  const resp = await fetch(url, {
    method: "PATCH",
    headers: fetchHeaders,
    body: requestBody,
  });

  let data: Record<string, unknown>;
  try {
    data = await resp.json() as Record<string, unknown>;
  } catch {
    return {
      ok: false,
      error: params.failureError,
      httpStatus: resp.status,
      hint: spApiHintForHttpStatus(resp.status, true),
    };
  }

  if (!resp.ok) {
    const issues = parseSpApiResponseIssues(data);
    const amazonMessage = firstSpApiErrorMessage(data);
    return {
      ok: false,
      error: params.failureError,
      httpStatus: resp.status,
      hint: spApiHintForHttpStatus(resp.status, true) || amazonMessage,
      issues,
    };
  }

  const issues = parseSpApiResponseIssues(data);

  return {
    ok: true,
    httpStatus: resp.status,
    submissionId: typeof data.submissionId === "string" ? data.submissionId : null,
    submissionStatus: typeof data.status === "string" ? data.status : "INVALID",
    issues,
    rawResponse: data,
  };
}

export async function patchListingsItemValidationPreview(params: {
  creds: AmazonCredentials;
  sellerId: string;
  sellerSku: string;
  marketplaceId: string;
  productType: string;
  patches: PatchOperation[];
}): Promise<PatchListingsResult> {
  return patchListingsItemRequest({
    ...params,
    mode: "VALIDATION_PREVIEW",
    userAgent: "KarryKraze-AmazonPatchPreview/1.0",
    failureError: "sp_api_validation_failed",
  });
}

export async function patchListingsItemLiveUpdate(params: {
  creds: AmazonCredentials;
  sellerId: string;
  sellerSku: string;
  marketplaceId: string;
  productType: string;
  patches: PatchOperation[];
}): Promise<PatchListingsResult> {
  return patchListingsItemRequest({
    ...params,
    userAgent: "KarryKraze-AmazonPatchLive/1.0",
    failureError: "sp_api_patch_failed",
  });
}

export function mapPatchIssues(issues: unknown[]): ReturnType<typeof mapAmazonListingIssues> {
  return mapAmazonListingIssues(
    issues,
    "Amazon reported an issue with this listing update.",
  );
}

export async function applyLocalListingPatchUpdate(
  // deno-lint-ignore no-explicit-any
  client: any,
  listingId: string,
  patch: { price?: number; quantity?: number; title?: string },
  now: string,
) {
  const rowPatch: Record<string, unknown> = { updated_at: now, last_synced_at: now };

  if (patch.price !== undefined) {
    // Keep `price` as the live customer-facing offer from sync — not the patch target.
    rowPatch.price_last_source = "manual";
    rowPatch.price_synced_at = now;
  }
  if (patch.quantity !== undefined) {
    rowPatch.fbm_quantity = patch.quantity;
    rowPatch.quantity_last_source = "manual";
    rowPatch.quantity_synced_at = now;
  }
  if (patch.title !== undefined) {
    rowPatch.amazon_title = patch.title;
  }

  const { error } = await client
    .from("amazon_listings")
    .update(rowPatch)
    .eq("id", listingId);

  if (error) throw new Error("database_error");
}

export function patchSubmissionAccepted(status: string): boolean {
  const normalized = String(status || "").toUpperCase();
  return normalized === "ACCEPTED" || normalized === "VALID";
}
