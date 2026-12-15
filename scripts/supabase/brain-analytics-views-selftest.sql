-- KK Brain analytics views selftest (brain/26-analytics-views phase 2). Run AFTER the migration is applied (phase 5):
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-analytics-views-selftest.sql --expect-error brain_analytics_views_selftest_passed
-- Read-only asserts inside a transaction that always rolls back via the final RAISE.
BEGIN;
DO $$
DECLARE
  v text;
  n integer;
  views text[] := ARRAY['v_brain_sku_velocity','v_brain_sku_profit_unit','v_brain_listing_health','v_brain_sku_cover','v_brain_sku_ads'];
BEGIN
  FOREACH v IN ARRAY views LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace ns ON ns.oid = c.relnamespace
                   WHERE ns.nspname = 'public' AND c.relname = v AND c.relkind = 'v') THEN
      RAISE EXCEPTION 'missing view %', v;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace ns ON ns.oid = c.relnamespace
                   WHERE ns.nspname = 'public' AND c.relname = v
                     AND 'security_invoker=true' = ANY (COALESCE(c.reloptions, '{}'))) THEN
      RAISE EXCEPTION '% is not security_invoker', v;
    END IF;
    IF has_table_privilege('anon', 'public.' || v, 'SELECT') THEN
      RAISE EXCEPTION 'anon can select %', v;
    END IF;
    IF has_table_privilege('authenticated', 'public.' || v, 'INSERT')
       OR has_table_privilege('authenticated', 'public.' || v, 'UPDATE')
       OR has_table_privilege('authenticated', 'public.' || v, 'DELETE') THEN
      RAISE EXCEPTION 'authenticated has write grant on %', v;
    END IF;
    IF NOT has_table_privilege('authenticated', 'public.' || v, 'SELECT') THEN
      RAISE EXCEPTION 'authenticated cannot select %', v;
    END IF;
    EXECUTE format('SELECT count(*) FROM public.%I', v) INTO n;  -- view must execute
  END LOOP;

  -- DO-NOT-LIST: marketplace-facing views never return flagged or unknown rows
  SELECT count(*) INTO n FROM public.v_brain_listing_health h JOIN public.products p ON p.id = h.product_id
  WHERE p.ebay_do_not_list IS DISTINCT FROM false;
  IF n > 0 THEN RAISE EXCEPTION 'v_brain_listing_health has % do-not-list rows', n; END IF;
  SELECT count(*) INTO n FROM public.v_brain_sku_ads a JOIN public.products p ON p.id = a.product_id
  WHERE p.ebay_do_not_list IS DISTINCT FROM false;
  IF n > 0 THEN RAISE EXCEPTION 'v_brain_sku_ads has % do-not-list rows', n; END IF;

  -- Settled-only profit, no negative units
  SELECT count(*) INTO n FROM public.v_brain_sku_profit_unit WHERE settled_units <= 0 OR settled_orders <= 0;
  IF n > 0 THEN RAISE EXCEPTION 'profit_unit has % empty rows', n; END IF;
  SELECT count(*) INTO n FROM public.v_brain_sku_cover WHERE days_of_cover < 0 AND available >= 0;
  IF n > 0 THEN RAISE EXCEPTION 'cover has % negative rows', n; END IF;

  -- Flag present and boolean
  IF NOT EXISTS (SELECT 1 FROM public.brain_settings WHERE jsonb_typeof(act_type_enabled -> 'analytics_views') = 'boolean') THEN
    RAISE EXCEPTION 'analytics_views flag missing or not boolean';
  END IF;

  RAISE EXCEPTION 'brain_analytics_views_selftest_passed';
END $$;
ROLLBACK;
