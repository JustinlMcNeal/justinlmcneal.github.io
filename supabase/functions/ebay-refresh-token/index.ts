// ebay-refresh-token — Refresh eBay access token (access_token expires every 2h)
// Hotfix 2026-12-07: use the built-in Deno.serve (same as send-push-notification) instead of
// deno.land/std serve, which the Supabase bundler could not fetch (deno.land 429).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  constantTimeEqual,
  isServiceRoleBearer,
  requireAdminJson,
} from "../_shared/amazonAuthUtils.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Authorization, apikey, x-client-info",
  "Content-Type": "application/json",
};

/**
 * Hotfix 2026-12-07 (SECURITY-AUDIT F1): every path (statusOnly and refresh) needs a trusted caller:
 *   1. the exact SUPABASE_SERVICE_ROLE_KEY bearer (constant-time; server-side functions/scripts),
 *   2. CRON_SECRET via x-cron-secret or Bearer (constant-time; pg_cron / server jobs),
 *   3. a signed-in admin user JWT, verified by Supabase Auth getUser() + is_admin() (settings.html).
 * An unverified base64 "role" claim (the old local decodeJwtRole) never authorizes.
 */
function isCronSecretCaller(req: Request): boolean {
  const secret = Deno.env.get("CRON_SECRET") || "";
  if (!secret) return false;
  if (constantTimeEqual(req.headers.get("x-cron-secret"), secret)) return true;
  const auth = req.headers.get("authorization") || "";
  if (!auth.toLowerCase().startsWith("bearer ")) return false;
  return constantTimeEqual(auth.slice(7).trim(), secret);
}

/**
 * Service-role check that also accepts the legacy service_role JWT.
 * Supabase now injects the new sb_secret_... key as SUPABASE_SERVICE_ROLE_KEY inside Edge Functions,
 * while server-side callers (stripe-webhook) and local scripts still send the legacy JWT service key.
 * 1. exact constant-time match with the injected key, else
 * 2. ask Supabase Auth: only a real service-role credential gets HTTP 200 from GET /auth/v1/admin/users
 *    (anon key -> 403, forged unsigned JWT -> 401, cron secret -> 401; verified live 2026-12-07).
 */
async function isVerifiedServiceRole(authHeader: string | null): Promise<boolean> {
  if (isServiceRoleBearer(authHeader)) return true;
  const auth = authHeader || "";
  if (!auth.toLowerCase().startsWith("bearer ")) return false;
  const token = auth.slice(7).trim();
  if (!token) return false;
  const supabaseUrl = (Deno.env.get("SUPABASE_URL") || "").replace(/\/$/, "");
  if (!supabaseUrl) return false;
  try {
    const resp = await fetch(`${supabaseUrl}/auth/v1/admin/users?page=1&per_page=1`, {
      method: "GET",
      headers: { apikey: token, Authorization: `Bearer ${token}` },
    });
    await resp.arrayBuffer();
    return resp.status === 200;
  } catch {
    return false;
  }
}
async function authorizeCaller(req: Request): Promise<Response | null> {
  const authHeader = req.headers.get("authorization") || "";
  if (isCronSecretCaller(req) || await isVerifiedServiceRole(authHeader)) return null;
  const guard = await requireAdminJson(
    createClient,
    Deno.env.get("SUPABASE_URL") || "",
    Deno.env.get("SUPABASE_ANON_KEY") || "",
    authHeader,
    "[ebay-refresh]",
  );
  if (guard.ok) return null;
  // Re-wrap so the 401/403 carries this function's CORS headers.
  const body = await guard.response.text();
  return new Response(body, { status: guard.response.status, headers: corsHeaders });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const denied = await authorizeCaller(req);
  if (denied) return denied;

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || "";
    const supabase = createClient(supabaseUrl, serviceKey);

    let statusOnly = false;
    try {
      const body = await req.json();
      statusOnly = !!body?.statusOnly;
    } catch {
      /* empty body ok for refresh */
    }

    // Read-only connection status (no token secrets). Admin, service key, or cron secret only.
    if (statusOnly) {
      // Caller already authorized at the top of the handler (hotfix 2026-12-07).
      const { data: row } = await supabase
        .from("marketplace_tokens")
        .select("token_expires_at, updated_at, extra")
        .eq("platform", "ebay")
        .maybeSingle();

      const connected = !!(row && (row.extra?.connected || row.token_expires_at));
      return new Response(
        JSON.stringify({
          success: true,
          connected,
          expires_at: row?.token_expires_at || null,
          updated_at: row?.updated_at || null,
        }),
        { headers: corsHeaders },
      );
    }

    // Get stored refresh token
    const { data: tokenRow, error: fetchErr } = await supabase
      .from("marketplace_tokens")
      .select("*")
      .eq("platform", "ebay")
      .single();

    if (fetchErr || !tokenRow?.refresh_token) {
      return new Response(
        JSON.stringify({ success: false, error: "eBay not connected" }),
        { status: 400, headers: corsHeaders }
      );
    }

    const clientId = Deno.env.get("EBAY_CLIENT_ID") || "";
    const clientSecret = Deno.env.get("EBAY_CLIENT_SECRET") || "";
    const basicAuth = btoa(`${clientId}:${clientSecret}`);

    const baseScopes = [
      "https://api.ebay.com/oauth/api_scope",
      "https://api.ebay.com/oauth/api_scope/sell.fulfillment",
      "https://api.ebay.com/oauth/api_scope/sell.inventory",
      "https://api.ebay.com/oauth/api_scope/sell.finances",
      "https://api.ebay.com/oauth/api_scope/sell.account",
      "https://api.ebay.com/oauth/api_scope/sell.account.readonly",
    ];
    const marketingScope = "https://api.ebay.com/oauth/api_scope/sell.marketing";
    const analyticsScope =
      "https://api.ebay.com/oauth/api_scope/sell.analytics.readonly";

    async function refreshWithScopes(scopes: string[]) {
      const tokenResp = await fetch(
        "https://api.ebay.com/identity/v1/oauth2/token",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            Authorization: `Basic ${basicAuth}`,
          },
          body: new URLSearchParams({
            grant_type: "refresh_token",
            refresh_token: tokenRow.refresh_token,
            scope: scopes.join(" "),
          }),
        },
      );
      const tokenData = await tokenResp.json();
      return { ok: tokenResp.ok, tokenData };
    }

    // Prefer full scopes; fall back if the stored refresh token was minted without them.
    const scopeAttempts = [
      [...baseScopes, marketingScope, analyticsScope],
      [...baseScopes, marketingScope],
      baseScopes,
    ];
    let ok = false;
    let tokenData: Record<string, unknown> = {};
    for (const scopes of scopeAttempts) {
      ({ ok, tokenData } = await refreshWithScopes(scopes));
      if (ok && !tokenData.error) break;
      const desc = String(tokenData.error_description || tokenData.error || "");
      if (!/scope/i.test(desc)) break;
      console.warn(
        "[ebay-refresh] scope set rejected; retrying with fewer scopes:",
        scopes.length,
      );
    }

    if (!ok || tokenData.error) {
      console.error("[ebay-refresh] Refresh failed:", JSON.stringify(tokenData));
      return new Response(
        JSON.stringify({
          success: false,
          error: tokenData.error_description || "Refresh failed",
        }),
        { status: 400, headers: corsHeaders }
      );
    }

    // Update access token (refresh token doesn't change on refresh)
    const expiresAt = new Date(
      Date.now() + (tokenData.expires_in || 7200) * 1000
    ).toISOString();

    const { error: updateErr } = await supabase
      .from("marketplace_tokens")
      .update({
        access_token: tokenData.access_token,
        token_expires_at: expiresAt,
        updated_at: new Date().toISOString(),
      })
      .eq("platform", "ebay");

    if (updateErr) {
      console.error("[ebay-refresh] DB update error:", updateErr.message);
    }

    console.log("[ebay-refresh] Token refreshed, expires at", expiresAt);

    return new Response(
      JSON.stringify({
        success: true,
        // Hotfix 2026-12-07: the raw eBay access token is no longer returned. Callers read
        // it server-side from marketplace_tokens (which this function updates above).
        expires_at: expiresAt,
      }),
      { headers: corsHeaders }
    );
  } catch (err: unknown) {
    console.error("[ebay-refresh] Error:", err instanceof Error ? err.message : String(err));
    return new Response(
      JSON.stringify({ success: false, error: err instanceof Error ? err.message : String(err) }),
      { status: 500, headers: corsHeaders }
    );
  }
});
