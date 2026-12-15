-- Plan 53 (brain/53-bundle-listing-create): nightly bundle listing create cron.
--   brain-bundle-listing-create-daily   30 9,10 * * *   brain-ebay-pulse mode bundle_listing_create
-- Fires at 09:30 and 10:30 UTC; the pulse runs only the one that is 5 AM ET (5:30 AM ET, DST-safe).
-- The pulse calls brain-safe-act bundle_create_auto (guards: kill switch, act_type_enabled.bundle_listing_auto,
-- daily_caps.bundle_listing_auto, at most 2 packs a night, away mode, do-not-list on pack and every member,
-- backorder / hack-order, frozen coins, locked packs, licensed / VeRO terms, real photos, summed plan 54 floor).
-- Requires pg_cron + pg_net, migration 20270238_bundle_listing_create.sql and the phase 5 deploys of
-- brain-safe-act and brain-ebay-pulse. Schedule only in phase 5 (after the smoke).
-- Replace <SUPABASE_SERVICE_ROLE_KEY> and <CRON_SECRET> before running in the SQL editor, OR use:
--   node scripts/supabase/schedule-bundle-listing-create-cron.mjs
-- Runbook: docs/ops/bundle-listing-create.md

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT jobid FROM cron.job WHERE jobname = 'brain-bundle-listing-create-daily'
  LOOP
    PERFORM cron.unschedule(r.jobid);
  END LOOP;
END $$;

SELECT cron.schedule(
  'brain-bundle-listing-create-daily',
  '30 9,10 * * *',
  $$
  SELECT net.http_post(
    url := 'https://yxdzvzscufkvewecvagq.supabase.co/functions/v1/brain-ebay-pulse',
    headers := jsonb_build_object(
      'Authorization', 'Bearer <SUPABASE_SERVICE_ROLE_KEY>',
      'Content-Type', 'application/json',
      'x-cron-secret', '<CRON_SECRET>'
    ),
    body := '{"mode": "bundle_listing_create"}'::jsonb,
    timeout_milliseconds := 120000
  );
  $$
);

SELECT jobid, jobname, schedule, active
FROM cron.job
WHERE jobname = 'brain-bundle-listing-create-daily';
