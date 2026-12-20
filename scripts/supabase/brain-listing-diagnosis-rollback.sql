-- ================================================================
-- KK Brain listing diagnosis - ROLLBACK
-- (brain/66-listing-diagnosis-agent phase 3)
-- RUN ONLY ON OWNER REQUEST (Justin), or by Smojo in the gated apply phase
-- only if the migration is half-applied and unusable.
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-listing-diagnosis-rollback.sql
--
-- Drops brain_listing_diagnoses (policies and indexes go with it). Stored
-- diagnosis and review rows are lost. With the table gone, consumers that
-- require a diagnosis hold their listing writes (fail closed). No listing,
-- product, experiment, or other plan's table is touched.
-- Idempotent. One transaction.
-- ================================================================

BEGIN;

DROP TABLE IF EXISTS public.brain_listing_diagnoses;

COMMIT;
