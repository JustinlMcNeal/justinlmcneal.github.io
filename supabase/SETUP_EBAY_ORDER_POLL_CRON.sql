-- Plan 47 (brain/47-ebay-order-finance-sync phase 4): eBay order fast poll cron.
--   ebay-sync-orders-poll-every-5m   2-57/5 * * * *   ebay-sync-orders, mode poll
-- Offset from the */2 plan 48 worker. Poll window: orders created or modified in the
-- last 6 hours; shares the "orders" lock with the 2-hour reconcile (cron 96), so they
-- never overlap (a held lock returns 409 sync_in_progress).
-- Requires pg_cron + pg_net, migration 20270232_ebay_order_finance_sync.sql and the
-- phase 4 ebay-sync-orders deploy. Scheduled only in gated phase 6.
--
-- NOT RUN. Replace <SUPABASE_SERVICE_ROLE_KEY> and <CRON_SECRET> before running in the
-- SQL editor, OR use:
--   node scripts/supabase/schedule-ebay-order-poll-cron.mjs
-- Never paste the real values into this file or a chat.

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT jobid FROM cron.job
    WHERE jobname = 'ebay-sync-orders-poll-every-5m'
  LOOP
    PERFORM cron.unschedule(r.jobid);
  END LOOP;
END $$;

SELECT cron.schedule(
  'ebay-sync-orders-poll-every-5m',
  '2-57/5 * * * *',
  $$
  SELECT net.http_post(
    url := 'https://yxdzvzscufkvewecvagq.supabase.co/functions/v1/ebay-sync-orders',
    headers := jsonb_build_object(
      'Authorization', 'Bearer <SUPABASE_SERVICE_ROLE_KEY>',
      'Content-Type', 'application/json',
      'x-cron-secret', '<CRON_SECRET>'
    ),
    body := '{"mode":"poll","trigger":"poll"}'::jsonb,
    timeout_milliseconds := 120000
  );
  $$
);

SELECT jobid, jobname, schedule, active
FROM cron.job
WHERE jobname = 'ebay-sync-orders-poll-every-5m';
