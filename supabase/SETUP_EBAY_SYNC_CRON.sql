-- Plan 47 (brain/47-ebay-order-finance-sync phase 5): ebay-sync-orders 2-hour reconcile (cron 96).
--   ebay-sync-orders-every-2h   0 */2 * * *   body {"days_back": 3}   timeout 120000
-- Full run; finance follows automatically (after_orders). The 5-minute poll lives in
-- SETUP_EBAY_ORDER_POLL_CRON.sql. NOT RUN here; scheduled only in gated phase 6.
-- Replace <SUPABASE_SERVICE_ROLE_KEY> only in the SQL editor; never commit the real value.
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT jobid FROM cron.job WHERE jobname = 'ebay-sync-orders-every-2h' LOOP
    PERFORM cron.unschedule(r.jobid);
  END LOOP;
END $$;

SELECT cron.schedule(
  'ebay-sync-orders-every-2h',
  '0 */2 * * *',
  $$SELECT net.http_post(
    url := 'https://yxdzvzscufkvewecvagq.supabase.co/functions/v1/ebay-sync-orders',
    headers := '{"Authorization": "Bearer <SUPABASE_SERVICE_ROLE_KEY>", "Content-Type": "application/json"}'::jsonb,
    body := '{"days_back": 3}'::jsonb,
    timeout_milliseconds := 120000
  )$$
);
