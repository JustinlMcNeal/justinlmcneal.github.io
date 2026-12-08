-- ================================================================
-- KK Brain learning loop — ROLLBACK (brain/07-learning-loop phase 5)
-- RUN ONLY ON OWNER REQUEST (Justin), or by Smojo in gated phases
-- 9-12 only if the schema / cron is half-applied and unusable.
-- Run via: node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-experiments-rollback.sql
--
-- Undoes scripts/supabase/brain-experiment-eval-cron.sql and
-- supabase/migrations/20261220_brain_experiments.sql in reverse order:
--   1. unschedule cron job brain-experiment-eval-daily (if pg_cron + job exist)
--   2. drop views v_brain_failed_patterns, v_brain_experiments_history,
--      v_brain_experiments_active
--   3. drop trigger brain_decisions_experiment_unlock on brain_decisions
--      and its function
--   4. drop table brain_experiments (its guard trigger goes with it),
--      then the guard function
-- All experiment rows are lost. brain_decisions rows and their events
-- are left in place (audit trail); brain_notifications rows with
-- theme = 'experiment' are left in place.
-- Downstream plans (08, 10, 14-16, 18, 21, 29, 39) that read
-- brain_experiments must be paused before running this.
-- Idempotent: every step is guarded / IF EXISTS. One transaction.
-- ================================================================

BEGIN;

-- 1. Cron job
DO $$
BEGIN
  IF to_regclass('cron.job') IS NOT NULL
     AND EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'brain-experiment-eval-daily') THEN
    PERFORM cron.unschedule('brain-experiment-eval-daily');
  END IF;
END $$;

-- 2. Views
DROP VIEW IF EXISTS public.v_brain_failed_patterns;
DROP VIEW IF EXISTS public.v_brain_experiments_history;
DROP VIEW IF EXISTS public.v_brain_experiments_active;

-- 3. Decision -> experiment unlock trigger (on brain_decisions)
DROP TRIGGER IF EXISTS brain_decisions_experiment_unlock ON public.brain_decisions;
DROP FUNCTION IF EXISTS public.brain_decisions_experiment_unlock();

-- 4. Table (drops brain_experiments_guard trigger and indexes), then guard function
DROP TABLE IF EXISTS public.brain_experiments;
DROP FUNCTION IF EXISTS public.brain_experiments_guard();

COMMIT;
