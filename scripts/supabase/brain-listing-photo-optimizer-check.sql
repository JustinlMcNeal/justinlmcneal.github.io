-- ================================================================
-- KK Brain listing photo optimizer - health check (SELECT-only)
-- (brain/51-listing-photo-optimizer phase 2)
-- SELECT statements only, so it also runs before the migration is applied
-- (missing objects read false or NULL).
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-listing-photo-optimizer-check.sql --split
-- Healthy (after phase 5): check_1 all true; check_2 anon_any false,
-- auth_write false, rls_on true; check_3 ebay flag true, site and amazon
-- false, sync true, cap 1..5; check_4 coin_rows 0; check_5 cron active.
-- ================================================================

-- check_1: plan 51 objects present.
SELECT 'check_1_objects' AS check_name,
       to_regclass('public.brain_listing_photo_champions') IS NOT NULL               AS champions_table,
       to_regclass('public.brain_listing_photo_trials') IS NOT NULL                  AS trials_table,
       to_regclass('public.brain_listing_photo_trials_forward_fp_uidx') IS NOT NULL  AS forward_fp_unique,
       to_regclass('public.brain_listing_photo_trials_lost_fp_idx') IS NOT NULL      AS lost_fp_index;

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
  FROM (VALUES ('public.brain_listing_photo_champions'), ('public.brain_listing_photo_trials')) t(tbl);

-- check_3: channel flags, cap and kill switch.
SELECT 'check_3_flags' AS check_name,
       s.acts_enabled,
       s.act_type_enabled ->> 'image_optimize_ebay'       AS ebay_flag,
       s.act_type_enabled ->> 'image_optimize_site'       AS site_flag,
       s.act_type_enabled ->> 'image_optimize_amazon'     AS amazon_flag,
       s.act_type_enabled ->> 'image_sync_site_from_ebay' AS site_sync_flag,
       s.daily_caps ->> 'image_auto'                      AS auto_cap
  FROM public.brain_settings s
 WHERE s.id = 1;

-- check_4: guard rails (no frozen coin, DO-NOT-LIST or non-real provenance rows).
-- query_to_xml keeps this runnable before the tables exist.
SELECT 'check_4_guards' AS check_name,
       CASE WHEN to_regclass('public.brain_listing_photo_trials') IS NULL THEN NULL ELSE
         (xpath('/row/n/text()', query_to_xml('SELECT count(*) AS n FROM public.brain_listing_photo_trials t WHERE upper(btrim(t.sku)) IN (''KK-0025'', ''KK-0034'', ''KK-0034B'', ''KK-0054'')', false, true, '')))[1]::text::bigint END AS coin_rows,
       CASE WHEN to_regclass('public.brain_listing_photo_trials') IS NULL THEN NULL ELSE
         (xpath('/row/n/text()', query_to_xml('SELECT count(*) AS n FROM public.brain_listing_photo_trials t JOIN public.products p ON p.id = t.product_id WHERE t.channel = ''ebay'' AND t.kind = ''forward'' AND t.written_at IS NOT NULL AND COALESCE(p.ebay_do_not_list, false)', false, true, '')))[1]::text::bigint END AS do_not_list_writes,
       CASE WHEN to_regclass('public.brain_listing_photo_trials') IS NULL THEN NULL ELSE
         (xpath('/row/n/text()', query_to_xml('SELECT count(*) AS n FROM public.brain_listing_photo_trials t WHERE t.written_at IS NOT NULL AND t.kind = ''forward'' AND t.channel = ''ebay'' AND t.eastern_date = (now() AT TIME ZONE ''America/New_York'')::date', false, true, '')))[1]::text::bigint END AS forward_writes_today;

-- check_5: nightly cron.
SELECT 'check_5_cron' AS check_name, j.jobname, j.schedule, j.active
  FROM cron.job j
 WHERE j.jobname = 'brain-listing-photo-optimize-daily';
