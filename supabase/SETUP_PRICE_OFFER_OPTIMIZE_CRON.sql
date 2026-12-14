-- Plan 54 (brain/54-price-ads-offer-optimizer phase 5): daily price, ad rate, Best Offer and site price optimizer cron.
--   brain-price-offer-optimize-daily   15 10,11 * * *   brain-ebay-pulse mode price_offer_optimize
-- 10:15 and 11:15 UTC cover 6:15 AM ET in both EST and EDT; the mode runs only when the Eastern hour
-- is 6 and returns skipped "not_eastern_run_hour" otherwise. Runs after plan 49 (4 AM ET) and the
-- experiment evaluation (cron 111). Each run settles closed price / ads / Best Offer experiments and judges
-- site trials (restore / champion / rest), then calls brain-safe-act price_auto_apply for at most 3 forward
-- writes (guards: kill switch, act_type_enabled.<lever>_optimize_auto, per-lever daily caps, nightly cap 3,
-- away mode skips price / ads / site price, do-not-list fail closed, no site-only backorder, protected coin
-- promos and ads, open experiments incl. plan 49 title tests, 14-day lever churn, hard profit floor).
-- Requires pg_cron + pg_net, migration 20270239_price_ads_offer_optimizer.sql and the phase 6 deploys of
-- brain-safe-act and brain-ebay-pulse. Scheduled only in gated phase 7 (after the live smoke).
--
-- NOT RUN. Replace <SUPABASE_SERVICE_ROLE_KEY> and <CRON_SECRET> before running in the
-- SQL editor, OR use:
--   node scripts/supabase/schedule-price-offer-optimize-cron.mjs
-- Never paste the real values into this file or a chat.
-- Runbook: docs/ops/price-ads-offer-optimizer.md

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT jobid FROM cron.job
    WHERE jobname = 'brain-price-offer-optimize-daily'
  LOOP
    PERFORM cron.unschedule(r.jobid);
  END LOOP;
END $$;

SELECT cron.schedule(
  'brain-price-offer-optimize-daily',
  '15 10,11 * * *',
  $$
  SELECT net.http_post(
    url := 'https://yxdzvzscufkvewecvagq.supabase.co/functions/v1/brain-ebay-pulse',
    headers := jsonb_build_object(
      'Authorization', 'Bearer <SUPABASE_SERVICE_ROLE_KEY>',
      'Content-Type', 'application/json',
      'x-cron-secret', '<CRON_SECRET>'
    ),
    body := '{"mode":"price_offer_optimize"}'::jsonb,
    timeout_milliseconds := 300000
  );
  $$
);

SELECT jobid, jobname, schedule, active
FROM cron.job
WHERE jobname = 'brain-price-offer-optimize-daily';
