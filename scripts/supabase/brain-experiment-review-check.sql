-- ================================================================
-- KK Brain experiment review accuracy - health check (SELECT-only)
-- (brain/45-experiment-review phase 2)
-- Read-only: SELECT statements only, so it also runs before the migration
-- is applied (missing objects read false or NULL).
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-experiment-review-check.sql --split
-- Healthy (after phase 5): check_1 all true; check_2 anon_select false,
-- auth_select true; check_3 counts by status; check_4 no active row with
-- days_left NULL; check_5 cron 111 active; check_6 recent closes by reason.
-- ================================================================

-- check_1: view shape and policy_flags.
SELECT 'check_1_shape' AS check_name,
       to_regclass('public.v_brain_experiments_active') IS NOT NULL AS view_present,
       COALESCE((SELECT 'security_invoker=true' = ANY (reloptions) FROM pg_class
                  WHERE oid = to_regclass('public.v_brain_experiments_active')), false) AS security_invoker,
       EXISTS (SELECT 1 FROM information_schema.columns
                WHERE table_schema = 'public' AND table_name = 'v_brain_experiments_active'
                  AND column_name = 'proposal_age_days') AS proposal_age_col,
       EXISTS (SELECT 1 FROM information_schema.columns
                WHERE table_schema = 'public' AND table_name = 'brain_experiments'
                  AND column_name = 'policy_flags' AND data_type = 'jsonb') AS policy_flags_col;

-- check_2: grants on the view.
SELECT 'check_2_grants' AS check_name,
       CASE WHEN to_regclass('public.v_brain_experiments_active') IS NULL THEN NULL
            ELSE has_table_privilege('anon', 'public.v_brain_experiments_active', 'SELECT') END AS anon_select,
       CASE WHEN to_regclass('public.v_brain_experiments_active') IS NULL THEN NULL
            ELSE has_table_privilege('authenticated', 'public.v_brain_experiments_active', 'SELECT') END AS auth_select;

-- check_3: real experiments by status.
SELECT 'check_3_status' AS check_name, status, count(*) AS n
  FROM public.brain_experiments
 WHERE NOT is_test
 GROUP BY status
 ORDER BY status;

-- check_4: open rows with Eastern day counts (proposal ages, due rows, flags).
SELECT 'check_4_open' AS check_name, status,
       count(*) AS n,
       count(*) FILTER (WHERE status = 'active' AND window_ends_at IS NULL) AS active_no_end,
       count(*) FILTER (WHERE status = 'active' AND window_ends_at <= now()) AS due,
       count(*) FILTER (WHERE COALESCE(policy_flags->>'stockout_seen', 'false') = 'true') AS stockout_seen,
       count(*) FILTER (WHERE COALESCE(policy_flags->>'thin_extended', 'false') = 'true') AS thin_extended
  FROM public.brain_experiments
 WHERE NOT is_test AND status IN ('proposed', 'active')
 GROUP BY status
 ORDER BY status;

-- check_5: daily review cron (111) still scheduled.
SELECT 'check_5_cron' AS check_name, jobid, jobname, schedule, active
  FROM cron.job
 WHERE jobname = 'brain-experiment-eval-daily';

-- check_6: closes in the last 30 days by reason.
SELECT 'check_6_closes' AS check_name, status, closed_reason, count(*) AS n
  FROM public.brain_experiments
 WHERE NOT is_test AND closed_at >= now() - interval '30 days'
 GROUP BY status, closed_reason
 ORDER BY n DESC;
