-- ================================================================
-- KK Brain listing diagnosis - health check (SELECT-only)
-- (brain/66-listing-diagnosis-agent phase 3)
-- Read-only: SELECT statements only, so it also runs before the migration
-- is applied (missing table reads false / NULL).
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-listing-diagnosis-check.sql --split
-- Healthy after apply: check_1 table true; check_2 RLS enabled, anon no
-- SELECT, authenticated SELECT only, admin SELECT + service_role ALL
-- policies; check_3 today's rows vs active eBay listings (equal after the
-- first diagnosis run; 0 before); check_4 rows by cause / lever / review.
-- ================================================================

-- check_1: table exists.
SELECT 'check_1_table' AS check_name,
       to_regclass('public.brain_listing_diagnoses') IS NOT NULL AS diagnoses_table;

-- check_2: RLS, policies, grants.
SELECT 'check_2_rls' AS check_name,
       CASE WHEN to_regclass('public.brain_listing_diagnoses') IS NULL THEN NULL
            ELSE (SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass('public.brain_listing_diagnoses')) END AS rls_enabled,
       (SELECT string_agg(policyname || ':' || cmd || ':' || roles::text, ',' ORDER BY policyname)
          FROM pg_policies WHERE schemaname = 'public' AND tablename = 'brain_listing_diagnoses') AS policies,
       CASE WHEN to_regclass('public.brain_listing_diagnoses') IS NULL THEN NULL
            ELSE has_table_privilege('anon', 'public.brain_listing_diagnoses', 'SELECT') END AS anon_select,
       CASE WHEN to_regclass('public.brain_listing_diagnoses') IS NULL THEN NULL
            ELSE has_table_privilege('authenticated', 'public.brain_listing_diagnoses', 'SELECT') END AS auth_select,
       CASE WHEN to_regclass('public.brain_listing_diagnoses') IS NULL THEN NULL
            ELSE has_table_privilege('authenticated', 'public.brain_listing_diagnoses', 'INSERT') END AS auth_insert,
       CASE WHEN to_regclass('public.brain_listing_diagnoses') IS NULL THEN NULL
            ELSE has_table_privilege('service_role', 'public.brain_listing_diagnoses', 'INSERT') END AS service_insert;

-- check_3: today's (Eastern) diagnosis rows vs active eBay listings.
SELECT 'check_3_coverage' AS check_name,
       (now() AT TIME ZONE 'America/New_York')::date AS et_day,
       (SELECT count(DISTINCT ebay_listing_id) FROM public.products
         WHERE ebay_status = 'active' AND ebay_listing_id IS NOT NULL) AS active_listings,
       CASE WHEN to_regclass('public.brain_listing_diagnoses') IS NULL THEN NULL ELSE
         (xpath('/row/n/text()', query_to_xml($q$SELECT count(*) AS n FROM public.brain_listing_diagnoses WHERE diag_date = (now() AT TIME ZONE 'America/New_York')::date$q$, false, true, '')))[1]::text::int
       END AS diagnoses_today;

-- check_4: today's rows by cause / lever / review status.
SELECT 'check_4_mix' AS check_name,
       CASE WHEN to_regclass('public.brain_listing_diagnoses') IS NULL THEN NULL ELSE
         (xpath('/row/n/text()', query_to_xml($q$SELECT COALESCE(string_agg(k, '; ' ORDER BY k), '') AS n FROM (SELECT cause || '/' || COALESCE(lever, '-') || '/' || review_status || '=' || count(*) AS k FROM public.brain_listing_diagnoses WHERE diag_date = (now() AT TIME ZONE 'America/New_York')::date GROUP BY cause, lever, review_status) s$q$, false, true, '')))[1]::text
       END AS by_cause_lever_review;
