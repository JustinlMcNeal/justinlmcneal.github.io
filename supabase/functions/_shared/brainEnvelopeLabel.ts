/**
 * Standard Envelope label rule (Justin approved 2026-12-29).
 * Loads which eBay listings ship by eBay Standard Envelope from the cached policy table
 * public.brain_ebay_shipping_policy, and the highest paid Standard Envelope label.
 * The cache is refreshed from eBay (read-only GETs) when older than SE_POLICY_MAX_AGE_MS.
 * Any read/refresh failure keeps the cached rows; a missing row means "not envelope" (package estimate).
 * No Deno / node: imports.
 */
// ebayUtils (https://esm.sh import) is loaded lazily inside the refresh so node selftests can import this module.

// deno-lint-ignore no-explicit-any
type Sb = any;

export const SE_POLICY_TABLE = "brain_ebay_shipping_policy";
export const SE_SERVICE_CODE = "US_eBayStandardEnvelope";
export const SE_POLICY_MAX_AGE_MS = 20 * 3600_000;
const INV_API = "https://api.ebay.com/sell/inventory/v1";
const ACCT_API = "https://api.ebay.com/sell/account/v1";

export type EnvelopePolicyCache = {
  listingIds: Set<string>;
  skus: Set<string>;
  envelopePaidUsd: number | null;
  error: string | null;
  refreshed: boolean;
};

const norm = (v: unknown): string => String(v ?? "").trim().toUpperCase();

function num(v: unknown): number | null {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

export function emptyEnvelopeCache(error: string | null = null): EnvelopePolicyCache {
  return { listingIds: new Set(), skus: new Set(), envelopePaidUsd: null, error, refreshed: false };
}

/** True when the product's eBay listing (by listing id, code or eBay SKU) is cached as Standard Envelope. */
export function isEnvelopeListing(
  cache: EnvelopePolicyCache | null | undefined,
  p: { ebay_listing_id?: unknown; code?: unknown; ebay_sku?: unknown } | null | undefined,
): boolean {
  if (!cache || !p) return false;
  const lid = String(p.ebay_listing_id ?? "").trim();
  if (lid && cache.listingIds.has(lid)) return true;
  const code = norm(p.code);
  const sku = norm(p.ebay_sku);
  return (!!code && cache.skus.has(code)) || (!!sku && cache.skus.has(sku));
}

async function ebayGet(token: string, url: string): Promise<{ ok: boolean; status: number; data: unknown }> {
  const resp = await fetch(url, {
    headers: { Authorization: "Bearer " + token, Accept: "application/json", "Content-Language": "en-US", "Accept-Language": "en-US" },
  });
  const data = await resp.json().catch(() => null);
  return { ok: resp.ok, status: resp.status, data };
}

type PolicyRow = {
  ebay_listing_id: string;
  sku: string | null;
  ebay_sku: string | null;
  fulfillment_policy_id: string | null;
  shipping_service: string | null;
  standard_envelope: boolean;
  source: string;
  synced_at: string;
};

/**
 * Read every active listing's fulfillment policy from eBay and upsert the cache.
 * A listing is Standard Envelope only when its policy's shipping service is US_eBayStandardEnvelope.
 * Listings whose offers cannot be read keep their previous cache row.
 */
export async function refreshEnvelopePolicyCache(service: Sb): Promise<{ ok: boolean; checked: number; envelope: number; error: string | null }> {
  try {
    const { getAccessToken } = await import("./ebayUtils.ts");
    const token = await getAccessToken(service);
    const pol = await ebayGet(token, ACCT_API + "/fulfillment_policy?marketplace_id=EBAY_US");
    if (!pol.ok) return { ok: false, checked: 0, envelope: 0, error: "policies_http_" + pol.status };
    const sePolicies = new Map<string, string>();
    const polList = ((pol.data as { fulfillmentPolicies?: unknown[] })?.fulfillmentPolicies ?? []) as Array<Record<string, unknown>>;
    for (const fp of polList) {
      const id = String(fp?.fulfillmentPolicyId ?? "");
      const opts = Array.isArray(fp?.shippingOptions) ? fp.shippingOptions as Array<Record<string, unknown>> : [];
      const codes = opts.flatMap((o) => Array.isArray(o?.shippingServices) ? (o.shippingServices as Array<Record<string, unknown>>).map((s) => String(s?.shippingServiceCode ?? "")) : []);
      if (id && codes.includes(SE_SERVICE_CODE)) sePolicies.set(id, SE_SERVICE_CODE);
    }
    const pr = await service.from("products").select("id, code, ebay_sku, ebay_listing_id").eq("ebay_status", "active").limit(1000);
    if (pr.error) return { ok: false, checked: 0, envelope: 0, error: "products_unreadable" };
    const prods = (pr.data ?? []) as Array<{ id: string; code: string | null; ebay_sku: string | null; ebay_listing_id: string | null }>;
    const cr = await service.from("ebay_listing_inventory_cache").select("product_id, ebay_sku, ebay_item_id").limit(5000);
    const cacheSkus = new Map<string, string[]>();
    for (const c of (cr.data ?? []) as Array<{ product_id: string; ebay_sku: string | null }>) {
      const s = String(c.ebay_sku ?? "").trim();
      if (!s) continue;
      const list = cacheSkus.get(c.product_id) ?? [];
      if (!list.includes(s)) list.push(s);
      cacheSkus.set(c.product_id, list);
    }
    const now = new Date().toISOString();
    const rows: PolicyRow[] = [];
    for (const p of prods) {
      const lid = String(p.ebay_listing_id ?? "").trim();
      if (!lid) continue;
      const tries = [...new Set([String(p.ebay_sku ?? "").trim(), String(p.code ?? "").trim(), ...(cacheSkus.get(p.id) ?? [])].filter(Boolean))];
      let found: { policyId: string | null } | null = null;
      for (const sku of tries) {
        const r = await ebayGet(token, INV_API + "/offer?sku=" + encodeURIComponent(sku));
        if (!r.ok) continue;
        const offers = (((r.data as { offers?: unknown[] })?.offers ?? []) as Array<Record<string, unknown>>);
        const active = offers.filter((o) => String((o?.listing as Record<string, unknown>)?.listingId ?? "") === lid);
        const pool = active.length ? active : offers;
        if (!pool.length) continue;
        // Variation groups: envelope only if every offer on the listing uses an envelope policy.
        const ids = pool.map((o) => String((o?.listingPolicies as Record<string, unknown>)?.fulfillmentPolicyId ?? "") || null);
        const allSe = ids.every((id) => id !== null && sePolicies.has(id));
        found = { policyId: allSe ? ids[0] : (ids.find((id) => !(id && sePolicies.has(id))) ?? null) };
        break;
      }
      if (!found) continue;
      const se = found.policyId !== null && sePolicies.has(found.policyId);
      rows.push({
        ebay_listing_id: lid,
        sku: p.code ?? null,
        ebay_sku: p.ebay_sku ?? null,
        fulfillment_policy_id: found.policyId,
        shipping_service: se ? SE_SERVICE_CODE : null,
        standard_envelope: se,
        source: "ebay_api_refresh",
        synced_at: now,
      });
    }
    if (rows.length) {
      const up = await service.from(SE_POLICY_TABLE).upsert(rows, { onConflict: "ebay_listing_id" });
      if (up.error) return { ok: false, checked: rows.length, envelope: 0, error: "cache_upsert_failed" };
    }
    return { ok: true, checked: rows.length, envelope: rows.filter((r) => r.standard_envelope).length, error: null };
  } catch (e) {
    return { ok: false, checked: 0, envelope: 0, error: "refresh_failed: " + (e instanceof Error ? e.message : String(e)) };
  }
}

/** Highest paid Standard Envelope label (carrier "eBay Standard Delivery"), USD. Null when none. */
async function loadEnvelopePaidUsd(service: Sb): Promise<number | null> {
  const r = await service.from("fulfillment_shipments").select("label_cost_cents, carrier").eq("carrier", "eBay Standard Delivery").gt("label_cost_cents", 0).limit(500);
  if (r.error) return null;
  let max: number | null = null;
  for (const row of (r.data ?? []) as Array<{ label_cost_cents?: unknown }>) {
    const c = num(row.label_cost_cents);
    if (c !== null && c > 0) max = max === null ? c / 100 : Math.max(max, c / 100);
  }
  return max;
}

export async function loadEnvelopePolicyCache(service: Sb, opts: { refresh?: boolean; nowMs?: number } = {}): Promise<EnvelopePolicyCache> {
  const out = emptyEnvelopeCache();
  try {
    let read = await service.from(SE_POLICY_TABLE).select("ebay_listing_id, sku, ebay_sku, standard_envelope, synced_at").limit(2000);
    if (read.error) return emptyEnvelopeCache("se_policy_unreadable");
    let rows = (read.data ?? []) as Array<{ ebay_listing_id: string; sku: string | null; ebay_sku: string | null; standard_envelope: boolean; synced_at: string | null }>;
    const nowMs = opts.nowMs ?? Date.now();
    const newest = rows.reduce((m, r) => Math.max(m, r.synced_at ? Date.parse(r.synced_at) || 0 : 0), 0);
    if (opts.refresh !== false && nowMs - newest > SE_POLICY_MAX_AGE_MS) {
      const ref = await refreshEnvelopePolicyCache(service);
      out.refreshed = ref.ok;
      if (ref.ok) {
        read = await service.from(SE_POLICY_TABLE).select("ebay_listing_id, sku, ebay_sku, standard_envelope, synced_at").limit(2000);
        if (!read.error) rows = (read.data ?? []) as typeof rows;
      }
    }
    for (const r of rows) {
      if (r.standard_envelope !== true) continue;
      const lid = String(r.ebay_listing_id ?? "").trim();
      if (lid) out.listingIds.add(lid);
      if (norm(r.sku)) out.skus.add(norm(r.sku));
      if (norm(r.ebay_sku)) out.skus.add(norm(r.ebay_sku));
    }
    out.envelopePaidUsd = await loadEnvelopePaidUsd(service);
    return out;
  } catch (e) {
    return emptyEnvelopeCache("se_policy_failed: " + (e instanceof Error ? e.message : String(e)));
  }
}

