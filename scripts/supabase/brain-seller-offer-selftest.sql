-- ================================================================
-- KK Brain seller-initiated offers - rolled-back SQL self-test
-- (brain/42-seller-initiated-offers phase 2; run in gated phase 5 after apply)
--
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-seller-offer-selftest.sql --expect-error brain_seller_offer_selftest_passed
--
-- One DO block, run as postgres. Nothing persists: the block always ends with
--   RAISE EXCEPTION 'brain_seller_offer_selftest_passed'
-- Failures start with   brain_seller_offer_selftest_FAILED:
-- No eBay call. Fixture rows exist only inside this transaction.
--
-- Asserts:
--   1. shape: table, RLS on, admin SELECT + service ALL policies, live-key
--      unique, listing, day and judge indexes
--   2. grants: anon has no privilege; authenticated read-only; service_role writes
--   3. seeds: ebay_seller_offer and seller_offer_auto present (auto false
--      until phase 5 arms it), daily cap 1..10; acts_enabled still present
--   4. constraints: bad discount; bad status; sent below floor; sent without
--      sent_at; drafted without floor; outcome on a non-sent row; 4 attempts;
--      same live idempotency key twice. Allowed: failed + sent same key;
--      skipped row with no price; test row with a duplicate key
--   5. runtime: anon SELECT denied
-- ================================================================

DO $selftest$
DECLARE
  v_count    integer;
  v_rejected boolean;
  v_s        record;
  v_key      text := 'seller-offer:selftest-000:' || to_char(now(), 'YYYY-MM-DD');
BEGIN
  -- 1. Shape
  IF to_regclass('public.brain_seller_offer_log') IS NULL THEN
    RAISE EXCEPTION 'brain_seller_offer_selftest_FAILED: table missing';
  END IF;
  IF NOT (SELECT c.relrowsecurity FROM pg_class c WHERE c.oid = 'public.brain_seller_offer_log'::regclass) THEN
    RAISE EXCEPTION 'brain_seller_offer_selftest_FAILED: RLS not enabled';
  END IF;
  SELECT count(*) INTO v_count FROM pg_policies pp
   WHERE pp.schemaname = 'public' AND pp.tablename = 'brain_seller_offer_log'
     AND ((pp.cmd = 'SELECT' AND 'authenticated' = ANY (pp.roles))
       OR (pp.cmd = 'ALL' AND 'service_role' = ANY (pp.roles)));
  IF v_count <> 2 THEN
    RAISE EXCEPTION 'brain_seller_offer_selftest_FAILED: % of 2 expected policies', v_count;
  END IF;
  IF to_regclass('public.brain_seller_offer_log_live_key_uidx') IS NULL
     OR to_regclass('public.brain_seller_offer_log_listing_idx') IS NULL
     OR to_regclass('public.brain_seller_offer_log_day_idx') IS NULL
     OR to_regclass('public.brain_seller_offer_log_judge_idx') IS NULL THEN
    RAISE EXCEPTION 'brain_seller_offer_selftest_FAILED: indexes missing';
  END IF;

  -- 2. Grants
  IF has_table_privilege('anon', 'public.brain_seller_offer_log', 'SELECT')
     OR has_table_privilege('anon', 'public.brain_seller_offer_log', 'INSERT')
     OR has_table_privilege('anon', 'public.brain_seller_offer_log', 'UPDATE')
     OR has_table_privilege('anon', 'public.brain_seller_offer_log', 'DELETE') THEN
    RAISE EXCEPTION 'brain_seller_offer_selftest_FAILED: anon has a privilege';
  END IF;
  IF NOT has_table_privilege('authenticated', 'public.brain_seller_offer_log', 'SELECT')
     OR has_table_privilege('authenticated', 'public.brain_seller_offer_log', 'INSERT')
     OR has_table_privilege('authenticated', 'public.brain_seller_offer_log', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.brain_seller_offer_log', 'DELETE') THEN
    RAISE EXCEPTION 'brain_seller_offer_selftest_FAILED: authenticated not read-only';
  END IF;
  IF NOT has_table_privilege('service_role', 'public.brain_seller_offer_log', 'INSERT') THEN
    RAISE EXCEPTION 'brain_seller_offer_selftest_FAILED: service_role cannot write';
  END IF;

  -- 3. Seeds
  SELECT act_type_enabled, daily_caps INTO v_s FROM public.brain_settings WHERE id = 1;
  IF v_s IS NULL OR NOT (COALESCE(v_s.act_type_enabled, '{}'::jsonb) ?& ARRAY['ebay_seller_offer', 'seller_offer_auto']) THEN
    RAISE EXCEPTION 'brain_seller_offer_selftest_FAILED: seed flags missing';
  END IF;
  IF jsonb_typeof(v_s.act_type_enabled->'ebay_seller_offer') <> 'boolean'
     OR jsonb_typeof(v_s.act_type_enabled->'seller_offer_auto') <> 'boolean' THEN
    RAISE EXCEPTION 'brain_seller_offer_selftest_FAILED: seed flags not boolean';
  END IF;
  IF NOT (COALESCE(v_s.daily_caps, '{}'::jsonb) ? 'ebay_seller_offer')
     OR (v_s.daily_caps->>'ebay_seller_offer')::numeric NOT BETWEEN 1 AND 10 THEN
    RAISE EXCEPTION 'brain_seller_offer_selftest_FAILED: daily cap missing or out of 1..10';
  END IF;

  -- 4. Constraints
  v_rejected := false;
  BEGIN INSERT INTO public.brain_seller_offer_log (listing_id, idempotency_key, status, discount_pct) VALUES ('selftest-000', v_key || ':a', 'skipped', 20);
  EXCEPTION WHEN check_violation THEN v_rejected := true; END;
  IF NOT v_rejected THEN RAISE EXCEPTION 'brain_seller_offer_selftest_FAILED: discount 20 accepted'; END IF;

  v_rejected := false;
  BEGIN INSERT INTO public.brain_seller_offer_log (listing_id, idempotency_key, status) VALUES ('selftest-000', v_key || ':b', 'bogus');
  EXCEPTION WHEN check_violation THEN v_rejected := true; END;
  IF NOT v_rejected THEN RAISE EXCEPTION 'brain_seller_offer_selftest_FAILED: bad status accepted'; END IF;

  v_rejected := false;
  BEGIN INSERT INTO public.brain_seller_offer_log (listing_id, idempotency_key, status, discount_pct, offer_price_cents, floor_cents, sent_at)
        VALUES ('selftest-000', v_key || ':c', 'sent', 10, 999, 1000, now());
  EXCEPTION WHEN check_violation THEN v_rejected := true; END;
  IF NOT v_rejected THEN RAISE EXCEPTION 'brain_seller_offer_selftest_FAILED: sent below floor accepted'; END IF;

  v_rejected := false;
  BEGIN INSERT INTO public.brain_seller_offer_log (listing_id, idempotency_key, status, discount_pct, offer_price_cents, floor_cents)
        VALUES ('selftest-000', v_key || ':d', 'sent', 10, 1500, 1000);
  EXCEPTION WHEN check_violation THEN v_rejected := true; END;
  IF NOT v_rejected THEN RAISE EXCEPTION 'brain_seller_offer_selftest_FAILED: sent without sent_at accepted'; END IF;

  v_rejected := false;
  BEGIN INSERT INTO public.brain_seller_offer_log (listing_id, idempotency_key, status, discount_pct, offer_price_cents)
        VALUES ('selftest-000', v_key || ':e', 'drafted', 10, 1500);
  EXCEPTION WHEN check_violation THEN v_rejected := true; END;
  IF NOT v_rejected THEN RAISE EXCEPTION 'brain_seller_offer_selftest_FAILED: drafted without floor accepted'; END IF;

  v_rejected := false;
  BEGIN INSERT INTO public.brain_seller_offer_log (listing_id, idempotency_key, status, outcome, judged_at)
        VALUES ('selftest-000', v_key || ':f', 'skipped', 'converted', now());
  EXCEPTION WHEN check_violation THEN v_rejected := true; END;
  IF NOT v_rejected THEN RAISE EXCEPTION 'brain_seller_offer_selftest_FAILED: outcome on non-sent accepted'; END IF;

  v_rejected := false;
  BEGIN INSERT INTO public.brain_seller_offer_log (listing_id, idempotency_key, status, attempts) VALUES ('selftest-000', v_key || ':g', 'failed', 4);
  EXCEPTION WHEN check_violation THEN v_rejected := true; END;
  IF NOT v_rejected THEN RAISE EXCEPTION 'brain_seller_offer_selftest_FAILED: 4 attempts accepted'; END IF;

  -- Allowed: failed then sent with the same key; skipped row without prices.
  INSERT INTO public.brain_seller_offer_log (listing_id, idempotency_key, status, attempts, error) VALUES ('selftest-000', v_key, 'failed', 3, 'http_503');
  INSERT INTO public.brain_seller_offer_log (listing_id, idempotency_key, status, discount_pct, list_price_cents, offer_price_cents, floor_cents, sent_at, expires_at, offer_id)
       VALUES ('selftest-000', v_key, 'sent', 10, 2000, 1800, 1500, now(), now() + interval '2 days', 'selftest-offer');
  INSERT INTO public.brain_seller_offer_log (listing_id, idempotency_key, status, skip_reasons) VALUES ('selftest-001', v_key || ':h', 'skipped', ARRAY['below_floor']);

  v_rejected := false;
  BEGIN INSERT INTO public.brain_seller_offer_log (listing_id, idempotency_key, status, discount_pct, offer_price_cents, floor_cents, sent_at)
        VALUES ('selftest-000', v_key, 'sent', 5, 1900, 1500, now());
  EXCEPTION WHEN unique_violation THEN v_rejected := true; END;
  IF NOT v_rejected THEN RAISE EXCEPTION 'brain_seller_offer_selftest_FAILED: duplicate live key accepted'; END IF;

  -- Test row may duplicate a live key; judged outcome on a sent row is allowed.
  INSERT INTO public.brain_seller_offer_log (listing_id, idempotency_key, status, discount_pct, offer_price_cents, floor_cents, sent_at, is_test, mode)
       VALUES ('selftest-000', v_key, 'sent', 5, 1900, 1500, now(), true, 'test');
  UPDATE public.brain_seller_offer_log SET outcome = 'converted', judged_at = now(), profit_cents = 312
   WHERE idempotency_key = v_key AND status = 'sent' AND NOT is_test;

  -- 5. Runtime: anon denied
  v_rejected := false;
  BEGIN
    SET LOCAL ROLE anon;
    PERFORM 1 FROM public.brain_seller_offer_log LIMIT 1;
  EXCEPTION WHEN insufficient_privilege THEN v_rejected := true; END;
  RESET ROLE;
  IF NOT v_rejected THEN RAISE EXCEPTION 'brain_seller_offer_selftest_FAILED: anon SELECT allowed'; END IF;

  RAISE EXCEPTION 'brain_seller_offer_selftest_passed';
END
$selftest$;
