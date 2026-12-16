/** eBay Pulse sensors — propose-first; honor ebay_do_not_list.
 *
 * Verified against live schema (yxdzvzscufkvewecvagq, 2026-12-05):
 * - products: code, name, ebay_status, ebay_do_not_list, ebay_offer_id, ebay_listing_id,
 *   primary_image_url, catalog_image_url, ebay_ad_rate_pct
 * - product_variants(product_id, stock, is_active); product_gallery_images(product_id, url, is_active)
 * - v_inventory_channel_sync_candidates(variant_id, product_id, internal_sku, available_qty_nonneg,
 *   ebay_current_qty, ebay_listing_status, ebay_sync_action) — stock + ads sensors (safe-acts phase 9)
 * - v_ebay_product_recent_sales(product_code, sold_at, kk_order_id, quantity)
 * - v_ebay_order_profit(kk_order_id, ebay_net_profit_cents, finance_status)
 */
import type { PulseItem } from "./brainPulseUtils.ts";
import { buildRestockParcelProposal } from "./parcelProposal.ts";
import { runSiteSensors } from "./brainSiteSensors.ts";
import { readAnalyticsViewsFlag, type SensorPair } from "./brainAnalyticsCompare.ts";
// brain/63-activity-choices phase 3: per-SKU under-$2 proposals (replaces the shop-wide soft-profit note).
import { buildUnderTwoItems, type UnderTwoSku } from "./brainChoiceCore.ts";
import { minPriceForProfit } from "./brainPriceFloor.ts";
import { isFrozenCoin } from "./holdAutofillCore.ts";

// deno-lint-ignore no-explicit-any
type Sb = any;

const SOFT_PROFIT_CENTS = 200; // ~$2 soft bar (context applied in copy)

function daysAgoIso(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString();
}

function skipDoNotList(row: { ebay_do_not_list?: boolean | null }): boolean {
  return row?.ebay_do_not_list === true;
}

type ChannelRow = {
  variant_id: string;
  product_id: string;
  internal_sku: string | null;
  available_qty_nonneg: number | null;
  ebay_current_qty: number | null;
  ebay_listing_status: string | null;
  ebay_sync_action: string | null;
};

type ChannelProduct = {
  id: string;
  code: string;
  name: string | null;
  ebay_do_not_list: boolean | null;
  ebay_ad_rate_pct: number | string | null;
};

const LOWER_ACTIONS = new Set(["update_qty", "variation_update_qty"]);

function isActiveListing(r: ChannelRow): boolean {
  return String(r.ebay_listing_status || "").toLowerCase() === "active";
}

function qtyOrNull(v: unknown): number | null {
  if (v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/**
 * Active-listing channel rows (sellable qty from v_inventory_channel_sync_candidates) plus their
 * products. Do-not-list is read per product and fails closed: a lookup error throws, and any
 * product whose flag is not exactly `false` (true, null, missing) is dropped.
 */
async function loadActiveChannelRows(
  client: Sb,
  tag: string,
): Promise<{ rows: ChannelRow[]; products: Map<string, ChannelProduct> }> {
  const { data, error } = await client
    .from("v_inventory_channel_sync_candidates")
    .select(
      "variant_id, product_id, internal_sku, available_qty_nonneg, ebay_current_qty, ebay_listing_status, ebay_sync_action",
    )
    .limit(5000);
  if (error) throw new Error(`${tag}:channel_rows:${error.message}`);
  const active = ((data || []) as ChannelRow[]).filter(isActiveListing);

  const productIds = [...new Set(active.map((r) => String(r.product_id)))];
  const products = new Map<string, ChannelProduct>();
  if (productIds.length) {
    const { data: pData, error: pErr } = await client
      .from("products")
      .select("id, code, name, ebay_do_not_list, ebay_ad_rate_pct")
      .in("id", productIds);
    if (pErr) throw new Error(`${tag}:do_not_list_lookup:${pErr.message}`);
    for (const p of (pData || []) as ChannelProduct[]) {
      if (p.ebay_do_not_list !== false) continue; // fail closed
      if (!p.code) continue;
      products.set(String(p.id), p);
    }
  }
  return { rows: active.filter((r) => products.has(String(r.product_id))), products };
}

/**
 * Phase 6 (rewritten in safe-acts phase 9) — admin sellable qty vs eBay qty (propose lower-only).
 * Reads v_inventory_channel_sync_candidates (available_qty_nonneg = GREATEST(get_channel_sync_available_qty, 0),
 * so virtual 2-packs and reservations are handled) instead of raw product_variants.stock / products.ebay_status.
 */
export async function sensorStockSync(client: Sb): Promise<PulseItem[]> {
  const { data, error } = await client
    .from("products")
    .select("code, name, ebay_status, ebay_do_not_list, ebay_offer_id, ebay_listing_id")
    .eq("ebay_status", "active")
    .eq("ebay_do_not_list", false)
    .limit(200);
  if (error) throw new Error(`stock_sensor:${error.message}`);

  const items: PulseItem[] = [];
  for (const p of data || []) {
    if (skipDoNotList(p)) continue;
    const missingOffer = !p.ebay_offer_id && !p.ebay_listing_id;
    if (missingOffer) {
      items.push({
        id: `stock-missing-ids-${p.code}`,
        theme: "stock_sync",
        severity: "warn",
        sku: p.code,
        title: "Active eBay product missing offer/listing ids",
        detail: `${p.name || p.code} is ebay_status=active but offer/listing ids look empty — qty sync may be blind.`,
        propose: `Review listing link for ${p.code}; re-sync inventory cache / re-attach offer before trusting qty.`,
        proposeOnly: true,
      });
    }
  }

  const { rows, products } = await loadActiveChannelRows(client, "stock_oos_sensor");

  type Gap = { sku: string; sellable: number; ebay: number };
  const lowerByProduct = new Map<string, Gap[]>();
  const raises: Array<Gap & { code: string }> = [];
  for (const r of rows) {
    const ebay = qtyOrNull(r.ebay_current_qty);
    const sellable = qtyOrNull(r.available_qty_nonneg);
    if (ebay == null || sellable == null) continue; // unknown qty → never flag
    const p = products.get(String(r.product_id));
    if (!p) continue;
    const sku = r.internal_sku || String(r.variant_id);
    if (sellable < ebay) {
      if (!LOWER_ACTIONS.has(String(r.ebay_sync_action || ""))) continue;
      const list = lowerByProduct.get(p.code) || [];
      list.push({ sku, sellable, ebay });
      lowerByProduct.set(p.code, list);
    } else if (sellable > ebay) {
      raises.push({ code: p.code, sku, sellable, ebay });
    }
  }

  const codes = [...lowerByProduct.keys()].sort();
  for (const code of codes) {
    const gaps = lowerByProduct.get(code) || [];
    const pid = [...products.values()].find((p) => p.code === code);
    const allRowsForProduct = rows.filter((r) => products.get(String(r.product_id))?.code === code);
    const allZero = allRowsForProduct.every((r) => (qtyOrNull(r.available_qty_nonneg) ?? 0) <= 0);
    const perSku = gaps.map((g) => `${g.sku}: sellable ${g.sellable} vs eBay ${g.ebay}`).join("; ");
    const name = pid?.name || code;
    items.push({
      id: allZero ? `stock-oos-live-${code}` : `stock-over-live-${code}`,
      theme: "stock_sync",
      severity: "action",
      sku: code,
      title: allZero ? "Sellable 0 while eBay listing still shows qty" : "eBay qty above sellable qty",
      detail: `${name} — ${perSku}. Oversell risk.`,
      propose: `Lower eBay qty to sellable for ${code} (lower-only, confirm from the bell; never raise).`,
      proposeOnly: true,
    });
  }

  if (raises.length) {
    const list = raises
      .sort((a, b) => a.code.localeCompare(b.code) || a.sku.localeCompare(b.sku))
      .map((g) => `${g.sku}: sellable ${g.sellable} vs eBay ${g.ebay}`)
      .join("; ");
    items.push({
      id: "stock-raise-summary",
      theme: "stock_sync",
      severity: "info",
      title: `eBay qty below sellable on ${raises.length} SKU(s)`,
      detail: list,
      propose: "Raising eBay qty is propose-only (restock sync from inventory); no safe act.",
      proposeOnly: true,
    });
  }

  return items;
}

/** Phase 7 — multi-buy rate from eBay recent sales (grouped by order). */
export async function sensorMultiBuy(client: Sb): Promise<PulseItem[]> {
  const { data, error } = await client
    .from("v_ebay_product_recent_sales")
    .select("kk_order_id, product_code, quantity, sold_at")
    .gte("sold_at", daysAgoIso(30))
    .limit(2000);
  if (error) {
    return [{
      id: "multi-buy-gap",
      theme: "multi_buy",
      severity: "info",
      title: "Multi-buy sensor read failed",
      detail: error.message,
      propose: "Fix v_ebay_product_recent_sales access; then report 2-pack rate vs ebay/01-bundles math.",
      proposeOnly: true,
    }];
  }

  const byOrder = new Map<string, { units: number; codes: Set<string> }>();
  for (const row of data || []) {
    const id = String(row.kk_order_id || "");
    if (!id) continue;
    const entry = byOrder.get(id) || { units: 0, codes: new Set<string>() };
    entry.units += Number(row.quantity) || 0;
    if (row.product_code) entry.codes.add(String(row.product_code));
    byOrder.set(id, entry);
  }

  const orders = byOrder.size;
  if (!orders) return [];

  let multi = 0;
  for (const e of byOrder.values()) {
    if (e.units >= 2 || e.codes.size >= 2) multi += 1;
  }
  const rate = multi / orders;
  const pct = (rate * 100).toFixed(0);

  if (rate < 0.25) {
    return [{
      id: "multi-buy-low",
      theme: "multi_buy",
      severity: "warn",
      title: `Multi-buy rate low last 30d (${pct}%)`,
      detail: `${multi}/${orders} eBay orders were multi-unit or multi-product.`,
      propose: "Review 2-pack / volume promo paths from ebay/01-bundles; propose bundles where math clears (skip do-not-list).",
      proposeOnly: true,
    }];
  }
  return [{
    id: "multi-buy-ok",
    theme: "multi_buy",
    severity: "info",
    title: `Multi-buy rate OK last 30d (${pct}%)`,
    detail: `${multi}/${orders} eBay orders multi-unit or multi-product.`,
    propose: "No change required unless a hero SKU is single-only — check bundles plan for upside.",
    proposeOnly: true,
  }];
}

/** Phase 8 — listing health gaps (images/title); CTR not stored first-party. */
export async function sensorListingHealth(client: Sb): Promise<PulseItem[]> {
  const { data, error } = await client
    .from("products")
    .select(
      "code, name, ebay_status, ebay_do_not_list, primary_image_url, catalog_image_url, product_gallery_images(url, is_active)",
    )
    .eq("ebay_status", "active")
    .eq("ebay_do_not_list", false)
    .limit(200);
  if (error) throw new Error(`listing_health:${error.message}`);

  const items: PulseItem[] = [];
  for (const p of data || []) {
    if (skipDoNotList(p)) continue;
    const gallery = (Array.isArray(p.product_gallery_images) ? p.product_gallery_images : [])
      .filter((g: { is_active?: boolean }) => g.is_active !== false);
    const hasImg = Boolean(p.primary_image_url || p.catalog_image_url || gallery.length);
    if (!hasImg) {
      items.push({
        id: `img-gap-${p.code}`,
        theme: "listing_health",
        severity: "action",
        sku: p.code,
        title: "Active listing missing images",
        detail: `${p.name || p.code} has no primary/catalog/gallery image.`,
        propose: "One lever: add vendor baseline image (then AI improve later). Do not also change title/price this window.",
        proposeOnly: true,
      });
    }
    if (!p.name || String(p.name).trim().length < 8) {
      items.push({
        id: `title-gap-${p.code}`,
        theme: "listing_health",
        severity: "warn",
        sku: p.code,
        title: "Thin product name for listing",
        detail: "Name looks too short for a healthy eBay title seed.",
        propose: "One lever: draft a stronger title (propose-only).",
        proposeOnly: true,
      });
    }
  }

  items.push({
    id: "ctr-gap-note",
    theme: "listing_health",
    severity: "info",
    title: "CTR/impressions not wired in-repo yet",
    detail: "No first-party CTR table found — sensor cannot rank traffic gaps until an Analytics import exists.",
    propose: "Park CTR ranking; use image/title gaps above. Optional later: eBay Analytics API.",
    proposeOnly: true,
  });

  return items;
}

/** Phase 9 — ads vs stock (sellable qty from v_inventory_channel_sync_candidates, active listings only). */
export async function sensorAds(client: Sb): Promise<PulseItem[]> {
  const { rows, products } = await loadActiveChannelRows(client, "ads_sensor");

  const sellableByProduct = new Map<string, { sellable: number; unknown: boolean }>();
  for (const r of rows) {
    const pid = String(r.product_id);
    const cur = sellableByProduct.get(pid) || { sellable: 0, unknown: false };
    const q = qtyOrNull(r.available_qty_nonneg);
    if (q == null) cur.unknown = true;
    else cur.sellable += q;
    sellableByProduct.set(pid, cur);
  }

  const items: PulseItem[] = [];
  const pids = [...sellableByProduct.keys()].sort((a, b) =>
    (products.get(a)?.code || "").localeCompare(products.get(b)?.code || "")
  );
  for (const pid of pids) {
    const p = products.get(pid);
    const s = sellableByProduct.get(pid);
    if (!p || !s) continue;
    const rate = p.ebay_ad_rate_pct != null ? Number(p.ebay_ad_rate_pct) : null;

    if (rate != null && rate > 0 && !s.unknown && s.sellable <= 0) {
      items.push({
        id: `ads-oos-${p.code}`,
        theme: "ads",
        severity: "action",
        sku: p.code,
        title: "Promoted while sellable qty is 0",
        detail: `Ad rate ${rate}% on an active listing with 0 sellable — likely waste.`,
        propose: `Propose set ad rate to 0% for ${p.code} until restocked (propose-only; never negative-profit sales).`,
        proposeOnly: true,
      });
    }
    if ((rate == null || rate === 0) && s.sellable >= 20) {
      items.push({
        id: `ads-zero-${p.code}`,
        theme: "ads",
        severity: "info",
        sku: p.code,
        title: "In-stock with 0% ads",
        detail: `Sellable ~${s.sellable}, not promoted.`,
        propose: "Consider a small test rate if contribution stays at or above the soft bar after ads (propose-only).",
        proposeOnly: true,
      });
    }
  }
  return items.slice(0, 25);
}

/** Phase 10 — soft profit flags from eBay order profit (recent orders). */
export async function sensorSoftProfit(client: Sb): Promise<PulseItem[]> {
  const { data: recent, error: recentErr } = await client
    .from("v_ebay_product_recent_sales")
    .select("kk_order_id")
    .gte("sold_at", daysAgoIso(14))
    .limit(1000);
  if (recentErr) {
    return [{
      id: "soft-profit-gap",
      theme: "soft_profit",
      severity: "info",
      title: "Soft-profit sensor read failed",
      detail: recentErr.message,
      propose: "Fix v_ebay_product_recent_sales access; then flag eBay sales under ~$2 with bundle context.",
      proposeOnly: true,
    }];
  }

  const orderIds = [...new Set((recent || []).map((r: { kk_order_id?: string }) => String(r.kk_order_id || "")).filter(Boolean))];
  if (!orderIds.length) return [];

  const { data, error } = await client
    .from("v_ebay_order_profit")
    .select("kk_order_id, ebay_net_profit_cents, finance_status")
    .in("kk_order_id", orderIds)
    .limit(1000);
  if (error) {
    return [{
      id: "soft-profit-gap",
      theme: "soft_profit",
      severity: "info",
      title: "Soft-profit view read failed",
      detail: error.message,
      propose: "Fix v_ebay_order_profit access; then flag eBay sales under ~$2 with bundle context.",
      proposeOnly: true,
    }];
  }

  // Skip rows still waiting on eBay finance sync — profit is estimated/null there.
  const done = (data || []).filter((r: { finance_status?: string | null; ebay_net_profit_cents?: number | null }) =>
    String(r.finance_status || "").toLowerCase() === "complete" && r.ebay_net_profit_cents != null && Number(r.ebay_net_profit_cents) > -50000);
  if (!done.length) return [];

  // brain/63 phase 3: one proposed row per weak SKU (single-product orders only, so profit is not misattributed).
  const { data: lines, error: lineErr } = await client
    .from("v_ebay_product_recent_sales")
    .select("kk_order_id, product_code")
    .in("kk_order_id", done.map((r: { kk_order_id: string }) => r.kk_order_id))
    .limit(2000);
  if (lineErr) return [];
  const codesByOrder = new Map<string, Set<string>>();
  for (const l of (lines || []) as { kk_order_id?: string; product_code?: string }[]) {
    const id = String(l.kk_order_id || ""), code = String(l.product_code || "").toUpperCase();
    if (!id || !code) continue;
    (codesByOrder.get(id) || codesByOrder.set(id, new Set()).get(id)!).add(code);
  }
  const bySku = new Map<string, { orders: number; profit: number }>();
  for (const r of done as { kk_order_id: string; ebay_net_profit_cents: number }[]) {
    const codes = codesByOrder.get(String(r.kk_order_id));
    if (!codes || codes.size !== 1) continue;
    const code = [...codes][0];
    const cur = bySku.get(code) || { orders: 0, profit: 0 };
    cur.orders += 1;
    cur.profit += Number(r.ebay_net_profit_cents);
    bySku.set(code, cur);
  }
  const weak = [...bySku.entries()].filter(([, v]) => v.orders > 0 && v.profit / v.orders < SOFT_PROFIT_CENTS);
  if (!weak.length) return [];
  const { data: prods, error: pErr } = await client
    .from("products")
    .select("id, code, name, ebay_price_cents, ebay_ad_rate_pct, ebay_do_not_list, unit_cost, weight_g")
    .in("code", weak.map(([c]) => c));
  if (pErr) return [];
  const byCode = new Map(((prods || []) as Record<string, unknown>[]).map((p) => [String(p.code || "").toUpperCase(), p]));
  const skus: UnderTwoSku[] = weak.map(([code, v]) => {
    const p = byCode.get(code) || {};
    const landed = p.unit_cost == null ? null : Number(p.unit_cost);
    const adPct = p.ebay_ad_rate_pct == null ? 0 : Number(p.ebay_ad_rate_pct);
    const weightG = p.weight_g == null ? null : Number(p.weight_g);
    const floor = landed == null ? null : minPriceForProfit({ adPct, landed, weightG, targetProfit: 0 });
    const bar = landed == null ? null : minPriceForProfit({ adPct, landed, weightG, targetProfit: SOFT_PROFIT_CENTS / 100 });
    return {
      sku: code,
      product_id: p.id ? String(p.id) : null,
      orders: v.orders,
      avg_profit_cents: Math.round(v.profit / v.orders),
      price_cents: p.ebay_price_cents == null ? null : Number(p.ebay_price_cents),
      ad_pct: Number.isFinite(adPct) ? adPct : null,
      floor_cents: floor == null ? null : Math.round(floor * 100),
      bar_price_cents: bar == null ? null : Math.round(bar * 100),
      do_not_list: p.ebay_do_not_list === false ? false : true,
      frozen: isFrozenCoin(code, p.name),
    };
  });
  // Snoozes are applied again in the store step (filterSnoozed); the sensor stays read-only on products/views.
  return buildUnderTwoItems(skus, [], Date.now()) as unknown as PulseItem[];
}

const REVIVE_EMAIL_CAP = 5;

/** Phase 11 — revive candidates, uncapped. Old path: products + v_ebay_product_recent_sales.
 *  Views path (brain/26): v_brain_listing_health (already DO-NOT-LIST exactly false) ebay_units_30d = 0. */
export async function reviveCandidates(client: Sb, useViews = false): Promise<PulseItem[]> {
  const toItem = (p: { code?: string | null; name?: string | null }): PulseItem => ({
    id: `revive-${p.code}`,
    theme: "revive",
    severity: "warn",
    sku: p.code ?? undefined,
    title: "No eBay sales in 30d (active)",
    detail: `${p.name || p.code} — start revive checklist before propose-end. Use 90d secondary for seasonal.`,
    propose: `Open revive checklist for ${p.code} (price, bundle, images, title, ads). Propose-end only after logged results — never auto-end.`,
    proposeOnly: true,
  } as PulseItem);

  if (useViews) {
    const { data, error } = await client
      .from("v_brain_listing_health")
      .select("sku, name, ebay_status, ebay_units_30d")
      .eq("ebay_status", "active")
      .limit(200);
    if (error) throw new Error(`revive_sensor_views:${error.message}`);
    return (data || [])
      .filter((r: { ebay_units_30d?: number | null }) => Number(r.ebay_units_30d || 0) === 0)
      .map((r: { sku?: string; name?: string | null }) => toItem({ code: r.sku, name: r.name }));
  }

  const { data: active, error } = await client
    .from("products")
    .select("code, name, ebay_status, ebay_do_not_list")
    .eq("ebay_status", "active")
    .eq("ebay_do_not_list", false)
    .limit(200);
  if (error) throw new Error(`revive_sensor:${error.message}`);

  const { data: sales, error: salesErr } = await client
    .from("v_ebay_product_recent_sales")
    .select("product_code")
    .gte("sold_at", daysAgoIso(30))
    .limit(2000);
  if (salesErr) throw new Error(`revive_sales:${salesErr.message}`);

  const sold = new Set<string>((sales || []).map((r: { product_code?: string }) => String(r.product_code || "")));
  const items: PulseItem[] = [];
  for (const p of active || []) {
    if (skipDoNotList(p)) continue;
    if (sold.has(String(p.code))) continue;
    items.push(toItem(p));
  }
  return items;
}

/** Phase 11 — revive / propose-end candidates (active on eBay, no recent sales), capped for the email. */
export async function sensorRevive(client: Sb, useViews = false): Promise<PulseItem[]> {
  const items = await reviveCandidates(client, useViews);
  const shown = items.slice(0, REVIVE_EMAIL_CAP);
  if (items.length > REVIVE_EMAIL_CAP) {
    shown.push({
      id: "revive-more",
      theme: "revive",
      severity: "info",
      title: `${items.length - REVIVE_EMAIL_CAP} more revive candidates not listed`,
      detail: `${items.length} active eBay listings had no sale in 30d; showing the first ${REVIVE_EMAIL_CAP} to keep the email short.`,
      propose: "Work the revive checklist in batches; ask Smojo for the full list.",
      proposeOnly: true,
    });
  }
  return shown;
}

function velocityItems(recent: Map<string, number>, prior: Map<string, number>): PulseItem[] {
  const items: PulseItem[] = [];
  for (const [code, r] of recent.entries()) {
    const p = prior.get(code) || 0;
    const priorWeeklyRate = (p / 23) * 7;
    if (r >= 3 && r > Math.max(2, priorWeeklyRate * 2)) {
      items.push({
        id: `vel-${code}`,
        theme: "velocity",
        severity: "action",
        sku: code,
        title: "Sell-through spike (7d)",
        detail: `${r} units in the last 7d vs ${p} in the prior 23d of the 30d window.`,
        propose: `Email early restock attention for ${code} even if the formula is not yet at "order now".`,
        proposeOnly: true,
      });
    }
  }
  return items;
}

/** Phase 12 — velocity spike candidates, uncapped. Old path: raw v_ebay_product_recent_sales rows.
 *  Views path (brain/26): v_brain_sku_velocity ebay_units_7d vs (ebay_units_30d - ebay_units_7d). */
export async function velocityCandidates(client: Sb, useViews = false): Promise<PulseItem[]> {
  const gap = (msg: string): PulseItem[] => [{
    id: "velocity-gap",
    theme: "velocity",
    severity: "info",
    title: "Velocity sensor read failed",
    detail: msg,
    propose: useViews
      ? "Fix v_brain_sku_velocity access or turn act_type_enabled.analytics_views off; then email early on sell-through spikes."
      : "Fix v_ebay_product_recent_sales access; then email early on sell-through spikes.",
    proposeOnly: true,
  }];
  const recent = new Map<string, number>();
  const prior = new Map<string, number>();

  if (useViews) {
    const { data, error } = await client
      .from("v_brain_sku_velocity")
      .select("sku, ebay_units_7d, ebay_units_30d")
      .gt("ebay_units_30d", 0)
      .limit(2000);
    if (error) return gap(error.message);
    for (const row of data || []) {
      const code = String(row.sku || "");
      if (!code) continue;
      const r7 = Number(row.ebay_units_7d) || 0;
      const r30 = Number(row.ebay_units_30d) || 0;
      if (r7 > 0) recent.set(code, r7);
      if (r30 - r7 > 0) prior.set(code, r30 - r7);
    }
    return velocityItems(recent, prior);
  }

  const d7ms = new Date(daysAgoIso(7)).getTime();
  const { data, error } = await client
    .from("v_ebay_product_recent_sales")
    .select("product_code, quantity, sold_at")
    .gte("sold_at", daysAgoIso(30))
    .limit(2000);
  if (error) return gap(error.message);
  for (const row of data || []) {
    const code = String(row.product_code || "");
    if (!code) continue;
    const q = Number(row.quantity) || 0;
    if (new Date(row.sold_at).getTime() >= d7ms) recent.set(code, (recent.get(code) || 0) + q);
    else prior.set(code, (prior.get(code) || 0) + q);
  }
  return velocityItems(recent, prior);
}

/** Phase 12 — velocity spikes (last 7d vs prior 23d of a 30d window), capped. */
export async function sensorVelocity(client: Sb, useViews = false): Promise<PulseItem[]> {
  return (await velocityCandidates(client, useViews)).slice(0, 15);
}

/** brain/26 phase 3 — old vs views pairs for mode analytics_compare (uncapped candidate lists). */
export function analyticsSensorPairs(client: Sb): Record<string, SensorPair> {
  return {
    revive: { old: () => reviveCandidates(client, false), views: () => reviveCandidates(client, true) },
    velocity: { old: () => velocityCandidates(client, false), views: () => velocityCandidates(client, true) },
  };
}

/** brain/13-restock-parcel phase 6 — one parcel order-list proposal (0–1 items, theme "restock", never
 *  stock_sync). Compute-only: the store path writes the bell row and its proposed decision. A loader
 *  error becomes an info item (never stored on the bell). Quiet healthy-cover nights emit nothing. */
export async function sensorRestockParcel(client: Sb): Promise<PulseItem[]> {
  try {
    const { item, meta } = await buildRestockParcelProposal(client);
    if (meta.status === "error") {
      return [{
        id: "restock-parcel-gap",
        theme: "restock",
        severity: "info",
        title: "Restock parcel sensor read failed",
        detail: meta.error || "restock loader error",
        propose: "Check brain_restock_cover / brain_restock_cash_cap (migration 20261225) and re-run mode:\"restock\".",
        proposeOnly: true,
      }];
    }
    if (!item || item.theme !== "restock") return [];
    return [item as PulseItem];
  } catch (e) {
    return [{
      id: "restock-parcel-gap",
      theme: "restock",
      severity: "info",
      title: "Restock parcel sensor crashed",
      detail: e instanceof Error ? e.message : String(e),
      propose: "Check the restock loader (_shared/parcelProposal.ts) and re-run mode:\"restock\".",
      proposeOnly: true,
    }];
  }
}

export async function runAllSensors(client: Sb): Promise<PulseItem[]> {
  // brain/26 phase 3: views only when act_type_enabled.analytics_views is exactly true; unreadable => old queries.
  const useViews = (await readAnalyticsViewsFlag(client)).on === true;
  const batches = await Promise.all([
    sensorStockSync(client),
    sensorMultiBuy(client),
    sensorListingHealth(client),
    sensorAds(client),
    sensorSoftProfit(client),
    sensorRevive(client, useViews),
    sensorVelocity(client, useViews),
    sensorRestockParcel(client),
    // brain/17 phase 3: site sensors (read-only, proposeOnly; store stamps levers via THEME_LEVERS, no insertDecision here)
    runSiteSensors(client) as Promise<PulseItem[]>,
  ]);
  return batches.flat();
}
