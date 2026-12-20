-- ================================================================
-- KK Brain family listing learning - health check (SELECT-only)
-- (brain/64-family-listing-learning phase 2)
-- Read-only: SELECT statements only, so it also runs before the migration
-- is applied (missing tables read false / NULL).
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-family-listing-learning-check.sql --split
-- Healthy (after gated phase 11): check_1 all four tables true;
-- check_2 map counts (48 rows, 3 teach_only); check_3 RLS enabled, anon no
-- SELECT, authenticated SELECT, admin SELECT + service_role ALL policies;
-- check_4 / check_5 pattern, refusal, transfer counts.
-- ================================================================

-- check_1: tables exist.
SELECT 'check_1_tables' AS check_name,
       to_regclass('public.brain_family_members')   IS NOT NULL AS members_table,
       to_regclass('public.brain_family_patterns')  IS NOT NULL AS patterns_table,
       to_regclass('public.brain_family_refusals')  IS NOT NULL AS refusals_table,
       to_regclass('public.brain_family_transfers') IS NOT NULL AS transfers_table;

-- check_2: family map rows by role (via query_to_xml so a missing table is not an error).
SELECT 'check_2_map' AS check_name,
       CASE WHEN to_regclass('public.brain_family_members') IS NULL THEN NULL ELSE
         (xpath('/row/n/text()', query_to_xml('SELECT count(*) AS n FROM public.brain_family_members', false, true, '')))[1]::text::int
       END AS members,
       CASE WHEN to_regclass('public.brain_family_members') IS NULL THEN NULL ELSE
         (xpath('/row/n/text()', query_to_xml($q$SELECT count(*) AS n FROM public.brain_family_members WHERE role = 'teach_only'$q$, false, true, '')))[1]::text::int
       END AS teach_only,
       CASE WHEN to_regclass('public.brain_family_members') IS NULL THEN NULL ELSE
         (xpath('/row/n/text()', query_to_xml($q$SELECT count(DISTINCT family_key) AS n FROM public.brain_family_members$q$, false, true, '')))[1]::text::int
       END AS families,
       CASE WHEN to_regclass('public.brain_family_members') IS NULL THEN NULL ELSE
         (xpath('/row/n/text()', query_to_xml($q$SELECT count(*) AS n FROM public.brain_family_members WHERE is_variation_group$q$, false, true, '')))[1]::text::int
       END AS variation_groups;

-- check_3: RLS and grants per table.
SELECT 'check_3_rls' AS check_name, t.tbl,
       CASE WHEN to_regclass('public.' || t.tbl) IS NULL THEN NULL
            ELSE (SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass('public.' || t.tbl)) END AS rls_enabled,
       (SELECT string_agg(policyname || ':' || cmd || ':' || roles::text, ',' ORDER BY policyname)
          FROM pg_policies WHERE schemaname = 'public' AND tablename = t.tbl) AS policies,
       CASE WHEN to_regclass('public.' || t.tbl) IS NULL THEN NULL
            ELSE has_table_privilege('anon', 'public.' || t.tbl, 'SELECT') END AS anon_select,
       CASE WHEN to_regclass('public.' || t.tbl) IS NULL THEN NULL
            ELSE has_table_privilege('authenticated', 'public.' || t.tbl, 'SELECT') END AS auth_select,
       CASE WHEN to_regclass('public.' || t.tbl) IS NULL THEN NULL
            ELSE has_table_privilege('authenticated', 'public.' || t.tbl, 'INSERT') END AS auth_insert,
       CASE WHEN to_regclass('public.' || t.tbl) IS NULL THEN NULL
            ELSE has_table_privilege('service_role', 'public.' || t.tbl, 'INSERT') END AS service_insert
  FROM unnest(ARRAY['brain_family_members', 'brain_family_patterns', 'brain_family_refusals', 'brain_family_transfers']) AS t(tbl)
 ORDER BY t.tbl;

-- check_4: pattern memory by lever, strength, status.
SELECT 'check_4_patterns' AS check_name,
       CASE WHEN to_regclass('public.brain_family_patterns') IS NULL THEN NULL ELSE
         (xpath('/row/n/text()', query_to_xml('SELECT count(*) AS n FROM public.brain_family_patterns', false, true, '')))[1]::text::text
       END AS patterns,
       CASE WHEN to_regclass('public.brain_family_patterns') IS NULL THEN NULL ELSE
         (xpath('/row/n/text()', query_to_xml($q$SELECT COALESCE(string_agg(k, '; ' ORDER BY k), '') AS n FROM (SELECT family_key || '/' || lever || '/' || strength || '/' || status || '=' || count(*) AS k FROM public.brain_family_patterns GROUP BY family_key, lever, strength, status) s$q$, false, true, '')))[1]::text
       END AS by_family_lever_strength_status;

-- check_5: refusals and transfers.
SELECT 'check_5_refusals_transfers' AS check_name,
       CASE WHEN to_regclass('public.brain_family_refusals') IS NULL THEN NULL ELSE
         (xpath('/row/n/text()', query_to_xml($q$SELECT count(*) AS n FROM public.brain_family_refusals WHERE active$q$, false, true, '')))[1]::text::int
       END AS active_refusals,
       CASE WHEN to_regclass('public.brain_family_transfers') IS NULL THEN NULL ELSE
         (xpath('/row/n/text()', query_to_xml($q$SELECT count(*) AS n FROM public.brain_family_transfers WHERE status = 'active'$q$, false, true, '')))[1]::text::int
       END AS active_transfers,
       CASE WHEN to_regclass('public.brain_family_transfers') IS NULL THEN NULL ELSE
         (xpath('/row/n/text()', query_to_xml($q$SELECT count(*) AS n FROM public.brain_family_transfers WHERE receiver_sku IN ('KK-0067', 'KK-0069', 'KK-0067-0069B')$q$, false, true, '')))[1]::text::int
       END AS frozen_receivers_must_be_0;
