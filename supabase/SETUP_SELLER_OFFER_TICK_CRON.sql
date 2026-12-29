-- Plan 42 (brain/42-seller-initiated-offers phase 3): seller-initiated offers to interested buyers (watchers) tick.
--   brain-seller-offer-tick   */15 * * * *   brain-ebay-pulse mode seller_offer_tick
-- Every 15 minutes (Justin 2026-12-28: send as soon as a listing becomes eligible). Each run is one
-- find_eligible_items call plus sends only for newly eligible listings; the 4-day per-listing frequency,
-- open-offer and same-day key checks stop repeat offers. Offers last 4 days (eBay EBAY_US rule since v1.1.2).
-- Each run calls brain-safe-act seller_offer_auto: kill switch acts_enabled, act_type_enabled.ebay_seller_offer
-- (missing = off), seller_offer_auto (false => draft Confirm bells instead of sends), daily cap
-- daily_caps.ebay_seller_offer (default 5, max 10), find_eligible_items, do-not-list fail closed, no site-only
-- backorder, frozen coin listings, open experiments, 4-day frequency, plan 54 hard floor. Failures => one
-- health bell per Eastern day (seller-offer-fail:<eastern_date>).
-- Requires pg_cron + pg_net, migration 20270227_seller_initiated_offers.sql and the phase 5 deploys of
-- brain-safe-act and brain-ebay-pulse. Scheduled only in gated phase 5 (after the live smoke).
--
-- NOT RUN. Replace <SUPABASE_SERVICE_ROLE_KEY> and <CRON_SECRET> before running in the
-- SQL editor, OR use:
--   node scripts/supabase/schedule-seller-offer-tick-cron.mjs
-- Never paste the real values into this file or a chat.
-- Runbook: docs/ops/seller-initiated-offers.md

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT jobid FROM cron.job
    WHERE jobname = 'brain-seller-offer-tick'
  LOOP
    PERFORM cron.unschedule(r.jobid);
  END LOOP;
END $$;

SELECT cron.schedule(
  'brain-seller-offer-tick',
  '*/15 * * * *',
  $$
  SELECT net.http_post(
    url := 'https://yxdzvzscufkvewecvagq.supabase.co/functions/v1/brain-ebay-pulse',
    headers := jsonb_build_object(
      'Authorization', 'Bearer <SUPABASE_SERVICE_ROLE_KEY>',
      'Content-Type', 'application/json',
      'x-cron-secret', '<CRON_SECRET>'
    ),
    body := '{"mode":"seller_offer_tick"}'::jsonb,
    timeout_milliseconds := 60000
  );
  $$
);

SELECT jobid, jobname, schedule, active
FROM cron.job
WHERE jobname = 'brain-seller-offer-tick';
