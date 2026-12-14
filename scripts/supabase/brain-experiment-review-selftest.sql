-- ================================================================
-- KK Brain experiment review accuracy - rolled-back SQL self-test
-- (brain/45-experiment-review phase 2; run in gated phase 5 after apply)
--
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-experiment-review-selftest.sql --expect-error brain_experiment_review_selftest_passed
--
-- One DO block, run as postgres. Nothing persists: the block always ends with
--   RAISE EXCEPTION 'brain_experiment_review_selftest_passed'
-- Failures start with   brain_experiment_review_selftest_FAILED:
-- Fixture rows exist only inside this transaction. No listing is touched.
--
-- Asserts:
--   1. view security_invoker = true; policy_flags column jsonb NOT NULL
--   2. view keeps prior columns plus days_in, days_left, is_due,
--      proposal_age_days
--   3. grants: anon no SELECT; authenticated SELECT
--   4. Eastern day counts on fixtures (proposed 3 Eastern days ago; active
--      started 5 Eastern days ago ending in 9) and an Eastern-midnight edge
--      (04:30 UTC today = previous Eastern date -> days_in 1)
--   5. test rows hidden; closed rows hidden; proposal_age_days NULL on active
--   6. policy_flags stockout_seen persists and survives a later write
-- ================================================================

DO $selftest$
DECLARE
  v_sku_p text := 'KK-SELFTEST45-P-' || substr(md5(random()::text), 1, 6);
  v_sku_a text := 'KK-SELFTEST45-A-' || substr(md5(random()::text), 1, 6);
  v_sku_e text := 'KK-SELFTEST45-E-' || substr(md5(random()::text), 1, 6);
  v_sku_t text := 'KK-SELFTEST45-T-' || substr(md5(random()::text), 1, 6);
  v_p uuid; v_a uuid; v_e uuid;
  v_today date := (now() AT TIME ZONE 'America/New_York')::date;
  v_opts text[];
  v_r record;
  v_count int;
  v_missing text;
  v_flags jsonb;
BEGIN
  -- 1. shape
  SELECT reloptions INTO v_opts FROM pg_class WHERE oid = 'public.v_brain_experiments_active'::regclass;
  IF v_opts IS NULL OR NOT ('security_invoker=true' = ANY (v_opts)) THEN
    RAISE EXCEPTION 'brain_experiment_review_selftest_FAILED: view security_invoker not true (%)', v_opts;
  END IF;
  PERFORM 1 FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'brain_experiments' AND column_name = 'policy_flags'
     AND data_type = 'jsonb' AND is_nullable = 'NO';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'brain_experiment_review_selftest_FAILED: policy_flags missing or nullable';
  END IF;

  -- 2. columns kept + added
  SELECT string_agg(c, ',') INTO v_missing
    FROM unnest(ARRAY['id','sku','platform','lever','status','closed_reason','started_at','window_days',
                      'window_ends_at','metrics_before','metrics_after','policy_flags','created_at','updated_at',
                      'days_in','days_left','is_due','proposal_age_days']) AS c
   WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns
                      WHERE table_schema = 'public' AND table_name = 'v_brain_experiments_active' AND column_name = c);
  IF v_missing IS NOT NULL THEN
    RAISE EXCEPTION 'brain_experiment_review_selftest_FAILED: view missing columns %', v_missing;
  END IF;

  -- 3. grants
  IF has_table_privilege('anon', 'public.v_brain_experiments_active', 'SELECT') THEN
    RAISE EXCEPTION 'brain_experiment_review_selftest_FAILED: anon can SELECT the view';
  END IF;
  IF NOT has_table_privilege('authenticated', 'public.v_brain_experiments_active', 'SELECT') THEN
    RAISE EXCEPTION 'brain_experiment_review_selftest_FAILED: authenticated cannot SELECT the view';
  END IF;

  -- 4. fixtures (rolled back)
  INSERT INTO public.brain_experiments (sku, platform, lever, change_text, status, is_test, created_at)
  VALUES (v_sku_p, 'ebay', 'title', 'plan45 selftest proposed', 'proposed', false,
          ((v_today - 3)::timestamp + time '12:00') AT TIME ZONE 'America/New_York')
  RETURNING id INTO v_p;

  INSERT INTO public.brain_experiments (sku, platform, lever, change_text, status, is_test)
  VALUES (v_sku_a, 'ebay', 'price', 'plan45 selftest active', 'proposed', false)
  RETURNING id INTO v_a;
  UPDATE public.brain_experiments
     SET status = 'active',
         started_at = ((v_today - 5)::timestamp + time '12:00') AT TIME ZONE 'America/New_York',
         window_days = 14,
         window_ends_at = ((v_today + 9)::timestamp + time '12:00') AT TIME ZONE 'America/New_York'
   WHERE id = v_a;

  -- Eastern-midnight edge: 23:30 Eastern yesterday is "today" in UTC.
  INSERT INTO public.brain_experiments (sku, platform, lever, change_text, status, is_test)
  VALUES (v_sku_e, 'ebay', 'ads', 'plan45 selftest edge', 'proposed', false)
  RETURNING id INTO v_e;
  UPDATE public.brain_experiments
     SET status = 'active',
         started_at = ((v_today - 1)::timestamp + time '23:30') AT TIME ZONE 'America/New_York',
         window_days = 14,
         window_ends_at = ((v_today + 13)::timestamp + time '23:30') AT TIME ZONE 'America/New_York'
   WHERE id = v_e;

  INSERT INTO public.brain_experiments (sku, platform, lever, change_text, status, is_test)
  VALUES (v_sku_t, 'ebay', 'title', 'plan45 selftest test row', 'proposed', true);

  SELECT * INTO v_r FROM public.v_brain_experiments_active WHERE id = v_p;
  IF NOT FOUND OR v_r.proposal_age_days IS DISTINCT FROM 3 OR v_r.days_in IS NOT NULL THEN
    RAISE EXCEPTION 'brain_experiment_review_selftest_FAILED: proposed age % days_in % want 3/NULL', v_r.proposal_age_days, v_r.days_in;
  END IF;

  SELECT * INTO v_r FROM public.v_brain_experiments_active WHERE id = v_a;
  IF NOT FOUND OR v_r.days_in IS DISTINCT FROM 5 OR v_r.days_left IS DISTINCT FROM 9
     OR v_r.proposal_age_days IS NOT NULL OR v_r.is_due THEN
    RAISE EXCEPTION 'brain_experiment_review_selftest_FAILED: active days_in % days_left % age % due % want 5/9/NULL/false',
      v_r.days_in, v_r.days_left, v_r.proposal_age_days, v_r.is_due;
  END IF;

  SELECT * INTO v_r FROM public.v_brain_experiments_active WHERE id = v_e;
  IF NOT FOUND OR v_r.days_in IS DISTINCT FROM 1 OR v_r.days_left IS DISTINCT FROM 13 THEN
    RAISE EXCEPTION 'brain_experiment_review_selftest_FAILED: Eastern edge days_in % days_left % want 1/13', v_r.days_in, v_r.days_left;
  END IF;

  -- 5. hidden rows
  SELECT count(*) INTO v_count FROM public.v_brain_experiments_active WHERE sku = v_sku_t;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'brain_experiment_review_selftest_FAILED: is_test row visible in view';
  END IF;
  UPDATE public.brain_experiments SET status = 'cancelled', closed_at = now() WHERE id = v_p;
  SELECT count(*) INTO v_count FROM public.v_brain_experiments_active WHERE id = v_p;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'brain_experiment_review_selftest_FAILED: cancelled row visible in view';
  END IF;

  -- 6. stockout memory persists
  UPDATE public.brain_experiments
     SET policy_flags = COALESCE(policy_flags, '{}'::jsonb) || '{"stockout_seen": true}'::jsonb
   WHERE id = v_a;
  UPDATE public.brain_experiments
     SET policy_flags = policy_flags || '{"thin_extended": true}'::jsonb
   WHERE id = v_a;
  SELECT policy_flags INTO v_flags FROM public.v_brain_experiments_active WHERE id = v_a;
  IF v_flags->>'stockout_seen' IS DISTINCT FROM 'true' OR v_flags->>'thin_extended' IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'brain_experiment_review_selftest_FAILED: policy_flags lost keys (%)', v_flags;
  END IF;

  RAISE EXCEPTION 'brain_experiment_review_selftest_passed';
END
$selftest$;
