// brain/44-traffic-impressions phase 4: eBay Sell Analytics traffic_report helpers.
// Pure parsing + query building. No Deno URL imports and no node:* imports, so the
// Edge function (Deno) and the Node self-test can both load it. Never calls the API.
// Endpoint: GET https://api.ebay.com/sell/analytics/v1/traffic_report (scope sell.analytics.readonly).

export const TRAFFIC_REPORT_URL = "https://api.ebay.com/sell/analytics/v1/traffic_report";
export const TRAFFIC_MARKETPLACE = "EBAY_US";
export const TRAFFIC_DIMENSION = "LISTING";
export const ANALYTICS_SCOPE = "https://api.ebay.com/oauth/api_scope/sell.analytics.readonly";

// TOTAL_IMPRESSION_TOTAL is the valid total-impressions metric (the other spelling returns 50002).
export const TRAFFIC_METRICS = [
  "TOTAL_IMPRESSION_TOTAL",
  "LISTING_VIEWS_TOTAL",
  "LISTING_IMPRESSION_SEARCH_RESULTS_PAGE",
  "LISTING_VIEWS_SOURCE_SEARCH_RESULTS_PAGE",
  "CLICK_THROUGH_RATE",
  "SALES_CONVERSION_RATE",
  "TRANSACTION",
] as const;

const COUNT_METRICS = new Set([
  "TOTAL_IMPRESSION_TOTAL",
  "LISTING_VIEWS_TOTAL",
  "LISTING_IMPRESSION_SEARCH_RESULTS_PAGE",
  "LISTING_VIEWS_SOURCE_SEARCH_RESULTS_PAGE",
  "TRANSACTION",
]);

export type TrafficRow = {
  listing_id: string;
  product_code: string | null;
  metric_date: string; // YYYY-MM-DD (Eastern metric day)
  impressions: number;
  views: number;
  search_impressions: number;
  search_views: number;
  click_through_rate: number | null;
  sales_conversion_rate: number | null;
  transactions: number;
};

export type TrafficImportStatus = "ok" | "scope_missing" | "error";

/** "2026-12-13" or "20261213" -> "20261213". Throws on bad input. */
export function toEbayDate(day: string): string {
  const s = String(day ?? "").trim();
  const m = /^(\d{4})-?(\d{2})-?(\d{2})$/.exec(s);
  if (!m) throw new Error("bad metric date: " + s);
  return m[1] + m[2] + m[3];
}

/** "20261213" or "2026-12-13" -> "2026-12-13". */
export function toMetricDate(day: string): string {
  const d = toEbayDate(day);
  return d.slice(0, 4) + "-" + d.slice(4, 6) + "-" + d.slice(6, 8);
}

/** Eastern calendar date (YYYY-MM-DD) for an instant, offset by whole days. */
export function easternDate(now: Date = new Date(), offsetDays = 0): string {
  const t = new Date(now.getTime() + offsetDays * 86400000);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(t);
  const get = (k: string) => parts.find((p) => p.type === k)?.value ?? "";
  return get("year") + "-" + get("month") + "-" + get("day");
}

/** Yesterday and the day before (Eastern) — the report lags 24-48h. */
export function importDays(now: Date = new Date()): string[] {
  return [easternDate(now, -1), easternDate(now, -2)];
}

/** Query params for one Eastern day, dimension LISTING, marketplace EBAY_US. */
export function buildTrafficQuery(day: string, listingIds: string[] = []): Record<string, string> {
  const d = toEbayDate(day);
  let filter = "marketplace_ids:{" + TRAFFIC_MARKETPLACE + "},date_range:[" + d + ".." + d + "]";
  const ids = listingIds.map((x) => String(x).trim()).filter((x) => /^\d+$/.test(x));
  if (ids.length) filter += ",listing_ids:{" + ids.join("|") + "}";
  return { dimension: TRAFFIC_DIMENSION, metric: TRAFFIC_METRICS.join(","), filter };
}

/** Full request URL for one day. */
export function buildTrafficUrl(day: string, listingIds: string[] = []): string {
  const q = buildTrafficQuery(day, listingIds);
  const qs = Object.keys(q).map((k) => k + "=" + encodeURIComponent(q[k])).join("&");
  return TRAFFIC_REPORT_URL + "?" + qs;
}

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

/**
 * Parse a traffic_report body. Metrics are positional: header.metrics[i].key names
 * records[n].metricValues[i]. applicable:false -> null; stored as 0 only for counts.
 * productByListing maps eBay listing id -> products.code (from products.ebay_listing_id).
 */
export function parseTrafficReport(
  report: any,
  day: string,
  productByListing: Map<string, string> | Record<string, string> = new Map(),
): TrafficRow[] {
  const metricDate = toMetricDate(day);
  const keys: string[] = (report?.header?.metrics ?? []).map((m: any) => String(m?.key ?? ""));
  const lookup = (id: string): string | null => {
    if (productByListing instanceof Map) return productByListing.get(id) ?? null;
    return (productByListing as Record<string, string>)[id] ?? null;
  };
  const out: TrafficRow[] = [];
  for (const rec of report?.records ?? []) {
    const listingId = String(rec?.dimensionValues?.[0]?.value ?? "").trim();
    if (!listingId) continue;
    const vals: Record<string, number | null> = {};
    keys.forEach((k, i) => {
      const mv = rec?.metricValues?.[i];
      vals[k] = mv && mv.applicable !== false ? num(mv.value) : null;
    });
    const count = (k: string) => (COUNT_METRICS.has(k) ? (vals[k] ?? 0) : vals[k] ?? null) as number;
    out.push({
      listing_id: listingId,
      product_code: lookup(listingId),
      metric_date: metricDate,
      impressions: count("TOTAL_IMPRESSION_TOTAL"),
      views: count("LISTING_VIEWS_TOTAL"),
      search_impressions: count("LISTING_IMPRESSION_SEARCH_RESULTS_PAGE"),
      search_views: count("LISTING_VIEWS_SOURCE_SEARCH_RESULTS_PAGE"),
      click_through_rate: vals["CLICK_THROUGH_RATE"] ?? null,
      sales_conversion_rate: vals["SALES_CONVERSION_RATE"] ?? null,
      transactions: count("TRANSACTION"),
    });
  }
  return out;
}

/**
 * Classify an API failure. 401/403 or an OAuth scope error -> scope_missing (record it,
 * never add scopes here). Anything else non-2xx -> error.
 */
export function classifyTrafficError(status: number, body: unknown): TrafficImportStatus {
  if (status >= 200 && status < 300) return "ok";
  if (status === 401 || status === 403) return "scope_missing";
  const text = typeof body === "string" ? body : JSON.stringify(body ?? "");
  if (/insufficient[_ ]?(permissions|scope)|invalid[_ ]scope|\bscope\b|access denied/i.test(text)) {
    return "scope_missing";
  }
  return "error";
}

/** Safe status detail: short, no bearer/token text. */
export function safeDetail(text: unknown, max = 300): string {
  const s = typeof text === "string" ? text : JSON.stringify(text ?? "");
  return s
    .replace(/Bearer\s+[^\s"']+/gi, "Bearer [redacted]")
    .replace(/v\^1\.1#[^\s"']+/g, "[redacted]")
    .replace(/("?(access_token|refresh_token)"?\s*[:=]\s*)"?[^",\s}]+"?/gi, '$1"[redacted]"')
    .slice(0, max);
}
