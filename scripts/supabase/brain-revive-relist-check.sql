-- ================================================================
-- KK Brain revive and relist - health check (SELECT-only)
-- (brain/50-revive-relist phase 2)
-- Read-only: SELECT statements only (no writes, no DDL). Before the
-- migration is applied, check_1 has_current_applied reads false; checks 2-5
-- read only plan 08 columns, so they run before and after apply.
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-revive-relist-check.sql --split
-- Healthy (after phase 5): check_1 all true; check_2 anon_select false,
-- auth_write false, service_select true; check_4 frozen_coins_on_board_open 0.
-- ================================================================

-- check_1: view present, security_invoker, current_applied column.
SELECT 'check_1_view' AS check_name,
       to_regclass('public.v_brain_revive_board') IS NOT NULL AS view_present,
       COALESCE((SELECT 'security_invoker=true' = ANY (c.reloptions) FROM pg_class c
                  WHERE c.oid = to_regclass('public.v_brain_revive_board')), false) AS security_invoker,
       EXISTS (SELECT 1 FROM information_schema.columns
                WHERE table_schema = 'public' AND table_name = 'v_brain_revive_board'
                  AND column_name = 'current_applied' AND data_type = 'boolean') AS has_current_applied,
       (SELECT count(*) FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'v_brain_revive_board') AS column_count;

-- check_2: grants.
SELECT 'check_2_grants' AS check_name,
       CASE WHEN to_regclass('public.v_brain_revive_board') IS NULL THEN NULL
            ELSE has_table_privilege('anon', 'public.v_brain_revive_board', 'SELECT') END AS anon_select,
       CASE WHEN to_regclass('public.v_brain_revive_board') IS NULL THEN NULL
            ELSE has_table_privilege('authenticated', 'public.v_brain_revive_board', 'INSERT')
                 OR has_table_privilege('authenticated', 'public.v_brain_revive_board', 'UPDATE')
                 OR has_table_privilege('authenticated', 'public.v_brain_revive_board', 'DELETE') END AS auth_write,
       CASE WHEN to_regclass('public.v_brain_revive_board') IS NULL THEN NULL
            ELSE has_table_privilege('service_role', 'public.v_brain_revive_board', 'SELECT') END AS service_select;

-- check_3: board counts by status and next_action.
SELECT 'check_3_board' AS check_name,
       current_status, next_action, count(*) AS rows, sum(tried_count) AS tried_total
  FROM public.v_brain_revive_board
 GROUP BY current_status, next_action
 ORDER BY current_status, next_action;

-- check_4: frozen coins and do-not-list never have an open revive step.
SELECT 'check_4_guards' AS check_name,
       count(*) FILTER (WHERE sku IN ('KK-0025', 'KK-0034', 'KK-0034B', 'KK-0054')
                          AND current_status IN ('proposed', 'active')) AS frozen_coins_on_board_open,
       count(*) FILTER (WHERE ebay_do_not_list IS TRUE
                          AND current_status IN ('proposed', 'active')) AS do_not_list_open
  FROM public.v_brain_revive_board;

-- check_5: open real experiments per SKU (one-open-per-sku guard).
SELECT 'check_5_open_per_sku' AS check_name,
       count(*) AS skus_with_more_than_one_open
  FROM (SELECT sku FROM public.brain_experiments
         WHERE NOT is_test AND status IN ('proposed', 'active')
         GROUP BY sku HAVING count(*) > 1) s;
