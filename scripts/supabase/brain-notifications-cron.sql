-- KK Brain notifications — phase 4 (docs/plans/brain/03-notifications)
-- Daily pg_cron job: 7:00 AM America/New_York -> brain-ebay-pulse {"mode":"store"}
-- which upserts today's actionable Pulse items into public.brain_notifications (admin bell).
--
-- TEMPLATE ONLY. Never commit a real secret here. __CRON_SECRET__ is filled in at apply time
-- from CRON_SECRET in .env / .env.local by scripts/supabase/schedule-brain-notifications-cron.mjs
-- (same secret mechanism as restore-pg-cron-jobs.mjs / schedule-sale-channel-sync-cron.mjs).
--
-- DST: pg_cron runs in UTC. The job fires at 11:00 and 12:00 UTC; the WHERE guard only lets the
-- call through when it is the 7 o'clock hour in America/New_York (11:00 UTC in EDT, 12:00 UTC
-- in EST), so exactly one call per day, all year.
--
-- Owner-run / Auto-run only: apply AFTER brain-ebay-pulse (with mode:"store") is deployed.
-- Re-running is safe: the job is unscheduled and recreated under the same name, and the
-- function's upsert is ON CONFLICT (dedupe_key) DO NOTHING.

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'brain-notifications-build-7am-et') THEN
    PERFORM cron.unschedule('brain-notifications-build-7am-et');
  END IF;
END $$;

SELECT cron.schedule(
  'brain-notifications-build-7am-et',
  '0 11,12 * * *',
  $$SELECT net.http_post(
    url := 'https://yxdzvzscufkvewecvagq.supabase.co/functions/v1/brain-ebay-pulse',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', '__CRON_SECRET__'
    ),
    body := '{"mode":"store"}'::jsonb,
    timeout_milliseconds := 60000
  )
  WHERE extract(hour FROM (now() AT TIME ZONE 'America/New_York')) = 7$$
);

SELECT jobid, jobname, schedule, active
FROM cron.job
WHERE jobname = 'brain-notifications-build-7am-et';
