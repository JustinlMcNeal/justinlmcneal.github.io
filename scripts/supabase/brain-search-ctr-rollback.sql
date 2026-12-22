-- ================================================================
-- KK Brain search-CTR rollback (brain/70-smart-ctr-and-nonblocking-multibuy phase 2)
-- Undoes 20270258_brain_search_ctr_benchmark.sql: drops both views, the
-- config table, and brain_listing_diagnoses.priority_score.
-- Run only if the plan 70 changes must be backed out (plan 70 code that
-- reads these objects must be rolled back first; it falls back to
-- DEFAULT_CTR_CONFIG if the config row is missing):
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-search-ctr-rollback.sql
-- ================================================================
BEGIN;

DROP VIEW IF EXISTS public.v_brain_search_ctr_benchmark;
DROP VIEW IF EXISTS public.v_brain_search_ctr_30d;
DROP TABLE IF EXISTS public.brain_ctr_benchmark_config;
ALTER TABLE IF EXISTS public.brain_listing_diagnoses
  DROP COLUMN IF EXISTS priority_score;

COMMIT;
