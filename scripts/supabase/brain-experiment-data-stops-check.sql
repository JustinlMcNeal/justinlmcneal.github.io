-- ================================================================
-- KK Brain data-based experiment stops - health check (SELECT-only)
-- (brain/67-data-based-experiment-stops phase 2, old phase 3)
-- Read-only: SELECT statements only, so it also runs before the migration
-- is applied (missing columns read false).
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-experiment-data-stops-check.sql --split
-- Healthy (after gated phase 5): check_1 all true; check_2 all true;
-- check_3 anon_select false, auth_select true, rls_enabled true;
-- check_4 counts by rules_version; check_5 open rows.
-- ================================================================

-- check_1: new columns present with the expected types.
SELECT 'check_1_columns' AS check_name,
       EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'brain_experiments'
                 AND column_name = 'rules_version' AND data_type = 'integer' AND is_nullable = 'NO') AS rules_version_col,
       (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'brain_experiments'
          AND column_name IN ('funnel_step', 'stop_metric')) AS step_metric_cols,
       (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'brain_experiments'
          AND column_name IN ('sample_target', 'sample_progress') AND data_type = 'numeric') AS sample_cols,
       (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'brain_experiments'
          AND column_name IN ('min_ends_at', 'cap_ends_at') AND data_type = 'timestamp with time zone') AS ends_cols,
       EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'brain_experiments'
                 AND column_name = 'comparison' AND data_type = 'jsonb') AS comparison_col;

-- check_2: CHECKs and view shape.
SELECT 'check_2_checks_view' AS check_name,
       (SELECT count(*) FROM pg_constraint WHERE conrelid = 'public.brain_experiments'::regclass
          AND conname IN ('brain_experiments_rules_version_check', 'brain_experiments_funnel_step_check',
                          'brain_experiments_stop_metric_check', 'brain_experiments_sample_nonneg_check')) AS check_constraints,
       COALESCE((SELECT 'security_invoker=true' = ANY (reloptions) FROM pg_class
                  WHERE oid = to_regclass('public.v_brain_experiments_active')), false) AS security_invoker,
       (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'v_brain_experiments_active'
          AND column_name IN ('rules_version', 'funnel_step', 'stop_metric', 'sample_target', 'sample_progress',
                              'min_ends_at', 'cap_ends_at', 'comparison', 'pct_to_target', 'days_to_cap', 'days_in')) AS view_new_cols;

-- check_3: RLS and grants unchanged.
SELECT 'check_3_rls' AS check_name,
       (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.brain_experiments'::regclass) AS rls_enabled,
       (SELECT string_agg(policyname || ':' || cmd, ',' ORDER BY policyname) FROM pg_policies
         WHERE schemaname = 'public' AND tablename = 'brain_experiments') AS policies,
       has_table_privilege('anon', 'public.brain_experiments', 'SELECT') AS anon_table_select,
       CASE WHEN to_regclass('public.v_brain_experiments_active') IS NULL THEN NULL
            ELSE has_table_privilege('anon', 'public.v_brain_experiments_active', 'SELECT') END AS anon_select,
       CASE WHEN to_regclass('public.v_brain_experiments_active') IS NULL THEN NULL
            ELSE has_table_privilege('authenticated', 'public.v_brain_experiments_active', 'SELECT') END AS auth_select;

-- check_4: rows by rules_version (only once the column exists).
SELECT 'check_4_versions' AS check_name,
       EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'brain_experiments'
                 AND column_name = 'rules_version') AS rules_version_col;

-- check_5: open real rows by status and lever (what gated phase 5 would convert).
SELECT 'check_5_open' AS check_name, status, lever, platform, count(*) AS n
  FROM public.brain_experiments
 WHERE NOT is_test AND status IN ('proposed', 'active')
 GROUP BY status, lever, platform
 ORDER BY status, lever, platform;
