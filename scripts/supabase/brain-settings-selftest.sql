-- ================================================================
-- KK Brain trust and seatbelts — rolled-back SQL self-test
-- (brain/09-trust-and-seatbelts phase 5)
-- Run AFTER supabase/migrations/20261222_brain_settings.sql is applied
-- (gated phase 9, Smojo under the standing go). Runs as the postgres
-- role (service role equivalent) through:
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-settings-selftest.sql --expect-error brain_settings_selftest_passed
--
-- One DO block. Everything it writes ROLLS BACK: the block always ends
-- with   RAISE EXCEPTION 'brain_settings_selftest_passed'
-- so the expected, passing output is an ERROR whose message is exactly
--     brain_settings_selftest_passed
-- Failures start with   brain_settings_selftest_FAILED:
--
-- Asserts:
--   1. singleton row id = 1 exists; inserting id = 2 is rejected (check)
--   2. fail_streak_limit outside 1..20 rejected; 1 and 20 accepted
--   3. usage_week_pct outside 0..100 rejected; NULL, 0, 70, 100 accepted
--   4. act_type_enabled / daily_caps must be JSON objects
--   5. anon has zero table privileges; authenticated has SELECT only;
--      neither can EXECUTE brain_check_morning_pulse_health; service_role can
--   6. RLS is enabled and a non-admin authenticated user reads 0 rows
--   7. RPC is SECURITY DEFINER with search_path = public
--   8. RPC before 07:30 ET -> before_window + healthy; at/after 07:30 ET on a
--      synthetic past date (no cron run, no bells) -> healthy = false with reasons
-- ================================================================

DO $selftest$
DECLARE
  v_count     integer;
  v_rejected  boolean;
  v_priv      text;
  v_res       jsonb;
  v_today_et  date := (now() AT TIME ZONE 'America/New_York')::date;
  v_synth     date := date '2001-01-01';
  v_secdef    boolean;
  v_config    text[];
  v_rls       boolean;
BEGIN
  -- ---------------------------------------------------------------
  -- 1. Singleton
  -- ---------------------------------------------------------------
  SELECT count(*) INTO v_count FROM public.brain_settings;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'brain_settings_selftest_FAILED: expected exactly 1 brain_settings row, found %', v_count;
  END IF;
  SELECT count(*) INTO v_count FROM public.brain_settings WHERE id = 1;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'brain_settings_selftest_FAILED: singleton row id = 1 missing';
  END IF;

  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_settings (id) VALUES (2);
  EXCEPTION WHEN check_violation THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_settings_selftest_FAILED: id = 2 insert was not rejected by check';
  END IF;

  -- ---------------------------------------------------------------
  -- 2. fail_streak_limit bounds (1..20)
  -- ---------------------------------------------------------------
  v_rejected := false;
  BEGIN
    UPDATE public.brain_settings SET fail_streak_limit = 0 WHERE id = 1;
  EXCEPTION WHEN check_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_settings_selftest_FAILED: fail_streak_limit = 0 accepted';
  END IF;

  v_rejected := false;
  BEGIN
    UPDATE public.brain_settings SET fail_streak_limit = 21 WHERE id = 1;
  EXCEPTION WHEN check_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_settings_selftest_FAILED: fail_streak_limit = 21 accepted';
  END IF;

  UPDATE public.brain_settings SET fail_streak_limit = 1 WHERE id = 1;
  UPDATE public.brain_settings SET fail_streak_limit = 20 WHERE id = 1;

  -- ---------------------------------------------------------------
  -- 3. usage_week_pct bounds (NULL or 0..100)
  -- ---------------------------------------------------------------
  v_rejected := false;
  BEGIN
    UPDATE public.brain_settings SET usage_week_pct = -1 WHERE id = 1;
  EXCEPTION WHEN check_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_settings_selftest_FAILED: usage_week_pct = -1 accepted';
  END IF;

  v_rejected := false;
  BEGIN
    UPDATE public.brain_settings SET usage_week_pct = 100.01 WHERE id = 1;
  EXCEPTION WHEN check_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_settings_selftest_FAILED: usage_week_pct = 100.01 accepted';
  END IF;

  UPDATE public.brain_settings SET usage_week_pct = NULL WHERE id = 1;
  UPDATE public.brain_settings SET usage_week_pct = 0    WHERE id = 1;
  UPDATE public.brain_settings SET usage_week_pct = 70   WHERE id = 1;
  UPDATE public.brain_settings SET usage_week_pct = 100  WHERE id = 1;

  -- ---------------------------------------------------------------
  -- 4. JSONB object checks
  -- ---------------------------------------------------------------
  v_rejected := false;
  BEGIN
    UPDATE public.brain_settings SET act_type_enabled = '[]'::jsonb WHERE id = 1;
  EXCEPTION WHEN check_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_settings_selftest_FAILED: act_type_enabled array accepted';
  END IF;

  v_rejected := false;
  BEGIN
    UPDATE public.brain_settings SET daily_caps = '10'::jsonb WHERE id = 1;
  EXCEPTION WHEN check_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_settings_selftest_FAILED: daily_caps scalar accepted';
  END IF;

  -- ---------------------------------------------------------------
  -- 5. Grants: table + RPC
  -- ---------------------------------------------------------------
  FOREACH v_priv IN ARRAY ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'] LOOP
    IF has_table_privilege('anon', 'public.brain_settings', v_priv) THEN
      RAISE EXCEPTION 'brain_settings_selftest_FAILED: anon has % on brain_settings', v_priv;
    END IF;
  END LOOP;

  IF NOT has_table_privilege('authenticated', 'public.brain_settings', 'SELECT') THEN
    RAISE EXCEPTION 'brain_settings_selftest_FAILED: authenticated lacks SELECT on brain_settings (admin read path)';
  END IF;
  FOREACH v_priv IN ARRAY ARRAY['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'] LOOP
    IF has_table_privilege('authenticated', 'public.brain_settings', v_priv) THEN
      RAISE EXCEPTION 'brain_settings_selftest_FAILED: authenticated has % on brain_settings', v_priv;
    END IF;
  END LOOP;

  IF has_function_privilege('anon', 'public.brain_check_morning_pulse_health(timestamptz)', 'EXECUTE') THEN
    RAISE EXCEPTION 'brain_settings_selftest_FAILED: anon can EXECUTE brain_check_morning_pulse_health';
  END IF;
  IF has_function_privilege('authenticated', 'public.brain_check_morning_pulse_health(timestamptz)', 'EXECUTE') THEN
    RAISE EXCEPTION 'brain_settings_selftest_FAILED: authenticated can EXECUTE brain_check_morning_pulse_health';
  END IF;
  IF NOT has_function_privilege('service_role', 'public.brain_check_morning_pulse_health(timestamptz)', 'EXECUTE') THEN
    RAISE EXCEPTION 'brain_settings_selftest_FAILED: service_role cannot EXECUTE brain_check_morning_pulse_health';
  END IF;

  -- ---------------------------------------------------------------
  -- 6. RLS on + non-admin authenticated reads 0 rows
  -- ---------------------------------------------------------------
  SELECT c.relrowsecurity INTO v_rls
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = 'public' AND c.relname = 'brain_settings';
  IF NOT COALESCE(v_rls, false) THEN
    RAISE EXCEPTION 'brain_settings_selftest_FAILED: RLS not enabled on brain_settings';
  END IF;

  -- Random uuid that is not a profile/admin; role claim = authenticated.
  PERFORM set_config('request.jwt.claims',
    jsonb_build_object('sub', gen_random_uuid()::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', gen_random_uuid()::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  SELECT count(*) INTO v_count FROM public.brain_settings;
  EXECUTE 'RESET ROLE';
  PERFORM set_config('request.jwt.claims', '', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);
  PERFORM set_config('request.jwt.claim.role', '', true);
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'brain_settings_selftest_FAILED: non-admin authenticated read % brain_settings rows, want 0', v_count;
  END IF;

  -- ---------------------------------------------------------------
  -- 7. RPC hardening
  -- ---------------------------------------------------------------
  SELECT p.prosecdef, p.proconfig INTO v_secdef, v_config
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'brain_check_morning_pulse_health';
  IF NOT COALESCE(v_secdef, false) THEN
    RAISE EXCEPTION 'brain_settings_selftest_FAILED: brain_check_morning_pulse_health is not SECURITY DEFINER';
  END IF;
  IF v_config IS NULL OR NOT ('search_path=public' = ANY (v_config)) THEN
    RAISE EXCEPTION 'brain_settings_selftest_FAILED: brain_check_morning_pulse_health search_path not pinned to public (proconfig %)', v_config;
  END IF;

  -- ---------------------------------------------------------------
  -- 8. RPC behavior
  -- ---------------------------------------------------------------
  -- 8a. Today 06:00 ET -> before window.
  v_res := public.brain_check_morning_pulse_health(
    (v_today_et::timestamp + time '06:00') AT TIME ZONE 'America/New_York');
  IF (v_res ->> 'before_window') IS DISTINCT FROM 'true'
     OR (v_res ->> 'healthy') IS DISTINCT FROM 'true'
     OR (v_res ->> 'et_date') IS DISTINCT FROM v_today_et::text THEN
    RAISE EXCEPTION 'brain_settings_selftest_FAILED: 06:00 ET check not before_window/healthy: %', v_res;
  END IF;

  -- 8b. Boundary 07:29:59 ET still before window.
  v_res := public.brain_check_morning_pulse_health(
    (v_synth::timestamp + time '07:29:59') AT TIME ZONE 'America/New_York');
  IF (v_res ->> 'before_window') IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'brain_settings_selftest_FAILED: 07:29:59 ET treated as in-window: %', v_res;
  END IF;

  -- 8c. Synthetic past date at 07:30 ET: no 7 AM run, no bells -> unhealthy.
  v_res := public.brain_check_morning_pulse_health(
    (v_synth::timestamp + time '07:30') AT TIME ZONE 'America/New_York');
  IF (v_res ->> 'before_window') IS DISTINCT FROM 'false'
     OR (v_res ->> 'healthy') IS DISTINCT FROM 'false'
     OR (v_res ->> 'et_date') IS DISTINCT FROM v_synth::text
     OR jsonb_typeof(v_res -> 'reasons') IS DISTINCT FROM 'array'
     OR jsonb_array_length(v_res -> 'reasons') = 0
     OR (v_res ->> 'run_ok') IS DISTINCT FROM 'false' THEN
    RAISE EXCEPTION 'brain_settings_selftest_FAILED: synthetic 2001-01-01 07:30 ET not unhealthy with reasons: %', v_res;
  END IF;

  -- 8d. Synthetic past date at 12:00 ET: still unhealthy, reason string present.
  v_res := public.brain_check_morning_pulse_health(
    (v_synth::timestamp + time '12:00') AT TIME ZONE 'America/New_York');
  IF (v_res ->> 'healthy') IS DISTINCT FROM 'false'
     OR COALESCE(v_res ->> 'reason', '') IN ('', 'healthy') THEN
    RAISE EXCEPTION 'brain_settings_selftest_FAILED: synthetic 2001-01-01 12:00 ET result wrong: %', v_res;
  END IF;

  -- 8e. NULL p_check_at coalesces to now() and returns ok.
  v_res := public.brain_check_morning_pulse_health(NULL);
  IF (v_res ->> 'ok') IS DISTINCT FROM 'true' OR (v_res ->> 'et_date') IS DISTINCT FROM v_today_et::text THEN
    RAISE EXCEPTION 'brain_settings_selftest_FAILED: NULL p_check_at result wrong: %', v_res;
  END IF;

  -- ---------------------------------------------------------------
  -- All asserts passed: roll everything back.
  -- ---------------------------------------------------------------
  RAISE EXCEPTION 'brain_settings_selftest_passed';
END
$selftest$;
