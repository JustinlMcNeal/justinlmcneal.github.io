-- Plan 48 (brain/48-sale-channel-qty-sync): sale channel qty sync crons.
--   1. process-sale-channel-sync-queue-every-2m   */2 * * * *   worker (Edge function)
--   2. sale-channel-sync-drift-every-15m          */15 * * * *  drift scan (SQL function)
-- The old process-sale-channel-sync-queue-every-10m job is unscheduled.
-- Requires pg_cron + pg_net and migration 20270233_sale_channel_qty_sync.sql.
-- Replace <SUPABASE_SERVICE_ROLE_KEY> and <CRON_SECRET> before running in the
-- SQL editor, OR use:
--   node scripts/supabase/schedule-sale-channel-sync-cron.mjs
--
-- Live pushes also require edge secrets:
--   SALE_CHANNEL_SYNC_ENABLED=true
--   EBAY_ENABLE_LIVE_QUANTITY_PATCH=true (for eBay targets)
--   AMAZON_ENABLE_LIVE_PATCH=true (for Amazon targets; off until Amazon returns)
-- Runbook: docs/ops/sale-channel-qty-sync.md

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT jobid FROM cron.job
    WHERE jobname IN (
      'process-sale-channel-sync-queue-every-10m',
      'process-sale-channel-sync-queue-every-2m',
      'sale-channel-sync-drift-every-15m'
    )
  LOOP
    PERFORM cron.unschedule(r.jobid);
  END LOOP;
END $$;

SELECT cron.schedule(
  'process-sale-channel-sync-queue-every-2m',
  '*/2 * * * *',
  $$
  SELECT net.http_post(
    url := 'https://yxdzvzscufkvewecvagq.supabase.co/functions/v1/process-sale-channel-sync-queue',
    headers := jsonb_build_object(
      'Authorization', 'Bearer <SUPABASE_SERVICE_ROLE_KEY>',
      'Content-Type', 'application/json',
      'x-cron-secret', '<CRON_SECRET>'
    ),
    body := '{"limit": 25, "preview": false, "workerId": "pg_cron_sale_sync"}'::jsonb,
    timeout_milliseconds := 120000
  );
  $$
);

SELECT cron.schedule(
  'sale-channel-sync-drift-every-15m',
  '*/15 * * * *',
  $$SELECT public.enqueue_sale_sync_drift_jobs(50)$$
);

SELECT jobid, jobname, schedule, active
FROM cron.job
WHERE jobname IN (
  'process-sale-channel-sync-queue-every-2m',
  'sale-channel-sync-drift-every-15m',
  'process-sale-channel-sync-queue-every-10m'
)
ORDER BY jobname;
