-- ================================================================
-- KK Brain trust and seatbelts — settings + morning pulse health RPC
-- (brain/09-trust-and-seatbelts phase 2)
--
-- 1) public.brain_settings: singleton (id = 1) global kill switch,
--    per-act-type flags, daily caps, failure-streak limit/reset, and
--    manual weekly usage % for the usage governor. Service role writes
--    (brain-safe-act settings_update, governor trip); admins read.
-- 2) public.brain_check_morning_pulse_health(p_check_at): SECURITY DEFINER
--    RPC (service_role only) that checks the 7 AM ET
--    brain-notifications-build-7am-et job actually ran and brain-ebay-pulse
--    returned HTTP 200 {ok:true, mode:"store", dry_run:false}. Used by
--    brain-ebay-pulse mode:"heartbeat" (phase 7). cron/net stay unexposed
--    to PostgREST; this function is the only window into them.
--
-- NOT APPLIED: Smojo applies this to live in gated phase 9 via
-- node scripts/supabase/brain-exec-sql.mjs (never supabase db push).
-- Idempotent: IF NOT EXISTS / ON CONFLICT DO NOTHING / CREATE OR REPLACE /
-- DROP POLICY IF EXISTS. Rollback: scripts/supabase/brain-settings-rollback.sql.
-- ================================================================

-- ----------------------------------------------------------------
-- 1) Singleton settings table
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.brain_settings (
  id                 integer       PRIMARY KEY DEFAULT 1,
  acts_enabled       boolean       NOT NULL DEFAULT true,
  act_type_enabled   jsonb         NOT NULL DEFAULT '{"ebay_qty_lower": true}'::jsonb,
  daily_caps         jsonb         NOT NULL DEFAULT '{"ebay_qty_lower": 10}'::jsonb,
  fail_streak_limit  integer       NOT NULL DEFAULT 3,
  streak_reset_at    timestamptz   NOT NULL DEFAULT now(),
  usage_week_pct     numeric(5,2)  NULL,
  usage_entered_at   timestamptz   NULL,
  updated_at         timestamptz   NOT NULL DEFAULT now(),
  updated_by         uuid          NULL,
  CONSTRAINT brain_settings_singleton_check
    CHECK (id = 1),
  CONSTRAINT brain_settings_act_type_enabled_object_check
    CHECK (jsonb_typeof(act_type_enabled) = 'object'),
  CONSTRAINT brain_settings_daily_caps_object_check
    CHECK (jsonb_typeof(daily_caps) = 'object'),
  CONSTRAINT brain_settings_fail_streak_limit_check
    CHECK (fail_streak_limit BETWEEN 1 AND 20),
  CONSTRAINT brain_settings_usage_week_pct_check
    CHECK (usage_week_pct IS NULL OR (usage_week_pct >= 0 AND usage_week_pct <= 100))
);

COMMENT ON TABLE public.brain_settings IS
  'KK Brain seatbelts singleton (id = 1): acts_enabled kill switch, act_type_enabled flags, daily_caps per act family (optional _global), fail_streak_limit + streak_reset_at anomaly stop, manual usage_week_pct governor (heavy work paused when null or >= 70). Service role writes via brain-safe-act settings_update; admin reads. Missing/unreadable row = every act refused (fail closed).';

-- Seed: only ebay_qty_lower on (cap 10); every other act type off by absence.
INSERT INTO public.brain_settings (id, acts_enabled, act_type_enabled, daily_caps, fail_streak_limit)
VALUES (1, true, '{"ebay_qty_lower": true}'::jsonb, '{"ebay_qty_lower": 10}'::jsonb, 3)
ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------
-- RLS (copied from 20261117_brain_act_log.sql)
-- ----------------------------------------------------------------
ALTER TABLE public.brain_settings ENABLE ROW LEVEL SECURITY;

-- No public access; authenticated gets read only (RLS limits it to admins).
REVOKE ALL ON TABLE public.brain_settings FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.brain_settings FROM authenticated;
GRANT SELECT ON TABLE public.brain_settings TO authenticated;
GRANT ALL ON TABLE public.brain_settings TO service_role;

-- Admin-only read (Plan 10 Usage tab).
DROP POLICY IF EXISTS brain_settings_admin_select ON public.brain_settings;
CREATE POLICY brain_settings_admin_select
  ON public.brain_settings
  FOR SELECT TO authenticated
  USING (COALESCE(public.is_admin(), false));

-- Service role writes (brain-safe-act settings_update + governor trip).
DROP POLICY IF EXISTS brain_settings_service_role_all ON public.brain_settings;
CREATE POLICY brain_settings_service_role_all
  ON public.brain_settings
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

-- ----------------------------------------------------------------
-- 2) Morning pulse health RPC (service_role only)
-- ----------------------------------------------------------------
-- Healthy after 07:30 ET when ALL hold for today's ET date:
--   a) cron.job 'brain-notifications-build-7am-et' exists and is active;
--   b) cron.job_run_details has a run started in ET hour 7 with
--      status = 'succeeded' and return_message LIKE '1 row%'
--      (the 6 AM EST DST-guard run logs '0 rows' and is ignored);
--   c) when net._http_response exists: a response created since 07:00 ET
--      with status_code = 200, not timed out, and a JSON body
--      {ok:true, mode:"store", dry_run:false, created_for_date:<et_date>}
--      (strict CASE WHEN guard so HTML/non-JSON bodies never hit ::jsonb).
--      Fallback when HTTP logs were purged/absent: non-smoke
--      brain_notifications rows exist for created_for_date = et_date.
-- Before 07:30 ET returns {ok:true, before_window:true, healthy:true}.
CREATE OR REPLACE FUNCTION public.brain_check_morning_pulse_health(
  p_check_at timestamptz DEFAULT now()
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_job_name        constant text := 'brain-notifications-build-7am-et';
  v_check_at        timestamptz := COALESCE(p_check_at, now());
  v_et_ts           timestamp;
  v_et_date         date;
  v_window_start    timestamptz;
  v_window_end      timestamptz;
  v_job_found       boolean := false;
  v_job_active      boolean := false;
  v_job_id          bigint;
  v_run_ok          boolean := false;
  v_run_status      text;
  v_run_message     text;
  v_http_checked    boolean := false;
  v_http_ok         boolean := false;
  v_http_status     integer;
  v_notif_fallback  boolean := false;
  v_notif_count     integer := 0;
  v_healthy         boolean;
  v_reasons         text[] := ARRAY[]::text[];
BEGIN
  v_et_ts   := v_check_at AT TIME ZONE 'America/New_York';
  v_et_date := v_et_ts::date;

  IF v_et_ts::time < time '07:30:00' THEN
    RETURN jsonb_build_object(
      'ok', true,
      'et_date', v_et_date::text,
      'checked_at', v_check_at,
      'before_window', true,
      'healthy', true,
      'reason', 'before_0730_et'
    );
  END IF;

  -- Today's 07:00-08:00 ET window as absolute timestamps.
  v_window_start := (v_et_date::timestamp + time '07:00') AT TIME ZONE 'America/New_York';
  v_window_end   := (v_et_date::timestamp + time '08:00') AT TIME ZONE 'America/New_York';

  -- a) cron job registered + active
  IF to_regclass('cron.job') IS NOT NULL THEN
    EXECUTE
      'SELECT jobid, active FROM cron.job WHERE jobname = $1 ORDER BY jobid DESC LIMIT 1'
      INTO v_job_id, v_job_active
      USING v_job_name;
    v_job_found  := v_job_id IS NOT NULL;
    v_job_active := COALESCE(v_job_active, false);
  END IF;

  IF NOT v_job_found THEN
    v_reasons := array_append(v_reasons, 'cron_job_missing'::text);
  ELSIF NOT v_job_active THEN
    v_reasons := array_append(v_reasons, 'cron_job_inactive'::text);
  END IF;

  -- b) 7 AM ET run succeeded with 1 row (ignore 6 AM EST 0-row DST guard run)
  IF v_job_found AND to_regclass('cron.job_run_details') IS NOT NULL THEN
    EXECUTE
      'SELECT status, return_message
         FROM cron.job_run_details
        WHERE jobid = $1
          AND start_time >= $2
          AND start_time <  $3
        ORDER BY (status = ''succeeded'' AND return_message LIKE ''1 row%'') DESC,
                 start_time DESC
        LIMIT 1'
      INTO v_run_status, v_run_message
      USING v_job_id, v_window_start, v_window_end;
    v_run_ok := COALESCE(v_run_status = 'succeeded' AND v_run_message LIKE '1 row%', false);
  END IF;

  IF NOT v_run_ok THEN
    v_reasons := array_append(v_reasons, CASE
      WHEN v_run_status IS NULL THEN 'cron_run_missing_7am_et'
      ELSE 'cron_run_not_succeeded_7am_et'
    END);
  END IF;

  -- c) pg_net HTTP response: 200 + valid store JSON for today
  IF to_regclass('net._http_response') IS NOT NULL THEN
    EXECUTE
      'SELECT EXISTS (
         SELECT 1 FROM net._http_response r
          WHERE r.created >= $1
            AND r.created <= $2
            AND r.status_code = 200
            AND NOT COALESCE(r.timed_out, false)
            AND CASE
                  WHEN r.content IS NOT NULL
                   AND left(ltrim(r.content), 1) = ''{''
                   AND pg_input_is_valid(r.content, ''jsonb'')
                  THEN (r.content::jsonb ->> ''ok'') = ''true''
                   AND (r.content::jsonb ->> ''mode'') = ''store''
                   AND (r.content::jsonb ->> ''dry_run'') = ''false''
                   AND (r.content::jsonb ->> ''created_for_date'') = $3
                  ELSE false
                END
       ),
       (SELECT r2.status_code FROM net._http_response r2
         WHERE r2.created >= $1 AND r2.created <= $2
         ORDER BY r2.created DESC LIMIT 1),
       EXISTS (SELECT 1 FROM net._http_response r3
                WHERE r3.created >= $1 AND r3.created <= $2)'
      INTO v_http_ok, v_http_status, v_http_checked
      USING v_window_start, v_check_at, v_et_date::text;
    v_http_ok      := COALESCE(v_http_ok, false);
    v_http_checked := COALESCE(v_http_checked, false);
  END IF;

  -- Fallback: HTTP logs purged/absent -> today's non-smoke bell rows exist.
  IF NOT v_http_checked THEN
    SELECT count(*)::int INTO v_notif_count
      FROM public.brain_notifications n
     WHERE n.created_for_date = v_et_date
       AND n.dedupe_key NOT ILIKE '%smoke%';
    v_notif_fallback := v_notif_count > 0;
    IF NOT v_notif_fallback THEN
      v_reasons := array_append(v_reasons, 'http_log_missing_and_no_notifications'::text);
    END IF;
  ELSIF NOT v_http_ok THEN
    v_reasons := array_append(v_reasons, CASE
      WHEN v_http_status IS NULL THEN 'http_response_missing'
      WHEN v_http_status <> 200 THEN 'http_status_' || v_http_status::text
      ELSE 'http_body_not_store_ok'
    END);
  END IF;

  v_healthy := v_job_found AND v_job_active AND v_run_ok
               AND (v_http_ok OR (NOT v_http_checked AND v_notif_fallback));

  RETURN jsonb_build_object(
    'ok', true,
    'et_date', v_et_date::text,
    'checked_at', v_check_at,
    'before_window', false,
    'healthy', v_healthy,
    'job_name', v_job_name,
    'job_found', v_job_found,
    'job_active', v_job_active,
    'run_ok', v_run_ok,
    'run_status', v_run_status,
    'run_message', v_run_message,
    'http_checked', v_http_checked,
    'http_ok', v_http_ok,
    'http_status', v_http_status,
    'notif_fallback', v_notif_fallback,
    'notif_count', v_notif_count,
    'reasons', to_jsonb(v_reasons),
    'reason', CASE WHEN v_healthy THEN 'healthy' ELSE array_to_string(v_reasons, ',') END
  );
END;
$$;

COMMENT ON FUNCTION public.brain_check_morning_pulse_health(timestamptz) IS
  'KK Brain heartbeat: did the 7 AM ET brain-notifications-build-7am-et job run (succeeded, 1 row) and brain-ebay-pulse return HTTP 200 {ok,mode:store,dry_run:false} for today? Before 07:30 ET returns before_window/healthy. SECURITY DEFINER, search_path=public, service_role only.';

REVOKE ALL ON FUNCTION public.brain_check_morning_pulse_health(timestamptz) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.brain_check_morning_pulse_health(timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.brain_check_morning_pulse_health(timestamptz) TO service_role;
