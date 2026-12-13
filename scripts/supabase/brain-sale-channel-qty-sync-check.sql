-- ================================================================
-- KK Brain sale channel qty sync - health / drift check (SELECT-only)
-- (brain/48-sale-channel-qty-sync phase 2)
-- Read-only: zero INSERT/UPDATE/DELETE/DDL; calls no plan 48 function, so it
-- also runs before the migration is applied.
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-sale-channel-qty-sync-check.sql --split
-- Healthy: check_1 all present (after phase 6); check_2 bad_grants = 0;
-- check_3 stale_pending = 0, stuck_processing = 0; check_4 shows drift
-- (ebay_over_sellable should trend to 0); check_5 raises_today <= raise_cap;
-- check_6 two plan 48 crons active (after phase 6), old -every-10m gone.
-- ================================================================

-- check_1: plan 48 objects present.
SELECT 'check_1_objects' AS check_name,
       to_regprocedure('public.claim_inventory_sale_sync_jobs(integer,text)') IS NOT NULL      AS claim_fn,
       to_regprocedure('public.reclaim_stale_inventory_sale_sync_jobs(integer)') IS NOT NULL  AS reclaim_fn,
       to_regprocedure('public.sale_sync_raises_today()') IS NOT NULL                         AS raises_today_fn,
       to_regprocedure('public.enqueue_sale_sync_drift_jobs(integer)') IS NOT NULL            AS drift_fn,
       to_regclass('public.v_sale_channel_sync_health') IS NOT NULL                           AS health_view,
       EXISTS (SELECT 1 FROM public.brain_settings WHERE id = 1 AND daily_caps ? 'sale_sync_raise')
                                                                                              AS raise_cap_seeded;

-- check_2: grants (anon/authenticated must not execute plan 48 functions).
SELECT 'check_2_grants' AS check_name,
       count(*) FILTER (WHERE has_function_privilege('anon', p.oid, 'EXECUTE')
                           OR has_function_privilege('authenticated', p.oid, 'EXECUTE')) AS bad_grants,
       count(*) FILTER (WHERE NOT p.prosecdef)                                           AS not_secdef,
       count(*)                                                                          AS functions
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
 WHERE n.nspname = 'public'
   AND p.proname IN ('claim_inventory_sale_sync_jobs', 'reclaim_stale_inventory_sale_sync_jobs',
                     'sale_sync_raises_today', 'enqueue_sale_sync_drift_jobs');

-- check_3: queue counts by status plus stale / stuck.
SELECT 'check_3_queue' AS check_name,
       count(*) FILTER (WHERE status = 'pending')     AS pending,
       count(*) FILTER (WHERE status = 'processing')  AS processing,
       count(*) FILTER (WHERE status = 'succeeded')   AS succeeded,
       count(*) FILTER (WHERE status = 'dry_run')     AS dry_run,
       count(*) FILTER (WHERE status = 'skipped')     AS skipped,
       count(*) FILTER (WHERE status = 'partial')     AS partial,
       count(*) FILTER (WHERE status = 'failed')      AS failed,
       count(*) FILTER (WHERE status = 'dead')        AS dead,
       count(*) FILTER (WHERE status = 'pending' AND available_at < now() - interval '30 minutes') AS stale_pending,
       count(*) FILTER (WHERE status = 'processing'
                          AND COALESCE(locked_at, updated_at) < now() - interval '15 minutes')    AS stuck_processing,
       count(*) FILTER (WHERE sync_context ->> 'trigger_source' = 'drift')                        AS drift_jobs,
       max(created_at) AS last_job_at
  FROM public.inventory_sale_sync_queue;

-- check_4: eBay vs sellable drift on active, eligible listings.
SELECT 'check_4_drift' AS check_name,
       count(*)                                                              AS rows_with_ebay_qty,
       count(*) FILTER (WHERE c.ebay_current_qty > c.available_qty_nonneg)   AS ebay_over_sellable,
       count(*) FILTER (WHERE c.ebay_current_qty < c.available_qty_nonneg)   AS ebay_under_sellable,
       count(*) FILTER (WHERE c.ebay_current_qty <> c.available_qty_nonneg
                          AND (p.ebay_do_not_list IS NOT FALSE OR p.site_only_backorder IS TRUE))
                                                                             AS drift_excluded_flagged
  FROM public.v_inventory_channel_sync_candidates c
  JOIN public.products p ON p.id = c.product_id
 WHERE c.is_active IS TRUE
   AND NULLIF(btrim(COALESCE(c.ebay_listing_id, '')), '') IS NOT NULL
   AND lower(COALESCE(c.ebay_listing_status, 'not_listed')) <> ALL (
         ARRAY['not_listed', 'ended', 'out_of_stock', 'withdrawn', 'inactive'])
   AND c.ebay_current_qty IS NOT NULL
   AND c.available_qty_nonneg IS NOT NULL;

-- check_5: raises today vs cap (computed inline; Eastern day).
SELECT 'check_5_raise_cap' AS check_name,
       (SELECT count(*) FROM public.inventory_sale_sync_queue q
         WHERE q.status IN ('succeeded', 'partial')
           AND q.last_result ->> 'direction' = 'raise'
           AND q.updated_at >= (((now() AT TIME ZONE 'America/New_York')::date)::timestamp
                                AT TIME ZONE 'America/New_York'))  AS raises_today,
       s.daily_caps ->> 'sale_sync_raise'                           AS raise_cap,
       s.acts_enabled
  FROM public.brain_settings s
 WHERE s.id = 1;

-- check_6: crons.
SELECT 'check_6_cron' AS check_name, j.jobid, j.jobname, j.schedule, j.active,
       (j.command ILIKE '%timeout_milliseconds%') AS has_timeout
  FROM cron.job j
 WHERE j.jobname IN ('process-sale-channel-sync-queue-every-10m',
                     'process-sale-channel-sync-queue-every-2m',
                     'sale-channel-sync-drift-every-15m')
 ORDER BY j.jobname;
