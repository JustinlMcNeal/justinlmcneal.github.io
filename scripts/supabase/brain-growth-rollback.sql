-- ================================================================
-- KK Brain winner cloning & impression growth rollback
-- (brain/72-winner-cloning-and-impression-growth phase 2)
-- Undoes 20270260_brain_growth.sql: drops ONLY the 5 new plan 72 objects
-- (2 views + 3 tables). Plan 64, 70, 71, and brain_settings are untouched.
-- Run only if plan 72 schema must be backed out (roll back plan 72 code first):
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-growth-rollback.sql
-- ================================================================
BEGIN;

DROP VIEW IF EXISTS public.v_brain_category_domination_scorecard;
DROP VIEW IF EXISTS public.v_brain_growth_winners;
DROP TABLE IF EXISTS public.brain_growth_antipatterns;
DROP TABLE IF EXISTS public.brain_growth_proposals;
DROP TABLE IF EXISTS public.brain_growth_config;

COMMIT;
