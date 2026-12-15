-- KK Brain traffic and impressions — phase 9 (docs/plans/brain/44-traffic-impressions)
-- Nightly pg_cron job: 01:30 AM America/New_York -> brain-ebay-pulse {"mode":"traffic_import"}
-- which reads eBay Analytics traffic (yesterday + day before), upserts brain_ebay_listing_traffic,
-- writes brain_traffic_import_status, and prunes site page-view events older than 90 days.
--
-- Job class: LIGHT (USAGE.md).
--
-- TEMPLATE ONLY. Never commit a real secret here. __CRON_SECRET__ is filled in at apply time
-- from CRON_SECRET in .env / .env.local by scripts/supabase/schedule-brain-traffic-import-cron.mjs.
--
-- DST: pg_cron runs in UTC. The job fires at 05:30 and 06:30 UTC; the WHERE guard only lets the
-- call through when it is the 1 o'clock hour in America/New_York (05:30 UTC in EDT, 06:30 UTC
-- in EST), so exactly one call per day, all year.
--
-- timeout_milliseconds := 60000 so pg_net's 5s default never false-times-out an Edge cold start.
--
-- Owner-run gated Phase 17 only: apply AFTER the first successful import proof (phase 14) and the
-- score proof (phase 16) are recorded in EVIDENCE.md.
-- Re-running is safe: the job is unscheduled and recreated under the same name.

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'brain-traffic-import-nightly') THEN
    PERFORM cron.unschedule('brain-traffic-import-nightly');
  END IF;
END $$;

SELECT cron.schedule(
  'brain-traffic-import-nightly',
  '30 5,6 * * *',
  $$SELECT net.http_post(
    url := 'https://yxdzvzscufkvewecvagq.supabase.co/functions/v1/brain-ebay-pulse',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', '__CRON_SECRET__'
    ),
    body := '{"mode":"traffic_import"}'::jsonb,
    timeout_milliseconds := 60000
  )
  WHERE extract(hour FROM (now() AT TIME ZONE 'America/New_York')) = 1$$
);

SELECT jobid, jobname, schedule, active
FROM cron.job
WHERE jobname = 'brain-traffic-import-nightly';
