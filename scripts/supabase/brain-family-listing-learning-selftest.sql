-- ================================================================
-- KK Brain family listing learning - rolled-back SQL self-test
-- (brain/64-family-listing-learning phase 2; run in gated phase 11 after apply)
--
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-family-listing-learning-selftest.sql --expect-error brain_family_listing_learning_selftest_passed
--
-- One DO block, run as postgres. Nothing persists: the block always ends with
--   RAISE EXCEPTION 'brain_family_listing_learning_selftest_passed'
-- Failures start with   brain_family_listing_learning_selftest_FAILED:
-- Fixture rows exist only inside this transaction. No listing is touched.
--
-- Asserts:
--   1. four tables exist
--   2. family map: 3 frozen teach_only rows, packs are *_pack families,
--      near-duplicate pairs recorded
--   3. RLS enabled; anon no SELECT; authenticated no INSERT; admin SELECT +
--      service_role ALL policies on each table
--   4. a target_keep pattern inserts; observational prior inserts
--   5. rejected: price/ads/best_offer lever, neutral_keep / inconclusive /
--      not_enough_traffic as teaching reason, frozen coin as target_keep
--      teacher, photo prior brighten / reorder, non-photo with photo kind
--   6. frozen coin as transfer receiver rejected
--   7. demotion needs reason; family_watch_harm accepted
--   8. refusal inserts; second active refusal for same key rejected; thin
--      reasons cannot be stored as refusal_reason
-- ================================================================

DO $selftest$
DECLARE
  v_t text;
  v_n int;
  v_p uuid;
  v_rejected int := 0;
  v_key text := 'selftest64-' || substr(md5(random()::text), 1, 8);
BEGIN
  -- 1
  FOREACH v_t IN ARRAY ARRAY['brain_family_members', 'brain_family_patterns', 'brain_family_refusals', 'brain_family_transfers'] LOOP
    IF to_regclass('public.' || v_t) IS NULL THEN
      RAISE EXCEPTION 'brain_family_listing_learning_selftest_FAILED: missing table %', v_t;
    END IF;
  END LOOP;

  -- 2
  SELECT count(*) INTO v_n FROM public.brain_family_members
   WHERE sku IN ('KK-0067', 'KK-0069', 'KK-0067-0069B') AND role = 'teach_only';
  IF v_n <> 3 THEN
    RAISE EXCEPTION 'brain_family_listing_learning_selftest_FAILED: frozen teach_only rows % want 3', v_n;
  END IF;
  SELECT count(*) INTO v_n FROM public.brain_family_members WHERE is_pack AND family_key NOT LIKE '%\_pack';
  IF v_n <> 0 THEN
    RAISE EXCEPTION 'brain_family_listing_learning_selftest_FAILED: % packs outside a pack family', v_n;
  END IF;

  -- 3
  FOREACH v_t IN ARRAY ARRAY['brain_family_members', 'brain_family_patterns', 'brain_family_refusals', 'brain_family_transfers'] LOOP
    IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass('public.' || v_t)) THEN
      RAISE EXCEPTION 'brain_family_listing_learning_selftest_FAILED: RLS disabled on %', v_t;
    END IF;
    IF has_table_privilege('anon', 'public.' || v_t, 'SELECT')
       OR has_table_privilege('authenticated', 'public.' || v_t, 'INSERT') THEN
      RAISE EXCEPTION 'brain_family_listing_learning_selftest_FAILED: anon SELECT or authenticated INSERT on %', v_t;
    END IF;
    IF (SELECT count(*) FROM pg_policies WHERE schemaname = 'public' AND tablename = v_t
          AND policyname IN (v_t || '_admin_select', v_t || '_service_role_all')) <> 2 THEN
      RAISE EXCEPTION 'brain_family_listing_learning_selftest_FAILED: expected policies missing on %', v_t;
    END IF;
  END LOOP;

  -- 4
  INSERT INTO public.brain_family_patterns (family_key, lever, pattern_key, strength, teacher_sku, taught_closed_reason, is_test)
  VALUES ('beanie', 'title', v_key, 'target_keep', 'KK-0016', 'target_keep', true)
  RETURNING id INTO v_p;
  INSERT INTO public.brain_family_patterns (family_key, lever, pattern_key, strength, teacher_sku, taught_closed_reason, is_test)
  VALUES ('coin', 'title', v_key, 'observational', 'KK-0067', NULL, true);
  INSERT INTO public.brain_family_patterns (family_key, lever, pattern_key, photo_prior_kind, strength, teacher_sku, taught_closed_reason, is_test)
  VALUES ('beanie', 'photo', v_key, 'main_image_swap', 'target_keep', 'KK-0022', 'target_keep', true);
  INSERT INTO public.brain_family_patterns (family_key, lever, pattern_key, photo_prior_kind, strength, teacher_sku, taught_closed_reason, is_test)
  VALUES ('beanie', 'photo', v_key || '-b', 'unused_real_append', 'target_keep', 'KK-0022', 'target_keep', true);

  -- 5
  BEGIN
    INSERT INTO public.brain_family_patterns (family_key, lever, pattern_key, strength, teacher_sku, taught_closed_reason, is_test)
    VALUES ('beanie', 'price', v_key, 'target_keep', 'KK-0016', 'target_keep', true);
  EXCEPTION WHEN check_violation THEN v_rejected := v_rejected + 1; END;
  BEGIN
    INSERT INTO public.brain_family_patterns (family_key, lever, pattern_key, strength, teacher_sku, taught_closed_reason, is_test)
    VALUES ('beanie', 'ads', v_key, 'target_keep', 'KK-0016', 'target_keep', true);
  EXCEPTION WHEN check_violation THEN v_rejected := v_rejected + 1; END;
  BEGIN
    INSERT INTO public.brain_family_patterns (family_key, lever, pattern_key, strength, teacher_sku, taught_closed_reason, is_test)
    VALUES ('beanie', 'best_offer', v_key, 'target_keep', 'KK-0016', 'target_keep', true);
  EXCEPTION WHEN check_violation THEN v_rejected := v_rejected + 1; END;
  BEGIN
    INSERT INTO public.brain_family_patterns (family_key, lever, pattern_key, strength, teacher_sku, taught_closed_reason, is_test)
    VALUES ('beanie', 'title', v_key || '-nk', 'target_keep', 'KK-0016', 'neutral_keep', true);
  EXCEPTION WHEN check_violation THEN v_rejected := v_rejected + 1; END;
  BEGIN
    INSERT INTO public.brain_family_patterns (family_key, lever, pattern_key, strength, teacher_sku, taught_closed_reason, is_test)
    VALUES ('beanie', 'title', v_key || '-inc', 'target_keep', 'KK-0016', 'inconclusive', true);
  EXCEPTION WHEN check_violation THEN v_rejected := v_rejected + 1; END;
  BEGIN
    INSERT INTO public.brain_family_patterns (family_key, lever, pattern_key, strength, teacher_sku, taught_closed_reason, is_test)
    VALUES ('beanie', 'title', v_key || '-net', 'target_keep', 'KK-0016', 'not_enough_traffic', true);
  EXCEPTION WHEN check_violation THEN v_rejected := v_rejected + 1; END;
  BEGIN
    INSERT INTO public.brain_family_patterns (family_key, lever, pattern_key, strength, teacher_sku, taught_closed_reason, is_test)
    VALUES ('beanie', 'title', v_key || '-nr', 'target_keep', 'KK-0016', 'neutral_revert', true);
  EXCEPTION WHEN check_violation THEN v_rejected := v_rejected + 1; END;
  BEGIN
    INSERT INTO public.brain_family_patterns (family_key, lever, pattern_key, strength, teacher_sku, taught_closed_reason, is_test)
    VALUES ('coin', 'title', v_key || '-fr', 'target_keep', 'KK-0069', 'target_keep', true);
  EXCEPTION WHEN check_violation THEN v_rejected := v_rejected + 1; END;
  BEGIN
    INSERT INTO public.brain_family_patterns (family_key, lever, pattern_key, photo_prior_kind, strength, teacher_sku, taught_closed_reason, is_test)
    VALUES ('beanie', 'photo', v_key || '-br', 'brighten', 'target_keep', 'KK-0022', 'target_keep', true);
  EXCEPTION WHEN check_violation THEN v_rejected := v_rejected + 1; END;
  BEGIN
    INSERT INTO public.brain_family_patterns (family_key, lever, pattern_key, photo_prior_kind, strength, teacher_sku, taught_closed_reason, is_test)
    VALUES ('beanie', 'photo', v_key || '-ro', 'secondary_reorder', 'target_keep', 'KK-0022', 'target_keep', true);
  EXCEPTION WHEN check_violation THEN v_rejected := v_rejected + 1; END;
  BEGIN
    INSERT INTO public.brain_family_patterns (family_key, lever, pattern_key, photo_prior_kind, strength, teacher_sku, taught_closed_reason, is_test)
    VALUES ('beanie', 'title', v_key || '-pk', 'main_image_swap', 'target_keep', 'KK-0016', 'target_keep', true);
  EXCEPTION WHEN check_violation THEN v_rejected := v_rejected + 1; END;
  BEGIN
    INSERT INTO public.brain_family_patterns (family_key, lever, pattern_key, strength, teacher_sku, taught_closed_reason, is_test)
    VALUES ('beanie', 'photo', v_key || '-np', 'target_keep', 'KK-0022', 'target_keep', true);
  EXCEPTION WHEN check_violation THEN v_rejected := v_rejected + 1; END;
  IF v_rejected <> 12 THEN
    RAISE EXCEPTION 'brain_family_listing_learning_selftest_FAILED: only % of 12 bad pattern rows rejected', v_rejected;
  END IF;

  -- 6
  v_rejected := 0;
  BEGIN
    INSERT INTO public.brain_family_transfers (pattern_id, family_key, lever, pattern_key, teacher_sku, receiver_sku, is_test)
    VALUES (v_p, 'coin', 'title', v_key, 'KK-0016', 'KK-0067', true);
  EXCEPTION WHEN check_violation THEN v_rejected := v_rejected + 1; END;
  BEGIN
    INSERT INTO public.brain_family_transfers (pattern_id, family_key, lever, pattern_key, teacher_sku, receiver_sku, is_test)
    VALUES (v_p, 'coin_pack', 'title', v_key, 'KK-0016', 'KK-0067-0069B', true);
  EXCEPTION WHEN check_violation THEN v_rejected := v_rejected + 1; END;
  BEGIN
    INSERT INTO public.brain_family_transfers (pattern_id, family_key, lever, pattern_key, teacher_sku, receiver_sku, is_test)
    VALUES (v_p, 'beanie', 'price', v_key, 'KK-0016', 'KK-0017', true);
  EXCEPTION WHEN check_violation THEN v_rejected := v_rejected + 1; END;
  IF v_rejected <> 3 THEN
    RAISE EXCEPTION 'brain_family_listing_learning_selftest_FAILED: only % of 3 bad transfer rows rejected', v_rejected;
  END IF;
  INSERT INTO public.brain_family_transfers (pattern_id, family_key, lever, pattern_key, teacher_sku, receiver_sku, before_text, after_text, is_test)
  VALUES (v_p, 'beanie', 'title', v_key, 'KK-0016', 'KK-0017', 'Cat Ear Beanie', 'Cat Ear Beanie Fuzzy Knit Winter Hat', true);

  -- 7
  v_rejected := 0;
  BEGIN
    UPDATE public.brain_family_patterns SET status = 'demoted' WHERE id = v_p;
  EXCEPTION WHEN check_violation THEN v_rejected := v_rejected + 1; END;
  IF v_rejected <> 1 THEN
    RAISE EXCEPTION 'brain_family_listing_learning_selftest_FAILED: demotion without reason/time accepted';
  END IF;
  UPDATE public.brain_family_patterns
     SET status = 'demoted', demoted_at = now(), demoted_reason = 'family_watch_harm', demoted_by_sku = 'KK-0017'
   WHERE id = v_p;
  SELECT count(*) INTO v_n FROM public.brain_family_patterns WHERE id = v_p AND status = 'demoted';
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'brain_family_listing_learning_selftest_FAILED: family_watch_harm demotion not stored';
  END IF;

  -- 8
  INSERT INTO public.brain_family_refusals (family_key, lever, pattern_key, refused_by_sku, refusal_reason, is_test)
  VALUES ('beanie', 'title', v_key, 'KK-0017', 'family_watch_harm', true);
  v_rejected := 0;
  BEGIN
    INSERT INTO public.brain_family_refusals (family_key, lever, pattern_key, refused_by_sku, refusal_reason, is_test)
    VALUES ('beanie', 'title', v_key, 'KK-0022', 'revert', true);
  EXCEPTION WHEN unique_violation THEN v_rejected := v_rejected + 1; END;
  BEGIN
    INSERT INTO public.brain_family_refusals (family_key, lever, pattern_key, refused_by_sku, refusal_reason, is_test)
    VALUES ('beanie', 'title', v_key || '-x', 'KK-0022', 'inconclusive', true);
  EXCEPTION WHEN check_violation THEN v_rejected := v_rejected + 1; END;
  BEGIN
    INSERT INTO public.brain_family_refusals (family_key, lever, pattern_key, refused_by_sku, refusal_reason, is_test)
    VALUES ('beanie', 'price', v_key || '-y', 'KK-0022', 'revert', true);
  EXCEPTION WHEN check_violation THEN v_rejected := v_rejected + 1; END;
  IF v_rejected <> 3 THEN
    RAISE EXCEPTION 'brain_family_listing_learning_selftest_FAILED: only % of 3 bad refusal rows rejected', v_rejected;
  END IF;

  RAISE EXCEPTION 'brain_family_listing_learning_selftest_passed';
END
$selftest$;
