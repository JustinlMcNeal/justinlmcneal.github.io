-- ================================================================
-- KK Brain parcel automation - rolled-back SQL self-test
-- (brain/31-parcel-automation phase 2; run in gated phase 5 after apply)
--
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-parcel-automation-selftest.sql --expect-error brain_parcel_automation_selftest_passed
--
-- One DO block, run as postgres. Nothing persists: the block always ends with
--   RAISE EXCEPTION 'brain_parcel_automation_selftest_passed'
-- Failures start with   brain_parcel_automation_selftest_FAILED:
-- Fixture tracking rows use existing approved imports inside this transaction
-- only. No stock, channel quantity or supplier order is touched; the receive
-- RPC is never called.
--
-- Asserts:
--   1. shape: two tables, RLS on, two policies each, unique import id,
--      dedupe key unique; four views exist; receive gap has plan 30 columns
--   2. grants: anon has no privilege on tables or views; authenticated
--      read-only; service_role can write; anon runtime SELECT denied
--   3. constraints: bad status, second row per import, arrived before
--      shipped, blank shipper, negative weight, duplicate receipt dedupe,
--      non-object counts all rejected
--   4. door time: fewer than 3 delivered rows for a shipper uses the 7-day
--      baseline; 3 delivered rows (3, 5, 10 days) use the median (5)
--   5. late: in_transit past ETA and not received is late; delivered is not
--      late; delivered + not received appears in the receive gap
--   6. RLS runtime: signed-in non-admin sees 0 rows in tables and views;
--      service role sees the fixtures
-- ================================================================

DO $selftest$
DECLARE
  v_ids      uuid[];
  v_unrec    uuid;
  v_count    integer;
  v_rejected boolean;
  v_obj      text;
  v_days     numeric;
  v_basis    text;
  v_eta      timestamptz;
  v_ship     timestamptz := now() - interval '30 days';
  v_shipper  text := 'selftest_shipper_' || substr(md5(random()::text), 1, 8);
BEGIN
  -- ---------------------------------------------------------------
  -- 1. Shape
  -- ---------------------------------------------------------------
  FOREACH v_obj IN ARRAY ARRAY['public.brain_parcel_tracking', 'public.brain_parcel_receipts'] LOOP
    IF to_regclass(v_obj) IS NULL THEN
      RAISE EXCEPTION 'brain_parcel_automation_selftest_FAILED: % missing', v_obj;
    END IF;
    IF NOT (SELECT c.relrowsecurity FROM pg_class c WHERE c.oid = v_obj::regclass) THEN
      RAISE EXCEPTION 'brain_parcel_automation_selftest_FAILED: RLS not enabled on %', v_obj;
    END IF;
    SELECT count(*) INTO v_count FROM pg_policies pp
     WHERE pp.schemaname = 'public' AND pp.tablename = split_part(v_obj, '.', 2)
       AND ((pp.cmd = 'SELECT' AND 'authenticated' = ANY (pp.roles))
         OR (pp.cmd = 'ALL' AND 'service_role' = ANY (pp.roles)));
    IF v_count <> 2 THEN
      RAISE EXCEPTION 'brain_parcel_automation_selftest_FAILED: % has % of 2 expected policies', v_obj, v_count;
    END IF;
    IF has_table_privilege('anon', v_obj, 'SELECT') OR has_table_privilege('anon', v_obj, 'INSERT')
       OR has_table_privilege('anon', v_obj, 'UPDATE') OR has_table_privilege('anon', v_obj, 'DELETE') THEN
      RAISE EXCEPTION 'brain_parcel_automation_selftest_FAILED: anon has a privilege on %', v_obj;
    END IF;
    IF has_table_privilege('authenticated', v_obj, 'INSERT') OR has_table_privilege('authenticated', v_obj, 'UPDATE')
       OR has_table_privilege('authenticated', v_obj, 'DELETE') THEN
      RAISE EXCEPTION 'brain_parcel_automation_selftest_FAILED: authenticated can write %', v_obj;
    END IF;
    IF NOT (has_table_privilege('service_role', v_obj, 'SELECT') AND has_table_privilege('service_role', v_obj, 'INSERT')
            AND has_table_privilege('service_role', v_obj, 'UPDATE')) THEN
      RAISE EXCEPTION 'brain_parcel_automation_selftest_FAILED: service_role cannot write %', v_obj;
    END IF;
  END LOOP;

  IF to_regclass('public.brain_parcel_tracking_import_key') IS NULL
     OR to_regclass('public.brain_parcel_receipts_dedupe_key') IS NULL THEN
    RAISE EXCEPTION 'brain_parcel_automation_selftest_FAILED: unique import or dedupe index missing';
  END IF;

  FOREACH v_obj IN ARRAY ARRAY['public.v_brain_parcel_door_time', 'public.v_brain_parcel_late',
                               'public.v_brain_parcel_receive_gap', 'public.v_brain_sku_inbound'] LOOP
    IF to_regclass(v_obj) IS NULL THEN
      RAISE EXCEPTION 'brain_parcel_automation_selftest_FAILED: view % missing', v_obj;
    END IF;
    IF has_table_privilege('anon', v_obj, 'SELECT') THEN
      RAISE EXCEPTION 'brain_parcel_automation_selftest_FAILED: anon can SELECT %', v_obj;
    END IF;
    IF NOT has_table_privilege('service_role', v_obj, 'SELECT') THEN
      RAISE EXCEPTION 'brain_parcel_automation_selftest_FAILED: service_role cannot SELECT %', v_obj;
    END IF;
  END LOOP;

  SELECT count(*) INTO v_count FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'v_brain_parcel_receive_gap'
     AND column_name IN ('parcel_import_id', 'parcel_id', 'approved_at', 'delivered_at', 'inventory_received_at');
  IF v_count <> 5 THEN
    RAISE EXCEPTION 'brain_parcel_automation_selftest_FAILED: receive gap has % of 5 plan 30 columns', v_count;
  END IF;

  -- ---------------------------------------------------------------
  -- 2. anon runtime
  -- ---------------------------------------------------------------
  v_rejected := false;
  BEGIN
    EXECUTE 'SET LOCAL ROLE anon';
    PERFORM count(*) FROM public.brain_parcel_tracking;
  EXCEPTION WHEN insufficient_privilege THEN
    v_rejected := true;
  END;
  EXECUTE 'RESET ROLE';
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_parcel_automation_selftest_FAILED: anon SELECT on tracking was not denied';
  END IF;

  v_rejected := false;
  BEGIN
    EXECUTE 'SET LOCAL ROLE anon';
    PERFORM count(*) FROM public.v_brain_parcel_receive_gap;
  EXCEPTION WHEN insufficient_privilege THEN
    v_rejected := true;
  END;
  EXECUTE 'RESET ROLE';
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_parcel_automation_selftest_FAILED: anon SELECT on receive gap was not denied';
  END IF;

  -- Views are gated to admin or service role: read them as service role claims.
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);

  -- ---------------------------------------------------------------
  -- Fixtures: four approved imports, unreceived first (rolled back)
  -- ---------------------------------------------------------------
  SELECT array_agg(x.id ORDER BY x.unrec DESC, x.approved_at DESC) INTO v_ids
    FROM (SELECT p.id, p.approved_at, (p.inventory_received_at IS NULL) AS unrec
            FROM public.parcel_imports p
           WHERE p.status = 'approved' AND p.voided_at IS NULL
           ORDER BY (p.inventory_received_at IS NULL) DESC, p.approved_at DESC
           LIMIT 4) x;
  IF COALESCE(array_length(v_ids, 1), 0) < 4 THEN
    RAISE EXCEPTION 'brain_parcel_automation_selftest_FAILED: need 4 approved imports for fixtures, found %',
      COALESCE(array_length(v_ids, 1), 0);
  END IF;
  SELECT p.id INTO v_unrec FROM public.parcel_imports p
   WHERE p.id = v_ids[1] AND p.inventory_received_at IS NULL;
  DELETE FROM public.brain_parcel_tracking WHERE parcel_import_id = ANY (v_ids);

  -- ---------------------------------------------------------------
  -- 3. Constraints
  -- ---------------------------------------------------------------
  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_parcel_tracking (parcel_import_id, shipper, status)
    VALUES (v_ids[1], v_shipper, 'lost');
  EXCEPTION WHEN check_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN RAISE EXCEPTION 'brain_parcel_automation_selftest_FAILED: bad status accepted'; END IF;

  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_parcel_tracking (parcel_import_id, shipper, status, shipped_at, arrived_at)
    VALUES (v_ids[1], v_shipper, 'delivered', now(), now() - interval '1 day');
  EXCEPTION WHEN check_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN RAISE EXCEPTION 'brain_parcel_automation_selftest_FAILED: arrived before shipped accepted'; END IF;

  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_parcel_tracking (parcel_import_id, shipper, status) VALUES (v_ids[1], '  ', 'unknown');
  EXCEPTION WHEN check_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN RAISE EXCEPTION 'brain_parcel_automation_selftest_FAILED: blank shipper accepted'; END IF;

  -- First real fixture: in_transit, shipped 30 days ago, unique shipper.
  INSERT INTO public.brain_parcel_tracking (parcel_import_id, tracking_number, shipper, status, shipped_at)
  VALUES (v_ids[1], 'SELFTEST-1', v_shipper, 'in_transit', v_ship);

  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_parcel_tracking (parcel_import_id, shipper, status) VALUES (v_ids[1], v_shipper, 'unknown');
  EXCEPTION WHEN unique_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN RAISE EXCEPTION 'brain_parcel_automation_selftest_FAILED: second tracking row per import accepted'; END IF;

  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_parcel_receipts (parcel_import_id, actual_weight_grams, dedupe_key)
    VALUES (v_ids[1], -1, 'selftest-neg');
  EXCEPTION WHEN check_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN RAISE EXCEPTION 'brain_parcel_automation_selftest_FAILED: negative weight accepted'; END IF;

  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_parcel_receipts (parcel_import_id, counts, dedupe_key)
    VALUES (v_ids[1], '[1,2]'::jsonb, 'selftest-arr');
  EXCEPTION WHEN check_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN RAISE EXCEPTION 'brain_parcel_automation_selftest_FAILED: non-object counts accepted'; END IF;

  INSERT INTO public.brain_parcel_receipts (parcel_import_id, counts, expected_units, counted_units, shortfall_units,
                                            actual_weight_grams, charged_grams, weight_delta_grams, dedupe_key)
  VALUES (v_ids[1], '{}'::jsonb, 2, 1, 1, 100, 120, -20, 'parcel-receipt:' || v_ids[1]::text || ':selftest');
  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_parcel_receipts (parcel_import_id, dedupe_key)
    VALUES (v_ids[1], 'parcel-receipt:' || v_ids[1]::text || ':selftest');
  EXCEPTION WHEN unique_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN RAISE EXCEPTION 'brain_parcel_automation_selftest_FAILED: duplicate receipt dedupe accepted'; END IF;

  -- ---------------------------------------------------------------
  -- 4. Door time: baseline, then shipper median
  -- ---------------------------------------------------------------
  SELECT d.door_days, d.door_basis, d.expected_door_at INTO v_days, v_basis, v_eta
    FROM public.v_brain_parcel_door_time d WHERE d.parcel_import_id = v_ids[1];
  IF v_days IS DISTINCT FROM 7 OR v_basis IS DISTINCT FROM 'baseline_7d'
     OR abs(extract(epoch FROM (v_eta - (v_ship + interval '7 days')))) > 1 THEN
    RAISE EXCEPTION 'brain_parcel_automation_selftest_FAILED: baseline door time wrong (% % %)', v_days, v_basis, v_eta;
  END IF;

  INSERT INTO public.brain_parcel_tracking (parcel_import_id, shipper, status, shipped_at, arrived_at) VALUES
    (v_ids[2], v_shipper, 'delivered', now() - interval '40 days', now() - interval '37 days'),
    (v_ids[3], v_shipper, 'delivered', now() - interval '40 days', now() - interval '35 days'),
    (v_ids[4], v_shipper, 'delivered', now() - interval '40 days', now() - interval '30 days');

  SELECT d.door_days, d.door_basis, d.expected_door_at INTO v_days, v_basis, v_eta
    FROM public.v_brain_parcel_door_time d WHERE d.parcel_import_id = v_ids[1];
  IF v_days IS DISTINCT FROM 5 OR v_basis IS DISTINCT FROM 'shipper_median'
     OR abs(extract(epoch FROM (v_eta - (v_ship + interval '5 days')))) > 1 THEN
    RAISE EXCEPTION 'brain_parcel_automation_selftest_FAILED: median door time wrong (% % %)', v_days, v_basis, v_eta;
  END IF;

  -- ---------------------------------------------------------------
  -- 5. Late and receive gap (needs an unreceived approved import)
  -- ---------------------------------------------------------------
  IF v_unrec IS NOT NULL THEN
    SELECT count(*) INTO v_count FROM public.v_brain_parcel_late l
     WHERE l.parcel_import_id = v_unrec
       AND l.bell_dedupe_key = 'parcel-late:' || v_unrec::text || ':' ||
           to_char((now() AT TIME ZONE 'America/New_York')::date, 'YYYY-MM-DD');
    IF v_count <> 1 THEN
      RAISE EXCEPTION 'brain_parcel_automation_selftest_FAILED: in_transit past ETA not late (%)', v_count;
    END IF;
    SELECT count(*) INTO v_count FROM public.v_brain_parcel_receive_gap g WHERE g.parcel_import_id = v_unrec;
    IF v_count <> 0 THEN
      RAISE EXCEPTION 'brain_parcel_automation_selftest_FAILED: in_transit parcel in receive gap';
    END IF;

    UPDATE public.brain_parcel_tracking SET status = 'delivered', arrived_at = now() - interval '2 days', updated_at = now()
     WHERE parcel_import_id = v_unrec;
    SELECT count(*) INTO v_count FROM public.v_brain_parcel_late l WHERE l.parcel_import_id = v_unrec;
    IF v_count <> 0 THEN
      RAISE EXCEPTION 'brain_parcel_automation_selftest_FAILED: delivered parcel still late';
    END IF;
    SELECT count(*) INTO v_count FROM public.v_brain_parcel_receive_gap g WHERE g.parcel_import_id = v_unrec;
    IF v_count <> 1 THEN
      RAISE EXCEPTION 'brain_parcel_automation_selftest_FAILED: delivered unreceived parcel missing from receive gap';
    END IF;
  ELSE
    RAISE NOTICE 'brain_parcel_automation_selftest: no unreceived approved import; late/gap asserts skipped';
  END IF;

  SELECT count(*) INTO v_count FROM public.v_brain_sku_inbound s WHERE s.inbound_units < 0;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'brain_parcel_automation_selftest_FAILED: negative inbound units';
  END IF;

  -- ---------------------------------------------------------------
  -- 6. RLS runtime
  -- ---------------------------------------------------------------
  PERFORM set_config('request.jwt.claims',
    json_build_object('sub', gen_random_uuid()::text, 'role', 'authenticated')::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  SELECT (SELECT count(*) FROM public.brain_parcel_tracking)
       + (SELECT count(*) FROM public.brain_parcel_receipts)
       + (SELECT count(*) FROM public.v_brain_parcel_door_time)
       + (SELECT count(*) FROM public.v_brain_parcel_late)
       + (SELECT count(*) FROM public.v_brain_parcel_receive_gap)
       + (SELECT count(*) FROM public.v_brain_sku_inbound)
    INTO v_count;
  EXECUTE 'RESET ROLE';
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'brain_parcel_automation_selftest_FAILED: signed-in non-admin sees % rows', v_count;
  END IF;

  PERFORM set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  EXECUTE 'SET LOCAL ROLE service_role';
  SELECT count(*) INTO v_count FROM public.v_brain_parcel_door_time d WHERE d.shipper = v_shipper;
  EXECUTE 'RESET ROLE';
  IF v_count <> 4 THEN
    RAISE EXCEPTION 'brain_parcel_automation_selftest_FAILED: service role sees % of 4 fixture door rows', v_count;
  END IF;

  RAISE EXCEPTION 'brain_parcel_automation_selftest_passed';
END
$selftest$;
