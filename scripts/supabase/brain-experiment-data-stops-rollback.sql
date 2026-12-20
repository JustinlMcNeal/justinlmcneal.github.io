-- ================================================================
-- KK Brain data-based experiment stops - ROLLBACK
-- (brain/67-data-based-experiment-stops phase 2, old phase 3)
-- RUN ONLY ON OWNER REQUEST (Justin), or by Smojo in gated phase 5 only
-- if the migration is half-applied and unusable.
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-experiment-data-stops-rollback.sql
--
-- 1. Put v_brain_experiments_active back to the plan 45 definition
--    (20270230_brain_experiment_review.sql). The view must be dropped
--    first because CREATE OR REPLACE cannot remove appended columns.
-- 2. Drop the plan 67 CHECK constraints and columns.
-- Experiment rows themselves are kept. Values in the dropped columns are lost.
-- Pause plans 49 / 51 / 54 / 64 / 66 readers of the new columns first.
-- Idempotent. One transaction.
-- ================================================================

BEGIN;

DROP VIEW IF EXISTS public.v_brain_experiments_active;

CREATE VIEW public.v_brain_experiments_active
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
  END AS proposal_age_days
FROM public.brain_experiments e
WHERE NOT e.is_test
  AND e.status = ANY (ARRAY['proposed'::text, 'active'::text]);

COMMENT ON VIEW public.v_brain_experiments_active IS
  'Open real experiments (proposed/active). Eastern-date days_in, days_left, proposal_age_days (plan 45). security_invoker = true.';

REVOKE ALL ON public.v_brain_experiments_active FROM PUBLIC, anon;
GRANT SELECT ON public.v_brain_experiments_active TO authenticated;
GRANT SELECT ON public.v_brain_experiments_active TO service_role;

ALTER TABLE public.brain_experiments
  DROP CONSTRAINT IF EXISTS brain_experiments_rules_version_check,
  DROP CONSTRAINT IF EXISTS brain_experiments_funnel_step_check,
  DROP CONSTRAINT IF EXISTS brain_experiments_stop_metric_check,
  DROP CONSTRAINT IF EXISTS brain_experiments_sample_nonneg_check;

ALTER TABLE public.brain_experiments
  DROP COLUMN IF EXISTS rules_version,
  DROP COLUMN IF EXISTS funnel_step,
  DROP COLUMN IF EXISTS stop_metric,
  DROP COLUMN IF EXISTS sample_target,
  DROP COLUMN IF EXISTS sample_progress,
  DROP COLUMN IF EXISTS min_ends_at,
  DROP COLUMN IF EXISTS cap_ends_at,
  DROP COLUMN IF EXISTS comparison;

COMMIT;
