-- SMO-122: schedule the automated item_specifics writer.
--   brain-item-specifics-auto-daily   30 7,8 * * *   brain-safe-act {"mode":"item_specifics_auto","include_visibility_first":true}
--   = 3:30 AM ET, after brain-listing-diagnose-daily (3:15 AM ET) and before brain-listing-review-daily (3:40 AM ET).
-- Same pattern as supabase/SETUP_LISTING_DIAGNOSIS_CRON.sql: two UTC slots (07 and 08) cover 3 AM ET in EDT and EST,
-- and the Eastern-hour guard in the command makes the other slot a no-op.
-- Credentials: the existing brain-* crons carry the service key + cron secret inline in cron.job. To keep secrets out
-- of git, this migration copies the header block at apply time from brain-listing-diagnose-daily (same headers).
-- Idempotent: unschedules any existing brain-item-specifics-auto-daily first.
-- Apply: node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270261_brain_item_specifics_auto_cron.sql
-- Rollback: SELECT cron.unschedule('brain-item-specifics-auto-daily');

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

DO $mig$
DECLARE
  src text;
  hdr text;
  cmd text;
  r record;
BEGIN
  SELECT command INTO src FROM cron.job WHERE jobname = 'brain-listing-diagnose-daily' LIMIT 1;
  IF src IS NULL THEN
    RAISE EXCEPTION 'brain-listing-diagnose-daily not found; cannot copy cron headers';
  END IF;
  hdr := substring(src FROM 'headers\s*:=\s*jsonb_build_object\(.*?\)\s*,\s*body');
  IF hdr IS NULL OR position('x-cron-secret' IN hdr) = 0 THEN
    RAISE EXCEPTION 'could not read headers from brain-listing-diagnose-daily';
  END IF;
  hdr := regexp_replace(hdr, '\s*,\s*body$', '');

  FOR r IN SELECT jobid FROM cron.job WHERE jobname = 'brain-item-specifics-auto-daily' LOOP
    PERFORM cron.unschedule(r.jobid);
  END LOOP;

  cmd := E'\n  SELECT net.http_post(\n    url := ''https://yxdzvzscufkvewecvagq.supabase.co/functions/v1/brain-safe-act'',\n    '
    || hdr
    || E',\n    body := ''{"mode":"item_specifics_auto","include_visibility_first":true}''::jsonb,\n    timeout_milliseconds := 120000\n  )\n  WHERE extract(hour FROM (now() AT TIME ZONE ''America/New_York'')) = 3;\n  ';

  PERFORM cron.schedule('brain-item-specifics-auto-daily', '30 7,8 * * *', cmd);
END
$mig$;

SELECT jobid, jobname, schedule, active
FROM cron.job
WHERE jobname = 'brain-item-specifics-auto-daily';

