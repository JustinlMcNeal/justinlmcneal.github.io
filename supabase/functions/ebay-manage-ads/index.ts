// ebay-manage-ads — Promoted Listings General (CPS) MVP
// Actions: ensure_campaign, get_listing_ad, set_listing_ad, remove_listing_ad, sync_listing_ad
// Manual Priority (CPC) actions: list_priority_campaigns, get_priority_campaign, create_priority_campaign,
//   update_priority_campaign, pause_priority_campaign, resume_priority_campaign, end_priority_campaign
import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { isServiceRoleBearer } from "../_shared/amazonAuthUtils.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  corsHeaders,
  createServiceClient,
  getAccessToken,
  EBAY_API,
} from "../_shared/ebayUtils.ts";
import { handlePriorityAction } from "../_shared/ebayPriorityAds.ts";

const MKTG_API = `${EBAY_API}/sell/marketing/v1`;
const DEFAULT_CAMPAIGN_NAME = "KK Promoted General";
const DEFAULT_BID_PCT = 2.0;


// Plan 54 fix (2026-12-14): trusted internal callers. The brain callers send the env service key, which is not a JWT,
// so the old unsigned-claim check refused them with 401 Unauthorized.
function constantTimeEqualStr(a: string, b: string): boolean {

  if (!a || !b || a.length !== b.length) return false;

  let diff = 0;

  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);

  return diff === 0;

}

function isCronSecretCaller(req: Request): boolean {

  const secret = Deno.env.get("CRON_SECRET") || "";

  if (!secret) return false;

  const hdr = (req.headers.get("x-cron-secret") || "").trim();

  if (hdr && constantTimeEqualStr(hdr, secret)) return true;

  const auth = req.headers.get("authorization") || "";

  const bearer = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";

  return !!bearer && constantTimeEqualStr(bearer, secret);

}



async function isVerifiedServiceRole(authHeader: string | null): Promise<boolean> {

  if (isServiceRoleBearer(authHeader)) return true;

  if (!authHeader?.toLowerCase().startsWith("bearer ")) return false;

  const token = authHeader.slice(7).trim();

  const parts = token.split(".");

  if (parts.length !== 3) return false;

  try {

    const payload = parts[1].replace(/-/g, "+").replace(/_/g, "/");

    const padded = payload + "=".repeat((4 - (payload.length % 4)) % 4);

    const parsed = JSON.parse(atob(padded)) as { role?: string };

    if (parsed.role !== "service_role") return false;

  } catch {

    return false;

  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";

  if (!supabaseUrl) return false;

  try {

    const resp = await fetch(`${supabaseUrl}/auth/v1/admin/users?page=1&per_page=1`, {

      headers: { Authorization: `Bearer ${token}`, apikey: token },

    });

    return resp.status === 200;

  } catch {

    return false;

  }

}

function decodeJwtRole(authHeader: string | null): string | null {
  if (!authHeader?.toLowerCase().startsWith("bearer ")) return null;
  const token = authHeader.slice(7).trim();
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const payload = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = payload + "=".repeat((4 - (payload.length % 4)) % 4);
    const parsed = JSON.parse(atob(padded)) as { role?: string };
    return parsed.role || null;
  } catch {
    return null;
  }
}

async function ebayFetch(
  token: string,
  method: string,
  url: string,
  body?: unknown,
): Promise<{ ok: boolean; status: number; data: unknown; headers: Headers }> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    Accept: "application/json",
    "Accept-Language": "en-US",
    "X-EBAY-C-MARKETPLACE-ID": "EBAY_US",
  };
  if (body) {
    headers["Content-Type"] = "application/json";
    headers["Content-Language"] = "en-US";
  }
  const resp = await fetch(url, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (resp.status === 204) {
    return { ok: true, status: 204, data: null, headers: resp.headers };
  }
  const text = await resp.text();
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    data = { rawResponse: text.slice(0, 500) };
  }
  if (!resp.ok) {
    console.error(`[ebay-ads] ${method} ${url} → ${resp.status}:`, text.slice(0, 500));
  }
  return { ok: resp.ok, status: resp.status, data, headers: resp.headers };
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: corsHeaders });
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function normalizeBidPct(raw: unknown, fallback = DEFAULT_BID_PCT): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  // eBay: single decimal precision, min 2.0, max 100.0
  const clamped = Math.min(100, Math.max(2, n));
  return Math.round(clamped * 10) / 10;
}

function bidPctString(pct: number): string {
  return pct.toFixed(1);
}

function campaignIdFromLocation(headers: Headers, data: unknown): string | null {
  const loc = headers.get("Location") || headers.get("location");
  if (loc) {
    const part = loc.split("/").filter(Boolean).pop();
    if (part) return part;
  }
  const rec = asRecord(data);
  if (rec?.campaignId != null) return String(rec.campaignId);
  return null;
}

async function loadConfig(supabase: ReturnType<typeof createServiceClient>) {
  const { data, error } = await supabase
    .from("ebay_marketing_config")
    .select("id, campaign_id, campaign_name, default_bid_pct")
    .eq("id", 1)
    .maybeSingle();
  if (error) throw error;
  return {
    campaignId: (data?.campaign_id as string | null) || null,
    campaignName: (data?.campaign_name as string) || DEFAULT_CAMPAIGN_NAME,
    defaultBidPct: normalizeBidPct(data?.default_bid_pct, DEFAULT_BID_PCT),
  };
}

async function saveCampaignId(
  supabase: ReturnType<typeof createServiceClient>,
  campaignId: string,
  campaignName: string,
) {
  const { error } = await supabase.from("ebay_marketing_config").upsert({
    id: 1,
    campaign_id: campaignId,
    campaign_name: campaignName,
    updated_at: new Date().toISOString(),
  });
  if (error) throw error;
}

async function clearProductAd(
  supabase: ReturnType<typeof createServiceClient>,
  productCode: string | null | undefined,
) {
  if (!productCode) return;
  await supabase
    .from("products")
    .update({
      ebay_ad_id: null,
      ebay_ad_rate_pct: null,
      ebay_ad_synced_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("code", productCode);
}

async function persistProductAd(
  supabase: ReturnType<typeof createServiceClient>,
  productCode: string | null | undefined,
  adId: string | null,
  bidPct: number | null,
) {
  if (!productCode) return;
  await supabase
    .from("products")
    .update({
      ebay_ad_id: adId,
      ebay_ad_rate_pct: bidPct,
      ebay_ad_synced_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("code", productCode);
}

type AdInfo = {
  adId: string;
  listingId: string;
  bidPercentage: number | null;
  campaignId: string;
  campaignName?: string | null;
  adRateStrategy?: string | null;
};

function parseAd(
  raw: unknown,
  campaignId: string,
  campaignName?: string | null,
  adRateStrategy?: string | null,
): AdInfo | null {
  const rec = asRecord(raw);
  if (!rec) return null;
  const adId = rec.adId != null ? String(rec.adId) : null;
  const listingId = rec.listingId != null ? String(rec.listingId) : null;
  if (!adId || !listingId) return null;
  const bidRaw = rec.bidPercentage ?? asRecord(rec.bid)?.bidPercentage;
  const bidPercentage = bidRaw != null && Number.isFinite(Number(bidRaw))
    ? normalizeBidPct(bidRaw)
    : null;
  return {
    adId,
    listingId,
    bidPercentage,
    campaignId,
    campaignName: campaignName || null,
    adRateStrategy: adRateStrategy || null,
  };
}

async function findAdForListing(
  accessToken: string,
  campaignId: string,
  listingId: string,
  campaignName?: string | null,
  adRateStrategy?: string | null,
): Promise<AdInfo | null> {
  const url =
    `${MKTG_API}/ad_campaign/${encodeURIComponent(campaignId)}/ad` +
    `?listing_ids=${encodeURIComponent(listingId)}&limit=20`;
  const result = await ebayFetch(accessToken, "GET", url);
  if (!result.ok) {
    const all = await ebayFetch(
      accessToken,
      "GET",
      `${MKTG_API}/ad_campaign/${encodeURIComponent(campaignId)}/ad?limit=200`,
    );
    if (!all.ok) return null;
    const ads = (asRecord(all.data)?.ads as unknown[]) || [];
    for (const a of ads) {
      const parsed = parseAd(a, campaignId, campaignName, adRateStrategy);
      if (parsed?.listingId === listingId) return parsed;
    }
    return null;
  }
  const ads = (asRecord(result.data)?.ads as unknown[]) || [];
  for (const a of ads) {
    const parsed = parseAd(a, campaignId, campaignName, adRateStrategy);
    if (parsed?.listingId === listingId) return parsed;
  }
  return parseAd(result.data, campaignId, campaignName, adRateStrategy);
}

/** Search all non-ended campaigns — listings can already be promoted outside KK campaign. */
async function findAdAcrossCampaigns(
  accessToken: string,
  listingId: string,
): Promise<AdInfo | null> {
  const campaigns = await listCampaigns(accessToken);
  for (const c of campaigns) {
    const status = String(c.campaignStatus || "");
    if (status === "ENDED") continue;
    const campaignId = c.campaignId != null ? String(c.campaignId) : "";
    if (!campaignId) continue;
    const strategy = asRecord(c.fundingStrategy);
    const adRateStrategy = strategy?.adRateStrategy != null
      ? String(strategy.adRateStrategy)
      : null;
    const found = await findAdForListing(
      accessToken,
      campaignId,
      listingId,
      c.campaignName != null ? String(c.campaignName) : null,
      adRateStrategy,
    );
    if (found) return found;
  }
  return null;
}

function isAlreadyExistsError(data: unknown): boolean {
  const text = JSON.stringify(data || "");
  return /already exists|errorId":35036/i.test(text);
}

function isDynamicRateUnsupportedError(data: unknown): boolean {
  const text = JSON.stringify(data || "");
  return /errorId":35113|adRateStrategy is DYNAMIC/i.test(text);
}

async function deleteAd(
  accessToken: string,
  campaignId: string,
  adId: string,
): Promise<void> {
  const del = await ebayFetch(
    accessToken,
    "DELETE",
    `${MKTG_API}/ad_campaign/${encodeURIComponent(campaignId)}/ad/${encodeURIComponent(adId)}`,
  );
  if (!del.ok && del.status !== 404) {
    throw new Error(`Remove ad failed (${del.status}): ${JSON.stringify(del.data)}`);
  }
}

async function createAdOnCampaign(
  accessToken: string,
  campaignId: string,
  listingId: string,
  bidPercentage: number,
): Promise<{ ok: boolean; status: number; data: unknown; headers: Headers; adId: string | null }> {
  let create = await ebayFetch(
    accessToken,
    "POST",
    `${MKTG_API}/ad_campaign/${encodeURIComponent(campaignId)}/ad`,
    { listingId, bidPercentage: bidPctString(bidPercentage) },
  );

  if (!create.ok && !isAlreadyExistsError(create.data)) {
    create = await ebayFetch(
      accessToken,
      "POST",
      `${MKTG_API}/ad_campaign/${encodeURIComponent(campaignId)}/bulk_create_ads_by_listing_id`,
      {
        requests: [{ listingId, bidPercentage: bidPctString(bidPercentage) }],
      },
    );
  }

  let adId: string | null = null;
  const rec = asRecord(create.data);
  if (rec?.adId != null) adId = String(rec.adId);
  const responses = (rec?.responses as unknown[]) || [];
  if (!adId && responses.length) {
    const first = asRecord(responses[0]);
    if (first?.adId != null) adId = String(first.adId);
  }
  if (!adId) {
    const loc = create.headers.get("Location") || create.headers.get("location");
    if (loc) adId = loc.split("/").filter(Boolean).pop() || null;
  }
  if (!adId && (create.ok || isAlreadyExistsError(create.data))) {
    const found = await findAdForListing(accessToken, campaignId, listingId);
    adId = found?.adId || null;
  }

  return {
    ok: create.ok || isAlreadyExistsError(create.data),
    status: create.status,
    data: create.data,
    headers: create.headers,
    adId,
  };
}

async function listCampaigns(accessToken: string): Promise<Record<string, unknown>[]> {
  const campaigns: Record<string, unknown>[] = [];
  let offset = 0;
  for (let page = 0; page < 10; page++) {
    const result = await ebayFetch(
      accessToken,
      "GET",
      `${MKTG_API}/ad_campaign?limit=50&offset=${offset}`,
    );
    if (!result.ok) break;
    const batch = (asRecord(result.data)?.campaigns as unknown[]) || [];
    for (const c of batch) {
      const rec = asRecord(c);
      if (rec) campaigns.push(rec);
    }
    if (batch.length < 50) break;
    offset += batch.length;
  }
  return campaigns;
}

async function ensureCampaign(
  accessToken: string,
  supabase: ReturnType<typeof createServiceClient>,
): Promise<{ campaignId: string; campaignName: string; created: boolean }> {
  const cfg = await loadConfig(supabase);

  if (cfg.campaignId) {
    const existing = await ebayFetch(
      accessToken,
      "GET",
      `${MKTG_API}/ad_campaign/${encodeURIComponent(cfg.campaignId)}`,
    );
    if (existing.ok) {
      const status = String(asRecord(existing.data)?.campaignStatus || "");
      if (status === "RUNNING" || status === "SCHEDULED" || status === "PAUSED") {
        return { campaignId: cfg.campaignId, campaignName: cfg.campaignName, created: false };
      }
    }
  }

  // Find by name among seller campaigns (prefer RUNNING CPS)
  const campaigns = await listCampaigns(accessToken);
  const named = campaigns.filter((c) => String(c.campaignName || "") === cfg.campaignName);
  const usable = named.find((c) => {
    const st = String(c.campaignStatus || "");
    const model = String(asRecord(c.fundingStrategy)?.fundingModel || "");
    return (st === "RUNNING" || st === "SCHEDULED" || st === "PAUSED") &&
      (model === "COST_PER_SALE" || !model);
  }) || named.find((c) => {
    const st = String(c.campaignStatus || "");
    return st === "RUNNING" || st === "SCHEDULED" || st === "PAUSED";
  });

  if (usable?.campaignId != null) {
    const campaignId = String(usable.campaignId);
    await saveCampaignId(supabase, campaignId, cfg.campaignName);
    return { campaignId, campaignName: cfg.campaignName, created: false };
  }

  const startDate = new Date();
  // Slightly in the past avoids "start must be in future" vs clock skew; eBay accepts near-now.
  startDate.setMinutes(startDate.getMinutes() - 1);
  const endDate = new Date(startDate);
  endDate.setFullYear(endDate.getFullYear() + 1);

  const payload = {
    campaignName: cfg.campaignName,
    startDate: startDate.toISOString(),
    endDate: endDate.toISOString(),
    marketplaceId: "EBAY_US",
    fundingStrategy: {
      fundingModel: "COST_PER_SALE",
      adRateStrategy: "FIXED",
      bidPercentage: bidPctString(cfg.defaultBidPct),
    },
  };

  const created = await ebayFetch(accessToken, "POST", `${MKTG_API}/ad_campaign`, payload);
  if (!created.ok) {
    if (created.status === 403) {
      throw new Error(
        "Promoted Listings API access denied (403). Enable sell.marketing on the eBay developer keyset, then reconnect eBay in Admin → Settings (re-consent). Also confirm the seller is eligible for Promoted Listings General in Seller Hub.",
      );
    }
    throw new Error(`Create campaign failed (${created.status}): ${JSON.stringify(created.data)}`);
  }
  const campaignId = campaignIdFromLocation(created.headers, created.data);
  if (!campaignId) {
    throw new Error("Create campaign succeeded but no campaignId returned");
  }

  // General campaigns usually start RUNNING/SCHEDULED; launch if still DRAFT.
  const after = await ebayFetch(
    accessToken,
    "GET",
    `${MKTG_API}/ad_campaign/${encodeURIComponent(campaignId)}`,
  );
  const status = String(asRecord(after.data)?.campaignStatus || "");
  if (status === "DRAFT") {
    const launch = await ebayFetch(
      accessToken,
      "POST",
      `${MKTG_API}/ad_campaign/${encodeURIComponent(campaignId)}/launch`,
    );
    if (!launch.ok) {
      console.warn("[ebay-ads] launch campaign failed:", launch.status, launch.data);
    }
  }

  await saveCampaignId(supabase, campaignId, cfg.campaignName);
  return { campaignId, campaignName: cfg.campaignName, created: true };
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const authHeader = req.headers.get("authorization");
  if (!authHeader && !req.headers.get("x-cron-secret")) return json({ error: "Unauthorized" }, 401);
  // Plan 54 fix: exact env service key, verified legacy service_role JWT, or the cron secret. Unsigned role claims are not trusted.
  const trustedCaller = isCronSecretCaller(req) || await isVerifiedServiceRole(authHeader);
  if (!trustedCaller) {
  if (!authHeader) return json({ error: "Unauthorized" }, 401);
    const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") || "";
    const caller = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userErr } = await caller.auth.getUser();
    if (userErr || !userData?.user) return json({ error: "Unauthorized" }, 401);
    const { data: isAdmin, error: adminErr } = await caller.rpc("is_admin");
    if (adminErr || !isAdmin) return json({ error: "Forbidden" }, 403);
  }

  try {
    const supabase = createServiceClient();
    const accessToken = await getAccessToken(supabase);
    const body = await req.json();
    const { action } = body;

    // Manual, on-demand Promoted Listings Priority (CPC) actions; not used by any automation.
    const priority = await handlePriorityAction(action, body, accessToken);
    if (priority) return json(priority.body, priority.status);

    if (action === "ensure_campaign") {
      const result = await ensureCampaign(accessToken, supabase);
      return json({ success: true, ...result });
    }

    if (action === "get_listing_ad") {
      const listingId = String(body.listingId || "").trim();
      const productCode = typeof body.productCode === "string" ? body.productCode.trim() : null;
      if (!listingId) throw new Error("listingId is required");

      const ad = await findAdAcrossCampaigns(accessToken, listingId);
      if (productCode) {
        if (ad) await persistProductAd(supabase, productCode, ad.adId, ad.bidPercentage);
        else await clearProductAd(supabase, productCode);
      }
      return json({
        success: true,
        promoted: !!ad,
        adId: ad?.adId || null,
        bidPercentage: ad?.bidPercentage ?? null,
        campaignId: ad?.campaignId || null,
        campaignName: ad?.campaignName || null,
        listingId,
      });
    }

    if (action === "sync_listing_ad") {
      const listingId = String(body.listingId || "").trim();
      const productCode = typeof body.productCode === "string" ? body.productCode.trim() : null;
      if (!listingId) throw new Error("listingId is required");
      if (!productCode) throw new Error("productCode is required");

      await ensureCampaign(accessToken, supabase);
      const ad = await findAdAcrossCampaigns(accessToken, listingId);
      if (ad) await persistProductAd(supabase, productCode, ad.adId, ad.bidPercentage);
      else await clearProductAd(supabase, productCode);

      return json({
        success: true,
        promoted: !!ad,
        adId: ad?.adId || null,
        bidPercentage: ad?.bidPercentage ?? null,
        campaignId: ad?.campaignId || null,
        campaignName: ad?.campaignName || null,
        listingId,
        productCode,
      });
    }

    if (action === "set_listing_ad") {
      const listingId = String(body.listingId || "").trim();
      const productCode = typeof body.productCode === "string" ? body.productCode.trim() : null;
      const bidPercentage = normalizeBidPct(body.bidPercentage);
      if (!listingId) throw new Error("listingId is required");

      const ensured = await ensureCampaign(accessToken, supabase);
      let existing = await findAdAcrossCampaigns(accessToken, listingId);
      let migratedFrom: { campaignId: string; campaignName: string | null } | null = null;

      // FIXED campaigns: update bid in place. DYNAMIC: cannot set bid — migrate to KK FIXED.
      if (existing && String(existing.adRateStrategy || "").toUpperCase() !== "DYNAMIC") {
        const upd = await ebayFetch(
          accessToken,
          "POST",
          `${MKTG_API}/ad_campaign/${encodeURIComponent(existing.campaignId)}/ad/${encodeURIComponent(existing.adId)}/update_bid`,
          { bidPercentage: bidPctString(bidPercentage) },
        );
        if (upd.ok) {
          await persistProductAd(supabase, productCode, existing.adId, bidPercentage);
          return json({
            success: true,
            created: false,
            updated: true,
            migrated: false,
            adId: existing.adId,
            bidPercentage,
            campaignId: existing.campaignId,
            campaignName: existing.campaignName || null,
            listingId,
          });
        }
        if (!isDynamicRateUnsupportedError(upd.data)) {
          throw new Error(`Update bid failed (${upd.status}): ${JSON.stringify(upd.data)}`);
        }
        // Fall through to migrate
      }

      if (existing) {
        await deleteAd(accessToken, existing.campaignId, existing.adId);
        migratedFrom = {
          campaignId: existing.campaignId,
          campaignName: existing.campaignName || null,
        };
        existing = null;
      }

      const created = await createAdOnCampaign(
        accessToken,
        ensured.campaignId,
        listingId,
        bidPercentage,
      );

      if (!created.adId) {
        // Race: another campaign still owns the listing
        existing = await findAdAcrossCampaigns(accessToken, listingId);
        if (existing && existing.campaignId !== ensured.campaignId) {
          await deleteAd(accessToken, existing.campaignId, existing.adId);
          const retry = await createAdOnCampaign(
            accessToken,
            ensured.campaignId,
            listingId,
            bidPercentage,
          );
          if (retry.adId) {
            await persistProductAd(supabase, productCode, retry.adId, bidPercentage);
            return json({
              success: true,
              created: true,
              updated: false,
              migrated: true,
              migratedFrom,
              adId: retry.adId,
              bidPercentage,
              campaignId: ensured.campaignId,
              campaignName: ensured.campaignName,
              listingId,
            });
          }
        }
        throw new Error(
          created.ok
            ? "Create ad succeeded but no adId returned"
            : `Create ad failed (${created.status}): ${JSON.stringify(created.data)}`,
        );
      }

      await persistProductAd(supabase, productCode, created.adId, bidPercentage);
      return json({
        success: true,
        created: true,
        updated: false,
        migrated: !!migratedFrom,
        migratedFrom,
        adId: created.adId,
        bidPercentage,
        campaignId: ensured.campaignId,
        campaignName: ensured.campaignName,
        listingId,
      });
    }

    if (action === "remove_listing_ad") {
      const listingId = String(body.listingId || "").trim();
      const productCode = typeof body.productCode === "string" ? body.productCode.trim() : null;
      const adIdIn = typeof body.adId === "string" ? body.adId.trim() : "";
      if (!listingId && !adIdIn) throw new Error("listingId or adId is required");

      let found = listingId ? await findAdAcrossCampaigns(accessToken, listingId) : null;
      let adId = adIdIn || found?.adId || "";
      let campaignId = found?.campaignId || "";

      if (!adId) {
        await clearProductAd(supabase, productCode);
        return json({ success: true, removed: false, reason: "ad_not_found" });
      }
      if (!campaignId) {
        const cfg = await loadConfig(supabase);
        campaignId = cfg.campaignId || "";
      }
      if (!campaignId) {
        await clearProductAd(supabase, productCode);
        return json({ success: true, removed: false, reason: "no_campaign" });
      }

      await deleteAd(accessToken, campaignId, adId);

      await clearProductAd(supabase, productCode);
      return json({
        success: true,
        removed: true,
        adId,
        campaignId,
        campaignName: found?.campaignName || null,
        listingId: listingId || null,
      });
    }

    throw new Error(`Unknown action: ${action}`);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[ebay-ads] error:", message);
    return json({ success: false, error: message }, 500);
  }
});
