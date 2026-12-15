-- ================================================================
-- KK Brain SKU score accuracy — rolled-back SQL self-test
-- (brain/43-sku-score-accuracy phase 2)
-- Run AFTER supabase/migrations/20270228_brain_sku_score_accuracy.sql is
-- applied (gated phase 5), as postgres via:
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-sku-score-accuracy-selftest.sql \
--     --expect-error brain_sku_score_accuracy_selftest_passed
--
-- One DO block; EVERYTHING ROLLS BACK because it always ends with
--     RAISE EXCEPTION 'brain_sku_score_accuracy_selftest_passed'
-- Any other message is a failure; failures start with
--     brain_sku_score_accuracy_selftest_FAILED:
-- Synthetic score rows use sku "__selftest43__..."; the one real product
-- touched (seasonal_quiet flip) is rolled back with the block.
--
-- Asserts:
--   1. products.seasonal_quiet exists, boolean, NOT NULL, default false
--   2. setter: anon/PUBLIC lack EXECUTE; non-admin authenticated JWT gets
--      42501; service role and admin JWT succeed and the value sticks
--   3. heat view keeps plan 06 columns and has every plan 43 column
--   4. heat view pivots subscores / profit_orders / units_90d / gap /
--      days_of_cover / seasonal_quiet; gap 20 flags, gap 19.99 does not;
--      non-numeric why values read NULL instead of erroring
--   5. anon cannot SELECT the heat view or products.seasonal_quiet via view
-- ================================================================

DO $selftest$
DECLARE
  v_sku      text := '__selftest43__' || replace(gen_random_uuid()::text, '-', '');
  v_sku2     text := '__selftest43b_' || replace(gen_random_uuid()::text, '-', '');
  v_cv       text := '2026-12-v2';
  v_pid      uuid;
  v_orig     boolean;
  v_ret      boolean;
  v_bool     boolean;
  v_count    integer;
  v_rejected boolean;
  v_col      text;
  v_missing  text[] := ARRAY[]::text[];
BEGIN
  -- 1. column shape
  SELECT count(*) INTO v_count
    FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'products'
     AND column_name = 'seasonal_quiet' AND data_type = 'boolean'
     AND is_nullable = 'NO' AND column_default = 'false';
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'brain_sku_score_accuracy_selftest_FAILED: products.seasonal_quiet missing or not boolean NOT NULL DEFAULT false';
  END IF;

  -- 2. setter gating
  IF has_function_privilege('anon', 'public.brain_set_product_seasonal_quiet(uuid, boolean)', 'EXECUTE') THEN
    RAISE EXCEPTION 'brain_sku_score_accuracy_selftest_FAILED: anon can EXECUTE the setter';
  END IF;

  SELECT id, seasonal_quiet INTO v_pid, v_orig FROM public.products ORDER BY id LIMIT 1;
  IF v_pid IS NULL THEN
    RAISE EXCEPTION 'brain_sku_score_accuracy_selftest_FAILED: no products row to test the setter';
  END IF;

  PERFORM set_config('request.jwt.claims',
    json_build_object('role', 'authenticated', 'sub', gen_random_uuid()::text,
                      'app_metadata', json_build_object('is_admin', false))::text, true);
  v_rejected := false;
  BEGIN
    PERFORM public.brain_set_product_seasonal_quiet(v_pid, NOT v_orig);
  EXCEPTION WHEN insufficient_privilege THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_sku_score_accuracy_selftest_FAILED: non-admin authenticated JWT could set seasonal_quiet';
  END IF;

  PERFORM set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  v_ret := public.brain_set_product_seasonal_quiet(v_pid, true);
  SELECT seasonal_quiet INTO v_bool FROM public.products WHERE id = v_pid;
  IF v_ret IS DISTINCT FROM true OR v_bool IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'brain_sku_score_accuracy_selftest_FAILED: service role setter did not store true';
  END IF;

  PERFORM set_config('request.jwt.claims',
    json_build_object('role', 'authenticated', 'sub', gen_random_uuid()::text,
                      'app_metadata', json_build_object('is_admin', true))::text, true);
  v_ret := public.brain_set_product_seasonal_quiet(v_pid, false);
  SELECT seasonal_quiet INTO v_bool FROM public.products WHERE id = v_pid;
  IF v_ret IS DISTINCT FROM false OR v_bool IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'brain_sku_score_accuracy_selftest_FAILED: admin setter did not store false';
  END IF;

  v_rejected := false;
  BEGIN
    PERFORM public.brain_set_product_seasonal_quiet(gen_random_uuid(), true);
  EXCEPTION WHEN no_data_found THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_sku_score_accuracy_selftest_FAILED: setter accepted an unknown product id';
  END IF;

  -- back to service role, then seasonal_quiet = true for the pivot check
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  PERFORM public.brain_set_product_seasonal_quiet(v_pid, true);

  -- 3. heat view columns (plan 06 kept + plan 43 added)
  FOREACH v_col IN ARRAY ARRAY[
    'sku', 'product_id', 'product_name', 'ebay_status',
    'overall_score', 'overall_state', 'overall_confidence', 'overall_delta_7d',
    'overall_top_drag', 'overall_excluded_reason',
    'ebay_score', 'ebay_state', 'ebay_confidence', 'site_score', 'site_state',
    'site_confidence', 'amazon_state', 'is_virtual_bundle',
    'coefficients_version', 'computed_at',
    'overall_subscores', 'overall_profit_orders', 'overall_units_90d',
    'ebay_subscores', 'ebay_profit_orders', 'ebay_units_90d',
    'site_subscores', 'site_profit_orders', 'site_units_90d',
    'platform_gap', 'platform_gap_flag', 'days_of_cover', 'seasonal_quiet'
  ] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'v_brain_sku_scores_heat'
         AND column_name = v_col
    ) THEN
      v_missing := v_missing || v_col;
    END IF;
  END LOOP;
  IF array_length(v_missing, 1) IS NOT NULL THEN
    RAISE EXCEPTION 'brain_sku_score_accuracy_selftest_FAILED: v_brain_sku_scores_heat missing columns %', v_missing;
  END IF;

  -- 4. pivot values
  INSERT INTO public.brain_sku_scores
    (sku, product_id, platform, state, score, confidence, subscores, why, coefficients_version)
  VALUES
    (v_sku, v_pid, 'overall', 'scored', 62.00, 'medium',
       '{"profit": 70, "velocity": 55}'::jsonb,
       '{"profit_orders": 9, "units_90d": 14, "platform_gap": 20, "days_of_cover": 31.5, "top_drag": "velocity"}'::jsonb, v_cv),
    (v_sku, v_pid, 'ebay', 'scored', 70.00, 'medium',
       '{"profit": 80}'::jsonb, '{"profit_orders": 7, "units_90d": 11}'::jsonb, v_cv),
    (v_sku, v_pid, 'site', 'scored', 50.00, 'low',
       '{"profit": 40}'::jsonb, '{"profit_orders": 2, "units_90d": 3}'::jsonb, v_cv),
    (v_sku, v_pid, 'amazon', 'unscored', NULL, 'none', '{}'::jsonb, '{}'::jsonb, v_cv),
    (v_sku2, NULL, 'overall', 'scored', 40.00, 'low', '{}'::jsonb,
       '{"profit_orders": "n/a", "platform_gap": 19.99}'::jsonb, v_cv);

  SELECT count(*) INTO v_count FROM public.v_brain_sku_scores_heat
   WHERE sku = v_sku
     AND overall_subscores = '{"profit": 70, "velocity": 55}'::jsonb
     AND overall_profit_orders = 9 AND overall_units_90d = 14
     AND ebay_subscores = '{"profit": 80}'::jsonb
     AND ebay_profit_orders = 7 AND ebay_units_90d = 11
     AND site_subscores = '{"profit": 40}'::jsonb
     AND site_profit_orders = 2 AND site_units_90d = 3 AND site_confidence = 'low'
     AND platform_gap = 20 AND platform_gap_flag = true
     AND days_of_cover = 31.5
     AND seasonal_quiet = true
     AND amazon_state = 'unscored';
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'brain_sku_score_accuracy_selftest_FAILED: heat view plan 43 pivot values wrong';
  END IF;

  SELECT count(*) INTO v_count FROM public.v_brain_sku_scores_heat
   WHERE sku = v_sku2
     AND overall_profit_orders IS NULL
     AND platform_gap = 19.99 AND platform_gap_flag = false
     AND seasonal_quiet = false
     AND site_subscores IS NULL;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'brain_sku_score_accuracy_selftest_FAILED: gap < 20 or non-numeric why handling wrong';
  END IF;

  -- 5. anon locked out of the view
  IF has_table_privilege('anon', 'public.v_brain_sku_scores_heat', 'SELECT') THEN
    RAISE EXCEPTION 'brain_sku_score_accuracy_selftest_FAILED: anon can SELECT v_brain_sku_scores_heat';
  END IF;

  RAISE EXCEPTION 'brain_sku_score_accuracy_selftest_passed';
END
$selftest$;
