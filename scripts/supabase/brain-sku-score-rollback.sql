-- ================================================================
-- KK Brain SKU score — ROLLBACK (brain/06-sku-score phase 5)
-- RUN ONLY ON OWNER REQUEST (Justin), or by Smojo in gated phases
-- 10-13 only if the schema / cron is half-applied and unusable.
-- Run via: node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-sku-score-rollback.sql
--
-- Undoes scripts/supabase/brain-sku-score-cron.sql and
-- supabase/migrations/20261219_brain_sku_scores.sql in reverse order:
--   1. unschedule cron job brain-sku-score-nightly (if pg_cron + job exist)
--   2. drop view v_brain_sku_scores_heat
--   3. drop brain_sku_score_history, then brain_sku_scores
-- All score data and history is lost. brain_decisions rows with
-- actor = 'sku-score' are left in place (audit trail).
-- Idempotent: every step is guarded / IF EXISTS. One transaction.
-- ================================================================

BEGIN;

-- 1. Cron job
DO $$
BEGIN
  IF to_regclass('cron.job') IS NOT NULL
     AND EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'brain-sku-score-nightly') THEN
    PERFORM cron.unschedule('brain-sku-score-nightly');
  END IF;
END $$;

-- 2. View
DROP VIEW IF EXISTS public.v_brain_sku_scores_heat;

-- 3. Tables (history first, then current scores)
DROP TABLE IF EXISTS public.brain_sku_score_history;
DROP TABLE IF EXISTS public.brain_sku_scores;

COMMIT;
