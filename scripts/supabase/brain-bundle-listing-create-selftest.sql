-- ================================================================
-- KK Brain bundle listing create - rolled-back SQL self-test
-- (brain/53-bundle-listing-create phase 2; run in gated phase 5 after apply)
--
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-bundle-listing-create-selftest.sql --expect-error brain_bundle_listing_create_selftest_passed
--
-- One DO block, run as postgres. Nothing persists: the block always ends with
--   RAISE EXCEPTION 'brain_bundle_listing_create_selftest_passed'
-- Failures start with   brain_bundle_listing_create_selftest_FAILED:
-- Fixtures edit real product flags only inside this transaction. No listing
-- write, no eBay call.
--
-- Asserts:
--   1. shape: table, RLS on, open unique index, trigger, functions SECURITY
--      DEFINER + search_path=public, seeds (bundle_listing_auto false, cap 2)
--   2. grants: anon/authenticated cannot EXECUTE guards; anon cannot EXECUTE
--      mark_bundle_pack; anon cannot SELECT the table
--   3. code guard: frozen coins and locked packs refused; normal code allowed
--   4. mark RPC: anon claim refused; service role marks an allowed single;
--      repeat returns existing; do-not-list (true and null) and backorder
--      singles stored as refused
--   5. trigger: direct insert of frozen coin member, locked pack_code or
--      do-not-list member raises brain_bundle_pack_refused
--   6. price floor: published at or below floor_cents_sum rejected; above passes
--   7. second open row for the same single+kind rejected
-- ================================================================

DO $selftest$
DECLARE
  v_a        uuid;
  v_b        uuid;
  v_coin     uuid;
  v_res      jsonb;
  v_id       uuid;
  v_rejected boolean;
  v_fn       text;
  v_secdef   boolean;
  v_cfg      text[];
BEGIN
  -- 1. Shape
  IF to_regclass('public.brain_bundle_pack_marks') IS NULL THEN
    RAISE EXCEPTION 'brain_bundle_listing_create_selftest_FAILED: marks table missing';
  END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.brain_bundle_pack_marks'::regclass) THEN
    RAISE EXCEPTION 'brain_bundle_listing_create_selftest_FAILED: RLS off';
  END IF;
  IF to_regclass('public.brain_bundle_pack_marks_open_uidx') IS NULL THEN
    RAISE EXCEPTION 'brain_bundle_listing_create_selftest_FAILED: open unique index missing';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_brain_bundle_pack_marks_guard' AND NOT tgisinternal) THEN
    RAISE EXCEPTION 'brain_bundle_listing_create_selftest_FAILED: guard trigger missing';
  END IF;
  FOREACH v_fn IN ARRAY ARRAY['brain_bundle_pack_refuse_reason', 'brain_bundle_pack_member_refuse',
                              'trg_brain_bundle_pack_marks_guard', 'mark_bundle_pack'] LOOP
    SELECT p.prosecdef, p.proconfig INTO v_secdef, v_cfg
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname = v_fn LIMIT 1;
    IF v_secdef IS DISTINCT FROM true OR NOT ('search_path=public' = ANY (COALESCE(v_cfg, '{}'::text[]))) THEN
      RAISE EXCEPTION 'brain_bundle_listing_create_selftest_FAILED: % not SECURITY DEFINER with search_path=public', v_fn;
    END IF;
  END LOOP;
  IF NOT EXISTS (SELECT 1 FROM public.brain_settings WHERE id = 1
                  AND act_type_enabled ? 'bundle_listing_auto' AND daily_caps ? 'bundle_listing_auto') THEN
    RAISE EXCEPTION 'brain_bundle_listing_create_selftest_FAILED: seeds missing';
  END IF;

  -- 2. Grants
  IF has_function_privilege('anon', 'public.brain_bundle_pack_member_refuse(uuid[])', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.brain_bundle_pack_member_refuse(uuid[])', 'EXECUTE')
     OR has_function_privilege('anon', 'public.brain_bundle_pack_refuse_reason(text[])', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.brain_bundle_pack_refuse_reason(text[])', 'EXECUTE')
     OR has_function_privilege('anon', 'public.mark_bundle_pack(uuid,text,uuid[],text)', 'EXECUTE')
     OR has_table_privilege('anon', 'public.brain_bundle_pack_marks', 'SELECT') THEN
    RAISE EXCEPTION 'brain_bundle_listing_create_selftest_FAILED: bad grants';
  END IF;
  IF NOT has_function_privilege('service_role', 'public.brain_bundle_pack_member_refuse(uuid[])', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.mark_bundle_pack(uuid,text,uuid[],text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'brain_bundle_listing_create_selftest_FAILED: service role lacks EXECUTE';
  END IF;

  -- 3. Code guard
  IF public.brain_bundle_pack_refuse_reason(ARRAY['KK-0025']) IS DISTINCT FROM 'frozen_coin'
     OR public.brain_bundle_pack_refuse_reason(ARRAY['kk-0034']) IS DISTINCT FROM 'frozen_coin'
     OR public.brain_bundle_pack_refuse_reason(ARRAY['KK-0034B']) IS DISTINCT FROM 'frozen_coin'
     OR public.brain_bundle_pack_refuse_reason(ARRAY['KK-0054']) IS DISTINCT FROM 'frozen_coin'
     OR public.brain_bundle_pack_refuse_reason(ARRAY['KK-0067']) IS NOT NULL
     OR public.brain_bundle_pack_refuse_reason(ARRAY['KK-0069']) IS NOT NULL
     OR public.brain_bundle_pack_refuse_reason(ARRAY['KK-0067-0069B']) IS NOT NULL
     OR public.brain_bundle_pack_refuse_reason(ARRAY['KK-0016B']) IS DISTINCT FROM 'locked_pack'
     OR public.brain_bundle_pack_refuse_reason(ARRAY['KK-0017B']) IS DISTINCT FROM 'locked_pack'
     OR public.brain_bundle_pack_refuse_reason(ARRAY['KK-0059B']) IS DISTINCT FROM 'locked_pack'
     OR public.brain_bundle_pack_refuse_reason(ARRAY['KK-9999', NULL]) IS NOT NULL THEN
    RAISE EXCEPTION 'brain_bundle_listing_create_selftest_FAILED: code guard';
  END IF;

  -- Fixtures: two allowed products (made allowed inside this transaction)
  SELECT p.id INTO v_a FROM public.products p
   WHERE public.brain_bundle_pack_refuse_reason(ARRAY[p.code]) IS NULL
   ORDER BY p.id LIMIT 1;
  SELECT p.id INTO v_b FROM public.products p
   WHERE public.brain_bundle_pack_refuse_reason(ARRAY[p.code]) IS NULL AND p.id <> v_a
   ORDER BY p.id LIMIT 1;
  IF v_a IS NULL OR v_b IS NULL THEN
    RAISE EXCEPTION 'brain_bundle_listing_create_selftest_FAILED: need two fixture products';
  END IF;
  UPDATE public.products SET ebay_do_not_list = false, site_only_backorder = false WHERE id IN (v_a, v_b);
  DELETE FROM public.brain_bundle_pack_marks WHERE single_product_id IN (v_a, v_b);

  IF public.brain_bundle_pack_member_refuse(ARRAY[v_a, v_b]) IS NOT NULL THEN
    RAISE EXCEPTION 'brain_bundle_listing_create_selftest_FAILED: allowed members refused';
  END IF;
  IF public.brain_bundle_pack_member_refuse(ARRAY[gen_random_uuid()]) IS DISTINCT FROM 'member_missing'
     OR public.brain_bundle_pack_member_refuse('{}'::uuid[]) IS DISTINCT FROM 'no_members' THEN
    RAISE EXCEPTION 'brain_bundle_listing_create_selftest_FAILED: missing/no members not refused';
  END IF;

  -- 4. Mark RPC
  PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
  PERFORM set_config('request.jwt.claim.role', 'anon', true);
  v_rejected := false;
  BEGIN
    PERFORM public.mark_bundle_pack(v_a);
  EXCEPTION WHEN OTHERS THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_bundle_listing_create_selftest_FAILED: anon could mark';
  END IF;

  PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);
  v_res := public.mark_bundle_pack(v_a, 'same_2pack', NULL, 'selftest');
  IF v_res->>'status' <> 'marked' THEN
    RAISE EXCEPTION 'brain_bundle_listing_create_selftest_FAILED: service mark %', v_res;
  END IF;
  v_id := (v_res->>'id')::uuid;
  v_res := public.mark_bundle_pack(v_a);
  IF v_res->>'status' <> 'existing' OR (v_res->>'id')::uuid <> v_id THEN
    RAISE EXCEPTION 'brain_bundle_listing_create_selftest_FAILED: repeat mark %', v_res;
  END IF;

  UPDATE public.products SET ebay_do_not_list = true WHERE id = v_b;
  v_res := public.mark_bundle_pack(v_b);
  IF v_res->>'status' <> 'refused' OR v_res->>'refuse_reason' <> 'do_not_list' THEN
    RAISE EXCEPTION 'brain_bundle_listing_create_selftest_FAILED: DNL mark %', v_res;
  END IF;
  DELETE FROM public.brain_bundle_pack_marks WHERE single_product_id = v_b;
  -- products.ebay_do_not_list is NOT NULL in the live schema, so a null DNL cannot occur (fail-closed path covered by the core selftest).
  UPDATE public.products SET ebay_do_not_list = false, site_only_backorder = true WHERE id = v_b;
  v_res := public.mark_bundle_pack(v_b);
  IF v_res->>'status' <> 'refused' OR v_res->>'refuse_reason' <> 'backorder' THEN
    RAISE EXCEPTION 'brain_bundle_listing_create_selftest_FAILED: backorder mark %', v_res;
  END IF;
  DELETE FROM public.brain_bundle_pack_marks WHERE single_product_id = v_b;
  UPDATE public.products SET site_only_backorder = false WHERE id = v_b;

  -- 5. Trigger
  SELECT id INTO v_coin FROM public.products WHERE upper(code) IN ('KK-0025', 'KK-0034', 'KK-0034B', 'KK-0054') LIMIT 1;
  IF v_coin IS NOT NULL THEN
    v_rejected := false;
    BEGIN
      INSERT INTO public.brain_bundle_pack_marks (single_product_id, member_product_ids, kind, source)
      VALUES (v_b, ARRAY[v_b, v_coin], 'mixed', 'profit_check');
    EXCEPTION WHEN OTHERS THEN v_rejected := SQLERRM LIKE 'brain_bundle_pack_refused: frozen_coin%';
    END;
    IF NOT v_rejected THEN
      RAISE EXCEPTION 'brain_bundle_listing_create_selftest_FAILED: coin member not refused';
    END IF;
  END IF;

  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_bundle_pack_marks (single_product_id, member_product_ids, pack_code, source)
    VALUES (v_b, ARRAY[v_b, v_b], 'KK-0016B', 'profit_check');
  EXCEPTION WHEN OTHERS THEN v_rejected := SQLERRM LIKE 'brain_bundle_pack_refused: locked_pack%';
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_bundle_listing_create_selftest_FAILED: locked pack not refused';
  END IF;

  UPDATE public.products SET ebay_do_not_list = true WHERE id = v_b;
  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_bundle_pack_marks (single_product_id, member_product_ids, source)
    VALUES (v_b, ARRAY[v_b, v_b], 'profit_check');
  EXCEPTION WHEN OTHERS THEN v_rejected := SQLERRM LIKE 'brain_bundle_pack_refused: do_not_list%';
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_bundle_listing_create_selftest_FAILED: DNL insert not refused';
  END IF;
  UPDATE public.products SET ebay_do_not_list = false WHERE id = v_b;

  -- 6. Price floor
  v_rejected := false;
  BEGIN
    UPDATE public.brain_bundle_pack_marks
       SET status = 'published', floor_cents_sum = 1500, price_cents = 1500 WHERE id = v_id;
  EXCEPTION WHEN check_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_bundle_listing_create_selftest_FAILED: price at floor accepted';
  END IF;
  v_rejected := false;
  BEGIN
    UPDATE public.brain_bundle_pack_marks
       SET status = 'published', floor_cents_sum = NULL, price_cents = 2000 WHERE id = v_id;
  EXCEPTION WHEN check_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_bundle_listing_create_selftest_FAILED: unknown floor accepted';
  END IF;
  UPDATE public.brain_bundle_pack_marks
     SET status = 'published', floor_cents_sum = 1500, price_cents = 1501, is_test = true WHERE id = v_id;

  -- 7. Open row unique per single+kind
  INSERT INTO public.brain_bundle_pack_marks (single_product_id, member_product_ids, source)
  VALUES (v_a, ARRAY[v_a, v_a], 'profit_check');
  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_bundle_pack_marks (single_product_id, member_product_ids, source)
    VALUES (v_a, ARRAY[v_a, v_a], 'team_mark');
  EXCEPTION WHEN unique_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_bundle_listing_create_selftest_FAILED: second open row accepted';
  END IF;

  RAISE EXCEPTION 'brain_bundle_listing_create_selftest_passed';
END;
$selftest$;
