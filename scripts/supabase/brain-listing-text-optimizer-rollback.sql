-- ================================================================
-- KK Brain title and listing text optimizer - rollback
-- (brain/49-listing-text-optimizer phase 2)
-- Undoes supabase/migrations/20270234_listing_text_optimizer.sql:
--   unschedules the plan 49 cron (if scheduled), drops the champions and
--   trials tables, and removes act_type_enabled.ebay_listing_text_auto and
--   daily_caps.ebay_listing_text_auto. Live eBay text is NOT restored by this
--   script; restore any live trial text first (trials before_text) if needed.
-- The manual ebay_listing_text flag and cap and brain_experiments rows stay.
-- Redeploy brain-safe-act and brain-ebay-pulse without the plan 49 modes
-- first, since they read these tables.
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-listing-text-optimizer-rollback.sql
-- ================================================================

DO $rb$
BEGIN
  IF to_regclass('cron.job') IS NOT NULL THEN
    PERFORM cron.unschedule(j.jobid)
       FROM cron.job j
      WHERE j.jobname = 'brain-listing-text-optimize-daily';
  END IF;
END
$rb$;

ALTER TABLE IF EXISTS public.brain_listing_text_champions
  DROP CONSTRAINT IF EXISTS brain_listing_text_champions_source_trial_fkey;
DROP TABLE IF EXISTS public.brain_listing_text_trials;
DROP TABLE IF EXISTS public.brain_listing_text_champions;

UPDATE public.brain_settings
   SET act_type_enabled = act_type_enabled - 'ebay_listing_text_auto',
       updated_at = now()
 WHERE id = 1
   AND act_type_enabled ? 'ebay_listing_text_auto';

UPDATE public.brain_settings
   SET daily_caps = daily_caps - 'ebay_listing_text_auto',
       updated_at = now()
 WHERE id = 1
   AND daily_caps ? 'ebay_listing_text_auto';
