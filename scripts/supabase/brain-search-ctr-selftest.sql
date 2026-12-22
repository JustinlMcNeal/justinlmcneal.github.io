-- ================================================================
-- KK Brain search-CTR self-test (brain/70-smart-ctr-and-nonblocking-multibuy phase 2)
-- Run only after 20270258_brain_search_ctr_benchmark.sql is applied:
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-search-ctr-selftest.sql --expect-error brain_search_ctr_selftest_passed
-- Every write here is undone: the block always ends in
-- RAISE EXCEPTION 'brain_search_ctr_selftest_passed', which rolls back.
-- Fixture: 6 fake active products in a fake category with fake listing
-- ids, plus traffic rows. No eBay call, no real row changed.
-- ================================================================
DO $selftest$
DECLARE
  v_today date := (now() AT TIME ZONE 'America/New_York')::date;
  v_cat   text := 'selftest70_cat';
  v_n     int;
  v_b     boolean;
  v_p75   numeric;
  v_pool  numeric;
  v_ok    boolean;
  r       record;
BEGIN
  -- 1) Objects, RLS, config seed.
  IF to_regclass('public.brain_ctr_benchmark_config') IS NULL
     OR to_regclass('public.v_brain_search_ctr_30d') IS NULL
     OR to_regclass('public.v_brain_search_ctr_benchmark') IS NULL THEN
    RAISE EXCEPTION 'selftest_fail: migration 20270258 objects missing';
  END IF;
  IF NOT (SELECT c.relrowsecurity FROM pg_class c WHERE c.oid = 'public.brain_ctr_benchmark_config'::regclass) THEN
    RAISE EXCEPTION 'selftest_fail: RLS off on brain_ctr_benchmark_config';
  END IF;
  IF has_table_privilege('anon', 'public.brain_ctr_benchmark_config', 'SELECT')
     OR has_table_privilege('anon', 'public.v_brain_search_ctr_30d', 'SELECT')
     OR has_table_privilege('anon', 'public.v_brain_search_ctr_benchmark', 'SELECT') THEN
    RAISE EXCEPTION 'selftest_fail: anon can read plan 70 objects';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'brain_listing_diagnoses' AND column_name = 'priority_score'
  ) THEN
    RAISE EXCEPTION 'selftest_fail: brain_listing_diagnoses.priority_score missing';
  END IF;

  -- Reset the row to defaults inside this rolled-back transaction.
  DELETE FROM public.brain_ctr_benchmark_config;
  INSERT INTO public.brain_ctr_benchmark_config (id) VALUES (1);
  SELECT (min_search_days = 7 AND min_search_impressions = 200 AND bayes_prior_impressions = 100
          AND ctr_floor_start = 0.015 AND ctr_floor_target = 0.020 AND zero_sales_min_views = 10
          AND ctr_exhaust_window_days = 90 AND ctr_exhaust_max_fails = 2 AND ctr_floor_ramp = 0.6
          AND min_category_listings = 4 AND search_window_days = 30 AND priority_funnel_weight = 1)
    INTO v_ok FROM public.brain_ctr_benchmark_config WHERE id = 1;
  IF v_ok IS NOT TRUE THEN
    RAISE EXCEPTION 'selftest_fail: config defaults wrong';
  END IF;

  -- 2) CHECKs: second row and out-of-range values are refused.
  BEGIN
    INSERT INTO public.brain_ctr_benchmark_config (id) VALUES (2);
    RAISE EXCEPTION 'selftest_fail: second config row accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    UPDATE public.brain_ctr_benchmark_config SET ctr_floor_target = 0.010 WHERE id = 1;
    RAISE EXCEPTION 'selftest_fail: floor target below start accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    UPDATE public.brain_ctr_benchmark_config SET min_search_impressions = 0 WHERE id = 1;
    RAISE EXCEPTION 'selftest_fail: min_search_impressions 0 accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  -- 3) Fixture products (fake listing ids, fake category).
  --    st70_a..d: 8 days x 250 search imp, views 1/2/3/5  -> usable
  --    st70_e   : 8 days, 150 imp total                    -> under 200
  --    st70_f   : 6 days, 300 imp total                    -> under 7 days
  INSERT INTO public.products (slug, name, price, code, is_active, ebay_status, ebay_listing_id, ebay_category_id, ebay_do_not_list)
  SELECT 'selftest70-' || x, 'Selftest 70 ' || x, 10, 'ST70-' || upper(x), true, 'active', 'st70_' || x, v_cat, false
  FROM unnest(ARRAY['a','b','c','d','e','f']) AS x;

  INSERT INTO public.brain_ebay_listing_traffic (listing_id, product_code, metric_date, impressions, views, transactions, search_impressions, search_views)
  SELECT f.lid, 'ST70-' || upper(substr(f.lid, 6)), v_today - 1 - d, 0, 0, 0,
         CASE WHEN d = 0 THEN f.imp - (f.days - 1) * (f.imp / f.days) ELSE f.imp / f.days END,
         CASE WHEN d = 0 THEN f.views ELSE 0 END
  FROM (VALUES ('st70_a', 8, 250, 1), ('st70_b', 8, 250, 2), ('st70_c', 8, 250, 3),
               ('st70_d', 8, 250, 5), ('st70_e', 8, 150, 1), ('st70_f', 6, 300, 6)
       ) AS f(lid, days, imp, views)
  CROSS JOIN LATERAL generate_series(0, f.days - 1) AS d;

  -- A row with NULL search metrics and one outside the window never count.
  INSERT INTO public.brain_ebay_listing_traffic (listing_id, product_code, metric_date, impressions, views, transactions, search_impressions, search_views)
  VALUES ('st70_e', 'ST70-E', v_today - 20, 0, 0, 0, NULL, NULL),
         ('st70_e', 'ST70-E', v_today - 40, 0, 0, 0, 999, 99);

  -- 4) Per-listing view.
  FOR r IN SELECT * FROM public.v_brain_search_ctr_30d WHERE ebay_category_id = v_cat ORDER BY listing_id LOOP
    IF r.listing_id IN ('st70_a','st70_b','st70_c','st70_d') THEN
      IF NOT (r.usable AND r.search_impressions_30d = 250 AND r.search_days = 8) THEN
        RAISE EXCEPTION 'selftest_fail: % should be usable (imp %, days %)', r.listing_id, r.search_impressions_30d, r.search_days;
      END IF;
    ELSIF r.listing_id = 'st70_e' THEN
      IF r.usable OR r.search_impressions_30d <> 150 OR r.search_days <> 8 THEN
        RAISE EXCEPTION 'selftest_fail: st70_e under 200 must not be usable (imp %, days %)', r.search_impressions_30d, r.search_days;
      END IF;
    ELSIF r.listing_id = 'st70_f' THEN
      IF r.usable OR r.search_days <> 6 THEN
        RAISE EXCEPTION 'selftest_fail: st70_f with 6 days must not be usable';
      END IF;
    END IF;
  END LOOP;
  SELECT count(*) INTO v_n FROM public.v_brain_search_ctr_30d WHERE ebay_category_id = v_cat;
  IF v_n <> 6 THEN
    RAISE EXCEPTION 'selftest_fail: expected 6 fixture listings, got %', v_n;
  END IF;
  SELECT search_ctr_30d INTO v_p75 FROM public.v_brain_search_ctr_30d WHERE listing_id = 'st70_d';
  IF v_p75 <> 0.02 THEN
    RAISE EXCEPTION 'selftest_fail: raw search CTR st70_d expected 0.02, got %', v_p75;
  END IF;

  -- 5) Category benchmark: 4 usable -> meets_min; p75 of
  --    {0.004, 0.008, 0.012, 0.020} = 0.014; pooled = 11 / 1000 = 0.011.
  SELECT listing_count, p75_search_ctr, pooled_search_ctr, meets_min
    INTO v_n, v_p75, v_pool, v_b
  FROM public.v_brain_search_ctr_benchmark
  WHERE basis = 'category' AND group_key = v_cat;
  IF v_n <> 4 OR v_p75 <> 0.014 OR v_pool <> 0.011 OR v_b IS NOT TRUE THEN
    RAISE EXCEPTION 'selftest_fail: category benchmark wrong (n %, p75 %, pooled %, meets %)', v_n, v_p75, v_pool, v_b;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.v_brain_search_ctr_benchmark WHERE basis = 'store' AND group_key = 'store' AND listing_count >= 4) THEN
    RAISE EXCEPTION 'selftest_fail: store benchmark row missing or too small';
  END IF;

  -- 6) Thresholds come from the config row, not code.
  UPDATE public.brain_ctr_benchmark_config SET min_category_listings = 5 WHERE id = 1;
  SELECT meets_min INTO v_b FROM public.v_brain_search_ctr_benchmark WHERE basis = 'category' AND group_key = v_cat;
  IF v_b IS NOT FALSE THEN
    RAISE EXCEPTION 'selftest_fail: min_category_listings 5 should fail 4 usable';
  END IF;
  UPDATE public.brain_ctr_benchmark_config SET min_search_impressions = 150 WHERE id = 1;
  SELECT usable INTO v_b FROM public.v_brain_search_ctr_30d WHERE listing_id = 'st70_e';
  IF v_b IS NOT TRUE THEN
    RAISE EXCEPTION 'selftest_fail: min_search_impressions 150 should make st70_e usable';
  END IF;

  -- 7) No config row: views fall back to code defaults (200 / 7 / 4).
  DELETE FROM public.brain_ctr_benchmark_config;
  SELECT usable INTO v_b FROM public.v_brain_search_ctr_30d WHERE listing_id = 'st70_e';
  IF v_b IS NOT FALSE THEN
    RAISE EXCEPTION 'selftest_fail: missing config should default to 200 impressions';
  END IF;
  SELECT meets_min INTO v_b FROM public.v_brain_search_ctr_benchmark WHERE basis = 'category' AND group_key = v_cat;
  IF v_b IS NOT TRUE THEN
    RAISE EXCEPTION 'selftest_fail: missing config should default to 4 category listings';
  END IF;

  -- 8) Do-not-list listing drops out of the views.
  UPDATE public.products SET ebay_do_not_list = true WHERE ebay_listing_id = 'st70_d';
  IF EXISTS (SELECT 1 FROM public.v_brain_search_ctr_30d WHERE listing_id = 'st70_d') THEN
    RAISE EXCEPTION 'selftest_fail: do-not-list listing present in v_brain_search_ctr_30d';
  END IF;

  RAISE EXCEPTION 'brain_search_ctr_selftest_passed';
END
$selftest$;
