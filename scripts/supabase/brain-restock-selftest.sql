-- ================================================================
-- KK Brain restock and parcel - rolled-back SQL self-test
-- (brain/13-restock-parcel phase 4)
-- Run AFTER supabase/migrations/20261225_brain_restock_cover.sql is applied
-- (gated phase 10, Smojo under the standing go). Runs as the postgres
-- role (service role equivalent) through:
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-restock-selftest.sql --expect-error brain_restock_selftest_passed
--
-- One DO block. Nothing persists: the block always ends with
--   RAISE EXCEPTION 'brain_restock_selftest_passed'
-- so the expected, passing output is an ERROR whose message is exactly
--     brain_restock_selftest_passed
-- Failures start with   brain_restock_selftest_FAILED:
--
-- Asserts:
--   1. brain_restock_cover(integer) exists, SECURITY INVOKER, default 45,
--      returns exactly the locked column shape (names + types, in order)
--   2. brain_restock_cash_cap() exists, SECURITY INVOKER, returns
--      (profit_30d_cents bigint, soft_cap_usd numeric); its body filters
--      v_order_summary_plus by order_date over a 30-day interval
--   3. cash_cap returns exactly one row; soft_cap_usd is non-null, in
--      [0, 500], and equals round(min(500, max(0, profit/100*0.5)), 2)
--   4. live cover rows obey the contract: suggested_qty >= 0, sellable >= 0,
--      days_of_cover < 45, no ebay_do_not_list leakage, no product whose
--      only active variants are live virtual parents
--   5. grants: anon / PUBLIC cannot EXECUTE either fn; authenticated and
--      service_role can; anon runtime call is denied
--   6. old helper parcel_planner_restock_suggestions still exists
--   7. if brain_push_prefs exists, theme 'restock' is seeded
-- ================================================================

DO $selftest$
DECLARE
  v_count     integer;
  v_rejected  boolean;
  v_secdef    boolean;
  v_src       text;
  v_args      text;
  v_cols      text;
  v_want_cols text;
  v_profit    bigint;
  v_cap       numeric;
  v_role      text;
BEGIN
  -- ---------------------------------------------------------------
  -- 1. Cover function shape
  -- ---------------------------------------------------------------
  IF to_regprocedure('public.brain_restock_cover(integer)') IS NULL THEN
    RAISE EXCEPTION 'brain_restock_selftest_FAILED: public.brain_restock_cover(integer) missing';
  END IF;

  SELECT p.prosecdef, pg_get_function_arguments(p.oid)
    INTO v_secdef, v_args
    FROM pg_proc p
   WHERE p.oid = to_regprocedure('public.brain_restock_cover(integer)');
  IF v_secdef THEN
    RAISE EXCEPTION 'brain_restock_selftest_FAILED: brain_restock_cover is SECURITY DEFINER, want INVOKER';
  END IF;
  IF v_args NOT ILIKE '%p_cover_days integer DEFAULT 45%' THEN
    RAISE EXCEPTION 'brain_restock_selftest_FAILED: brain_restock_cover args %, want p_cover_days integer DEFAULT 45', v_args;
  END IF;

  SELECT string_agg(a.name || ':' || format_type(a.typ, NULL), ',' ORDER BY a.ord)
    INTO v_cols
    FROM pg_proc p,
         unnest(p.proargnames, p.proallargtypes, p.proargmodes) WITH ORDINALITY AS a(name, typ, mode, ord)
   WHERE p.oid = to_regprocedure('public.brain_restock_cover(integer)')
     AND a.mode = 't';
  v_want_cols := 'product_id:uuid,code:text,name:text,sellable:integer,units_30d:integer,units_90d:integer,'
              || 'days_of_cover:numeric,suggested_qty:integer,unit_weight_g:numeric,'
              || 'last_unit_price_cny:numeric,sell_price_usd:numeric';
  IF v_cols IS DISTINCT FROM v_want_cols THEN
    RAISE EXCEPTION 'brain_restock_selftest_FAILED: brain_restock_cover columns % , want %', v_cols, v_want_cols;
  END IF;

  -- ---------------------------------------------------------------
  -- 2. Cash-cap function shape + date filter shape
  -- ---------------------------------------------------------------
  IF to_regprocedure('public.brain_restock_cash_cap()') IS NULL THEN
    RAISE EXCEPTION 'brain_restock_selftest_FAILED: public.brain_restock_cash_cap() missing';
  END IF;

  SELECT p.prosecdef, p.prosrc
    INTO v_secdef, v_src
    FROM pg_proc p
   WHERE p.oid = to_regprocedure('public.brain_restock_cash_cap()');
  IF v_secdef THEN
    RAISE EXCEPTION 'brain_restock_selftest_FAILED: brain_restock_cash_cap is SECURITY DEFINER, want INVOKER';
  END IF;

  SELECT string_agg(a.name || ':' || format_type(a.typ, NULL), ',' ORDER BY a.ord)
    INTO v_cols
    FROM pg_proc p,
         unnest(p.proargnames, p.proallargtypes, p.proargmodes) WITH ORDINALITY AS a(name, typ, mode, ord)
   WHERE p.oid = to_regprocedure('public.brain_restock_cash_cap()')
     AND a.mode = 't';
  IF v_cols IS DISTINCT FROM 'profit_30d_cents:bigint,soft_cap_usd:numeric' THEN
    RAISE EXCEPTION 'brain_restock_selftest_FAILED: brain_restock_cash_cap columns %, want profit_30d_cents:bigint,soft_cap_usd:numeric', v_cols;
  END IF;

  -- PROFIT-SOT: profit must be date-filtered, never "latest N rows".
  IF v_src NOT ILIKE '%v_order_summary_plus%' THEN
    RAISE EXCEPTION 'brain_restock_selftest_FAILED: cash_cap does not read v_order_summary_plus';
  END IF;
  IF v_src NOT ILIKE '%order_date%' OR v_src NOT ILIKE '%interval ''30 days''%' THEN
    RAISE EXCEPTION 'brain_restock_selftest_FAILED: cash_cap missing order_date >= now() - interval ''30 days'' filter';
  END IF;
  IF v_src ~* '\mlimit\M' THEN
    RAISE EXCEPTION 'brain_restock_selftest_FAILED: cash_cap uses LIMIT (profit must be date-filtered, not row-capped)';
  END IF;

  -- ---------------------------------------------------------------
  -- 3. Cash-cap output: one row, non-null soft cap, formula holds
  -- ---------------------------------------------------------------
  SELECT count(*) INTO v_count FROM public.brain_restock_cash_cap();
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'brain_restock_selftest_FAILED: brain_restock_cash_cap returned % rows, want 1', v_count;
  END IF;

  SELECT c.profit_30d_cents, c.soft_cap_usd INTO v_profit, v_cap
    FROM public.brain_restock_cash_cap() c;
  IF v_profit IS NULL THEN
    RAISE EXCEPTION 'brain_restock_selftest_FAILED: profit_30d_cents is NULL (want 0 when no orders)';
  END IF;
  IF v_cap IS NULL THEN
    RAISE EXCEPTION 'brain_restock_selftest_FAILED: soft_cap_usd is NULL';
  END IF;
  IF v_cap < 0 OR v_cap > 500 THEN
    RAISE EXCEPTION 'brain_restock_selftest_FAILED: soft_cap_usd % outside [0, 500]', v_cap;
  END IF;
  IF v_cap <> round(LEAST(500, GREATEST(0, v_profit / 100.0 * 0.5)), 2) THEN
    RAISE EXCEPTION 'brain_restock_selftest_FAILED: soft_cap_usd % does not match min(500, max(0, % cents/100*0.5))', v_cap, v_profit;
  END IF;

  -- ---------------------------------------------------------------
  -- 4. Cover rows obey the contract (read-only over live data)
  -- ---------------------------------------------------------------
  SELECT count(*) INTO v_count
    FROM public.brain_restock_cover(45) c
   WHERE c.suggested_qty IS NULL OR c.suggested_qty < 0
      OR c.sellable IS NULL OR c.sellable < 0
      OR c.days_of_cover IS NULL OR c.days_of_cover >= 45;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'brain_restock_selftest_FAILED: % cover rows break suggested_qty>=0 / sellable>=0 / days_of_cover<45', v_count;
  END IF;

  SELECT count(*) INTO v_count
    FROM public.brain_restock_cover(45) c
    JOIN public.products p ON p.id = c.product_id
   WHERE p.ebay_do_not_list IS DISTINCT FROM false;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'brain_restock_selftest_FAILED: % ebay_do_not_list (or NULL) products leaked into cover', v_count;
  END IF;

  SELECT count(*) INTO v_count
    FROM public.brain_restock_cover(45) c
   WHERE NOT EXISTS (
     SELECT 1 FROM public.product_variants v
      WHERE v.product_id = c.product_id
        AND v.is_active
        AND NOT EXISTS (
          SELECT 1 FROM public.inventory_bundle_rules r
           WHERE r.rule_type = 'virtual_bundle'
             AND r.is_active = true
             AND r.bundle_variant_id = v.id
        )
   );
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'brain_restock_selftest_FAILED: % live virtual-parent-only products leaked into cover', v_count;
  END IF;

  -- Smaller cover window must never return more rows than the default.
  IF (SELECT count(*) FROM public.brain_restock_cover(7))
     > (SELECT count(*) FROM public.brain_restock_cover(45)) THEN
    RAISE EXCEPTION 'brain_restock_selftest_FAILED: cover(7) returned more rows than cover(45)';
  END IF;

  -- ---------------------------------------------------------------
  -- 5. Grants: anon / PUBLIC denied, authenticated + service_role allowed
  -- ---------------------------------------------------------------
  FOREACH v_role IN ARRAY ARRAY['anon'] LOOP
    IF has_function_privilege(v_role, 'public.brain_restock_cover(integer)', 'EXECUTE') THEN
      RAISE EXCEPTION 'brain_restock_selftest_FAILED: % can EXECUTE brain_restock_cover', v_role;
    END IF;
    IF has_function_privilege(v_role, 'public.brain_restock_cash_cap()', 'EXECUTE') THEN
      RAISE EXCEPTION 'brain_restock_selftest_FAILED: % can EXECUTE brain_restock_cash_cap', v_role;
    END IF;
  END LOOP;

  SELECT count(*) INTO v_count
    FROM pg_proc p, aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) acl
   WHERE p.oid IN (to_regprocedure('public.brain_restock_cover(integer)'),
                   to_regprocedure('public.brain_restock_cash_cap()'))
     AND acl.grantee = 0  -- PUBLIC
     AND acl.privilege_type = 'EXECUTE';
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'brain_restock_selftest_FAILED: PUBLIC still has EXECUTE on % restock fn(s)', v_count;
  END IF;

  FOREACH v_role IN ARRAY ARRAY['authenticated', 'service_role'] LOOP
    IF NOT has_function_privilege(v_role, 'public.brain_restock_cover(integer)', 'EXECUTE') THEN
      RAISE EXCEPTION 'brain_restock_selftest_FAILED: % lacks EXECUTE on brain_restock_cover', v_role;
    END IF;
    IF NOT has_function_privilege(v_role, 'public.brain_restock_cash_cap()', 'EXECUTE') THEN
      RAISE EXCEPTION 'brain_restock_selftest_FAILED: % lacks EXECUTE on brain_restock_cash_cap', v_role;
    END IF;
  END LOOP;

  -- Anon denial at runtime too (not just the catalog).
  v_rejected := false;
  BEGIN
    EXECUTE 'SET LOCAL ROLE anon';
    PERFORM 1 FROM public.brain_restock_cash_cap();
    EXECUTE 'RESET ROLE';
  EXCEPTION WHEN insufficient_privilege THEN
    v_rejected := true;
  END;
  EXECUTE 'RESET ROLE';
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_restock_selftest_FAILED: anon call to brain_restock_cash_cap was not denied';
  END IF;

  v_rejected := false;
  BEGIN
    EXECUTE 'SET LOCAL ROLE anon';
    PERFORM 1 FROM public.brain_restock_cover(45);
    EXECUTE 'RESET ROLE';
  EXCEPTION WHEN insufficient_privilege THEN
    v_rejected := true;
  END;
  EXECUTE 'RESET ROLE';
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'brain_restock_selftest_FAILED: anon call to brain_restock_cover was not denied';
  END IF;

  -- ---------------------------------------------------------------
  -- 6. Old helper left in place
  -- ---------------------------------------------------------------
  SELECT count(*) INTO v_count
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'parcel_planner_restock_suggestions';
  IF v_count = 0 THEN
    RAISE EXCEPTION 'brain_restock_selftest_FAILED: parcel_planner_restock_suggestions missing (plan 13 must leave it)';
  END IF;

  -- ---------------------------------------------------------------
  -- 7. Optional Plan 11 prefs seed
  -- ---------------------------------------------------------------
  IF to_regclass('public.brain_push_prefs') IS NOT NULL THEN
    EXECUTE 'SELECT count(*) FROM public.brain_push_prefs WHERE theme = ''restock''' INTO v_count;
    IF v_count <> 1 THEN
      RAISE EXCEPTION 'brain_restock_selftest_FAILED: brain_push_prefs exists but theme restock not seeded (found % rows)', v_count;
    END IF;
  END IF;

  -- ---------------------------------------------------------------
  -- All asserts passed: roll everything back.
  -- ---------------------------------------------------------------
  RAISE EXCEPTION 'brain_restock_selftest_passed';
END
$selftest$;
