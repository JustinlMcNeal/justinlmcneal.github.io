-- ================================================================
-- KK Brain title and listing text optimizer - rolled-back SQL self-test
-- (brain/49-listing-text-optimizer phase 2; run in gated phase 6 after apply)
--
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-listing-text-optimizer-selftest.sql --expect-error brain_listing_text_optimizer_selftest_passed
--
-- One DO block, run as postgres. Nothing persists: the block always ends with
--   RAISE EXCEPTION 'brain_listing_text_optimizer_selftest_passed'
-- Failures start with   brain_listing_text_optimizer_selftest_FAILED:
-- Fixture rows are inserted only inside this transaction. No listing is
-- written and no eBay or model call is made.
--
-- Asserts:
--   1. shape: both tables, RLS on, forward-fingerprint unique index, churn and
--      lost-fingerprint indexes, admin SELECT and service ALL policies
--   2. grants: anon has no privilege on either table; authenticated is
--      read-only; service_role can write; anon runtime SELECT denied
--   3. seeds: act_type_enabled.ebay_listing_text_auto = false (until the phase
--      7 arm sets it true), daily_caps.ebay_listing_text_auto between 1 and 5;
--      manual ebay_listing_text flag and acts_enabled still present
--   4. constraints: title over 80 chars refused; refused without reason
--      refused; bad field refused; written without written_at refused;
--      same forward fingerprint written twice refused; a refused draft with
--      the same fingerprint is allowed; one champion per product and field
--   5. RLS runtime: signed-in non-admin sees 0 rows; service role sees them
-- ================================================================

DO $selftest$
DECLARE
  v_p        uuid;
  v_sku      text;
  v_count    integer;
  v_rejected boolean;
  v_flag     text;
  v_cap      text;
  v_tbl      text;
BEGIN
  -- ---------------------------------------------------------------
  -- 1. Shape
  -- ---------------------------------------------------------------
  FOREACH v_tbl IN ARRAY ARRAY['public.brain_listing_text_champions', 'public.brain_listing_text_trials'] LOOP
    IF to_regclass(v_tbl) IS NULL THEN
      RAISE EXCEPTION 'brain_listing_text_optimizer_selftest_FAILED: % missing', v_tbl;
    END IF;
    IF NOT (SELECT c.relrowsecurity FROM pg_class c WHERE c.oid = v_tbl::regclass) THEN
      RAISE EXCEPTION 'brain_listing_text_optimizer_selftest_FAILED: RLS not enabled on %', v_tbl;
    END IF;
    SELECT count(*) INTO v_count FROM pg_policies pp
     WHERE pp.schemaname = 'public' AND pp.tablename = split_part(v_tbl, '.', 2)
       AND ((pp.cmd = 'SELECT' AND 'authenticated' = ANY (pp.roles))
         OR (pp.cmd = 'ALL' AND 'service_role' = ANY (pp.roles)));
    IF v_count <> 2 THEN
      RAISE EXCEPTION 'brain_listing_text_optimizer_selftest_FAILED: % has % of 2 expected policies', v_tbl, v_count;
    END IF;
  END LOOP;
  IF to_regclass('public.brain_listing_text_trials_forward_fp_uidx') IS NULL
     OR to_regclass('public.brain_listing_text_trials_churn_idx') IS NULL
     OR to_regclass('public.brain_listing_text_trials_lost_fp_idx') IS NULL THEN
    RAISE EXCEPTION 'brain_listing_text_optimizer_selftest_FAILED: trial indexes missing';
  END IF;

  -- ---------------------------------------------------------------
  -- 2. Grants
  -- ---------------------------------------------------------------
  FOREACH v_tbl IN ARRAY ARRAY['public.brain_listing_text_champions', 'public.brain_listing_text_trials'] LOOP
    IF has_table_privilege('anon', v_tbl, 'SELECT')
       OR has_table_privilege('anon', v_tbl, 'INSERT')
       OR has_table_privilege('anon', v_tbl, 'UPDATE')
       OR has_table_privilege('anon', v_tbl, 'DELETE') THEN
      RAISE EXCEPTION 'brain_listing_text_optimizer_selftest_FAILED: anon has a privilege on %', v_tbl;
    END IF;
    IF has_table_privilege('authenticated', v_tbl, 'INSERT')
       OR has_table_privilege('authenticated', v_tbl, 'UPDATE')
       OR has_table_privilege('authenticated', v_tbl, 'DELETE') THEN
      RAISE EXCEPTION 'brain_listing_text_optimizer_selftest_FAILED: authenticated can write %', v_tbl;
    END IF;
    IF NOT has_table_privilege('authenticated', v_tbl, 'SELECT') THEN
      RAISE EXCEPTION 'brain_listing_text_optimizer_selftest_FAILED: authenticated (admin) cannot SELECT %', v_tbl;
    END IF;
    IF NOT (has_table_privilege('service_role', v_tbl, 'SELECT')
            AND has_table_privilege('service_role', v_tbl, 'INSERT')
            AND has_table_privilege('service_role', v_tbl, 'UPDATE')) THEN
      RAISE EXCEPTION 'brain_listing_text_optimizer_selftest_FAILED: service_role cannot write %', v_tbl;
    END IF;
  END LOOP;

  v_rejected := false;
  BEGIN
    EXECUTE 'SET LOCAL ROLE anon';
    PERFORM count(*) FROM public.brain_listing_text_trials;
  EXCEPTION WHEN insufficient_privilege THEN
    v_rejected := true;
  END;
  EXECUTE 'RESET ROLE';
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_listing_text_optimizer_selftest_FAILED: anon SELECT on trials was not denied';
  END IF;

  v_rejected := false;
  BEGIN
    EXECUTE 'SET LOCAL ROLE anon';
    PERFORM count(*) FROM public.brain_listing_text_champions;
  EXCEPTION WHEN insufficient_privilege THEN
    v_rejected := true;
  END;
  EXECUTE 'RESET ROLE';
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_listing_text_optimizer_selftest_FAILED: anon SELECT on champions was not denied';
  END IF;

  -- ---------------------------------------------------------------
  -- 3. Seeds
  -- ---------------------------------------------------------------
  SELECT s.act_type_enabled ->> 'ebay_listing_text_auto', s.daily_caps ->> 'ebay_listing_text_auto'
    INTO v_flag, v_cap
    FROM public.brain_settings s WHERE s.id = 1;
  IF v_flag IS NULL OR v_flag NOT IN ('true', 'false') THEN
    RAISE EXCEPTION 'brain_listing_text_optimizer_selftest_FAILED: act_type_enabled.ebay_listing_text_auto not seeded (%)', v_flag;
  END IF;
  IF v_cap IS NULL OR v_cap !~ '^\s*\d+\s*$' OR btrim(v_cap)::integer NOT BETWEEN 1 AND 5 THEN
    RAISE EXCEPTION 'brain_listing_text_optimizer_selftest_FAILED: daily_caps.ebay_listing_text_auto % not in 1..5', v_cap;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.brain_settings s
                  WHERE s.id = 1 AND s.act_type_enabled ? 'ebay_listing_text'
                    AND s.acts_enabled IS NOT NULL) THEN
    RAISE EXCEPTION 'brain_listing_text_optimizer_selftest_FAILED: manual ebay_listing_text flag or acts_enabled missing';
  END IF;

  -- ---------------------------------------------------------------
  -- 4. Constraints (fixtures roll back)
  -- ---------------------------------------------------------------
  SELECT p.id, COALESCE(NULLIF(btrim(p.code), ''), 'SELFTEST') INTO v_p, v_sku
    FROM public.products p ORDER BY p.created_at NULLS LAST LIMIT 1;
  IF v_p IS NULL THEN
    RAISE EXCEPTION 'brain_listing_text_optimizer_selftest_FAILED: no product row for fixtures';
  END IF;
  v_sku := 'SELFTEST-' || v_sku;

  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_listing_text_trials (product_id, sku, field, after_text, dedupe_key)
    VALUES (v_p, v_sku, 'ebay_title', repeat('x', 81), 'selftest:long');
  EXCEPTION WHEN check_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_listing_text_optimizer_selftest_FAILED: 81-char title accepted';
  END IF;

  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_listing_text_trials (product_id, sku, field, status, dedupe_key)
    VALUES (v_p, v_sku, 'ebay_title', 'refused', 'selftest:noreason');
  EXCEPTION WHEN check_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_listing_text_optimizer_selftest_FAILED: refused without reason accepted';
  END IF;

  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_listing_text_trials (product_id, sku, field, dedupe_key)
    VALUES (v_p, v_sku, 'ebay_price', 'selftest:badfield');
  EXCEPTION WHEN check_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_listing_text_optimizer_selftest_FAILED: non-text field accepted';
  END IF;

  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_listing_text_trials (product_id, sku, field, status, after_text, after_fingerprint, dedupe_key)
    VALUES (v_p, v_sku, 'ebay_title', 'live', 'Selftest title', 'fp-a', 'selftest:nowritten');
  EXCEPTION WHEN check_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_listing_text_optimizer_selftest_FAILED: live without written_at accepted';
  END IF;

  INSERT INTO public.brain_listing_text_trials (product_id, sku, field, kind, status, is_test,
                                                before_text, after_text, before_fingerprint, after_fingerprint,
                                                written_at, dedupe_key)
  VALUES (v_p, v_sku, 'ebay_title', 'forward', 'live', true,
          'Old selftest title', 'New selftest title', 'fp-old', 'fp-new', now(), 'selftest:fwd1');

  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_listing_text_trials (product_id, sku, field, kind, status, after_text, after_fingerprint,
                                                  written_at, dedupe_key)
    VALUES (v_p, v_sku, 'ebay_title', 'forward', 'written', 'New selftest title', 'fp-new', now(), 'selftest:fwd2');
  EXCEPTION WHEN unique_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_listing_text_optimizer_selftest_FAILED: same forward fingerprint written twice';
  END IF;

  -- A refused draft and a restore with the same fingerprint are allowed.
  INSERT INTO public.brain_listing_text_trials (product_id, sku, field, kind, status, refusal_reason,
                                                after_text, after_fingerprint, dedupe_key)
  VALUES (v_p, v_sku, 'ebay_title', 'forward', 'refused', 'lost_fingerprint',
          'New selftest title', 'fp-new', 'selftest:refused');
  INSERT INTO public.brain_listing_text_trials (product_id, sku, field, kind, role, status,
                                                after_text, after_fingerprint, written_at, dedupe_key)
  VALUES (v_p, v_sku, 'ebay_title', 'restore', 'restore', 'restored',
          'Old selftest title', 'fp-old', now(), 'selftest:restore');

  INSERT INTO public.brain_listing_text_champions (product_id, sku, field, champion_text, champion_fingerprint, profit_per_unit)
  VALUES (v_p, v_sku, 'ebay_title', 'New selftest title', 'fp-new', 4.25)
  ON CONFLICT (product_id, field) DO UPDATE SET champion_text = EXCLUDED.champion_text;

  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_listing_text_champions (product_id, sku, field, champion_text, champion_fingerprint)
    VALUES (v_p, v_sku, 'ebay_title', 'Other selftest title', 'fp-other');
  EXCEPTION WHEN unique_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_listing_text_optimizer_selftest_FAILED: two champions for one product and field';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.brain_listing_text_champions
                  WHERE product_id = v_p AND field = 'ebay_title'
                    AND next_challenge_at BETWEEN now() + interval '13 days' AND now() + interval '15 days') THEN
    -- Only enforced when the fixture created the row (an existing champion keeps its own date).
    IF NOT EXISTS (SELECT 1 FROM public.brain_listing_text_champions
                    WHERE product_id = v_p AND field = 'ebay_title' AND crowned_at < now()) THEN
      RAISE EXCEPTION 'brain_listing_text_optimizer_selftest_FAILED: default next_challenge_at is not 14 days';
    END IF;
  END IF;

  -- ---------------------------------------------------------------
  -- 5. RLS runtime
  -- ---------------------------------------------------------------
  PERFORM set_config('request.jwt.claims',
    json_build_object('sub', gen_random_uuid()::text, 'role', 'authenticated')::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  SELECT (SELECT count(*) FROM public.brain_listing_text_trials)
       + (SELECT count(*) FROM public.brain_listing_text_champions)
    INTO v_count;
  EXECUTE 'RESET ROLE';
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'brain_listing_text_optimizer_selftest_FAILED: signed-in non-admin sees % rows', v_count;
  END IF;

  PERFORM set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  EXECUTE 'SET LOCAL ROLE service_role';
  SELECT count(*) INTO v_count FROM public.brain_listing_text_trials WHERE sku = v_sku;
  EXECUTE 'RESET ROLE';
  IF v_count < 3 THEN
    RAISE EXCEPTION 'brain_listing_text_optimizer_selftest_FAILED: service role sees % fixture trials want 3', v_count;
  END IF;

  RAISE EXCEPTION 'brain_listing_text_optimizer_selftest_passed';
END
$selftest$;
