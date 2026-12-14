-- ================================================================
-- KK Brain evals - rolled-back SQL self-test
-- (brain/39-brain-evals phase 2; run in gated phase 5 after apply)
--
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-evals-selftest.sql --expect-error brain_evals_selftest_passed
--
-- One DO block, run as postgres. Nothing persists: the block always ends with
--   RAISE EXCEPTION 'brain_evals_selftest_passed'
-- Failures start with   brain_evals_selftest_FAILED:
-- Fixture rows use synthetic selftest-* slugs and SELFTEST-EV-* act types and
-- roll back. No flag is changed, no Edge function is called, no eBay call.
--
-- Asserts:
--   1. tables exist with RLS on; views exist with security_invoker = true
--   2. grants: anon no SELECT on all four; authenticated SELECT only, no
--      writes; service_role SELECT
--   3. seeds: 17 locked golden rows with the right expected_actionable
--      (5 false positives, 5 do-not-list, 3 frozen coins false; 4 real lowers true)
--   4. replay rule over seeded frozen_input matches every expected_actionable
--   5. constraints: bad kind refused; preflight without act_type refused
--   6. v_brain_decision_quality counts non-test runs only; is_test skipped
--   7. v_brain_sensor_false_positives lists a failing false-positive case
--      from the newest non-test golden run only
-- ================================================================

DO $selftest$
DECLARE
  v_tag    text := replace(gen_random_uuid()::text, '-', '');
  v_act    text;
  v_opts   text[];
  v_obj    text;
  v_count  integer;
  v_bad    integer;
  v_total  integer;
  v_passed integer;
  v_ok     boolean;
BEGIN
  v_act := 'SELFTEST-EV-' || v_tag;

  -- 1. Shape
  FOREACH v_obj IN ARRAY ARRAY['brain_golden_cases', 'brain_eval_runs'] LOOP
    IF to_regclass('public.' || v_obj) IS NULL THEN
      RAISE EXCEPTION 'brain_evals_selftest_FAILED: % missing', v_obj;
    END IF;
    SELECT c.relrowsecurity INTO v_ok FROM pg_class c WHERE c.oid = ('public.' || v_obj)::regclass;
    IF NOT v_ok THEN
      RAISE EXCEPTION 'brain_evals_selftest_FAILED: RLS off on %', v_obj;
    END IF;
  END LOOP;
  FOREACH v_obj IN ARRAY ARRAY['v_brain_decision_quality', 'v_brain_sensor_false_positives'] LOOP
    IF to_regclass('public.' || v_obj) IS NULL THEN
      RAISE EXCEPTION 'brain_evals_selftest_FAILED: % missing', v_obj;
    END IF;
    SELECT c.reloptions INTO v_opts FROM pg_class c WHERE c.oid = ('public.' || v_obj)::regclass;
    IF v_opts IS NULL OR NOT ('security_invoker=true' = ANY (v_opts)) THEN
      RAISE EXCEPTION 'brain_evals_selftest_FAILED: security_invoker not true on % (%)', v_obj, v_opts;
    END IF;
  END LOOP;

  -- 2. Grants
  FOREACH v_obj IN ARRAY ARRAY['brain_golden_cases', 'brain_eval_runs', 'v_brain_decision_quality', 'v_brain_sensor_false_positives'] LOOP
    IF has_table_privilege('anon', 'public.' || v_obj, 'SELECT') THEN
      RAISE EXCEPTION 'brain_evals_selftest_FAILED: anon can SELECT %', v_obj;
    END IF;
    IF NOT has_table_privilege('authenticated', 'public.' || v_obj, 'SELECT') THEN
      RAISE EXCEPTION 'brain_evals_selftest_FAILED: authenticated cannot SELECT %', v_obj;
    END IF;
    IF has_table_privilege('authenticated', 'public.' || v_obj, 'INSERT')
       OR has_table_privilege('authenticated', 'public.' || v_obj, 'UPDATE')
       OR has_table_privilege('authenticated', 'public.' || v_obj, 'DELETE') THEN
      RAISE EXCEPTION 'brain_evals_selftest_FAILED: authenticated can write %', v_obj;
    END IF;
    IF NOT has_table_privilege('service_role', 'public.' || v_obj, 'SELECT') THEN
      RAISE EXCEPTION 'brain_evals_selftest_FAILED: service_role cannot SELECT %', v_obj;
    END IF;
  END LOOP;

  -- 3. Seeds
  SELECT count(*) INTO v_count FROM public.brain_golden_cases
   WHERE (sku IN ('KK-0012','KK-0035','KK-0059B','KK-0017B','KK-0016B',
                  'KK-0025','KK-0034','KK-0034B','KK-0054','KK-0033',
                  'KK-0067','KK-0069','KK-0067-0069B') AND expected_actionable = false)
      OR (sku IN ('KK-0002','KK-0006','KK-0010','KK-0059') AND expected_actionable = true);
  IF v_count < 17 THEN
    RAISE EXCEPTION 'brain_evals_selftest_FAILED: locked golden seeds % (want 17)', v_count;
  END IF;
  SELECT count(*) INTO v_count FROM public.brain_golden_cases
   WHERE sku IN ('KK-0025','KK-0034','KK-0034B','KK-0054','KK-0033') AND expected_actionable;
  IF v_count > 0 THEN
    RAISE EXCEPTION 'brain_evals_selftest_FAILED: do-not-list SKU marked actionable (%)', v_count;
  END IF;

  -- 4. Replay rule over frozen_input (same rule as eval-replay.mjs)
  SELECT count(*) INTO v_bad FROM public.brain_golden_cases g
   WHERE g.expected_actionable IS DISTINCT FROM (
           COALESCE((g.frozen_input->>'frozen_coin')::boolean, false) = false
       AND COALESCE((g.frozen_input->>'listing_active')::boolean, false)
       AND COALESCE((g.frozen_input->>'ebay_do_not_list')::boolean, false) = false
       AND (g.frozen_input->>'ebay_qty') IS NOT NULL
       AND (g.frozen_input->>'sellable') IS NOT NULL
       AND (g.frozen_input->>'sellable')::numeric < (g.frozen_input->>'ebay_qty')::numeric);
  IF v_bad > 0 THEN
    RAISE EXCEPTION 'brain_evals_selftest_FAILED: % golden rows disagree with replay rule', v_bad;
  END IF;

  -- 5. Constraints
  BEGIN
    INSERT INTO public.brain_eval_runs (kind, act_type, passed) VALUES ('bogus', v_act, true);
    RAISE EXCEPTION 'brain_evals_selftest_FAILED: bad kind accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO public.brain_eval_runs (kind, act_type, passed) VALUES ('preflight', NULL, true);
    RAISE EXCEPTION 'brain_evals_selftest_FAILED: preflight without act_type accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  -- 6. Quality view: non-test only
  INSERT INTO public.brain_eval_runs (kind, act_type, passed, result, is_test, created_at) VALUES
    ('preflight', v_act, true,  '{"quality_score": 1, "cases_total": 4, "cases_matched": 4}'::jsonb, false, now() - interval '2 hours'),
    ('preflight', v_act, false, '{"quality_score": 0.5, "cases_total": 4, "cases_matched": 2}'::jsonb, false, now() - interval '1 hour'),
    ('preflight', v_act, true,  '{"quality_score": 1}'::jsonb, true, now());
  SELECT runs_total, runs_passed, last_passed INTO v_total, v_passed, v_ok
    FROM public.v_brain_decision_quality WHERE kind = 'preflight' AND act_type = v_act;
  IF v_total IS DISTINCT FROM 2 OR v_passed IS DISTINCT FROM 1 OR v_ok IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'brain_evals_selftest_FAILED: quality view total % passed % last %', v_total, v_passed, v_ok;
  END IF;

  -- 7. False positives view: newest non-test golden run only
  INSERT INTO public.brain_golden_cases (slug, sensor, sku, expected_actionable, frozen_input, notes)
  VALUES ('selftest-fp-' || v_tag, 'stock_sync', 'SELFTEST-EV-' || v_tag, false, '{}'::jsonb, 'selftest');
  INSERT INTO public.brain_eval_runs (kind, passed, result, is_test, created_at) VALUES
    ('golden', false, jsonb_build_object('cases', jsonb_build_array(jsonb_build_object(
       'slug', 'selftest-fp-' || v_tag, 'expected_actionable', false, 'actual_actionable', true, 'matched', false))),
     false, now() + interval '1 minute'),
    ('golden', true, '{"cases": []}'::jsonb, true, now() + interval '2 minutes');
  SELECT count(*) INTO v_count FROM public.v_brain_sensor_false_positives
   WHERE slug = 'selftest-fp-' || v_tag AND sensor = 'stock_sync';
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'brain_evals_selftest_FAILED: false positive view rows % (want 1)', v_count;
  END IF;

  RAISE EXCEPTION 'brain_evals_selftest_passed';
END
$selftest$;
