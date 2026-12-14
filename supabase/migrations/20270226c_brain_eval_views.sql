-- ================================================================
-- KK Brain evals: quality views (brain/39-brain-evals phase 2)
--
-- NOT APPLIED. Apply only in gated phase 5 (auto-approved t182u) via
--   node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270226c_brain_eval_views.sql
-- Never supabase db push. Apply after 20270226 and 20270226b.
--
-- What this adds (README "Locked decisions"):
--   public.v_brain_decision_quality       per (kind, act_type): runs, passes,
--     pass rate, last run, last passed, last cases total/matched and
--     last quality_score (result->>'quality_score'). Skips is_test.
--   public.v_brain_sensor_false_positives cases in the newest non-test golden
--     run whose expected_actionable is false but replay said actionable.
--     Reads result->'cases' [{slug, sensor, sku, expected_actionable,
--     actual_actionable, matched}]. Skips is_test.
--   Both security_invoker = true (table RLS gives admin SELECT); anon and
--   PUBLIC revoked; authenticated SELECT; service role SELECT.
--
-- No Edge function. No flag change. No cron.
-- Re-apply safe: CREATE OR REPLACE VIEW.
-- ================================================================

CREATE OR REPLACE VIEW public.v_brain_decision_quality
WITH (security_invoker = true)
AS
WITH runs AS (
  SELECT r.*,
         row_number() OVER (PARTITION BY r.kind, COALESCE(r.act_type, '') ORDER BY r.created_at DESC, r.id DESC) AS rn
    FROM public.brain_eval_runs r
   WHERE NOT r.is_test
)
SELECT r.kind,
       r.act_type,
       count(*)::integer                                        AS runs_total,
       count(*) FILTER (WHERE r.passed)::integer                AS runs_passed,
       round(count(*) FILTER (WHERE r.passed)::numeric / NULLIF(count(*), 0), 4) AS pass_rate,
       max(r.created_at)                                        AS last_run_at,
       bool_or(r.passed) FILTER (WHERE r.rn = 1)                AS last_passed,
       max(CASE WHEN r.rn = 1 AND (r.result->>'cases_total') ~ '^[0-9]+$'
                THEN (r.result->>'cases_total')::integer END)   AS last_cases_total,
       max(CASE WHEN r.rn = 1 AND (r.result->>'cases_matched') ~ '^[0-9]+$'
                THEN (r.result->>'cases_matched')::integer END) AS last_cases_matched,
       max(CASE WHEN r.rn = 1 AND (r.result->>'quality_score') ~ '^-?[0-9]+(\.[0-9]+)?$'
                THEN (r.result->>'quality_score')::numeric END) AS last_quality_score
  FROM runs r
 GROUP BY r.kind, r.act_type;

COMMENT ON VIEW public.v_brain_decision_quality IS
  'Plan 39: eval pass rate and latest decision-quality score per kind and act type (non-test runs only).';

CREATE OR REPLACE VIEW public.v_brain_sensor_false_positives
WITH (security_invoker = true)
AS
WITH last_golden AS (
  SELECT r.id, r.created_at, r.result
    FROM public.brain_eval_runs r
   WHERE r.kind = 'golden' AND NOT r.is_test
   ORDER BY r.created_at DESC, r.id DESC
   LIMIT 1
)
SELECT lg.id                        AS run_id,
       lg.created_at                AS run_at,
       c->>'slug'                   AS slug,
       COALESCE(c->>'sensor', g.sensor) AS sensor,
       COALESCE(c->>'sku', g.sku)   AS sku,
       g.notes
  FROM last_golden lg
  CROSS JOIN LATERAL jsonb_array_elements(
         CASE WHEN jsonb_typeof(lg.result->'cases') = 'array' THEN lg.result->'cases' ELSE '[]'::jsonb END
       ) AS c
  LEFT JOIN public.brain_golden_cases g ON g.slug = c->>'slug'
 WHERE COALESCE((c->>'expected_actionable')::boolean, g.expected_actionable) = false
   AND COALESCE((c->>'actual_actionable')::boolean, false) = true;

COMMENT ON VIEW public.v_brain_sensor_false_positives IS
  'Plan 39: golden cases expected not actionable that the newest non-test golden replay marked actionable.';

REVOKE ALL ON TABLE public.v_brain_decision_quality FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.v_brain_sensor_false_positives FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.v_brain_decision_quality TO authenticated, service_role;
GRANT SELECT ON TABLE public.v_brain_sensor_false_positives TO authenticated, service_role;
