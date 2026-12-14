-- Plan 49 (brain/49-listing-text-optimizer phase 5): nightly title and listing text optimizer cron.
--   brain-listing-text-optimize-daily   0 8,9 * * *   brain-ebay-pulse mode listing_text_optimize
-- 08:00 and 09:00 UTC cover 4:00 AM ET in both EST and EDT; the mode runs only when the Eastern hour
-- is 4 and returns skipped "not_eastern_run_hour" otherwise. Each run settles closed text experiments
-- (restore / champion / rest), then calls brain-safe-act listing_auto for at most 3 forward writes
-- (guards: kill switch, act_type_enabled.ebay_listing_text_auto, daily_caps.ebay_listing_text_auto,
-- usage gate, do-not-list fail closed, no site-only backorder, no variation group, 14-day churn).
-- Requires pg_cron + pg_net, migration 20270234_listing_text_optimizer.sql and the phase 6 deploys of
-- brain-safe-act and brain-ebay-pulse. Scheduled only in gated phase 7 (after the live smoke).
--
-- NOT RUN. Replace <SUPABASE_SERVICE_ROLE_KEY> and <CRON_SECRET> before running in the
-- SQL editor, OR use:
--   node scripts/supabase/schedule-listing-text-optimize-cron.mjs
-- Never paste the real values into this file or a chat.
-- Runbook: docs/ops/listing-text-optimizer.md

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT jobid FROM cron.job
    WHERE jobname = 'brain-listing-text-optimize-daily'
  LOOP
    PERFORM cron.unschedule(r.jobid);
  END LOOP;
END $$;

SELECT cron.schedule(
  'brain-listing-text-optimize-daily',
  '0 8,9 * * *',
  $$
  SELECT net.http_post(
    url := 'https://yxdzvzscufkvewecvagq.supabase.co/functions/v1/brain-ebay-pulse',
    headers := jsonb_build_object(
      'Authorization', 'Bearer <SUPABASE_SERVICE_ROLE_KEY>',
      'Content-Type', 'application/json',
      'x-cron-secret', '<CRON_SECRET>'
    ),
    body := '{"mode":"listing_text_optimize"}'::jsonb,
    timeout_milliseconds := 120000
  );
  $$
);

SELECT jobid, jobname, schedule, active
FROM cron.job
WHERE jobname = 'brain-listing-text-optimize-daily';
