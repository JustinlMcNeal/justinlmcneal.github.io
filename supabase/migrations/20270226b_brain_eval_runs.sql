-- ================================================================
-- KK Brain evals: eval runs (brain/39-brain-evals phase 2)
--
-- NOT APPLIED. Apply only in gated phase 5 (auto-approved t182u) via
--   node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270226b_brain_eval_runs.sql
-- Never supabase db push. Apply after 20270226, before 20270226c.
--
-- What this adds (README "Locked decisions"):
--   public.brain_eval_runs (kind golden | quality | preflight, act_type,
--   passed, result jsonb, is_test, created_at). The brain-safe-act
--   settings_update preflight gate (phase 4) reads the newest non-test
--   preflight row per act_type: passed = true and newer than 7 days, or refuse
--   preflight_required. Rows are append-only from the service role.
--   RLS on: admin SELECT, service role ALL, anon and PUBLIC revoked.
--
-- No Edge function. No flag change. No cron.
-- Re-apply safe: IF NOT EXISTS / DROP POLICY IF EXISTS.
-- ================================================================

CREATE TABLE IF NOT EXISTS public.brain_eval_runs (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind        text NOT NULL,
  act_type    text NULL,
  passed      boolean NOT NULL,
  result      jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_test     boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT brain_eval_runs_kind_check CHECK (kind IN ('golden', 'quality', 'preflight')),
  CONSTRAINT brain_eval_runs_preflight_act_check
    CHECK (kind <> 'preflight' OR (act_type IS NOT NULL AND btrim(act_type) <> '')),
  CONSTRAINT brain_eval_runs_result_check CHECK (jsonb_typeof(result) = 'object')
);

COMMENT ON TABLE public.brain_eval_runs IS
  'Plan 39: one row per golden replay, quality score or act-type preflight. settings_update needs a passing non-test preflight newer than 7 days to turn an act type on. Admin read, service role write.';

CREATE INDEX IF NOT EXISTS brain_eval_runs_preflight_idx
  ON public.brain_eval_runs (act_type, kind, created_at DESC)
  WHERE NOT is_test;

CREATE INDEX IF NOT EXISTS brain_eval_runs_kind_created_idx
  ON public.brain_eval_runs (kind, created_at DESC);

ALTER TABLE public.brain_eval_runs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS brain_eval_runs_admin_select ON public.brain_eval_runs;
CREATE POLICY brain_eval_runs_admin_select ON public.brain_eval_runs
  FOR SELECT TO authenticated USING (COALESCE(public.is_admin(), false));

DROP POLICY IF EXISTS brain_eval_runs_service_all ON public.brain_eval_runs;
CREATE POLICY brain_eval_runs_service_all ON public.brain_eval_runs
  FOR ALL TO service_role USING (true) WITH CHECK (true);

REVOKE ALL ON TABLE public.brain_eval_runs FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.brain_eval_runs TO authenticated;
GRANT ALL ON TABLE public.brain_eval_runs TO service_role;
