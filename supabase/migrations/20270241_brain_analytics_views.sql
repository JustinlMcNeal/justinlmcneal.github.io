-- ================================================================
-- KK Brain analytics views (brain/26-analytics-views phase 2)
--
-- NOT APPLIED. Apply in gated phase 5 (auto-approved t183u):
--   node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270241_brain_analytics_views.sql
-- Never supabase db push.
--
-- Five additive read-only views (security_invoker, so table RLS applies; anon denied, authenticated SELECT only):
--   1. v_brain_sku_velocity     units 7d/30d/90d (analytics_daily product_day) + eBay sold units, per-day velocity
--   2. v_brain_sku_profit_unit  settled profit per unit (complete / estimated_no_ad_fee), single-SKU orders, 90d, per channel
--   3. v_brain_listing_health   eBay listing-health inputs (status, price, ads, cache qty, views, sales); DO-NOT-LIST exactly false only
--   4. v_brain_sku_cover        available stock and days of cover vs 30d velocity
--   5. v_brain_sku_ads          eBay ad spend vs contribution (settled, single-SKU, 90d); DO-NOT-LIST exactly false only
-- Does not alter or replace any existing view. Seeds brain_settings.act_type_enabled.analytics_views = false
-- only when the key is missing (sensors keep old queries unless it is exactly true).
-- Re-apply safe: CREATE OR REPLACE VIEW; seed guarded.
-- ================================================================

-- 1. Velocity
CREATE OR REPLACE VIEW public.v_brain_sku_velocity
WITH (security_invoker = true) AS
WITH d AS (SELECT ((now() AT TIME ZONE 'America/New_York')::date) AS today),
ad AS (
  SELECT a.product_id,
         sum(a.units_sold) FILTER (WHERE a.metric_date >= d.today - 7)  AS units_7d,
         sum(a.units_sold) FILTER (WHERE a.metric_date >= d.today - 30) AS units_30d,
         sum(a.units_sold)                                              AS units_90d,
         sum(a.orders_count) FILTER (WHERE a.metric_date >= d.today - 30) AS orders_30d
  FROM public.analytics_daily a CROSS JOIN d
  WHERE a.grain_type = 'product_day' AND a.product_id IS NOT NULL
    AND a.metric_date >= d.today - 90
  GROUP BY a.product_id
), eb AS (
  SELECT product_code,
         sum(quantity) FILTER (WHERE sold_at >= now() - interval '7 days')  AS ebay_units_7d,
         sum(quantity) FILTER (WHERE sold_at >= now() - interval '30 days') AS ebay_units_30d,
         sum(quantity)                                                      AS ebay_units_90d,
         max(sold_at)                                                       AS ebay_last_sold_at
  FROM public.v_ebay_product_recent_sales
  WHERE sold_at >= now() - interval '90 days'
  GROUP BY product_code
)
SELECT p.id AS product_id, p.code AS sku, p.name,
       COALESCE(ad.units_7d, 0)::integer        AS units_7d,
       COALESCE(ad.units_30d, 0)::integer       AS units_30d,
       COALESCE(ad.units_90d, 0)::integer       AS units_90d,
       COALESCE(ad.orders_30d, 0)::integer      AS orders_30d,
       COALESCE(eb.ebay_units_7d, 0)::integer   AS ebay_units_7d,
       COALESCE(eb.ebay_units_30d, 0)::integer  AS ebay_units_30d,
       COALESCE(eb.ebay_units_90d, 0)::integer  AS ebay_units_90d,
       eb.ebay_last_sold_at,
       round(COALESCE(ad.units_30d, 0)::numeric / 30, 3) AS units_per_day_30d,
       round(COALESCE(ad.units_90d, 0)::numeric / 90, 3) AS units_per_day_90d,
       p.ebay_do_not_list, p.site_only_backorder, p.seasonal_quiet
FROM public.products p
LEFT JOIN ad ON ad.product_id = p.id
LEFT JOIN eb ON eb.product_code = p.code;

-- 2. Profit per unit (settled only, single-SKU orders, 90d)
CREATE OR REPLACE VIEW public.v_brain_sku_profit_unit
WITH (security_invoker = true) AS
WITH o AS (
  SELECT pp.product_codes[1] AS sku, pp.channel, pp.profit_cents, pp.unit_count,
         pp.earnings_cents, pp.per_order_ad_fee_cents, pp.order_date
  FROM public.v_brain_order_profit_parts pp
  WHERE pp.finance_status IN ('complete', 'estimated_no_ad_fee')
    AND pp.refund_status IS NULL
    AND pp.line_count = 1
    AND cardinality(pp.product_codes) = 1
    AND pp.profit_cents IS NOT NULL
    AND pp.order_date >= now() - interval '90 days'
)
SELECT p.id AS product_id, o.sku, o.channel,
       count(*)::integer                       AS settled_orders,
       sum(o.unit_count)::integer              AS settled_units,
       sum(o.profit_cents)::bigint             AS profit_cents,
       sum(o.earnings_cents)::bigint           AS earnings_cents,
       CASE WHEN sum(o.unit_count) > 0 THEN round(sum(o.profit_cents)::numeric / sum(o.unit_count))::integer END
                                               AS profit_per_unit_cents,
       max(o.order_date)                       AS last_order_at,
       p.ebay_do_not_list, p.site_only_backorder
FROM o
LEFT JOIN public.products p ON p.code = o.sku
GROUP BY p.id, o.sku, o.channel, p.ebay_do_not_list, p.site_only_backorder;

-- 3. Listing health inputs (marketplace-facing: DO-NOT-LIST exactly false)
CREATE OR REPLACE VIEW public.v_brain_listing_health
WITH (security_invoker = true) AS
WITH c AS (
  SELECT product_id,
         max(listing_status)  AS cache_listing_status,
         sum(available_qty)   AS cache_available_qty,
         sum(quantity_sold)   AS cache_quantity_sold,
         max(last_synced_at)  AS cache_synced_at
  FROM public.ebay_listing_inventory_cache
  WHERE product_id IS NOT NULL
  GROUP BY product_id
)
SELECT p.id AS product_id, p.code AS sku, p.name,
       p.is_active, p.ebay_status, p.ebay_listing_id, p.ebay_price_cents,
       p.ebay_ad_id, p.ebay_ad_rate_pct, p.ebay_markdown_pct, p.ebay_markdown_ends_at,
       (p.primary_image_url IS NOT NULL OR p.catalog_image_url IS NOT NULL) AS has_image,
       length(COALESCE(p.name, ''))                 AS title_len,
       c.cache_listing_status, COALESCE(c.cache_available_qty, 0)::integer AS cache_available_qty,
       COALESCE(c.cache_quantity_sold, 0)::integer  AS cache_quantity_sold, c.cache_synced_at,
       v.views_30d, v.units_30d, v.ebay_units_30d, v.ebay_last_sold_at,
       p.site_only_backorder, p.seasonal_quiet
FROM public.products p
LEFT JOIN c ON c.product_id = p.id
LEFT JOIN (
  SELECT vv.product_id, vv.units_30d, vv.ebay_units_30d, vv.ebay_last_sold_at, COALESCE(av.views_30d, 0)::integer AS views_30d
  FROM public.v_brain_sku_velocity vv
  LEFT JOIN (
    SELECT product_id, sum(views) AS views_30d
    FROM public.analytics_daily
    WHERE grain_type = 'product_day' AND product_id IS NOT NULL
      AND metric_date >= ((now() AT TIME ZONE 'America/New_York')::date - 30)
    GROUP BY product_id
  ) av ON av.product_id = vv.product_id
) v ON v.product_id = p.id
WHERE p.ebay_do_not_list IS FALSE;

-- 4. Stock and days of cover
CREATE OR REPLACE VIEW public.v_brain_sku_cover
WITH (security_invoker = true) AS
WITH s AS (
  SELECT product_id,
         sum(on_hand)   AS on_hand,
         sum(reserved)  AS reserved,
         sum(available) AS available,
         count(*)       AS variant_count
  FROM public.v_kk_variant_available_stock
  WHERE product_id IS NOT NULL
  GROUP BY product_id
)
SELECT p.id AS product_id, p.code AS sku, p.name,
       COALESCE(s.on_hand, 0)::integer   AS on_hand,
       COALESCE(s.reserved, 0)::integer  AS reserved,
       COALESCE(s.available, 0)::integer AS available,
       COALESCE(s.variant_count, 0)::integer AS variant_count,
       v.units_30d, v.units_per_day_30d,
       CASE WHEN v.units_per_day_30d > 0 THEN round(COALESCE(s.available, 0) / v.units_per_day_30d, 1) END
                                         AS days_of_cover,
       p.ebay_do_not_list, p.site_only_backorder, p.seasonal_quiet
FROM public.products p
LEFT JOIN s ON s.product_id = p.id
LEFT JOIN public.v_brain_sku_velocity v ON v.product_id = p.id;

-- 5. Ad spend vs contribution (eBay, settled, single-SKU, 90d; marketplace-facing: DO-NOT-LIST exactly false)
CREATE OR REPLACE VIEW public.v_brain_sku_ads
WITH (security_invoker = true) AS
WITH o AS (
  SELECT pp.product_codes[1] AS sku, pp.profit_cents, pp.unit_count,
         COALESCE(pp.per_order_ad_fee_cents, 0) AS ad_fee_cents
  FROM public.v_brain_order_profit_parts pp
  WHERE pp.channel = 'ebay'
    AND pp.finance_status IN ('complete', 'estimated_no_ad_fee')
    AND pp.refund_status IS NULL
    AND pp.line_count = 1
    AND cardinality(pp.product_codes) = 1
    AND pp.profit_cents IS NOT NULL
    AND pp.order_date >= now() - interval '90 days'
), agg AS (
  SELECT sku,
         count(*)                                   AS settled_orders,
         sum(unit_count)                            AS settled_units,
         count(*) FILTER (WHERE ad_fee_cents > 0)   AS ad_orders,
         sum(ad_fee_cents)                          AS ad_spend_cents,
         sum(profit_cents)                          AS profit_cents,
         sum(profit_cents + ad_fee_cents)           AS contribution_before_ads_cents
  FROM o GROUP BY sku
)
SELECT p.id AS product_id, p.code AS sku, p.name,
       p.ebay_ad_id, p.ebay_ad_rate_pct,
       COALESCE(agg.settled_orders, 0)::integer   AS settled_orders,
       COALESCE(agg.settled_units, 0)::integer    AS settled_units,
       COALESCE(agg.ad_orders, 0)::integer        AS ad_orders,
       COALESCE(agg.ad_spend_cents, 0)::bigint    AS ad_spend_cents,
       COALESCE(agg.profit_cents, 0)::bigint      AS profit_cents,
       COALESCE(agg.contribution_before_ads_cents, 0)::bigint AS contribution_before_ads_cents,
       CASE WHEN agg.contribution_before_ads_cents > 0
            THEN round(agg.ad_spend_cents::numeric / agg.contribution_before_ads_cents * 100, 1) END
                                                  AS ad_share_of_contribution_pct,
       p.site_only_backorder
FROM public.products p
LEFT JOIN agg ON agg.sku = p.code
WHERE p.ebay_do_not_list IS FALSE
  AND (agg.sku IS NOT NULL OR p.ebay_ad_id IS NOT NULL);

-- Grants: anon denied, authenticated SELECT only (table RLS still applies via security_invoker), service role SELECT.
REVOKE ALL ON public.v_brain_sku_velocity, public.v_brain_sku_profit_unit, public.v_brain_listing_health,
              public.v_brain_sku_cover, public.v_brain_sku_ads FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_brain_sku_velocity, public.v_brain_sku_profit_unit, public.v_brain_listing_health,
                public.v_brain_sku_cover, public.v_brain_sku_ads TO authenticated, service_role;

-- Flag seed: analytics_views false only when missing (never flips an existing value).
UPDATE public.brain_settings
SET act_type_enabled = COALESCE(act_type_enabled, '{}'::jsonb) || '{"analytics_views": false}'::jsonb
WHERE NOT (COALESCE(act_type_enabled, '{}'::jsonb) ? 'analytics_views');
