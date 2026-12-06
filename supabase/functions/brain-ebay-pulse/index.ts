// brain-ebay-pulse — KK Brain eBay Pulse v1 (sense → propose email; actionable gate).
// mode:"store" (brain/03-notifications phase 3) writes today's items to brain_notifications
// for the admin bell; dry_run:true returns the rows without writing. Email path is parked/unchanged.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeadersJson, json, requireAdminJson } from "../_shared/amazonAuthUtils.ts";
import { runAllSensors } from "../_shared/brainPulseSensors.ts";
import {
  buildNotificationRows,
  buildPulsePackage,
  easternDateKey,
  formatPulseHtml,
  formatPulseText,
  pulseEmailConfigured,
  pulseEmailTo,
  sendPulseEmail,
  shouldSendPulse,
} from "../_shared/brainPulseUtils.ts";

const LOG_PREFIX = "[brain-ebay-pulse]";

type Mode = "preview" | "send" | "store";

/** Cron auth: x-cron-secret header or Bearer CRON_SECRET (same contract as other digests). */
function requireCronSecret(req: Request): boolean {
  const secret = Deno.env.get("CRON_SECRET");
  if (!secret) return false;
  if (req.headers.get("x-cron-secret") === secret) return true;
  return (req.headers.get("authorization") || "") === `Bearer ${secret}`;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { status: 200, headers: corsHeadersJson });
  }
  if (req.method !== "POST") {
    return json({ ok: false, error: "method_not_allowed" }, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const cronSecret = Deno.env.get("CRON_SECRET");

  if (!supabaseUrl || !supabaseAnonKey || !supabaseServiceKey) {
    return json({ ok: false, error: "server_misconfigured" }, 500);
  }

  const isCron = Boolean(cronSecret && requireCronSecret(req));
  if (!isCron) {
    const authHeader = req.headers.get("authorization") || "";
    const admin = await requireAdminJson(
      createClient,
      supabaseUrl,
      supabaseAnonKey,
      authHeader,
      LOG_PREFIX,
    );
    if (!admin.ok) return admin.response;
  }

  let mode: Mode = "preview";
  let confirm = false;
  let dryRun = false;
  try {
    const body = await req.json();
    mode = body?.mode === "send" ? "send" : body?.mode === "store" ? "store" : "preview";
    confirm = Boolean(body?.confirm);
    dryRun = body?.dry_run === true;
  } catch {
    // empty body = preview
  }

  const service = createClient(supabaseUrl, supabaseServiceKey);
  let items;
  try {
    items = await runAllSensors(service);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error(LOG_PREFIX, "sensors_failed", msg);
    return json({ ok: false, error: "sensors_failed", detail: msg }, 500);
  }

  const pkg = buildPulsePackage(items);

  // brain/03-notifications phase 3 — store today's items for the admin bell (no email, no eBay).
  if (mode === "store") {
    const createdForDate = easternDateKey(new Date(pkg.generatedAtIso));
    const rows = buildNotificationRows(pkg, createdForDate);

    if (dryRun) {
      // Read-only check of which keys already exist (re-run safety). Table may not exist yet.
      let alreadyStored: string[] = [];
      let existingCheck = rows.length ? "ok" : "skipped_no_rows";
      if (rows.length) {
        const { data, error } = await service
          .from("brain_notifications")
          .select("dedupe_key")
          .in("dedupe_key", rows.map((r) => r.dedupe_key));
        if (error) {
          existingCheck = `unavailable:${error.message}`;
        } else {
          alreadyStored = (data || []).map((r: { dedupe_key: string }) => r.dedupe_key);
        }
      }
      const stored = new Set(alreadyStored);
      return json({
        ok: true,
        mode: "store",
        dry_run: true,
        created_for_date: createdForDate,
        actionable: pkg.actionable,
        row_count: rows.length,
        would_write: rows.filter((r) => !stored.has(r.dedupe_key)).length,
        already_stored: alreadyStored,
        existing_check: existingCheck,
        rows,
      });
    }

    // Empty or non-actionable day writes nothing.
    if (rows.length === 0) {
      return json({
        ok: true,
        mode: "store",
        dry_run: false,
        created_for_date: createdForDate,
        written: 0,
        skipped: "not_actionable",
      });
    }

    // ignoreDuplicates => ON CONFLICT (dedupe_key) DO NOTHING: re-runs add no duplicates
    // and never reset dismissed_at / acted_at on rows Justin already handled.
    const { data, error } = await service
      .from("brain_notifications")
      .upsert(rows, { onConflict: "dedupe_key", ignoreDuplicates: true })
      .select("dedupe_key");
    if (error) {
      console.error(LOG_PREFIX, "store_failed", error.message);
      return json({ ok: false, error: "store_failed", detail: error.message }, 500);
    }
    const written = (data || []).length;
    return json({
      ok: true,
      mode: "store",
      dry_run: false,
      created_for_date: createdForDate,
      row_count: rows.length,
      written,
      skipped_existing: rows.length - written,
    });
  }
  const text = formatPulseText(pkg);
  const html = formatPulseHtml(pkg);
  const gated = shouldSendPulse(pkg);

  if (mode === "preview" || !confirm) {
    return json({
      ok: true,
      mode: "preview",
      actionable: gated,
      would_send: gated,
      to: pulseEmailTo(),
      email_configured: pulseEmailConfigured(),
      item_count: pkg.items.length,
      package: pkg,
      text_preview: text.slice(0, 4000),
    });
  }

  // Actionable gate — empty run produces no email
  if (!gated) {
    return json({
      ok: true,
      mode: "send",
      sent: false,
      skipped: "not_actionable",
      item_count: 0,
    });
  }

  if (!pulseEmailConfigured()) {
    return json({ ok: false, error: "email_not_configured" }, 500);
  }

  try {
    const subject = `KK Brain eBay Pulse — ${pkg.items.length} item(s)`;
    await sendPulseEmail(subject, text, html);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error(LOG_PREFIX, "send_failed", msg);
    return json({ ok: false, error: "send_failed", detail: msg }, 500);
  }

  return json({
    ok: true,
    mode: "send",
    sent: true,
    to: pulseEmailTo(),
    item_count: pkg.items.length,
  });
});
