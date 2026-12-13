-- ================================================================
-- KK Brain sale channel qty sync - rolled-back SQL self-test
-- (brain/48-sale-channel-qty-sync phase 2; run in gated phase 6 after apply)
--
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-sale-channel-qty-sync-selftest.sql --expect-error brain_sale_channel_qty_sync_selftest_passed
--
-- One DO block, run as postgres. Nothing persists: the block always ends with
--   RAISE EXCEPTION 'brain_sale_channel_qty_sync_selftest_passed'
-- Failures start with   brain_sale_channel_qty_sync_selftest_FAILED:
-- Fixtures edit real rows (queue, ebay_listing_inventory_cache, products flags,
-- brain_settings) only inside this transaction; no listing is written.
--
-- Asserts:
--   1. functions exist, SECURITY DEFINER, search_path=public; view exists
--   2. grants: PUBLIC/anon/authenticated cannot EXECUTE; service_role can;
--      anon runtime claim and anon view SELECT are denied
--   3. claim: one job per variant (riskiest kept), other pending jobs of that
--      variant -> skipped/superseded, risk order (qty 0 first), skip a variant
--      with a processing job, limit clamp
--   4. reclaim: processing > 15 min -> pending with lock cleared; 5 min stays
--   5. drift: lower enqueued for eBay qty above sellable; do-not-list,
--      site-only backorder and a variant with a live job are skipped;
--      raise cap room 0 -> no raise; room available -> raise enqueued;
--      keys follow drift:<variant>:<date>:<hour>; acts_enabled off -> no raise
--   6. health view: service role sees one row; signed-in non-admin sees 0 rows
--   7. daily_caps.sale_sync_raise seeded
-- ================================================================

DO $selftest$
DECLARE
  v_fixture   uuid[];
  v_vl        uuid;  -- drift lower
  v_vr        uuid;  -- drift raise
  v_vd        uuid;  -- do-not-list
  v_vb        uuid;  -- backorder
  v_vj        uuid;  -- has live job
  v_pl        uuid; v_pr uuid; v_pd uuid; v_pb uuid; v_pj uuid;
  v_sl        integer; v_sr integer; v_sd integer; v_sb integer; v_sj integer;
  v_a         uuid;  v_b uuid; v_c uuid;
  v_job_a0    uuid;  v_job_a2 uuid; v_job_b5 uuid; v_job_cp uuid; v_job_cq uuid;
  v_ids       uuid[];
  v_first     uuid;
  v_count     integer;
  v_status    text;
  v_err       text;
  v_res       jsonb;
  v_rejected  boolean;
  v_fn        text;
  v_secdef    boolean;
  v_cfg       text[];
  v_key       text;
BEGIN
  -- ---------------------------------------------------------------
  -- 1. Shape
  -- ---------------------------------------------------------------
  FOREACH v_fn IN ARRAY ARRAY[
    'public.claim_inventory_sale_sync_jobs(integer,text)',
    'public.reclaim_stale_inventory_sale_sync_jobs(integer)',
    'public.sale_sync_raises_today()',
    'public.enqueue_sale_sync_drift_jobs(integer)'
  ] LOOP
    IF to_regprocedure(v_fn) IS NULL THEN
      RAISE EXCEPTION 'brain_sale_channel_qty_sync_selftest_FAILED: % missing', v_fn;
    END IF;
    SELECT p.prosecdef, p.proconfig INTO v_secdef, v_cfg
      FROM pg_proc p WHERE p.oid = to_regprocedure(v_fn);
    IF NOT v_secdef THEN
      RAISE EXCEPTION 'brain_sale_channel_qty_sync_selftest_FAILED: % not SECURITY DEFINER', v_fn;
    END IF;
    IF NOT ('search_path=public' = ANY (COALESCE(v_cfg, ARRAY[]::text[]))) THEN
      RAISE EXCEPTION 'brain_sale_channel_qty_sync_selftest_FAILED: % search_path not public (%)', v_fn, v_cfg;
    END IF;
    -- 2. grants
    IF has_function_privilege('anon', v_fn, 'EXECUTE')
       OR has_function_privilege('authenticated', v_fn, 'EXECUTE') THEN
      RAISE EXCEPTION 'brain_sale_channel_qty_sync_selftest_FAILED: % executable by anon/authenticated', v_fn;
    END IF;
    IF NOT has_function_privilege('service_role', v_fn, 'EXECUTE') THEN
      RAISE EXCEPTION 'brain_sale_channel_qty_sync_selftest_FAILED: % not executable by service_role', v_fn;
    END IF;
  END LOOP;

  IF to_regclass('public.v_sale_channel_sync_health') IS NULL THEN
    RAISE EXCEPTION 'brain_sale_channel_qty_sync_selftest_FAILED: v_sale_channel_sync_health missing';
  END IF;
  IF has_table_privilege('anon', 'public.v_sale_channel_sync_health', 'SELECT') THEN
    RAISE EXCEPTION 'brain_sale_channel_qty_sync_selftest_FAILED: anon can SELECT health view';
  END IF;

  -- anon runtime denial
  v_rejected := false;
  BEGIN
    EXECUTE 'SET LOCAL ROLE anon';
    PERFORM public.claim_inventory_sale_sync_jobs(1, 'selftest_anon');
  EXCEPTION WHEN insufficient_privilege THEN
    v_rejected := true;
  END;
  EXECUTE 'RESET ROLE';
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_sale_channel_qty_sync_selftest_FAILED: anon claim was not denied';
  END IF;

  -- 7. seed
  IF NOT EXISTS (SELECT 1 FROM public.brain_settings WHERE id = 1 AND daily_caps ? 'sale_sync_raise') THEN
    RAISE EXCEPTION 'brain_sale_channel_qty_sync_selftest_FAILED: daily_caps.sale_sync_raise not seeded';
  END IF;

  -- Isolate: push every real pending job into the future (rolled back).
  UPDATE public.inventory_sale_sync_queue
     SET available_at = now() + interval '1 day'
   WHERE status = 'pending';

  -- ---------------------------------------------------------------
  -- 3. Claim
  -- ---------------------------------------------------------------
  SELECT array_agg(x.id) INTO v_ids
    FROM (SELECT pv.id FROM public.product_variants pv
           WHERE NOT EXISTS (SELECT 1 FROM public.inventory_sale_sync_queue q
                              WHERE q.variant_id = pv.id AND q.status IN ('pending','processing'))
           ORDER BY pv.id LIMIT 3) x;
  IF v_ids IS NULL OR cardinality(v_ids) < 3 THEN
    RAISE EXCEPTION 'brain_sale_channel_qty_sync_selftest_FAILED: need 3 variants for claim fixtures';
  END IF;
  v_a := v_ids[1]; v_b := v_ids[2]; v_c := v_ids[3];

  INSERT INTO public.inventory_sale_sync_queue
    (source_channel, target_channels, variant_id, available_qty, push_idempotency_key, available_at, created_at)
  VALUES ('kk', ARRAY['ebay'], v_a, 2, 'selftest48:a2', now() - interval '10 minutes', now() - interval '10 minutes')
  RETURNING id INTO v_job_a2;
  INSERT INTO public.inventory_sale_sync_queue
    (source_channel, target_channels, variant_id, available_qty, push_idempotency_key, available_at, created_at)
  VALUES ('kk', ARRAY['ebay'], v_a, 0, 'selftest48:a0', now() - interval '1 minute', now() - interval '1 minute')
  RETURNING id INTO v_job_a0;
  INSERT INTO public.inventory_sale_sync_queue
    (source_channel, target_channels, variant_id, available_qty, push_idempotency_key, available_at, created_at)
  VALUES ('kk', ARRAY['ebay'], v_b, 5, 'selftest48:b5', now() - interval '20 minutes', now() - interval '20 minutes')
  RETURNING id INTO v_job_b5;
  INSERT INTO public.inventory_sale_sync_queue
    (source_channel, target_channels, variant_id, available_qty, push_idempotency_key, status, locked_at, locked_by)
  VALUES ('kk', ARRAY['ebay'], v_c, 1, 'selftest48:cp', 'processing', now() - interval '2 minutes', 'selftest')
  RETURNING id INTO v_job_cp;
  INSERT INTO public.inventory_sale_sync_queue
    (source_channel, target_channels, variant_id, available_qty, push_idempotency_key, available_at)
  VALUES ('kk', ARRAY['ebay'], v_c, 0, 'selftest48:cq', now() - interval '30 minutes')
  RETURNING id INTO v_job_cq;

  -- limit 1: riskiest is variant A's qty 0 job (newer than B, but lower qty)
  SELECT q.id INTO v_first FROM public.claim_inventory_sale_sync_jobs(1, 'selftest') q;
  IF v_first IS DISTINCT FROM v_job_a0 THEN
    RAISE EXCEPTION 'brain_sale_channel_qty_sync_selftest_FAILED: risk order claimed % want a0 %', v_first, v_job_a0;
  END IF;
  SELECT status, last_error INTO v_status, v_err FROM public.inventory_sale_sync_queue WHERE id = v_job_a2;
  IF v_status <> 'skipped' OR v_err IS DISTINCT FROM 'superseded' THEN
    RAISE EXCEPTION 'brain_sale_channel_qty_sync_selftest_FAILED: sibling a2 is %/% want skipped/superseded', v_status, v_err;
  END IF;
  SELECT status INTO v_status FROM public.inventory_sale_sync_queue WHERE id = v_job_b5;
  IF v_status <> 'pending' THEN
    RAISE EXCEPTION 'brain_sale_channel_qty_sync_selftest_FAILED: limit 1 also touched b5 (%)', v_status;
  END IF;

  -- next claim (limit 0 clamps to 1... use 50): B claimed, C skipped (processing), A not reclaimed
  SELECT array_agg(q.id) INTO v_ids FROM public.claim_inventory_sale_sync_jobs(50, 'selftest') q;
  IF v_ids IS NULL OR NOT (v_job_b5 = ANY (v_ids)) THEN
    RAISE EXCEPTION 'brain_sale_channel_qty_sync_selftest_FAILED: b5 not claimed (%)', v_ids;
  END IF;
  IF v_job_cq = ANY (v_ids) THEN
    RAISE EXCEPTION 'brain_sale_channel_qty_sync_selftest_FAILED: claimed a variant that has a processing job';
  END IF;
  SELECT status INTO v_status FROM public.inventory_sale_sync_queue WHERE id = v_job_cq;
  IF v_status <> 'pending' THEN
    RAISE EXCEPTION 'brain_sale_channel_qty_sync_selftest_FAILED: cq should stay pending, is %', v_status;
  END IF;
  SELECT count(*) INTO v_count FROM public.inventory_sale_sync_queue
   WHERE variant_id = v_a AND status = 'processing';
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'brain_sale_channel_qty_sync_selftest_FAILED: variant A has % processing jobs, want 1', v_count;
  END IF;

  -- limit 0 clamps to 1 (nothing claimable left -> 0 rows, no error)
  SELECT count(*) INTO v_count FROM public.claim_inventory_sale_sync_jobs(0, 'selftest');
  IF v_count > 1 THEN
    RAISE EXCEPTION 'brain_sale_channel_qty_sync_selftest_FAILED: limit 0 returned % rows', v_count;
  END IF;

  -- ---------------------------------------------------------------
  -- 4. Reclaim
  -- ---------------------------------------------------------------
  UPDATE public.inventory_sale_sync_queue SET locked_at = now() - interval '20 minutes' WHERE id = v_job_a0;
  UPDATE public.inventory_sale_sync_queue SET locked_at = now() - interval '5 minutes'  WHERE id = v_job_b5;
  v_count := public.reclaim_stale_inventory_sale_sync_jobs(15);
  IF v_count < 1 THEN
    RAISE EXCEPTION 'brain_sale_channel_qty_sync_selftest_FAILED: reclaim returned %', v_count;
  END IF;
  SELECT status INTO v_status FROM public.inventory_sale_sync_queue
   WHERE id = v_job_a0 AND locked_at IS NULL AND locked_by IS NULL;
  IF v_status IS DISTINCT FROM 'pending' THEN
    RAISE EXCEPTION 'brain_sale_channel_qty_sync_selftest_FAILED: stuck a0 not returned to pending with lock cleared';
  END IF;
  SELECT status INTO v_status FROM public.inventory_sale_sync_queue WHERE id = v_job_b5;
  IF v_status <> 'processing' THEN
    RAISE EXCEPTION 'brain_sale_channel_qty_sync_selftest_FAILED: 5-minute b5 was reclaimed (%)', v_status;
  END IF;

  -- clear claim fixtures before drift
  DELETE FROM public.inventory_sale_sync_queue WHERE push_idempotency_key LIKE 'selftest48:%';

  -- ---------------------------------------------------------------
  -- 5. Drift
  -- ---------------------------------------------------------------
  -- Five single-variant active eBay listings, not flagged, no live job.
  SELECT array_agg(x.variant_id ORDER BY x.sellable DESC) INTO v_fixture
    FROM (
      SELECT c.variant_id, c.available_qty_nonneg AS sellable
        FROM public.v_inventory_channel_sync_candidates c
        JOIN public.products p ON p.id = c.product_id
       WHERE c.is_active IS TRUE
         AND c.product_active_variant_count = 1
         AND NULLIF(btrim(COALESCE(c.ebay_listing_id, '')), '') IS NOT NULL
         AND lower(COALESCE(c.ebay_listing_status, 'not_listed')) <> ALL (
               ARRAY['not_listed', 'ended', 'out_of_stock', 'withdrawn', 'inactive'])
         AND c.ebay_current_qty IS NOT NULL
         AND c.available_qty_nonneg IS NOT NULL
         AND p.ebay_do_not_list IS FALSE
         AND p.site_only_backorder IS NOT TRUE
         AND NOT EXISTS (SELECT 1 FROM public.inventory_sale_sync_queue q
                          WHERE q.variant_id = c.variant_id AND q.status IN ('pending','processing'))
       ORDER BY c.available_qty_nonneg DESC, c.variant_id
       LIMIT 5
    ) x;
  IF v_fixture IS NULL OR cardinality(v_fixture) < 5 THEN
    RAISE EXCEPTION 'brain_sale_channel_qty_sync_selftest_FAILED: need 5 eligible eBay variants for drift fixtures, found %',
      COALESCE(cardinality(v_fixture), 0);
  END IF;
  v_vr := v_fixture[1]; v_vl := v_fixture[2]; v_vd := v_fixture[3]; v_vb := v_fixture[4]; v_vj := v_fixture[5];

  SELECT product_id, available_qty_nonneg INTO v_pr, v_sr FROM public.v_inventory_channel_sync_candidates WHERE variant_id = v_vr;
  SELECT product_id, available_qty_nonneg INTO v_pl, v_sl FROM public.v_inventory_channel_sync_candidates WHERE variant_id = v_vl;
  SELECT product_id, available_qty_nonneg INTO v_pd, v_sd FROM public.v_inventory_channel_sync_candidates WHERE variant_id = v_vd;
  SELECT product_id, available_qty_nonneg INTO v_pb, v_sb FROM public.v_inventory_channel_sync_candidates WHERE variant_id = v_vb;
  SELECT product_id, available_qty_nonneg INTO v_pj, v_sj FROM public.v_inventory_channel_sync_candidates WHERE variant_id = v_vj;
  IF v_sr < 1 THEN
    RAISE EXCEPTION 'brain_sale_channel_qty_sync_selftest_FAILED: raise fixture needs sellable >= 1 (have %)', v_sr;
  END IF;

  -- Drift: raise fixture below sellable; the rest above sellable.
  UPDATE public.ebay_listing_inventory_cache SET current_qty = v_sr - 1
   WHERE product_id = v_pr AND (variant_id = v_vr OR variant_id IS NULL);
  UPDATE public.ebay_listing_inventory_cache SET current_qty = v_sl + 3
   WHERE product_id = v_pl AND (variant_id = v_vl OR variant_id IS NULL);
  UPDATE public.ebay_listing_inventory_cache SET current_qty = v_sd + 2
   WHERE product_id = v_pd AND (variant_id = v_vd OR variant_id IS NULL);
  UPDATE public.ebay_listing_inventory_cache SET current_qty = v_sb + 2
   WHERE product_id = v_pb AND (variant_id = v_vb OR variant_id IS NULL);
  UPDATE public.ebay_listing_inventory_cache SET current_qty = v_sj + 2
   WHERE product_id = v_pj AND (variant_id = v_vj OR variant_id IS NULL);
  UPDATE public.products SET ebay_do_not_list = true WHERE id = v_pd;
  UPDATE public.products SET site_only_backorder = true WHERE id = v_pb;
  INSERT INTO public.inventory_sale_sync_queue
    (source_channel, target_channels, variant_id, available_qty, push_idempotency_key, available_at)
  VALUES ('kk', ARRAY['ebay'], v_vj, v_sj, 'selftest48:live', now() + interval '1 day');

  -- Raise room 0: cap = raises today + open raise jobs.
  UPDATE public.brain_settings
     SET acts_enabled = true,
         daily_caps = COALESCE(daily_caps, '{}'::jsonb) || jsonb_build_object(
           'sale_sync_raise',
           public.sale_sync_raises_today()
           + (SELECT count(*) FROM public.inventory_sale_sync_queue
               WHERE status IN ('pending','processing') AND metadata ->> 'direction' = 'raise'))
   WHERE id = 1;
  v_res := public.enqueue_sale_sync_drift_jobs(200);

  SELECT count(*) INTO v_count FROM public.inventory_sale_sync_queue
   WHERE variant_id = v_vl AND status = 'pending' AND sync_context ->> 'trigger_source' = 'drift'
     AND metadata ->> 'direction' = 'lower' AND available_qty = v_sl
     AND source_channel = 'kk' AND target_channels = ARRAY['ebay']::text[];
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'brain_sale_channel_qty_sync_selftest_FAILED: lower drift job count % want 1 (%)', v_count, v_res;
  END IF;
  v_key := 'drift:' || v_vl::text || ':' || to_char(now() AT TIME ZONE 'America/New_York', 'YYYY-MM-DD')
           || ':' || to_char(now() AT TIME ZONE 'America/New_York', 'HH24');
  IF NOT EXISTS (SELECT 1 FROM public.inventory_sale_sync_queue WHERE push_idempotency_key = v_key
                   AND external_order_id = 'drift:' || to_char(now() AT TIME ZONE 'America/New_York', 'YYYY-MM-DD')
                   AND external_line_id = v_vl::text) THEN
    RAISE EXCEPTION 'brain_sale_channel_qty_sync_selftest_FAILED: drift key/order/line shape wrong (want %)', v_key;
  END IF;
  IF EXISTS (SELECT 1 FROM public.inventory_sale_sync_queue WHERE variant_id = v_vd AND sync_context ->> 'trigger_source' = 'drift') THEN
    RAISE EXCEPTION 'brain_sale_channel_qty_sync_selftest_FAILED: drift enqueued a do-not-list variant';
  END IF;
  IF EXISTS (SELECT 1 FROM public.inventory_sale_sync_queue WHERE variant_id = v_vb AND sync_context ->> 'trigger_source' = 'drift') THEN
    RAISE EXCEPTION 'brain_sale_channel_qty_sync_selftest_FAILED: drift enqueued a site-only backorder variant';
  END IF;
  IF EXISTS (SELECT 1 FROM public.inventory_sale_sync_queue WHERE variant_id = v_vj AND sync_context ->> 'trigger_source' = 'drift') THEN
    RAISE EXCEPTION 'brain_sale_channel_qty_sync_selftest_FAILED: drift enqueued a variant with a live job';
  END IF;
  IF EXISTS (SELECT 1 FROM public.inventory_sale_sync_queue WHERE variant_id = v_vr AND sync_context ->> 'trigger_source' = 'drift') THEN
    RAISE EXCEPTION 'brain_sale_channel_qty_sync_selftest_FAILED: raise enqueued with cap room 0 (%)', v_res;
  END IF;
  IF COALESCE((v_res ->> 'raises_enqueued')::integer, -1) <> 0 THEN
    RAISE EXCEPTION 'brain_sale_channel_qty_sync_selftest_FAILED: raises_enqueued % with room 0', v_res;
  END IF;

  -- acts_enabled off: no raise even with room.
  UPDATE public.brain_settings
     SET acts_enabled = false,
         daily_caps = daily_caps || jsonb_build_object('sale_sync_raise', 100000)
   WHERE id = 1;
  v_res := public.enqueue_sale_sync_drift_jobs(200);
  IF EXISTS (SELECT 1 FROM public.inventory_sale_sync_queue WHERE variant_id = v_vr AND sync_context ->> 'trigger_source' = 'drift') THEN
    RAISE EXCEPTION 'brain_sale_channel_qty_sync_selftest_FAILED: raise enqueued with acts_enabled off';
  END IF;

  -- Room available: raise enqueued; lower not duplicated (live job now).
  UPDATE public.brain_settings SET acts_enabled = true WHERE id = 1;
  v_res := public.enqueue_sale_sync_drift_jobs(200);
  SELECT count(*) INTO v_count FROM public.inventory_sale_sync_queue
   WHERE variant_id = v_vr AND status = 'pending' AND metadata ->> 'direction' = 'raise'
     AND available_qty = v_sr;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'brain_sale_channel_qty_sync_selftest_FAILED: raise drift job count % want 1 (%)', v_count, v_res;
  END IF;
  SELECT count(*) INTO v_count FROM public.inventory_sale_sync_queue
   WHERE variant_id = v_vl AND sync_context ->> 'trigger_source' = 'drift';
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'brain_sale_channel_qty_sync_selftest_FAILED: lower drift duplicated (% jobs)', v_count;
  END IF;

  -- raises_today counts a succeeded raise
  v_count := public.sale_sync_raises_today();
  UPDATE public.inventory_sale_sync_queue
     SET status = 'succeeded', last_result = jsonb_build_object('direction', 'raise'), updated_at = now()
   WHERE variant_id = v_vr AND metadata ->> 'direction' = 'raise' AND status = 'pending';
  IF public.sale_sync_raises_today() <> v_count + 1 THEN
    RAISE EXCEPTION 'brain_sale_channel_qty_sync_selftest_FAILED: sale_sync_raises_today did not count the raise';
  END IF;

  -- ---------------------------------------------------------------
  -- 6. Health view gate
  -- ---------------------------------------------------------------
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);
  SELECT count(*) INTO v_count FROM public.v_sale_channel_sync_health;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'brain_sale_channel_qty_sync_selftest_FAILED: service role sees % health rows, want 1', v_count;
  END IF;

  PERFORM set_config('request.jwt.claims',
    json_build_object('role', 'authenticated', 'sub', gen_random_uuid()::text)::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  PERFORM set_config('request.jwt.claim.sub', gen_random_uuid()::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  SELECT count(*) INTO v_count FROM public.v_sale_channel_sync_health;
  EXECUTE 'RESET ROLE';
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'brain_sale_channel_qty_sync_selftest_FAILED: non-admin sees % health rows, want 0', v_count;
  END IF;

  v_rejected := false;
  BEGIN
    EXECUTE 'SET LOCAL ROLE anon';
    PERFORM 1 FROM public.v_sale_channel_sync_health;
  EXCEPTION WHEN insufficient_privilege THEN
    v_rejected := true;
  END;
  EXECUTE 'RESET ROLE';
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_sale_channel_qty_sync_selftest_FAILED: anon health view SELECT not denied';
  END IF;

  RAISE EXCEPTION 'brain_sale_channel_qty_sync_selftest_passed';
END
$selftest$;
