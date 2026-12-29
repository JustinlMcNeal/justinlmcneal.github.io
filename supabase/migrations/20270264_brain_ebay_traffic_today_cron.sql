-- Refresh partial current-day eBay traffic every 6 hours.
-- The existing nightly completed-day import remains unchanged.
-- Copy cron credentials from the existing traffic job; never commit a secret.
DO $mig$
DECLARE
  src text;
  hdr text;
  cmd text;
  r record;
BEGIN
  SELECT command INTO src FROM cron.job WHERE jobname = 'brain-traffic-import-nightly' LIMIT 1;
  IF src IS NULL THEN
    RAISE EXCEPTION 'brain-traffic-import-nightly not found; cannot copy cron headers';
  END IF;
  hdr := substring(src FROM 'headers\s*:=\s*jsonb_build_object\(.*?\)\s*,\s*body');
  IF hdr IS NULL OR position('x-cron-secret' IN hdr) = 0 THEN
    RAISE EXCEPTION 'could not read headers from brain-traffic-import-nightly';
  END IF;
  hdr := regexp_replace(hdr, '\s*,\s*body$', '');

  FOR r IN SELECT jobid FROM cron.job WHERE jobname = 'brain-traffic-today-6h' LOOP
    PERFORM cron.unschedule(r.jobid);
  END LOOP;

  cmd := 'SELECT net.http_post( url := ''https://yxdzvzscufkvewecvagq.supabase.co/functions/v1/brain-traffic-today'', '
    || hdr
    || ', body := ''{}''::jsonb, timeout_milliseconds := 60000 );';

  PERFORM cron.schedule('brain-traffic-today-6h', '15 0,6,12,18 * * *', cmd);
END
$mig$;

SELECT jobid, jobname, schedule, active
FROM cron.job
WHERE jobname IN ('brain-traffic-import-nightly', 'brain-traffic-today-6h');
