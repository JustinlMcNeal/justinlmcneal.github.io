-- ================================================================
-- KK Brain decision log — rolled-back SQL self-test
-- (brain/05-decision-log phase 9)
-- Run AFTER 20261208_brain_decisions.sql and 20261209_brain_decisions_triggers.sql
-- (phase 11, Auto under the standing go). Run as the SQL editor /
-- postgres role (service role equivalent).
--
-- One DO block. Every row it writes is synthetic (bell key contains
-- "smoke", decisions is_test = true) and EVERYTHING ROLLS BACK: the
-- block always ends with
--     RAISE EXCEPTION 'brain_decisions_selftest_passed'
-- so the expected, passing output is an ERROR whose message is exactly
--     brain_decisions_selftest_passed
-- Any other message is a failure; failures start with
--     brain_decisions_selftest_FAILED:
-- The expire RPC call inside may touch real proposed rows older than
-- 14 days; that too is rolled back by the final exception.
--
-- Asserts:
--   1. bell insert with decision_id links brain_decisions.notification_id
--   2. brain_decision_events gains exactly one row per insert and per
--      legal move (and none for a non-status update)
--   3. setting dismissed_at on the bell row moves proposed -> dismissed
--      (status_note owner_dismiss); setting acted_at moves
--      proposed -> approved (owner_act_link)
--   4. the guard rejects dismissed -> acted (and writes no event)
--   5. a duplicate dedupe_key insert is ignored by ON CONFLICT
--   6. brain_expire_open_decisions skips is_test rows
--   7. anon cannot select the three tables or two views, and cannot
--      execute the expire RPC
-- ================================================================

DO $selftest$
DECLARE
  v_tag      text := 'selftest-' || replace(gen_random_uuid()::text, '-', '');
  v_key1     text;
  v_key2     text;
  v_key3     text;
  v_key4     text;
  v_d1       uuid;  -- bell dismiss path + illegal move
  v_d2       uuid;  -- legal-move chain
  v_d3       uuid;  -- old is_test row for the expire RPC
  v_d4       uuid;  -- bell act-link path
  v_n1       uuid;
  v_n4       uuid;
  v_status   text;
  v_note     text;
  v_count    integer;
  v_rows     integer;
  v_rejected boolean;
  v_rel      text;
BEGIN
  v_key1 := current_date::text || '-smoke:' || v_tag || '-a';
  v_key2 := current_date::text || '-smoke:' || v_tag || '-b';
  v_key3 := current_date::text || '-smoke:' || v_tag || '-c';
  v_key4 := current_date::text || '-smoke:' || v_tag || '-d';

  -- ---------------------------------------------------------------
  -- 1. Synthetic decision + linked bell row
  -- ---------------------------------------------------------------
  INSERT INTO public.brain_decisions
    (actor, lever, proposal, status, usage_class, dedupe_key, issue_key, is_test)
  VALUES
    ('selftest', 'other', 'selftest proposal a', 'proposed', 'light', v_key1, v_tag || '-a', true)
  RETURNING id INTO v_d1;

  INSERT INTO public.brain_notifications
    (dedupe_key, theme, title, created_for_date, payload, decision_id)
  VALUES
    (v_key1, 'selftest', 'selftest bell a', current_date,
     jsonb_build_object('item_id', v_tag || '-a', 'propose_only', true), v_d1)
  RETURNING id INTO v_n1;

  SELECT notification_id::text INTO v_note FROM public.brain_decisions WHERE id = v_d1;
  IF v_note IS DISTINCT FROM v_n1::text THEN
    RAISE EXCEPTION 'brain_decisions_selftest_FAILED: bell link did not set notification_id (got %, want %)', v_note, v_n1;
  END IF;

  SELECT count(*) INTO v_count FROM public.brain_decision_events WHERE decision_id = v_d1;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'brain_decisions_selftest_FAILED: insert wrote % events for d1, want 1', v_count;
  END IF;

  -- ---------------------------------------------------------------
  -- 2. One event per legal move (d2 walks a chain of legal moves)
  --    proposed -> approved -> acted -> reverted -> approved
  --             -> failed -> approved -> acted -> inconclusive
  -- ---------------------------------------------------------------
  INSERT INTO public.brain_decisions
    (actor, lever, proposal, status, usage_class, dedupe_key, issue_key, is_test)
  VALUES
    ('selftest', 'other', 'selftest proposal b', 'proposed', 'light', v_key2, v_tag || '-b', true)
  RETURNING id INTO v_d2;

  UPDATE public.brain_decisions SET status = 'approved',     status_note = 'st1' WHERE id = v_d2;
  UPDATE public.brain_decisions SET status = 'acted',        status_note = 'st2' WHERE id = v_d2;
  UPDATE public.brain_decisions SET status = 'reverted',     status_note = 'st3' WHERE id = v_d2;
  UPDATE public.brain_decisions SET status = 'approved',     status_note = 'st4' WHERE id = v_d2;
  UPDATE public.brain_decisions SET status = 'failed',       status_note = 'st5' WHERE id = v_d2;
  UPDATE public.brain_decisions SET status = 'approved',     status_note = 'st6' WHERE id = v_d2;
  UPDATE public.brain_decisions SET status = 'acted',        status_note = 'st7' WHERE id = v_d2;
  UPDATE public.brain_decisions SET status = 'inconclusive', status_note = 'st8' WHERE id = v_d2;
  -- Non-status update: must not write an event.
  UPDATE public.brain_decisions SET rationale = 'selftest no-move' WHERE id = v_d2;

  SELECT count(*) INTO v_count FROM public.brain_decision_events WHERE decision_id = v_d2;
  IF v_count <> 9 THEN
    RAISE EXCEPTION 'brain_decisions_selftest_FAILED: d2 has % events, want 9 (1 insert + 8 legal moves)', v_count;
  END IF;

  SELECT count(*) INTO v_count
    FROM public.brain_decision_events
   WHERE decision_id = v_d2
     AND from_status = 'acted' AND to_status = 'inconclusive' AND note = 'st8';
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'brain_decisions_selftest_FAILED: last d2 event missing from/to/note (acted -> inconclusive, st8)';
  END IF;

  SELECT decided_at IS NOT NULL INTO v_rejected FROM public.brain_decisions WHERE id = v_d2;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_decisions_selftest_FAILED: decided_at not set after first move past proposed';
  END IF;

  -- ---------------------------------------------------------------
  -- 3a. Bell dismiss moves proposed -> dismissed
  -- ---------------------------------------------------------------
  UPDATE public.brain_notifications SET dismissed_at = now() WHERE id = v_n1;

  SELECT status, status_note INTO v_status, v_note FROM public.brain_decisions WHERE id = v_d1;
  IF v_status IS DISTINCT FROM 'dismissed' OR v_note IS DISTINCT FROM 'owner_dismiss' THEN
    RAISE EXCEPTION 'brain_decisions_selftest_FAILED: bell dismiss left d1 at % / % (want dismissed / owner_dismiss)', v_status, v_note;
  END IF;

  SELECT count(*) INTO v_count FROM public.brain_decision_events WHERE decision_id = v_d1;
  IF v_count <> 2 THEN
    RAISE EXCEPTION 'brain_decisions_selftest_FAILED: d1 has % events after dismiss, want 2', v_count;
  END IF;

  -- ---------------------------------------------------------------
  -- 3b. Bell act-link moves proposed -> approved
  -- ---------------------------------------------------------------
  INSERT INTO public.brain_decisions
    (actor, lever, proposal, status, usage_class, dedupe_key, issue_key, is_test)
  VALUES
    ('selftest', 'other', 'selftest proposal d', 'proposed', 'light', v_key4, v_tag || '-d', true)
  RETURNING id INTO v_d4;

  INSERT INTO public.brain_notifications
    (dedupe_key, theme, title, created_for_date, payload, decision_id)
  VALUES
    (v_key4, 'selftest', 'selftest bell d', current_date,
     jsonb_build_object('item_id', v_tag || '-d', 'propose_only', true), v_d4)
  RETURNING id INTO v_n4;

  UPDATE public.brain_notifications SET acted_at = now() WHERE id = v_n4;

  SELECT status, status_note INTO v_status, v_note FROM public.brain_decisions WHERE id = v_d4;
  IF v_status IS DISTINCT FROM 'approved' OR v_note IS DISTINCT FROM 'owner_act_link' THEN
    RAISE EXCEPTION 'brain_decisions_selftest_FAILED: bell act-link left d4 at % / % (want approved / owner_act_link)', v_status, v_note;
  END IF;

  -- ---------------------------------------------------------------
  -- 4. Guard rejects dismissed -> acted (and writes no event)
  -- ---------------------------------------------------------------
  v_rejected := false;
  BEGIN
    UPDATE public.brain_decisions SET status = 'acted' WHERE id = v_d1;
  EXCEPTION WHEN check_violation THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_decisions_selftest_FAILED: guard allowed dismissed -> acted';
  END IF;

  SELECT status INTO v_status FROM public.brain_decisions WHERE id = v_d1;
  SELECT count(*) INTO v_count FROM public.brain_decision_events WHERE decision_id = v_d1;
  IF v_status IS DISTINCT FROM 'dismissed' OR v_count <> 2 THEN
    RAISE EXCEPTION 'brain_decisions_selftest_FAILED: rejected move changed d1 (status %, events %)', v_status, v_count;
  END IF;

  -- ---------------------------------------------------------------
  -- 5. Duplicate dedupe_key is ignored by ON CONFLICT
  -- ---------------------------------------------------------------
  INSERT INTO public.brain_decisions
    (actor, lever, proposal, status, usage_class, dedupe_key, issue_key, is_test)
  VALUES
    ('selftest', 'other', 'selftest duplicate a', 'proposed', 'light', v_key1, v_tag || '-a', true)
  ON CONFLICT (dedupe_key) DO NOTHING;
  GET DIAGNOSTICS v_rows = ROW_COUNT;

  SELECT count(*) INTO v_count FROM public.brain_decisions WHERE dedupe_key = v_key1;
  IF v_rows <> 0 OR v_count <> 1 THEN
    RAISE EXCEPTION 'brain_decisions_selftest_FAILED: duplicate dedupe_key inserted (row_count %, rows with key %)', v_rows, v_count;
  END IF;

  -- ---------------------------------------------------------------
  -- 6. Expire RPC skips is_test rows (d3 is 30 days old, is_test)
  -- ---------------------------------------------------------------
  INSERT INTO public.brain_decisions
    (ts, actor, lever, proposal, status, usage_class, dedupe_key, issue_key, is_test)
  VALUES
    (now() - interval '30 days', 'selftest', 'other', 'selftest proposal c', 'proposed', 'light',
     v_key3, v_tag || '-c', true)
  RETURNING id INTO v_d3;

  PERFORM public.brain_expire_open_decisions(current_date, ARRAY[]::text[], true);

  SELECT status INTO v_status FROM public.brain_decisions WHERE id = v_d3;
  IF v_status IS DISTINCT FROM 'proposed' THEN
    RAISE EXCEPTION 'brain_decisions_selftest_FAILED: expire RPC moved is_test row to %', v_status;
  END IF;

  -- ---------------------------------------------------------------
  -- 7. anon cannot select tables / views or execute the RPC
  -- ---------------------------------------------------------------
  FOREACH v_rel IN ARRAY ARRAY[
    'public.brain_decisions',
    'public.brain_decision_events',
    'public.brain_metric_snapshots',
    'public.v_brain_decisions_recent',
    'public.v_brain_decisions_open'
  ] LOOP
    IF has_table_privilege('anon', v_rel, 'SELECT') THEN
      RAISE EXCEPTION 'brain_decisions_selftest_FAILED: anon can SELECT %', v_rel;
    END IF;
  END LOOP;

  IF has_function_privilege('anon', 'public.brain_expire_open_decisions(date, text[], boolean)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.brain_expire_open_decisions(date, text[], boolean)', 'EXECUTE') THEN
    RAISE EXCEPTION 'brain_decisions_selftest_FAILED: anon or authenticated can execute brain_expire_open_decisions';
  END IF;

  -- ---------------------------------------------------------------
  -- All asserts passed: roll everything back.
  -- ---------------------------------------------------------------
  RAISE EXCEPTION 'brain_decisions_selftest_passed';
END
$selftest$;
