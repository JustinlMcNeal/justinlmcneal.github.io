-- ================================================================
-- KK Brain eBay market comps - rolled-back SQL self-test
-- (brain/71-ebay-market-comps phase 2; run only after the migration is applied
-- in gated phase 7)
--
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-market-comps-selftest.sql --expect-error brain_market_comps_selftest_passed
--
-- One DO block, run as postgres. Nothing persists: the block always ends with
--   RAISE EXCEPTION 'brain_market_comps_selftest_passed'
-- which rolls back every fixture row. Failures start with
--   brain_market_comps_selftest_FAILED:
-- No eBay, provider, or model call is made. Fixture SKUs are ZZ-MC-* only.
--
-- Asserts:
--   1. shape: 4 tables + view + claim helper exist, RLS on, 2 policies each
--   2. grants: anon none; authenticated SELECT only; service_role writes
--   3. config defaults (40, 80, 30, 5, 10, 7, 50, 20, 15, 5, 3)
--   4. sibling cache sharing: two sibling listings with one market_query read
--      the same sold row; one ledger claim for that query_key
--   5. expired cache excluded (sold fields null, sold_source none)
--   6. sell_through_rate correct; null when sold expired or denominator 0
--   7. top10_median_landed null when top10_n < 5 (constraint + view)
--   8. thin_market flag under 5 clean comps
--   9. cap refuses at 80
-- ================================================================
DO $st$
DECLARE
  v_tbl text;
  v_count integer;
  v_c record;
  v_a record;
  v_b record;
  v_r record;
  v_rejected boolean;
  v_existing integer;
  v_i integer;
  v_month text := to_char(now() AT TIME ZONE 'America/New_York', 'YYYY-MM');
  v_today date := (now() AT TIME ZONE 'America/New_York')::date;
BEGIN
  -- 1. shape
  FOREACH v_tbl IN ARRAY ARRAY['brain_market_active_snapshots', 'brain_market_sold_cache',
                               'brain_market_provider_calls', 'brain_market_comps_config'] LOOP
    IF to_regclass('public.' || v_tbl) IS NULL THEN
      RAISE EXCEPTION 'brain_market_comps_selftest_FAILED: % missing', v_tbl;
    END IF;
    IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass('public.' || v_tbl)) THEN
      RAISE EXCEPTION 'brain_market_comps_selftest_FAILED: RLS not enabled on %', v_tbl;
    END IF;
    SELECT count(*) INTO v_count FROM pg_policies WHERE schemaname = 'public' AND tablename = v_tbl;
    IF v_count <> 2 THEN
      RAISE EXCEPTION 'brain_market_comps_selftest_FAILED: % has % of 2 expected policies', v_tbl, v_count;
    END IF;
  END LOOP;
  IF to_regclass('public.v_brain_market_comps_context') IS NULL THEN
    RAISE EXCEPTION 'brain_market_comps_selftest_FAILED: v_brain_market_comps_context missing';
  END IF;
  IF to_regprocedure('public.brain_market_claim_provider_call(text,text,text)') IS NULL THEN
    RAISE EXCEPTION 'brain_market_comps_selftest_FAILED: claim helper missing';
  END IF;

  -- 2. grants
  FOREACH v_tbl IN ARRAY ARRAY['brain_market_active_snapshots', 'brain_market_sold_cache',
                               'brain_market_provider_calls', 'brain_market_comps_config',
                               'v_brain_market_comps_context'] LOOP
    IF has_table_privilege('anon', 'public.' || v_tbl, 'SELECT')
       OR has_table_privilege('anon', 'public.' || v_tbl, 'INSERT') THEN
      RAISE EXCEPTION 'brain_market_comps_selftest_FAILED: anon has a privilege on %', v_tbl;
    END IF;
    IF NOT has_table_privilege('authenticated', 'public.' || v_tbl, 'SELECT') THEN
      RAISE EXCEPTION 'brain_market_comps_selftest_FAILED: authenticated (admin) cannot SELECT %', v_tbl;
    END IF;
    IF has_table_privilege('authenticated', 'public.' || v_tbl, 'INSERT')
       OR has_table_privilege('authenticated', 'public.' || v_tbl, 'UPDATE')
       OR has_table_privilege('authenticated', 'public.' || v_tbl, 'DELETE') THEN
      RAISE EXCEPTION 'brain_market_comps_selftest_FAILED: authenticated can write %', v_tbl;
    END IF;
  END LOOP;
  IF NOT has_table_privilege('service_role', 'public.brain_market_sold_cache', 'INSERT') THEN
    RAISE EXCEPTION 'brain_market_comps_selftest_FAILED: service_role cannot write sold cache';
  END IF;
  IF has_function_privilege('anon', 'public.brain_market_claim_provider_call(text,text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'brain_market_comps_selftest_FAILED: anon can execute claim helper';
  END IF;

  -- 3. config defaults
  SELECT * INTO v_c FROM public.brain_market_comps_config WHERE id = 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'brain_market_comps_selftest_FAILED: config row id 1 missing';
  END IF;
  IF v_c.browse_daily_cap <> 40 OR v_c.sold_monthly_cap <> 80 OR v_c.cache_days <> 30
     OR v_c.thin_market_min <> 5 OR v_c.price_gap_pct <> 10 OR v_c.max_comps_age_days <> 7
     OR v_c.sell_through_high_pct <> 50 OR v_c.sell_through_low_pct <> 20 OR v_c.price_below_pct <> 15
     OR v_c.top10_min_rows <> 5 OR v_c.top10_phrase_min_titles <> 3 THEN
    RAISE EXCEPTION 'brain_market_comps_selftest_FAILED: config defaults differ from PHASES';
  END IF;

  -- fixtures: two siblings share market_query 'zz mc sibling'; one expired-sold listing;
  -- one zero/zero listing; one thin listing with top10_n 4.
  INSERT INTO public.brain_market_active_snapshots
    (sku, market_query, family_key, et_date, active_count, raw_count, junk_excluded_count,
     landed_median_cents, top10_n, top10_median_landed_cents, our_landed_cents, thin_market)
  VALUES
    ('ZZ-MC-A', 'zz mc sibling', 'zz_mc_family', v_today, 30, 40, 8, 2000, 10, 2000, 2300, false),
    ('ZZ-MC-B', 'zz mc sibling', 'zz_mc_family', v_today, 30, 40, 8, 2000, 10, 2000, 1800, false),
    ('ZZ-MC-EXP', 'zz mc expired', NULL, v_today, 20, 22, 2, 1500, 10, 1500, 1500, false),
    ('ZZ-MC-ZERO', 'zz mc zero', NULL, v_today, 0, 3, 3, NULL, 0, NULL, 900, true),
    ('ZZ-MC-THIN', 'zz mc thin', NULL, v_today, 4, 6, 2, 1200, 4, NULL, 1200, true);

  INSERT INTO public.brain_market_sold_cache
    (provider, query_key, family_key, first_sku, window_days, sold_count, sold_median_landed_cents, fetched_at, expires_at)
  VALUES
    ('compsniper', 'zz mc sibling', 'zz_mc_family', 'ZZ-MC-A', 90, 30, 2100, now(), now() + interval '30 days'),
    ('compsniper', 'zz mc expired', NULL, 'ZZ-MC-EXP', 90, 10, 1400, now() - interval '40 days', now() - interval '10 days'),
    ('compsniper', 'zz mc zero', NULL, 'ZZ-MC-ZERO', 90, 0, NULL, now(), now() + interval '30 days');

  -- 4. sibling cache sharing
  SELECT * INTO v_a FROM public.v_brain_market_comps_context WHERE sku = 'ZZ-MC-A';
  SELECT * INTO v_b FROM public.v_brain_market_comps_context WHERE sku = 'ZZ-MC-B';
  IF v_a.sku IS NULL OR v_b.sku IS NULL THEN
    RAISE EXCEPTION 'brain_market_comps_selftest_FAILED: sibling fixture rows missing from view';
  END IF;
  IF v_a.sold_count IS DISTINCT FROM 30 OR v_b.sold_count IS DISTINCT FROM 30
     OR v_a.sold_median_landed IS DISTINCT FROM v_b.sold_median_landed
     OR v_a.sold_fetched_at IS DISTINCT FROM v_b.sold_fetched_at
     OR v_b.sold_source <> 'compsniper' THEN
    RAISE EXCEPTION 'brain_market_comps_selftest_FAILED: siblings did not read the same sold row (A %, B %)', v_a.sold_count, v_b.sold_count;
  END IF;
  SELECT count(*) INTO v_count FROM public.brain_market_sold_cache WHERE query_key = 'zz mc sibling';
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'brain_market_comps_selftest_FAILED: sibling query_key has % cache rows, want 1', v_count;
  END IF;
  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_market_sold_cache (provider, query_key, first_sku) VALUES ('compsniper', 'zz mc sibling', 'ZZ-MC-B');
  EXCEPTION WHEN unique_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_market_comps_selftest_FAILED: second cache row for same provider + query_key accepted';
  END IF;

  SELECT * INTO v_r FROM public.brain_market_claim_provider_call('soldgraph', 'zz mc sibling', 'ZZ-MC-A');
  IF NOT v_r.claimed THEN
    RAISE EXCEPTION 'brain_market_comps_selftest_FAILED: sibling claim refused (%)', v_r.reason;
  END IF;
  -- sibling B is served from cache: no second claim is made.
  SELECT count(*) INTO v_count FROM public.brain_market_provider_calls WHERE provider = 'soldgraph' AND query_key = 'zz mc sibling';
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'brain_market_comps_selftest_FAILED: sibling query_key has % ledger claims, want 1', v_count;
  END IF;

  -- 6a. sell_through_rate = 30 / (30 + 30) = 0.5
  IF v_a.sell_through_rate IS DISTINCT FROM 0.5 OR v_a.sold_window_days IS DISTINCT FROM 90 THEN
    RAISE EXCEPTION 'brain_market_comps_selftest_FAILED: sell_through_rate % want 0.5 (window %)', v_a.sell_through_rate, v_a.sold_window_days;
  END IF;
  IF v_a.our_vs_top10_pct IS DISTINCT FROM 15.00 OR v_b.our_vs_top10_pct IS DISTINCT FROM -10.00 THEN
    RAISE EXCEPTION 'brain_market_comps_selftest_FAILED: our_vs_top10_pct A % B %', v_a.our_vs_top10_pct, v_b.our_vs_top10_pct;
  END IF;

  -- 5 + 6b. expired cache excluded, sell_through_rate null
  SELECT * INTO v_r FROM public.v_brain_market_comps_context WHERE sku = 'ZZ-MC-EXP';
  IF v_r.sold_count IS NOT NULL OR v_r.sold_source <> 'none' OR v_r.sell_through_rate IS NOT NULL THEN
    RAISE EXCEPTION 'brain_market_comps_selftest_FAILED: expired sold cache used (sold %, source %, str %)', v_r.sold_count, v_r.sold_source, v_r.sell_through_rate;
  END IF;

  -- 6c. denominator 0 -> null
  SELECT * INTO v_r FROM public.v_brain_market_comps_context WHERE sku = 'ZZ-MC-ZERO';
  IF v_r.sold_count IS DISTINCT FROM 0 OR v_r.sell_through_rate IS NOT NULL THEN
    RAISE EXCEPTION 'brain_market_comps_selftest_FAILED: sell_through_rate % with denominator 0, want null', v_r.sell_through_rate;
  END IF;

  -- 7 + 8. top10 null under 5 rows; thin flag
  SELECT * INTO v_r FROM public.v_brain_market_comps_context WHERE sku = 'ZZ-MC-THIN';
  IF v_r.top10_median_landed IS NOT NULL OR v_r.our_vs_top10_pct IS NOT NULL OR v_r.price_reference <> 'active' THEN
    RAISE EXCEPTION 'brain_market_comps_selftest_FAILED: top10 fields set with top10_n 4 (median %, ref %)', v_r.top10_median_landed, v_r.price_reference;
  END IF;
  IF NOT v_r.thin_market OR v_r.demand_tier IS NOT NULL THEN
    RAISE EXCEPTION 'brain_market_comps_selftest_FAILED: thin_market % / demand_tier % for 4 clean comps', v_r.thin_market, v_r.demand_tier;
  END IF;
  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_market_active_snapshots (sku, market_query, et_date, top10_n, top10_median_landed_cents)
    VALUES ('ZZ-MC-BAD', 'zz mc bad', v_today, 4, 1000);
  EXCEPTION WHEN check_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_market_comps_selftest_FAILED: top10 median stored with top10_n 4';
  END IF;
  IF v_a.top10_median_landed IS DISTINCT FROM 2000 OR v_a.price_reference <> 'top10' THEN
    RAISE EXCEPTION 'brain_market_comps_selftest_FAILED: top10 median % / ref % with top10_n 10', v_a.top10_median_landed, v_a.price_reference;
  END IF;

  -- 9. cap refuses at 80 (compsniper, this ET month)
  SELECT count(*) INTO v_existing FROM public.brain_market_provider_calls
   WHERE provider = 'compsniper' AND month_key = v_month AND status <> 'failed';
  FOR v_i IN (v_existing + 1)..80 LOOP
    SELECT * INTO v_r FROM public.brain_market_claim_provider_call('compsniper', 'zz mc cap ' || v_i, 'ZZ-MC-A');
    IF NOT v_r.claimed THEN
      RAISE EXCEPTION 'brain_market_comps_selftest_FAILED: claim % refused before cap (%)', v_i, v_r.reason;
    END IF;
  END LOOP;
  SELECT * INTO v_r FROM public.brain_market_claim_provider_call('compsniper', 'zz mc cap over', 'ZZ-MC-A');
  IF v_r.claimed OR v_r.reason <> 'cap_reached' THEN
    RAISE EXCEPTION 'brain_market_comps_selftest_FAILED: claim 81 not refused (claimed %, reason %)', v_r.claimed, v_r.reason;
  END IF;
  -- a failed claim does not count toward the cap
  UPDATE public.brain_market_provider_calls SET status = 'failed'
   WHERE id = (SELECT id FROM public.brain_market_provider_calls
                WHERE provider = 'compsniper' AND month_key = v_month AND query_key LIKE 'zz mc cap %'
                ORDER BY claimed_at DESC LIMIT 1);
  SELECT * INTO v_r FROM public.brain_market_claim_provider_call('compsniper', 'zz mc cap retry', 'ZZ-MC-A');
  IF NOT v_r.claimed THEN
    RAISE EXCEPTION 'brain_market_comps_selftest_FAILED: failed claim still counted toward cap';
  END IF;

  RAISE EXCEPTION 'brain_market_comps_selftest_passed';
END;
$st$;
