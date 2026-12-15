-- ================================================================
-- KK Brain listing photo optimizer - rollback (brain/51-listing-photo-optimizer)
-- Run only if Justin asks:
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-listing-photo-optimizer-rollback.sql
-- Unschedules the nightly cron (if any), drops plan 51 tables and removes the
-- plan 51 flags and cap. Product photo URLs are not changed.
-- ================================================================

DO $rb$
BEGIN
  IF to_regclass('cron.job') IS NOT NULL
     AND EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'brain-listing-photo-optimize-daily') THEN
    PERFORM cron.unschedule('brain-listing-photo-optimize-daily');
  END IF;
END
$rb$;

ALTER TABLE IF EXISTS public.brain_listing_photo_champions
  DROP CONSTRAINT IF EXISTS brain_listing_photo_champions_source_trial_fkey;
DROP TABLE IF EXISTS public.brain_listing_photo_trials;
DROP TABLE IF EXISTS public.brain_listing_photo_champions;

UPDATE public.brain_settings
   SET act_type_enabled = COALESCE(act_type_enabled, '{}'::jsonb)
         - 'image_optimize_ebay' - 'image_optimize_site' - 'image_optimize_amazon' - 'image_sync_site_from_ebay',
       daily_caps = COALESCE(daily_caps, '{}'::jsonb) - 'image_auto',
       updated_at = now()
 WHERE id = 1;
