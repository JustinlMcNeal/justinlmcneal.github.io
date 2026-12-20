-- ================================================================
-- KK Brain data-based experiment stops - schema
-- (brain/67-data-based-experiment-stops phase 2, old phase 3)
-- STATUS: NOT APPLIED. Applied only in gated phase 5 (owner go) via
--   node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270253_brain_experiment_data_stops.sql
-- (never supabase db push).
--
-- 1. brain_experiments new columns (existing rows stay rules_version 1):
--      rules_version   int NOT NULL DEFAULT 1   (1 = fixed windows, 2 = data stops)
--      funnel_step     text  visibility|click|conversion|money
--      stop_metric     text  impression_days|clicks|views
--      sample_target   numeric
--      sample_progress numeric
--      min_ends_at     timestamptz  (started_at + 7 days)
--      cap_ends_at     timestamptz  (started_at + 30 days)
--      comparison      jsonb        (group basis, members, ratios, notes)
--    CHECKs on rules_version, the step / metric vocabulary, and non-negative
--    target / progress.
-- 2. v_brain_experiments_active: same columns and filter, security_invoker
--    = true, plus the new columns appended and
--      pct_to_target = round(100 * sample_progress / sample_target, 1)
--      days_to_cap   = cap_ends_at_et - today_et
--    (days_in already exists from plan 45). Appended last so
--    CREATE OR REPLACE keeps existing column positions.
-- 3. RLS unchanged: admin SELECT, service_role ALL, anon revoked. No policy
--    or grant on brain_experiments is touched.
-- Idempotent. No data writes, no new Edge function, no cron change.
-- Check:    scripts/supabase/brain-experiment-data-stops-check.sql (read-only)
-- Selftest: scripts/supabase/brain-experiment-data-stops-selftest.sql (rolled back)
-- Rollback: scripts/supabase/brain-experiment-data-stops-rollback.sql
-- ================================================================

ALTER TABLE public.brain_experiments
  ADD COLUMN IF NOT EXISTS rules_version   integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS funnel_step     text,
  ADD COLUMN IF NOT EXISTS stop_metric     text,
  ADD COLUMN IF NOT EXISTS sample_target   numeric,
  ADD COLUMN IF NOT EXISTS sample_progress numeric,
  ADD COLUMN IF NOT EXISTS min_ends_at     timestamptz,
  ADD COLUMN IF NOT EXISTS cap_ends_at     timestamptz,
  ADD COLUMN IF NOT EXISTS comparison      jsonb;

DO $chk$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                  WHERE conrelid = 'public.brain_experiments'::regclass
                    AND conname = 'brain_experiments_rules_version_check') THEN
    ALTER TABLE public.brain_experiments
      ADD CONSTRAINT brain_experiments_rules_version_check CHECK (rules_version IN (1, 2));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                  WHERE conrelid = 'public.brain_experiments'::regclass
                    AND conname = 'brain_experiments_funnel_step_check') THEN
    ALTER TABLE public.brain_experiments
      ADD CONSTRAINT brain_experiments_funnel_step_check
      CHECK (funnel_step IS NULL OR funnel_step IN ('visibility', 'click', 'conversion', 'money'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                  WHERE conrelid = 'public.brain_experiments'::regclass
                    AND conname = 'brain_experiments_stop_metric_check') THEN
    ALTER TABLE public.brain_experiments
      ADD CONSTRAINT brain_experiments_stop_metric_check
      CHECK (stop_metric IS NULL OR stop_metric IN ('impression_days', 'clicks', 'views'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                  WHERE conrelid = 'public.brain_experiments'::regclass
                    AND conname = 'brain_experiments_sample_nonneg_check') THEN
    ALTER TABLE public.brain_experiments
      ADD CONSTRAINT brain_experiments_sample_nonneg_check
      CHECK ((sample_target IS NULL OR sample_target >= 0) AND (sample_progress IS NULL OR sample_progress >= 0));
  END IF;
END
$chk$;

COMMENT ON COLUMN public.brain_experiments.rules_version IS
  'Plan 67: 1 = fixed day windows (relaunch, season, supplier, site rows); 2 = data-based stops.';
COMMENT ON COLUMN public.brain_experiments.comparison IS
  'Plan 67: comparison-group result written by the nightly review (basis, members, ratios, adjusted lift, notes).';

CREATE OR REPLACE VIEW public.v_brain_experiments_active
WITH (security_invoker = true) AS
SELECT
  e.id,
  e.sku,
  e.platform,
  e.lever,
  e.hypothesis,
  e.change_text,
  e.change_fingerprint,
  e.before_patch,
  e.after_patch,
  e.status,
  e.outcome,
  e.status_note,
  e.closed_reason,
  e.baseline_snapshot_id,
  e.after_snapshot_id,
  e.decision_id,
  e.act_log_id,
  e.started_at,
  e.window_days,
  e.window_ends_at,
  e.closed_at,
  e.stretch_days,
  e.stretch_reason,
  e.settlement_grace_until,
  e.metrics_before,
  e.metrics_after,
  e.harm,
  e.harm_reason,
  e.contamination_reason,
  e.revert_eligible,
  e.reverted_on_channel_at,
  e.is_test,
  e.relaunch_week,
  e.package,
  e.revive_step,
  e.skips,
  e.next_action,
  e.policy_flags,
  e.created_at,
  e.updated_at,
  CASE
    WHEN e.started_at IS NULL THEN NULL::integer
    ELSE (now() AT TIME ZONE 'America/New_York')::date - (e.started_at AT TIME ZONE 'America/New_York')::date
  END AS days_in,
  CASE
    WHEN e.window_ends_at IS NULL THEN NULL::integer
    ELSE (e.window_ends_at AT TIME ZONE 'America/New_York')::date - (now() AT TIME ZONE 'America/New_York')::date
  END AS days_left,
  (e.status = 'active' AND e.window_ends_at IS NOT NULL AND e.window_ends_at <= now()) AS is_due,
  CASE
    WHEN e.status = 'proposed' AND e.created_at IS NOT NULL
      THEN (now() AT TIME ZONE 'America/New_York')::date - (e.created_at AT TIME ZONE 'America/New_York')::date
    ELSE NULL::integer
  END AS proposal_age_days,
  e.rules_version,
  e.funnel_step,
  e.stop_metric,
  e.sample_target,
  e.sample_progress,
  e.min_ends_at,
  e.cap_ends_at,
  e.comparison,
  CASE
    WHEN e.sample_target IS NULL OR e.sample_target <= 0 THEN NULL::numeric
    ELSE round(100 * COALESCE(e.sample_progress, 0) / e.sample_target, 1)
  END AS pct_to_target,
  CASE
    WHEN e.cap_ends_at IS NULL THEN NULL::integer
    ELSE (e.cap_ends_at AT TIME ZONE 'America/New_York')::date - (now() AT TIME ZONE 'America/New_York')::date
  END AS days_to_cap
FROM public.brain_experiments e
WHERE NOT e.is_test
  AND e.status = ANY (ARRAY['proposed'::text, 'active'::text]);

COMMENT ON VIEW public.v_brain_experiments_active IS
  'Open real experiments (proposed/active). Eastern-date days_in, days_left, proposal_age_days (plan 45); plan 67 data-stop fields, pct_to_target, days_to_cap. security_invoker = true.';

REVOKE ALL ON public.v_brain_experiments_active FROM PUBLIC, anon;
GRANT SELECT ON public.v_brain_experiments_active TO authenticated;
GRANT SELECT ON public.v_brain_experiments_active TO service_role;
