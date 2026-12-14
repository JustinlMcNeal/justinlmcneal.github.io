-- Plan 47 (brain/47-ebay-order-finance-sync phase 5): ebay-sync-finances daily catch-up (cron 97).
--   ebay-sync-finances-daily   20 6 * * *   body {"days_back":90,"trigger":"catchup"}   timeout 120000
-- Moved from 0 6 * * * so it never starts in the same minute as the 2-hour order cron (96).
-- Finance also runs after every successful order sync (trigger after_orders, days_back 30).
-- NOT RUN here. Scheduled only in gated phase 6. Replace <SUPABASE_ANON_KEY> and <CRON_SECRET> only in the
-- SQL editor; never paste real values into this file or a chat. Auth uses the x-cron-secret header (plan 47 lesson: the service key went stale).
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT jobid FROM cron.job WHERE jobname = 'ebay-sync-finances-daily' LOOP
    PERFORM cron.unschedule(r.jobid);
  END LOOP;
END $$;

SELECT cron.schedule(
  'ebay-sync-finances-daily',
  '20 6 * * *',
  $$
  SELECT net.http_post(
    url := 'https://yxdzvzscufkvewecvagq.supabase.co/functions/v1/ebay-sync-finances',
    headers := '{"Authorization":"Bearer <SUPABASE_ANON_KEY>","Content-Type":"application/json","x-cron-secret":"<CRON_SECRET>"}'::jsonb,
    body := '{"days_back":90,"trigger":"catchup"}'::jsonb,
    timeout_milliseconds := 120000
  );
  $$
);
