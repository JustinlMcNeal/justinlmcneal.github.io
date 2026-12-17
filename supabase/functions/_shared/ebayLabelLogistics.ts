// eBay label quotes and purchases. Quote does not buy. Purchase only happens
// when the caller asks to buy after a live shipping quote.

import { EBAY_API, getAccessToken } from "./ebayUtils.ts";

// deno-lint-ignore no-explicit-any
type DbClient = any;

const LOGISTICS = `${EBAY_API}/sell/logistics/v1_beta`;

export type EbayRateQuote = {
  rate_id: string;
  amount_cents: number;
  carrier: string;
  service: string;
  service_code: string;
};

export type EbayShippingQuote = {
  shipping_quote_id: string;
  expiration_date: string | null;
  rates: EbayRateQuote[];
  cheapest: EbayRateQuote | null;
};

export type EbayLabelEstimate = {
  amount_cents: number;
  sample_count: number;
  service: string;
};

function moneyToCents(value: unknown): number {
  const n = typeof value === "number" ? value : parseFloat(String(value ?? ""));
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}

export function ebayOrderIdFromSession(sessionId: string): string {
  const sid = String(sessionId || "");
  if (sid.startsWith("ebay_api_")) return sid.slice("ebay_api_".length);
  if (sid.startsWith("ebay_")) return sid.slice("ebay_".length);
  return "";
}

export function ebayShipPageUrl(sessionId: string): string {
  const orderId = ebayOrderIdFromSession(sessionId);
  if (!orderId) return "";
  return `https://www.ebay.com/ship/single/${encodeURIComponent(orderId)}`;
}

function contactFrom(opts: {
  name: string;
  street1: string;
  city: string;
  state: string;
  zip: string;
  country: string;
  phone: string;
}) {
  return {
    fullName: opts.name || "Karry Kraze",
    contactAddress: {
      addressLine1: opts.street1,
      city: opts.city,
      stateOrProvince: opts.state,
      postalCode: opts.zip,
      countryCode: (opts.country || "US").slice(0, 2).toUpperCase(),
    },
    primaryPhone: { phoneNumber: opts.phone || "4704350296" },
  };
}

function ebayErrorText(status: number, body: unknown): string {
  if (body && typeof body === "object") {
    const rec = body as Record<string, unknown>;
    const errors = Array.isArray(rec.errors) ? rec.errors : [];
    const first = errors[0] as Record<string, unknown> | undefined;
    const msg = String(first?.longMessage || first?.message || rec.error_description || rec.error || "");
    if (msg) return `eBay logistics ${status}: ${msg}`;
  }
  return `eBay logistics ${status}`;
}

async function ebayLogistics(
  token: string,
  path: string,
  method: string,
  body?: unknown,
): Promise<{ ok: boolean; status: number; data: Record<string, unknown> }> {
  const res = await fetch(`${LOGISTICS}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Accept: "application/json",
      "X-EBAY-C-MARKETPLACE-ID": "EBAY_US",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data: Record<string, unknown> = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { error: text.slice(0, 300) };
  }
  return { ok: res.ok, status: res.status, data };
}

export function pickCheapestEbayRate(rates: EbayRateQuote[]): EbayRateQuote | null {
  const priced = rates.filter((rate) => rate.amount_cents > 0 && rate.rate_id);
  if (!priced.length) return null;
  return priced.slice().sort((a, b) => a.amount_cents - b.amount_cents)[0];
}

function parseRates(raw: unknown): EbayRateQuote[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((row) => {
    const rate = (row || {}) as Record<string, unknown>;
    const cost = (rate.baseShippingCost || {}) as Record<string, unknown>;
    return {
      rate_id: String(rate.rateId || ""),
      amount_cents: moneyToCents(cost.value),
      carrier: String(rate.shippingCarrierName || rate.shippingCarrierCode || "eBay"),
      service: String(rate.shippingServiceName || rate.shippingServiceCode || ""),
      service_code: String(rate.shippingServiceCode || ""),
    };
  }).filter((rate) => rate.rate_id && rate.amount_cents > 0);
}

export async function createEbayShippingQuote(
  sb: DbClient,
  opts: {
    sessionId: string;
    from: {
      name?: string | null;
      street1?: string | null;
      city?: string | null;
      state?: string | null;
      zip?: string | null;
      country?: string | null;
      phone?: string | null;
    };
    to: {
      name: string;
      street1: string;
      city: string;
      state: string;
      zip: string;
      country: string;
      phone: string;
    };
    lengthIn: number;
    widthIn: number;
    heightIn: number;
    weightG: number;
  },
): Promise<EbayShippingQuote> {
  const orderId = ebayOrderIdFromSession(opts.sessionId);
  if (!orderId) throw new Error("This order is not an eBay order.");

  const token = await getAccessToken(sb);
  const payload = {
    orders: [{ channel: "EBAY", orderId }],
    packageSpecification: {
      dimensions: {
        length: String(opts.lengthIn),
        width: String(opts.widthIn),
        height: String(opts.heightIn || 1),
        unit: "INCH",
      },
      weight: {
        value: String(Math.max(1, Math.round(opts.weightG || 1))),
        unit: "GRAM",
      },
    },
    shipFrom: contactFrom({
      name: String(opts.from.name || "Karry Kraze"),
      street1: String(opts.from.street1 || ""),
      city: String(opts.from.city || ""),
      state: String(opts.from.state || ""),
      zip: String(opts.from.zip || ""),
      country: String(opts.from.country || "US"),
      phone: String(opts.from.phone || "4704350296"),
    }),
    shipTo: contactFrom({
      name: opts.to.name,
      street1: opts.to.street1,
      city: opts.to.city,
      state: opts.to.state,
      zip: opts.to.zip,
      country: opts.to.country,
      phone: opts.to.phone || String(opts.from.phone || "4704350296"),
    }),
  };

  const resp = await ebayLogistics(token, "/shipping_quote", "POST", payload);
  if (!resp.ok) {
    throw new Error(ebayErrorText(resp.status, resp.data));
  }
  const rates = parseRates(resp.data.rates);
  return {
    shipping_quote_id: String(resp.data.shippingQuoteId || ""),
    expiration_date: resp.data.expirationDate ? String(resp.data.expirationDate) : null,
    rates,
    cheapest: pickCheapestEbayRate(rates),
  };
}

export async function buyEbayLabelFromQuote(
  sb: DbClient,
  shippingQuoteId: string,
  rateId: string,
): Promise<{
  shipment_id: string;
  tracking_number: string;
  label_url: string;
  amount_cents: number;
  carrier: string;
  service: string;
}> {
  const token = await getAccessToken(sb);
  const resp = await ebayLogistics(token, "/shipment/create_from_shipping_quote", "POST", {
    shippingQuoteId,
    rateId,
  });
  if (!resp.ok) {
    throw new Error(ebayErrorText(resp.status, resp.data));
  }
  const rate = (resp.data.rate || {}) as Record<string, unknown>;
  const total = (rate.totalShippingCost || rate.baseShippingCost || {}) as Record<string, unknown>;
  return {
    shipment_id: String(resp.data.shipmentId || ""),
    tracking_number: String(resp.data.shipmentTrackingNumber || ""),
    label_url: String(resp.data.labelDownloadUrl || ""),
    amount_cents: moneyToCents(total.value),
    carrier: String(rate.shippingCarrierName || rate.shippingCarrierCode || "eBay"),
    service: String(rate.shippingServiceName || rate.shippingServiceCode || "eBay"),
  };
}

export async function downloadEbayLabelFile(
  sb: DbClient,
  shipmentId: string,
  labelUrl: string,
): Promise<{ bytes: Uint8Array; contentType: string; ext: string }> {
  const token = await getAccessToken(sb);
  const url = labelUrl || `${LOGISTICS}/shipment/${encodeURIComponent(shipmentId)}/download_label_file`;
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/pdf, image/png, */*",
    },
  });
  if (!res.ok) {
    throw new Error(`eBay label download ${res.status}`);
  }
  const contentType = res.headers.get("content-type") || "application/pdf";
  const bytes = new Uint8Array(await res.arrayBuffer());
  const ext = contentType.includes("png") ? "png" : "pdf";
  return { bytes, contentType: ext === "png" ? "image/png" : "application/pdf", ext };
}

function median(values: number[]): number {
  const sorted = values.slice().sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2) return sorted[mid];
  return Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

function isEbayBoughtLabel(row: { carrier?: unknown; service?: unknown }): boolean {
  const carrier = String(row.carrier || "").toLowerCase();
  const service = String(row.service || "").toLowerCase();
  return carrier.includes("ebay") || service.includes("ebay");
}

export async function estimateEbayLabelCents(
  sb: DbClient,
  weightG: number,
): Promise<EbayLabelEstimate | null> {
  const { data } = await sb
    .from("fulfillment_shipments")
    .select("label_cost_cents, carrier, service, package_weight_g_final")
    .gt("label_cost_cents", 150)
    .limit(400);

  const rows = (data || []).filter(isEbayBoughtLabel);
  if (!rows.length) return null;

  const target = Number(weightG) || 0;
  const nearby = rows.filter((row: { package_weight_g_final?: unknown }) => {
    const w = Number(row.package_weight_g_final);
    return Number.isFinite(w) && w > 0 && target > 0 && Math.abs(w - target) <= 40;
  });
  const pool = nearby.length >= 2 ? nearby : rows;
  const cents = pool
    .map((row: { label_cost_cents?: unknown }) => Number(row.label_cost_cents))
    .filter((n: number) => Number.isFinite(n) && n > 150);
  if (!cents.length) return null;

  const services = pool
    .map((row: { service?: unknown }) => String(row.service || "").trim())
    .filter(Boolean);
  const service = services.sort((a, b) =>
    services.filter((v) => v === b).length - services.filter((v) => v === a).length
  )[0] || "eBay label";

  return {
    amount_cents: median(cents),
    sample_count: cents.length,
    service,
  };
}
