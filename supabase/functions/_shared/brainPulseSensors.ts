/** eBay Pulse sensors — propose-first; honor ebay_do_not_list. */
import type { PulseItem } from "./brainPulseUtils.ts";

// deno-lint-ignore no-explicit-any
type Sb = any;

const SOFT_PROFIT_CENTS = 200; // ~$2 soft bar (context applied in copy)

function skipDoNotList(row: { ebay_do_not_list?: boolean | null; code?: string }): boolean {
  return row?.ebay_do_not_list === true;
}

/** Phase 6 — admin vs eBay cache traps (propose sync). */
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
        title: `Active eBay product missing offer/listing ids`,
        detail: `${p.name || p.code} is ebay_status=active but offer/listing ids look empty — qty sync may be blind.`,
        propose: `Review listing link for ${p.code}; re-sync inventory cache / re-attach offer before trusting qty.`,
        proposeOnly: true,
      });
    }
  }

  // Cache-missing style: products active on eBay with zero variant stock (OOS trap)
  const { data: oos, error: oosErr } = await client
    .from("products")
    .select("code, name, ebay_status, ebay_do_not_list, product_variants(stock, is_active)")
    .eq("ebay_status", "active")
    .eq("ebay_do_not_list", false)
    .limit(200);
  if (oosErr) throw new Error(`stock_oos_sensor:${oosErr.message}`);

  for (const p of oos || []) {
    if (skipDoNotList(p)) continue;
    const variants = Array.isArray(p.product_variants) ? p.product_variants : [];
    const active = variants.filter((v: { is_active?: boolean }) => v.is_active !== false);
    const stockSum = active.reduce((n: number, v: { stock?: number }) => n + (Number(v.stock) || 0), 0);
    if (active.length && stockSum <= 0) {
      items.push({
        id: `stock-oos-live-${p.code}`,
        theme: "stock_sync",
        severity: "action",
        sku: p.code,
        title: `Admin stock 0 while eBay still active`,
        detail: `${p.name || p.code}: variant stock sums to 0 — risk of oversell / stale eBay qty.`,
        propose: `Propose qty sync / OOS end-or-hide for ${p.code} (propose-only; no blind overwrite).`,
        proposeOnly: true,
      });
    }
  }

  return items;
}

/** Phase 7 — multi-buy / bundle rate sketch from recent eBay orders. */
export async function sensorMultiBuy(client: Sb): Promise<PulseItem[]> {
  const since = new Date();
  since.setUTCDate(since.getUTCDate() - 30);
  const { data, error } = await client
    .from("orders")
    .select("id, channel, created_at, order_items(quantity, product_code)")
    .gte("created_at", since.toISOString())
    .ilike("channel", "%ebay%")
    .limit(500);
  if (error) {
    // Soft-fail if schema differs
    return [{
      id: "multi-buy-gap",
      theme: "multi_buy",
      severity: "info",
      title: "Multi-buy sensor needs order_items shape check",
      detail: error.message,
      propose: "Confirm orders/order_items columns; then report 2-pack rate vs ebay/01-bundles math.",
      proposeOnly: true,
    }];
  }

  let orders = 0;
  let multi = 0;
  for (const o of data || []) {
    orders += 1;
    const items = Array.isArray(o.order_items) ? o.order_items : [];
    const units = items.reduce((n: number, it: { quantity?: number }) => n + (Number(it.quantity) || 0), 0);
    if (units >= 2 || items.length >= 2) multi += 1;
  }
  if (!orders) return [];

  const rate = multi / orders;
  if (rate < 0.25) {
    return [{
      id: "multi-buy-low",
      theme: "multi_buy",
      severity: "warn",
      title: `Multi-buy rate low last 30d (${(rate * 100).toFixed(0)}%)`,
      detail: `${multi}/${orders} eBay orders looked multi-unit/multi-line.`,
      propose: "Review 2-pack / volume promo paths from ebay/01-bundles; propose bundles where math clears (skip do-not-list).",
      proposeOnly: true,
    }];
  }
  return [{
    id: "multi-buy-ok",
    theme: "multi_buy",
    severity: "info",
    title: `Multi-buy rate OK last 30d (${(rate * 100).toFixed(0)}%)`,
    detail: `${multi}/${orders} eBay orders multi-unit/multi-line.`,
    propose: "No change required unless a hero SKU is single-only — check bundles plan for upside.",
    proposeOnly: true,
  }];
}

/** Phase 8 — listing health gaps (images/title); CTR may be unavailable. */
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
        propose: `One lever: add vendor baseline image (then AI improve later). Do not also change title/price this window.`,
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
    detail: "No first-party CTR table found — sensor cannot rank traffic gaps until Analytics import exists.",
    propose: "Park CTR ranking; use image/title gaps above. Optional later: eBay Analytics API.",
    proposeOnly: true,
  });

  return items;
}

/** Phase 9 — ads vs stock. */
export async function sensorAds(client: Sb): Promise<PulseItem[]> {
  const { data, error } = await client
    .from("products")
    .select("code, name, ebay_status, ebay_do_not_list, ebay_ad_rate_pct, product_variants(stock, is_active)")
    .eq("ebay_status", "active")
    .eq("ebay_do_not_list", false)
    .limit(200);
  if (error) throw new Error(`ads_sensor:${error.message}`);

  const items: PulseItem[] = [];
  for (const p of data || []) {
    if (skipDoNotList(p)) continue;
    const rate = p.ebay_ad_rate_pct != null ? Number(p.ebay_ad_rate_pct) : null;
    const variants = Array.isArray(p.product_variants) ? p.product_variants : [];
    const stockSum = variants
      .filter((v: { is_active?: boolean }) => v.is_active !== false)
      .reduce((n: number, v: { stock?: number }) => n + (Number(v.stock) || 0), 0);

    if (rate != null && rate > 0 && stockSum <= 0) {
      items.push({
        id: `ads-oos-${p.code}`,
        theme: "ads",
        severity: "action",
        sku: p.code,
        title: "Promoted while admin stock is 0",
        detail: `Ad rate ${rate}% with no stock — likely waste.`,
        propose: `Propose set ad rate to 0% for ${p.code} until restocked (propose-only; never negative-profit sales).`,
        proposeOnly: true,
      });
    }
    if ((rate == null || rate === 0) && stockSum > 5) {
      // informational opportunity — keep light to avoid spam; only sample heroes
      if (stockSum >= 20) {
        items.push({
          id: `ads-zero-${p.code}`,
          theme: "ads",
          severity: "info",
          sku: p.code,
          title: "In-stock with 0% ads",
          detail: `Stock ~${stockSum}, not promoted.`,
          propose: `Consider a small test rate if contribution stays ≥ soft bar after ads (propose-only).`,
          proposeOnly: true,
        });
      }
    }
  }
  return items.slice(0, 25);
}

/** Phase 10 — soft profit flags from recent order contribution. */
export async function sensorSoftProfit(client: Sb): Promise<PulseItem[]> {
  const since = new Date();
  since.setUTCDate(since.getUTCDate() - 14);
  const { data, error } = await client
    .from("v_order_summary_plus")
    .select("order_id, channel, profit_cents, created_at")
    .gte("created_at", since.toISOString())
    .limit(300);
  if (error) {
    return [{
      id: "soft-profit-gap",
      theme: "soft_profit",
      severity: "info",
      title: "Soft-profit view unavailable",
      detail: error.message,
      propose: "Confirm v_order_summary_plus; flag sales under ~$2 with bundle context when readable.",
      proposeOnly: true,
    }];
  }

  const low = (data || []).filter((r: { profit_cents?: number; channel?: string }) => {
    const ch = String(r.channel || "").toLowerCase();
    if (!ch.includes("ebay")) return false;
    const p = r.profit_cents;
    return p != null && Number(p) < SOFT_PROFIT_CENTS && Number(p) > -50000;
  });

  if (!low.length) return [];

  return [{
    id: "soft-profit-batch",
    theme: "soft_profit",
    severity: "warn",
    title: `${low.length} eBay orders under ~$2 contribution (14d)`,
    detail: "Soft bar is contextual — check whether multi-buy/2-pack path would clear healthy profit before killing price.",
    propose: "Review lowest contribution SKUs; propose price/ads/bundle lever one-at-a-time (propose-only).",
    proposeOnly: true,
  }];
}

/** Phase 11 — revive / propose-end candidates (velocity dead + active). */
export async function sensorRevive(client: Sb): Promise<PulseItem[]> {
  const since = new Date();
  since.setUTCDate(since.getUTCDate() - 30);

  const { data: active, error } = await client
    .from("products")
    .select("code, name, ebay_status, ebay_do_not_list, ebay_listing_id")
    .eq("ebay_status", "active")
    .eq("ebay_do_not_list", false)
    .limit(200);
  if (error) throw new Error(`revive_sensor:${error.message}`);

  const { data: soldRows } = await client
    .from("order_items")
    .select("product_code, created_at, orders!inner(channel, created_at)")
    .gte("created_at", since.toISOString())
    .limit(1000);

  const sold = new Set<string>();
  for (const row of soldRows || []) {
    if (row.product_code) sold.add(String(row.product_code));
  }

  const items: PulseItem[] = [];
  for (const p of active || []) {
    if (skipDoNotList(p)) continue;
    if (sold.has(p.code)) continue;
    items.push({
      id: `revive-${p.code}`,
      theme: "revive",
      severity: "warn",
      sku: p.code,
      title: "No sales in 30d (active eBay)",
      detail: `${p.name || p.code} — start revive checklist before propose-end. Use 90d secondary for seasonal.`,
      propose: `Open revive checklist for ${p.code} (price→bundle→images→title→ads…). Propose-end only after logged results — never auto-end.`,
      proposeOnly: true,
    });
  }
  return items.slice(0, 20);
}

/** Phase 12 — velocity spikes (simple 7d vs prior 23d units). */
export async function sensorVelocity(client: Sb): Promise<PulseItem[]> {
  const now = new Date();
  const d7 = new Date(now);
  d7.setUTCDate(d7.getUTCDate() - 7);
  const d30 = new Date(now);
  d30.setUTCDate(d30.getUTCDate() - 30);

  const { data, error } = await client
    .from("order_items")
    .select("product_code, quantity, created_at")
    .gte("created_at", d30.toISOString())
    .limit(2000);
  if (error) {
    return [{
      id: "velocity-gap",
      theme: "velocity",
      severity: "info",
      title: "Velocity sensor order_items read failed",
      detail: error.message,
      propose: "Fix order_items access; then email early on sell-through spikes.",
      proposeOnly: true,
    }];
  }

  const recent = new Map<string, number>();
  const prior = new Map<string, number>();
  for (const row of data || []) {
    const code = String(row.product_code || "");
    if (!code) continue;
    const q = Number(row.quantity) || 0;
    const t = new Date(row.created_at).getTime();
    if (t >= d7.getTime()) recent.set(code, (recent.get(code) || 0) + q);
    else prior.set(code, (prior.get(code) || 0) + q);
  }

  const items: PulseItem[] = [];
  for (const [code, r] of recent.entries()) {
    const p = prior.get(code) || 0;
    const priorDaily = p / 23;
    if (r >= 3 && r > Math.max(2, priorDaily * 7 * 2)) {
      items.push({
        id: `vel-${code}`,
        theme: "velocity",
        severity: "action",
        sku: code,
        title: "Sell-through spike (7d)",
        detail: `~${r} units in 7d vs ~${p} in prior 23d of the 30d window.`,
        propose: `Email early restock attention for ${code} even if formula isn’t “order now”.`,
        proposeOnly: true,
      });
    }
  }
  return items.slice(0, 15);
}

export async function runAllSensors(client: Sb): Promise<PulseItem[]> {
  const batches = await Promise.all([
    sensorStockSync(client),
    sensorMultiBuy(client),
    sensorListingHealth(client),
    sensorAds(client),
    sensorSoftProfit(client),
    sensorRevive(client),
    sensorVelocity(client),
  ]);
  return batches.flat();
}
