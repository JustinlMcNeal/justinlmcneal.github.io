-- Plan 66 (brain/66-listing-diagnosis-agent phase 21): daily listing diagnosis + review crons.
--   brain-listing-diagnose-daily   15 7,8 * * *   brain-ebay-pulse mode listing_diagnose   (3:15 AM ET)
--   brain-listing-review-daily     40 7,8 * * *   brain-ebay-pulse mode listing_review     (3:40 AM ET)
-- Eastern hour guard, same pattern as the plan 49/51/54 optimizer crons: two UTC slots (07 and 08 UTC)
-- cover 3 AM ET in both EDT and EST. The listing_diagnose / listing_review modes have no hour guard in
-- code, so the guard lives in the cron command: net.http_post fires only when the Eastern hour is 3.
-- The other slot is a no-op (no HTTP call). Order: multi-buy evaluate 3:00 -> diagnose 3:15 ->
-- review 3:40 -> title 4:00 -> photos 4:30 -> price/ads 6:15.
-- Requires pg_cron + pg_net, migration 20270256_brain_listing_diagnosis.sql applied, and the
-- brain-ebay-pulse deploy carrying both modes. Scheduled only in gated phase 23 (owner go).
--
-- STATUS: APPLIED 2026-12-20 (phase 23; both jobs scheduled). To re-apply, replace <SUPABASE_SERVICE_ROLE_KEY> and <CRON_SECRET> only at apply time
-- (gated phase 23) via node scripts/supabase/brain-exec-sql.mjs. Never paste real values into this
-- file or a chat. Never supabase db push.
-- Rollback: SELECT cron.unschedule('brain-listing-review-daily');  (review only)
--           SELECT cron.unschedule('brain-listing-diagnose-daily'); (diagnosis; consumers then hold writes)
-- Runbook: docs/plans/brain/66-listing-diagnosis-agent/RUNBOOK.md, docs/ops/listing-diagnosis-agent.md

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

-- 3:15 AM ET: one brain_listing_diagnoses row per active eBay listing.
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT jobid FROM cron.job
    WHERE jobname = 'brain-listing-diagnose-daily'
  LOOP
    PERFORM cron.unschedule(r.jobid);
  END LOOP;
END $$;

SELECT cron.schedule(
  'brain-listing-diagnose-daily',
  '15 7,8 * * *',
  $$
  SELECT net.http_post(
    url := 'https://yxdzvzscufkvewecvagq.supabase.co/functions/v1/brain-ebay-pulse',
    headers := jsonb_build_object(
      'Authorization', 'Bearer <SUPABASE_SERVICE_ROLE_KEY>',
      'Content-Type', 'application/json',
      'x-cron-secret', '<CRON_SECRET>'
    ),
    body := '{"mode":"listing_diagnose"}'::jsonb,
    timeout_milliseconds := 120000
  )
  WHERE extract(hour FROM (now() AT TIME ZONE 'America/New_York')) = 3;
  $$
);

-- 3:40 AM ET: Smojo / KK Listings confirm, change, reorder, or skip (usage >= 70% or away -> skipped).
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT jobid FROM cron.job
    WHERE jobname = 'brain-listing-review-daily'
  LOOP
    PERFORM cron.unschedule(r.jobid);
  END LOOP;
END $$;

SELECT cron.schedule(
  'brain-listing-review-daily',
  '40 7,8 * * *',
  $$
  SELECT net.http_post(
    url := 'https://yxdzvzscufkvewecvagq.supabase.co/functions/v1/brain-ebay-pulse',
    headers := jsonb_build_object(
      'Authorization', 'Bearer <SUPABASE_SERVICE_ROLE_KEY>',
      'Content-Type', 'application/json',
      'x-cron-secret', '<CRON_SECRET>'
    ),
    body := '{"mode":"listing_review"}'::jsonb,
    timeout_milliseconds := 120000
  )
  WHERE extract(hour FROM (now() AT TIME ZONE 'America/New_York')) = 3;
  $$
);

SELECT jobid, jobname, schedule, active
FROM cron.job
WHERE jobname IN ('brain-listing-diagnose-daily', 'brain-listing-review-daily');
