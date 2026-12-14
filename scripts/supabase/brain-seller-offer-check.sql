-- ================================================================
-- KK Brain seller-initiated offers - health check (SELECT-only)
-- (brain/42-seller-initiated-offers phase 2)
-- Read-only: SELECT statements only (no writes, no DDL), so it also runs
-- before the migration is applied (missing objects read false or NULL).
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-seller-offer-check.sql --split
-- Healthy (after phase 5): check_1 all true; check_2 anon_any false,
-- auth_write false, rls_on true; check_3 ebay_seller_offer true,
-- seller_offer_auto true, cap 5..10; check_4 sent today at or under cap;
-- check_5 no listing with 2+ sends inside 4 days; check_6 cron active.
-- ================================================================

-- check_1: objects present.
SELECT 'check_1_objects' AS check_name,
       to_regclass('public.brain_seller_offer_log') IS NOT NULL                AS log_table,
       to_regclass('public.brain_seller_offer_log_live_key_uidx') IS NOT NULL  AS live_key_unique,
       to_regclass('public.brain_seller_offer_log_listing_idx') IS NOT NULL    AS listing_index,
       to_regclass('public.brain_seller_offer_log_judge_idx') IS NOT NULL      AS judge_index;

-- check_2: grants and RLS.
SELECT 'check_2_grants' AS check_name,
       CASE WHEN to_regclass('public.brain_seller_offer_log') IS NULL THEN NULL
            ELSE has_table_privilege('anon', 'public.brain_seller_offer_log', 'SELECT')
              OR has_table_privilege('anon', 'public.brain_seller_offer_log', 'INSERT')
              OR has_table_privilege('anon', 'public.brain_seller_offer_log', 'UPDATE')
              OR has_table_privilege('anon', 'public.brain_seller_offer_log', 'DELETE') END AS anon_any,
       CASE WHEN to_regclass('public.brain_seller_offer_log') IS NULL THEN NULL
            ELSE has_table_privilege('authenticated', 'public.brain_seller_offer_log', 'INSERT')
              OR has_table_privilege('authenticated', 'public.brain_seller_offer_log', 'UPDATE')
              OR has_table_privilege('authenticated', 'public.brain_seller_offer_log', 'DELETE') END AS auth_write,
       (SELECT c.relrowsecurity FROM pg_class c WHERE c.oid = to_regclass('public.brain_seller_offer_log')) AS rls_on,
       (SELECT count(*) FROM pg_policies pp WHERE pp.schemaname = 'public' AND pp.tablename = 'brain_seller_offer_log') AS policies;

-- check_3: flags and cap.
SELECT 'check_3_flags' AS check_name,
       s.acts_enabled,
       s.act_type_enabled->'ebay_seller_offer' AS ebay_seller_offer,
       s.act_type_enabled->'seller_offer_auto' AS seller_offer_auto,
       s.daily_caps->'ebay_seller_offer'       AS daily_cap
  FROM public.brain_settings s WHERE s.id = 1;

-- check_4: sends per Eastern day (last 7; XML so it runs before apply).
SELECT 'check_4_sends' AS check_name,
       CASE WHEN to_regclass('public.brain_seller_offer_log') IS NULL THEN NULL
            ELSE query_to_xml($q$SELECT eastern_date, status, count(*) AS n FROM public.brain_seller_offer_log
                                WHERE eastern_date >= current_date - 7 AND NOT is_test GROUP BY 1, 2 ORDER BY 1, 2$q$, false, false, '')::text
       END AS rows_xml;

-- check_5: listings with 2+ sends inside 4 days (should be none).
SELECT 'check_5_frequency' AS check_name,
       CASE WHEN to_regclass('public.brain_seller_offer_log') IS NULL THEN NULL
            ELSE query_to_xml($q$SELECT a.listing_id, count(*) AS n FROM public.brain_seller_offer_log a
                                WHERE a.status = 'sent' AND NOT a.is_test AND a.sent_at > now() - interval '4 days'
                                GROUP BY 1 HAVING count(*) > 1$q$, false, false, '')::text
       END AS rows_xml;

-- check_6: cron.
SELECT 'check_6_cron' AS check_name, j.jobid, j.jobname, j.schedule, j.active
  FROM cron.job j WHERE j.jobname = 'brain-seller-offer-tick';
