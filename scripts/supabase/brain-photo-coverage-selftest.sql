-- ================================================================
-- KK Brain listing photo coverage - rolled-back SQL selftest
-- (brain/68-listing-photo-coverage phase 3)
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-photo-coverage-selftest.sql --expect-error brain_photo_coverage_selftest_passed
-- ================================================================

DO $selftest$
DECLARE
  v_p        uuid;
  v_rejected boolean;
  v_tbl      text;
  v_s        record;
BEGIN
  -- 1. Shape & RLS
  FOREACH v_tbl IN ARRAY ARRAY[
    'public.brain_photo_labels',
    'public.brain_photo_shot_overrides',
    'public.brain_photo_coverage'
  ] LOOP
    IF to_regclass(v_tbl) IS NULL THEN
      RAISE EXCEPTION 'brain_photo_coverage_selftest_FAILED: % missing', v_tbl;
    END IF;
    IF NOT (SELECT c.relrowsecurity FROM pg_class c WHERE c.oid = v_tbl::regclass) THEN
      RAISE EXCEPTION 'brain_photo_coverage_selftest_FAILED: RLS off on %', v_tbl;
    END IF;
    IF has_table_privilege('anon', v_tbl, 'SELECT')
       OR has_table_privilege('anon', v_tbl, 'INSERT')
       OR has_table_privilege('anon', v_tbl, 'UPDATE')
       OR has_table_privilege('anon', v_tbl, 'DELETE') THEN
      RAISE EXCEPTION 'brain_photo_coverage_selftest_FAILED: anon has privilege on %', v_tbl;
    END IF;
  END LOOP;

  -- Coverage table must be read-only for authenticated
  IF has_table_privilege('authenticated', 'public.brain_photo_coverage', 'INSERT')
     OR has_table_privilege('authenticated', 'public.brain_photo_coverage', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.brain_photo_coverage', 'DELETE') THEN
    RAISE EXCEPTION 'brain_photo_coverage_selftest_FAILED: authenticated can write brain_photo_coverage';
  END IF;

  -- Labels & overrides allow admin SELECT/INSERT/UPDATE but not DELETE
  IF has_table_privilege('authenticated', 'public.brain_photo_labels', 'DELETE')
     OR has_table_privilege('authenticated', 'public.brain_photo_shot_overrides', 'DELETE') THEN
    RAISE EXCEPTION 'brain_photo_coverage_selftest_FAILED: authenticated can DELETE labels/overrides';
  END IF;

  -- 2. Seeds
  SELECT act_type_enabled ->> 'photo_coverage_ebay' AS flag,
         (daily_caps ->> 'photo_coverage')::int AS cap
    INTO v_s
    FROM public.brain_settings WHERE id = 1;
  IF v_s.flag IS NULL OR v_s.cap IS NULL OR v_s.cap < 1 THEN
    RAISE EXCEPTION 'brain_photo_coverage_selftest_FAILED: seeds missing (flag=%, cap=%)', v_s.flag, v_s.cap;
  END IF;

  -- Pick an existing product for FK fixture tests
  SELECT id INTO v_p FROM public.products LIMIT 1;
  IF v_p IS NULL THEN
    RAISE EXCEPTION 'brain_photo_coverage_selftest_FAILED: no product row for fixture';
  END IF;

  -- 3. Valid inserts
  INSERT INTO public.brain_photo_labels (product_id, live_url, shot_type, origin, label_source, confidence, confirmed_at)
  VALUES (v_p, 'https://example.test/selftest-main.jpg', 'main', 'real', 'agent', 0.950, now());

  INSERT INTO public.brain_photo_shot_overrides (product_id, shot_type, not_applicable)
  VALUES (v_p, 'packaging', true)
  ON CONFLICT (product_id, shot_type) DO UPDATE SET not_applicable = true;

  INSERT INTO public.brain_photo_coverage (product_id, checked_on, product_type, live_count, slot_max, required, present, missing, unlabeled, score, queued)
  VALUES (v_p, DATE '2099-01-01', 'charms_keychains', 3, 24, 7, 3, ARRAY['back','detail_primary','scale','included_items'], 0, 0.4286, 0);

  -- 4. CHECK refusals
  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_photo_labels (product_id, live_url, shot_type, origin, label_source, confidence)
    VALUES (v_p, 'https://example.test/bad-shot.jpg', 'not_a_shot', 'real', 'agent', 0.9);
  EXCEPTION WHEN check_violation THEN v_rejected := true; END;
  IF NOT v_rejected THEN RAISE EXCEPTION 'brain_photo_coverage_selftest_FAILED: bad shot_type accepted'; END IF;

  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_photo_labels (product_id, live_url, shot_type, origin, label_source, confidence)
    VALUES (v_p, 'https://example.test/bad-origin.jpg', 'back', 'ai_magic', 'agent', 0.9);
  EXCEPTION WHEN check_violation THEN v_rejected := true; END;
  IF NOT v_rejected THEN RAISE EXCEPTION 'brain_photo_coverage_selftest_FAILED: bad origin accepted'; END IF;

  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_photo_coverage (product_id, checked_on, product_type, live_count, slot_max, required, present, score)
    VALUES (v_p, DATE '2099-01-02', 'unknown_type', 1, 24, 5, 1, 0.2);
  EXCEPTION WHEN check_violation THEN v_rejected := true; END;
  IF NOT v_rejected THEN RAISE EXCEPTION 'brain_photo_coverage_selftest_FAILED: bad product_type accepted'; END IF;

  -- Roll back everything cleanly
  RAISE EXCEPTION 'brain_photo_coverage_selftest_passed';
END;
$selftest$;
