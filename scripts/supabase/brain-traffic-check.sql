-- ================================================================
-- KK Brain traffic check (brain/44-traffic-impressions phase 3)
-- SELECT-only. No writes. Run after the 20270229 migration is applied:
--   node scripts/supabase/brain-exec-sql.mjs scripts/supabase/brain-traffic-check.sql
-- ================================================================

-- 1) Site page views by Eastern day (last 14 days)
SELECT 'site_by_day' AS section,
       d.metric_date,
       SUM(d.page_views)::bigint AS page_views,
       SUM(d.sessions)::bigint   AS sessions,
       COUNT(DISTINCT d.product_code) AS products_viewed
  FROM public.brain_site_traffic_daily d
 WHERE d.metric_date > (now() AT TIME ZONE 'America/New_York')::date - 14
 GROUP BY d.metric_date
 ORDER BY d.metric_date DESC;

-- 2) Site views by product (trailing 90 days, top 25)
SELECT 'site_by_product' AS section,
       d.product_code,
       SUM(d.page_views)::bigint AS page_views_90d,
       SUM(d.sessions)::bigint   AS sessions_90d,
       MAX(d.metric_date)        AS last_seen
  FROM public.brain_site_traffic_daily d
 WHERE d.product_code IS NOT NULL
   AND d.metric_date > (now() AT TIME ZONE 'America/New_York')::date - 90
 GROUP BY d.product_code
 ORDER BY page_views_90d DESC
 LIMIT 25;

-- 3) Raw site events retained (should stay within 90 days)
SELECT 'site_events' AS section,
       COUNT(*)::bigint AS events,
       MIN(seen_at)     AS oldest_seen_at,
       MAX(seen_at)     AS newest_seen_at,
       COUNT(*) FILTER (WHERE lower(path) LIKE '/pages/admin%')::bigint AS admin_rows_should_be_0
  FROM public.brain_site_page_views;

-- 4) eBay listing traffic by day (last 14 days)
SELECT 'ebay_by_day' AS section,
       t.metric_date,
       COUNT(*)::bigint            AS listings,
       SUM(t.impressions)::bigint  AS impressions,
       SUM(t.views)::bigint        AS views,
       SUM(t.transactions)::bigint AS transactions,
       COUNT(*) FILTER (WHERE t.product_code IS NULL)::bigint AS unmapped_listings
  FROM public.brain_ebay_listing_traffic t
 WHERE t.metric_date > (now() AT TIME ZONE 'America/New_York')::date - 14
 GROUP BY t.metric_date
 ORDER BY t.metric_date DESC;

-- 5) eBay traffic by product (trailing 90 days, top 25)
SELECT 'ebay_by_product' AS section,
       t.product_code,
       SUM(t.impressions)::bigint  AS impressions_90d,
       SUM(t.views)::bigint        AS views_90d,
       SUM(t.transactions)::bigint AS transactions_90d,
       MAX(t.metric_date)          AS last_day
  FROM public.brain_ebay_listing_traffic t
 WHERE t.product_code IS NOT NULL
   AND t.metric_date > (now() AT TIME ZONE 'America/New_York')::date - 90
 GROUP BY t.product_code
 ORDER BY impressions_90d DESC
 LIMIT 25;

-- 6) Import status (last 14 days)
SELECT 'import_status' AS section,
       s.metric_date,
       s.status,
       s.rows_stored,
       s.detail,
       s.updated_at
  FROM public.brain_traffic_import_status s
 ORDER BY s.metric_date DESC
 LIMIT 14;

-- 7) Import status counts
SELECT 'import_status_counts' AS section,
       s.status,
       COUNT(*)::bigint AS days
  FROM public.brain_traffic_import_status s
 GROUP BY s.status
 ORDER BY s.status;
