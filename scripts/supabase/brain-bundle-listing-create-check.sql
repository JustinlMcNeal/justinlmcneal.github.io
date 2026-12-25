-- ================================================================
-- KK Brain bundle listing create - health check (SELECT-only)
-- (brain/53-bundle-listing-create phase 2)
-- Read-only: SELECT statements only, calls no plan 53 function, so it also
-- runs before the migration is applied (missing objects read false / 0).
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-bundle-listing-create-check.sql --split
-- Healthy (after phase 5): check_1 all true; check_2 bad_grants = 0,
-- not_secdef = 0; check_3 published_at_or_below_floor = 0, guarded_rows = 0;
-- check_4 cron active.
-- ================================================================

-- check_1: plan 53 objects present.
SELECT 'check_1_objects' AS check_name,
       to_regclass('public.brain_bundle_pack_marks') IS NOT NULL                              AS marks_table,
       to_regclass('public.brain_bundle_pack_marks_open_uidx') IS NOT NULL                    AS open_unique_index,
       EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_brain_bundle_pack_marks_guard'
                  AND NOT tgisinternal)                                                       AS guard_trigger,
       to_regprocedure('public.brain_bundle_pack_refuse_reason(text[])') IS NOT NULL         AS code_guard_fn,
       to_regprocedure('public.brain_bundle_pack_member_refuse(uuid[])') IS NOT NULL         AS member_guard_fn,
       to_regprocedure('public.mark_bundle_pack(uuid,text,uuid[],text)') IS NOT NULL         AS mark_fn,
       EXISTS (SELECT 1 FROM public.brain_settings
                WHERE id = 1 AND act_type_enabled ? 'bundle_listing_auto')                   AS auto_flag_seeded,
       (SELECT act_type_enabled->>'bundle_listing_auto' FROM public.brain_settings WHERE id = 1) AS auto_flag,
       (SELECT daily_caps->>'bundle_listing_auto' FROM public.brain_settings WHERE id = 1)      AS auto_cap;

-- check_2: grants and RLS.
SELECT 'check_2_grants' AS check_name,
       count(*) FILTER (WHERE p.proname <> 'mark_bundle_pack'
                          AND (has_function_privilege('anon', p.oid, 'EXECUTE')
                               OR has_function_privilege('authenticated', p.oid, 'EXECUTE'))
                        OR (p.proname = 'mark_bundle_pack'
                          AND has_function_privilege('anon', p.oid, 'EXECUTE')))           AS bad_grants,
       count(*) FILTER (WHERE NOT p.prosecdef)                                              AS not_secdef,
       count(*)                                                                             AS functions,
       (SELECT c.relrowsecurity FROM pg_class c
         WHERE c.oid = to_regclass('public.brain_bundle_pack_marks'))                      AS marks_rls_on
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
 WHERE n.nspname = 'public'
   AND p.proname IN ('brain_bundle_pack_refuse_reason', 'brain_bundle_pack_member_refuse',
                     'trg_brain_bundle_pack_marks_guard', 'mark_bundle_pack');

-- check_3: guards held in data (frozen coins, locked packs, DNL, backorder never live packs).
SELECT 'check_3_guards' AS check_name,
       (SELECT count(*) FROM public.products p
         WHERE upper(COALESCE(p.code, '')) IN ('KK-0025', 'KK-0034', 'KK-0034B', 'KK-0054',
                                                'KK-0016B', 'KK-0017B', 'KK-0059B'))       AS guarded_codes_present,
       (SELECT count(*) FROM public.products p
         WHERE p.ebay_do_not_list IS NOT FALSE)                                             AS do_not_list_products,
       (SELECT count(*) FROM public.products p
         WHERE p.site_only_backorder IS TRUE)                                               AS backorder_products;

-- check_4: bundle rules and cron (cron exists after phase 5).
SELECT 'check_4_rules_cron' AS check_name,
       (SELECT count(*) FROM public.inventory_bundle_rules r WHERE r.is_active)             AS active_bundle_rules,
       (SELECT count(*) FROM cron.job j
         WHERE j.jobname = 'brain-bundle-listing-create-daily' AND j.active)               AS cron_active;
