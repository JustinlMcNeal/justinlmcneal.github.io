-- ================================================================
-- KK Brain listing photo optimizer - rolled-back SQL self-test
-- (brain/51-listing-photo-optimizer phase 2; run in gated phase 5 after apply)
--
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-listing-photo-optimizer-selftest.sql --expect-error brain_listing_photo_optimizer_selftest_passed
--
-- One DO block, run as postgres. Nothing persists: the block always ends with
--   RAISE EXCEPTION 'brain_listing_photo_optimizer_selftest_passed'
-- Failures start with   brain_listing_photo_optimizer_selftest_FAILED:
-- Fixture rows exist only inside this transaction. No image, listing,
-- eBay or generator call.
--
-- Asserts:
--   1. shape: both tables, RLS on, forward-fingerprint unique and lost indexes,
--      admin SELECT and service ALL policies
--   2. grants: anon no privilege; authenticated read-only; service_role writes;
--      anon runtime SELECT denied
--   3. seeds: four channel flags present (site/amazon false, sync true),
--      daily_caps.image_auto 1..5
--   4. constraints: generated provenance refused; forbidden op (inpaint)
--      refused; non-JPEG refused; applied candidate without source_url or
--      edits refused; frozen coin SKUs refused; refused without reason
--      refused; written without written_at refused; same forward fingerprint
--      applied twice refused; refused draft with same fingerprint allowed;
--      one champion per product and channel
--   5. RLS runtime: signed-in non-admin sees 0 rows; service role sees them
-- ================================================================

DO $selftest$
DECLARE
  v_p        uuid;
  v_sku      text;
  v_count    integer;
  v_rejected boolean;
  v_tbl      text;
  v_coin     text;
  v_s        record;
  v_ok_edits jsonb := '[{"op":"crop","box":[0,0,0.9,0.9]},{"op":"jpeg_encode"}]'::jsonb;
BEGIN
  -- 1. Shape
  FOREACH v_tbl IN ARRAY ARRAY['public.brain_listing_photo_champions', 'public.brain_listing_photo_trials'] LOOP
    IF to_regclass(v_tbl) IS NULL THEN
      RAISE EXCEPTION 'brain_listing_photo_optimizer_selftest_FAILED: % missing', v_tbl;
    END IF;
    IF NOT (SELECT c.relrowsecurity FROM pg_class c WHERE c.oid = v_tbl::regclass) THEN
      RAISE EXCEPTION 'brain_listing_photo_optimizer_selftest_FAILED: RLS not enabled on %', v_tbl;
    END IF;
    SELECT count(*) INTO v_count FROM pg_policies pp
     WHERE pp.schemaname = 'public' AND pp.tablename = split_part(v_tbl, '.', 2)
       AND ((pp.cmd = 'SELECT' AND 'authenticated' = ANY (pp.roles))
         OR (pp.cmd = 'ALL' AND 'service_role' = ANY (pp.roles)));
    IF v_count <> 2 THEN
      RAISE EXCEPTION 'brain_listing_photo_optimizer_selftest_FAILED: % has % of 2 expected policies', v_tbl, v_count;
    END IF;
  END LOOP;
  IF to_regclass('public.brain_listing_photo_trials_forward_fp_uidx') IS NULL
     OR to_regclass('public.brain_listing_photo_trials_lost_fp_idx') IS NULL THEN
    RAISE EXCEPTION 'brain_listing_photo_optimizer_selftest_FAILED: trial indexes missing';
  END IF;

  -- 2. Grants
  FOREACH v_tbl IN ARRAY ARRAY['public.brain_listing_photo_champions', 'public.brain_listing_photo_trials'] LOOP
    IF has_table_privilege('anon', v_tbl, 'SELECT') OR has_table_privilege('anon', v_tbl, 'INSERT')
       OR has_table_privilege('anon', v_tbl, 'UPDATE') OR has_table_privilege('anon', v_tbl, 'DELETE') THEN
      RAISE EXCEPTION 'brain_listing_photo_optimizer_selftest_FAILED: anon has a privilege on %', v_tbl;
    END IF;
    IF has_table_privilege('authenticated', v_tbl, 'INSERT') OR has_table_privilege('authenticated', v_tbl, 'UPDATE')
       OR has_table_privilege('authenticated', v_tbl, 'DELETE') THEN
      RAISE EXCEPTION 'brain_listing_photo_optimizer_selftest_FAILED: authenticated can write %', v_tbl;
    END IF;
    IF NOT has_table_privilege('authenticated', v_tbl, 'SELECT') THEN
      RAISE EXCEPTION 'brain_listing_photo_optimizer_selftest_FAILED: authenticated (admin) cannot SELECT %', v_tbl;
    END IF;
    IF NOT (has_table_privilege('service_role', v_tbl, 'SELECT') AND has_table_privilege('service_role', v_tbl, 'INSERT')
            AND has_table_privilege('service_role', v_tbl, 'UPDATE')) THEN
      RAISE EXCEPTION 'brain_listing_photo_optimizer_selftest_FAILED: service_role cannot write %', v_tbl;
    END IF;
  END LOOP;

  v_rejected := false;
  BEGIN
    EXECUTE 'SET LOCAL ROLE anon';
    PERFORM count(*) FROM public.brain_listing_photo_trials;
  EXCEPTION WHEN insufficient_privilege THEN v_rejected := true;
  END;
  EXECUTE 'RESET ROLE';
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_listing_photo_optimizer_selftest_FAILED: anon SELECT on trials was not denied';
  END IF;

  -- 3. Seeds
  SELECT s.act_type_enabled ->> 'image_optimize_ebay'       AS ebay,
         s.act_type_enabled ->> 'image_optimize_site'       AS site,
         s.act_type_enabled ->> 'image_optimize_amazon'     AS amazon,
         s.act_type_enabled ->> 'image_sync_site_from_ebay' AS sync,
         s.daily_caps ->> 'image_auto'                      AS cap
    INTO v_s FROM public.brain_settings s WHERE s.id = 1;
  IF v_s.ebay IS NULL OR v_s.ebay NOT IN ('true', 'false') THEN
    RAISE EXCEPTION 'brain_listing_photo_optimizer_selftest_FAILED: image_optimize_ebay not seeded (%)', v_s.ebay;
  END IF;
  IF v_s.site IS DISTINCT FROM 'false' OR v_s.amazon IS DISTINCT FROM 'false' THEN
    RAISE EXCEPTION 'brain_listing_photo_optimizer_selftest_FAILED: site/amazon photo flags not false (%, %)', v_s.site, v_s.amazon;
  END IF;
  IF v_s.sync IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'brain_listing_photo_optimizer_selftest_FAILED: image_sync_site_from_ebay not true (%)', v_s.sync;
  END IF;
  IF v_s.cap IS NULL OR v_s.cap !~ '^\s*\d+\s*$' OR btrim(v_s.cap)::integer NOT BETWEEN 1 AND 5 THEN
    RAISE EXCEPTION 'brain_listing_photo_optimizer_selftest_FAILED: daily_caps.image_auto % not in 1..5', v_s.cap;
  END IF;

  -- 4. Constraints (fixtures roll back)
  SELECT p.id, COALESCE(NULLIF(btrim(p.code), ''), 'X') INTO v_p, v_sku
    FROM public.products p ORDER BY p.created_at NULLS LAST LIMIT 1;
  IF v_p IS NULL THEN
    RAISE EXCEPTION 'brain_listing_photo_optimizer_selftest_FAILED: no product row for fixtures';
  END IF;
  v_sku := 'SELFTEST-' || v_sku;

  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_listing_photo_trials (product_id, sku, provenance, dedupe_key)
    VALUES (v_p, v_sku, 'generated', 'selftest:generated');
  EXCEPTION WHEN check_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN RAISE EXCEPTION 'brain_listing_photo_optimizer_selftest_FAILED: generated provenance accepted'; END IF;

  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_listing_photo_trials (product_id, sku, edit_list, dedupe_key)
    VALUES (v_p, v_sku, '[{"op":"crop"},{"op":"inpaint"}]'::jsonb, 'selftest:inpaint');
  EXCEPTION WHEN check_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN RAISE EXCEPTION 'brain_listing_photo_optimizer_selftest_FAILED: forbidden edit op accepted'; END IF;

  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_listing_photo_trials (product_id, sku, edit_list, dedupe_key)
    VALUES (v_p, v_sku, '[{"op":"background_replace"}]'::jsonb, 'selftest:bg');
  EXCEPTION WHEN check_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN RAISE EXCEPTION 'brain_listing_photo_optimizer_selftest_FAILED: background replacement accepted'; END IF;

  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_listing_photo_trials (product_id, sku, output_format, dedupe_key)
    VALUES (v_p, v_sku, 'png', 'selftest:png');
  EXCEPTION WHEN check_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN RAISE EXCEPTION 'brain_listing_photo_optimizer_selftest_FAILED: non-JPEG output accepted'; END IF;

  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_listing_photo_trials (product_id, sku, kind, edit_type, status, edit_list, output_format,
                                                   after_fingerprint, written_at, dedupe_key)
    VALUES (v_p, v_sku, 'forward', 'crop', 'live', v_ok_edits, 'jpeg', 'fp-nosrc', now(), 'selftest:nosource');
  EXCEPTION WHEN check_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN RAISE EXCEPTION 'brain_listing_photo_optimizer_selftest_FAILED: applied candidate without source_url accepted'; END IF;

  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_listing_photo_trials (product_id, sku, kind, edit_type, status, source_url, output_format,
                                                   after_fingerprint, written_at, dedupe_key)
    VALUES (v_p, v_sku, 'forward', 'crop', 'live', 'https://example.invalid/a.jpg', 'jpeg', 'fp-noedit', now(), 'selftest:noedits');
  EXCEPTION WHEN check_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN RAISE EXCEPTION 'brain_listing_photo_optimizer_selftest_FAILED: applied candidate without edits accepted'; END IF;

  FOREACH v_coin IN ARRAY ARRAY['KK-0025', 'KK-0034', 'KK-0034B', 'KK-0054', 'kk-0025'] LOOP
    v_rejected := false;
    BEGIN
      INSERT INTO public.brain_listing_photo_trials (product_id, sku, dedupe_key)
      VALUES (v_p, v_coin, 'selftest:coin:' || v_coin);
    EXCEPTION WHEN check_violation THEN v_rejected := true;
    END;
    IF NOT v_rejected THEN RAISE EXCEPTION 'brain_listing_photo_optimizer_selftest_FAILED: frozen coin % accepted on trials', v_coin; END IF;
    v_rejected := false;
    BEGIN
      INSERT INTO public.brain_listing_photo_champions (product_id, sku, channel, champion_urls, champion_fingerprint)
      VALUES (v_p, v_coin, 'site', ARRAY['https://example.invalid/c.jpg'], 'fp-coin');
    EXCEPTION WHEN check_violation THEN v_rejected := true;
    END;
    IF NOT v_rejected THEN RAISE EXCEPTION 'brain_listing_photo_optimizer_selftest_FAILED: frozen coin % accepted on champions', v_coin; END IF;
  END LOOP;

  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_listing_photo_trials (product_id, sku, status, dedupe_key)
    VALUES (v_p, v_sku, 'refused', 'selftest:noreason');
  EXCEPTION WHEN check_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN RAISE EXCEPTION 'brain_listing_photo_optimizer_selftest_FAILED: refused without reason accepted'; END IF;

  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_listing_photo_trials (product_id, sku, kind, role, status, dedupe_key)
    VALUES (v_p, v_sku, 'restore', 'restore', 'restored', 'selftest:nowritten');
  EXCEPTION WHEN check_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN RAISE EXCEPTION 'brain_listing_photo_optimizer_selftest_FAILED: restored without written_at accepted'; END IF;

  INSERT INTO public.brain_listing_photo_trials (product_id, sku, channel, kind, edit_type, status, is_test,
                                                 source_url, edit_list, output_format,
                                                 before_urls, after_urls, before_fingerprint, after_fingerprint,
                                                 written_at, dedupe_key)
  VALUES (v_p, v_sku, 'ebay', 'forward', 'crop', 'live', true,
          'https://example.invalid/a.jpg', v_ok_edits, 'jpeg',
          ARRAY['https://example.invalid/a.jpg'], ARRAY['https://example.invalid/a.jpg'], 'fp-old', 'fp-new',
          now(), 'selftest:fwd1');

  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_listing_photo_trials (product_id, sku, channel, kind, edit_type, status,
                                                   source_url, edit_list, output_format, after_fingerprint,
                                                   written_at, dedupe_key)
    VALUES (v_p, v_sku, 'ebay', 'forward', 'crop', 'written',
            'https://example.invalid/a.jpg', v_ok_edits, 'jpeg', 'fp-new', now(), 'selftest:fwd2');
  EXCEPTION WHEN unique_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN RAISE EXCEPTION 'brain_listing_photo_optimizer_selftest_FAILED: same forward fingerprint applied twice'; END IF;

  -- A refused draft, a site copy and a restore with the same fingerprint are allowed.
  INSERT INTO public.brain_listing_photo_trials (product_id, sku, kind, status, refusal_reason, after_fingerprint, dedupe_key)
  VALUES (v_p, v_sku, 'forward', 'refused', 'lost_fingerprint', 'fp-new', 'selftest:refused');
  INSERT INTO public.brain_listing_photo_trials (product_id, sku, channel, kind, role, status, after_urls, after_fingerprint,
                                                 written_at, dedupe_key)
  VALUES (v_p, v_sku, 'site', 'site_copy', 'copy', 'written', ARRAY['https://example.invalid/a.jpg'], 'fp-new',
          now(), 'selftest:sitecopy');
  INSERT INTO public.brain_listing_photo_trials (product_id, sku, kind, role, status, after_urls, after_fingerprint,
                                                 written_at, dedupe_key)
  VALUES (v_p, v_sku, 'restore', 'restore', 'restored', ARRAY['https://example.invalid/a.jpg'], 'fp-old',
          now(), 'selftest:restore');

  INSERT INTO public.brain_listing_photo_champions (product_id, sku, channel, champion_urls, champion_fingerprint, profit_per_unit)
  VALUES (v_p, v_sku, 'ebay', ARRAY['https://example.invalid/a.jpg'], 'fp-new', 4.25)
  ON CONFLICT (product_id, channel) DO UPDATE SET champion_fingerprint = EXCLUDED.champion_fingerprint;

  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_listing_photo_champions (product_id, sku, channel, champion_urls, champion_fingerprint)
    VALUES (v_p, v_sku, 'ebay', ARRAY['https://example.invalid/b.jpg'], 'fp-other');
  EXCEPTION WHEN unique_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN RAISE EXCEPTION 'brain_listing_photo_optimizer_selftest_FAILED: two champions for one product and channel'; END IF;

  -- 5. RLS runtime
  PERFORM set_config('request.jwt.claims',
    json_build_object('sub', gen_random_uuid()::text, 'role', 'authenticated')::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  SELECT (SELECT count(*) FROM public.brain_listing_photo_trials)
       + (SELECT count(*) FROM public.brain_listing_photo_champions)
    INTO v_count;
  EXECUTE 'RESET ROLE';
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'brain_listing_photo_optimizer_selftest_FAILED: signed-in non-admin sees % rows', v_count;
  END IF;

  PERFORM set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  EXECUTE 'SET LOCAL ROLE service_role';
  SELECT count(*) INTO v_count FROM public.brain_listing_photo_trials WHERE sku = v_sku;
  EXECUTE 'RESET ROLE';
  IF v_count < 4 THEN
    RAISE EXCEPTION 'brain_listing_photo_optimizer_selftest_FAILED: service role sees % fixture trials want 4', v_count;
  END IF;

  RAISE EXCEPTION 'brain_listing_photo_optimizer_selftest_passed';
END
$selftest$;
