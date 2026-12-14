-- ================================================================
-- KK Brain eBay order and finance sync - rolled-back SQL self-test
-- (brain/47-ebay-order-finance-sync phase 2; run in gated phase 6 after apply)
--
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-ebay-order-finance-sync-selftest.sql --expect-error brain_ebay_order_finance_sync_selftest_passed
--
-- One DO block, run as postgres. Nothing persists: the block always ends with
--   RAISE EXCEPTION 'brain_ebay_order_finance_sync_selftest_passed'
-- Failures start with   brain_ebay_order_finance_sync_selftest_FAILED:
-- Fixtures edit real rows (ebay_sync_locks, ebay_sync_runs,
-- ebay_finance_transactions, fulfillment_shipments, orders_raw refund fields)
-- only inside this transaction. No eBay call, no listing write.
--
-- Asserts:
--   1. shape: tables with RLS on, functions SECURITY DEFINER, search_path=public,
--      view security_invoker; grants: anon/authenticated cannot EXECUTE,
--      service_role can; anon has no table SELECT; authenticated no INSERT
--   2. lock: acquire, conflict, wrong-owner release refused, stale takeover
--      (> 10 min), release; unknown job rejected
--   3. anon denied at runtime (table SELECT and lock EXECUTE);
--      signed-in non-admin sees 0 run rows
--   4. label-known status: shipped/label_purchased with cost 0/null -> partial
--      and net null; shipped with cost > 0 or delivered with cost 0 -> complete;
--      cancelled -> canceled; full refund -> refunded (net null)
--   5. latest SALE row wins (transaction_date, then synced_at)
--   6. session relink: bogus session -> ebay_api_<id>; legacy-only order ->
--      ebay_<id>; no matching order -> unchanged; a joined row is untouched
-- ================================================================

DO $selftest$
DECLARE
  v_fn        text;
  v_secdef    boolean;
  v_cfg       text[];
  v_ok        boolean;
  v_owner     text;
  v_count     integer;
  v_rejected  boolean;
  v_sess      text;      -- ebay_api_ order with a shipment
  v_oid       text;      -- its eBay order id
  v_ship      uuid;
  v_status    text;
  v_net       bigint;
  v_sale      bigint;
  v_leg_sess  text;      -- legacy-only ebay_ order
  v_leg_oid   text;
  v_new       text;
BEGIN
  -- ---------------------------------------------------------------
  -- 1. Shape and grants
  -- ---------------------------------------------------------------
  IF to_regclass('public.ebay_sync_runs') IS NULL OR to_regclass('public.ebay_sync_locks') IS NULL THEN
    RAISE EXCEPTION 'brain_ebay_order_finance_sync_selftest_FAILED: ebay_sync_runs or ebay_sync_locks missing';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_class c
              WHERE c.oid IN ('public.ebay_sync_runs'::regclass, 'public.ebay_sync_locks'::regclass)
                AND NOT c.relrowsecurity) THEN
    RAISE EXCEPTION 'brain_ebay_order_finance_sync_selftest_FAILED: RLS not enabled on runs/locks';
  END IF;

  FOREACH v_fn IN ARRAY ARRAY[
    'public.acquire_ebay_sync_lock(text,text)',
    'public.release_ebay_sync_lock(text,text)',
    'public.relink_ebay_finance_sessions()'
  ] LOOP
    IF to_regprocedure(v_fn) IS NULL THEN
      RAISE EXCEPTION 'brain_ebay_order_finance_sync_selftest_FAILED: % missing', v_fn;
    END IF;
    SELECT p.prosecdef, p.proconfig INTO v_secdef, v_cfg
      FROM pg_proc p WHERE p.oid = to_regprocedure(v_fn);
    IF NOT v_secdef THEN
      RAISE EXCEPTION 'brain_ebay_order_finance_sync_selftest_FAILED: % not SECURITY DEFINER', v_fn;
    END IF;
    IF NOT ('search_path=public' = ANY (COALESCE(v_cfg, ARRAY[]::text[]))) THEN
      RAISE EXCEPTION 'brain_ebay_order_finance_sync_selftest_FAILED: % search_path not public (%)', v_fn, v_cfg;
    END IF;
    IF has_function_privilege('anon', v_fn, 'EXECUTE')
       OR has_function_privilege('authenticated', v_fn, 'EXECUTE') THEN
      RAISE EXCEPTION 'brain_ebay_order_finance_sync_selftest_FAILED: % executable by anon/authenticated', v_fn;
    END IF;
    IF NOT has_function_privilege('service_role', v_fn, 'EXECUTE') THEN
      RAISE EXCEPTION 'brain_ebay_order_finance_sync_selftest_FAILED: % not executable by service_role', v_fn;
    END IF;
  END LOOP;

  IF has_table_privilege('anon', 'public.ebay_sync_runs', 'SELECT')
     OR has_table_privilege('anon', 'public.ebay_sync_locks', 'SELECT') THEN
    RAISE EXCEPTION 'brain_ebay_order_finance_sync_selftest_FAILED: anon can SELECT runs/locks';
  END IF;
  IF has_table_privilege('authenticated', 'public.ebay_sync_runs', 'INSERT')
     OR has_table_privilege('authenticated', 'public.ebay_sync_locks', 'INSERT')
     OR has_table_privilege('authenticated', 'public.ebay_sync_locks', 'DELETE') THEN
    RAISE EXCEPTION 'brain_ebay_order_finance_sync_selftest_FAILED: authenticated can write runs/locks';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_class c
                  WHERE c.oid = 'public.v_ebay_order_profit'::regclass
                    AND 'security_invoker=true' = ANY (COALESCE(c.reloptions, ARRAY[]::text[]))) THEN
    RAISE EXCEPTION 'brain_ebay_order_finance_sync_selftest_FAILED: v_ebay_order_profit not security_invoker';
  END IF;
  IF to_regclass('public.v_brain_order_profit_parts') IS NULL OR to_regclass('public.v_order_summary_plus') IS NULL THEN
    RAISE EXCEPTION 'brain_ebay_order_finance_sync_selftest_FAILED: dependent profit views missing';
  END IF;

  -- ---------------------------------------------------------------
  -- 2. Locks
  -- ---------------------------------------------------------------
  DELETE FROM public.ebay_sync_locks WHERE job IN ('orders', 'finances');

  IF NOT public.acquire_ebay_sync_lock('orders', 'selftest-a') THEN
    RAISE EXCEPTION 'brain_ebay_order_finance_sync_selftest_FAILED: free orders lock not acquired';
  END IF;
  IF public.acquire_ebay_sync_lock('orders', 'selftest-b') THEN
    RAISE EXCEPTION 'brain_ebay_order_finance_sync_selftest_FAILED: held lock taken by a second owner';
  END IF;
  IF NOT public.acquire_ebay_sync_lock('finances', 'selftest-b') THEN
    RAISE EXCEPTION 'brain_ebay_order_finance_sync_selftest_FAILED: finances lock blocked by orders lock';
  END IF;
  IF public.release_ebay_sync_lock('orders', 'selftest-b') THEN
    RAISE EXCEPTION 'brain_ebay_order_finance_sync_selftest_FAILED: wrong owner released orders lock';
  END IF;

  -- 9 minutes old: still held
  UPDATE public.ebay_sync_locks SET acquired_at = now() - interval '9 minutes' WHERE job = 'orders';
  IF public.acquire_ebay_sync_lock('orders', 'selftest-b') THEN
    RAISE EXCEPTION 'brain_ebay_order_finance_sync_selftest_FAILED: 9-minute lock taken over';
  END IF;
  -- 11 minutes old: stale takeover
  UPDATE public.ebay_sync_locks SET acquired_at = now() - interval '11 minutes' WHERE job = 'orders';
  IF NOT public.acquire_ebay_sync_lock('orders', 'selftest-b') THEN
    RAISE EXCEPTION 'brain_ebay_order_finance_sync_selftest_FAILED: stale lock not taken over';
  END IF;
  SELECT owner INTO v_owner FROM public.ebay_sync_locks WHERE job = 'orders';
  IF v_owner IS DISTINCT FROM 'selftest-b' THEN
    RAISE EXCEPTION 'brain_ebay_order_finance_sync_selftest_FAILED: takeover owner is %', v_owner;
  END IF;
  IF NOT public.release_ebay_sync_lock('orders', 'selftest-b') THEN
    RAISE EXCEPTION 'brain_ebay_order_finance_sync_selftest_FAILED: owner release failed';
  END IF;
  IF EXISTS (SELECT 1 FROM public.ebay_sync_locks WHERE job = 'orders') THEN
    RAISE EXCEPTION 'brain_ebay_order_finance_sync_selftest_FAILED: orders lock row left after release';
  END IF;
  IF NOT public.acquire_ebay_sync_lock('orders', 'selftest-c') THEN
    RAISE EXCEPTION 'brain_ebay_order_finance_sync_selftest_FAILED: lock not free after release';
  END IF;

  v_rejected := false;
  BEGIN
    PERFORM public.acquire_ebay_sync_lock('bogus', 'selftest-a');
  EXCEPTION WHEN invalid_parameter_value THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_ebay_order_finance_sync_selftest_FAILED: unknown job accepted';
  END IF;

  -- ---------------------------------------------------------------
  -- 3. Runtime denial
  -- ---------------------------------------------------------------
  INSERT INTO public.ebay_sync_runs (job, trigger, ok, days_back, counts)
  VALUES ('orders', 'poll', true, 0, '{"selftest":1}'::jsonb);

  v_rejected := false;
  BEGIN
    EXECUTE 'SET LOCAL ROLE anon';
    PERFORM count(*) FROM public.ebay_sync_runs;
  EXCEPTION WHEN insufficient_privilege THEN
    v_rejected := true;
  END;
  EXECUTE 'RESET ROLE';
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_ebay_order_finance_sync_selftest_FAILED: anon SELECT on ebay_sync_runs not denied';
  END IF;

  v_rejected := false;
  BEGIN
    EXECUTE 'SET LOCAL ROLE anon';
    PERFORM public.acquire_ebay_sync_lock('finances', 'anon');
  EXCEPTION WHEN insufficient_privilege THEN
    v_rejected := true;
  END;
  EXECUTE 'RESET ROLE';
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_ebay_order_finance_sync_selftest_FAILED: anon lock call not denied';
  END IF;

  PERFORM set_config('request.jwt.claims',
                     json_build_object('sub', gen_random_uuid()::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', gen_random_uuid()::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  SELECT count(*) INTO v_count FROM public.ebay_sync_runs;
  EXECUTE 'RESET ROLE';
  PERFORM set_config('request.jwt.claims', '', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'brain_ebay_order_finance_sync_selftest_FAILED: signed-in non-admin sees % run rows', v_count;
  END IF;

  -- ---------------------------------------------------------------
  -- 4. Label-known status (fixture: one ebay_api_ order with a shipment)
  -- ---------------------------------------------------------------
  SELECT o.stripe_checkout_session_id, substr(o.stripe_checkout_session_id, 10), fs.id
    INTO v_sess, v_oid, v_ship
    FROM public.orders_raw o
    JOIN public.fulfillment_shipments fs ON fs.stripe_checkout_session_id = o.stripe_checkout_session_id
   WHERE o.stripe_checkout_session_id LIKE 'ebay\_api\_%'
   ORDER BY o.created_at DESC
   LIMIT 1;
  IF v_sess IS NULL THEN
    RAISE EXCEPTION 'brain_ebay_order_finance_sync_selftest_FAILED: no ebay_api_ order with a shipment for fixtures';
  END IF;

  UPDATE public.orders_raw SET refund_status = NULL, refund_amount_cents = NULL
   WHERE stripe_checkout_session_id = v_sess;

  INSERT INTO public.ebay_finance_transactions
    (transaction_id, ebay_order_id, stripe_checkout_session_id, transaction_type,
     transaction_date, amount_cents, total_fee_cents, synced_at)
  VALUES
    ('selftest47-sale-a', v_oid, v_sess, 'SALE', now() + interval '1 day', 11111, 100, now()),
    ('selftest47-sale-b', v_oid, v_sess, 'SALE', now() + interval '1 day', 22222, 100, now() + interval '1 minute'),
    ('selftest47-charge', v_oid, v_sess, 'NON_SALE_CHARGE', now(), 50, 0, now());

  -- shipped, cost 0 -> partial, net null
  UPDATE public.fulfillment_shipments SET label_status = 'shipped', label_cost_cents = 0 WHERE id = v_ship;
  SELECT finance_status, ebay_net_profit_cents INTO v_status, v_net
    FROM public.v_ebay_order_profit WHERE stripe_checkout_session_id = v_sess;
  IF v_status IS DISTINCT FROM 'partial' OR v_net IS NOT NULL THEN
    RAISE EXCEPTION 'brain_ebay_order_finance_sync_selftest_FAILED: shipped cost 0 is %/% want partial/null', v_status, v_net;
  END IF;

  -- label_purchased, cost null -> partial
  UPDATE public.fulfillment_shipments SET label_status = 'label_purchased', label_cost_cents = NULL WHERE id = v_ship;
  SELECT finance_status INTO v_status FROM public.v_ebay_order_profit WHERE stripe_checkout_session_id = v_sess;
  IF v_status IS DISTINCT FROM 'partial' THEN
    RAISE EXCEPTION 'brain_ebay_order_finance_sync_selftest_FAILED: label_purchased cost null is % want partial', v_status;
  END IF;

  -- shipped, cost > 0 -> complete with net
  UPDATE public.fulfillment_shipments SET label_status = 'shipped', label_cost_cents = 500 WHERE id = v_ship;
  SELECT finance_status, ebay_net_profit_cents INTO v_status, v_net
    FROM public.v_ebay_order_profit WHERE stripe_checkout_session_id = v_sess;
  IF v_status IS DISTINCT FROM 'complete' OR v_net IS NULL THEN
    RAISE EXCEPTION 'brain_ebay_order_finance_sync_selftest_FAILED: shipped cost 500 is %/% want complete/net', v_status, v_net;
  END IF;

  -- delivered, cost 0 -> label known -> complete
  UPDATE public.fulfillment_shipments SET label_status = 'delivered', label_cost_cents = 0 WHERE id = v_ship;
  SELECT finance_status INTO v_status FROM public.v_ebay_order_profit WHERE stripe_checkout_session_id = v_sess;
  IF v_status IS DISTINCT FROM 'complete' THEN
    RAISE EXCEPTION 'brain_ebay_order_finance_sync_selftest_FAILED: delivered cost 0 is % want complete', v_status;
  END IF;

  -- full refund -> refunded, net null
  UPDATE public.orders_raw SET refund_status = 'full', refund_amount_cents = 22222 WHERE stripe_checkout_session_id = v_sess;
  SELECT finance_status, ebay_net_profit_cents INTO v_status, v_net
    FROM public.v_ebay_order_profit WHERE stripe_checkout_session_id = v_sess;
  IF v_status IS DISTINCT FROM 'refunded' OR v_net IS NOT NULL THEN
    RAISE EXCEPTION 'brain_ebay_order_finance_sync_selftest_FAILED: full refund is %/% want refunded/null', v_status, v_net;
  END IF;
  UPDATE public.orders_raw SET refund_status = NULL, refund_amount_cents = NULL WHERE stripe_checkout_session_id = v_sess;

  -- cancelled shipment -> canceled, net null
  UPDATE public.fulfillment_shipments SET label_status = 'cancelled', label_cost_cents = 500 WHERE id = v_ship;
  SELECT finance_status, ebay_net_profit_cents INTO v_status, v_net
    FROM public.v_ebay_order_profit WHERE stripe_checkout_session_id = v_sess;
  IF v_status IS DISTINCT FROM 'canceled' OR v_net IS NOT NULL THEN
    RAISE EXCEPTION 'brain_ebay_order_finance_sync_selftest_FAILED: cancelled is %/% want canceled/null', v_status, v_net;
  END IF;
  UPDATE public.fulfillment_shipments SET label_status = 'delivered', label_cost_cents = 500 WHERE id = v_ship;

  -- ---------------------------------------------------------------
  -- 5. Latest SALE row
  -- ---------------------------------------------------------------
  SELECT sale_amount_cents INTO v_sale FROM public.v_ebay_order_profit WHERE stripe_checkout_session_id = v_sess;
  IF v_sale IS DISTINCT FROM 22222 THEN
    RAISE EXCEPTION 'brain_ebay_order_finance_sync_selftest_FAILED: same-date SALE tie picked % want 22222 (later synced_at)', v_sale;
  END IF;
  INSERT INTO public.ebay_finance_transactions
    (transaction_id, ebay_order_id, stripe_checkout_session_id, transaction_type,
     transaction_date, amount_cents, total_fee_cents, synced_at)
  VALUES ('selftest47-sale-c', v_oid, v_sess, 'SALE', now() + interval '2 days', 33333, 100, now() - interval '1 day');
  SELECT sale_amount_cents INTO v_sale FROM public.v_ebay_order_profit WHERE stripe_checkout_session_id = v_sess;
  IF v_sale IS DISTINCT FROM 33333 THEN
    RAISE EXCEPTION 'brain_ebay_order_finance_sync_selftest_FAILED: latest transaction_date SALE picked % want 33333', v_sale;
  END IF;
  SELECT count(*) INTO v_count FROM public.v_ebay_order_profit WHERE stripe_checkout_session_id = v_sess;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'brain_ebay_order_finance_sync_selftest_FAILED: % profit rows for one order (want 1)', v_count;
  END IF;

  -- ---------------------------------------------------------------
  -- 6. Session relink
  -- ---------------------------------------------------------------
  SELECT o.stripe_checkout_session_id, substr(o.stripe_checkout_session_id, 6)
    INTO v_leg_sess, v_leg_oid
    FROM public.orders_raw o
   WHERE o.stripe_checkout_session_id LIKE 'ebay\_%'
     AND o.stripe_checkout_session_id NOT LIKE 'ebay\_api\_%'
     AND NOT EXISTS (SELECT 1 FROM public.orders_raw a
                      WHERE a.stripe_checkout_session_id = 'ebay_api_' || substr(o.stripe_checkout_session_id, 6))
   LIMIT 1;

  INSERT INTO public.ebay_finance_transactions
    (transaction_id, ebay_order_id, stripe_checkout_session_id, transaction_type,
     transaction_date, amount_cents, total_fee_cents, synced_at)
  VALUES
    ('selftest47-relink-api',  v_oid, 'ebay_selftest47_bogus', 'NON_SALE_CHARGE', now(), 1, 0, now()),
    ('selftest47-relink-none', 'selftest47-no-such-order', 'ebay_api_selftest47-no-such-order', 'NON_SALE_CHARGE', now(), 1, 0, now());
  IF v_leg_sess IS NOT NULL THEN
    INSERT INTO public.ebay_finance_transactions
      (transaction_id, ebay_order_id, stripe_checkout_session_id, transaction_type,
       transaction_date, amount_cents, total_fee_cents, synced_at)
    VALUES ('selftest47-relink-legacy', v_leg_oid, 'ebay_api_' || v_leg_oid, 'NON_SALE_CHARGE', now(), 1, 0, now());
  ELSE
    RAISE NOTICE 'selftest: no legacy-only ebay_ order; legacy relink assert skipped';
  END IF;

  PERFORM public.relink_ebay_finance_sessions();

  SELECT stripe_checkout_session_id INTO v_new FROM public.ebay_finance_transactions WHERE transaction_id = 'selftest47-relink-api';
  IF v_new IS DISTINCT FROM v_sess THEN
    RAISE EXCEPTION 'brain_ebay_order_finance_sync_selftest_FAILED: bogus session relinked to % want %', v_new, v_sess;
  END IF;
  SELECT stripe_checkout_session_id INTO v_new FROM public.ebay_finance_transactions WHERE transaction_id = 'selftest47-relink-none';
  IF v_new IS DISTINCT FROM 'ebay_api_selftest47-no-such-order' THEN
    RAISE EXCEPTION 'brain_ebay_order_finance_sync_selftest_FAILED: row with no order moved to %', v_new;
  END IF;
  IF v_leg_sess IS NOT NULL THEN
    SELECT stripe_checkout_session_id INTO v_new FROM public.ebay_finance_transactions WHERE transaction_id = 'selftest47-relink-legacy';
    IF v_new IS DISTINCT FROM v_leg_sess THEN
      RAISE EXCEPTION 'brain_ebay_order_finance_sync_selftest_FAILED: legacy relink went to % want %', v_new, v_leg_sess;
    END IF;
  END IF;
  SELECT stripe_checkout_session_id INTO v_new FROM public.ebay_finance_transactions WHERE transaction_id = 'selftest47-sale-a';
  IF v_new IS DISTINCT FROM v_sess THEN
    RAISE EXCEPTION 'brain_ebay_order_finance_sync_selftest_FAILED: joined row moved to %', v_new;
  END IF;
  SELECT public.relink_ebay_finance_sessions() INTO v_count;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'brain_ebay_order_finance_sync_selftest_FAILED: second relink moved % rows (want 0, idempotent)', v_count;
  END IF;

  RAISE EXCEPTION 'brain_ebay_order_finance_sync_selftest_passed';
END
$selftest$;
