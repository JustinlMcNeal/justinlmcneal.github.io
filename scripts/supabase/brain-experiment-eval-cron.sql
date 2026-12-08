-- KK Brain learning loop — phase 4 (docs/plans/brain/07-learning-loop)
-- Job class: **light** (runs past ~70% weekly usage; quiet nights write zero rows — USAGE.md).
-- Daily pg_cron job: 3:00 AM America/New_York -> brain-ebay-pulse {"mode":"evaluate","auto_revert":false}
-- which closes due / early-harm brain_experiments rows (keep / revert / inconclusive) and sweeps
-- >14d stale proposals. 1h after SKU scores (2 AM ET), 4h before the 7 AM ET Pulse.
--
-- TEMPLATE ONLY. Never commit a real secret here. __CRON_SECRET__ is filled in at apply time
-- from CRON_SECRET in .env / .env.local by scripts/supabase/schedule-brain-experiment-eval-cron.mjs.
--
-- DST: pg_cron runs in UTC. The job fires at 07:00 and 08:00 UTC; the WHERE guard only lets the
-- call through when it is the 3 o'clock hour in America/New_York (07:00 UTC in EDT, 08:00 UTC
-- in EST), so exactly one call per day, all year.
--
-- timeout_milliseconds := 60000 so pg_net's 5s default never false-times-out an edge cold start.
-- auto_revert stays false (autoRevertAllowed fails closed until plan 09 brain_settings exists).
--
-- Gated Phase 12 only: apply AFTER brain-ebay-pulse (mode:"evaluate") is deployed (Phase 10)
-- and the live dry-run + is_test smoke passes (Phase 11). Re-running is safe: the job is
-- unscheduled and recreated under the same name.

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'brain-experiment-eval-daily') THEN
    PERFORM cron.unschedule('brain-experiment-eval-daily');
  END IF;
END $$;

SELECT cron.schedule(
  'brain-experiment-eval-daily',
  '0 7,8 * * *',
  $$SELECT net.http_post(
    url := 'https://yxdzvzscufkvewecvagq.supabase.co/functions/v1/brain-ebay-pulse',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', '__CRON_SECRET__'
    ),
    body := '{"mode":"evaluate","auto_revert":false}'::jsonb,
    timeout_milliseconds := 60000
  )
  WHERE extract(hour FROM (now() AT TIME ZONE 'America/New_York')) = 3$$
);

SELECT jobid, jobname, schedule, active
FROM cron.job
WHERE jobname = 'brain-experiment-eval-daily';
