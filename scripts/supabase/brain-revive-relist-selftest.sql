-- ================================================================
-- KK Brain revive and relist - rolled-back SQL self-test
-- (brain/50-revive-relist phase 2; run in gated phase 5 after apply)
--
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-revive-relist-selftest.sql --expect-error brain_revive_relist_selftest_passed
--
-- One DO block, run as postgres. Nothing persists: the block always ends with
--   RAISE EXCEPTION 'brain_revive_relist_selftest_passed'
-- Failures start with   brain_revive_relist_selftest_FAILED:
-- Fixture rows use synthetic SELFTEST-RR-* SKUs (no products row) and roll
-- back. No listing is written and no eBay call is made.
--
-- Asserts:
--   1. shape: view exists, security_invoker = true, the 20 plan 08 columns
--      in the same order, current_applied (boolean) appended as column 21
--   2. grants: anon has no SELECT; authenticated SELECT only (no writes);
--      service_role SELECT
--   3. current_applied: proposed step false; active step with started_at
--      true; kept after active stays true; cancelled step false;
--      policy_flags.applied = false forces false
--   4. is_test rows never reach the board
-- ================================================================

DO $selftest$
DECLARE
  v_tag      text := replace(gen_random_uuid()::text, '-', '');
  v_cols     text;
  v_want     text := 'sku,product_name,platform,ebay_status,ebay_do_not_list,revive_cycle_key,current_step,current_lever,current_status,current_outcome,next_action,tried_count,skipped_count,skips,package,relaunch_week,decision_id,started_at,window_ends_at,updated_at,current_applied';
  v_type     text;
  v_opts     text[];
  v_e        uuid;
  v_applied  boolean;
  v_status   text;
  v_count    integer;
  v_sku_p    text;
  v_sku_a    text;
  v_sku_c    text;
  v_sku_f    text;
  v_sku_t    text;
BEGIN
  v_sku_p := 'SELFTEST-RR-P-' || v_tag;
  v_sku_a := 'SELFTEST-RR-A-' || v_tag;
  v_sku_c := 'SELFTEST-RR-C-' || v_tag;
  v_sku_f := 'SELFTEST-RR-F-' || v_tag;
  v_sku_t := 'SELFTEST-RR-T-' || v_tag;

  -- ---------------------------------------------------------------
  -- 1. Shape
  -- ---------------------------------------------------------------
  IF to_regclass('public.v_brain_revive_board') IS NULL THEN
    RAISE EXCEPTION 'brain_revive_relist_selftest_FAILED: v_brain_revive_board missing';
  END IF;

  SELECT c.reloptions INTO v_opts FROM pg_class c
   WHERE c.oid = 'public.v_brain_revive_board'::regclass;
  IF v_opts IS NULL OR NOT ('security_invoker=true' = ANY (v_opts)) THEN
    RAISE EXCEPTION 'brain_revive_relist_selftest_FAILED: security_invoker not true (%)', v_opts;
  END IF;

  SELECT string_agg(column_name, ',' ORDER BY ordinal_position) INTO v_cols
    FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'v_brain_revive_board';
  IF v_cols IS DISTINCT FROM v_want THEN
    RAISE EXCEPTION 'brain_revive_relist_selftest_FAILED: columns % (want %)', v_cols, v_want;
  END IF;

  SELECT data_type INTO v_type FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'v_brain_revive_board'
     AND column_name = 'current_applied';
  IF v_type IS DISTINCT FROM 'boolean' THEN
    RAISE EXCEPTION 'brain_revive_relist_selftest_FAILED: current_applied type % (want boolean)', v_type;
  END IF;

  -- ---------------------------------------------------------------
  -- 2. Grants
  -- ---------------------------------------------------------------
  IF has_table_privilege('anon', 'public.v_brain_revive_board', 'SELECT') THEN
    RAISE EXCEPTION 'brain_revive_relist_selftest_FAILED: anon can SELECT the board';
  END IF;
  IF NOT has_table_privilege('authenticated', 'public.v_brain_revive_board', 'SELECT') THEN
    RAISE EXCEPTION 'brain_revive_relist_selftest_FAILED: authenticated lost SELECT';
  END IF;
  IF has_table_privilege('authenticated', 'public.v_brain_revive_board', 'INSERT')
     OR has_table_privilege('authenticated', 'public.v_brain_revive_board', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.v_brain_revive_board', 'DELETE') THEN
    RAISE EXCEPTION 'brain_revive_relist_selftest_FAILED: authenticated can write the board';
  END IF;
  IF NOT has_table_privilege('service_role', 'public.v_brain_revive_board', 'SELECT') THEN
    RAISE EXCEPTION 'brain_revive_relist_selftest_FAILED: service_role lost SELECT';
  END IF;

  -- ---------------------------------------------------------------
  -- 3. current_applied
  -- ---------------------------------------------------------------
  -- 3a. proposed step: not applied
  INSERT INTO public.brain_experiments
    (sku, platform, lever, change_text, status, revive_step, relaunch_week, policy_flags, is_test)
  VALUES
    (v_sku_p, 'ebay', 'title', 'selftest rr proposed', 'proposed', '1', false,
     jsonb_build_object('revive_cycle_key', '2026-12-01'), false);
  SELECT current_applied, current_status INTO v_applied, v_status
    FROM public.v_brain_revive_board WHERE sku = v_sku_p AND platform = 'ebay';
  IF v_status IS DISTINCT FROM 'proposed' OR v_applied IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'brain_revive_relist_selftest_FAILED: proposed step applied=% status=% (want false / proposed)', v_applied, v_status;
  END IF;

  -- 3b. active with started_at: applied; then kept: still applied
  INSERT INTO public.brain_experiments
    (sku, platform, lever, change_text, status, revive_step, relaunch_week, policy_flags, is_test)
  VALUES
    (v_sku_a, 'ebay', 'price', 'selftest rr active', 'proposed', '2', false,
     jsonb_build_object('revive_cycle_key', '2026-12-01'), false)
  RETURNING id INTO v_e;
  UPDATE public.brain_experiments
     SET status = 'active', started_at = now() - interval '20 days', window_days = 14,
         window_ends_at = now() - interval '6 days'
   WHERE id = v_e;
  SELECT current_applied INTO v_applied
    FROM public.v_brain_revive_board WHERE sku = v_sku_a AND platform = 'ebay';
  IF v_applied IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'brain_revive_relist_selftest_FAILED: active started step applied=% (want true)', v_applied;
  END IF;
  UPDATE public.brain_experiments SET status = 'kept', outcome = 'keep' WHERE id = v_e;
  SELECT current_applied, current_status INTO v_applied, v_status
    FROM public.v_brain_revive_board WHERE sku = v_sku_a AND platform = 'ebay';
  IF v_status IS DISTINCT FROM 'kept' OR v_applied IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'brain_revive_relist_selftest_FAILED: kept step applied=% status=% (want true / kept)', v_applied, v_status;
  END IF;

  -- 3c. cancelled step: not applied
  INSERT INTO public.brain_experiments
    (sku, platform, lever, change_text, status, revive_step, relaunch_week, policy_flags, is_test)
  VALUES
    (v_sku_c, 'ebay', 'ads', 'selftest rr cancelled', 'proposed', '3', false,
     jsonb_build_object('revive_cycle_key', '2026-12-01'), false)
  RETURNING id INTO v_e;
  UPDATE public.brain_experiments SET status = 'cancelled', closed_reason = 'selftest' WHERE id = v_e;
  SELECT current_applied INTO v_applied
    FROM public.v_brain_revive_board WHERE sku = v_sku_c AND platform = 'ebay';
  IF v_applied IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'brain_revive_relist_selftest_FAILED: cancelled step applied=% (want false)', v_applied;
  END IF;

  -- 3d. policy_flags.applied = false overrides an active row
  INSERT INTO public.brain_experiments
    (sku, platform, lever, change_text, status, revive_step, relaunch_week, policy_flags, is_test)
  VALUES
    (v_sku_f, 'ebay', 'best_offer', 'selftest rr flag false', 'proposed', '4', false,
     jsonb_build_object('revive_cycle_key', '2026-12-01', 'applied', 'false'), false)
  RETURNING id INTO v_e;
  UPDATE public.brain_experiments
     SET status = 'active', started_at = now() - interval '2 days', window_days = 14,
         window_ends_at = now() + interval '12 days'
   WHERE id = v_e;
  SELECT current_applied INTO v_applied
    FROM public.v_brain_revive_board WHERE sku = v_sku_f AND platform = 'ebay';
  IF v_applied IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'brain_revive_relist_selftest_FAILED: applied=false flag ignored (applied=%)', v_applied;
  END IF;

  -- ---------------------------------------------------------------
  -- 4. is_test rows never reach the board
  -- ---------------------------------------------------------------
  INSERT INTO public.brain_experiments
    (sku, platform, lever, change_text, status, revive_step, relaunch_week, policy_flags, is_test)
  VALUES
    (v_sku_t, 'ebay', 'title', 'selftest rr is_test', 'proposed', '1', false,
     jsonb_build_object('revive_cycle_key', '2026-12-01'), true);
  SELECT count(*) INTO v_count FROM public.v_brain_revive_board WHERE sku = v_sku_t;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'brain_revive_relist_selftest_FAILED: is_test row reached the board (% rows)', v_count;
  END IF;

  RAISE EXCEPTION 'brain_revive_relist_selftest_passed';
END
$selftest$;
