-- ================================================================
-- KK Brain market intel views (brain/33-market-intel phase 3)
--
-- APPLIED 2026-12-14 (phase 5). Apply in gated phase 5 (auto-approved t183u), AFTER 20270240_brain_market_intel.sql:
--   node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270240b_brain_market_intel_views.sql
-- Never supabase db push.
--
-- Three read-only views (security_invoker, so table RLS applies: admin read, service role, anon denied):
--   1. v_brain_market_price_position  own eBay price + own 90d sold median vs comps median (90d)
--   2. v_brain_market_title_gaps      comp keywords (seen in >= 2 comps, 90d) missing from our product name
--   3. v_brain_market_own_demand      own demand: analytics_daily product_day 30d + eBay sold 30d / 90d
-- Comps exclude voided rows, voided imports and is_test rows.
-- Allowed sources only (POLICY.md). No scraping, no Apify, no eBay page fetch.
-- Output is context for propose-only gap decisions (brain-ebay-pulse comps_ingest). Nothing here moves a
-- price or changes a listing. Frozen coins (KK-0067, KK-0069, KK-0067-0069B) may appear in views; the
-- proposal builder (_shared/marketIntelCore.ts) never targets them.
-- Re-apply safe: CREATE OR REPLACE VIEW.
-- ================================================================

-- Live comp rows (shared filter)
CREATE OR REPLACE VIEW public.v_brain_market_comps_live
WITH (security_invoker = true) AS
SELECT c.id, c.import_id, c.source,
       COALESCE(c.product_id, p.id) AS product_id,
       COALESCE(NULLIF(btrim(c.sku), ''), p.code) AS sku,
       c.title, c.keywords, c.price_cents, c.shipping_cents, c.currency,
       c.sold_qty, c.listed_qty, c.views, c.observed_on
FROM public.brain_market_comps c
JOIN public.brain_market_imports i ON i.id = c.import_id
LEFT JOIN public.products p
       ON c.product_id IS NULL AND NULLIF(btrim(c.sku), '') IS NOT NULL
      AND (upper(p.code) = upper(btrim(c.sku)) OR upper(p.ebay_sku) = upper(btrim(c.sku)))
WHERE c.voided_at IS NULL AND i.voided_at IS NULL
  AND c.is_test = false AND i.is_test = false
  AND c.observed_on >= ((now() AT TIME ZONE 'America/New_York')::date - 90);

-- 1. Price position
CREATE OR REPLACE VIEW public.v_brain_market_price_position
WITH (security_invoker = true) AS
WITH comps AS (
  SELECT product_id,
         count(*) FILTER (WHERE price_cents IS NOT NULL)                         AS comp_count,
         percentile_cont(0.5) WITHIN GROUP (ORDER BY price_cents + COALESCE(shipping_cents, 0))
           FILTER (WHERE price_cents IS NOT NULL)                                AS comp_median_landed_cents,
         min(price_cents + COALESCE(shipping_cents, 0))                          AS comp_min_landed_cents,
         max(price_cents + COALESCE(shipping_cents, 0))                          AS comp_max_landed_cents,
         max(observed_on)                                                        AS last_observed_on
  FROM public.v_brain_market_comps_live
  WHERE product_id IS NOT NULL AND source <> 'own_sales'
  GROUP BY product_id
), own AS (
  SELECT product_code,
         percentile_cont(0.5) WITHIN GROUP (ORDER BY sold_price_cents) AS own_sold_median_cents,
         sum(quantity)                                                 AS own_units_90d
  FROM public.v_ebay_product_recent_sales
  WHERE sold_at >= now() - interval '90 days'
  GROUP BY product_code
)
SELECT p.id AS product_id, p.code AS sku, p.name,
       p.ebay_price_cents AS own_price_cents,
       round(own.own_sold_median_cents)::integer AS own_sold_median_cents,
       COALESCE(own.own_units_90d, 0)::integer   AS own_units_90d,
       comps.comp_count::integer,
       round(comps.comp_median_landed_cents)::integer AS comp_median_cents,
       comps.comp_min_landed_cents AS comp_min_cents,
       comps.comp_max_landed_cents AS comp_max_cents,
       comps.last_observed_on,
       CASE WHEN p.ebay_price_cents IS NULL OR comps.comp_median_landed_cents IS NULL OR comps.comp_median_landed_cents = 0 THEN NULL
            ELSE round(((p.ebay_price_cents - comps.comp_median_landed_cents) / comps.comp_median_landed_cents * 100)::numeric, 1)
       END AS gap_pct,
       CASE WHEN p.ebay_price_cents IS NULL OR comps.comp_median_landed_cents IS NULL OR comps.comp_count < 3 THEN 'unknown'
            WHEN p.ebay_price_cents > comps.comp_median_landed_cents * 1.15 THEN 'above'
            WHEN p.ebay_price_cents < comps.comp_median_landed_cents * 0.85 THEN 'below'
            ELSE 'in_band'
       END AS position,
       p.ebay_do_not_list, p.site_only_backorder
FROM comps
JOIN public.products p ON p.id = comps.product_id
LEFT JOIN own ON own.product_code = p.code;

-- 2. Title keyword gaps
CREATE OR REPLACE VIEW public.v_brain_market_title_gaps
WITH (security_invoker = true) AS
WITH kw AS (
  SELECT c.product_id, lower(btrim(k)) AS keyword, count(DISTINCT c.id) AS comp_hits
  FROM public.v_brain_market_comps_live c, unnest(c.keywords) AS k
  WHERE c.product_id IS NOT NULL AND length(btrim(k)) >= 3 AND c.source <> 'own_sales'
  GROUP BY 1, 2
)
SELECT p.id AS product_id, p.code AS sku, p.name, kw.keyword, kw.comp_hits::integer,
       p.ebay_do_not_list, p.site_only_backorder
FROM kw
JOIN public.products p ON p.id = kw.product_id
WHERE kw.comp_hits >= 2
  AND position(kw.keyword IN lower(COALESCE(p.name, ''))) = 0;

-- 3. Own demand
CREATE OR REPLACE VIEW public.v_brain_market_own_demand
WITH (security_invoker = true) AS
WITH ad AS (
  SELECT product_id,
         sum(units_sold)    AS units_30d,
         sum(orders_count)  AS orders_30d,
         sum(revenue_cents) AS revenue_cents_30d,
         sum(views)         AS views_30d
  FROM public.analytics_daily
  WHERE grain_type = 'product_day' AND product_id IS NOT NULL
    AND metric_date >= ((now() AT TIME ZONE 'America/New_York')::date - 30)
  GROUP BY product_id
), eb AS (
  SELECT product_code,
         sum(quantity) FILTER (WHERE sold_at >= now() - interval '30 days') AS ebay_units_30d,
         sum(quantity)                                                       AS ebay_units_90d
  FROM public.v_ebay_product_recent_sales
  WHERE sold_at >= now() - interval '90 days'
  GROUP BY product_code
)
SELECT p.id AS product_id, p.code AS sku, p.name,
       COALESCE(ad.units_30d, 0)::integer         AS units_30d,
       COALESCE(ad.orders_30d, 0)::integer        AS orders_30d,
       COALESCE(ad.revenue_cents_30d, 0)::bigint  AS revenue_cents_30d,
       COALESCE(ad.views_30d, 0)::integer         AS views_30d,
       COALESCE(eb.ebay_units_30d, 0)::integer    AS ebay_units_30d,
       COALESCE(eb.ebay_units_90d, 0)::integer    AS ebay_units_90d
FROM public.products p
LEFT JOIN ad ON ad.product_id = p.id
LEFT JOIN eb ON eb.product_code = p.code
WHERE ad.product_id IS NOT NULL OR eb.product_code IS NOT NULL;

-- Grants: admin (authenticated + is_admin via table RLS) and service role. anon denied.
REVOKE ALL ON public.v_brain_market_comps_live, public.v_brain_market_price_position,
              public.v_brain_market_title_gaps, public.v_brain_market_own_demand FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_brain_market_comps_live, public.v_brain_market_price_position,
                public.v_brain_market_title_gaps, public.v_brain_market_own_demand TO authenticated, service_role;
