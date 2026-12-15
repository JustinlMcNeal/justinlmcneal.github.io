-- ================================================================
-- KK Brain market intel - health check (SELECT-only)
-- (brain/33-market-intel phase 2)
-- Read-only: SELECT statements only, so it also runs before the migration is
-- applied (missing objects read false / 0).
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-market-intel-check.sql --split
-- Healthy (after phase 5): check_1 all true; check_2 bad_grants = 0, policies = 4.
-- ================================================================

-- check_1: plan 33 objects present and RLS on.
SELECT 'check_1_objects' AS check_name,
       to_regclass('public.brain_market_imports') IS NOT NULL AS imports_table,
       to_regclass('public.brain_market_comps')   IS NOT NULL AS comps_table,
       COALESCE((SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass('public.brain_market_imports')), false) AS imports_rls,
       COALESCE((SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass('public.brain_market_comps')), false)   AS comps_rls;

-- check_2: grants and policies (anon denied, admin read, service write).
SELECT 'check_2_access' AS check_name,
       (SELECT count(*) FROM information_schema.role_table_grants
         WHERE table_schema = 'public' AND table_name IN ('brain_market_imports', 'brain_market_comps')
           AND (grantee = 'anon' OR (grantee = 'authenticated' AND privilege_type <> 'SELECT'))) AS bad_grants,
       (SELECT count(*) FROM pg_policies WHERE schemaname = 'public'
         AND tablename IN ('brain_market_imports', 'brain_market_comps')) AS policies;

-- check_3: row counts by source (live vs test vs voided).
SELECT 'check_3_rows' AS check_name, c.source,
       count(*) FILTER (WHERE NOT c.is_test AND c.voided_at IS NULL) AS live_rows,
       count(*) FILTER (WHERE c.is_test) AS test_rows,
       count(*) FILTER (WHERE c.voided_at IS NOT NULL) AS voided_rows
  FROM public.brain_market_comps c
 WHERE to_regclass('public.brain_market_comps') IS NOT NULL
 GROUP BY c.source;
