-- ================================================================
-- KK Brain listing create after receive - health check (SELECT-only)
-- (brain/52-listing-create-after-receive phase 2)
-- Read-only: SELECT statements only (no writes, no DDL) and calls no plan 52 function, so
-- it also runs before the migration is applied (missing objects read false).
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-listing-create-after-receive-check.sql --split
-- Healthy (after phase 6): check_1 all true; check_2 bad_grants = 0 and
-- not_secdef = 0; check_3 stuck_processing = 0, dead_today = 0; check_5
-- ready_unlisted trends down; check_6 cron active.
-- ================================================================

-- check_1: plan 52 objects present.
SELECT 'check_1_objects' AS check_name,
       to_regclass('public.brain_listing_create_queue') IS NOT NULL                        AS queue_table,
       to_regclass('public.brain_listing_create_queue_open_product_uidx') IS NOT NULL      AS open_unique_index,
       EXISTS (SELECT 1 FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
                WHERE c.relname = 'parcel_imports'
                  AND t.tgname = 'trg_parcel_imports_listing_create_queue'
                  AND NOT t.tgisinternal)                                                  AS receive_trigger,
       to_regprocedure('public.enqueue_listing_create_ready(integer)') IS NOT NULL         AS scan_fn,
       to_regprocedure('public.claim_listing_create_queue(integer,text)') IS NOT NULL      AS claim_fn,
       to_regclass('public.v_listing_create_after_receive_health') IS NOT NULL             AS health_view,
       EXISTS (SELECT 1 FROM public.brain_settings
                WHERE id = 1 AND act_type_enabled ? 'listing_create_auto')                 AS auto_flag_seeded,
       EXISTS (SELECT 1 FROM public.brain_settings
                WHERE id = 1 AND daily_caps ? 'listing_create_auto')                       AS auto_cap_seeded;

-- check_2: grants and RLS.
SELECT 'check_2_grants' AS check_name,
       count(*) FILTER (WHERE has_function_privilege('anon', p.oid, 'EXECUTE')
                           OR has_function_privilege('authenticated', p.oid, 'EXECUTE')) AS bad_grants,
       count(*) FILTER (WHERE NOT p.prosecdef)                                           AS not_secdef,
       count(*)                                                                          AS functions,
       (SELECT c.relrowsecurity FROM pg_class c
         WHERE c.oid = to_regclass('public.brain_listing_create_queue'))                AS queue_rls_on
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
 WHERE n.nspname = 'public'
   AND p.proname IN ('enqueue_listing_create_ready', 'claim_listing_create_queue',
                     'trg_parcel_imports_listing_create_queue');

SELECT 'check_3_queue_by_status' AS check_name, t.*
  FROM (SELECT unnest(ARRAY['pending','processing','held','published','skipped','dead']) AS status) s
  CROSS JOIN LATERAL (
    SELECT s.status,
           CASE WHEN to_regclass('public.brain_listing_create_queue') IS NULL THEN NULL
                ELSE (xpath('/row/c/text()', query_to_xml(
                       format('SELECT count(*) AS c FROM public.brain_listing_create_queue WHERE status = %L', s.status),
                       false, true, '')))[1]::text::integer
           END AS n
  ) t;

-- check_4: health view row (after phase 6).
SELECT 'check_4_health' AS check_name,
       CASE WHEN to_regclass('public.v_listing_create_after_receive_health') IS NULL THEN NULL
            ELSE query_to_xml('SELECT * FROM public.v_listing_create_after_receive_health', false, true, '')::text
       END AS health_xml;

-- check_5: ready-to-list picture (products, no plan 52 object needed).
SELECT 'check_5_ready' AS check_name,
       count(*) FILTER (WHERE lower(COALESCE(NULLIF(btrim(p.ebay_status), ''), 'not_listed')) = 'not_listed')
                                                                                   AS allowed_not_listed,
       count(*) FILTER (WHERE lower(COALESCE(NULLIF(btrim(p.ebay_status), ''), 'not_listed')) = 'not_listed'
                          AND EXISTS (SELECT 1 FROM public.stock_ledger sl
                                       WHERE sl.product_id = p.id AND sl.reason = 'parcel_receive'
                                         AND sl.change > 0 AND sl.created_at >= now() - interval '60 days')
                          AND EXISTS (SELECT 1 FROM public.product_variants pv
                                       WHERE pv.product_id = p.id AND pv.is_active IS NOT FALSE
                                         AND COALESCE(pv.stock, 0) > 0))
                                                                                   AS ready_unlisted,
       count(*) FILTER (WHERE lower(btrim(COALESCE(p.ebay_status, ''))) = 'draft')  AS drafts
  FROM public.products p
 WHERE p.is_active IS TRUE
   AND p.ebay_do_not_list IS FALSE
   AND p.site_only_backorder IS NOT TRUE;

-- check_6: plan 52 cron (scheduled in phase 6).
SELECT 'check_6_cron' AS check_name, j.jobid, j.jobname, j.schedule, j.active
  FROM cron.job j
 WHERE j.jobname = 'listing-create-after-receive-every-10m';

-- check_7: flag and cap.
SELECT 'check_7_settings' AS check_name,
       s.acts_enabled,
       s.act_type_enabled ->> 'listing_create_auto' AS listing_create_auto_enabled,
       s.daily_caps ->> 'listing_create_auto'       AS listing_create_auto_cap,
       s.act_type_enabled ->> 'listing_create'      AS listing_create_manual_enabled,
       s.daily_caps ->> 'listing_create'            AS listing_create_manual_cap
  FROM public.brain_settings s
 WHERE s.id = 1;

-- check_8: go-live (phase 5 add; stamped at apply in phase 6). No backfill before it.
SELECT 'check_8_go_live' AS check_name,
       c.go_live_at,
       c.go_live_at AT TIME ZONE 'America/New_York' AS go_live_at_et,
       c.updated_at
  FROM public.brain_listing_create_config c
 WHERE c.id = 1;
