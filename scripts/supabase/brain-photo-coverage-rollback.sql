-- ================================================================
-- KK Brain listing photo coverage - ROLLBACK
-- (brain/68-listing-photo-coverage phase 3)
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-photo-coverage-rollback.sql
-- ================================================================

BEGIN;

DROP TABLE IF EXISTS public.brain_photo_coverage;
DROP TABLE IF EXISTS public.brain_photo_shot_overrides;
DROP TABLE IF EXISTS public.brain_photo_labels;

COMMIT;
