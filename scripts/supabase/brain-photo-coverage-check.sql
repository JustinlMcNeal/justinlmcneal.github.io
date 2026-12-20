-- ================================================================
-- KK Brain listing photo coverage - health check (SELECT-only)
-- (brain/68-listing-photo-coverage phase 3)
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-photo-coverage-check.sql --split
-- ================================================================

SELECT 'check_1_objects' AS check_name,
       to_regclass('public.brain_photo_labels') IS NOT NULL         AS labels_table,
       to_regclass('public.brain_photo_shot_overrides') IS NOT NULL AS overrides_table,
       to_regclass('public.brain_photo_coverage') IS NOT NULL       AS coverage_table;

SELECT 'check_2_grants' AS check_name, t.tbl,
       CASE WHEN to_regclass(t.tbl) IS NULL THEN NULL
            ELSE has_table_privilege('anon', t.tbl, 'SELECT')
              OR has_table_privilege('anon', t.tbl, 'INSERT')
              OR has_table_privilege('anon', t.tbl, 'UPDATE')
              OR has_table_privilege('anon', t.tbl, 'DELETE')
       END AS anon_any,
       CASE WHEN to_regclass(t.tbl) IS NULL THEN NULL
            ELSE has_table_privilege('authenticated', t.tbl, 'SELECT')
       END AS auth_select,
       CASE WHEN to_regclass(t.tbl) IS NULL THEN NULL
            ELSE has_table_privilege('authenticated', t.tbl, 'INSERT')
              OR has_table_privilege('authenticated', t.tbl, 'UPDATE')
       END AS auth_write,
       CASE WHEN to_regclass(t.tbl) IS NULL THEN NULL
            ELSE has_table_privilege('authenticated', t.tbl, 'DELETE')
       END AS auth_delete,
       (SELECT c.relrowsecurity FROM pg_class c WHERE c.oid = to_regclass(t.tbl)) AS rls_on,
       (SELECT count(*) FROM pg_policies pp
         WHERE pp.schemaname = 'public' AND pp.tablename = split_part(t.tbl, '.', 2)) AS policies
  FROM (VALUES
    ('public.brain_photo_labels'),
    ('public.brain_photo_shot_overrides'),
    ('public.brain_photo_coverage')
  ) t(tbl);

SELECT 'check_3_flags' AS check_name,
       s.acts_enabled,
       s.act_type_enabled ->> 'photo_coverage_ebay' AS photo_coverage_ebay,
       s.daily_caps ->> 'photo_coverage'            AS photo_coverage_cap
  FROM public.brain_settings s
 WHERE s.id = 1;
