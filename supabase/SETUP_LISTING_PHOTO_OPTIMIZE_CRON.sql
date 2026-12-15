-- Plan 51 (brain/51-listing-photo-optimizer phase 4): nightly listing photo optimizer cron.
--   brain-listing-photo-optimize-daily   30 8,9 * * *   brain-ebay-pulse mode listing_photo_optimize
-- 08:30 and 09:30 UTC cover 4:30 AM ET in both EST and EDT; the mode runs only when the Eastern hour
-- is 4 and returns skipped "not_eastern_run_hour" otherwise. Each run settles closed image experiments
-- (champion / rest / restore), then picks at most 3 eligible listings and calls brain-safe-act image_auto
-- for ONE reorder, crop or brighten of the listing's own real photo each (WebP; never generated).
-- Guards: kill switch, act_type_enabled.image_optimize_ebay, daily_caps.image_auto, do-not-list fail
-- closed, no backorder / hack-order, no variation group, never the frozen coins KK-0067 / KK-0069 /
-- KK-0067-0069B. Requires pg_cron + pg_net, migration 20270236_listing_photo_optimizer.sql and the
-- phase 5 deploys of brain-safe-act and brain-ebay-pulse. Scheduled only in gated phase 5.
--
-- NOT RUN. Replace <SUPABASE_SERVICE_ROLE_KEY> and <CRON_SECRET> before running in the
-- SQL editor, OR use:
--   node scripts/supabase/schedule-listing-photo-optimize-cron.mjs
-- Never paste the real values into this file or a chat.
-- Runbook: docs/ops/listing-photo-optimizer.md

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT jobid FROM cron.job
    WHERE jobname = 'brain-listing-photo-optimize-daily'
  LOOP
    PERFORM cron.unschedule(r.jobid);
  END LOOP;
END $$;

SELECT cron.schedule(
  'brain-listing-photo-optimize-daily',
  '30 8,9 * * *',
  $$
  SELECT net.http_post(
    url := 'https://yxdzvzscufkvewecvagq.supabase.co/functions/v1/brain-ebay-pulse',
    headers := jsonb_build_object(
      'Authorization', 'Bearer <SUPABASE_SERVICE_ROLE_KEY>',
      'Content-Type', 'application/json',
      'x-cron-secret', '<CRON_SECRET>'
    ),
    body := '{"mode":"listing_photo_optimize"}'::jsonb,
    timeout_milliseconds := 120000
  );
  $$
);

SELECT jobid, jobname, schedule, active
FROM cron.job
WHERE jobname = 'brain-listing-photo-optimize-daily';
