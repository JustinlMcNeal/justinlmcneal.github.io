// Current Eastern-day eBay traffic for the admin Traffic tab.
// Only GET requests to eBay Analytics. Never changes listings or completed-day Brain data.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { bearerToken, constantTimeEqual, corsHeadersJson, json, requireAdminJson } from "../_shared/amazonAuthUtils.ts";
import { createServiceClient, getAccessToken } from "../_shared/ebayUtils.ts";
import { classifyTrafficError, easternDate, safeDetail, type TrafficRow } from "../_shared/ebayTrafficReport.ts";
import { buildTodayTrafficUrl, easternBoundary, parseTrafficReport, TRAFFIC_MARKETPLACE } from "../_shared/ebayTrafficToday.ts";

const TABLE = "brain_ebay_traffic_today";
const LOG = "[brain-traffic-today]";

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { status: 200, headers: corsHeadersJson });
  if (req.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL") || "";
  const anon = Deno.env.get("SUPABASE_ANON_KEY") || "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const cronSecret = Deno.env.get("CRON_SECRET") || "";
  if (!url || !anon || !serviceKey) return json({ ok: false, error: "server_misconfigured" }, 500);

  const isCron = Boolean(cronSecret && constantTimeEqual(req.headers.get("x-cron-secret"), cronSecret));
  if (!isCron) {
    const auth = req.headers.get("authorization") || "";
    const admin = await requireAdminJson(createClient, url, anon, auth, LOG);
    if (!admin.ok) return admin.response;
    if (!(admin.userId || constantTimeEqual(bearerToken(auth), serviceKey))) {
      return json({ ok: false, error: "unauthorized" }, 401);
    }
  }

  const service = createServiceClient();
  const day = easternDate();
  let token: string | null = null;
  const readSnapshot = async () => {
    const { data, error } = await service.from(TABLE)
      .select("metric_date, rows, fetched_at, ebay_updated_at, status, last_error")
      .eq("metric_date", day).maybeSingle();
    if (error) throw new Error(error.message);
    return data;
  };

  try {
    const { data: claim, error: claimError } = await service.rpc("brain_claim_ebay_traffic_today", { p_day: day });
    if (claimError) throw new Error(claimError.message);
    if (!claim) {
      const snapshot = await readSnapshot();
      return json({ ok: true, skipped: true, metric_date: day, snapshot });
    }
    token = String(claim);

    const products = new Map<string, string>();
    for (let from = 0; ; from += 1000) {
      const { data, error } = await service.from("products").select("code, ebay_listing_id")
        .not("ebay_listing_id", "is", null).order("code", { ascending: true }).range(from, from + 999);
      if (error) throw new Error("products_read_failed: " + error.message);
      for (const p of data ?? []) {
        const id = String(p.ebay_listing_id ?? "").trim();
        if (/^\d+$/.test(id) && p.code) products.set(id, String(p.code));
      }
      if (!data || data.length < 1000) break;
    }
    const ids = [...products.keys()];
    if (!ids.length) throw new Error("no_mapped_listings");

    const access = await getAccessToken(service);
    const rows: TrafficRow[] = [];
    let ebayUpdated: string | null = null;
    for (let i = 0; i < ids.length; i += 200) {
      const res = await fetch(buildTodayTrafficUrl(day, ids.slice(i, i + 200)), {
        method: "GET",
        headers: {
          Authorization: "Bearer " + access,
          Accept: "application/json",
          "X-EBAY-C-MARKETPLACE-ID": TRAFFIC_MARKETPLACE,
        },
        signal: AbortSignal.timeout(30000),
      });
      const body = await res.text();
      let parsed: any = null;
      try { parsed = JSON.parse(body); } catch { /* handled below */ }
      if (!res.ok) {
        throw new Error(classifyTrafficError(res.status, parsed ?? body) + ": http " + res.status + ": " + safeDetail(parsed ?? body, 240));
      }
      if (!parsed || typeof parsed !== "object" || (parsed.records != null && !Array.isArray(parsed.records))) {
        throw new Error("invalid_ebay_traffic_report");
      }
      if (parsed.startDate && Date.parse(parsed.startDate) !== Date.parse(easternBoundary(day))) {
        throw new Error("ebay_traffic_report_date_mismatch");
      }
      rows.push(...parseTrafficReport(parsed, day, products).map((r) => ({
        metric_date: r.metric_date,
        product_code: r.product_code,
        listing_id: r.listing_id,
        impressions: r.impressions,
        views: r.views,
        transactions: r.transactions,
      } as TrafficRow)));
      if (parsed.lastUpdatedDate && !Number.isNaN(Date.parse(parsed.lastUpdatedDate))) {
        ebayUpdated = new Date(parsed.lastUpdatedDate).toISOString();
      }
    }

    const previous = await readSnapshot();
    const preserve = rows.length === 0 && Array.isArray(previous?.rows) && previous.rows.length > 0;
    const update: Record<string, unknown> = {
      status: "ok",
      last_error: null,
      lock_token: null,
      locked_until: null,
      fetched_at: new Date().toISOString(),
      ebay_updated_at: preserve ? previous.ebay_updated_at : ebayUpdated,
      rows: preserve ? previous!.rows : rows,
    };
    const { data, error } = await service.from(TABLE).update(update)
      .eq("metric_date", day).eq("lock_token", token)
      .select("metric_date, rows, fetched_at, ebay_updated_at, status, last_error").maybeSingle();
    if (error) throw new Error("traffic_save_failed: " + error.message);
    if (!data) throw new Error("traffic_refresh_superseded");
    return json({ ok: true, skipped: false, metric_date: day, snapshot: data });
  } catch (e) {
    const detail = safeDetail(e instanceof Error ? e.message : String(e), 400);
    console.error(LOG, detail);
    let snapshot = null;
    try {
      if (token) {
        const { error } = await service.from(TABLE).update({
          status: "error", last_error: detail, lock_token: null, locked_until: null,
        }).eq("metric_date", day).eq("lock_token", token);
        if (error) console.error(LOG, "status_write_failed", safeDetail(error.message));
      }
      snapshot = await readSnapshot();
    } catch { /* return the original error */ }
    return json({ ok: false, error: "traffic_refresh_failed", detail, metric_date: day, snapshot }, 500);
  }
});
