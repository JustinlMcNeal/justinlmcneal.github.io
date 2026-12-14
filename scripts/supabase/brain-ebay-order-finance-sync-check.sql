-- ================================================================
-- KK Brain eBay order and finance sync - health check (SELECT-only)
-- (brain/47-ebay-order-finance-sync phase 2)
-- Read-only: zero INSERT/UPDATE/DELETE/DDL and no function that writes.
-- check_1 also runs before the migration; checks that read ebay_sync_runs or
-- ebay_sync_locks need the phase 6 apply (run with --split so each stands alone).
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-ebay-order-finance-sync-check.sql --split
-- Healthy (after phase 6): check_1 all true; check_2 bad_grants = 0;
-- check_3 unmatched = 0; check_4 shipped_label_unknown trends to 0;
-- check_5 shipped_no_tracking trends to 0; check_6 last poll < 10 min old;
-- check_7 failed_24h = 0, stale flags false; check_8 health keys only on bad
-- days; check_10 no lock older than 10 minutes.
-- No buyer names, tokens or cron commands are selected.
-- ================================================================

-- check_1: plan 47 objects present.
SELECT 'check_1_objects' AS check_name,
       to_regclass('public.ebay_sync_runs')  IS NOT NULL                              AS runs_table,
       to_regclass('public.ebay_sync_locks') IS NOT NULL                              AS locks_table,
       to_regprocedure('public.acquire_ebay_sync_lock(text,text)') IS NOT NULL       AS acquire_fn,
       to_regprocedure('public.release_ebay_sync_lock(text,text)') IS NOT NULL       AS release_fn,
       to_regprocedure('public.relink_ebay_finance_sessions()') IS NOT NULL          AS relink_fn,
       EXISTS (SELECT 1 FROM pg_class c
                WHERE c.oid = 'public.v_ebay_order_profit'::regclass
                  AND 'security_invoker=true' = ANY (COALESCE(c.reloptions, ARRAY[]::text[]))) AS view_invoker;

-- check_2: grants (anon/authenticated must not execute plan 47 functions).
SELECT 'check_2_grants' AS check_name,
       count(*) FILTER (WHERE has_function_privilege('anon', p.oid, 'EXECUTE')
                           OR has_function_privilege('authenticated', p.oid, 'EXECUTE')) AS bad_grants,
       count(*) FILTER (WHERE NOT p.prosecdef)                                           AS not_secdef,
       count(*)                                                                          AS functions
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
 WHERE n.nspname = 'public'
   AND p.proname IN ('acquire_ebay_sync_lock', 'release_ebay_sync_lock', 'relink_ebay_finance_sessions');

-- check_3: finance rows whose session joins no order (by type), and how many
-- the relink rule could fix.
SELECT 'check_3_unmatched_finance' AS check_name,
       f.transaction_type,
       count(*) AS unmatched,
       count(*) FILTER (WHERE EXISTS (SELECT 1 FROM public.orders_raw o
                                       WHERE o.stripe_checkout_session_id IN ('ebay_api_' || f.ebay_order_id,
                                                                              'ebay_' || f.ebay_order_id))) AS relinkable
  FROM public.ebay_finance_transactions f
 WHERE f.stripe_checkout_session_id IS NULL
    OR NOT EXISTS (SELECT 1 FROM public.orders_raw o WHERE o.stripe_checkout_session_id = f.stripe_checkout_session_id)
 GROUP BY f.transaction_type
 ORDER BY f.transaction_type;

-- check_4: eBay shipments shipped/label_purchased with label cost 0 or null
-- (label unknown -> profit partial). Shippo labels counted apart.
SELECT 'check_4_label_unknown' AS check_name,
       count(*) FILTER (WHERE fs.shippo_transaction_id IS NULL)     AS shipped_label_unknown,
       count(*) FILTER (WHERE fs.shippo_transaction_id IS NOT NULL) AS shippo_label_unknown,
       min(COALESCE(fs.shipped_at, fs.label_purchased_at))          AS oldest_at
  FROM public.fulfillment_shipments fs
 WHERE fs.stripe_checkout_session_id LIKE 'ebay\_%'
   AND fs.label_status IN ('shipped', 'label_purchased')
   AND COALESCE(fs.label_cost_cents, 0) = 0;

-- check_5: eBay shipments shipped/label_purchased without tracking.
SELECT 'check_5_missing_tracking' AS check_name,
       count(*) AS shipped_no_tracking,
       count(*) FILTER (WHERE COALESCE(fs.shipped_at, fs.label_purchased_at, fs.created_at) < now() - interval '3 days') AS older_than_3d
  FROM public.fulfillment_shipments fs
 WHERE fs.stripe_checkout_session_id LIKE 'ebay\_%'
   AND fs.label_status IN ('shipped', 'label_purchased')
   AND NULLIF(BTRIM(COALESCE(fs.tracking_number, '')), '') IS NULL;

-- check_6: poll lag. Last successful poll, poll runs in the last hour, and
-- eBay API order import lag (order time -> stored) over 7 days.
SELECT 'check_6_poll_lag' AS check_name,
       (SELECT max(r.finished_at) FROM public.ebay_sync_runs r
         WHERE r.job = 'orders' AND r.trigger = 'poll' AND r.ok)                          AS last_poll_ok_at,
       (SELECT round(extract(epoch FROM now() - max(r.finished_at)) / 60.0, 1) FROM public.ebay_sync_runs r
         WHERE r.job = 'orders' AND r.trigger = 'poll' AND r.ok)                          AS last_poll_ok_min_ago,
       (SELECT count(*) FROM public.ebay_sync_runs r
         WHERE r.job = 'orders' AND r.trigger = 'poll' AND r.started_at > now() - interval '1 hour') AS polls_last_hour,
       (SELECT round(avg(extract(epoch FROM r.finished_at - r.started_at))::numeric, 1) FROM public.ebay_sync_runs r
         WHERE r.job = 'orders' AND r.trigger = 'poll' AND r.ok AND r.started_at > now() - interval '1 day') AS poll_avg_seconds_24h,
       (SELECT count(*) FROM public.orders_raw o
         WHERE o.stripe_checkout_session_id LIKE 'ebay\_api\_%' AND o.created_at > now() - interval '7 days') AS api_orders_7d,
       (SELECT round((percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM o.created_at - o.order_date)) / 60.0)::numeric, 1)
          FROM public.orders_raw o
         WHERE o.stripe_checkout_session_id LIKE 'ebay\_api\_%' AND o.created_at > now() - interval '7 days'
           AND o.order_date IS NOT NULL)                                                  AS median_import_lag_min_7d;

-- check_7: failed and stale runs per job.
SELECT 'check_7_runs' AS check_name,
       j.job,
       (SELECT count(*) FROM public.ebay_sync_runs r
         WHERE r.job = j.job AND r.ok IS FALSE AND r.started_at > now() - interval '24 hours') AS failed_24h,
       (SELECT count(*) FROM public.ebay_sync_runs r
         WHERE r.job = j.job AND r.finished_at IS NULL AND r.started_at < now() - interval '10 minutes') AS unfinished_over_10m,
       (SELECT max(r.finished_at) FROM public.ebay_sync_runs r WHERE r.job = j.job AND r.ok) AS last_ok_at,
       (SELECT left(r.error, 120) FROM public.ebay_sync_runs r
         WHERE r.job = j.job AND r.ok IS FALSE ORDER BY r.started_at DESC LIMIT 1)          AS last_error,
       CASE j.job
         WHEN 'finances' THEN COALESCE((SELECT max(r.finished_at) FROM public.ebay_sync_runs r
                                         WHERE r.job = 'finances' AND r.ok) < now() - interval '6 hours', true)
         ELSE COALESCE((SELECT max(r.finished_at) FROM public.ebay_sync_runs r
                         WHERE r.job = 'orders' AND r.trigger = 'poll' AND r.ok) < now() - interval '30 minutes', true)
       END AS stale
  FROM (VALUES ('orders'), ('finances')) AS j(job);

-- check_8: plan 47 health keys in the last 7 days (decisions and bells).
SELECT 'check_8_health_keys' AS check_name,
       src,
       split_part(dedupe_key, ':', 1) AS key_prefix,
       count(*)                       AS rows_7d,
       max(created)                   AS last_at
  FROM (
    SELECT 'decision' AS src, d.dedupe_key, d.ts AS created
      FROM public.brain_decisions d
     WHERE d.ts > now() - interval '7 days'
    UNION ALL
    SELECT 'bell' AS src, n.dedupe_key, n.created_at AS created
      FROM public.brain_notifications n
     WHERE n.created_at > now() - interval '7 days'
  ) k
 WHERE split_part(k.dedupe_key, ':', 1) IN ('ebay-order-sync-fail', 'ebay-finance-sync-fail',
                                            'ebay-finance-sync-stale', 'ebay-order-poll-stale',
                                            'ebay-unmatched-lines')
 GROUP BY src, split_part(dedupe_key, ':', 1)
 ORDER BY src, key_prefix;

-- check_9: eBay profit status mix.
SELECT 'check_9_finance_status' AS check_name,
       finance_status,
       count(*) AS orders
  FROM public.v_ebay_order_profit
 GROUP BY finance_status
 ORDER BY finance_status;

-- check_10: held locks and their age.
SELECT 'check_10_locks' AS check_name,
       l.job,
       l.acquired_at,
       round(extract(epoch FROM now() - l.acquired_at) / 60.0, 1) AS age_min,
       l.acquired_at < now() - interval '10 minutes'               AS stale
  FROM public.ebay_sync_locks l
 ORDER BY l.job;
