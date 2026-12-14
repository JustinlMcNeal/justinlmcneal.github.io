-- ================================================================
-- KK Brain evals - health check (SELECT-only)
-- (brain/39-brain-evals phase 2)
-- Read-only: SELECT statements only (no writes, no DDL). check_1 and
-- check_2 run before apply (false/NULL); check_3..5 need the phase 5
-- migrations applied and error before then.
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-evals-check.sql --split
-- Healthy (after phase 5): check_1 all true; check_2 anon false, auth_write
-- false; check_3 locked_seeds 17, dnl_actionable 0; check_5 no rows.
-- ================================================================

-- check_1: objects present, RLS, security_invoker.
SELECT 'check_1_objects' AS check_name,
       to_regclass('public.brain_golden_cases') IS NOT NULL AS golden_table,
       to_regclass('public.brain_eval_runs') IS NOT NULL AS runs_table,
       COALESCE((SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass('public.brain_golden_cases')), false) AS golden_rls,
       COALESCE((SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass('public.brain_eval_runs')), false) AS runs_rls,
       COALESCE((SELECT 'security_invoker=true' = ANY (reloptions) FROM pg_class WHERE oid = to_regclass('public.v_brain_decision_quality')), false) AS quality_view_invoker,
       COALESCE((SELECT 'security_invoker=true' = ANY (reloptions) FROM pg_class WHERE oid = to_regclass('public.v_brain_sensor_false_positives')), false) AS fp_view_invoker;

-- check_2: grants (anon none, authenticated read-only).
SELECT 'check_2_grants' AS check_name, t.obj,
       CASE WHEN to_regclass('public.' || t.obj) IS NULL THEN NULL
            ELSE has_table_privilege('anon', 'public.' || t.obj, 'SELECT') END AS anon_select,
       CASE WHEN to_regclass('public.' || t.obj) IS NULL THEN NULL
            ELSE has_table_privilege('authenticated', 'public.' || t.obj, 'INSERT')
                 OR has_table_privilege('authenticated', 'public.' || t.obj, 'UPDATE')
                 OR has_table_privilege('authenticated', 'public.' || t.obj, 'DELETE') END AS auth_write,
       CASE WHEN to_regclass('public.' || t.obj) IS NULL THEN NULL
            ELSE has_table_privilege('service_role', 'public.' || t.obj, 'SELECT') END AS service_select
  FROM (VALUES ('brain_golden_cases'), ('brain_eval_runs'),
               ('v_brain_decision_quality'), ('v_brain_sensor_false_positives')) AS t(obj);

-- check_3: golden seeds.
SELECT 'check_3_seeds' AS check_name,
       count(*) FILTER (WHERE (sku IN ('KK-0012','KK-0035','KK-0059B','KK-0017B','KK-0016B',
                                       'KK-0025','KK-0034','KK-0034B','KK-0054','KK-0033',
                                       'KK-0067','KK-0069','KK-0067-0069B') AND NOT expected_actionable)
                          OR (sku IN ('KK-0002','KK-0006','KK-0010','KK-0059') AND expected_actionable)) AS locked_seeds,
       count(*) FILTER (WHERE sku IN ('KK-0025','KK-0034','KK-0034B','KK-0054','KK-0033')
                          AND expected_actionable) AS dnl_actionable,
       count(*) AS total_cases
  FROM public.brain_golden_cases;

-- check_4: decision quality (non-test eval runs).
SELECT 'check_4_quality' AS check_name, q.*
  FROM public.v_brain_decision_quality q
 ORDER BY q.kind, q.act_type;

-- check_5: sensor false positives in the newest golden run (healthy: none).
SELECT 'check_5_false_positives' AS check_name, f.*
  FROM public.v_brain_sensor_false_positives f
 ORDER BY f.sensor, f.sku;
