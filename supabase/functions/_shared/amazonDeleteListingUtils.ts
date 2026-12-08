// deleteListingsItem helpers for removing a seller SKU from Amazon.

import type { AmazonCredentials } from "./amazonPtdAuthUtils.ts";
import { spApiDelete } from "./amazonSpApiRequestUtils.ts";

export type DeleteListingsResult =
  | {
    ok: true;
    httpStatus: number;
    submissionId: string | null;
    submissionStatus: string | null;
    rawResponse: Record<string, unknown>;
  }
  | {
    ok: false;
    error: string;
    httpStatus?: number;
    hint?: string;
    rawResponse?: Record<string, unknown>;
  };

export async function deleteListingsItem(params: {
  creds: AmazonCredentials;
  sellerId: string;
  sellerSku: string;
  marketplaceId: string;
}): Promise<DeleteListingsResult> {
  const query = new URLSearchParams({ marketplaceIds: params.marketplaceId });
  const url =
    `${params.creds.endpoint}/listings/2021-08-01/items/${encodeURIComponent(params.sellerId)}/${encodeURIComponent(params.sellerSku)}?${query.toString()}`;

  const result = await spApiDelete(url, params.creds.accessToken, params.creds.aws);
  if (!result.ok) {
    return {
      ok: false,
      error: result.error || "sp_api_delete_failed",
      httpStatus: result.httpStatus,
      hint: result.hint,
      rawResponse: result.data,
    };
  }

  return {
    ok: true,
    httpStatus: result.httpStatus,
    submissionId: typeof result.data.submissionId === "string" ? result.data.submissionId : null,
    submissionStatus: typeof result.data.status === "string" ? result.data.status : null,
    rawResponse: result.data,
  };
}

export async function markLocalListingDeleted(
  // deno-lint-ignore no-explicit-any
  client: any,
  listingId: string,
  now: string,
  note: string,
) {
  await client
    .from("amazon_listings")
    .update({
      listing_status: "inactive",
      listing_status_buyable: false,
      listing_status_discoverable: false,
      fbm_quantity: 0,
      amazon_sku_absent_at: now,
      updated_at: now,
    })
    .eq("id", listingId);

  await client
    .from("amazon_listing_mappings")
    .update({
      mapping_status: "legacy",
      updated_at: now,
      notes: note,
    })
    .eq("amazon_listing_id", listingId)
    .eq("mapping_status", "mapped");
}
