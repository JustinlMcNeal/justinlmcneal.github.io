// supabase/functions/send-push-notification/index.ts
// Sends web push notifications to subscribed browsers
// Uses the Web Push protocol (VAPID + RFC 8291 encryption)

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  constantTimeEqual,
  isServiceRoleBearer,
  requireAdminJson,
} from "../_shared/amazonAuthUtils.ts";

// Web Push library for Deno
import webpush from "npm:web-push@3.6.7";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
    },
  });
}

/**
 * Accepted callers (Hotfix 2026-12-07, SECURITY-AUDIT F2; kept by Plan 11 phase 3). Anyone else -> 401/403:
 *   1. real service-role bearer: exact SUPABASE_SERVICE_ROLE_KEY (constant-time) or a legacy service-role JWT that
 *      Supabase Auth accepts — stripe-webhook new-order push (target "admin", no theme; never requires a theme).
 *      A forged unsigned {"role":"service_role"} JWT fails both checks -> 401.
 *   2. CRON_SECRET via x-cron-secret or Bearer (constant-time) — brain-ebay-pulse digest; target forced to "admin".
 *   3. a signed-in admin user JWT, verified by Supabase Auth getUser() + is_admin() — settings.html composer,
 *      Brain push-prefs UI (mode "prefs" is admin-only).
 * verify_jwt is false on this function (config.toml), so the gateway checks nothing; this in-code gate is the only guard.
 * An unverified base64 "role" claim never authorizes.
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
async function authorizeCaller(req: Request): Promise<{ denied: Response | null; caller: string }> {
  const authHeader = req.headers.get("authorization") || "";
  if (await isVerifiedServiceRole(authHeader)) return { denied: null, caller: "service_role" };
  if (isCronSecretCaller(req)) return { denied: null, caller: "cron_secret" };
  const guard = await requireAdminJson(
    createClient,
    Deno.env.get("SUPABASE_URL") || "",
    Deno.env.get("SUPABASE_ANON_KEY") || "",
    authHeader,
    "[send-push]",
  );
  if (guard.ok) return { denied: null, caller: "admin" };
  const body = await guard.response.text();
  return {
    denied: new Response(body, {
      status: guard.response.status,
      headers: {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
      },
    }),
    caller: "denied",
  };
}

/**
 * Plan 11 (brain/push-and-chat) phase 3 — Brain theme gate + prefs.
 * Seed themes must match supabase/migrations/20261223_brain_push_prefs.sql.
 * A theme with no row in brain_push_prefs counts as disabled (fail closed).
 */
const BRAIN_PUSH_THEMES = [
  "stock_sync",
  "multi_buy",
  "listing_health",
  "ads",
  "soft_profit",
  "revive",
  "velocity",
  "support",
  "health",
  "experiment",
] as const;
const VALID_TARGETS = ["all", "admin", "customers"];

/** null = untheme'd call (e.g. Stripe order push); string[] = Brain themed call. */
function collectThemes(body: Record<string, unknown>): string[] | null {
  const hasTheme = body.theme !== undefined && body.theme !== null;
  const hasThemes = body.themes !== undefined && body.themes !== null;
  if (!hasTheme && !hasThemes) return null;
  const raw: unknown[] = [];
  if (hasTheme) raw.push(body.theme);
  if (hasThemes) {
    if (Array.isArray(body.themes)) raw.push(...body.themes);
    else raw.push(body.themes);
  }
  const out: string[] = [];
  for (const t of raw) {
    if (typeof t !== "string") continue;
    const v = t.trim();
    if (v && !out.includes(v)) out.push(v);
  }
  return out;
}


/**
 * Public customer push-subscription writes (push_subscriptions lockdown 2026-12-08).
 * anon/authenticated lost UPDATE/DELETE on push_subscriptions, so pwa.js calls these modes instead.
 * Keyed by the browser's own push endpoint (an unguessable URL only that browser holds). Never writes is_admin:
 * a new row gets is_admin=false, an existing row keeps whatever is_admin it has. Never sends a push.
 */
async function handlePublicSubscriptionMode(req: Request, body: Record<string, unknown>): Promise<Response> {
  const sub = body.subscription && typeof body.subscription === "object"
    ? body.subscription as Record<string, unknown>
    : body;
  const endpoint = typeof sub.endpoint === "string" ? sub.endpoint.trim() : "";
  if (!/^https:\/\//i.test(endpoint) || endpoint.length < 20 || endpoint.length > 2048) {
    return json({ error: "invalid endpoint" }, 400);
  }
  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  if (body.mode === "unsubscribe") {
    const { error } = await supabase
      .from("push_subscriptions")
      .update({ is_active: false })
      .eq("endpoint", endpoint);
    if (error) {
      console.error("[send-push] unsubscribe failed:", error.message);
      return json({ error: "unsubscribe_failed" }, 500);
    }
    return json({ success: true, mode: "unsubscribe" });
  }

  const rawKeys = (sub.keys && typeof sub.keys === "object" ? sub.keys : sub) as Record<string, unknown>;
  const p256dh = String(rawKeys.p256dh ?? rawKeys.keys_p256dh ?? "").trim();
  const authKey = String(rawKeys.auth ?? rawKeys.keys_auth ?? "").trim();
  const keyRe = /^[A-Za-z0-9_\-+/=]+$/;
  if (p256dh.length < 20 || p256dh.length > 200 || !keyRe.test(p256dh) ||
      authKey.length < 8 || authKey.length > 100 || !keyRe.test(authKey)) {
    return json({ error: "invalid subscription keys" }, 400);
  }
  const userAgent = (req.headers.get("user-agent") || "").slice(0, 300) || null;
  const now = new Date().toISOString();

  const { data: existing, error: findErr } = await supabase
    .from("push_subscriptions")
    .select("id")
    .eq("endpoint", endpoint)
    .maybeSingle();
  if (findErr) {
    console.error("[send-push] upsert_subscription lookup failed:", findErr.message);
    return json({ error: "subscription_save_failed" }, 500);
  }

  if (existing) {
    const { error } = await supabase
      .from("push_subscriptions")
      .update({ keys_p256dh: p256dh, keys_auth: authKey, user_agent: userAgent, is_active: true, subscribed_at: now })
      .eq("id", existing.id);
    if (error) {
      console.error("[send-push] upsert_subscription refresh failed:", error.message);
      return json({ error: "subscription_save_failed" }, 500);
    }
    return json({ success: true, mode: "upsert_subscription", created: false });
  }

  const { error: insErr } = await supabase
    .from("push_subscriptions")
    .insert({
      endpoint,
      keys_p256dh: p256dh,
      keys_auth: authKey,
      user_agent: userAgent,
      is_active: true,
      is_admin: false,
      subscribed_at: now,
    });
  if (insErr) {
    // Lost a race with a concurrent insert of the same endpoint: refresh it instead (still never touches is_admin).
    if (insErr.code === "23505") {
      const { error } = await supabase
        .from("push_subscriptions")
        .update({ keys_p256dh: p256dh, keys_auth: authKey, user_agent: userAgent, is_active: true, subscribed_at: now })
        .eq("endpoint", endpoint);
      if (!error) return json({ success: true, mode: "upsert_subscription", created: false });
    }
    console.error("[send-push] upsert_subscription insert failed:", insErr.message);
    return json({ error: "subscription_save_failed" }, 500);
  }
  return json({ success: true, mode: "upsert_subscription", created: true });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
      },
    });
  }

  if (req.method !== "POST") {
    return json({ error: "POST required" }, 405);
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON body" }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return json({ error: "JSON object body required" }, 400);
  }

  // push_subscriptions lockdown 2026-12-08: public customer subscription modes (pwa.js opt-in / refresh / unsubscribe).
  // No caller auth beyond the public anon key, because customers are not signed in. They run as the service role
  // inside this function, only ever touch the caller's own endpoint, never write is_admin, and never send a push.
  //   { mode:"upsert_subscription", subscription:{ endpoint, keys:{ p256dh, auth } } } -> insert, or refresh keys + is_active=true
  //   { mode:"unsubscribe", endpoint }                                                 -> is_active=false (row kept)
  if (body.mode === "upsert_subscription" || body.mode === "unsubscribe") {
    return await handlePublicSubscriptionMode(req, body);
  }

  // Accepted callers (see authorizeCaller): service_role bearer, cron secret, admin JWT. Everyone else got 401/403 above.
  const auth = await authorizeCaller(req);
  if (auth.denied) return auth.denied;

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    // service_role client: brain_push_prefs has zero authenticated write grants, so prefs upserts go through here.
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // Plan 11 phase 3: admin-only prefs mode.
    //   { mode:"prefs" }                       -> list all theme prefs
    //   { mode:"prefs", theme, enabled:bool }  -> upsert one theme
    if (body.mode === "prefs") {
      if (auth.caller !== "admin") {
        return json({ error: "prefs mode requires a signed-in admin" }, 403);
      }
      if (body.theme === undefined && body.enabled === undefined) {
        const { data, error } = await supabase
          .from("brain_push_prefs")
          .select("theme, enabled, updated_at")
          .order("theme", { ascending: true });
        if (error) {
          console.error("[send-push] prefs list failed:", error.message);
          return json({ error: "prefs_unavailable" }, 500);
        }
        return json({ success: true, mode: "prefs", prefs: data ?? [], themes: BRAIN_PUSH_THEMES });
      }
      const theme = typeof body.theme === "string" ? body.theme.trim() : "";
      if (!(BRAIN_PUSH_THEMES as readonly string[]).includes(theme)) {
        return json({ error: "unknown theme", themes: BRAIN_PUSH_THEMES }, 400);
      }
      if (typeof body.enabled !== "boolean") {
        return json({ error: "enabled must be a boolean" }, 400);
      }
      const { data, error } = await supabase
        .from("brain_push_prefs")
        .upsert(
          { theme, enabled: body.enabled, updated_at: new Date().toISOString() },
          { onConflict: "theme" },
        )
        .select("theme, enabled, updated_at")
        .single();
      if (error) {
        console.error("[send-push] prefs upsert failed:", error.message);
        return json({ error: "prefs_write_failed" }, 500);
      }
      return json({ success: true, mode: "prefs", pref: data });
    }
    // Plan 11 follow-up: admin-device registration. Browsers must be marked is_admin server-side, because the old
    // client-side PATCH ran with the anon key and is disabled. Admin JWT only (verified by authorizeCaller via
    // auth.getUser() + is_admin()). These modes never send a push.
    //   { mode:"register_admin_device", subscription:{ endpoint, keys:{ p256dh, auth } } } -> upsert is_admin=true
    //   { mode:"admin_device_status", subscription:{ endpoint } }                          -> read-only status
    if (body.mode === "register_admin_device" || body.mode === "admin_device_status") {
      if (auth.caller !== "admin") {
        return json({ error: "admin device modes require a signed-in admin" }, 403);
      }
      const sub = body.subscription && typeof body.subscription === "object" ? body.subscription : body;
      const endpoint = typeof sub.endpoint === "string" ? sub.endpoint.trim() : "";
      if (!/^https:\/\//i.test(endpoint) || endpoint.length < 20 || endpoint.length > 2048) {
        return json({ error: "invalid endpoint" }, 400);
      }
      const countAdminActive = async (): Promise<number> => {
        const { count } = await supabase
          .from("push_subscriptions")
          .select("id", { count: "exact", head: true })
          .eq("is_admin", true)
          .eq("is_active", true);
        return count ?? 0;
      };
      if (body.mode === "admin_device_status") {
        const { data: row, error: rowErr } = await supabase
          .from("push_subscriptions")
          .select("is_admin, is_active")
          .eq("endpoint", endpoint)
          .maybeSingle();
        if (rowErr) {
          console.error("[send-push] device status failed:", rowErr.message);
          return json({ error: "device_status_failed" }, 500);
        }
        return json({
          success: true,
          mode: "admin_device_status",
          known: Boolean(row),
          registered: Boolean(row && row.is_admin === true && row.is_active === true),
          admin_active_count: await countAdminActive(),
        });
      }
      const rawKeys = sub.keys && typeof sub.keys === "object" ? sub.keys : sub;
      const p256dh = String(rawKeys.p256dh ?? rawKeys.keys_p256dh ?? "").trim();
      const authKey = String(rawKeys.auth ?? rawKeys.keys_auth ?? "").trim();
      const keyRe = /^[A-Za-z0-9_\-+/=]+$/;
      if (p256dh.length < 20 || p256dh.length > 200 || !keyRe.test(p256dh) ||
          authKey.length < 8 || authKey.length > 100 || !keyRe.test(authKey)) {
        return json({ error: "invalid subscription keys" }, 400);
      }
      const userAgent = (req.headers.get("user-agent") || "").slice(0, 300) || null;
      const { data: saved, error: saveErr } = await supabase
        .from("push_subscriptions")
        .upsert(
          {
            endpoint,
            keys_p256dh: p256dh,
            keys_auth: authKey,
            user_agent: userAgent,
            is_active: true,
            is_admin: true,
            subscribed_at: new Date().toISOString(),
          },
          { onConflict: "endpoint" },
        )
        .select("is_admin, is_active")
        .single();
      if (saveErr || !saved) {
        console.error("[send-push] register_admin_device failed:", saveErr?.message);
        return json({ error: "register_failed" }, 500);
      }
      return json({
        success: true,
        mode: "register_admin_device",
        registered: saved.is_admin === true && saved.is_active === true,
        admin_active_count: await countAdminActive(),
      });
    }
    if (body.mode !== undefined && body.mode !== null && body.mode !== "send") {
      return json({ error: "unknown mode" }, 400);
    }

    const {
      title = "KARRY KRAZE",
      body: notifBody = "",
      url = "/",
      image = null,
      tag = null,
      actions = null,
    } = body;

    let target: string = typeof body.target === "string" ? body.target : "all"; // 'all' | 'admin' | 'customers'
    if (!VALID_TARGETS.includes(target)) {
      return json({ error: "invalid target" }, 400);
    }

    // Plan 11 phase 3: Brain themed pushes and cron-secret callers always go to admin devices only.
    // Untheme'd calls (Stripe order push: target "admin", no theme) skip the prefs gate entirely.
    const themes = collectThemes(body);
    const forcedAdmin = themes !== null || auth.caller === "cron_secret";
    if (forcedAdmin) target = "admin";

    let enabledThemes: string[] | null = null;
    if (themes !== null) {
      if (themes.length === 0) {
        return json({ success: true, sent: 0, skipped: "theme_disabled", themes });
      }
      const { data: prefs, error: prefsErr } = await supabase
        .from("brain_push_prefs")
        .select("theme, enabled")
        .in("theme", themes);
      if (prefsErr || !Array.isArray(prefs)) {
        console.error("[send-push] brain_push_prefs read failed; skipping themed push");
        return json({ success: true, sent: 0, skipped: "prefs_unavailable", themes });
      }
      enabledThemes = themes.filter((t) => prefs.some((p: any) => p.theme === t && p.enabled === true));
      if (enabledThemes.length === 0) {
        return json({ success: true, sent: 0, skipped: "theme_disabled", themes });
      }
    }

    const vapidPublicKey = Deno.env.get("VAPID_PUBLIC_KEY");
    const vapidPrivateKey = Deno.env.get("VAPID_PRIVATE_KEY");

    if (!vapidPublicKey || !vapidPrivateKey) {
      return json({ error: "VAPID keys not configured" }, 500);
    }

    webpush.setVapidDetails(
      "mailto:admin@karrykraze.com",
      vapidPublicKey,
      vapidPrivateKey
    );

    // Fetch active subscriptions based on target
    let query = supabase
      .from("push_subscriptions")
      .select("id, endpoint, keys_p256dh, keys_auth")
      .eq("is_active", true);

    if (target === "admin") {
      query = query.eq("is_admin", true);
    } else if (target === "customers") {
      query = query.eq("is_admin", false);
    }

    const { data: subscriptions, error: fetchErr } = await query;

    if (fetchErr) {
      console.error("[send-push] Failed to fetch subscriptions:", fetchErr);
      return json({ error: "Failed to fetch subscriptions" }, 500);
    }

    // Hotfix 2026-12-07: dryRun lets trusted callers (and tests) verify auth + targeting
    // without delivering a push or writing push_notifications_log.
    if (body?.dryRun === true) {
      console.log("[send-push] dryRun by", auth.caller, "target:", target, "subscriptions:", subscriptions?.length ?? 0);
      return json({
        success: true,
        dryRun: true,
        caller: auth.caller,
        target,
        forced_admin: forcedAdmin,
        themes: enabledThemes,
        total_subscriptions: subscriptions?.length ?? 0,
        sent: 0,
      });
    }
    if (!subscriptions || subscriptions.length === 0) {
      console.log("[send-push] No active subscriptions found for target:", target);
      return json({ success: true, sent: 0, failed: 0, message: "No subscriptions" });
    }

    const payload = JSON.stringify({
      title,
      body: notifBody,
      url,
      image,
      tag: tag || `kk-${Date.now()}`,
      actions: actions || [
        { action: "open", title: "Open" },
        { action: "dismiss", title: "Dismiss" },
      ],
    });

    let sent = 0;
    let failed = 0;
    const staleIds: string[] = [];

    // Send to all subscriptions in parallel (batches of 10)
    const batchSize = 10;
    for (let i = 0; i < subscriptions.length; i += batchSize) {
      const batch = subscriptions.slice(i, i + batchSize);

      const results = await Promise.allSettled(
        batch.map(async (sub) => {
          const pushSubscription = {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.keys_p256dh,
              auth: sub.keys_auth,
            },
          };

          try {
            await webpush.sendNotification(pushSubscription, payload, {
              TTL: 86400, // 24 hours
              urgency: "normal",
            });
            return { id: sub.id, success: true };
          } catch (err: any) {
            console.error(`[send-push] Failed for ${sub.endpoint.slice(0, 50)}...`, err.statusCode || err.message);

            // 404 or 410 = subscription no longer valid
            if (err.statusCode === 404 || err.statusCode === 410) {
              staleIds.push(sub.id);
            }

            return { id: sub.id, success: false, error: err.statusCode || err.message };
          }
        })
      );

      for (const r of results) {
        if (r.status === "fulfilled" && r.value.success) sent++;
        else failed++;
      }
    }

    // Clean up stale subscriptions
    if (staleIds.length > 0) {
      const { error: delErr } = await supabase
        .from("push_subscriptions")
        .update({ is_active: false })
        .in("id", staleIds);

      if (delErr) {
        console.error("[send-push] Failed to deactivate stale subs:", delErr);
      } else {
        console.log(`[send-push] Deactivated ${staleIds.length} stale subscriptions`);
      }
    }

    // Update last_push_at for successful sends
    if (sent > 0) {
      const successIds = subscriptions
        .filter((s) => !staleIds.includes(s.id))
        .map((s) => s.id);

      if (successIds.length) {
        await supabase
          .from("push_subscriptions")
          .update({ last_push_at: new Date().toISOString() })
          .in("id", successIds);
      }
    }

    // Log the notification
    await supabase.from("push_notifications_log").insert({
      title,
      body: notifBody,
      url,
      image,
      tag: tag || null,
      target,
      sent_count: sent,
      failed_count: failed,
    });

    console.log(`[send-push] Done: ${sent} sent, ${failed} failed, ${staleIds.length} stale`);

    return json({
      success: true,
      sent,
      failed,
      stale_removed: staleIds.length,
      total_subscriptions: subscriptions.length,
    });
  } catch (err) {
    console.error("[send-push] Error:", err);
    return json({ error: String(err) }, 500);
  }
});
