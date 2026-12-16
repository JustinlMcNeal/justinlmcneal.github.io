/** KK Brain site pod: site sensors (brain/17-site-pod phase 2).
 *
 * Light, read-only, propose-only. No model calls, no writes, no insertDecision: the Pulse store path
 * stamps levers via THEME_LEVERS and owns proposal rows (phase 3 wires this into runAllSensors).
 * Pure module: zero Deno, zero URL imports, zero node: imports. The Supabase client is injected.
 *
 * Sources (phase 1 findings, 2026-12-09):
 * - v_order_summary_plus(stripe_checkout_session_id, profit_cents, order_date). Site slice = session id
 *   not starting with ebay_api_ or amazon_ (same split as js/admin/lineItemsOrders/api.js).
 * - promotions(code, usage_count, usage_limit, is_active, end_date). direct15 is noted when absent, never created.
 * - reviews(rating 1-5, status pending/approved/rejected, product_id = products.code TEXT).
 * - cta_label_scans(order_source, label_type, scanned_at).
 * - products(id, code, name, price USD, unit_cost USD, is_active) + product_variants(stock, is_active).
 * - products.site_only_backorder: added by phase 4. Missing or unreadable -> no backorder items, no throw.
 */

import { conservativeLabelUsd, conservativeLandedUsd } from "./brainPriceFloor.ts";

// deno-lint-ignore no-explicit-any
type Sb = any;

export type SiteTheme = "site_profit" | "site_coupon" | "site_review" | "site_cta";

/** Same shape as PulseItem (brainPulseUtils.ts); theme union gains the site themes in phase 3. */
export type SitePulseItem = {
  id: string;
  theme: SiteTheme;
  severity: "info" | "warn" | "action";
  sku?: string;
  title: string;
  detail: string;
  propose: string;
  proposeOnly: true;
  payload?: Record<string, unknown>;
};

export const SITE_THEMES: readonly SiteTheme[] = ["site_profit", "site_coupon", "site_review", "site_cta"];
export const SITE_SOFT_PROFIT_CENTS = 200; // ~$2 soft bar per sale after discount
export const FIRE_SALE_DEFAULT_PCT = 20;
export const FIRE_SALE_DEFAULT_DAYS = 14;
export const FIRE_SALE_CAP = 3;
export const WINDOW_DAYS = 30;
export const BACKORDER_WEEKS_LOCKED = "4-6 weeks";
/** Card processing estimate on the discounted site price (2.9% + 30c). Label/ship not included. */
export const CARD_FEE_PCT = 2.9;
export const CARD_FEE_FIXED_CENTS = 30;
export const DIRECT15_CODE = "direct15";

const MARKETPLACE_PREFIXES = ["ebay_api_", "amazon_"];

export function isSiteSession(sessionId: unknown): boolean {
  const s = String(sessionId ?? "");
  if (!s) return false;
  return !MARKETPLACE_PREFIXES.some((p) => s.startsWith(p));
}

function num(v: unknown): number | null {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function daysAgoIso(days: number, now: Date): string {
  const d = new Date(now.getTime());
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString();
}

function gap(id: string, theme: SiteTheme, title: string, detail: string, propose: string): SitePulseItem {
  return { id, theme, severity: "info", title, detail, propose, proposeOnly: true };
}

function errMsg(e: unknown): string {
  if (e && typeof e === "object" && "message" in e) return String((e as { message: unknown }).message);
  return String(e);
}

/** Per-sale profit (cents) after a percent discount: price - unit_cost - card fee. Null when unknown. */
export function fireSaleProfitCents(priceUsd: unknown, unitCostUsd: unknown, pct = FIRE_SALE_DEFAULT_PCT, labelUsd?: unknown): number | null {
  const price = num(priceUsd);
  const cost = num(unitCostUsd);
  if (price == null || cost == null || price <= 0 || cost <= 0) return null;
  const salePriceCents = Math.round(price * 100 * (1 - pct / 100));
  const feeCents = Math.round(salePriceCents * CARD_FEE_PCT / 100) + CARD_FEE_FIXED_CENTS;
  const label = num(labelUsd);
  const labelCents = label != null && label >= 0 ? Math.round(label * 100) : 0;
  return salePriceCents - Math.round(cost * 100) - feeCents - labelCents;
}

export function clearsFireSaleBar(priceUsd: unknown, unitCostUsd: unknown, pct = FIRE_SALE_DEFAULT_PCT, labelUsd?: unknown): boolean {
  const p = fireSaleProfitCents(priceUsd, unitCostUsd, pct, labelUsd);
  return p != null && p >= SITE_SOFT_PROFIT_CENTS;
}

function usd(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  return sign + "$" + (Math.abs(cents) / 100).toFixed(2);
}

/** site_profit: orders-page profit for the site slice, last 30 days. */
export async function sensorSiteProfit(client: Sb, now = new Date()): Promise<SitePulseItem[]> {
  const { data, error } = await client
    .from("v_order_summary_plus")
    .select("stripe_checkout_session_id, profit_cents, order_date")
    .gte("order_date", daysAgoIso(WINDOW_DAYS, now))
    .limit(2000);
  if (error) {
    return [gap("site-profit-gap", "site_profit", "Site profit read failed", errMsg(error),
      "Fix v_order_summary_plus access; then summarize site profit (orders page is the only profit SOT).")];
  }
  const rows = (data || []).filter((r: { stripe_checkout_session_id?: string | null }) => isSiteSession(r?.stripe_checkout_session_id));
  if (!rows.length) return [];
  let total = 0, known = 0, low = 0;
  for (const r of rows as { profit_cents?: unknown }[]) {
    const p = num(r.profit_cents);
    if (p == null) continue;
    known++;
    total += p;
    if (p < SITE_SOFT_PROFIT_CENTS) low++;
  }
  const avg = known ? Math.round(total / known) : 0;
  return [{
    id: "site-profit-30d",
    theme: "site_profit",
    severity: low > 0 ? "warn" : "info",
    title: "Site: " + rows.length + " order(s), " + usd(total) + " profit (30d)" + (low ? ", " + low + " under ~$2" : ""),
    detail: "Orders-page profit, site slice only (session id not ebay_api_ / amazon_). Avg " + usd(avg) + " per order across " + known + " with profit.",
    propose: low
      ? "Review the low-profit site orders for bundle or shipping-threshold fixes; one lever at a time, propose-only."
      : "No action; site profit context for the daily Pulse.",
    proposeOnly: true,
    payload: { orders: rows.length, profit_cents: total, orders_with_profit: known, low_profit_orders: low, window_days: WINDOW_DAYS },
  }];
}

/** site_coupon: promotions usage; notes when direct15 is missing (never creates it). */
export async function sensorSiteCoupon(client: Sb, now = new Date()): Promise<SitePulseItem[]> {
  const { data, error } = await client
    .from("promotions")
    .select("code, usage_count, usage_limit, is_active, end_date")
    .limit(1000);
  if (error) {
    return [gap("site-coupon-gap", "site_coupon", "Site coupon read failed", errMsg(error),
      "Fix promotions access; then summarize coupon usage.")];
  }
  const promos = (data || []) as { code?: string | null; usage_count?: unknown; usage_limit?: unknown; is_active?: boolean | null; end_date?: string | null }[];
  const out: SitePulseItem[] = [];
  const hasDirect15 = promos.some((p) => String(p?.code || "").toLowerCase() === DIRECT15_CODE);
  if (!hasDirect15) {
    out.push(gap("site-coupon-direct15-missing", "site_coupon", "Coupon direct15 not found in promotions",
      "Packing-label CTA (marketplace) promises 15% via direct15; no promotions row has that code.",
      "Justin: confirm whether direct15 lives elsewhere or should be created by hand. Brain does not create it."));
  }
  const active = promos.filter((p) => p?.is_active === true);
  const soon = daysAgoIso(-7, now);
  const nowIso = now.toISOString();
  const expiring = active.filter((p) => p.end_date && p.end_date >= nowIso && p.end_date <= soon);
  const nearLimit = active.filter((p) => {
    const lim = num(p.usage_limit), used = num(p.usage_count);
    return lim != null && lim > 0 && used != null && used >= lim * 0.9;
  });
  const top = [...active].sort((a, b) => (num(b.usage_count) || 0) - (num(a.usage_count) || 0)).slice(0, 3);
  if (active.length) {
    const flagged = expiring.length + nearLimit.length;
    out.push({
      id: "site-coupon-usage",
      theme: "site_coupon",
      severity: flagged ? "warn" : "info",
      title: "Site coupons: " + active.length + " active" + (expiring.length ? ", " + expiring.length + " ending in 7d" : "") + (nearLimit.length ? ", " + nearLimit.length + " near usage limit" : ""),
      detail: "Top usage: " + (top.map((p) => String(p.code) + " (" + (num(p.usage_count) || 0) + ")").join(", ") || "none"),
      propose: flagged
        ? "Decide extend/retire for the ending or capped codes; propose-only."
        : "No action; coupon context for the daily Pulse.",
      proposeOnly: true,
      payload: {
        active: active.length,
        expiring: expiring.map((p) => p.code),
        near_limit: nearLimit.map((p) => p.code),
        direct15_present: hasDirect15,
      },
    });
  }
  return out;
}

/** site_review: pending reviews and ratings at or below 2 (30d). */
export async function sensorSiteReview(client: Sb, now = new Date()): Promise<SitePulseItem[]> {
  const { data, error } = await client
    .from("reviews")
    .select("*")
    .limit(2000);
  if (error) {
    return [gap("site-review-gap", "site_review", "Site review read failed", errMsg(error),
      "Fix reviews access; then count pending and low ratings.")];
  }
  const rows = (data || []) as { rating?: unknown; status?: string | null; product_id?: string | null; created_at?: string | null }[];
  const since = daysAgoIso(WINDOW_DAYS, now);
  const pending = rows.filter((r) => String(r?.status || "") === "pending");
  const low = rows.filter((r) => {
    const rating = num(r?.rating);
    if (rating == null || rating > 2) return false;
    return !r.created_at || r.created_at >= since;
  });
  if (!pending.length && !low.length) return [];
  const lowCodes = [...new Set(low.map((r) => String(r.product_id || "")).filter(Boolean))].slice(0, 5);
  return [{
    id: "site-review-queue",
    theme: "site_review",
    severity: low.length || pending.length ? "warn" : "info",
    title: "Site reviews: " + pending.length + " pending, " + low.length + " rated 2 or lower (30d)",
    detail: lowCodes.length ? "Low ratings on: " + lowCodes.join(", ") : "No low ratings in the window.",
    propose: "Moderate pending reviews; draft a support reply for low ratings (support drafts only, nothing sent).",
    proposeOnly: true,
    payload: { pending: pending.length, low_rating: low.length, low_codes: lowCodes, window_days: WINDOW_DAYS },
  }];
}

/** site_cta: 30-day scans by order_source x label_type; proposes 15% copy rotation + packing-insert note. */
export async function sensorSiteCta(client: Sb, now = new Date()): Promise<SitePulseItem[]> {
  const { data, error } = await client
    .from("cta_label_scans")
    .select("order_source, label_type, scanned_at")
    .gte("scanned_at", daysAgoIso(WINDOW_DAYS, now))
    .limit(5000);
  if (error) {
    return [gap("site-cta-gap", "site_cta", "CTA scan read failed", errMsg(error),
      "Fix cta_label_scans access; then summarize scans by source and label type.")];
  }
  const rows = (data || []) as { order_source?: string | null; label_type?: string | null }[];
  const counts: Record<string, number> = {};
  for (const r of rows) {
    const key = String(r?.order_source || "unknown") + "/" + String(r?.label_type || "unknown");
    counts[key] = (counts[key] || 0) + 1;
  }
  const keys = Object.keys(counts).sort((a, b) => counts[b] - counts[a]);
  const summary = keys.length ? keys.map((k) => k + " " + counts[k]).join(", ") : "no scans";
  return [{
    id: "site-cta-rotation",
    theme: "site_cta",
    severity: "info",
    title: "CTA scans (30d): " + rows.length,
    detail: "By source/label: " + summary + ". 15% offer stays as-is (direct15 marketplace, review unlock on KK orders).",
    propose: "Copy rotation (propose-only): test one new 15% headline on the next label batch, and add a packing-insert note pointing marketplace buyers to the site. No reprint of the packing label.",
    proposeOnly: true,
    payload: { scans: rows.length, by_source_label: counts, window_days: WINDOW_DAYS },
  }];
}

type ProductRow = {
  id?: string;
  code?: string | null;
  name?: string | null;
  price?: unknown;
  unit_cost?: unknown;
  weight_g?: unknown;
  is_active?: boolean | null;
  site_only_backorder?: boolean | null;
  product_variants?: { stock?: unknown; is_active?: boolean | null; unit_cost_override_cents?: unknown; weight_g_override?: unknown }[] | null;
};

function activeStock(p: ProductRow): number {
  let s = 0;
  for (const v of p.product_variants || []) {
    if (v?.is_active === false) continue;
    const n = num(v?.stock);
    if (n != null && n > 0) s += n;
  }
  return s;
}

/** Fire-sale candidates (site_profit lever): only when ~$2 still clears after 20% off for 14 days.
 * Skips SKUs with any open Brain experiment (proposed|active) — same lock as auto fire-sale / price optimize.
 * Busy SKUs should not mint daily info-only noise while a test is already running. */
export async function sensorSiteFireSale(client: Sb): Promise<SitePulseItem[]> {
  const { data, error } = await client
    .from("products")
    .select("id, code, name, price, unit_cost, weight_g, is_active, product_variants(stock, is_active, unit_cost_override_cents, weight_g_override)")
    .eq("is_active", true)
    .limit(1000);
  if (error) {
    return [gap("site-fire-sale-gap", "site_profit", "Fire-sale candidate read failed", errMsg(error),
      "Fix products access; then list fire-sale candidates that clear ~$2 after the discount.")];
  }
  // Fail-open on experiment read: still propose candidates rather than hide the sensor.
  const ex = await client.from("brain_experiments").select("sku, status, is_test").in("status", ["proposed", "active"]).limit(2000);
  const exRows = ex?.error ? [] : (Array.isArray(ex?.data) ? ex.data : []);
  const openExp = new Set(
    exRows
      .filter((e: { is_test?: unknown }) => e && e.is_test !== true)
      .map((e: { sku?: unknown }) => String(e.sku || "").toUpperCase())
      .filter(Boolean),
  );
  const cands = ((data || []) as ProductRow[])
    .map((p) => ({ p, stock: activeStock(p), profit: fireSaleProfitCents(p.price, conservativeLandedUsd(p, p.product_variants), FIRE_SALE_DEFAULT_PCT, conservativeLabelUsd(p.weight_g)) }))
    .filter((c) => c.stock > 0 && c.profit != null && c.profit >= SITE_SOFT_PROFIT_CENTS)
    .filter((c) => !openExp.has(String(c.p.code || "").toUpperCase()))
    .sort((a, b) => b.stock - a.stock || (b.profit as number) - (a.profit as number))
    .slice(0, FIRE_SALE_CAP);
  return cands.map(({ p, stock, profit }) => ({
    id: "site-fire-sale-" + String(p.code || p.id),
    theme: "site_profit" as const,
    severity: "warn" as const,
    sku: p.code || undefined,
    title: "Fire-sale candidate: " + String(p.code || "") + " " + String(p.name || ""),
    detail: "Stock " + stock + ". After " + FIRE_SALE_DEFAULT_PCT + "% off: ~" + usd(profit as number) + " per sale (price - landed CPI - card fee - label). Check bundle context first.",
    propose: "Site-only fire sale " + FIRE_SALE_DEFAULT_PCT + "% for " + FIRE_SALE_DEFAULT_DAYS + " days via a promotions row; Justin confirms first.",
    proposeOnly: true as const,
    payload: {
      product_id: p.id,
      code: p.code,
      pct: FIRE_SALE_DEFAULT_PCT,
      days: FIRE_SALE_DEFAULT_DAYS,
      est_profit_cents: profit,
      stock,
      lever: "promo",
    },
  }));
}

/** Backorder parcel pings: flagged site-only backorder SKUs at 0 stock. Missing column -> no items, no throw. */
export async function sensorSiteBackorder(client: Sb): Promise<SitePulseItem[]> {
  let data: unknown;
  try {
    const res = await client
      .from("products")
      .select("*, product_variants(stock, is_active)")
      .eq("site_only_backorder", true)
      .limit(500);
    if (res?.error) return [];
    data = res?.data;
  } catch {
    return [];
  }
  const rows = ((data || []) as ProductRow[]).filter((p) => p && p.site_only_backorder === true);
  const out = rows.filter((p) => activeStock(p) <= 0);
  if (!out.length) return [];
  const codes = out.map((p) => String(p.code || p.id)).slice(0, 10);
  return [{
    id: "site-backorder-parcel",
    theme: "site_profit",
    severity: "warn",
    title: "Site-only backorder: " + out.length + " SKU(s) at 0 stock",
    detail: "Flagged site_only_backorder (KK site only, never eBay/Amazon): " + codes.join(", ") + ". Storefront promise is " + BACKORDER_WEEKS_LOCKED + ".",
    propose: "Add these to the next consolidated parcel proposal (plan 13 proposes; nothing purchases here).",
    proposeOnly: true,
    payload: { codes, count: out.length, wait: BACKORDER_WEEKS_LOCKED },
  }];
}

async function safe(fn: () => Promise<SitePulseItem[]>, id: string, theme: SiteTheme): Promise<SitePulseItem[]> {
  try {
    return await fn();
  } catch (e) {
    return [gap(id, theme, "Site sensor error", errMsg(e), "Check the site sensor read; no action taken.")];
  }
}

/** Run every site sensor. Read-only; every item proposeOnly. No insertDecision here. */
export async function runSiteSensors(client: Sb, now = new Date()): Promise<SitePulseItem[]> {
  const parts = await Promise.all([
    safe(() => sensorSiteProfit(client, now), "site-profit-error", "site_profit"),
    safe(() => sensorSiteFireSale(client), "site-fire-sale-error", "site_profit"),
    safe(() => sensorSiteBackorder(client), "site-backorder-error", "site_profit"),
    safe(() => sensorSiteCoupon(client, now), "site-coupon-error", "site_coupon"),
    safe(() => sensorSiteReview(client, now), "site-review-error", "site_review"),
    safe(() => sensorSiteCta(client, now), "site-cta-error", "site_cta"),
  ]);
  return parts.flat().map((i) => ({ ...i, proposeOnly: true as const }));
}
