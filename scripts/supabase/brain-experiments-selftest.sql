-- ================================================================
-- KK Brain learning loop — rolled-back SQL self-test
-- (brain/07-learning-loop phase 5)
-- Run AFTER supabase/migrations/20261220_brain_experiments.sql is
-- applied (gated phase 9) as the SQL editor / postgres role:
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-experiments-selftest.sql
--
-- One DO block. Every row it writes is synthetic (sku and dedupe keys
-- contain "selftest") and EVERYTHING ROLLS BACK: the block always ends
-- with
--     RAISE EXCEPTION 'brain_experiments_selftest_passed'
-- so the expected, passing output is an ERROR whose message is exactly
--     brain_experiments_selftest_passed
-- Any other message is a failure; failures start with
--     brain_experiments_selftest_FAILED:
-- Some asserts need real (is_test = false) experiment rows, because the
-- open-SKU index and the admin views only cover NOT is_test. They use
-- synthetic SELFTEST-* SKUs and are rolled back with everything else.
-- Decisions are always is_test = true.
--
-- Asserts:
--   1. partial unique index: a 2nd open (proposed/active) real row on
--      the same SKU is rejected (unique_violation)
--   2. is_test isolation: an open is_test row never blocks a real row
--      on the same SKU, and a 2nd is_test row is also allowed
--   3. guard rejects illegal jumps (proposed -> kept, active -> proposed,
--      terminal -> anything), season -> active, and relaunch without a
--      package; status <-> outcome pairing and closed_at are stamped
--   4. dismissing the linked brain_decisions row auto-cancels a
--      proposed experiment and frees the SKU for a new real row
--   5. owner bell Undo (decision acted -> reverted) closes a mid-window
--      active experiment as reverted / owner_manual_undo and stamps
--      reverted_on_channel_at (revert_pending = false); the evaluator's
--      own 'experiment_*' revert leaves revert_pending = true
--   6. v_brain_failed_patterns keys on the normalized fingerprint
--      (whitespace / case variants collapse) and ignores is_test rows
--   7. anon cannot SELECT the table or the three views; authenticated
--      cannot write the table; API roles cannot execute the trigger
--      functions
-- ================================================================

DO $selftest$
DECLARE
  v_tag      text := replace(gen_random_uuid()::text, '-', '');
  v_sku_a    text;   -- unique lock + is_test isolation
  v_sku_b    text;   -- guard rejections
  v_sku_c    text;   -- decision dismiss unlock
  v_sku_d    text;   -- owner bell Undo
  v_sku_e    text;   -- evaluator revert + failed pattern
  v_d_c      uuid;
  v_d_d      uuid;
  v_d_e      uuid;
  v_e1       uuid;
  v_e2       uuid;
  v_e_c      uuid;
  v_e_d      uuid;
  v_e_e      uuid;
  v_status   text;
  v_outcome  text;
  v_note     text;
  v_reason   text;
  v_closed   timestamptz;
  v_stamp    timestamptz;
  v_pending  boolean;
  v_count    integer;
  v_rejected boolean;
  v_rel      text;
BEGIN
  v_sku_a := 'SELFTEST-A-' || v_tag;
  v_sku_b := 'SELFTEST-B-' || v_tag;
  v_sku_c := 'SELFTEST-C-' || v_tag;
  v_sku_d := 'SELFTEST-D-' || v_tag;
  v_sku_e := 'SELFTEST-E-' || v_tag;

  -- ---------------------------------------------------------------
  -- 2a. An open is_test row first: must not block the real row below.
  -- ---------------------------------------------------------------
  INSERT INTO public.brain_experiments (sku, platform, lever, change_text, status, is_test)
  VALUES (v_sku_a, 'ebay', 'title', 'selftest test row 1', 'proposed', true);

  -- ---------------------------------------------------------------
  -- 1. Partial unique open-SKU index (real rows)
  -- ---------------------------------------------------------------
  BEGIN
    INSERT INTO public.brain_experiments (sku, platform, lever, change_text, status, is_test)
    VALUES (v_sku_a, 'ebay', 'title', 'selftest real row 1', 'proposed', false)
    RETURNING id INTO v_e1;
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'brain_experiments_selftest_FAILED: open is_test row blocked a real row on the same SKU';
  END;

  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_experiments (sku, platform, lever, change_text, status, is_test)
    VALUES (v_sku_a, 'amazon', 'price', 'selftest real row 2', 'proposed', false);
  EXCEPTION WHEN unique_violation THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_experiments_selftest_FAILED: two open real rows allowed on one SKU (any platform)';
  END IF;

  -- ---------------------------------------------------------------
  -- 2b. A 2nd open is_test row on the same SKU is still allowed.
  -- ---------------------------------------------------------------
  BEGIN
    INSERT INTO public.brain_experiments (sku, platform, lever, change_text, status, is_test)
    VALUES (v_sku_a, 'ebay', 'image', 'selftest test row 2', 'proposed', true);
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'brain_experiments_selftest_FAILED: is_test rows hit the open-SKU lock';
  END;

  -- ---------------------------------------------------------------
  -- 3. Guard rejections (all on is_test rows)
  -- ---------------------------------------------------------------
  INSERT INTO public.brain_experiments (sku, platform, lever, change_text, status, is_test)
  VALUES (v_sku_b, 'ebay', 'price', 'selftest guard row', 'proposed', true)
  RETURNING id INTO v_e2;

  -- 3a. proposed -> kept (skips active)
  v_rejected := false;
  BEGIN
    UPDATE public.brain_experiments SET status = 'kept' WHERE id = v_e2;
  EXCEPTION WHEN check_violation THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_experiments_selftest_FAILED: guard allowed proposed -> kept';
  END IF;

  -- 3b. active without started_at / window_ends_at
  v_rejected := false;
  BEGIN
    UPDATE public.brain_experiments SET status = 'active' WHERE id = v_e2;
  EXCEPTION WHEN check_violation THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_experiments_selftest_FAILED: guard allowed active without started_at / window_ends_at';
  END IF;

  -- 3c. legal proposed -> active, then illegal active -> proposed
  UPDATE public.brain_experiments
     SET status = 'active', started_at = now(), window_days = 21,
         window_ends_at = now() + interval '21 days'
   WHERE id = v_e2;

  v_rejected := false;
  BEGIN
    UPDATE public.brain_experiments SET status = 'proposed' WHERE id = v_e2;
  EXCEPTION WHEN check_violation THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_experiments_selftest_FAILED: guard allowed active -> proposed';
  END IF;

  -- 3d. active -> inconclusive pairs outcome and stamps closed_at
  UPDATE public.brain_experiments SET status = 'inconclusive' WHERE id = v_e2;
  SELECT outcome, closed_at INTO v_outcome, v_closed FROM public.brain_experiments WHERE id = v_e2;
  IF v_outcome IS DISTINCT FROM 'inconclusive' OR v_closed IS NULL THEN
    RAISE EXCEPTION 'brain_experiments_selftest_FAILED: inconclusive close left outcome % / closed_at %', v_outcome, v_closed;
  END IF;

  -- 3e. terminal row is immutable (inconclusive -> kept)
  v_rejected := false;
  BEGIN
    UPDATE public.brain_experiments SET status = 'kept' WHERE id = v_e2;
  EXCEPTION WHEN check_violation THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_experiments_selftest_FAILED: guard allowed a terminal row to change status';
  END IF;

  -- 3f. status / outcome mismatch on insert-time open row
  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_experiments (sku, platform, lever, status, outcome, is_test)
    VALUES (v_sku_b, 'ebay', 'price', 'proposed', 'keep', true);
  EXCEPTION WHEN check_violation THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_experiments_selftest_FAILED: guard allowed proposed with outcome keep';
  END IF;

  -- 3g. season never goes active (insert as active, and proposed -> active)
  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_experiments
      (sku, platform, lever, status, started_at, window_days, window_ends_at, is_test)
    VALUES (v_sku_b, 'ebay', 'season', 'active', now(), 14, now() + interval '14 days', true);
  EXCEPTION WHEN check_violation THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_experiments_selftest_FAILED: guard allowed a season row to insert as active';
  END IF;

  INSERT INTO public.brain_experiments (sku, platform, lever, status, is_test)
  VALUES (v_sku_b, 'ebay', 'season', 'proposed', true)
  RETURNING id INTO v_e2;

  v_rejected := false;
  BEGIN
    UPDATE public.brain_experiments
       SET status = 'active', started_at = now(), window_days = 14,
           window_ends_at = now() + interval '14 days'
     WHERE id = v_e2;
  EXCEPTION WHEN check_violation THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_experiments_selftest_FAILED: guard allowed season -> active';
  END IF;

  -- 3h. supplier rows get next_action = ping_justin
  INSERT INTO public.brain_experiments (sku, platform, lever, status, is_test)
  VALUES (v_sku_b, 'ebay', 'supplier', 'proposed', true)
  RETURNING id INTO v_e2;
  SELECT next_action INTO v_note FROM public.brain_experiments WHERE id = v_e2;
  IF v_note IS DISTINCT FROM 'ping_justin' THEN
    RAISE EXCEPTION 'brain_experiments_selftest_FAILED: supplier row next_action is %, want ping_justin', v_note;
  END IF;

  -- 3i. relaunch without a package (and without relaunch_week)
  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_experiments (sku, platform, lever, status, relaunch_week, is_test)
    VALUES (v_sku_b, 'ebay', 'relaunch', 'proposed', true, true);
  EXCEPTION WHEN check_violation THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_experiments_selftest_FAILED: guard allowed relaunch without a package';
  END IF;

  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_experiments (sku, platform, lever, status, relaunch_week, package, is_test)
    VALUES (v_sku_b, 'ebay', 'relaunch', 'proposed', false, '{"selftest": true}'::jsonb, true);
  EXCEPTION WHEN check_violation THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_experiments_selftest_FAILED: guard allowed relaunch with relaunch_week = false';
  END IF;

  -- Legal relaunch (relaunch_week + package) is accepted.
  INSERT INTO public.brain_experiments (sku, platform, lever, status, relaunch_week, package, is_test)
  VALUES (v_sku_b, 'ebay', 'relaunch', 'proposed', true, '{"selftest": true}'::jsonb, true);

  -- ---------------------------------------------------------------
  -- 4. Decision dismissed -> linked proposed experiment cancelled,
  --    SKU freed for a new real row
  -- ---------------------------------------------------------------
  INSERT INTO public.brain_decisions
    (actor, lever, proposal, status, usage_class, dedupe_key, issue_key, is_test)
  VALUES
    ('selftest', 'other', 'selftest experiment proposal c', 'proposed', 'light',
     current_date::text || '-selftest:' || v_tag || '-c', 'selftest-' || v_tag || '-c', true)
  RETURNING id INTO v_d_c;

  INSERT INTO public.brain_experiments (sku, platform, lever, change_text, status, decision_id, is_test)
  VALUES (v_sku_c, 'ebay', 'title', 'selftest dismiss row', 'proposed', v_d_c, false)
  RETURNING id INTO v_e_c;

  UPDATE public.brain_decisions SET status = 'dismissed', status_note = 'selftest_dismiss' WHERE id = v_d_c;

  SELECT status, closed_reason, outcome, closed_at
    INTO v_status, v_reason, v_outcome, v_closed
    FROM public.brain_experiments WHERE id = v_e_c;
  IF v_status IS DISTINCT FROM 'cancelled' OR v_reason IS DISTINCT FROM 'decision_dismissed'
     OR v_outcome IS NOT NULL OR v_closed IS NULL THEN
    RAISE EXCEPTION 'brain_experiments_selftest_FAILED: dismiss left experiment at % / % / outcome % / closed_at % (want cancelled / decision_dismissed / null / set)',
      v_status, v_reason, v_outcome, v_closed;
  END IF;

  BEGIN
    INSERT INTO public.brain_experiments (sku, platform, lever, change_text, status, is_test)
    VALUES (v_sku_c, 'ebay', 'image', 'selftest after dismiss', 'proposed', false);
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'brain_experiments_selftest_FAILED: SKU still locked after its decision was dismissed';
  END;

  -- ---------------------------------------------------------------
  -- 5a. Owner bell Undo: decision acted -> reverted closes the
  --     mid-window active experiment and stamps reverted_on_channel_at
  -- ---------------------------------------------------------------
  INSERT INTO public.brain_decisions
    (actor, lever, proposal, status, usage_class, dedupe_key, issue_key, is_test)
  VALUES
    ('selftest', 'other', 'selftest experiment proposal d', 'proposed', 'light',
     current_date::text || '-selftest:' || v_tag || '-d', 'selftest-' || v_tag || '-d', true)
  RETURNING id INTO v_d_d;
  UPDATE public.brain_decisions SET status = 'approved', status_note = 'selftest_approve' WHERE id = v_d_d;
  UPDATE public.brain_decisions SET status = 'acted',    status_note = 'selftest_act'     WHERE id = v_d_d;

  INSERT INTO public.brain_experiments
    (sku, platform, lever, change_text, status, decision_id, started_at, window_days, window_ends_at, is_test)
  VALUES
    (v_sku_d, 'ebay', 'price', 'selftest undo row', 'active', v_d_d,
     now() - interval '5 days', 21, now() + interval '16 days', false)
  RETURNING id INTO v_e_d;

  UPDATE public.brain_decisions SET status = 'reverted', status_note = 'owner_undo' WHERE id = v_d_d;

  SELECT status, outcome, status_note, reverted_on_channel_at, closed_at
    INTO v_status, v_outcome, v_note, v_stamp, v_closed
    FROM public.brain_experiments WHERE id = v_e_d;
  IF v_status IS DISTINCT FROM 'reverted' OR v_outcome IS DISTINCT FROM 'revert'
     OR v_note IS DISTINCT FROM 'owner_manual_undo' OR v_stamp IS NULL OR v_closed IS NULL THEN
    RAISE EXCEPTION 'brain_experiments_selftest_FAILED: owner Undo left experiment at % / % / % / reverted_on_channel_at % / closed_at %',
      v_status, v_outcome, v_note, v_stamp, v_closed;
  END IF;

  SELECT revert_pending INTO v_pending FROM public.v_brain_experiments_history WHERE id = v_e_d;
  IF v_pending IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'brain_experiments_selftest_FAILED: owner Undo left revert_pending = % (want false)', v_pending;
  END IF;

  -- ---------------------------------------------------------------
  -- 5b. Evaluator revert (status_note 'experiment_*'): experiment is
  --     closed first, then the decision moves; channel undo still
  --     pending, so reverted_on_channel_at stays null
  -- ---------------------------------------------------------------
  INSERT INTO public.brain_decisions
    (actor, lever, proposal, status, usage_class, dedupe_key, issue_key, is_test)
  VALUES
    ('selftest', 'other', 'selftest experiment proposal e', 'proposed', 'light',
     current_date::text || '-selftest:' || v_tag || '-e', 'selftest-' || v_tag || '-e', true)
  RETURNING id INTO v_d_e;
  UPDATE public.brain_decisions SET status = 'approved', status_note = 'selftest_approve' WHERE id = v_d_e;
  UPDATE public.brain_decisions SET status = 'acted',    status_note = 'selftest_act'     WHERE id = v_d_e;

  INSERT INTO public.brain_experiments
    (sku, platform, lever, change_text, status, decision_id, started_at, window_days, window_ends_at, is_test)
  VALUES
    (v_sku_e, 'ebay', 'price', E'  Lower   PRICE\tto $9.99  ', 'active', v_d_e,
     now() - interval '22 days', 21, now() - interval '1 day', false)
  RETURNING id INTO v_e_e;

  UPDATE public.brain_experiments
     SET status = 'reverted', harm = true, harm_reason = 'selftest_negative_profit',
         closed_reason = 'window_close', status_note = 'experiment_harm_revert_needed'
   WHERE id = v_e_e;
  UPDATE public.brain_decisions
     SET status = 'reverted', status_note = 'experiment_harm_revert_needed'
   WHERE id = v_d_e;

  SELECT reverted_on_channel_at INTO v_stamp FROM public.brain_experiments WHERE id = v_e_e;
  SELECT revert_pending INTO v_pending FROM public.v_brain_experiments_history WHERE id = v_e_e;
  IF v_stamp IS NOT NULL OR v_pending IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'brain_experiments_selftest_FAILED: evaluator revert stamped reverted_on_channel_at % / revert_pending % (want null / true)',
      v_stamp, v_pending;
  END IF;

  -- ---------------------------------------------------------------
  -- 6. v_brain_failed_patterns: normalized fingerprint, NOT is_test
  -- ---------------------------------------------------------------
  SELECT change_fingerprint INTO v_note FROM public.brain_experiments WHERE id = v_e_e;
  IF v_note IS DISTINCT FROM 'lower price to $9.99' THEN
    RAISE EXCEPTION 'brain_experiments_selftest_FAILED: fingerprint is %, want lower price to $9.99', v_note;
  END IF;

  SELECT count(*) INTO v_count
    FROM public.v_brain_failed_patterns
   WHERE sku = v_sku_e AND platform = 'ebay' AND lever = 'price'
     AND change_fingerprint = lower(btrim(regexp_replace('lower price   TO $9.99', '\s+', ' ', 'g')));
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'brain_experiments_selftest_FAILED: v_brain_failed_patterns has % rows for the normalized fingerprint, want 1', v_count;
  END IF;

  -- An is_test revert must not appear as a failed pattern.
  INSERT INTO public.brain_experiments
    (sku, platform, lever, change_text, status, started_at, window_days, window_ends_at, is_test)
  VALUES
    (v_sku_e, 'ebay', 'ads', 'selftest test revert', 'active',
     now() - interval '22 days', 21, now() - interval '1 day', true)
  RETURNING id INTO v_e2;
  UPDATE public.brain_experiments SET status = 'reverted' WHERE id = v_e2;

  SELECT count(*) INTO v_count FROM public.v_brain_failed_patterns WHERE sku = v_sku_e;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'brain_experiments_selftest_FAILED: v_brain_failed_patterns has % rows for the SKU, want 1 (is_test revert leaked)', v_count;
  END IF;

  -- Open view hides is_test rows; real open row on sku_a is visible.
  SELECT count(*) INTO v_count FROM public.v_brain_experiments_active WHERE sku = v_sku_a;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'brain_experiments_selftest_FAILED: v_brain_experiments_active has % rows for sku_a, want 1 (real row only)', v_count;
  END IF;

  -- ---------------------------------------------------------------
  -- 7. Privileges
  -- ---------------------------------------------------------------
  FOREACH v_rel IN ARRAY ARRAY[
    'public.brain_experiments',
    'public.v_brain_experiments_active',
    'public.v_brain_experiments_history',
    'public.v_brain_failed_patterns'
  ] LOOP
    IF has_table_privilege('anon', v_rel, 'SELECT') THEN
      RAISE EXCEPTION 'brain_experiments_selftest_FAILED: anon can SELECT %', v_rel;
    END IF;
  END LOOP;

  IF has_table_privilege('anon', 'public.brain_experiments', 'INSERT')
     OR has_table_privilege('authenticated', 'public.brain_experiments', 'INSERT')
     OR has_table_privilege('authenticated', 'public.brain_experiments', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.brain_experiments', 'DELETE') THEN
    RAISE EXCEPTION 'brain_experiments_selftest_FAILED: anon or authenticated can write brain_experiments';
  END IF;

  IF NOT has_table_privilege('authenticated', 'public.brain_experiments', 'SELECT') THEN
    RAISE EXCEPTION 'brain_experiments_selftest_FAILED: authenticated lost SELECT on brain_experiments (admin reads need it; RLS limits rows)';
  END IF;

  IF has_function_privilege('anon', 'public.brain_experiments_guard()', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.brain_experiments_guard()', 'EXECUTE')
     OR has_function_privilege('anon', 'public.brain_decisions_experiment_unlock()', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.brain_decisions_experiment_unlock()', 'EXECUTE') THEN
    RAISE EXCEPTION 'brain_experiments_selftest_FAILED: anon or authenticated can execute an experiment trigger function';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_class
     WHERE oid = 'public.brain_experiments'::regclass AND relrowsecurity
  ) THEN
    RAISE EXCEPTION 'brain_experiments_selftest_FAILED: RLS is not enabled on brain_experiments';
  END IF;

  -- ---------------------------------------------------------------
  -- All asserts passed: roll everything back.
  -- ---------------------------------------------------------------
  RAISE EXCEPTION 'brain_experiments_selftest_passed';
END
$selftest$;
