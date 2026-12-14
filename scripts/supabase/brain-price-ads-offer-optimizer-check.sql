-- ================================================================
-- KK Brain price, ads, and Best Offer optimizer - health check (SELECT-only)
-- (brain/54-price-ads-offer-optimizer phase 2)
-- Read-only: SELECT statements only (no writes, no DDL), so it also runs
-- before the migration is applied (missing objects read false or NULL).
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-price-ads-offer-optimizer-check.sql --split
-- Healthy (after phase 7): check_1 all true; check_2 anon_any false,
-- auth_write false, rls_on true; check_3 four eBay/site flags true, amazon
-- false, caps in range; check_4 baseline recorded and current exposure at or
-- under the cap; check_6 no lever with more than 1 forward write per product
-- in 14 days; check_7 cron active.
-- ================================================================

-- check_1: plan 54 objects present.
SELECT 'check_1_objects' AS check_name,
       to_regclass('public.brain_price_offer_champions') IS NOT NULL               AS champions_table,
       to_regclass('public.brain_price_offer_trials') IS NOT NULL                  AS trials_table,
       to_regclass('public.brain_price_offer_config') IS NOT NULL                  AS config_table,
       to_regclass('public.brain_price_offer_trials_forward_fp_uidx') IS NOT NULL  AS forward_fp_unique,
       to_regclass('public.brain_price_offer_trials_churn_idx') IS NOT NULL        AS churn_index,
       to_regclass('public.brain_price_offer_trials_lost_fp_idx') IS NOT NULL      AS lost_fp_index;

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
  FROM (VALUES ('public.brain_price_offer_champions'), ('public.brain_price_offer_trials'),
               ('public.brain_price_offer_config')) t(tbl);

-- check_3: flags, caps and kill switches.
SELECT 'check_3_flags' AS check_name,
       s.acts_enabled,
       s.away_mode,
       s.act_type_enabled ->> 'ebay_price_optimize_auto'      AS ebay_price_flag,
       s.act_type_enabled ->> 'ebay_ads_optimize_auto'        AS ebay_ads_flag,
       s.act_type_enabled ->> 'ebay_best_offer_optimize_auto' AS ebay_best_offer_flag,
       s.act_type_enabled ->> 'site_price_optimize_auto'      AS site_price_flag,
       s.act_type_enabled ->> 'amazon_price_optimize_auto'    AS amazon_price_flag,
       s.daily_caps ->> 'ebay_price_optimize_auto'            AS ebay_price_cap,
       s.daily_caps ->> 'ebay_ads_optimize_auto'              AS ebay_ads_cap,
       s.daily_caps ->> 'ebay_best_offer_optimize_auto'       AS ebay_best_offer_cap,
       s.daily_caps ->> 'site_price_optimize_auto'            AS site_price_cap,
       s.daily_caps ->> 'price_offer_optimize_nightly'        AS nightly_cap,
       s.act_type_enabled ->> 'ebay_price_act'                AS manual_price_flag
  FROM public.brain_settings s
 WHERE s.id = 1;

-- check_4: ad exposure (baseline, cap, current sum over advertised active eBay listings).
SELECT 'check_4_ad_exposure' AS check_name,
       CASE WHEN to_regclass('public.brain_price_offer_config') IS NULL THEN NULL
            ELSE query_to_xml(
              'SELECT ad_exposure_baseline_pct, ad_exposure_headroom_pct, max_ad_rate_pct,
                      round(ad_exposure_baseline_pct * (1 + ad_exposure_headroom_pct / 100), 2) AS exposure_cap_pct,
                      baseline_recorded_at, protected_campaign_ids, protected_promotion_ids
                 FROM public.brain_price_offer_config WHERE id = 1',
              false, true, '')::text
       END AS config_xml,
       (SELECT round(sum(p.ebay_ad_rate_pct)::numeric, 2) FROM public.products p
         WHERE COALESCE(p.ebay_ad_rate_pct, 0) > 0 AND (p.ebay_listing_id IS NOT NULL OR p.ebay_offer_id IS NOT NULL)
           AND COALESCE(p.is_active, true)) AS current_exposure_pct,
       (SELECT count(*) FROM public.products p
         WHERE COALESCE(p.ebay_ad_rate_pct, 0) > 10 AND (p.ebay_listing_id IS NOT NULL OR p.ebay_offer_id IS NOT NULL)
           AND COALESCE(p.is_active, true)) AS listings_above_10pct;

-- check_5: trials by lever and status, today and all time.
SELECT 'check_5_trials' AS check_name,
       CASE WHEN to_regclass('public.brain_price_offer_trials') IS NULL THEN NULL
            ELSE query_to_xml(
              'SELECT lever, status, kind, count(*) AS n,
                      count(*) FILTER (WHERE eastern_date = (now() AT TIME ZONE ''America/New_York'')::date) AS today
                 FROM public.brain_price_offer_trials GROUP BY lever, status, kind ORDER BY lever, status, kind',
              false, true, '')::text
       END AS trials_xml;

-- check_6: churn (non-test forward writes per product and lever in 14 days; want <= 1).
SELECT 'check_6_churn' AS check_name,
       CASE WHEN to_regclass('public.brain_price_offer_trials') IS NULL THEN NULL
            ELSE query_to_xml(
              'SELECT sku, lever, count(*) AS forward_14d
                 FROM public.brain_price_offer_trials
                WHERE kind = ''forward'' AND NOT is_test AND written_at >= now() - interval ''14 days''
                GROUP BY sku, lever HAVING count(*) > 1 ORDER BY 3 DESC',
              false, true, '')::text
       END AS over_churn_xml;

-- check_7: champions due a challenge, open live trials, and the nightly cron (phase 7).
SELECT 'check_7_champions_cron' AS check_name,
       CASE WHEN to_regclass('public.brain_price_offer_champions') IS NULL THEN NULL
            ELSE (xpath('/row/c/text()', query_to_xml(
                   'SELECT count(*) AS c FROM public.brain_price_offer_champions WHERE next_challenge_at <= now()',
                   false, true, '')))[1]::text::integer
       END AS champions_due,
       CASE WHEN to_regclass('public.brain_price_offer_trials') IS NULL THEN NULL
            ELSE (xpath('/row/c/text()', query_to_xml(
                   'SELECT count(*) AS c FROM public.brain_price_offer_trials WHERE status IN (''written'', ''live'')',
                   false, true, '')))[1]::text::integer
       END AS open_trials,
       CASE WHEN to_regclass('cron.job') IS NULL THEN NULL
            ELSE query_to_xml(
              'SELECT jobid, schedule, active FROM cron.job WHERE jobname = ''brain-price-offer-optimize-daily''',
              false, true, '')::text
       END AS cron_xml;
