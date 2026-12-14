-- Plan 31 (brain/31-parcel-automation phase 4): daily parcel inbound scan cron.
--   brain-parcel-inbound-daily   30 11,12 * * *   brain-ebay-pulse mode parcel_inbound
-- 11:30 and 12:30 UTC cover 7:30 AM ET in both EST and EDT; a cron run proceeds only when the Eastern hour
-- is 7 and returns skipped "not_eastern_run_hour" otherwise. The run reads brain_parcel_tracking and
-- v_brain_parcel_receive_gap, writes parcel_late bells (one per parcel per Eastern day) and, on a failed
-- scan, one health decision per Eastern day (dedupe parcel-inbound-fail:<date>). It never writes
-- parcel_not_received (plan 30), never receives stock, never changes stock / channel qty, never orders.
-- Requires pg_cron + pg_net, migrations 20270218 + 20270218b and the phase 5 deploy of brain-ebay-pulse.
-- Scheduled only in gated phase 5 (after apply, deploy and the dry run).
--
-- NOT RUN. Replace <SUPABASE_SERVICE_ROLE_KEY> and <CRON_SECRET> before running in the
-- SQL editor, OR use:
--   node scripts/supabase/schedule-parcel-inbound-cron.mjs
-- Never paste the real values into this file or a chat.
-- Runbook: docs/plans/brain/31-parcel-automation/RUNBOOK.md

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT jobid FROM cron.job
    WHERE jobname = 'brain-parcel-inbound-daily'
  LOOP
    PERFORM cron.unschedule(r.jobid);
  END LOOP;
END $$;

SELECT cron.schedule(
  'brain-parcel-inbound-daily',
  '30 11,12 * * *',
  $$
  SELECT net.http_post(
    url := 'https://yxdzvzscufkvewecvagq.supabase.co/functions/v1/brain-ebay-pulse',
    headers := jsonb_build_object(
      'Authorization', 'Bearer <SUPABASE_SERVICE_ROLE_KEY>',
      'Content-Type', 'application/json',
      'x-cron-secret', '<CRON_SECRET>'
    ),
    body := '{"mode":"parcel_inbound"}'::jsonb,
    timeout_milliseconds := 60000
  );
  $$
);

SELECT jobid, jobname, schedule, active
FROM cron.job
WHERE jobname = 'brain-parcel-inbound-daily';