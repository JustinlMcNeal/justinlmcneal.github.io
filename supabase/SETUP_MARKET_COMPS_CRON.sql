-- Plan 71 (brain/71-ebay-market-comps phase 5): daily eBay market comps collector cron.
--   brain-market-comps-daily   35 6,7 * * *   brain-ebay-pulse mode market_comps   (2:35 AM ET)
-- Eastern hour guard, same pattern as SETUP_LISTING_DIAGNOSIS_CRON.sql: two UTC slots (06 and 07 UTC)
-- cover 2 AM ET in both EDT and EST. The market_comps mode has no hour guard in code, so the guard
-- lives in the cron command: net.http_post fires only when the Eastern hour is 2. The other slot is
-- a no-op (no HTTP call). Order: visibility 2:15 -> market_comps 2:35 -> experiment eval 3:00 ->
-- listing_diagnose 3:15 -> listing_review 3:40.
-- Requires pg_cron + pg_net, migration 20270259_brain_market_comps_v2.sql applied, and the
-- brain-ebay-pulse deploy carrying mode "market_comps".
--
-- STATUS: NOT APPLIED (schedule only in gated phase 7 after owner go and brain-ebay-pulse deploy).
-- At apply time, replace <SUPABASE_SERVICE_ROLE_KEY> and <CRON_SECRET> only when running via
--   node scripts/supabase/brain-exec-sql.mjs --file ...
-- Never paste real values into this file or a chat. Never supabase db push.
-- Rollback: SELECT cron.unschedule('brain-market-comps-daily');

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

-- 2:35 AM ET: collect official Browse API active comps + capped sold-comps cache.
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT jobid FROM cron.job
    WHERE jobname = 'brain-market-comps-daily'
  LOOP
    PERFORM cron.unschedule(r.jobid);
  END LOOP;
END $$;

SELECT cron.schedule(
  'brain-market-comps-daily',
  '35 6,7 * * *',
  $$
  SELECT net.http_post(
    url := 'https://yxdzvzscufkvewecvagq.supabase.co/functions/v1/brain-ebay-pulse',
    headers := jsonb_build_object(
      'Authorization', 'Bearer <SUPABASE_SERVICE_ROLE_KEY>',
      'Content-Type', 'application/json',
      'x-cron-secret', '<CRON_SECRET>'
    ),
    body := '{"mode":"market_comps"}'::jsonb,
    timeout_milliseconds := 120000
  )
  WHERE extract(hour FROM (now() AT TIME ZONE 'America/New_York')) = 2;
  $$
);

SELECT jobid, jobname, schedule, active
FROM cron.job
WHERE jobname = 'brain-market-comps-daily';
