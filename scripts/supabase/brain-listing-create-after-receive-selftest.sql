-- ================================================================
-- KK Brain listing create after receive - rolled-back SQL self-test
-- (brain/52-listing-create-after-receive phase 2; run in gated phase 6 after apply)
--
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-listing-create-after-receive-selftest.sql --expect-error brain_listing_create_after_receive_selftest_passed
--
-- One DO block, run as postgres. Nothing persists: the block always ends with
--   RAISE EXCEPTION 'brain_listing_create_after_receive_selftest_passed'
-- Failures start with   brain_listing_create_after_receive_selftest_FAILED:
-- Fixtures edit real rows (products flags, variant stock, stock_ledger,
-- parcel_imports.inventory_received_at, brain_act_log, queue) only inside this
-- transaction. No listing is written and no eBay call is made.
--
-- Asserts:
--   1. shape: table, RLS on, open-row unique index, trigger, functions SECURITY
--      DEFINER + search_path=public, view, seeds
--   2. grants: anon/authenticated cannot EXECUTE; service_role can; anon
--      cannot SELECT table or view; anon runtime claim denied
--   3. trigger: receive (NULL -> NOT NULL) queues the not_listed product once
--      (pending), active product as skipped, never do-not-list or backorder;
--      approve-style update and re-receive (NOT NULL -> NOT NULL) queue nothing
--   4. open row unique per product (second open insert rejected)
--   5. scan: skips the product with an open row, active, do-not-list and
--      backorder; queues a draft with an applied plan 28 act (resume);
--      skips a draft without one
--   6. claim: one per product, attempt_count +1, processing locked > 30 min
--      reclaimed and claimed again, 5 min stays; held row claimed only after
--      the product changed since the hold
--   7. health view: service role one row; signed-in non-admin 0 rows
--   8. go-live (phase 5): receive before go_live_at queues nothing (trigger
--      and scan), null go_live_at queues nothing, a receive after go-live is
--      queued by the scan, and the guard refuses moving go_live_at earlier
-- ================================================================

DO $selftest$
DECLARE
  v_imp      uuid;
  v_ids      uuid[];
  v_pa uuid; v_pb uuid; v_pc uuid; v_pd uuid; v_pe uuid; v_pf uuid;
  v_p        uuid;
  v_var      uuid;
  v_count    integer;
  v_status   text;
  v_attempt  integer;
  v_row_a    uuid;
  v_row_e    uuid;
  v_res      jsonb;
  v_rejected boolean;
  v_fn       text;
  v_secdef   boolean;
  v_cfg      text[];
  v_imp2     uuid;
  v_pg       uuid;
BEGIN
  -- ---------------------------------------------------------------
  -- 1. Shape
  -- ---------------------------------------------------------------
  IF to_regclass('public.brain_listing_create_queue') IS NULL THEN
    RAISE EXCEPTION 'brain_listing_create_after_receive_selftest_FAILED: queue table missing';
  END IF;
  IF NOT (SELECT c.relrowsecurity FROM pg_class c WHERE c.oid = 'public.brain_listing_create_queue'::regclass) THEN
    RAISE EXCEPTION 'brain_listing_create_after_receive_selftest_FAILED: RLS not enabled on queue';
  END IF;
  IF to_regclass('public.brain_listing_create_queue_open_product_uidx') IS NULL THEN
    RAISE EXCEPTION 'brain_listing_create_after_receive_selftest_FAILED: open-row unique index missing';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger t
                  WHERE t.tgrelid = 'public.parcel_imports'::regclass
                    AND t.tgname = 'trg_parcel_imports_listing_create_queue'
                    AND NOT t.tgisinternal) THEN
    RAISE EXCEPTION 'brain_listing_create_after_receive_selftest_FAILED: receive trigger missing';
  END IF;
  IF to_regclass('public.v_listing_create_after_receive_health') IS NULL THEN
    RAISE EXCEPTION 'brain_listing_create_after_receive_selftest_FAILED: health view missing';
  END IF;
  IF to_regclass('public.brain_listing_create_config') IS NULL THEN
    RAISE EXCEPTION 'brain_listing_create_after_receive_selftest_FAILED: go-live config table missing';
  END IF;
  IF NOT (SELECT c.relrowsecurity FROM pg_class c WHERE c.oid = 'public.brain_listing_create_config'::regclass) THEN
    RAISE EXCEPTION 'brain_listing_create_after_receive_selftest_FAILED: RLS not enabled on go-live config';
  END IF;
  IF (SELECT count(*) FROM public.brain_listing_create_config) <> 1 THEN
    RAISE EXCEPTION 'brain_listing_create_after_receive_selftest_FAILED: go-live config must have exactly one row';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger t
                  WHERE t.tgrelid = 'public.brain_listing_create_config'::regclass
                    AND t.tgname = 'trg_brain_listing_create_config_guard'
                    AND NOT t.tgisinternal) THEN
    RAISE EXCEPTION 'brain_listing_create_after_receive_selftest_FAILED: go-live guard trigger missing';
  END IF;
  IF has_table_privilege('anon', 'public.brain_listing_create_config', 'SELECT')
     OR has_table_privilege('authenticated', 'public.brain_listing_create_config', 'UPDATE') THEN
    RAISE EXCEPTION 'brain_listing_create_after_receive_selftest_FAILED: anon can read or authenticated can change go-live';
  END IF;

  FOREACH v_fn IN ARRAY ARRAY[
    'public.enqueue_listing_create_ready(integer)',
    'public.claim_listing_create_queue(integer,text)',
    'public.trg_parcel_imports_listing_create_queue()'
  ] LOOP
    IF to_regprocedure(v_fn) IS NULL THEN
      RAISE EXCEPTION 'brain_listing_create_after_receive_selftest_FAILED: % missing', v_fn;
    END IF;
    SELECT p.prosecdef, p.proconfig INTO v_secdef, v_cfg FROM pg_proc p WHERE p.oid = to_regprocedure(v_fn);
    IF NOT v_secdef THEN
      RAISE EXCEPTION 'brain_listing_create_after_receive_selftest_FAILED: % not SECURITY DEFINER', v_fn;
    END IF;
    IF NOT ('search_path=public' = ANY (COALESCE(v_cfg, ARRAY[]::text[]))) THEN
      RAISE EXCEPTION 'brain_listing_create_after_receive_selftest_FAILED: % search_path not public (%)', v_fn, v_cfg;
    END IF;
    -- 2. grants
    IF has_function_privilege('anon', v_fn, 'EXECUTE')
       OR has_function_privilege('authenticated', v_fn, 'EXECUTE') THEN
      RAISE EXCEPTION 'brain_listing_create_after_receive_selftest_FAILED: % executable by anon/authenticated', v_fn;
    END IF;
  END LOOP;
  IF NOT has_function_privilege('service_role', 'public.enqueue_listing_create_ready(integer)', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.claim_listing_create_queue(integer,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'brain_listing_create_after_receive_selftest_FAILED: service_role cannot execute scan/claim';
  END IF;
  IF has_table_privilege('anon', 'public.brain_listing_create_queue', 'SELECT')
     OR has_table_privilege('anon', 'public.v_listing_create_after_receive_health', 'SELECT') THEN
    RAISE EXCEPTION 'brain_listing_create_after_receive_selftest_FAILED: anon can SELECT queue or health view';
  END IF;
  IF has_table_privilege('authenticated', 'public.brain_listing_create_queue', 'INSERT')
     OR has_table_privilege('authenticated', 'public.brain_listing_create_queue', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.brain_listing_create_queue', 'DELETE') THEN
    RAISE EXCEPTION 'brain_listing_create_after_receive_selftest_FAILED: authenticated can write the queue';
  END IF;

  v_rejected := false;
  BEGIN
    EXECUTE 'SET LOCAL ROLE anon';
    PERFORM public.claim_listing_create_queue(1, 'selftest_anon');
  EXCEPTION WHEN insufficient_privilege THEN
    v_rejected := true;
  END;
  EXECUTE 'RESET ROLE';
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_listing_create_after_receive_selftest_FAILED: anon claim was not denied';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.brain_settings
                  WHERE id = 1
                    AND act_type_enabled ? 'listing_create_auto'
                    AND daily_caps ? 'listing_create_auto') THEN
    RAISE EXCEPTION 'brain_listing_create_after_receive_selftest_FAILED: listing_create_auto flag/cap not seeded';
  END IF;

  -- ---------------------------------------------------------------
  -- Fixtures: six products with a variant, one import
  -- ---------------------------------------------------------------
  SELECT array_agg(x.id) INTO v_ids
    FROM (SELECT p.id FROM public.products p
           WHERE EXISTS (SELECT 1 FROM public.product_variants pv WHERE pv.product_id = p.id)
           ORDER BY p.id LIMIT 7) x;
  IF v_ids IS NULL OR cardinality(v_ids) < 7 THEN
    RAISE EXCEPTION 'brain_listing_create_after_receive_selftest_FAILED: need 7 products with variants';
  END IF;
  v_pa := v_ids[1]; v_pb := v_ids[2]; v_pc := v_ids[3]; v_pd := v_ids[4]; v_pe := v_ids[5]; v_pf := v_ids[6];
  v_pg := v_ids[7];

  SELECT id INTO v_imp FROM public.parcel_imports ORDER BY created_at DESC LIMIT 1;
  IF v_imp IS NULL THEN
    RAISE EXCEPTION 'brain_listing_create_after_receive_selftest_FAILED: need one parcel_imports row';
  END IF;
  SELECT id INTO v_imp2 FROM public.parcel_imports WHERE id <> v_imp ORDER BY created_at DESC LIMIT 1;
  IF v_imp2 IS NULL THEN
    RAISE EXCEPTION 'brain_listing_create_after_receive_selftest_FAILED: need two parcel_imports rows';
  END IF;

  -- Go-live for the fixtures: one hour before this transaction (guard off inside the rolled-back test).
  ALTER TABLE public.brain_listing_create_config DISABLE TRIGGER trg_brain_listing_create_config_guard;
  UPDATE public.brain_listing_create_config SET go_live_at = now() - interval '1 hour' WHERE id = 1;
  -- Import 2 (scan path for E and F): received after go-live (NOT NULL -> NOT NULL does not fire the trigger).
  UPDATE public.parcel_imports SET inventory_received_at = COALESCE(inventory_received_at, now()) WHERE id = v_imp2;
  UPDATE public.parcel_imports SET inventory_received_at = now() WHERE id = v_imp2;

  DELETE FROM public.brain_listing_create_queue WHERE product_id = ANY (v_ids);
  -- Isolate from real queue rows for the claim checks.
  UPDATE public.brain_listing_create_queue
     SET available_at = now() + interval '1 day'
   WHERE status IN ('pending', 'held');

  UPDATE public.products
     SET is_active = true, ebay_do_not_list = false, site_only_backorder = false, ebay_status = 'not_listed'
   WHERE id = ANY (v_ids);
  UPDATE public.products SET ebay_status = 'active'   WHERE id = v_pb;
  UPDATE public.products SET ebay_do_not_list = true  WHERE id = v_pc;
  UPDATE public.products SET site_only_backorder = true WHERE id = v_pd;
  UPDATE public.products SET ebay_status = 'draft'    WHERE id IN (v_pe, v_pf);
  UPDATE public.product_variants SET stock = 3, is_active = true WHERE product_id = ANY (v_ids);
  DELETE FROM public.brain_act_log WHERE product_id = ANY (v_ids) AND act_type = 'listing_create';
  INSERT INTO public.brain_act_log (act_type, product_id, status, lever)
  VALUES ('listing_create', v_pe, 'applied', 'selftest52');

  UPDATE public.parcel_imports SET inventory_received_at = NULL WHERE id = v_imp;
  FOREACH v_p IN ARRAY ARRAY[v_pa, v_pb, v_pc, v_pd] LOOP
    SELECT pv.id INTO v_var FROM public.product_variants pv WHERE pv.product_id = v_p ORDER BY pv.id LIMIT 1;
    INSERT INTO public.stock_ledger (variant_id, product_id, change, reason, reference_id, stock_before, stock_after)
    VALUES (v_var, v_p, 2, 'parcel_receive', v_imp::text, 1, 3);
  END LOOP;
  -- E and F: received recently through another import id (scan path only).
  FOREACH v_p IN ARRAY ARRAY[v_pe, v_pf] LOOP
    SELECT pv.id INTO v_var FROM public.product_variants pv WHERE pv.product_id = v_p ORDER BY pv.id LIMIT 1;
    INSERT INTO public.stock_ledger (variant_id, product_id, change, reason, reference_id, stock_before, stock_after)
    VALUES (v_var, v_p, 1, 'parcel_receive', v_imp2::text, 2, 3);
  END LOOP;

  -- ---------------------------------------------------------------
  -- 3. Trigger
  -- ---------------------------------------------------------------
  UPDATE public.parcel_imports SET approved_at = COALESCE(approved_at, now()) WHERE id = v_imp;
  SELECT count(*) INTO v_count FROM public.brain_listing_create_queue WHERE product_id = ANY (v_ids);
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'brain_listing_create_after_receive_selftest_FAILED: approve-style update queued % rows', v_count;
  END IF;

  UPDATE public.parcel_imports SET inventory_received_at = now() WHERE id = v_imp;

  SELECT count(*), max(status) INTO v_count, v_status
    FROM public.brain_listing_create_queue WHERE product_id = v_pa;
  IF v_count <> 1 OR v_status <> 'pending' THEN
    RAISE EXCEPTION 'brain_listing_create_after_receive_selftest_FAILED: not_listed product rows %/% want 1/pending', v_count, v_status;
  END IF;
  SELECT id INTO v_row_a FROM public.brain_listing_create_queue WHERE product_id = v_pa;
  IF NOT EXISTS (SELECT 1 FROM public.brain_listing_create_queue
                  WHERE id = v_row_a AND import_id = v_imp AND source = 'receive'
                    AND dedupe_key = 'receive:' || v_imp::text || ':' || v_pa::text) THEN
    RAISE EXCEPTION 'brain_listing_create_after_receive_selftest_FAILED: receive row import/source/key wrong';
  END IF;
  SELECT count(*), max(status) INTO v_count, v_status
    FROM public.brain_listing_create_queue WHERE product_id = v_pb;
  IF v_count <> 1 OR v_status <> 'skipped' THEN
    RAISE EXCEPTION 'brain_listing_create_after_receive_selftest_FAILED: active product rows %/% want 1/skipped', v_count, v_status;
  END IF;
  SELECT count(*) INTO v_count FROM public.brain_listing_create_queue WHERE product_id IN (v_pc, v_pd);
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'brain_listing_create_after_receive_selftest_FAILED: do-not-list/backorder queued (% rows)', v_count;
  END IF;

  -- Re-receive (NOT NULL -> NOT NULL) queues nothing new.
  UPDATE public.parcel_imports SET inventory_received_at = now() + interval '1 second' WHERE id = v_imp;
  SELECT count(*) INTO v_count FROM public.brain_listing_create_queue WHERE product_id = ANY (v_ids);
  IF v_count <> 2 THEN
    RAISE EXCEPTION 'brain_listing_create_after_receive_selftest_FAILED: re-receive changed row count to %', v_count;
  END IF;

  -- ---------------------------------------------------------------
  -- 4. One open row per product
  -- ---------------------------------------------------------------
  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_listing_create_queue (product_id, source, status, dedupe_key)
    VALUES (v_pa, 'manual', 'pending', 'selftest52:dup');
  EXCEPTION WHEN unique_violation THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_listing_create_after_receive_selftest_FAILED: second open row for one product accepted';
  END IF;

  -- ---------------------------------------------------------------
  -- 5. Scan
  -- ---------------------------------------------------------------
  v_res := public.enqueue_listing_create_ready(100);
  IF v_res IS NULL OR NOT (v_res ? 'enqueued') THEN
    RAISE EXCEPTION 'brain_listing_create_after_receive_selftest_FAILED: scan returned %', v_res;
  END IF;
  SELECT count(*) INTO v_count FROM public.brain_listing_create_queue WHERE product_id = v_pa;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'brain_listing_create_after_receive_selftest_FAILED: scan duplicated open product (% rows)', v_count;
  END IF;
  SELECT count(*) INTO v_count FROM public.brain_listing_create_queue
   WHERE product_id IN (v_pb, v_pc, v_pd) AND source = 'scan';
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'brain_listing_create_after_receive_selftest_FAILED: scan queued active/DNL/backorder (% rows)', v_count;
  END IF;
  SELECT id INTO v_row_e FROM public.brain_listing_create_queue
   WHERE product_id = v_pe AND source = 'scan' AND status = 'pending';
  IF v_row_e IS NULL THEN
    RAISE EXCEPTION 'brain_listing_create_after_receive_selftest_FAILED: scan did not queue the confirmed draft (resume)';
  END IF;
  SELECT count(*) INTO v_count FROM public.brain_listing_create_queue WHERE product_id = v_pf;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'brain_listing_create_after_receive_selftest_FAILED: scan queued a draft with no applied act';
  END IF;
  -- Second scan the same day adds nothing for fixtures.
  PERFORM public.enqueue_listing_create_ready(100);
  SELECT count(*) INTO v_count FROM public.brain_listing_create_queue WHERE product_id = ANY (v_ids);
  IF v_count <> 3 THEN
    RAISE EXCEPTION 'brain_listing_create_after_receive_selftest_FAILED: second scan changed fixture rows to %', v_count;
  END IF;
  -- Keep only fixture rows due for the claim checks.
  UPDATE public.brain_listing_create_queue
     SET available_at = now() + interval '1 day'
   WHERE status = 'pending' AND NOT (product_id = ANY (v_ids));

  -- ---------------------------------------------------------------
  -- 6. Claim
  -- ---------------------------------------------------------------
  SELECT array_agg(q.id) INTO v_ids FROM public.claim_listing_create_queue(20, 'selftest') q;
  IF v_ids IS NULL OR cardinality(v_ids) <> 2 OR NOT (v_row_a = ANY (v_ids)) OR NOT (v_row_e = ANY (v_ids)) THEN
    RAISE EXCEPTION 'brain_listing_create_after_receive_selftest_FAILED: claim returned % want rows A and E', v_ids;
  END IF;
  SELECT attempt_count, status INTO v_attempt, v_status FROM public.brain_listing_create_queue WHERE id = v_row_a;
  IF v_attempt <> 1 OR v_status <> 'processing' THEN
    RAISE EXCEPTION 'brain_listing_create_after_receive_selftest_FAILED: claimed A %/% want 1/processing', v_attempt, v_status;
  END IF;
  SELECT array_agg(q.id) INTO v_ids FROM public.claim_listing_create_queue(20, 'selftest') q;
  IF v_ids IS NOT NULL THEN
    RAISE EXCEPTION 'brain_listing_create_after_receive_selftest_FAILED: processing rows claimed twice (%)', v_ids;
  END IF;

  -- Reclaim: A locked 45 min ago is reclaimed and claimed; E locked 5 min ago stays.
  UPDATE public.brain_listing_create_queue SET locked_at = now() - interval '45 minutes' WHERE id = v_row_a;
  UPDATE public.brain_listing_create_queue SET locked_at = now() - interval '5 minutes'  WHERE id = v_row_e;
  SELECT array_agg(q.id) INTO v_ids FROM public.claim_listing_create_queue(20, 'selftest2') q;
  IF v_ids IS NULL OR cardinality(v_ids) <> 1 OR v_ids[1] <> v_row_a THEN
    RAISE EXCEPTION 'brain_listing_create_after_receive_selftest_FAILED: reclaim claimed % want only A', v_ids;
  END IF;
  SELECT attempt_count INTO v_attempt FROM public.brain_listing_create_queue WHERE id = v_row_a;
  IF v_attempt <> 2 THEN
    RAISE EXCEPTION 'brain_listing_create_after_receive_selftest_FAILED: reclaimed A attempt_count % want 2', v_attempt;
  END IF;
  SELECT status INTO v_status FROM public.brain_listing_create_queue WHERE id = v_row_e;
  IF v_status <> 'processing' THEN
    RAISE EXCEPTION 'brain_listing_create_after_receive_selftest_FAILED: fresh lock E was reclaimed (%)', v_status;
  END IF;

  -- Held: not claimed until the product changes after the hold.
  ALTER TABLE public.brain_listing_create_queue DISABLE TRIGGER trg_brain_listing_create_queue_updated_at;
  UPDATE public.brain_listing_create_queue
     SET status = 'held', hold_reason = 'missing_landed_cost', locked_at = NULL, locked_by = NULL,
         available_at = now() - interval '1 minute', updated_at = now() + interval '1 hour'
   WHERE id = v_row_a;
  SELECT array_agg(q.id) INTO v_ids FROM public.claim_listing_create_queue(20, 'selftest3') q;
  IF v_ids IS NOT NULL AND v_row_a = ANY (v_ids) THEN
    RAISE EXCEPTION 'brain_listing_create_after_receive_selftest_FAILED: unchanged held row was claimed';
  END IF;
  UPDATE public.brain_listing_create_queue SET updated_at = now() - interval '1 hour' WHERE id = v_row_a;
  ALTER TABLE public.brain_listing_create_queue ENABLE TRIGGER trg_brain_listing_create_queue_updated_at;
  UPDATE public.products SET updated_at = now() WHERE id = v_pa;
  SELECT array_agg(q.id) INTO v_ids FROM public.claim_listing_create_queue(20, 'selftest4') q;
  IF v_ids IS NULL OR NOT (v_row_a = ANY (v_ids)) THEN
    RAISE EXCEPTION 'brain_listing_create_after_receive_selftest_FAILED: changed held row not re-claimed (%)', v_ids;
  END IF;
  SELECT attempt_count INTO v_attempt FROM public.brain_listing_create_queue WHERE id = v_row_a;
  IF v_attempt <> 2 THEN
    RAISE EXCEPTION 'brain_listing_create_after_receive_selftest_FAILED: held recheck changed attempt_count to %', v_attempt;
  END IF;

  -- ---------------------------------------------------------------
  -- 8. Go-live (no backfill)
  -- ---------------------------------------------------------------
  -- G: not_listed, stocked, received through import 1 (ledger row added after the first receive).
  SELECT pv.id INTO v_var FROM public.product_variants pv WHERE pv.product_id = v_pg ORDER BY pv.id LIMIT 1;
  INSERT INTO public.stock_ledger (variant_id, product_id, change, reason, reference_id, stock_before, stock_after)
  VALUES (v_var, v_pg, 2, 'parcel_receive', v_imp::text, 1, 3);

  -- Receive before go-live: the trigger queues nothing.
  UPDATE public.brain_listing_create_config SET go_live_at = now() + interval '1 day' WHERE id = 1;
  UPDATE public.parcel_imports SET inventory_received_at = NULL WHERE id = v_imp;
  UPDATE public.parcel_imports SET inventory_received_at = now() WHERE id = v_imp;
  SELECT count(*) INTO v_count FROM public.brain_listing_create_queue WHERE product_id = v_pg;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'brain_listing_create_after_receive_selftest_FAILED: receive before go_live queued G (% rows)', v_count;
  END IF;
  -- The scan never queues a product whose parcel was received before go-live.
  PERFORM public.enqueue_listing_create_ready(100);
  SELECT count(*) INTO v_count FROM public.brain_listing_create_queue WHERE product_id = v_pg;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'brain_listing_create_after_receive_selftest_FAILED: scan backfilled G received before go_live (% rows)', v_count;
  END IF;

  -- Null go-live: trigger and scan queue nothing.
  UPDATE public.brain_listing_create_config SET go_live_at = NULL WHERE id = 1;
  UPDATE public.parcel_imports SET inventory_received_at = NULL WHERE id = v_imp;
  UPDATE public.parcel_imports SET inventory_received_at = now() WHERE id = v_imp;
  v_res := public.enqueue_listing_create_ready(100);
  IF COALESCE((v_res ->> 'enqueued')::integer, -1) <> 0 OR (v_res ->> 'reason') IS DISTINCT FROM 'go_live_unset' THEN
    RAISE EXCEPTION 'brain_listing_create_after_receive_selftest_FAILED: null go_live scan returned % want go_live_unset', v_res;
  END IF;
  SELECT count(*) INTO v_count FROM public.brain_listing_create_queue WHERE product_id = v_pg;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'brain_listing_create_after_receive_selftest_FAILED: null go_live queued G (% rows)', v_count;
  END IF;

  -- Positive control: go-live before the receive => the scan queues G once.
  UPDATE public.brain_listing_create_config SET go_live_at = now() - interval '1 hour' WHERE id = 1;
  PERFORM public.enqueue_listing_create_ready(100);
  SELECT count(*) INTO v_count FROM public.brain_listing_create_queue
   WHERE product_id = v_pg AND source = 'scan' AND status = 'pending';
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'brain_listing_create_after_receive_selftest_FAILED: received after go_live but G scan rows % want 1', v_count;
  END IF;

  -- Guard: go_live_at can not move earlier.
  ALTER TABLE public.brain_listing_create_config ENABLE TRIGGER trg_brain_listing_create_config_guard;
  v_rejected := false;
  BEGIN
    UPDATE public.brain_listing_create_config SET go_live_at = now() - interval '2 days' WHERE id = 1;
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE '%go_live_at can not move earlier%' THEN
      v_rejected := true;
    ELSE
      RAISE;
    END IF;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_listing_create_after_receive_selftest_FAILED: guard let go_live_at move earlier';
  END IF;

  -- ---------------------------------------------------------------
  -- 7. Health view
  -- ---------------------------------------------------------------
  SELECT count(*) INTO v_count FROM public.v_listing_create_after_receive_health;
  -- Owner session with no JWT claims: the view's admin/service filter returns 0 by design (phase 6 fix).
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'brain_listing_create_after_receive_selftest_FAILED: health view rows % want 0 (no claims)', v_count;
  END IF;
  PERFORM set_config('request.jwt.claims',
    json_build_object('sub', gen_random_uuid()::text, 'role', 'authenticated')::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  SELECT count(*) INTO v_count FROM public.v_listing_create_after_receive_health;
  EXECUTE 'RESET ROLE';
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'brain_listing_create_after_receive_selftest_FAILED: non-admin sees % health rows', v_count;
  END IF;
  PERFORM set_config('request.jwt.claims',
    json_build_object('role', 'service_role')::text, true);
  EXECUTE 'SET LOCAL ROLE service_role';
  SELECT count(*) INTO v_count FROM public.v_listing_create_after_receive_health;
  EXECUTE 'RESET ROLE';
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'brain_listing_create_after_receive_selftest_FAILED: service role sees % health rows want 1', v_count;
  END IF;

  RAISE EXCEPTION 'brain_listing_create_after_receive_selftest_passed';
END
$selftest$;
