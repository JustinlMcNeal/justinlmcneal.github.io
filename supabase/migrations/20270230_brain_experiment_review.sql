-- ================================================================
-- KK Brain experiment review accuracy (brain/45-experiment-review phase 2)
-- STATUS: NOT APPLIED. Applied only in gated phase 5 via
--   node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270230_brain_experiment_review.sql
-- (never supabase db push).
--
-- 1. brain_experiments.policy_flags: ensure present (jsonb, default '{}').
--    Plan 45 keys: stockout_seen (sticky stockout contamination) and
--    thin_extended (the one thin-window extension was used).
-- 2. v_brain_experiments_active: same columns and filter, security_invoker
--    = true, with day counts on Eastern (America/New_York) dates:
--      days_in           = today_et - started_at_et
--      days_left         = window_ends_at_et - today_et
--      proposal_age_days = today_et - created_at_et (proposed rows only)
--    proposal_age_days is appended last so CREATE OR REPLACE keeps columns.
-- Idempotent. No data writes, no new Edge function, no cron change.
-- Rollback: re-run the 20261220_brain_experiments.sql view block.
-- ================================================================

ALTER TABLE public.brain_experiments
  ADD COLUMN IF NOT EXISTS policy_flags jsonb NOT NULL DEFAULT '{}'::jsonb;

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
  END AS proposal_age_days
FROM public.brain_experiments e
WHERE NOT e.is_test
  AND e.status = ANY (ARRAY['proposed'::text, 'active'::text]);

COMMENT ON VIEW public.v_brain_experiments_active IS
  'Open real experiments (proposed/active). Eastern-date days_in, days_left, proposal_age_days (plan 45). security_invoker = true.';

REVOKE ALL ON public.v_brain_experiments_active FROM PUBLIC, anon;
GRANT SELECT ON public.v_brain_experiments_active TO authenticated;
GRANT SELECT ON public.v_brain_experiments_active TO service_role;
