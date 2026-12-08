-- KK Brain trust and seatbelts — phase 4 (docs/plans/brain/09-trust-and-seatbelts)
-- Daily pg_cron job: 8:00 AM America/New_York -> brain-ebay-pulse {"mode":"heartbeat"}
-- which checks (via public.brain_check_morning_pulse_health) that the 7 AM ET
-- brain-notifications-build-7am-et store build fired and returned HTTP 200, and raises one
-- linked health / action bell item if it missed or failed.
--
-- Usage class: LIGHT (single read-only health RPC + at most one decision + one bell row per day;
-- zero sensors, zero marketplace calls, zero email/push).
--
-- TEMPLATE ONLY. Never commit a real secret here. __CRON_SECRET__ is filled in at apply time
-- from CRON_SECRET in .env / .env.local by scripts/supabase/schedule-brain-heartbeat-cron.mjs
-- (same secret mechanism as schedule-brain-notifications-cron.mjs).
--
-- DST: pg_cron runs in UTC. The job fires at 12:00 and 13:00 UTC; the WHERE guard only lets the
-- call through when it is the 8 o'clock hour in America/New_York (12:00 UTC in EDT, 13:00 UTC
-- in EST), so exactly one call per day, all year (1h after the 7 AM build).
--
-- Gated drills (phase 11) do NOT use this cron; they invoke the heartbeat directly:
--   node scripts/supabase/invoke-brain-pulse.mjs --mode heartbeat [--dry-run]
--
-- Owner-run / Auto-run-gated only (phase 12): apply AFTER migration 20261222_brain_settings.sql
-- is applied and brain-ebay-pulse (with mode:"heartbeat") is deployed.
-- Re-running is safe: the job is unscheduled and recreated under the same name.
-- This file never touches the 7 AM job (brain-notifications-build-7am-et).

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'brain-pulse-heartbeat-8am-et') THEN
    PERFORM cron.unschedule('brain-pulse-heartbeat-8am-et');
  END IF;
END $$;

SELECT cron.schedule(
  'brain-pulse-heartbeat-8am-et',
  '0 12,13 * * *',
  $$SELECT net.http_post(
    url := 'https://yxdzvzscufkvewecvagq.supabase.co/functions/v1/brain-ebay-pulse',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', '__CRON_SECRET__'
    ),
    body := '{"mode":"heartbeat"}'::jsonb,
    timeout_milliseconds := 60000
  )
  WHERE extract(hour FROM (now() AT TIME ZONE 'America/New_York')) = 8$$
);

SELECT jobid, jobname, schedule, active
FROM cron.job
WHERE jobname = 'brain-pulse-heartbeat-8am-et';
