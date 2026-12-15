-- ================================================================
-- KK Brain traffic self-test (brain/44-traffic-impressions phase 3)
-- Run only after 20270229_brain_traffic_impressions.sql is applied (phase 12):
--   node scripts/supabase/brain-exec-sql.mjs scripts/supabase/brain-traffic-selftest.sql --expect-error brain_traffic_selftest_passed
-- Every write here is undone: the block always ends in
-- RAISE EXCEPTION 'brain_traffic_selftest_passed', which rolls back.
-- Checks: RLS shape, RPC rejection of /pages/admin paths, anon table denial.
-- ================================================================
DO $selftest$
DECLARE
  t         text;
  v_res     text;
  v_cnt     int;
  v_denied  boolean;
  v_sid     text := 'selftest_' || replace(gen_random_uuid()::text, '-', '');
  v_tables  text[] := ARRAY[
    'brain_site_page_views',
    'brain_site_traffic_daily',
    'brain_ebay_listing_traffic',
    'brain_traffic_import_status'
  ];
BEGIN
  -- 1) RLS shape: enabled, admin select + service role policies, grants.
  FOREACH t IN ARRAY v_tables LOOP
    IF to_regclass('public.' || t) IS NULL THEN
      RAISE EXCEPTION 'selftest_fail: table % missing', t;
    END IF;
    IF NOT (SELECT c.relrowsecurity FROM pg_class c WHERE c.oid = ('public.' || t)::regclass) THEN
      RAISE EXCEPTION 'selftest_fail: RLS off on %', t;
    END IF;
    SELECT count(*) INTO v_cnt FROM pg_policies p
     WHERE p.schemaname = 'public' AND p.tablename = t
       AND p.policyname = t || '_admin_select' AND p.cmd = 'SELECT'
       AND p.qual ILIKE '%is_admin%';
    IF v_cnt <> 1 THEN
      RAISE EXCEPTION 'selftest_fail: admin select policy missing on %', t;
    END IF;
    SELECT count(*) INTO v_cnt FROM pg_policies p
     WHERE p.schemaname = 'public' AND p.tablename = t
       AND p.policyname = t || '_service_role_all' AND p.cmd = 'ALL';
    IF v_cnt <> 1 THEN
      RAISE EXCEPTION 'selftest_fail: service role policy missing on %', t;
    END IF;
    SELECT count(*) INTO v_cnt FROM pg_policies p
     WHERE p.schemaname = 'public' AND p.tablename = t
       AND ('anon' = ANY (p.roles) OR 'public' = ANY (p.roles));
    IF v_cnt <> 0 THEN
      RAISE EXCEPTION 'selftest_fail: anon/public policy on %', t;
    END IF;
    IF has_table_privilege('anon', 'public.' || t, 'SELECT')
       OR has_table_privilege('anon', 'public.' || t, 'INSERT')
       OR has_table_privilege('anon', 'public.' || t, 'UPDATE')
       OR has_table_privilege('anon', 'public.' || t, 'DELETE') THEN
      RAISE EXCEPTION 'selftest_fail: anon has a table privilege on %', t;
    END IF;
    IF has_table_privilege('authenticated', 'public.' || t, 'INSERT')
       OR has_table_privilege('authenticated', 'public.' || t, 'UPDATE')
       OR has_table_privilege('authenticated', 'public.' || t, 'DELETE') THEN
      RAISE EXCEPTION 'selftest_fail: authenticated can write %', t;
    END IF;
  END LOOP;

  -- View: security_invoker, no anon read, authenticated read.
  IF to_regclass('public.v_brain_traffic_summary') IS NULL THEN
    RAISE EXCEPTION 'selftest_fail: v_brain_traffic_summary missing';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_class c
     WHERE c.oid = 'public.v_brain_traffic_summary'::regclass
       AND 'security_invoker=true' = ANY (COALESCE(c.reloptions, ARRAY[]::text[]))
  ) THEN
    RAISE EXCEPTION 'selftest_fail: view is not security_invoker';
  END IF;
  IF has_table_privilege('anon', 'public.v_brain_traffic_summary', 'SELECT') THEN
    RAISE EXCEPTION 'selftest_fail: anon can read v_brain_traffic_summary';
  END IF;
  IF NOT has_table_privilege('authenticated', 'public.v_brain_traffic_summary', 'SELECT') THEN
    RAISE EXCEPTION 'selftest_fail: authenticated cannot read v_brain_traffic_summary';
  END IF;

  -- RPC: definer, anon execute.
  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname = 'record_site_page_view' AND p.prosecdef
  ) THEN
    RAISE EXCEPTION 'selftest_fail: record_site_page_view missing or not SECURITY DEFINER';
  END IF;
  IF NOT has_function_privilege('anon', 'public.record_site_page_view(text, text, text, text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'selftest_fail: anon cannot execute record_site_page_view';
  END IF;

  -- 2) RPC rejects admin paths (any case) and writes nothing for them.
  v_res := public.record_site_page_view(v_sid, '/pages/admin/brain.html', NULL, NULL);
  IF v_res <> 'rejected:admin_path' THEN
    RAISE EXCEPTION 'selftest_fail: admin path returned %', v_res;
  END IF;
  v_res := public.record_site_page_view(v_sid, '/Pages/Admin/index.html', NULL, 'example.com');
  IF v_res <> 'rejected:admin_path' THEN
    RAISE EXCEPTION 'selftest_fail: mixed-case admin path returned %', v_res;
  END IF;
  SELECT count(*) INTO v_cnt FROM public.brain_site_page_views WHERE session_key = v_sid;
  IF v_cnt <> 0 THEN
    RAISE EXCEPTION 'selftest_fail: admin path stored % rows', v_cnt;
  END IF;

  -- Oversized fields are rejected.
  v_res := public.record_site_page_view(v_sid, '/' || repeat('a', 200), NULL, NULL);
  IF v_res <> 'rejected:path' THEN
    RAISE EXCEPTION 'selftest_fail: oversized path returned %', v_res;
  END IF;
  v_res := public.record_site_page_view(v_sid, '/index.html', NULL, repeat('r', 121));
  IF v_res <> 'rejected:referrer_host' THEN
    RAISE EXCEPTION 'selftest_fail: oversized referrer returned %', v_res;
  END IF;

  -- Normal view records once, repeat inside 30 minutes is a duplicate.
  v_res := public.record_site_page_view(v_sid, '/pages/product.html', 'SELFTEST-CODE', 'example.com');
  IF v_res <> 'recorded' THEN
    RAISE EXCEPTION 'selftest_fail: product view returned %', v_res;
  END IF;
  v_res := public.record_site_page_view(v_sid, '/pages/product.html', 'SELFTEST-CODE', 'example.com');
  IF v_res <> 'duplicate' THEN
    RAISE EXCEPTION 'selftest_fail: repeat view returned %', v_res;
  END IF;

  -- 3) Anon denial: anon cannot SELECT any traffic table or the view,
  --    but can call the RPC (which still rejects admin paths).
  FOREACH t IN ARRAY (v_tables || ARRAY['v_brain_traffic_summary']) LOOP
    v_denied := false;
    BEGIN
      SET LOCAL ROLE anon;
      EXECUTE format('SELECT count(*) FROM public.%I', t) INTO v_cnt;
    EXCEPTION WHEN insufficient_privilege THEN
      v_denied := true;
    END;
    RESET ROLE;
    IF NOT v_denied THEN
      RAISE EXCEPTION 'selftest_fail: anon could SELECT %', t;
    END IF;
  END LOOP;

  SET LOCAL ROLE anon;
  v_res := public.record_site_page_view(v_sid, '/pages/admin/brain.html', NULL, NULL);
  RESET ROLE;
  IF v_res <> 'rejected:admin_path' THEN
    RAISE EXCEPTION 'selftest_fail: anon admin path returned %', v_res;
  END IF;

  RAISE EXCEPTION 'brain_traffic_selftest_passed';
END
$selftest$;
