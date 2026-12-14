-- ================================================================
-- KK Brain title and listing text optimizer - health check (SELECT-only)
-- (brain/49-listing-text-optimizer phase 2)
-- Read-only: SELECT statements only (no writes, no DDL), so it also runs
-- before the migration is applied (missing objects read false or NULL).
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-listing-text-optimizer-check.sql --split
-- Healthy (after phase 7): check_1 all true; check_2 anon_any false, auth_write
-- false, rls_on true; check_3 flag true and cap 1..5; check_5 forward_14d per
-- product never above 1; check_6 cron active.
-- ================================================================

-- check_1: plan 49 objects present.
SELECT 'check_1_objects' AS check_name,
       to_regclass('public.brain_listing_text_champions') IS NOT NULL            AS champions_table,
       to_regclass('public.brain_listing_text_trials') IS NOT NULL               AS trials_table,
       to_regclass('public.brain_listing_text_trials_forward_fp_uidx') IS NOT NULL AS forward_fp_unique,
       to_regclass('public.brain_listing_text_trials_churn_idx') IS NOT NULL     AS churn_index,
       to_regclass('public.brain_listing_text_trials_lost_fp_idx') IS NOT NULL   AS lost_fp_index;

-- check_2: grants and RLS.
SELECT 'check_2_grants' AS check_name, t.tbl,
       CASE WHEN to_regclass(t.tbl) IS NULL THEN NULL
            ELSE has_table_privilege('anon', t.tbl, 'SELECT') OR has_table_privilege('anon', t.tbl, 'INSERT')
                 OR has_table_privilege('anon', t.tbl, 'UPDATE') OR has_table_privilege('anon', t.tbl, 'DELETE')
       END AS anon_any,
       CASE WHEN to_regclass(t.tbl) IS NULL THEN NULL
            ELSE has_table_privilege('authenticated', t.tbl, 'INSERT') OR has_table_privilege('authenticated', t.tbl, 'UPDATE')
                 OR has_table_privilege('authenticated', t.tbl, 'DELETE')
       END AS auth_write,
       (SELECT c.relrowsecurity FROM pg_class c WHERE c.oid = to_regclass(t.tbl)) AS rls_on,
       (SELECT count(*) FROM pg_policies pp
         WHERE pp.schemaname = 'public' AND pp.tablename = split_part(t.tbl, '.', 2)) AS policies
  FROM (VALUES ('public.brain_listing_text_champions'), ('public.brain_listing_text_trials')) t(tbl);

-- check_3: flag, cap and kill switches.
SELECT 'check_3_flags' AS check_name,
       s.acts_enabled,
       s.act_type_enabled ->> 'ebay_listing_text_auto' AS auto_flag,
       s.daily_caps ->> 'ebay_listing_text_auto'       AS auto_cap,
       s.act_type_enabled ->> 'ebay_listing_text'      AS manual_flag,
       s.daily_caps ->> 'ebay_listing_text'            AS manual_cap
  FROM public.brain_settings s
 WHERE s.id = 1;

-- check_4: trials by status today and all time.
SELECT 'check_4_trials' AS check_name,
       CASE WHEN to_regclass('public.brain_listing_text_trials') IS NULL THEN NULL
            ELSE query_to_xml(
              'SELECT status, kind, count(*) AS n,
                      count(*) FILTER (WHERE eastern_date = (now() AT TIME ZONE ''America/New_York'')::date) AS today
                 FROM public.brain_listing_text_trials GROUP BY status, kind ORDER BY status, kind',
              false, true, '')::text
       END AS trials_xml;

-- check_5: churn (forward writes per product in the last 14 days; want <= 1).
SELECT 'check_5_churn' AS check_name,
       CASE WHEN to_regclass('public.brain_listing_text_trials') IS NULL THEN NULL
            ELSE query_to_xml(
              'SELECT sku, count(*) AS forward_14d
                 FROM public.brain_listing_text_trials
                WHERE kind = ''forward'' AND written_at >= now() - interval ''14 days''
                GROUP BY sku HAVING count(*) > 1 ORDER BY 2 DESC',
              false, true, '')::text
       END AS over_churn_xml;

-- check_6: champions due a challenge, and the nightly cron (phase 7).
SELECT 'check_6_champions_cron' AS check_name,
       CASE WHEN to_regclass('public.brain_listing_text_champions') IS NULL THEN NULL
            ELSE (xpath('/row/c/text()', query_to_xml(
                   'SELECT count(*) AS c FROM public.brain_listing_text_champions WHERE next_challenge_at <= now()',
                   false, true, '')))[1]::text::integer
       END AS champions_due,
       CASE WHEN to_regclass('cron.job') IS NULL THEN NULL
            ELSE query_to_xml(
              'SELECT jobid, schedule, active FROM cron.job WHERE jobname = ''brain-listing-text-optimize-daily''',
              false, true, '')::text
       END AS cron_xml;
