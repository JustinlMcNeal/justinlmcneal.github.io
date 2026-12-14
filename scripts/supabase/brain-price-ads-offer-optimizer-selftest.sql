-- ================================================================
-- KK Brain price, ads, and Best Offer optimizer - rolled-back SQL self-test
-- (brain/54-price-ads-offer-optimizer phase 2; run in gated phase 6 after apply)
--
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-price-ads-offer-optimizer-selftest.sql --expect-error brain_price_ads_offer_optimizer_selftest_passed
--
-- One DO block, run as postgres. Nothing persists: the block always ends with
--   RAISE EXCEPTION 'brain_price_ads_offer_optimizer_selftest_passed'
-- Failures start with   brain_price_ads_offer_optimizer_selftest_FAILED:
-- Fixture rows are inserted only inside this transaction. No listing or
-- price is written and no eBay or model call is made.
--
-- Asserts:
--   1. shape: three tables, RLS on, two policies each, forward-fingerprint
--      unique, churn, lost-fingerprint and day indexes; config row id 1 with
--      max ad rate <= 10, headroom <= 10 and the 3 protected campaigns and
--      2 protected promotions
--   2. grants: anon has no privilege; authenticated read-only; service_role
--      can write; anon runtime SELECT denied
--   3. seeds: five auto flags present (amazon false); caps price 1..3,
--      ads/best offer/site 1..2, nightly 1..3; manual ebay_price_act flag and
--      acts_enabled still present
--   4. constraints: bad lever; eBay lever on site channel; refused without
--      reason; live without written_at; price below floor + margin; margin
--      under $1; price move over 10%; ad raise above 10; ad step over 2
--      points; ad rate 1 (below 2, not 0); Best Offer auto-accept below floor
--      or at list; auto-decline at/above auto-accept; same non-test forward
--      fingerprint twice; second config row; one champion per product+lever.
--      Allowed: 1-cent price move; lowering a 13% ad to 11%; ad 0 (remove);
--      test smoke and restore with the same fingerprint; refused draft with
--      the same fingerprint
--   5. RLS runtime: signed-in non-admin sees 0 rows; service role sees them
-- ================================================================

DO $selftest$
DECLARE
  v_p        uuid;
  v_sku      text;
  v_count    integer;
  v_rejected boolean;
  v_tbl      text;
  v_s        record;
  v_c        record;
BEGIN
  -- ---------------------------------------------------------------
  -- 1. Shape
  -- ---------------------------------------------------------------
  FOREACH v_tbl IN ARRAY ARRAY['public.brain_price_offer_champions', 'public.brain_price_offer_trials', 'public.brain_price_offer_config'] LOOP
    IF to_regclass(v_tbl) IS NULL THEN
      RAISE EXCEPTION 'brain_price_ads_offer_optimizer_selftest_FAILED: % missing', v_tbl;
    END IF;
    IF NOT (SELECT c.relrowsecurity FROM pg_class c WHERE c.oid = v_tbl::regclass) THEN
      RAISE EXCEPTION 'brain_price_ads_offer_optimizer_selftest_FAILED: RLS not enabled on %', v_tbl;
    END IF;
    SELECT count(*) INTO v_count FROM pg_policies pp
     WHERE pp.schemaname = 'public' AND pp.tablename = split_part(v_tbl, '.', 2)
       AND ((pp.cmd = 'SELECT' AND 'authenticated' = ANY (pp.roles))
         OR (pp.cmd = 'ALL' AND 'service_role' = ANY (pp.roles)));
    IF v_count <> 2 THEN
      RAISE EXCEPTION 'brain_price_ads_offer_optimizer_selftest_FAILED: % has % of 2 expected policies', v_tbl, v_count;
    END IF;
  END LOOP;
  IF to_regclass('public.brain_price_offer_trials_forward_fp_uidx') IS NULL
     OR to_regclass('public.brain_price_offer_trials_churn_idx') IS NULL
     OR to_regclass('public.brain_price_offer_trials_lost_fp_idx') IS NULL
     OR to_regclass('public.brain_price_offer_trials_day_idx') IS NULL THEN
    RAISE EXCEPTION 'brain_price_ads_offer_optimizer_selftest_FAILED: trial indexes missing';
  END IF;

  SELECT * INTO v_c FROM public.brain_price_offer_config WHERE id = 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'brain_price_ads_offer_optimizer_selftest_FAILED: config row id 1 missing';
  END IF;
  IF v_c.max_ad_rate_pct > 10 OR v_c.ad_exposure_headroom_pct > 10 OR v_c.max_ad_raise_points > 2 THEN
    RAISE EXCEPTION 'brain_price_ads_offer_optimizer_selftest_FAILED: config caps too loose (rate %, headroom %, raise %)',
      v_c.max_ad_rate_pct, v_c.ad_exposure_headroom_pct, v_c.max_ad_raise_points;
  END IF;
  IF NOT (v_c.protected_campaign_ids @> ARRAY['4743005716017', '4742943564017', '4813202156017']::text[]
          AND v_c.protected_promotion_ids @> ARRAY['1616568917307', '1616568972607']::text[]) THEN
    RAISE EXCEPTION 'brain_price_ads_offer_optimizer_selftest_FAILED: protected coin campaigns or promotions missing from config';
  END IF;

  -- ---------------------------------------------------------------
  -- 2. Grants
  -- ---------------------------------------------------------------
  FOREACH v_tbl IN ARRAY ARRAY['public.brain_price_offer_champions', 'public.brain_price_offer_trials', 'public.brain_price_offer_config'] LOOP
    IF has_table_privilege('anon', v_tbl, 'SELECT')
       OR has_table_privilege('anon', v_tbl, 'INSERT')
       OR has_table_privilege('anon', v_tbl, 'UPDATE')
       OR has_table_privilege('anon', v_tbl, 'DELETE') THEN
      RAISE EXCEPTION 'brain_price_ads_offer_optimizer_selftest_FAILED: anon has a privilege on %', v_tbl;
    END IF;
    IF has_table_privilege('authenticated', v_tbl, 'INSERT')
       OR has_table_privilege('authenticated', v_tbl, 'UPDATE')
       OR has_table_privilege('authenticated', v_tbl, 'DELETE') THEN
      RAISE EXCEPTION 'brain_price_ads_offer_optimizer_selftest_FAILED: authenticated can write %', v_tbl;
    END IF;
    IF NOT has_table_privilege('authenticated', v_tbl, 'SELECT') THEN
      RAISE EXCEPTION 'brain_price_ads_offer_optimizer_selftest_FAILED: authenticated (admin) cannot SELECT %', v_tbl;
    END IF;
    IF NOT (has_table_privilege('service_role', v_tbl, 'SELECT')
            AND has_table_privilege('service_role', v_tbl, 'INSERT')
            AND has_table_privilege('service_role', v_tbl, 'UPDATE')) THEN
      RAISE EXCEPTION 'brain_price_ads_offer_optimizer_selftest_FAILED: service_role cannot write %', v_tbl;
    END IF;
  END LOOP;

  v_rejected := false;
  BEGIN
    EXECUTE 'SET LOCAL ROLE anon';
    PERFORM count(*) FROM public.brain_price_offer_trials;
  EXCEPTION WHEN insufficient_privilege THEN
    v_rejected := true;
  END;
  EXECUTE 'RESET ROLE';
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_price_ads_offer_optimizer_selftest_FAILED: anon SELECT on trials was not denied';
  END IF;

  v_rejected := false;
  BEGIN
    EXECUTE 'SET LOCAL ROLE anon';
    PERFORM count(*) FROM public.brain_price_offer_config;
  EXCEPTION WHEN insufficient_privilege THEN
    v_rejected := true;
  END;
  EXECUTE 'RESET ROLE';
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_price_ads_offer_optimizer_selftest_FAILED: anon SELECT on config was not denied';
  END IF;

  -- ---------------------------------------------------------------
  -- 3. Seeds
  -- ---------------------------------------------------------------
  SELECT s.act_type_enabled AS f, s.daily_caps AS c, s.acts_enabled AS a INTO v_s
    FROM public.brain_settings s WHERE s.id = 1;
  FOREACH v_tbl IN ARRAY ARRAY['ebay_price_optimize_auto', 'ebay_ads_optimize_auto', 'ebay_best_offer_optimize_auto',
                               'site_price_optimize_auto', 'amazon_price_optimize_auto'] LOOP
    IF COALESCE(v_s.f ->> v_tbl, '') NOT IN ('true', 'false') THEN
      RAISE EXCEPTION 'brain_price_ads_offer_optimizer_selftest_FAILED: act_type_enabled.% not seeded', v_tbl;
    END IF;
  END LOOP;
  IF v_s.f ->> 'amazon_price_optimize_auto' <> 'false' THEN
    RAISE EXCEPTION 'brain_price_ads_offer_optimizer_selftest_FAILED: amazon_price_optimize_auto must stay false';
  END IF;
  IF COALESCE(v_s.c ->> 'ebay_price_optimize_auto', 'x') !~ '^\d+$'
     OR (v_s.c ->> 'ebay_price_optimize_auto')::integer NOT BETWEEN 1 AND 3
     OR COALESCE(v_s.c ->> 'ebay_ads_optimize_auto', 'x') !~ '^\d+$'
     OR (v_s.c ->> 'ebay_ads_optimize_auto')::integer NOT BETWEEN 1 AND 2
     OR COALESCE(v_s.c ->> 'ebay_best_offer_optimize_auto', 'x') !~ '^\d+$'
     OR (v_s.c ->> 'ebay_best_offer_optimize_auto')::integer NOT BETWEEN 1 AND 2
     OR COALESCE(v_s.c ->> 'site_price_optimize_auto', 'x') !~ '^\d+$'
     OR (v_s.c ->> 'site_price_optimize_auto')::integer NOT BETWEEN 1 AND 2
     OR COALESCE(v_s.c ->> 'price_offer_optimize_nightly', 'x') !~ '^\d+$'
     OR (v_s.c ->> 'price_offer_optimize_nightly')::integer NOT BETWEEN 1 AND 3 THEN
    RAISE EXCEPTION 'brain_price_ads_offer_optimizer_selftest_FAILED: daily caps out of range (%)', v_s.c::text;
  END IF;
  IF NOT (v_s.f ? 'ebay_price_act') OR v_s.a IS NULL THEN
    RAISE EXCEPTION 'brain_price_ads_offer_optimizer_selftest_FAILED: manual ebay_price_act flag or acts_enabled missing';
  END IF;

  -- ---------------------------------------------------------------
  -- 4. Constraints (fixtures roll back)
  -- ---------------------------------------------------------------
  SELECT p.id, COALESCE(NULLIF(btrim(p.code), ''), 'SELFTEST') INTO v_p, v_sku
    FROM public.products p ORDER BY p.created_at NULLS LAST LIMIT 1;
  IF v_p IS NULL THEN
    RAISE EXCEPTION 'brain_price_ads_offer_optimizer_selftest_FAILED: no product row for fixtures';
  END IF;
  v_sku := 'SELFTEST-' || v_sku;

  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_price_offer_trials (product_id, sku, channel, lever, dedupe_key)
    VALUES (v_p, v_sku, 'ebay', 'ebay_title', 'selftest:badlever');
  EXCEPTION WHEN check_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_price_ads_offer_optimizer_selftest_FAILED: bad lever accepted';
  END IF;

  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_price_offer_trials (product_id, sku, channel, lever, dedupe_key)
    VALUES (v_p, v_sku, 'site', 'ebay_price', 'selftest:badchannel');
  EXCEPTION WHEN check_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_price_ads_offer_optimizer_selftest_FAILED: eBay lever on site channel accepted';
  END IF;

  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_price_offer_trials (product_id, sku, channel, lever, dedupe_key)
    VALUES (v_p, v_sku, 'ebay', 'site_price', 'selftest:badchannel2');
  EXCEPTION WHEN check_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_price_ads_offer_optimizer_selftest_FAILED: site price on eBay channel accepted';
  END IF;

  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_price_offer_trials (product_id, sku, channel, lever, status, dedupe_key)
    VALUES (v_p, v_sku, 'ebay', 'ebay_price', 'refused', 'selftest:noreason');
  EXCEPTION WHEN check_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_price_ads_offer_optimizer_selftest_FAILED: refused without reason accepted';
  END IF;

  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_price_offer_trials (product_id, sku, channel, lever, status, price_before_cents, price_after_cents, floor_cents, min_margin_cents, dedupe_key)
    VALUES (v_p, v_sku, 'ebay', 'ebay_price', 'live', 2000, 1900, 1000, 100, 'selftest:nowritten');
  EXCEPTION WHEN check_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_price_ads_offer_optimizer_selftest_FAILED: live without written_at accepted';
  END IF;

  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_price_offer_trials (product_id, sku, channel, lever, status, written_at, price_before_cents, price_after_cents, floor_cents, min_margin_cents, dedupe_key)
    VALUES (v_p, v_sku, 'ebay', 'ebay_price', 'live', now(), 2000, 1850, 1800, 100, 'selftest:belowfloor');
  EXCEPTION WHEN check_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_price_ads_offer_optimizer_selftest_FAILED: price below floor + margin accepted';
  END IF;

  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_price_offer_trials (product_id, sku, channel, lever, status, written_at, price_before_cents, price_after_cents, dedupe_key)
    VALUES (v_p, v_sku, 'ebay', 'ebay_price', 'live', now(), 2000, 1900, 'selftest:nofloor');
  EXCEPTION WHEN check_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_price_ads_offer_optimizer_selftest_FAILED: price without floor accepted';
  END IF;

  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_price_offer_trials (product_id, sku, channel, lever, status, written_at, price_before_cents, price_after_cents, floor_cents, min_margin_cents, dedupe_key)
    VALUES (v_p, v_sku, 'ebay', 'ebay_price', 'live', now(), 2000, 1900, 1850, 50, 'selftest:lowmargin');
  EXCEPTION WHEN check_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_price_ads_offer_optimizer_selftest_FAILED: minimum margin under $1 accepted';
  END IF;

  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_price_offer_trials (product_id, sku, channel, lever, status, written_at, price_before_cents, price_after_cents, floor_cents, min_margin_cents, dedupe_key)
    VALUES (v_p, v_sku, 'ebay', 'ebay_price', 'live', now(), 2000, 1700, 1000, 100, 'selftest:bigmove');
  EXCEPTION WHEN check_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_price_ads_offer_optimizer_selftest_FAILED: price move over 10%% accepted';
  END IF;

  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_price_offer_trials (product_id, sku, channel, lever, status, written_at, price_before_cents, price_after_cents, floor_cents, min_margin_cents, dedupe_key)
    VALUES (v_p, v_sku, 'site', 'site_price', 'live', now(), 2000, 2300, 1000, 100, 'selftest:bigmove2');
  EXCEPTION WHEN check_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_price_ads_offer_optimizer_selftest_FAILED: site price move over 10%% accepted';
  END IF;

  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_price_offer_trials (product_id, sku, channel, lever, status, written_at, ad_rate_before_pct, ad_rate_after_pct, dedupe_key)
    VALUES (v_p, v_sku, 'ebay', 'ebay_ads', 'live', now(), 9, 11, 'selftest:adover10');
  EXCEPTION WHEN check_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_price_ads_offer_optimizer_selftest_FAILED: ad raise above 10%% accepted';
  END IF;

  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_price_offer_trials (product_id, sku, channel, lever, status, written_at, ad_rate_before_pct, ad_rate_after_pct, dedupe_key)
    VALUES (v_p, v_sku, 'ebay', 'ebay_ads', 'live', now(), 4, 7, 'selftest:adstep');
  EXCEPTION WHEN check_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_price_ads_offer_optimizer_selftest_FAILED: ad step over 2 points accepted';
  END IF;

  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_price_offer_trials (product_id, sku, channel, lever, status, written_at, ad_rate_before_pct, ad_rate_after_pct, dedupe_key)
    VALUES (v_p, v_sku, 'ebay', 'ebay_ads', 'live', now(), 3, 1, 'selftest:adlow');
  EXCEPTION WHEN check_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_price_ads_offer_optimizer_selftest_FAILED: ad rate between 0 and 2 accepted';
  END IF;

  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_price_offer_trials (product_id, sku, channel, lever, status, written_at, price_before_cents, bo_enabled_after, bo_auto_accept_cents, bo_auto_decline_cents, floor_cents, min_margin_cents, dedupe_key)
    VALUES (v_p, v_sku, 'ebay', 'ebay_best_offer', 'live', now(), 2000, true, 1500, NULL, 1600, 100, 'selftest:boaccept');
  EXCEPTION WHEN check_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_price_ads_offer_optimizer_selftest_FAILED: Best Offer auto-accept below floor accepted';
  END IF;

  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_price_offer_trials (product_id, sku, channel, lever, status, written_at, price_before_cents, bo_enabled_after, bo_auto_accept_cents, floor_cents, min_margin_cents, dedupe_key)
    VALUES (v_p, v_sku, 'ebay', 'ebay_best_offer', 'live', now(), 2000, true, 2000, 1600, 100, 'selftest:boatlist');
  EXCEPTION WHEN check_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_price_ads_offer_optimizer_selftest_FAILED: Best Offer auto-accept at list accepted';
  END IF;

  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_price_offer_trials (product_id, sku, channel, lever, status, written_at, price_before_cents, bo_enabled_after, bo_auto_accept_cents, bo_auto_decline_cents, floor_cents, min_margin_cents, dedupe_key)
    VALUES (v_p, v_sku, 'ebay', 'ebay_best_offer', 'live', now(), 2000, true, 1800, 1800, 1600, 100, 'selftest:bodecline');
  EXCEPTION WHEN check_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_price_ads_offer_optimizer_selftest_FAILED: Best Offer auto-decline at auto-accept accepted';
  END IF;

  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_price_offer_trials (product_id, sku, channel, lever, status, written_at, price_before_cents, bo_enabled_after, bo_auto_accept_cents, bo_auto_decline_cents, floor_cents, min_margin_cents, dedupe_key)
    VALUES (v_p, v_sku, 'ebay', 'ebay_best_offer', 'live', now(), 2000, true, 1800, 1500, 1600, 100, 'selftest:bodecline2');
  EXCEPTION WHEN check_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_price_ads_offer_optimizer_selftest_FAILED: Best Offer auto-decline below floor accepted';
  END IF;

  -- Allowed rows.
  INSERT INTO public.brain_price_offer_trials (product_id, sku, channel, lever, status, written_at, price_before_cents, price_after_cents, floor_cents, min_margin_cents, before_fingerprint, after_fingerprint, dedupe_key)
  VALUES (v_p, v_sku, 'ebay', 'ebay_price', 'live', now(), 2000, 1999, 1500, 150, 'p2000', 'p1999', 'selftest:fwd1');
  INSERT INTO public.brain_price_offer_trials (product_id, sku, channel, lever, status, written_at, ad_rate_before_pct, ad_rate_after_pct, after_fingerprint, dedupe_key)
  VALUES (v_p, v_sku, 'ebay', 'ebay_ads', 'live', now(), 13, 11, 'a11', 'selftest:adlower');
  INSERT INTO public.brain_price_offer_trials (product_id, sku, channel, lever, status, written_at, ad_rate_before_pct, ad_rate_after_pct, after_fingerprint, dedupe_key)
  VALUES (v_p, v_sku, 'ebay', 'ebay_ads', 'written', now(), 5, 0, 'a0', 'selftest:adremove');
  INSERT INTO public.brain_price_offer_trials (product_id, sku, channel, lever, status, written_at, price_before_cents, bo_enabled_after, bo_auto_accept_cents, bo_auto_decline_cents, floor_cents, min_margin_cents, after_fingerprint, dedupe_key)
  VALUES (v_p, v_sku, 'ebay', 'ebay_best_offer', 'live', now(), 2000, true, 1800, 1700, 1600, 100, 'bo1800', 'selftest:bo');
  INSERT INTO public.brain_price_offer_trials (product_id, sku, channel, lever, status, written_at, price_before_cents, price_after_cents, floor_cents, min_margin_cents, dedupe_key)
  VALUES (v_p, v_sku, 'site', 'site_price', 'live', now(), 2000, 2100, 1000, 100, 'selftest:site');

  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_price_offer_trials (product_id, sku, channel, lever, status, written_at, price_before_cents, price_after_cents, floor_cents, min_margin_cents, after_fingerprint, dedupe_key)
    VALUES (v_p, v_sku, 'ebay', 'ebay_price', 'written', now(), 2000, 1999, 1500, 150, 'p1999', 'selftest:fwd2');
  EXCEPTION WHEN unique_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_price_ads_offer_optimizer_selftest_FAILED: same forward fingerprint written twice';
  END IF;

  -- A test smoke, a restore and a refused draft with the same fingerprint are allowed.
  INSERT INTO public.brain_price_offer_trials (product_id, sku, channel, lever, is_test, status, written_at, price_before_cents, price_after_cents, floor_cents, min_margin_cents, after_fingerprint, dedupe_key)
  VALUES (v_p, v_sku, 'ebay', 'ebay_price', true, 'live', now(), 2000, 1999, 1500, 150, 'p1999', 'selftest:smoke');
  INSERT INTO public.brain_price_offer_trials (product_id, sku, channel, lever, kind, role, status, written_at, price_before_cents, price_after_cents, after_fingerprint, dedupe_key)
  VALUES (v_p, v_sku, 'ebay', 'ebay_price', 'restore', 'restore', 'restored', now(), 1999, 2000, 'p2000', 'selftest:restore');
  INSERT INTO public.brain_price_offer_trials (product_id, sku, channel, lever, status, refusal_reason, after_fingerprint, dedupe_key)
  VALUES (v_p, v_sku, 'ebay', 'ebay_price', 'refused', 'lost_value', 'p1999', 'selftest:refused');

  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_price_offer_config (id) VALUES (2);
  EXCEPTION WHEN check_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_price_ads_offer_optimizer_selftest_FAILED: second config row accepted';
  END IF;

  INSERT INTO public.brain_price_offer_champions (product_id, sku, channel, lever, champion_value, champion_fingerprint, profit_per_unit)
  VALUES (v_p, v_sku, 'ebay', 'ebay_price', '{"price_cents": 1999}'::jsonb, 'p1999', 4.25)
  ON CONFLICT (product_id, lever) DO UPDATE SET champion_fingerprint = EXCLUDED.champion_fingerprint;

  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_price_offer_champions (product_id, sku, channel, lever, champion_value, champion_fingerprint)
    VALUES (v_p, v_sku, 'ebay', 'ebay_price', '{"price_cents": 1899}'::jsonb, 'p1899');
  EXCEPTION WHEN unique_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_price_ads_offer_optimizer_selftest_FAILED: two champions for one product and lever';
  END IF;

  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_price_offer_champions (product_id, sku, channel, lever, champion_value, champion_fingerprint)
    VALUES (v_p, v_sku, 'ebay', 'site_price', '{"price_cents": 1899}'::jsonb, 's1899');
  EXCEPTION WHEN check_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_price_ads_offer_optimizer_selftest_FAILED: champion site lever on eBay channel accepted';
  END IF;

  -- ---------------------------------------------------------------
  -- 5. RLS runtime
  -- ---------------------------------------------------------------
  PERFORM set_config('request.jwt.claims',
    json_build_object('sub', gen_random_uuid()::text, 'role', 'authenticated')::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  SELECT (SELECT count(*) FROM public.brain_price_offer_trials)
       + (SELECT count(*) FROM public.brain_price_offer_champions)
       + (SELECT count(*) FROM public.brain_price_offer_config)
    INTO v_count;
  EXECUTE 'RESET ROLE';
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'brain_price_ads_offer_optimizer_selftest_FAILED: signed-in non-admin sees % rows', v_count;
  END IF;

  PERFORM set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  EXECUTE 'SET LOCAL ROLE service_role';
  SELECT count(*) INTO v_count FROM public.brain_price_offer_trials WHERE sku = v_sku;
  EXECUTE 'RESET ROLE';
  IF v_count < 8 THEN
    RAISE EXCEPTION 'brain_price_ads_offer_optimizer_selftest_FAILED: service role sees % fixture trials want 8', v_count;
  END IF;

  RAISE EXCEPTION 'brain_price_ads_offer_optimizer_selftest_passed';
END
$selftest$;
