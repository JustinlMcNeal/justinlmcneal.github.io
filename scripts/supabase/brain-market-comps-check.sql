-- ================================================================
-- KK Brain eBay market comps - health check (read-only)
-- (brain/71-ebay-market-comps phase 2)
-- Catalog reads only, so it also runs before the migration is applied
-- (missing objects read false / 0).
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-market-comps-check.sql --split
-- Healthy (after phase 7 apply): check_1 all true; check_2 bad_grants = 0, policies = 8.
-- ================================================================

-- check_1: plan 71 objects present and RLS on.
SELECT 'check_1_objects' AS check_name,
       to_regclass('public.brain_market_active_snapshots') IS NOT NULL AS snapshots_table,
       to_regclass('public.brain_market_sold_cache')       IS NOT NULL AS sold_cache_table,
       to_regclass('public.brain_market_provider_calls')   IS NOT NULL AS ledger_table,
       to_regclass('public.brain_market_comps_config')     IS NOT NULL AS config_table,
       to_regclass('public.v_brain_market_comps_context')  IS NOT NULL AS context_view,
       to_regprocedure('public.brain_market_claim_provider_call(text,text,text)') IS NOT NULL AS claim_helper,
       COALESCE((SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass('public.brain_market_active_snapshots')), false) AS snapshots_rls,
       COALESCE((SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass('public.brain_market_sold_cache')), false)       AS sold_cache_rls,
       COALESCE((SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass('public.brain_market_provider_calls')), false)   AS ledger_rls,
       COALESCE((SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass('public.brain_market_comps_config')), false)     AS config_rls;

-- check_2: grants and policies (anon denied, admin read, service write).
SELECT 'check_2_access' AS check_name,
       (SELECT count(*) FROM information_schema.role_table_grants
         WHERE table_schema = 'public'
           AND table_name IN ('brain_market_active_snapshots', 'brain_market_sold_cache',
                              'brain_market_provider_calls', 'brain_market_comps_config',
                              'v_brain_market_comps_context')
           AND (grantee = 'anon' OR (grantee = 'authenticated' AND privilege_type <> 'SELECT'))) AS bad_grants,
       (SELECT count(*) FROM pg_policies WHERE schemaname = 'public'
         AND tablename IN ('brain_market_active_snapshots', 'brain_market_sold_cache',
                           'brain_market_provider_calls', 'brain_market_comps_config')) AS policies;

-- check_3: expected columns present.
SELECT 'check_3_columns' AS check_name, e.table_name, e.column_name,
       EXISTS (SELECT 1 FROM information_schema.columns c
                WHERE c.table_schema = 'public' AND c.table_name = e.table_name AND c.column_name = e.column_name) AS present
  FROM (VALUES
    ('brain_market_active_snapshots', 'market_query'),
    ('brain_market_active_snapshots', 'family_key'),
    ('brain_market_active_snapshots', 'raw_count'),
    ('brain_market_active_snapshots', 'junk_excluded_count'),
    ('brain_market_active_snapshots', 'top10_n'),
    ('brain_market_active_snapshots', 'top10_median_landed_cents'),
    ('brain_market_active_snapshots', 'top10_mobile_phrases'),
    ('brain_market_active_snapshots', 'top10_free_shipping_pct'),
    ('brain_market_active_snapshots', 'top10_avg_photo_count'),
    ('brain_market_active_snapshots', 'top10_top_rated_pct'),
    ('brain_market_active_snapshots', 'teardown'),
    ('brain_market_active_snapshots', 'filters'),
    ('brain_market_sold_cache', 'query_key'),
    ('brain_market_sold_cache', 'family_key'),
    ('brain_market_provider_calls', 'query_key'),
    ('brain_market_comps_config', 'sell_through_high_pct'),
    ('brain_market_comps_config', 'sell_through_low_pct'),
    ('brain_market_comps_config', 'price_below_pct'),
    ('brain_market_comps_config', 'top10_min_rows'),
    ('brain_market_comps_config', 'top10_phrase_min_titles'),
    ('v_brain_market_comps_context', 'top10_median_landed'),
    ('v_brain_market_comps_context', 'our_vs_top10_pct'),
    ('v_brain_market_comps_context', 'sold_window_days'),
    ('v_brain_market_comps_context', 'sell_through_rate')
  ) AS e(table_name, column_name)
 ORDER BY e.table_name, e.column_name;

-- check_4: migration prefix not reused by another file name is a repo check; here,
-- plan 33 objects are untouched by this plan (present as before).
SELECT 'check_4_plan33' AS check_name,
       to_regclass('public.brain_market_imports') IS NOT NULL AS imports_table,
       to_regclass('public.brain_market_comps')   IS NOT NULL AS comps_table;
