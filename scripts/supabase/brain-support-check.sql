-- ================================================================
-- KK Brain support drafts - drift / health check (SELECT-only)
-- (brain/12-support-drafts phase 4)
-- Read-only: zero INSERT/UPDATE/DELETE/DDL. Never selects buyer_text or
-- draft_text (ids, statuses, counts only). Run after phase 12 apply and
-- any time later:
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-support-check.sql --split
-- Expected (healthy): check_1 all objects present = true; check_2
-- bad_grants = 0; check_3 view_security_invoker = true; check_4 shows
-- open/closed counts; check_5 bad_status = 0; check_6 dup_external = 0;
-- check_7 approved_no_conversation is info only (Copy is the exit);
-- check_8 stale_open (> 7 days) is info only - triage on Brain #support.
-- ================================================================

-- check_1: objects exist.
SELECT 'check_1_objects' AS check_name,
       to_regclass('public.brain_support_drafts') IS NOT NULL AS table_present,
       to_regclass('public.v_brain_support_queue') IS NOT NULL AS view_present,
       to_regclass('public.brain_support_drafts_platform_external_uidx') IS NOT NULL AS dedupe_index_present,
       EXISTS (SELECT 1 FROM pg_trigger t
                WHERE t.tgname = 'brain_support_drafts_status_guard_trg'
                  AND NOT t.tgisinternal) AS guard_trigger_present,
       to_regprocedure('public.brain_support_drafts_status_guard()') IS NOT NULL AS guard_function_present;

-- check_2: privilege / RLS drift (must be 0).
SELECT 'check_2_grant_drift' AS check_name,
       (has_table_privilege('anon', 'public.brain_support_drafts', 'SELECT')::int
        + has_table_privilege('anon', 'public.brain_support_drafts', 'INSERT')::int
        + has_table_privilege('anon', 'public.brain_support_drafts', 'UPDATE')::int
        + has_table_privilege('anon', 'public.brain_support_drafts', 'DELETE')::int
        + has_table_privilege('anon', 'public.v_brain_support_queue', 'SELECT')::int
        + has_table_privilege('authenticated', 'public.brain_support_drafts', 'INSERT')::int
        + has_table_privilege('authenticated', 'public.brain_support_drafts', 'UPDATE')::int
        + has_table_privilege('authenticated', 'public.brain_support_drafts', 'DELETE')::int
        + has_table_privilege('authenticated', 'public.v_brain_support_queue', 'INSERT')::int
        + has_table_privilege('authenticated', 'public.v_brain_support_queue', 'UPDATE')::int
        + has_table_privilege('authenticated', 'public.v_brain_support_queue', 'DELETE')::int
        + (NOT COALESCE((SELECT c.relrowsecurity
                           FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                          WHERE n.nspname = 'public' AND c.relname = 'brain_support_drafts'), false))::int
       ) AS bad_grants;

-- check_3: queue view stays security_invoker.
SELECT 'check_3_view_security_invoker' AS check_name,
       COALESCE((SELECT 'security_invoker=true' = ANY (c.reloptions)
                     OR 'security_invoker=on' = ANY (c.reloptions)
                   FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                  WHERE n.nspname = 'public' AND c.relname = 'v_brain_support_queue'), false)
         AS view_security_invoker;

-- check_4: status summary (real rows vs test rows).
SELECT 'check_4_status_summary' AS check_name,
       s.status,
       count(*) FILTER (WHERE NOT s.is_test) AS real_rows,
       count(*) FILTER (WHERE s.is_test) AS test_rows,
       max(s.updated_at) AS last_updated_at
  FROM public.brain_support_drafts s
 GROUP BY s.status
 ORDER BY s.status;

-- check_5: rows outside the locked status / source sets (want 0).
SELECT 'check_5_bad_values' AS check_name,
       count(*) FILTER (WHERE s.status NOT IN ('draft', 'approved', 'sent', 'copied', 'rejected', 'expired')) AS bad_status,
       count(*) FILTER (WHERE s.source NOT IN ('paste', 'api')) AS bad_source,
       count(*) FILTER (WHERE s.status = 'approved' AND s.approved_at IS NULL) AS approved_without_time,
       count(*) FILTER (WHERE s.status IN ('approved', 'sent') AND s.decision_id IS NULL) AS acted_without_decision
  FROM public.brain_support_drafts s;

-- check_6: duplicate (platform, external_id) (want 0 - unique index should block).
SELECT 'check_6_dup_external' AS check_name,
       count(*) AS dup_external
  FROM (SELECT s.platform, s.external_id
          FROM public.brain_support_drafts s
         WHERE s.external_id IS NOT NULL
         GROUP BY s.platform, s.external_id
        HAVING count(*) > 1) d;

-- check_7: approved real drafts with no conversation_id (Send impossible; Copy only).
SELECT 'check_7_approved_no_conversation' AS check_name,
       s.id, s.platform, s.status, s.created_at
  FROM public.brain_support_drafts s
 WHERE NOT s.is_test AND s.status = 'approved' AND s.conversation_id IS NULL
 ORDER BY s.created_at
 LIMIT 25;

-- check_8: stale open drafts (> 7 days) from the queue view (ids only).
SELECT 'check_8_stale_open' AS check_name,
       q.id, q.platform, q.status, q.days_open
  FROM public.v_brain_support_queue q
 WHERE q.days_open > 7
 ORDER BY q.days_open DESC
 LIMIT 25;
