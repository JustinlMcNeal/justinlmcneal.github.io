-- ================================================================
-- KK Brain winner cloning & impression growth - health check (read-only)
-- (brain/72-winner-cloning-and-impression-growth phase 2)
-- Catalog reads only, so it also runs before migration 20270260 is applied
-- (missing objects read false / 0).
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-growth-check.sql --split
-- Healthy (after apply): check_1 all true (rank_snapshots_absent = true);
-- check_2 bad_grants = 0, policies = 6; check_3 all present = true.
-- ================================================================

-- check_1: plan 72 objects present, RLS on, and rank_snapshots intentionally absent (finding l).
SELECT 'check_1_objects' AS check_name,
       to_regclass('public.brain_growth_config')                    IS NOT NULL AS config_table,
       to_regclass('public.brain_growth_proposals')                 IS NOT NULL AS proposals_table,
       to_regclass('public.brain_growth_antipatterns')              IS NOT NULL AS antipatterns_table,
       to_regclass('public.brain_growth_rank_snapshots')            IS NULL     AS rank_snapshots_absent,
       to_regclass('public.v_brain_growth_winners')                 IS NOT NULL AS winners_view,
       to_regclass('public.v_brain_category_domination_scorecard')  IS NOT NULL AS scorecard_view,
       COALESCE((SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass('public.brain_growth_config')), false)       AS config_rls,
       COALESCE((SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass('public.brain_growth_proposals')), false)    AS proposals_rls,
       COALESCE((SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass('public.brain_growth_antipatterns')), false) AS antipatterns_rls;

-- check_2: grants and policies (anon denied, admin read, service write).
SELECT 'check_2_access' AS check_name,
       (SELECT count(*) FROM information_schema.role_table_grants
         WHERE table_schema = 'public'
           AND table_name IN (
             'brain_growth_config',
             'brain_growth_proposals',
             'brain_growth_antipatterns',
             'v_brain_growth_winners',
             'v_brain_category_domination_scorecard'
           )
           AND (grantee = 'anon' OR (grantee = 'authenticated' AND privilege_type <> 'SELECT'))) AS bad_grants,
       (SELECT count(*) FROM pg_policies
         WHERE schemaname = 'public'
           AND tablename IN ('brain_growth_config', 'brain_growth_proposals', 'brain_growth_antipatterns')) AS policies;

-- check_3: expected columns present on all new tables and views.
SELECT 'check_3_columns' AS check_name, e.table_name, e.column_name,
       EXISTS (
         SELECT 1 FROM information_schema.columns c
          WHERE c.table_schema = 'public'
            AND c.table_name = e.table_name
            AND c.column_name = e.column_name
       ) AS present
  FROM (VALUES
    ('brain_growth_config', 'winner_ad_enabled'),
    ('brain_growth_config', 'winner_ad_max_rate_pct'),
    ('brain_growth_config', 'min_ad_boost_stock'),
    ('brain_growth_config', 'min_ad_boost_days_of_stock'),
    ('brain_growth_config', 'ad_boost_organic_skip_top'),
    ('brain_growth_config', 'ad_boost_rank_max'),
    ('brain_growth_config', 'demand_weight_high'),
    ('brain_growth_config', 'margin_recovery_enabled'),
    ('brain_growth_config', 'ad_taper_enabled'),
    ('brain_growth_config', 'antipattern_min_reverts'),
    ('brain_growth_config', 'fresh_relist_enabled'),
    ('brain_growth_config', 'offer_context_enabled'),
    ('brain_growth_proposals', 'kind'),
    ('brain_growth_proposals', 'ebay_listing_id'),
    ('brain_growth_proposals', 'sku'),
    ('brain_growth_proposals', 'family_key'),
    ('brain_growth_proposals', 'ebay_category_id'),
    ('brain_growth_proposals', 'pattern_key'),
    ('brain_growth_proposals', 'payload'),
    ('brain_growth_proposals', 'priority_score'),
    ('brain_growth_proposals', 'growth_rank_score'),
    ('brain_growth_proposals', 'status'),
    ('brain_growth_proposals', 'dry_run'),
    ('brain_growth_proposals', 'decided_by'),
    ('brain_growth_antipatterns', 'scope'),
    ('brain_growth_antipatterns', 'family_key'),
    ('brain_growth_antipatterns', 'ebay_category_id'),
    ('brain_growth_antipatterns', 'lever'),
    ('brain_growth_antipatterns', 'pattern_key'),
    ('brain_growth_antipatterns', 'reverted_count'),
    ('brain_growth_antipatterns', 'experiment_ids'),
    ('brain_growth_antipatterns', 'expires_at'),
    ('v_brain_growth_winners', 'smoothed_search_ctr'),
    ('v_brain_growth_winners', 'sales_30d'),
    ('v_brain_growth_winners', 'profit_after_ad_fee_cents'),
    ('v_brain_growth_winners', 'qty_available'),
    ('v_brain_growth_winners', 'days_of_stock'),
    ('v_brain_growth_winners', 'organic_rank'),
    ('v_brain_growth_winners', 'organic_rank_date'),
    ('v_brain_growth_winners', 'demand_tier'),
    ('v_brain_category_domination_scorecard', 'ebay_category_id'),
    ('v_brain_category_domination_scorecard', 'active_listing_count'),
    ('v_brain_category_domination_scorecard', 'top10_organic_count'),
    ('v_brain_category_domination_scorecard', 'median_smoothed_search_ctr'),
    ('v_brain_category_domination_scorecard', 'p75_search_ctr'),
    ('v_brain_category_domination_scorecard', 'recommended_gap_count'),
    ('v_brain_category_domination_scorecard', 'top_structural_gap'),
    ('v_brain_category_domination_scorecard', 'short_stock_winner_count'),
    ('v_brain_category_domination_scorecard', 'sourcing_priority')
  ) AS e(table_name, column_name)
 ORDER BY e.table_name, e.column_name;

-- check_4: plan 64 / 70 / 71 objects remain present and untouched.
SELECT 'check_4_upstream' AS check_name,
       to_regclass('public.brain_family_refusals')        IS NOT NULL AS plan64_refusals,
       to_regclass('public.brain_ctr_benchmark_config')   IS NOT NULL AS plan70_config,
       to_regclass('public.v_brain_search_ctr_benchmark') IS NOT NULL AS plan70_bench_view,
       to_regclass('public.brain_market_comps_config')    IS NOT NULL AS plan71_config,
       to_regclass('public.v_brain_market_comps_context') IS NOT NULL AS plan71_context_view;
