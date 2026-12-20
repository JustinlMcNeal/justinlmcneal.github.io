-- ================================================================
-- KK Brain data-based experiment stops - rolled-back SQL self-test
-- (brain/67-data-based-experiment-stops phase 2, old phase 3; run in gated
-- phase 5 after apply)
--
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-experiment-data-stops-selftest.sql --expect-error brain_experiment_data_stops_selftest_passed
--
-- One DO block, run as postgres. Nothing persists: the block always ends with
--   RAISE EXCEPTION 'brain_experiment_data_stops_selftest_passed'
-- Failures start with   brain_experiment_data_stops_selftest_FAILED:
-- Fixture rows exist only inside this transaction. No listing is touched.
--
-- Asserts:
--   1. new columns exist with expected types; rules_version default 1 NOT NULL
--   2. CHECKs reject rules_version 3, unknown step, unknown metric, negative progress
--   3. view security_invoker = true; keeps plan 45 columns; has new columns,
--      pct_to_target, days_to_cap
--   4. grants: anon no SELECT on view or table; authenticated SELECT on view;
--      RLS enabled; admin SELECT + service ALL policies present
--   5. fixture v2 row: pct_to_target 57.5 for 23 of 40; days_to_cap from cap_ends_at
--   6. v1 row reads rules_version 1 and NULL progress fields
-- ================================================================

DO $selftest$
DECLARE
  v_sku_a text := 'KK-SELFTEST67-A-' || substr(md5(random()::text), 1, 6);
  v_sku_b text := 'KK-SELFTEST67-B-' || substr(md5(random()::text), 1, 6);
  v_a uuid; v_b uuid;
  v_today date := (now() AT TIME ZONE 'America/New_York')::date;
  v_opts text[];
  v_r record;
  v_missing text;
  v_def text;
  v_rejected int := 0;
BEGIN
  -- 1. columns
  SELECT string_agg(c, ',') INTO v_missing
    FROM unnest(ARRAY['rules_version','funnel_step','stop_metric','sample_target','sample_progress',
                      'min_ends_at','cap_ends_at','comparison']) AS c
   WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns
                      WHERE table_schema = 'public' AND table_name = 'brain_experiments' AND column_name = c);
  IF v_missing IS NOT NULL THEN
    RAISE EXCEPTION 'brain_experiment_data_stops_selftest_FAILED: missing columns %', v_missing;
  END IF;
  SELECT column_default INTO v_def FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'brain_experiments' AND column_name = 'rules_version' AND is_nullable = 'NO';
  IF v_def IS NULL OR v_def NOT LIKE '1%' THEN
    RAISE EXCEPTION 'brain_experiment_data_stops_selftest_FAILED: rules_version default % want 1 NOT NULL', v_def;
  END IF;

  -- 3. view
  SELECT reloptions INTO v_opts FROM pg_class WHERE oid = 'public.v_brain_experiments_active'::regclass;
  IF v_opts IS NULL OR NOT ('security_invoker=true' = ANY (v_opts)) THEN
    RAISE EXCEPTION 'brain_experiment_data_stops_selftest_FAILED: view security_invoker not true (%)', v_opts;
  END IF;
  SELECT string_agg(c, ',') INTO v_missing
    FROM unnest(ARRAY['id','sku','platform','lever','status','closed_reason','started_at','window_ends_at',
                      'policy_flags','days_in','days_left','is_due','proposal_age_days',
                      'rules_version','funnel_step','stop_metric','sample_target','sample_progress',
                      'min_ends_at','cap_ends_at','comparison','pct_to_target','days_to_cap']) AS c
   WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns
                      WHERE table_schema = 'public' AND table_name = 'v_brain_experiments_active' AND column_name = c);
  IF v_missing IS NOT NULL THEN
    RAISE EXCEPTION 'brain_experiment_data_stops_selftest_FAILED: view missing columns %', v_missing;
  END IF;

  -- 4. grants / RLS
  IF has_table_privilege('anon', 'public.v_brain_experiments_active', 'SELECT')
     OR has_table_privilege('anon', 'public.brain_experiments', 'SELECT') THEN
    RAISE EXCEPTION 'brain_experiment_data_stops_selftest_FAILED: anon can SELECT';
  END IF;
  IF NOT has_table_privilege('authenticated', 'public.v_brain_experiments_active', 'SELECT') THEN
    RAISE EXCEPTION 'brain_experiment_data_stops_selftest_FAILED: authenticated cannot SELECT the view';
  END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.brain_experiments'::regclass) THEN
    RAISE EXCEPTION 'brain_experiment_data_stops_selftest_FAILED: RLS disabled';
  END IF;
  IF (SELECT count(*) FROM pg_policies WHERE schemaname = 'public' AND tablename = 'brain_experiments'
        AND policyname IN ('brain_experiments_admin_select', 'brain_experiments_service_role_all')) <> 2 THEN
    RAISE EXCEPTION 'brain_experiment_data_stops_selftest_FAILED: expected policies missing';
  END IF;

  -- 5. v2 fixture
  INSERT INTO public.brain_experiments (sku, platform, lever, change_text, status, is_test)
  VALUES (v_sku_a, 'ebay', 'title', 'title: plan67 selftest', 'proposed', false)
  RETURNING id INTO v_a;
  UPDATE public.brain_experiments
     SET status = 'active',
         started_at = ((v_today - 9)::timestamp + time '12:00') AT TIME ZONE 'America/New_York',
         window_days = 14,
         window_ends_at = ((v_today + 21)::timestamp + time '12:00') AT TIME ZONE 'America/New_York',
         rules_version = 2, funnel_step = 'click', stop_metric = 'clicks',
         sample_target = 40, sample_progress = 23,
         min_ends_at = ((v_today - 2)::timestamp + time '12:00') AT TIME ZONE 'America/New_York',
         cap_ends_at = ((v_today + 21)::timestamp + time '12:00') AT TIME ZONE 'America/New_York',
         comparison = '{"basis":"none"}'::jsonb
   WHERE id = v_a;

  SELECT * INTO v_r FROM public.v_brain_experiments_active WHERE id = v_a;
  IF NOT FOUND OR v_r.rules_version <> 2 OR v_r.pct_to_target IS DISTINCT FROM 57.5
     OR v_r.days_in IS DISTINCT FROM 9 OR v_r.days_to_cap IS DISTINCT FROM 21 THEN
    RAISE EXCEPTION 'brain_experiment_data_stops_selftest_FAILED: v2 fixture version % pct % days_in % days_to_cap % want 2/57.5/9/21',
      v_r.rules_version, v_r.pct_to_target, v_r.days_in, v_r.days_to_cap;
  END IF;

  -- 6. v1 fixture
  INSERT INTO public.brain_experiments (sku, platform, lever, change_text, status, is_test)
  VALUES (v_sku_b, 'ebay', 'price', 'price: plan67 selftest', 'proposed', false)
  RETURNING id INTO v_b;
  SELECT * INTO v_r FROM public.v_brain_experiments_active WHERE id = v_b;
  IF NOT FOUND OR v_r.rules_version <> 1 OR v_r.pct_to_target IS NOT NULL OR v_r.days_to_cap IS NOT NULL THEN
    RAISE EXCEPTION 'brain_experiment_data_stops_selftest_FAILED: v1 fixture version % pct % cap %', v_r.rules_version, v_r.pct_to_target, v_r.days_to_cap;
  END IF;

  -- 2. CHECK rejections
  BEGIN
    UPDATE public.brain_experiments SET rules_version = 3 WHERE id = v_b;
  EXCEPTION WHEN check_violation THEN v_rejected := v_rejected + 1;
  END;
  BEGIN
    UPDATE public.brain_experiments SET funnel_step = 'profit' WHERE id = v_b;
  EXCEPTION WHEN check_violation THEN v_rejected := v_rejected + 1;
  END;
  BEGIN
    UPDATE public.brain_experiments SET stop_metric = 'sales' WHERE id = v_b;
  EXCEPTION WHEN check_violation THEN v_rejected := v_rejected + 1;
  END;
  BEGIN
    UPDATE public.brain_experiments SET sample_progress = -1 WHERE id = v_b;
  EXCEPTION WHEN check_violation THEN v_rejected := v_rejected + 1;
  END;
  IF v_rejected <> 4 THEN
    RAISE EXCEPTION 'brain_experiment_data_stops_selftest_FAILED: only % of 4 bad values rejected', v_rejected;
  END IF;

  RAISE EXCEPTION 'brain_experiment_data_stops_selftest_passed';
END
$selftest$;
