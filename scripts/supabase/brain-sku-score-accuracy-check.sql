-- ================================================================
-- KK Brain SKU score accuracy - health check (SELECT-only)
-- (brain/43-sku-score-accuracy phase 2)
-- Read-only: SELECT statements only (no writes, no DDL), so it also runs
-- before the migration is applied (missing objects read false or NULL).
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-sku-score-accuracy-check.sql --split
-- Healthy (after phase 5): check_1 all true; check_2 anon_exec false,
-- anon_heat false; check_3 0 duplicate history groups; check_4 coefficients
-- 2026-12-v2 on today's rows (after phase 5 live run); check_5 count of
-- products marked seasonal_quiet.
-- ================================================================

-- check_1: objects present.
SELECT 'check_1_objects' AS check_name,
       EXISTS (SELECT 1 FROM information_schema.columns
                WHERE table_schema = 'public' AND table_name = 'products'
                  AND column_name = 'seasonal_quiet')                              AS seasonal_quiet_col,
       to_regprocedure('public.brain_set_product_seasonal_quiet(uuid, boolean)') IS NOT NULL AS setter_fn,
       EXISTS (SELECT 1 FROM information_schema.columns
                WHERE table_schema = 'public' AND table_name = 'v_brain_sku_scores_heat'
                  AND column_name = 'platform_gap_flag')                           AS heat_gap_col,
       EXISTS (SELECT 1 FROM information_schema.columns
                WHERE table_schema = 'public' AND table_name = 'v_brain_sku_scores_heat'
                  AND column_name = 'site_profit_orders')                          AS heat_site_cols;

-- check_2: grants.
SELECT 'check_2_grants' AS check_name,
       CASE WHEN to_regprocedure('public.brain_set_product_seasonal_quiet(uuid, boolean)') IS NULL THEN NULL
            ELSE has_function_privilege('anon', 'public.brain_set_product_seasonal_quiet(uuid, boolean)', 'EXECUTE') END AS anon_exec,
       has_table_privilege('anon', 'public.v_brain_sku_scores_heat', 'SELECT') AS anon_heat;

-- check_3: same-day idempotency (no duplicate history rows).
SELECT 'check_3_history_dupes' AS check_name, count(*) AS duplicate_groups
  FROM (SELECT 1 FROM public.brain_sku_score_history
         GROUP BY sku, platform, score_date HAVING count(*) > 1) d;

-- check_4: today's score rows by platform/state/coefficients.
SELECT 'check_4_today' AS check_name, platform, state, coefficients_version, count(*) AS n
  FROM public.brain_sku_score_history
 WHERE score_date = (now() AT TIME ZONE 'America/New_York')::date
 GROUP BY platform, state, coefficients_version
 ORDER BY platform, state;

-- check_5: seasonal_quiet count (product-level, no names).
SELECT 'check_5_seasonal_quiet' AS check_name,
       CASE WHEN EXISTS (SELECT 1 FROM information_schema.columns
                          WHERE table_schema = 'public' AND table_name = 'products'
                            AND column_name = 'seasonal_quiet')
            THEN (SELECT count(*) FROM public.products WHERE (to_jsonb(products) ->> 'seasonal_quiet')::boolean)
       END AS quiet_products;
