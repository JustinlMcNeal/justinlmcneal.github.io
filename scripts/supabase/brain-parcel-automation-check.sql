-- ================================================================
-- KK Brain parcel automation - health check (SELECT-only)
-- (brain/31-parcel-automation phase 2)
-- Read-only: SELECT statements only (no writes, no DDL), so it also runs
-- before the migrations are applied (missing objects read false or NULL).
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-parcel-automation-check.sql --split
-- Healthy (after phase 5): check_1 all true; check_2 anon_any false,
-- auth_write false, rls_on true; check_3 approved counts; check_4 cron active.
-- ================================================================

-- check_1: plan 31 objects present.
SELECT 'check_1_objects' AS check_name,
       to_regclass('public.brain_parcel_tracking') IS NOT NULL           AS tracking_table,
       to_regclass('public.brain_parcel_receipts') IS NOT NULL           AS receipts_table,
       to_regclass('public.brain_parcel_tracking_import_key') IS NOT NULL AS tracking_import_unique,
       to_regclass('public.brain_parcel_receipts_dedupe_key') IS NOT NULL AS receipts_dedupe_unique,
       to_regclass('public.v_brain_parcel_door_time') IS NOT NULL        AS door_time_view,
       to_regclass('public.v_brain_parcel_late') IS NOT NULL             AS late_view,
       to_regclass('public.v_brain_parcel_receive_gap') IS NOT NULL      AS receive_gap_view,
       to_regclass('public.v_brain_sku_inbound') IS NOT NULL             AS sku_inbound_view;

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
       (SELECT c.relrowsecurity FROM pg_class c WHERE c.oid = to_regclass(t.tbl)) AS rls_on
  FROM (VALUES ('public.brain_parcel_tracking'), ('public.brain_parcel_receipts'),
               ('public.v_brain_parcel_door_time'), ('public.v_brain_parcel_late'),
               ('public.v_brain_parcel_receive_gap'), ('public.v_brain_sku_inbound')) AS t(tbl);

-- check_3: approved imports and how many are received (source for gap/inbound).
SELECT 'check_3_imports' AS check_name,
       count(*) FILTER (WHERE p.status = 'approved' AND p.voided_at IS NULL)                                    AS approved,
       count(*) FILTER (WHERE p.status = 'approved' AND p.voided_at IS NULL AND p.inventory_received_at IS NULL) AS approved_unreceived
  FROM public.parcel_imports p;

-- check_4: daily late-scan cron (scheduled in phase 5).
SELECT 'check_4_cron' AS check_name,
       count(*) FILTER (WHERE j.jobname = 'brain-parcel-inbound-daily')               AS cron_rows,
       bool_or(j.active) FILTER (WHERE j.jobname = 'brain-parcel-inbound-daily')      AS cron_active
  FROM cron.job j;
