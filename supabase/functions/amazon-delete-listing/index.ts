// amazon-delete-listing — Admin-only deleteListingsItem for abandoned seller SKUs.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeadersJson, json, requireAdminJson, UUID_RE } from "../_shared/amazonAuthUtils.ts";
import {
  deleteListingsItem,
  markLocalListingDeleted,
} from "../_shared/amazonDeleteListingUtils.ts";
import { resolveAmazonCredentials } from "../_shared/amazonPtdAuthUtils.ts";
import { readSyncEnvConfig } from "../_shared/amazonSyncAccountUtils.ts";

const LOG_PREFIX = "[amazon-delete-listing]";

type DeletePayload = {
  amazonListingId?: unknown;
  confirm?: unknown;
};

function parseUuid(value: unknown): string | null {
  if (typeof value !== "string" || !UUID_RE.test(value.trim())) return null;
  return value.trim();
}

Deno.serve(async (req) => {
  console.log(`${LOG_PREFIX} start`);

  if (req.method === "OPTIONS") {
    return new Response("ok", { status: 200, headers: corsHeadersJson });
  }

  if (req.method !== "POST") {
    return json({ ok: false, error: "method_not_allowed" }, 405);
  }

  const liveDeleteDisabled =
    Deno.env.get("AMAZON_ENABLE_LIVE_DELETE") !== "true" &&
    Deno.env.get("AMAZON_ENABLE_LIVE_PATCH") !== "true";

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const syncEnv = readSyncEnvConfig();

  if (
    !supabaseUrl || !supabaseAnonKey || !supabaseServiceKey ||
    !syncEnv.lwaClientId || !syncEnv.lwaClientSecret
  ) {
    return json({ ok: false, error: "server_misconfigured" }, 500);
  }

  const authHeader = req.headers.get("authorization");
  if (!authHeader) {
    return json({ ok: false, error: "unauthorized" }, 401);
  }

  const admin = await requireAdminJson(
    createClient,
    supabaseUrl,
    supabaseAnonKey,
    authHeader,
    LOG_PREFIX,
  );
  if (!admin.ok) return admin.response;

  if (liveDeleteDisabled) {
    return json({ ok: false, error: "live_delete_disabled" }, 403);
  }

  let body: DeletePayload = {};
  try {
    body = (await req.json()) as DeletePayload;
  } catch {
    body = {};
  }

  const listingId = parseUuid(body.amazonListingId);
  if (!listingId || body.confirm !== true) {
    return json({ ok: false, error: "invalid_request" }, 400);
  }

  const serviceClient = createClient(supabaseUrl, supabaseServiceKey);
  const now = new Date().toISOString();

  try {
    const { data: listing, error: listingErr } = await serviceClient
      .from("amazon_listings")
      .select("id, seller_account_id, seller_sku, marketplace_id, asin, listing_status")
      .eq("id", listingId)
      .maybeSingle();

    if (listingErr || !listing) {
      return json({ ok: false, error: "listing_not_found" }, 404);
    }

    const row = listing as Record<string, unknown>;
    const sellerSku = String(row.seller_sku || "").trim();
    const marketplaceId = String(row.marketplace_id || "").trim();
    if (!sellerSku || !marketplaceId) {
      return json({ ok: false, error: "listing_not_deletable" }, 400);
    }

    const credsResult = await resolveAmazonCredentials(
      serviceClient,
      String(row.seller_account_id || ""),
      syncEnv,
    );
    if (!credsResult.ok) {
      return json({ ok: false, error: credsResult.error }, 400);
    }

    const deleteResult = await deleteListingsItem({
      creds: credsResult.creds,
      sellerId: credsResult.creds.account.seller_id,
      sellerSku,
      marketplaceId,
    });

    if (!deleteResult.ok) {
      console.log(
        `${LOG_PREFIX} delete_failed sku=${sellerSku} error=${deleteResult.error} status=${deleteResult.httpStatus}`,
      );
      return json({
        ok: false,
        error: deleteResult.error,
        httpStatus: deleteResult.httpStatus,
        hint: deleteResult.hint,
        sellerSku,
        asin: row.asin ?? null,
      }, 400);
    }

    await markLocalListingDeleted(
      serviceClient,
      listingId,
      now,
      `Deleted via amazon-delete-listing at ${now}`,
    );

    console.log(
      `${LOG_PREFIX} deleted sku=${sellerSku} submissionId=${deleteResult.submissionId} status=${deleteResult.submissionStatus}`,
    );

    return json({
      ok: true,
      amazonListingId: listingId,
      sellerSku,
      asin: row.asin ?? null,
      submissionId: deleteResult.submissionId,
      submissionStatus: deleteResult.submissionStatus,
      httpStatus: deleteResult.httpStatus,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "delete_failed";
    console.log(`${LOG_PREFIX} error=${message}`);
    return json({ ok: false, error: message }, 500);
  }
});
