-- ================================================================
-- KK Brain market intel - rolled-back SQL self-test
-- (brain/33-market-intel phase 2; run in gated phase 5 after apply)
--
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-market-intel-selftest.sql --expect-error brain_market_intel_selftest_passed
--
-- One DO block, run as postgres. Nothing persists: the block always ends with
--   RAISE EXCEPTION 'brain_market_intel_selftest_passed'
-- Failures start with   brain_market_intel_selftest_FAILED:
-- No eBay call, no listing write.
--
-- Asserts:
--   1. shape: both tables exist, RLS on, admin-select and service-all policies
--   2. grants: anon cannot SELECT/INSERT either table; authenticated cannot INSERT
--   3. source allowlist: every allowed source inserts; 'apify', 'scrape',
--      'ebay_html' and 'terapeak_html' are rejected on imports and comps
--   4. void needs a reason; negative cents rejected
-- ================================================================

DO $selftest$
DECLARE
  v_imp      uuid;
  v_src      text;
  v_rejected boolean;
BEGIN
  -- 1. Shape
  IF to_regclass('public.brain_market_imports') IS NULL OR to_regclass('public.brain_market_comps') IS NULL THEN
    RAISE EXCEPTION 'brain_market_intel_selftest_FAILED: tables missing';
  END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.brain_market_imports'::regclass)
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.brain_market_comps'::regclass) THEN
    RAISE EXCEPTION 'brain_market_intel_selftest_FAILED: RLS off';
  END IF;
  IF (SELECT count(*) FROM pg_policies WHERE schemaname = 'public'
        AND policyname IN ('brain_market_imports_admin_select', 'brain_market_imports_service_all',
                           'brain_market_comps_admin_select', 'brain_market_comps_service_all')) <> 4 THEN
    RAISE EXCEPTION 'brain_market_intel_selftest_FAILED: policies missing';
  END IF;

  -- 2. Grants
  IF has_table_privilege('anon', 'public.brain_market_imports', 'SELECT')
     OR has_table_privilege('anon', 'public.brain_market_comps', 'SELECT')
     OR has_table_privilege('anon', 'public.brain_market_imports', 'INSERT')
     OR has_table_privilege('anon', 'public.brain_market_comps', 'INSERT')
     OR has_table_privilege('authenticated', 'public.brain_market_imports', 'INSERT')
     OR has_table_privilege('authenticated', 'public.brain_market_comps', 'INSERT') THEN
    RAISE EXCEPTION 'brain_market_intel_selftest_FAILED: anon/authenticated has write or anon has read';
  END IF;

  -- 3. Allowed sources insert
  FOREACH v_src IN ARRAY ARRAY['own_sales', 'own_analytics', 'ebay_api_own', 'seller_hub_export_paste', 'terapeak_export_paste'] LOOP
    INSERT INTO public.brain_market_imports (source, label, is_test)
      VALUES (v_src, 'selftest', true) RETURNING id INTO v_imp;
    INSERT INTO public.brain_market_comps (import_id, source, sku, title, price_cents, sold_qty, is_test)
      VALUES (v_imp, v_src, 'SELFTEST', 'selftest row', 999, 1, true);
  END LOOP;

  -- 3b. Forbidden sources rejected
  FOREACH v_src IN ARRAY ARRAY['apify', 'scrape', 'ebay_html', 'terapeak_html', 'competitor_crawl'] LOOP
    v_rejected := false;
    BEGIN
      INSERT INTO public.brain_market_imports (source, is_test) VALUES (v_src, true);
    EXCEPTION WHEN check_violation THEN v_rejected := true;
    END;
    IF NOT v_rejected THEN
      RAISE EXCEPTION 'brain_market_intel_selftest_FAILED: import source % accepted', v_src;
    END IF;
    v_rejected := false;
    BEGIN
      INSERT INTO public.brain_market_comps (import_id, source, is_test) VALUES (v_imp, v_src, true);
    EXCEPTION WHEN check_violation THEN v_rejected := true;
    END;
    IF NOT v_rejected THEN
      RAISE EXCEPTION 'brain_market_intel_selftest_FAILED: comp source % accepted', v_src;
    END IF;
  END LOOP;

  -- 4. Void needs reason; negative cents rejected
  v_rejected := false;
  BEGIN
    UPDATE public.brain_market_imports SET voided_at = now() WHERE id = v_imp;
  EXCEPTION WHEN check_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_market_intel_selftest_FAILED: void without reason accepted';
  END IF;
  UPDATE public.brain_market_imports SET voided_at = now(), void_reason = 'selftest' WHERE id = v_imp;
  v_rejected := false;
  BEGIN
    INSERT INTO public.brain_market_comps (import_id, source, price_cents, is_test) VALUES (v_imp, 'own_sales', -1, true);
  EXCEPTION WHEN check_violation THEN v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_market_intel_selftest_FAILED: negative price accepted';
  END IF;

  RAISE EXCEPTION 'brain_market_intel_selftest_passed';
END
$selftest$;
