-- ================================================================
-- KK Brain revive workflow - live 90d-quiet candidate read
-- (brain/08-revive-workflow phase 4)
-- SELECT-only. Zero writes, zero DDL. Run in gated phase 8:
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-revive-candidates.sql --split
--
-- Start gates (plan README "Start gates"):
--   products.ebay_status = 'active'
--   products.ebay_do_not_list = false (fail-closed)
--   site_only_backorder is not true (read dynamically via to_jsonb so
--     the pre-Plan-17 missing column can never throw 42703)
--   listing age >= 90d on Plan 06 GREATEST rule:
--     GREATEST(products.created_at, MIN(ebay_listing_inventory_cache.created_at)),
--     fallback products.created_at when the SKU is uncached
--   sellable_qty > 0 = SUM(v_inventory_channel_sync_candidates.available_qty_nonneg)
--     grouped BY product_id (the view has no code column)
--   0 non-cancelled eBay sales in 30d AND 90d (v_ebay_product_recent_sales,
--     orders_raw.refund_reason = 'cancelled_before_ship' excluded)
--   no open (proposed/active) real experiment on the SKU
-- Order: brain_sku_scores ebay score ASC NULLS LAST, sku ASC.
-- ================================================================

WITH cache_age AS (
  SELECT c.product_id, MIN(c.created_at) AS first_cached_at
  FROM public.ebay_listing_inventory_cache c
  GROUP BY c.product_id
),
qty AS (
  SELECT sc.product_id,
         SUM(COALESCE(sc.available_qty_nonneg, 0))::int AS sellable_qty
  FROM public.v_inventory_channel_sync_candidates sc
  GROUP BY sc.product_id
),
sales AS (
  SELECT s.product_code,
         COUNT(*) FILTER (WHERE s.sold_at >= now() - interval '30 days')::int AS sales_30d,
         COUNT(*)::int AS sales_90d
  FROM public.v_ebay_product_recent_sales s
  WHERE s.sold_at >= now() - interval '90 days'
    AND NOT EXISTS (
      SELECT 1
      FROM public.orders_raw o
      WHERE o.kk_order_id = s.kk_order_id
        AND o.refund_reason = 'cancelled_before_ship'
    )
  GROUP BY s.product_code
),
base AS (
  SELECT
    p.id                                                        AS product_id,
    p.code                                                      AS sku,
    p.name                                                      AS product_name,
    p.created_at                                                AS product_created_at,
    ca.first_cached_at,
    COALESCE(GREATEST(p.created_at, ca.first_cached_at), p.created_at) AS ebay_listing_created_at,
    COALESCE(q.sellable_qty, 0)                                 AS sellable_qty,
    COALESCE(sa.sales_30d, 0)                                   AS sales_30d,
    COALESCE(sa.sales_90d, 0)                                   AS sales_90d,
    p.ebay_do_not_list,
    COALESCE(to_jsonb(p)->>'site_only_backorder', 'false')      AS site_only_backorder
  FROM public.products p
  LEFT JOIN cache_age ca ON ca.product_id = p.id
  LEFT JOIN qty q        ON q.product_id  = p.id
  LEFT JOIN sales sa     ON sa.product_code = p.code
  WHERE p.ebay_status = 'active'
    AND p.ebay_do_not_list = false
)
SELECT
  b.sku,
  b.product_name,
  b.product_id,
  b.ebay_listing_created_at,
  floor(extract(epoch FROM (now() - b.ebay_listing_created_at)) / 86400)::int AS listing_age_days,
  b.sellable_qty,
  b.sales_30d,
  b.sales_90d,
  sc.score  AS ebay_score,
  sc.state  AS ebay_score_state
FROM base b
LEFT JOIN public.brain_sku_scores sc
  ON sc.sku = b.sku
 AND sc.platform = 'ebay'
WHERE b.site_only_backorder <> 'true'
  AND b.ebay_listing_created_at <= now() - interval '90 days'
  AND b.sellable_qty > 0
  AND b.sales_30d = 0
  AND b.sales_90d = 0
  AND NOT EXISTS (
    SELECT 1
    FROM public.brain_experiments e
    WHERE e.sku = b.sku
      AND e.status IN ('proposed', 'active')
      AND NOT e.is_test
  )
ORDER BY sc.score ASC NULLS LAST, b.sku ASC;
