-- KK Brain eBay visibility triage — phase 5 (docs/plans/brain/61-ebay-visibility-triage)
-- Nightly pg_cron job: 02:15 AM America/New_York -> brain-ebay-pulse {"mode":"visibility","probe":true}
-- Read-only rank probe through the official eBay Browse API (one call per listing per day, daily cap
-- inside the function) plus propose-only visibility_fix decision rows. No listing write, no bell.
-- Runs after brain-traffic-import-nightly (01:30 ET) so it scores fresh traffic.
--
-- Job class: LIGHT (USAGE.md).
--
-- TEMPLATE ONLY. Never commit a real secret here. __CRON_SECRET__ is filled in at apply time
-- from CRON_SECRET in .env / .env.local by scripts/supabase/schedule-brain-visibility-probe-cron.mjs.
--
-- DST: pg_cron runs in UTC. The job fires at 06:15 and 07:15 UTC; the WHERE guard only lets the
-- call through in the 2 o'clock hour in America/New_York, so exactly one call per day, all year.
-- Re-running is safe: the job is unscheduled and recreated under the same name.

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'brain-visibility-probe-nightly') THEN
    PERFORM cron.unschedule('brain-visibility-probe-nightly');
  END IF;
END $$;

SELECT cron.schedule(
  'brain-visibility-probe-nightly',
  '15 6,7 * * *',
  $$SELECT net.http_post(
    url := 'https://yxdzvzscufkvewecvagq.supabase.co/functions/v1/brain-ebay-pulse',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', '__CRON_SECRET__'
    ),
    body := '{"mode":"visibility","probe":true}'::jsonb,
    timeout_milliseconds := 60000
  )
  WHERE extract(hour FROM (now() AT TIME ZONE 'America/New_York')) = 2$$
) AS jobid;
