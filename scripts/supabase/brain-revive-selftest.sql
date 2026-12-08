-- ================================================================
-- KK Brain revive workflow - rolled-back SQL self-test
-- (brain/08-revive-workflow phase 4)
-- Run AFTER supabase/migrations/20261221_brain_revive_board.sql is
-- applied (gated phase 8) as the postgres role:
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-revive-selftest.sql --expect-error brain_revive_selftest_passed
--
-- One DO block. Every row it writes is synthetic (SELFTEST-REVIVE-*
-- SKUs, selftest decision keys, smoke- bell keys parked on 2000-01-01)
-- and EVERYTHING ROLLS BACK: the block always ends with
--     RAISE EXCEPTION 'brain_revive_selftest_passed'
-- Any other message is a failure; failures start with
--     brain_revive_selftest_FAILED:
-- The board only shows NOT is_test rows, so the board asserts use real
-- (is_test = false) experiment rows on synthetic SKUs; they roll back
-- with everything else. Decisions are always is_test = true.
--
-- Asserts:
--   1. bell dismiss -> decision dismissed (owner_dismiss) -> linked
--      proposed experiment cancelled (decision_dismissed)
--   2. v_brain_revive_board = one row per (sku, platform) for the latest
--      revive_cycle_key, latest step in that cycle, tried_count counts
--      only that cycle's active/kept/reverted/inconclusive steps,
--      skipped_count = jsonb_array_length(skips)
--   3. is_test rows never reach the board (newer is_test cycle ignored;
--      is_test-only SKU absent)
--   4. anon cannot SELECT the board (privilege + live SET ROLE attempt
--      when the runner may assume anon); authenticated keeps SELECT;
--      view is security_invoker = true
-- ================================================================

DO $selftest$
DECLARE
  v_tag      text := replace(gen_random_uuid()::text, '-', '');
  v_sku      text;   -- two real cycles + dismiss unlock
  v_sku_t    text;   -- is_test only
  v_d1       uuid;
  v_b1       uuid;
  v_e1       uuid;
  v_e        uuid;
  v_status   text;
  v_reason   text;
  v_dstatus  text;
  v_dnote    text;
  v_count    integer;
  v_cycle    text;
  v_step     text;
  v_lever    text;
  v_cstatus  text;
  v_tried    integer;
  v_skipped  integer;
  v_denied   boolean;
  v_opts     text[];
BEGIN
  v_sku   := 'SELFTEST-REVIVE-' || v_tag;
  v_sku_t := 'SELFTEST-REVIVE-T-' || v_tag;

  -- ---------------------------------------------------------------
  -- 1. Cycle 2026-01-01 step 1 (price): proposed real row linked to a
  --    decision + revive bell row; bell Dismiss must cancel it.
  -- ---------------------------------------------------------------
  INSERT INTO public.brain_decisions
    (actor, lever, proposal, status, usage_class, dedupe_key, issue_key, is_test)
  VALUES
    ('selftest', 'other', 'selftest revive step 1 price', 'proposed', 'light',
     'revive-step-selftest:' || v_tag || ':1', 'selftest-revive-' || v_tag || '-1', true)
  RETURNING id INTO v_d1;

  INSERT INTO public.brain_experiments
    (sku, platform, lever, change_text, status, decision_id, revive_step,
     relaunch_week, policy_flags, is_test)
  VALUES
    (v_sku, 'ebay', 'price', 'selftest revive c1 s1', 'proposed', v_d1, '1',
     false, jsonb_build_object('revive_cycle_key', '2026-01-01'), false)
  RETURNING id INTO v_e1;

  INSERT INTO public.brain_notifications
    (dedupe_key, theme, severity, sku, title, created_for_date, decision_id)
  VALUES
    ('smoke-selftest-revive-' || v_tag || '-1', 'revive', 'info', v_sku,
     'selftest revive step 1', DATE '2000-01-01', v_d1)
  RETURNING id INTO v_b1;

  UPDATE public.brain_notifications SET dismissed_at = now() WHERE id = v_b1;

  SELECT status, status_note INTO v_dstatus, v_dnote
    FROM public.brain_decisions WHERE id = v_d1;
  IF v_dstatus IS DISTINCT FROM 'dismissed' OR v_dnote IS DISTINCT FROM 'owner_dismiss' THEN
    RAISE EXCEPTION 'brain_revive_selftest_FAILED: bell dismiss left decision at % / % (want dismissed / owner_dismiss)',
      v_dstatus, v_dnote;
  END IF;

  SELECT status, closed_reason INTO v_status, v_reason
    FROM public.brain_experiments WHERE id = v_e1;
  IF v_status IS DISTINCT FROM 'cancelled' OR v_reason IS DISTINCT FROM 'decision_dismissed' THEN
    RAISE EXCEPTION 'brain_revive_selftest_FAILED: bell dismiss left experiment at % / % (want cancelled / decision_dismissed)',
      v_status, v_reason;
  END IF;

  -- ---------------------------------------------------------------
  -- 2. Rest of cycle 2026-01-01: steps 2 + 3 tried (inconclusive) ->
  --    cycle 1 tried_count = 2. Then cycle 2026-02-01: step 1 tried,
  --    step 2 proposed (open) with 2 skips -> board shows cycle 2,
  --    step 2, tried 1, skipped 2.
  -- ---------------------------------------------------------------
  INSERT INTO public.brain_experiments
    (sku, platform, lever, change_text, status, revive_step, relaunch_week, policy_flags, is_test)
  VALUES
    (v_sku, 'ebay', 'bundle', 'selftest revive c1 s2', 'proposed', '2', false,
     jsonb_build_object('revive_cycle_key', '2026-01-01'), false)
  RETURNING id INTO v_e;
  UPDATE public.brain_experiments
     SET status = 'active', started_at = now() - interval '30 days', window_days = 21,
         window_ends_at = now() - interval '9 days'
   WHERE id = v_e;
  UPDATE public.brain_experiments SET status = 'inconclusive' WHERE id = v_e;

  INSERT INTO public.brain_experiments
    (sku, platform, lever, change_text, status, revive_step, relaunch_week, policy_flags, is_test)
  VALUES
    (v_sku, 'ebay', 'image', 'selftest revive c1 s3', 'proposed', '3', false,
     jsonb_build_object('revive_cycle_key', '2026-01-01'), false)
  RETURNING id INTO v_e;
  UPDATE public.brain_experiments
     SET status = 'active', started_at = now() - interval '20 days', window_days = 14,
         window_ends_at = now() - interval '6 days'
   WHERE id = v_e;
  UPDATE public.brain_experiments SET status = 'inconclusive' WHERE id = v_e;

  INSERT INTO public.brain_experiments
    (sku, platform, lever, change_text, status, revive_step, relaunch_week, policy_flags, is_test)
  VALUES
    (v_sku, 'ebay', 'price', 'selftest revive c2 s1', 'proposed', '1', false,
     jsonb_build_object('revive_cycle_key', '2026-02-01'), false)
  RETURNING id INTO v_e;
  UPDATE public.brain_experiments
     SET status = 'active', started_at = now() - interval '25 days', window_days = 21,
         window_ends_at = now() - interval '4 days'
   WHERE id = v_e;
  UPDATE public.brain_experiments SET status = 'inconclusive' WHERE id = v_e;

  INSERT INTO public.brain_experiments
    (sku, platform, lever, change_text, status, revive_step, relaunch_week, policy_flags, skips, is_test)
  VALUES
    (v_sku, 'ebay', 'title', 'selftest revive c2 s2', 'proposed', '2', false,
     jsonb_build_object('revive_cycle_key', '2026-02-01'),
     jsonb_build_array(
       jsonb_build_object('step', 2, 'lever', 'bundle', 'reason', 'already_virtual_bundle'),
       jsonb_build_object('step', 3, 'lever', 'image',  'reason', 'owner_dismissed')
     ),
     false);

  -- ---------------------------------------------------------------
  -- 3. is_test rows: a newer is_test cycle on the same SKU, and an
  --    is_test-only SKU. Neither may reach the board.
  -- ---------------------------------------------------------------
  INSERT INTO public.brain_experiments
    (sku, platform, lever, change_text, status, revive_step, relaunch_week, policy_flags, is_test)
  VALUES
    (v_sku, 'ebay', 'supplier', 'selftest revive test cycle', 'proposed', '8', false,
     jsonb_build_object('revive_cycle_key', '2099-01-01'), true),
    (v_sku_t, 'ebay', 'price', 'selftest revive test-only sku', 'proposed', '1', false,
     jsonb_build_object('revive_cycle_key', '2026-02-01'), true);

  -- ---------------------------------------------------------------
  -- 2/3 asserts on v_brain_revive_board
  -- ---------------------------------------------------------------
  SELECT count(*) INTO v_count FROM public.v_brain_revive_board WHERE sku = v_sku;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'brain_revive_selftest_FAILED: board has % rows for the SKU, want 1 (one per sku, platform)', v_count;
  END IF;

  SELECT revive_cycle_key, current_step, current_lever, current_status, tried_count, skipped_count
    INTO v_cycle, v_step, v_lever, v_cstatus, v_tried, v_skipped
    FROM public.v_brain_revive_board
   WHERE sku = v_sku AND platform = 'ebay';

  IF v_cycle IS DISTINCT FROM '2026-02-01' THEN
    RAISE EXCEPTION 'brain_revive_selftest_FAILED: board cycle is %, want 2026-02-01 (latest real cycle; is_test 2099 cycle must be ignored)', v_cycle;
  END IF;
  IF v_step IS DISTINCT FROM '2' OR v_lever IS DISTINCT FROM 'title' OR v_cstatus IS DISTINCT FROM 'proposed' THEN
    RAISE EXCEPTION 'brain_revive_selftest_FAILED: board current step % / % / % (want 2 / title / proposed)',
      v_step, v_lever, v_cstatus;
  END IF;
  IF v_tried IS DISTINCT FROM 1 THEN
    RAISE EXCEPTION 'brain_revive_selftest_FAILED: board tried_count %, want 1 (latest cycle only; cycle 1 had 2)', v_tried;
  END IF;
  IF v_skipped IS DISTINCT FROM 2 THEN
    RAISE EXCEPTION 'brain_revive_selftest_FAILED: board skipped_count %, want 2', v_skipped;
  END IF;

  SELECT count(*) INTO v_count FROM public.v_brain_revive_board WHERE sku = v_sku_t;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'brain_revive_selftest_FAILED: is_test-only SKU leaked onto the board (% rows)', v_count;
  END IF;

  -- ---------------------------------------------------------------
  -- 4. Privileges / security_invoker
  -- ---------------------------------------------------------------
  IF has_table_privilege('anon', 'public.v_brain_revive_board', 'SELECT') THEN
    RAISE EXCEPTION 'brain_revive_selftest_FAILED: anon can SELECT v_brain_revive_board';
  END IF;
  IF NOT has_table_privilege('authenticated', 'public.v_brain_revive_board', 'SELECT') THEN
    RAISE EXCEPTION 'brain_revive_selftest_FAILED: authenticated lost SELECT on v_brain_revive_board';
  END IF;
  IF has_table_privilege('authenticated', 'public.v_brain_revive_board', 'INSERT')
     OR has_table_privilege('authenticated', 'public.v_brain_revive_board', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.v_brain_revive_board', 'DELETE') THEN
    RAISE EXCEPTION 'brain_revive_selftest_FAILED: authenticated can write v_brain_revive_board';
  END IF;

  SELECT reloptions INTO v_opts FROM pg_class WHERE oid = 'public.v_brain_revive_board'::regclass;
  IF v_opts IS NULL OR NOT ('security_invoker=true' = ANY (v_opts) OR 'security_invoker=on' = ANY (v_opts)) THEN
    RAISE EXCEPTION 'brain_revive_selftest_FAILED: v_brain_revive_board is not security_invoker (reloptions %)', v_opts;
  END IF;

  -- Live denial: only when the runner can assume anon (otherwise SET ROLE
  -- itself would fail with insufficient_privilege and prove nothing).
  IF pg_has_role(current_user, 'anon', 'MEMBER') THEN
    v_denied := false;
    BEGIN
      SET LOCAL ROLE anon;
      PERFORM 1 FROM public.v_brain_revive_board LIMIT 1;
      RESET ROLE;
    EXCEPTION WHEN insufficient_privilege THEN
      v_denied := true;
    END;
    IF NOT v_denied THEN
      RAISE EXCEPTION 'brain_revive_selftest_FAILED: SET ROLE anon could SELECT v_brain_revive_board';
    END IF;
  END IF;

  -- ---------------------------------------------------------------
  -- All asserts passed: roll everything back.
  -- ---------------------------------------------------------------
  RAISE EXCEPTION 'brain_revive_selftest_passed';
END
$selftest$;
