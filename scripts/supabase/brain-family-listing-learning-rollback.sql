-- ================================================================
-- KK Brain family listing learning - ROLLBACK
-- (brain/64-family-listing-learning phase 2)
-- RUN ONLY ON OWNER REQUEST (Justin), or by Smojo in gated phase 11 only
-- if the migration is half-applied and unusable.
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-family-listing-learning-rollback.sql
--
-- Drops the four plan 64 tables (transfers, refusals, patterns, members).
-- Family pattern memory, refusals, transfer rows, and the family map stored
-- in them are lost. No listing, experiment, product, or other plan's table
-- is touched. Pause plan 64 readers (later phases) first.
-- Idempotent. One transaction.
-- ================================================================

BEGIN;

DROP TABLE IF EXISTS public.brain_family_transfers;
DROP TABLE IF EXISTS public.brain_family_refusals;
DROP TABLE IF EXISTS public.brain_family_patterns;
DROP TABLE IF EXISTS public.brain_family_members;

COMMIT;
