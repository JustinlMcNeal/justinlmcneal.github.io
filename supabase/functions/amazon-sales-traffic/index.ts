// amazon-sales-traffic — Pull Sales & Traffic report; return top ASINs by page views.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeadersJson, json, requireAdminJson, UUID_RE } from "../_shared/amazonAuthUtils.ts";
import {
  isSyncEnvConfigured,
  readSyncEnvConfig,
} from "../_shared/amazonSyncAccountUtils.ts";
import { resolveAmazonCredentials } from "../_shared/amazonPtdAuthUtils.ts";
import { spApiGet, spApiPost } from "../_shared/amazonSpApiRequestUtils.ts";

const LOG_PREFIX = "[amazon-sales-traffic]";
const REPORT_TYPE = "GET_SALES_AND_TRAFFIC_REPORT";

type Payload = {
  sellerAccountId?: unknown;
  marketplaceId?: unknown;
  days?: unknown;
  topN?: unknown;
};

function ymd(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function num(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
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
  const syncEnv = readSyncEnvConfig();

  if (!supabaseUrl || !supabaseAnonKey || !supabaseServiceKey) {
    return json({ ok: false, error: "server_misconfigured" }, 500);
  }
  if (!isSyncEnvConfigured(syncEnv)) {
    return json({ ok: false, error: "server_misconfigured" }, 500);
  }

  const authHeader = req.headers.get("authorization");
  if (!authHeader) return json({ ok: false, error: "unauthorized" }, 401);

  const admin = await requireAdminJson(
    createClient,
    supabaseUrl,
    supabaseAnonKey,
    authHeader,
    LOG_PREFIX,
  );
  if (!admin.ok) return admin.response;

  let body: Payload = {};
  try {
    body = (await req.json()) as Payload;
  } catch {
    body = {};
  }

  let sellerAccountId: string | null = null;
  if (body.sellerAccountId !== undefined && body.sellerAccountId !== null && body.sellerAccountId !== "") {
    if (typeof body.sellerAccountId !== "string" || !UUID_RE.test(body.sellerAccountId.trim())) {
      return json({ ok: false, error: "invalid_request" }, 400);
    }
    sellerAccountId = body.sellerAccountId.trim();
  }

  const marketplaceId = typeof body.marketplaceId === "string" && body.marketplaceId.trim()
    ? body.marketplaceId.trim()
    : "ATVPDKIKX0DER";
  const daysRaw = Number(body.days);
  const days = Number.isFinite(daysRaw) ? Math.min(90, Math.max(1, Math.trunc(daysRaw))) : 30;
  const topRaw = Number(body.topN);
  const topN = Number.isFinite(topRaw) ? Math.min(50, Math.max(1, Math.trunc(topRaw))) : 5;

  const serviceClient = createClient(supabaseUrl, supabaseServiceKey);
  const credsResult = await resolveAmazonCredentials(serviceClient, sellerAccountId, syncEnv);
  if (!credsResult.ok) {
    return json({ ok: false, error: credsResult.error }, 400);
  }
  const { creds } = credsResult;

  const end = new Date();
  end.setUTCDate(end.getUTCDate() - 1); // yesterday (report lag)
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - (days - 1));

  const createUrl = `${creds.endpoint}/reports/2021-06-30/reports`;
  const create = await spApiPost(
    createUrl,
    creds.accessToken,
    {
      reportType: REPORT_TYPE,
      marketplaceIds: [marketplaceId],
      dataStartTime: `${ymd(start)}T00:00:00Z`,
      dataEndTime: `${ymd(end)}T23:59:59Z`,
      reportOptions: {
        dateGranularity: "DAY",
        asinGranularity: "CHILD",
      },
    },
    creds.aws,
  );

  if (!create.ok) {
    console.log(`${LOG_PREFIX} create failed`, create.httpStatus, create.error);
    return json({
      ok: false,
      error: create.error,
      httpStatus: create.httpStatus,
      hint: create.hint,
      details: create.data,
      note: "Brand Analytics role is usually required for GET_SALES_AND_TRAFFIC_REPORT",
    }, create.httpStatus && create.httpStatus < 500 ? create.httpStatus : 400);
  }

  const reportId = String(create.data.reportId || "").trim();
  if (!reportId) {
    return json({ ok: false, error: "missing_report_id", details: create.data }, 500);
  }

  let documentId = "";
  let processingStatus = "";
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 3000));
    const status = await spApiGet(
      `${creds.endpoint}/reports/2021-06-30/reports/${encodeURIComponent(reportId)}`,
      creds.accessToken,
      creds.aws,
    );
    if (!status.ok) {
      return json({
        ok: false,
        error: status.error,
        httpStatus: status.httpStatus,
        hint: status.hint,
        reportId,
      }, 400);
    }
    processingStatus = String(status.data.processingStatus || "");
    documentId = String(status.data.reportDocumentId || "").trim();
    console.log(`${LOG_PREFIX} poll`, i, processingStatus);
    if (processingStatus === "DONE") break;
    if (processingStatus === "CANCELLED" || processingStatus === "FATAL") {
      return json({
        ok: false,
        error: "report_failed",
        processingStatus,
        reportId,
        details: status.data,
      }, 400);
    }
  }

  if (processingStatus !== "DONE" || !documentId) {
    return json({
      ok: false,
      error: "report_timeout",
      processingStatus,
      reportId,
    }, 504);
  }

  const docMeta = await spApiGet(
    `${creds.endpoint}/reports/2021-06-30/documents/${encodeURIComponent(documentId)}`,
    creds.accessToken,
    creds.aws,
  );
  if (!docMeta.ok) {
    return json({
      ok: false,
      error: docMeta.error,
      httpStatus: docMeta.httpStatus,
      reportId,
    }, 400);
  }

  const downloadUrl = String(docMeta.data.url || "").trim();
  if (!downloadUrl) {
    return json({ ok: false, error: "missing_document_url", reportId }, 500);
  }

  const docResp = await fetch(downloadUrl);
  if (!docResp.ok) {
    return json({ ok: false, error: "document_download_failed", httpStatus: docResp.status }, 502);
  }

  const compression = String(docMeta.data.compressionAlgorithm || "").toUpperCase();
  let text = "";
  if (compression === "GZIP") {
    const ds = new DecompressionStream("gzip");
    const decompressed = docResp.body?.pipeThrough(ds);
    if (!decompressed) {
      return json({ ok: false, error: "document_decompress_failed", reportId }, 500);
    }
    text = await new Response(decompressed).text();
  } else {
    text = await docResp.text();
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(text) as Record<string, unknown>;
  } catch {
    return json({ ok: false, error: "invalid_report_json", reportId }, 500);
  }

  const byAsin = Array.isArray(parsed.salesAndTrafficByAsin)
    ? parsed.salesAndTrafficByAsin
    : [];

  type Row = {
    parentAsin: string;
    childAsin: string;
    sku: string;
    pageViews: number;
    sessions: number;
    unitsOrdered: number;
    orderedProductSales: number;
    buyBoxPercentage: number;
  };

  const agg = new Map<string, Row>();
  for (const entry of byAsin) {
    const rec = asRecord(entry);
    if (!rec) continue;
    const traffic = asRecord(rec.trafficByAsin) || asRecord(rec.traffic) || {};
    const sales = asRecord(rec.salesByAsin) || asRecord(rec.sales) || {};
    const childAsin = String(rec.childAsin || rec.asin || "").trim();
    const sku = String(rec.sku || "").trim();
    const key = childAsin || sku || String(rec.parentAsin || "");
    if (!key) continue;

    const pageViewsTotal = num(traffic.pageViews) > 0
      ? num(traffic.pageViews)
      : (num(traffic.browserPageViews) + num(traffic.mobileAppPageViews));

    const sessions = num(traffic.sessions) > 0
      ? num(traffic.sessions)
      : (num(traffic.browserSessions) + num(traffic.mobileAppSessions));

    const unitsOrdered = num(sales.unitsOrdered);
    const orderedProductSales = num(
      asRecord(sales.orderedProductSales)?.amount ?? sales.orderedProductSales,
    );
    const buyBoxPercentage = num(traffic.buyBoxPercentage);

    const prev = agg.get(key) || {
      parentAsin: String(rec.parentAsin || ""),
      childAsin,
      sku,
      pageViews: 0,
      sessions: 0,
      unitsOrdered: 0,
      orderedProductSales: 0,
      buyBoxPercentage: 0,
    };
    prev.pageViews += pageViewsTotal;
    prev.sessions += sessions;
    prev.unitsOrdered += unitsOrdered;
    prev.orderedProductSales += orderedProductSales;
    prev.buyBoxPercentage = Math.max(prev.buyBoxPercentage, buyBoxPercentage);
    if (!prev.sku && sku) prev.sku = sku;
    if (!prev.parentAsin && rec.parentAsin) prev.parentAsin = String(rec.parentAsin);
    agg.set(key, prev);
  }

  const ranked = [...agg.values()]
    .sort((a, b) => b.pageViews - a.pageViews || b.sessions - a.sessions || b.unitsOrdered - a.unitsOrdered)
    .slice(0, topN);

  // Enrich with KK seller_sku / title when possible
  const asins = ranked.map((r) => r.childAsin).filter(Boolean);
  const { data: listings } = asins.length
    ? await serviceClient
      .from("amazon_listings")
      .select("seller_sku, asin, raw_listing")
      .in("asin", asins)
      .is("amazon_sku_absent_at", null)
    : { data: [] as Array<Record<string, unknown>> };

  const byAsinListing = new Map<string, Record<string, unknown>>();
  for (const row of listings || []) {
    byAsinListing.set(String(row.asin || ""), row);
  }

  const top = ranked.map((r, i) => {
    const listing = byAsinListing.get(r.childAsin);
    const raw = asRecord(listing?.raw_listing);
    const summaries = Array.isArray(raw?.summaries) ? raw?.summaries : [];
    const summary0 = asRecord(summaries[0]);
    return {
      rank: i + 1,
      sellerSku: listing?.seller_sku || r.sku || null,
      childAsin: r.childAsin || null,
      parentAsin: r.parentAsin || null,
      title: summary0?.itemName || null,
      pageViews: r.pageViews,
      sessions: r.sessions,
      unitsOrdered: r.unitsOrdered,
      orderedProductSales: Math.round(r.orderedProductSales * 100) / 100,
      buyBoxPercentage: r.buyBoxPercentage,
    };
  });

  return json({
    ok: true,
    reportType: REPORT_TYPE,
    reportId,
    marketplaceId,
    dateStart: ymd(start),
    dateEnd: ymd(end),
    asinCount: agg.size,
    top,
    note: "Organic Sales & Traffic page views (not ad impressions). Requires Brand Analytics role.",
  });
});
