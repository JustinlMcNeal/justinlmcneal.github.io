-- ================================================================
-- KK Brain support drafts - rolled-back SQL self-test
-- (brain/12-support-drafts phase 4)
-- Run AFTER supabase/migrations/20261226_brain_support_drafts.sql is applied
-- (gated phase 12, owner go). Runs as the postgres role (service role
-- equivalent) through:
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-support-selftest.sql --expect-error brain_support_selftest_passed
--
-- One DO block. Everything it writes ROLLS BACK: the block always ends
-- with   RAISE EXCEPTION 'brain_support_selftest_passed'
-- so the expected, passing output is an ERROR whose message is exactly
--     brain_support_selftest_passed
-- Failures start with   brain_support_selftest_FAILED:
-- Synthetic rows only (buyer_text = '__selftest__'); never real buyer text.
--
-- Asserts:
--   1. inserts must start as draft; bad source / status values rejected
--   2. status guard: illegal moves fail (draft->sent, approved->draft,
--      terminal->anything); legal moves pass; approved_at stamped
--   3. duplicate (platform, external_id) blocked; NULL external_id repeats ok
--   4. anon has zero privileges on table + view (catalog and runtime);
--      authenticated SELECT only; service_role full
--   5. RLS on; non-admin authenticated reads 0 rows (table + view)
--   6. v_brain_support_queue is security_invoker, hides is_test rows and
--      closed statuses, shows open real rows
-- ================================================================

DO $selftest$
DECLARE
  v_count     integer;
  v_rejected  boolean;
  v_priv      text;
  v_rls       boolean;
  v_opts      text[];
  v_id_a      uuid;
  v_id_b      uuid;
  v_id_real   uuid;
  v_appr_at   timestamptz;
  v_rel       text;
BEGIN
  -- ---------------------------------------------------------------
  -- 1. Insert rules
  -- ---------------------------------------------------------------
  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_support_drafts (buyer_text, status, is_test)
    VALUES ('__selftest__', 'approved', true);
  EXCEPTION WHEN check_violation THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_support_selftest_FAILED: insert with status approved was accepted (must start as draft)';
  END IF;

  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_support_drafts (buyer_text, source, is_test)
    VALUES ('__selftest__', 'scrape', true);
  EXCEPTION WHEN check_violation THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_support_selftest_FAILED: source scrape was accepted';
  END IF;

  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_support_drafts (buyer_text, is_test) VALUES (NULL, true);
  EXCEPTION WHEN not_null_violation THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_support_selftest_FAILED: buyer_text NULL was accepted';
  END IF;

  INSERT INTO public.brain_support_drafts (buyer_text, external_id, is_test)
  VALUES ('__selftest__', '__selftest_ext_a__', true)
  RETURNING id INTO v_id_a;

  INSERT INTO public.brain_support_drafts (buyer_text, external_id, is_test)
  VALUES ('__selftest__', '__selftest_ext_b__', true)
  RETURNING id INTO v_id_b;

  SELECT count(*) INTO v_count FROM public.brain_support_drafts
   WHERE id = v_id_a AND status = 'draft' AND platform = 'ebay' AND source = 'paste'
     AND order_context = '{}'::jsonb;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'brain_support_selftest_FAILED: defaults wrong (want status draft, platform ebay, source paste, order_context {})';
  END IF;

  -- ---------------------------------------------------------------
  -- 2. Status guard
  -- ---------------------------------------------------------------
  v_rejected := false;
  BEGIN
    UPDATE public.brain_support_drafts SET status = 'sent' WHERE id = v_id_a;
  EXCEPTION WHEN check_violation THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_support_selftest_FAILED: illegal move draft -> sent accepted';
  END IF;

  v_rejected := false;
  BEGIN
    UPDATE public.brain_support_drafts SET status = 'bogus' WHERE id = v_id_a;
  EXCEPTION WHEN check_violation THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_support_selftest_FAILED: unknown status bogus accepted';
  END IF;

  UPDATE public.brain_support_drafts SET status = 'approved' WHERE id = v_id_a;
  SELECT approved_at INTO v_appr_at FROM public.brain_support_drafts WHERE id = v_id_a;
  IF v_appr_at IS NULL THEN
    RAISE EXCEPTION 'brain_support_selftest_FAILED: draft -> approved did not stamp approved_at';
  END IF;

  v_rejected := false;
  BEGIN
    UPDATE public.brain_support_drafts SET status = 'draft' WHERE id = v_id_a;
  EXCEPTION WHEN check_violation THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_support_selftest_FAILED: illegal move approved -> draft accepted';
  END IF;

  v_rejected := false;
  BEGIN
    UPDATE public.brain_support_drafts SET status = 'expired' WHERE id = v_id_a;
  EXCEPTION WHEN check_violation THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_support_selftest_FAILED: illegal move approved -> expired accepted';
  END IF;

  UPDATE public.brain_support_drafts SET status = 'sent' WHERE id = v_id_a;

  v_rejected := false;
  BEGIN
    UPDATE public.brain_support_drafts SET status = 'copied' WHERE id = v_id_a;
  EXCEPTION WHEN check_violation THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_support_selftest_FAILED: terminal sent -> copied accepted';
  END IF;

  -- Same-status update (note edit) is allowed.
  UPDATE public.brain_support_drafts SET status_note = '__selftest_note__' WHERE id = v_id_a;

  UPDATE public.brain_support_drafts SET status = 'copied' WHERE id = v_id_b;
  v_rejected := false;
  BEGIN
    UPDATE public.brain_support_drafts SET status = 'approved' WHERE id = v_id_b;
  EXCEPTION WHEN check_violation THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_support_selftest_FAILED: terminal copied -> approved accepted';
  END IF;

  -- ---------------------------------------------------------------
  -- 3. Dedupe on (platform, external_id)
  -- ---------------------------------------------------------------
  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_support_drafts (buyer_text, external_id, source, is_test)
    VALUES ('__selftest__', '__selftest_ext_a__', 'api', true);
  EXCEPTION WHEN unique_violation THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_support_selftest_FAILED: duplicate (ebay, external_id) was not blocked';
  END IF;

  -- Same external_id on another platform is fine.
  INSERT INTO public.brain_support_drafts (buyer_text, external_id, platform, is_test)
  VALUES ('__selftest__', '__selftest_ext_a__', '__selftest_platform__', true);

  -- NULL external_id (paste) may repeat.
  INSERT INTO public.brain_support_drafts (buyer_text, is_test) VALUES ('__selftest__', true);
  INSERT INTO public.brain_support_drafts (buyer_text, is_test) VALUES ('__selftest__', true);

  -- ---------------------------------------------------------------
  -- 4. Grants
  -- ---------------------------------------------------------------
  FOREACH v_rel IN ARRAY ARRAY['public.brain_support_drafts', 'public.v_brain_support_queue'] LOOP
    FOREACH v_priv IN ARRAY ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'] LOOP
      IF has_table_privilege('anon', v_rel, v_priv) THEN
        RAISE EXCEPTION 'brain_support_selftest_FAILED: anon has % on %', v_priv, v_rel;
      END IF;
    END LOOP;
    IF NOT has_table_privilege('authenticated', v_rel, 'SELECT') THEN
      RAISE EXCEPTION 'brain_support_selftest_FAILED: authenticated lacks SELECT on % (admin read path)', v_rel;
    END IF;
    FOREACH v_priv IN ARRAY ARRAY['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'] LOOP
      IF has_table_privilege('authenticated', v_rel, v_priv) THEN
        RAISE EXCEPTION 'brain_support_selftest_FAILED: authenticated has % on % (want zero writes)', v_priv, v_rel;
      END IF;
    END LOOP;
  END LOOP;

  FOREACH v_priv IN ARRAY ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE'] LOOP
    IF NOT has_table_privilege('service_role', 'public.brain_support_drafts', v_priv) THEN
      RAISE EXCEPTION 'brain_support_selftest_FAILED: service_role lacks % on brain_support_drafts (Edge mode path)', v_priv;
    END IF;
  END LOOP;

  -- Anon denial at runtime (table and view).
  v_rejected := false;
  BEGIN
    EXECUTE 'SET LOCAL ROLE anon';
    PERFORM 1 FROM public.brain_support_drafts LIMIT 1;
    EXECUTE 'RESET ROLE';
  EXCEPTION WHEN insufficient_privilege THEN
    v_rejected := true;
  END;
  EXECUTE 'RESET ROLE';
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_support_selftest_FAILED: anon SELECT on brain_support_drafts was not denied';
  END IF;

  v_rejected := false;
  BEGIN
    EXECUTE 'SET LOCAL ROLE anon';
    PERFORM 1 FROM public.v_brain_support_queue LIMIT 1;
    EXECUTE 'RESET ROLE';
  EXCEPTION WHEN insufficient_privilege THEN
    v_rejected := true;
  END;
  EXECUTE 'RESET ROLE';
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_support_selftest_FAILED: anon SELECT on v_brain_support_queue was not denied';
  END IF;

  -- ---------------------------------------------------------------
  -- 5. RLS on + non-admin authenticated reads 0 rows
  -- ---------------------------------------------------------------
  SELECT c.relrowsecurity INTO v_rls
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = 'public' AND c.relname = 'brain_support_drafts';
  IF NOT COALESCE(v_rls, false) THEN
    RAISE EXCEPTION 'brain_support_selftest_FAILED: RLS not enabled on brain_support_drafts';
  END IF;

  -- Real (non-test) open row so the view and RLS checks have something to hide.
  INSERT INTO public.brain_support_drafts (buyer_text, is_test)
  VALUES ('__selftest__', false)
  RETURNING id INTO v_id_real;

  PERFORM set_config('request.jwt.claims',
    jsonb_build_object('sub', gen_random_uuid()::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', gen_random_uuid()::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  SELECT count(*) INTO v_count FROM public.brain_support_drafts;
  EXECUTE 'RESET ROLE';
  IF v_count <> 0 THEN
    PERFORM set_config('request.jwt.claims', '', true);
    RAISE EXCEPTION 'brain_support_selftest_FAILED: non-admin authenticated read % brain_support_drafts rows, want 0', v_count;
  END IF;
  EXECUTE 'SET LOCAL ROLE authenticated';
  SELECT count(*) INTO v_count FROM public.v_brain_support_queue;
  EXECUTE 'RESET ROLE';
  PERFORM set_config('request.jwt.claims', '', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);
  PERFORM set_config('request.jwt.claim.role', '', true);
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'brain_support_selftest_FAILED: non-admin authenticated read % v_brain_support_queue rows, want 0 (security_invoker broken?)', v_count;
  END IF;

  -- ---------------------------------------------------------------
  -- 6. Queue view: security_invoker, hides is_test + closed rows
  -- ---------------------------------------------------------------
  SELECT c.reloptions INTO v_opts
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = 'public' AND c.relname = 'v_brain_support_queue';
  IF v_opts IS NULL OR NOT ('security_invoker=true' = ANY (v_opts) OR 'security_invoker=on' = ANY (v_opts)) THEN
    RAISE EXCEPTION 'brain_support_selftest_FAILED: v_brain_support_queue is not security_invoker (reloptions %)', v_opts;
  END IF;

  SELECT count(*) INTO v_count FROM public.v_brain_support_queue
   WHERE is_test OR buyer_text = '__selftest__' AND id <> v_id_real;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'brain_support_selftest_FAILED: queue view shows % is_test selftest rows, want 0', v_count;
  END IF;

  SELECT count(*) INTO v_count FROM public.v_brain_support_queue WHERE id = v_id_real;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'brain_support_selftest_FAILED: queue view hides an open real draft (count %)', v_count;
  END IF;

  UPDATE public.brain_support_drafts SET status = 'rejected' WHERE id = v_id_real;
  SELECT count(*) INTO v_count FROM public.v_brain_support_queue WHERE id = v_id_real;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'brain_support_selftest_FAILED: queue view still shows a rejected draft';
  END IF;

  -- ---------------------------------------------------------------
  -- All asserts passed: roll everything back.
  -- ---------------------------------------------------------------
  RAISE EXCEPTION 'brain_support_selftest_passed';
END
$selftest$;
