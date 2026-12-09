-- ================================================================
-- KK Brain push and chat - rolled-back SQL self-test
-- (brain/11-push-and-chat phase 4)
-- Run AFTER supabase/migrations/20261223_brain_push_prefs.sql is applied
-- (gated phase 10, Smojo under the standing go). Runs as the postgres
-- role (service role equivalent) through:
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-push-selftest.sql --expect-error brain_push_selftest_passed
--
-- One DO block. Everything it writes ROLLS BACK: the block always ends
-- with   RAISE EXCEPTION 'brain_push_selftest_passed'
-- so the expected, passing output is an ERROR whose message is exactly
--     brain_push_selftest_passed
-- Failures start with   brain_push_selftest_FAILED:
--
-- Asserts:
--   1. exactly the eleven seed themes exist (stock_sync, multi_buy,
--      listing_health, ads, soft_profit, revive, velocity, support,
--      health, experiment, restock [added by plan 13]), all enabled, no extra themes
--   2. theme is unique: a duplicate theme insert is rejected
--   3. new rows default enabled = true; enabled NOT NULL enforced
--   4. anon has zero table privileges; authenticated has SELECT only
--      (zero writes); service_role can SELECT/INSERT/UPDATE/DELETE
--   5. RLS is enabled and a non-admin authenticated user reads 0 rows
--   6. brain_settings.email_fallback exists, boolean, NOT NULL,
--      default true, and the singleton row is not NULL
-- ================================================================

DO $selftest$
DECLARE
  v_count     integer;
  v_rejected  boolean;
  v_priv      text;
  v_rls       boolean;
  v_missing   text[];
  v_extra     text[];
  v_enabled   boolean;
  v_type      text;
  v_nullable  text;
  v_default   text;
  v_seeds     text[] := ARRAY['stock_sync', 'multi_buy', 'listing_health', 'ads',
                              'soft_profit', 'revive', 'velocity', 'support',
                              'health', 'experiment', 'restock'];
BEGIN
  -- ---------------------------------------------------------------
  -- 1. Eleven seed themes (incl. restock), all enabled, nothing extra
  -- ---------------------------------------------------------------
  SELECT array_agg(s ORDER BY s) INTO v_missing
    FROM unnest(v_seeds) AS s
   WHERE NOT EXISTS (SELECT 1 FROM public.brain_push_prefs p WHERE p.theme = s);
  IF v_missing IS NOT NULL THEN
    RAISE EXCEPTION 'brain_push_selftest_FAILED: missing seed themes %', v_missing;
  END IF;

  SELECT array_agg(p.theme ORDER BY p.theme) INTO v_extra
    FROM public.brain_push_prefs p
   WHERE NOT (p.theme = ANY (v_seeds));
  IF v_extra IS NOT NULL THEN
    RAISE EXCEPTION 'brain_push_selftest_FAILED: unexpected themes %', v_extra;
  END IF;

  SELECT count(*) INTO v_count FROM public.brain_push_prefs;
  IF v_count <> 11 THEN
    RAISE EXCEPTION 'brain_push_selftest_FAILED: expected 11 brain_push_prefs rows, found %', v_count;
  END IF;

  SELECT count(*) INTO v_count FROM public.brain_push_prefs WHERE enabled IS DISTINCT FROM true;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'brain_push_selftest_FAILED: % seed themes not enabled (seed must be all enabled)', v_count;
  END IF;

  -- ---------------------------------------------------------------
  -- 2. Unique theme
  -- ---------------------------------------------------------------
  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_push_prefs (theme, enabled) VALUES ('stock_sync', false);
  EXCEPTION WHEN unique_violation THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_push_selftest_FAILED: duplicate theme stock_sync was not rejected';
  END IF;

  -- ---------------------------------------------------------------
  -- 3. Defaults / NOT NULL on a throwaway theme (rolled back)
  -- ---------------------------------------------------------------
  INSERT INTO public.brain_push_prefs (theme) VALUES ('__selftest_theme__');
  SELECT enabled INTO v_enabled FROM public.brain_push_prefs WHERE theme = '__selftest_theme__';
  IF v_enabled IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'brain_push_selftest_FAILED: new theme default enabled = %, want true', v_enabled;
  END IF;

  v_rejected := false;
  BEGIN
    UPDATE public.brain_push_prefs SET enabled = NULL WHERE theme = '__selftest_theme__';
  EXCEPTION WHEN not_null_violation THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_push_selftest_FAILED: enabled = NULL accepted';
  END IF;

  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_push_prefs (theme) VALUES (NULL);
  EXCEPTION WHEN not_null_violation THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_push_selftest_FAILED: theme = NULL accepted';
  END IF;

  -- ---------------------------------------------------------------
  -- 4. Grants: anon none, authenticated SELECT only, service_role writes
  -- ---------------------------------------------------------------
  FOREACH v_priv IN ARRAY ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'] LOOP
    IF has_table_privilege('anon', 'public.brain_push_prefs', v_priv) THEN
      RAISE EXCEPTION 'brain_push_selftest_FAILED: anon has % on brain_push_prefs', v_priv;
    END IF;
  END LOOP;

  IF NOT has_table_privilege('authenticated', 'public.brain_push_prefs', 'SELECT') THEN
    RAISE EXCEPTION 'brain_push_selftest_FAILED: authenticated lacks SELECT on brain_push_prefs (admin read path)';
  END IF;
  FOREACH v_priv IN ARRAY ARRAY['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'] LOOP
    IF has_table_privilege('authenticated', 'public.brain_push_prefs', v_priv) THEN
      RAISE EXCEPTION 'brain_push_selftest_FAILED: authenticated has % on brain_push_prefs (want zero writes)', v_priv;
    END IF;
  END LOOP;

  FOREACH v_priv IN ARRAY ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE'] LOOP
    IF NOT has_table_privilege('service_role', 'public.brain_push_prefs', v_priv) THEN
      RAISE EXCEPTION 'brain_push_selftest_FAILED: service_role lacks % on brain_push_prefs (mode:"prefs" path)', v_priv;
    END IF;
  END LOOP;

  -- Anon denial at runtime too (not just the catalog).
  v_rejected := false;
  BEGIN
    EXECUTE 'SET LOCAL ROLE anon';
    PERFORM 1 FROM public.brain_push_prefs LIMIT 1;
    EXECUTE 'RESET ROLE';
  EXCEPTION WHEN insufficient_privilege THEN
    v_rejected := true;
  END;
  EXECUTE 'RESET ROLE';
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_push_selftest_FAILED: anon SELECT on brain_push_prefs was not denied';
  END IF;

  -- ---------------------------------------------------------------
  -- 5. RLS on + non-admin authenticated reads 0 rows
  -- ---------------------------------------------------------------
  SELECT c.relrowsecurity INTO v_rls
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = 'public' AND c.relname = 'brain_push_prefs';
  IF NOT COALESCE(v_rls, false) THEN
    RAISE EXCEPTION 'brain_push_selftest_FAILED: RLS not enabled on brain_push_prefs';
  END IF;

  -- Random uuid that is not a profile/admin; role claim = authenticated.
  PERFORM set_config('request.jwt.claims',
    jsonb_build_object('sub', gen_random_uuid()::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', gen_random_uuid()::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  SELECT count(*) INTO v_count FROM public.brain_push_prefs;
  EXECUTE 'RESET ROLE';
  PERFORM set_config('request.jwt.claims', '', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);
  PERFORM set_config('request.jwt.claim.role', '', true);
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'brain_push_selftest_FAILED: non-admin authenticated read % brain_push_prefs rows, want 0', v_count;
  END IF;

  -- ---------------------------------------------------------------
  -- 6. brain_settings.email_fallback: boolean NOT NULL DEFAULT true
  -- ---------------------------------------------------------------
  SELECT c.data_type, c.is_nullable, c.column_default
    INTO v_type, v_nullable, v_default
    FROM information_schema.columns c
   WHERE c.table_schema = 'public'
     AND c.table_name = 'brain_settings'
     AND c.column_name = 'email_fallback';
  IF v_type IS NULL THEN
    RAISE EXCEPTION 'brain_push_selftest_FAILED: brain_settings.email_fallback column missing';
  END IF;
  IF v_type <> 'boolean' THEN
    RAISE EXCEPTION 'brain_push_selftest_FAILED: email_fallback type %, want boolean', v_type;
  END IF;
  IF v_nullable <> 'NO' THEN
    RAISE EXCEPTION 'brain_push_selftest_FAILED: email_fallback is nullable';
  END IF;
  IF COALESCE(v_default, '') <> 'true' THEN
    RAISE EXCEPTION 'brain_push_selftest_FAILED: email_fallback default %, want true', v_default;
  END IF;

  SELECT count(*) INTO v_count FROM public.brain_settings WHERE id = 1 AND email_fallback IS NOT NULL;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'brain_push_selftest_FAILED: brain_settings singleton missing or email_fallback NULL';
  END IF;

  -- ---------------------------------------------------------------
  -- All asserts passed: roll everything back.
  -- ---------------------------------------------------------------
  RAISE EXCEPTION 'brain_push_selftest_passed';
END
$selftest$;
