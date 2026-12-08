-- KK Brain SKU score — phase 4 (docs/plans/brain/06-sku-score)
-- Nightly pg_cron job: 02:00 AM America/New_York -> brain-ebay-pulse {"mode":"score"}
-- which recomputes public.brain_sku_scores (+ brain_sku_score_history) 5h before the 7 AM Pulse.
--
-- Job class: LIGHT (USAGE.md) — keeps running past the ~70% weekly usage pool.
--
-- TEMPLATE ONLY. Never commit a real secret here. __CRON_SECRET__ is filled in at apply time
-- from CRON_SECRET in .env / .env.local by scripts/supabase/schedule-brain-sku-score-cron.mjs
-- (same secret mechanism as schedule-brain-notifications-cron.mjs).
--
-- DST: pg_cron runs in UTC. The job fires at 06:00 and 07:00 UTC; the WHERE guard only lets the
-- call through when it is the 2 o'clock hour in America/New_York (06:00 UTC in EDT, 07:00 UTC
-- in EST), so exactly one call per day, all year.
--
-- timeout_milliseconds := 60000 so pg_net's 5s default never false-times-out an Edge cold start.
--
-- Owner-run / Auto-run gated Phase 13 only: apply AFTER brain-ebay-pulse (with mode:"score") is
-- deployed and Phase 12 live idempotency proof is recorded in EVIDENCE.md.
-- Re-running is safe: the job is unscheduled and recreated under the same name, and the
-- function upserts per (sku, platform) / (sku, platform, score_date).

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'brain-sku-score-nightly') THEN
    PERFORM cron.unschedule('brain-sku-score-nightly');
  END IF;
END $$;

SELECT cron.schedule(
  'brain-sku-score-nightly',
  '0 6,7 * * *',
  $$SELECT net.http_post(
    url := 'https://yxdzvzscufkvewecvagq.supabase.co/functions/v1/brain-ebay-pulse',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', '__CRON_SECRET__'
    ),
    body := '{"mode":"score"}'::jsonb,
    timeout_milliseconds := 60000
  )
  WHERE extract(hour FROM (now() AT TIME ZONE 'America/New_York')) = 2$$
);

SELECT jobid, jobname, schedule, active
FROM cron.job
WHERE jobname = 'brain-sku-score-nightly';
