-- ================================================================
-- KK Brain search-CTR check (brain/70-smart-ctr-and-nonblocking-multibuy phase 2)
-- SELECT-only. No writes. Run after 20270258 is applied:
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-search-ctr-check.sql --split
-- ================================================================

-- 1) Objects present
SELECT 'objects' AS section,
       to_regclass('public.brain_ctr_benchmark_config')   IS NOT NULL AS config_table,
       to_regclass('public.v_brain_search_ctr_30d')       IS NOT NULL AS view_30d,
       to_regclass('public.v_brain_search_ctr_benchmark') IS NOT NULL AS view_benchmark,
       EXISTS (SELECT 1 FROM information_schema.columns
                WHERE table_schema = 'public' AND table_name = 'brain_listing_diagnoses'
                  AND column_name = 'priority_score')            AS priority_score_column;

-- 2) Config row
SELECT 'config' AS section, c.*
  FROM public.brain_ctr_benchmark_config c;

-- 3) RLS and grants
SELECT 'rls' AS section,
       c.relname,
       c.relrowsecurity AS rls_on,
       has_table_privilege('anon', c.oid, 'SELECT')          AS anon_select,
       has_table_privilege('authenticated', c.oid, 'SELECT') AS auth_select,
       has_table_privilege('authenticated', c.oid, 'INSERT') AS auth_insert,
       has_table_privilege('service_role', c.oid, 'SELECT')  AS service_select
  FROM pg_class c
 WHERE c.oid IN ('public.brain_ctr_benchmark_config'::regclass,
                 'public.v_brain_search_ctr_30d'::regclass,
                 'public.v_brain_search_ctr_benchmark'::regclass);

SELECT 'policies' AS section, policyname, roles, cmd
  FROM pg_policies
 WHERE schemaname = 'public' AND tablename = 'brain_ctr_benchmark_config'
 ORDER BY policyname;

-- 4) Coverage summary
SELECT 'coverage' AS section,
       count(*)                                    AS listings,
       count(*) FILTER (WHERE search_days > 0)     AS with_search_data,
       count(*) FILTER (WHERE usable)              AS usable,
       count(*) FILTER (WHERE NOT usable)          AS fallback_total_ctr,
       sum(search_impressions_30d)                 AS search_impressions,
       sum(search_views_30d)                       AS search_views,
       max(search_days)                            AS max_search_days
  FROM public.v_brain_search_ctr_30d;

-- 5) Usable listings
SELECT 'usable' AS section, product_code, ebay_category_id, search_impressions_30d,
       search_views_30d, search_days, search_ctr_30d
  FROM public.v_brain_search_ctr_30d
 WHERE usable
 ORDER BY search_impressions_30d DESC, product_code;

-- 6) Benchmarks
SELECT 'benchmark' AS section, basis, group_key, listing_count, p75_search_ctr,
       pooled_search_ctr, meets_min
  FROM public.v_brain_search_ctr_benchmark
 ORDER BY basis DESC, listing_count DESC, group_key;

-- 7) Priority scores on today's diagnoses (NULL until the plan 70 run writes them)
SELECT 'priority' AS section,
       count(*)                                  AS rows_today,
       count(priority_score)                     AS with_priority_score
  FROM public.brain_listing_diagnoses
 WHERE diag_date = (now() AT TIME ZONE 'America/New_York')::date;
