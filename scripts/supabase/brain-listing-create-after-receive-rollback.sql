-- ================================================================
-- KK Brain listing create after receive - rollback
-- (brain/52-listing-create-after-receive phase 2)
-- Undoes supabase/migrations/20270237_listing_create_after_receive.sql:
--   unschedules the plan 52 cron (if scheduled), drops the receive trigger,
--   the scan and claim functions, the health view and the queue table, and
--   removes act_type_enabled.listing_create_auto and daily_caps.listing_create_auto.
-- Listings already published stay on eBay (qty sync keeps them); plan 28's
-- manual listing_create flag and cap are untouched. Redeploy brain-safe-act
-- and brain-ebay-pulse without the plan 52 modes first, since they read the queue.
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-listing-create-after-receive-rollback.sql
-- ================================================================

DO $rb$
BEGIN
  IF to_regclass('cron.job') IS NOT NULL THEN
    PERFORM cron.unschedule(j.jobid)
       FROM cron.job j
      WHERE j.jobname = 'listing-create-after-receive-every-10m';
  END IF;
END
$rb$;

DROP TRIGGER IF EXISTS trg_parcel_imports_listing_create_queue ON public.parcel_imports;
DROP FUNCTION IF EXISTS public.trg_parcel_imports_listing_create_queue();
DROP VIEW IF EXISTS public.v_listing_create_after_receive_health;
DROP FUNCTION IF EXISTS public.claim_listing_create_queue(integer, text);
DROP FUNCTION IF EXISTS public.enqueue_listing_create_ready(integer);
DROP TABLE IF EXISTS public.brain_listing_create_queue;
DROP TABLE IF EXISTS public.brain_listing_create_config;
DROP FUNCTION IF EXISTS public.trg_brain_listing_create_config_guard();

UPDATE public.brain_settings
   SET act_type_enabled = act_type_enabled - 'listing_create_auto',
       updated_at = now()
 WHERE id = 1
   AND act_type_enabled ? 'listing_create_auto';

UPDATE public.brain_settings
   SET daily_caps = daily_caps - 'listing_create_auto',
       updated_at = now()
 WHERE id = 1
   AND daily_caps ? 'listing_create_auto';
