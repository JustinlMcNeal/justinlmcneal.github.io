-- Plan 52 (brain/52-listing-create-after-receive): listing create after receive worker cron.
--   listing-create-after-receive-every-10m   */10 * * * *   brain-ebay-pulse mode listing_create_after_receive
-- The worker runs the self-healing scan, claims up to 5 queue rows and calls brain-safe-act
-- listing_create_auto for each (guards: kill switch, act_type_enabled.listing_create_auto,
-- daily_caps.listing_create_auto, away mode, go-live, do-not-list, backorder, IP list).
-- Requires pg_cron + pg_net, migration 20270237_listing_create_after_receive.sql and the
-- phase 6 deploys of brain-safe-act and brain-ebay-pulse.
-- Replace <SUPABASE_SERVICE_ROLE_KEY> and <CRON_SECRET> before running in the SQL editor, OR use:
--   node scripts/supabase/schedule-listing-create-after-receive-cron.mjs
-- Runbook: docs/ops/listing-create-after-receive.md

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT jobid FROM cron.job WHERE jobname = 'listing-create-after-receive-every-10m'
  LOOP
    PERFORM cron.unschedule(r.jobid);
  END LOOP;
END $$;

SELECT cron.schedule(
  'listing-create-after-receive-every-10m',
  '*/10 * * * *',
  $$
  SELECT net.http_post(
    url := 'https://yxdzvzscufkvewecvagq.supabase.co/functions/v1/brain-ebay-pulse',
    headers := jsonb_build_object(
      'Authorization', 'Bearer <SUPABASE_SERVICE_ROLE_KEY>',
      'Content-Type', 'application/json',
      'x-cron-secret', '<CRON_SECRET>'
    ),
    body := '{"mode": "listing_create_after_receive"}'::jsonb,
    timeout_milliseconds := 120000
  );
  $$
);

SELECT jobid, jobname, schedule, active
FROM cron.job
WHERE jobname = 'listing-create-after-receive-every-10m';
