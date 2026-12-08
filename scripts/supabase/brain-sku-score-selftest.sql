-- ================================================================
-- KK Brain SKU score — rolled-back SQL self-test
-- (brain/06-sku-score phase 5)
-- Run AFTER supabase/migrations/20261219_brain_sku_scores.sql is applied
-- (gated phase 10), as the postgres / service role via:
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-sku-score-selftest.sql \
--     --expect-error brain_sku_score_selftest_passed
--
-- One DO block. Every row it writes is synthetic (sku starts with
-- "__selftest__") and EVERYTHING ROLLS BACK: the block always ends with
--     RAISE EXCEPTION 'brain_sku_score_selftest_passed'
-- so the expected, passing output is an ERROR whose message is exactly
--     brain_sku_score_selftest_passed
-- Any other message is a failure; failures start with
--     brain_sku_score_selftest_FAILED:
--
-- Asserts:
--   1. valid scored / excluded / unscored / insufficient_data rows insert
--   2. score < 0 and score > 100 fail the range check (both tables)
--   3. excluded + numeric score and scored + NULL score fail the
--      state/score integrity check (both tables)
--   4. same-day (sku, platform, score_date) upsert adds 0 duplicate
--      history rows and updates the score in place
--   5. v_brain_sku_scores_heat exposes the expected columns and pivots
--      the synthetic sku into one row
--   6. anon has no SELECT privilege on the two tables or the view
-- ================================================================

DO $selftest$
DECLARE
  v_sku      text := '__selftest__' || replace(gen_random_uuid()::text, '-', '');
  v_cv       text := '2026-12-v1';
  v_date     date := (now() AT TIME ZONE 'America/New_York')::date;
  v_count    integer;
  v_score    numeric;
  v_rejected boolean;
  v_rel      text;
  v_col      text;
  v_missing  text[] := ARRAY[]::text[];
BEGIN
  -- ---------------------------------------------------------------
  -- 1. Valid rows for every state insert cleanly
  -- ---------------------------------------------------------------
  INSERT INTO public.brain_sku_scores
    (sku, platform, state, score, confidence, subscores, why, coefficients_version)
  VALUES
    (v_sku, 'overall', 'scored',            50.00, 'low',  '{"profit": null}'::jsonb,
       '{"overall_equals_ebay": true, "top_drag": "profit"}'::jsonb, v_cv),
    (v_sku, 'ebay',    'scored',            50.00, 'low',  '{"profit": null}'::jsonb,
       '{"top_drag": "profit", "is_virtual_bundle": true}'::jsonb, v_cv),
    (v_sku, 'site',    'unscored',          NULL,  'none', '{}'::jsonb, '{}'::jsonb, v_cv),
    (v_sku, 'amazon',  'insufficient_data', NULL,  'none', '{}'::jsonb, '{}'::jsonb, v_cv),
    (v_sku, 'tiktok',  'excluded',          NULL,  'none', '{}'::jsonb,
       '{"excluded": "ebay_do_not_list"}'::jsonb, v_cv);

  SELECT count(*) INTO v_count FROM public.brain_sku_scores WHERE sku = v_sku;
  IF v_count <> 5 THEN
    RAISE EXCEPTION 'brain_sku_score_selftest_FAILED: valid inserts wrote % rows, want 5', v_count;
  END IF;

  -- ---------------------------------------------------------------
  -- 2. Range check: score < 0 and > 100 fail (scores + history)
  -- ---------------------------------------------------------------
  v_rejected := false;
  BEGIN
    UPDATE public.brain_sku_scores SET score = -1 WHERE sku = v_sku AND platform = 'ebay';
  EXCEPTION WHEN check_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_sku_score_selftest_FAILED: brain_sku_scores accepted score -1';
  END IF;

  v_rejected := false;
  BEGIN
    UPDATE public.brain_sku_scores SET score = 100.01 WHERE sku = v_sku AND platform = 'ebay';
  EXCEPTION WHEN check_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_sku_score_selftest_FAILED: brain_sku_scores accepted score 100.01';
  END IF;

  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_sku_score_history
      (score_date, sku, platform, state, score, confidence, coefficients_version)
    VALUES (v_date, v_sku, 'ebay', 'scored', -0.01, 'low', v_cv);
  EXCEPTION WHEN check_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_sku_score_selftest_FAILED: brain_sku_score_history accepted score -0.01';
  END IF;

  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_sku_score_history
      (score_date, sku, platform, state, score, confidence, coefficients_version)
    VALUES (v_date, v_sku, 'ebay', 'scored', 101, 'low', v_cv);
  EXCEPTION WHEN check_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_sku_score_selftest_FAILED: brain_sku_score_history accepted score 101';
  END IF;

  -- ---------------------------------------------------------------
  -- 3. State/score integrity: excluded + numeric and scored + NULL fail
  -- ---------------------------------------------------------------
  v_rejected := false;
  BEGIN
    UPDATE public.brain_sku_scores SET score = 10 WHERE sku = v_sku AND platform = 'tiktok';
  EXCEPTION WHEN check_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_sku_score_selftest_FAILED: brain_sku_scores accepted excluded + numeric score';
  END IF;

  v_rejected := false;
  BEGIN
    UPDATE public.brain_sku_scores SET score = NULL WHERE sku = v_sku AND platform = 'ebay';
  EXCEPTION WHEN check_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_sku_score_selftest_FAILED: brain_sku_scores accepted scored + NULL score';
  END IF;

  v_rejected := false;
  BEGIN
    UPDATE public.brain_sku_scores SET score = 40 WHERE sku = v_sku AND platform IN ('site', 'amazon');
  EXCEPTION WHEN check_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_sku_score_selftest_FAILED: brain_sku_scores accepted unscored/insufficient_data + numeric score';
  END IF;

  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_sku_score_history
      (score_date, sku, platform, state, score, confidence, coefficients_version)
    VALUES (v_date, v_sku, 'ebay', 'excluded', 12, 'none', v_cv);
  EXCEPTION WHEN check_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_sku_score_selftest_FAILED: brain_sku_score_history accepted excluded + numeric score';
  END IF;

  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_sku_score_history
      (score_date, sku, platform, state, score, confidence, coefficients_version)
    VALUES (v_date, v_sku, 'ebay', 'scored', NULL, 'low', v_cv);
  EXCEPTION WHEN check_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_sku_score_selftest_FAILED: brain_sku_score_history accepted scored + NULL score';
  END IF;

  -- unchanged after the rejected updates
  SELECT score INTO v_score FROM public.brain_sku_scores WHERE sku = v_sku AND platform = 'ebay';
  IF v_score IS DISTINCT FROM 50.00 THEN
    RAISE EXCEPTION 'brain_sku_score_selftest_FAILED: rejected updates changed ebay score to %', v_score;
  END IF;

  -- ---------------------------------------------------------------
  -- 4. Same-day history upsert is idempotent on (sku, platform, score_date)
  -- ---------------------------------------------------------------
  INSERT INTO public.brain_sku_score_history
    (score_date, sku, platform, state, score, confidence, coefficients_version)
  VALUES
    (v_date, v_sku, 'overall', 'scored',   50.00, 'low',  v_cv),
    (v_date, v_sku, 'ebay',    'scored',   50.00, 'low',  v_cv)
  ON CONFLICT (sku, platform, score_date) DO UPDATE
    SET state = EXCLUDED.state, score = EXCLUDED.score, confidence = EXCLUDED.confidence,
        subscores = EXCLUDED.subscores, why = EXCLUDED.why,
        coefficients_version = EXCLUDED.coefficients_version, computed_at = now();

  -- re-run same day with a new score
  INSERT INTO public.brain_sku_score_history
    (score_date, sku, platform, state, score, confidence, coefficients_version)
  VALUES
    (v_date, v_sku, 'overall', 'scored',   61.25, 'medium', v_cv),
    (v_date, v_sku, 'ebay',    'scored',   61.25, 'medium', v_cv)
  ON CONFLICT (sku, platform, score_date) DO UPDATE
    SET state = EXCLUDED.state, score = EXCLUDED.score, confidence = EXCLUDED.confidence,
        subscores = EXCLUDED.subscores, why = EXCLUDED.why,
        coefficients_version = EXCLUDED.coefficients_version, computed_at = now();

  SELECT count(*) INTO v_count FROM public.brain_sku_score_history WHERE sku = v_sku;
  IF v_count <> 2 THEN
    RAISE EXCEPTION 'brain_sku_score_selftest_FAILED: same-day upsert left % history rows, want 2 (0 duplicates)', v_count;
  END IF;

  SELECT count(*) INTO v_count FROM (
    SELECT 1 FROM public.brain_sku_score_history
     WHERE sku = v_sku
     GROUP BY sku, platform, score_date
    HAVING count(*) > 1
  ) d;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'brain_sku_score_selftest_FAILED: % duplicate (sku, platform, score_date) groups', v_count;
  END IF;

  SELECT score INTO v_score FROM public.brain_sku_score_history
   WHERE sku = v_sku AND platform = 'ebay' AND score_date = v_date;
  IF v_score IS DISTINCT FROM 61.25 THEN
    RAISE EXCEPTION 'brain_sku_score_selftest_FAILED: same-day upsert did not update score (got %, want 61.25)', v_score;
  END IF;

  -- plain duplicate insert (no ON CONFLICT) must be rejected by the unique key
  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_sku_score_history
      (score_date, sku, platform, state, score, confidence, coefficients_version)
    VALUES (v_date, v_sku, 'ebay', 'scored', 70, 'low', v_cv);
  EXCEPTION WHEN unique_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_sku_score_selftest_FAILED: duplicate (sku, platform, score_date) insert accepted';
  END IF;

  -- ---------------------------------------------------------------
  -- 5. v_brain_sku_scores_heat columns + one-row pivot
  -- ---------------------------------------------------------------
  FOREACH v_col IN ARRAY ARRAY[
    'sku', 'product_id', 'product_name', 'ebay_status',
    'overall_score', 'overall_state', 'overall_confidence', 'overall_delta_7d',
    'overall_top_drag', 'overall_excluded_reason',
    'ebay_score', 'ebay_state', 'ebay_confidence', 'ebay_delta_7d',
    'ebay_top_drag', 'ebay_excluded_reason',
    'site_score', 'site_state', 'site_confidence', 'site_delta_7d',
    'site_top_drag', 'site_excluded_reason',
    'amazon_score', 'amazon_state', 'amazon_confidence', 'amazon_delta_7d',
    'amazon_top_drag', 'amazon_excluded_reason',
    'is_virtual_bundle', 'coefficients_version', 'computed_at'
  ] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = 'v_brain_sku_scores_heat'
         AND column_name = v_col
    ) THEN
      v_missing := v_missing || v_col;
    END IF;
  END LOOP;
  IF array_length(v_missing, 1) IS NOT NULL THEN
    RAISE EXCEPTION 'brain_sku_score_selftest_FAILED: v_brain_sku_scores_heat missing columns %', v_missing;
  END IF;

  SELECT count(*) INTO v_count FROM public.v_brain_sku_scores_heat WHERE sku = v_sku;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'brain_sku_score_selftest_FAILED: heat view returned % rows for synthetic sku, want 1', v_count;
  END IF;

  SELECT count(*) INTO v_count FROM public.v_brain_sku_scores_heat
   WHERE sku = v_sku
     AND ebay_score = 50.00
     AND overall_score = 50.00
     AND ebay_state = 'scored'
     AND site_state = 'unscored'
     AND amazon_state = 'insufficient_data'
     AND ebay_top_drag = 'profit'
     AND is_virtual_bundle = true;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'brain_sku_score_selftest_FAILED: heat view pivot values wrong for synthetic sku';
  END IF;

  -- ---------------------------------------------------------------
  -- 6. anon cannot SELECT the tables or the view
  -- ---------------------------------------------------------------
  FOREACH v_rel IN ARRAY ARRAY[
    'public.brain_sku_scores',
    'public.brain_sku_score_history',
    'public.v_brain_sku_scores_heat'
  ] LOOP
    IF has_table_privilege('anon', v_rel, 'SELECT') THEN
      RAISE EXCEPTION 'brain_sku_score_selftest_FAILED: anon can SELECT %', v_rel;
    END IF;
  END LOOP;

  -- ---------------------------------------------------------------
  -- All asserts passed: roll everything back.
  -- ---------------------------------------------------------------
  RAISE EXCEPTION 'brain_sku_score_selftest_passed';
END
$selftest$;
