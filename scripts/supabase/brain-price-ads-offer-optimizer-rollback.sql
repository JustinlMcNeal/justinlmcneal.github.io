-- ================================================================
-- KK Brain price, ads, and Best Offer optimizer - rollback
-- (brain/54-price-ads-offer-optimizer phase 2)
-- Undoes supabase/migrations/20270239_price_ads_offer_optimizer.sql:
--   unschedules the plan 54 cron (if scheduled), drops the champions, trials
--   and config tables, and removes the five act_type_enabled auto flags and
--   the five plan 54 daily_caps keys. Live eBay prices, ad rates, Best Offer
--   terms and site prices are NOT restored by this script; restore any live
--   trial value first (trials before_value) if needed.
-- The manual ebay_price_act flag and cap, other flags and caps, and
-- brain_experiments rows stay.
-- Redeploy brain-safe-act and brain-ebay-pulse without the plan 54 modes
-- first, since they read these tables.
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-price-ads-offer-optimizer-rollback.sql
-- ================================================================

DO $rb$
BEGIN
  IF to_regclass('cron.job') IS NOT NULL THEN
    PERFORM cron.unschedule(j.jobid)
       FROM cron.job j
      WHERE j.jobname = 'brain-price-offer-optimize-daily';
  END IF;
END
$rb$;

ALTER TABLE IF EXISTS public.brain_price_offer_champions
  DROP CONSTRAINT IF EXISTS brain_price_offer_champions_source_trial_fkey;
DROP TABLE IF EXISTS public.brain_price_offer_trials;
DROP TABLE IF EXISTS public.brain_price_offer_champions;
DROP TABLE IF EXISTS public.brain_price_offer_config;

UPDATE public.brain_settings
   SET act_type_enabled = act_type_enabled
         - 'ebay_price_optimize_auto' - 'ebay_ads_optimize_auto' - 'ebay_best_offer_optimize_auto'
         - 'site_price_optimize_auto' - 'amazon_price_optimize_auto',
       updated_at = now()
 WHERE id = 1
   AND act_type_enabled ?| ARRAY['ebay_price_optimize_auto', 'ebay_ads_optimize_auto', 'ebay_best_offer_optimize_auto',
                                 'site_price_optimize_auto', 'amazon_price_optimize_auto'];

UPDATE public.brain_settings
   SET daily_caps = daily_caps
         - 'ebay_price_optimize_auto' - 'ebay_ads_optimize_auto' - 'ebay_best_offer_optimize_auto'
         - 'site_price_optimize_auto' - 'price_offer_optimize_nightly',
       updated_at = now()
 WHERE id = 1
   AND daily_caps ?| ARRAY['ebay_price_optimize_auto', 'ebay_ads_optimize_auto', 'ebay_best_offer_optimize_auto',
                           'site_price_optimize_auto', 'price_offer_optimize_nightly'];
