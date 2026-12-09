-- ================================================================
-- KK Brain push and chat - drift / health check (SELECT-only)
-- (brain/11-push-and-chat phase 4)
-- Read-only: zero INSERT/UPDATE/DELETE/DDL. Run after phase 10 apply and
-- any time later:
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-push-check.sql --split
-- Expected (healthy): check_1 missing_seed_themes = 0 rows; check_2
-- total = 11, all_disabled = false (all_disabled = true means no Brain
-- push can ever fire); check_3 null_email_fallback = 0 and shows the
-- current email_fallback value; check_4 bad_grants = 0; check_5
-- unknown_themes = 0 rows (unknown themes never push - fail closed).
-- ================================================================

-- check_1: seed themes missing from brain_push_prefs (want 0 rows).
SELECT 'check_1_missing_seed_themes' AS check_name,
       s.theme AS missing_theme
  FROM unnest(ARRAY['stock_sync', 'multi_buy', 'listing_health', 'ads',
                    'soft_profit', 'revive', 'velocity', 'support',
                    'health', 'experiment', 'restock']) AS s(theme)
 WHERE NOT EXISTS (SELECT 1 FROM public.brain_push_prefs p WHERE p.theme = s.theme)
 ORDER BY s.theme;

-- check_2: enabled / disabled summary.
SELECT 'check_2_prefs_summary' AS check_name,
       count(*) AS total,
       count(*) FILTER (WHERE p.enabled) AS enabled,
       count(*) FILTER (WHERE NOT p.enabled) AS disabled,
       (count(*) > 0 AND count(*) FILTER (WHERE p.enabled) = 0) AS all_disabled,
       array_agg(p.theme ORDER BY p.theme) FILTER (WHERE NOT p.enabled) AS disabled_themes,
       max(p.updated_at) AS last_updated_at
  FROM public.brain_push_prefs p;

-- check_3: email_fallback on the brain_settings singleton.
SELECT 'check_3_email_fallback' AS check_name,
       (SELECT count(*) FROM public.brain_settings WHERE email_fallback IS NULL) AS null_email_fallback,
       (SELECT email_fallback FROM public.brain_settings WHERE id = 1) AS email_fallback;

-- check_4: privilege drift on brain_push_prefs (must be 0).
SELECT 'check_4_grant_drift' AS check_name,
       (has_table_privilege('anon', 'public.brain_push_prefs', 'SELECT')::int
        + has_table_privilege('anon', 'public.brain_push_prefs', 'INSERT')::int
        + has_table_privilege('anon', 'public.brain_push_prefs', 'UPDATE')::int
        + has_table_privilege('anon', 'public.brain_push_prefs', 'DELETE')::int
        + has_table_privilege('authenticated', 'public.brain_push_prefs', 'INSERT')::int
        + has_table_privilege('authenticated', 'public.brain_push_prefs', 'UPDATE')::int
        + has_table_privilege('authenticated', 'public.brain_push_prefs', 'DELETE')::int
        + (NOT COALESCE((SELECT c.relrowsecurity
                           FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                          WHERE n.nspname = 'public' AND c.relname = 'brain_push_prefs'), false))::int
       ) AS bad_grants;

-- check_5: themes in prefs that are not in the locked seed list (want 0 rows).
SELECT 'check_5_unknown_themes' AS check_name,
       p.theme AS unknown_theme, p.enabled
  FROM public.brain_push_prefs p
 WHERE NOT (p.theme = ANY (ARRAY['stock_sync', 'multi_buy', 'listing_health', 'ads',
                                 'soft_profit', 'revive', 'velocity', 'support',
                                 'health', 'experiment', 'restock']))
 ORDER BY p.theme;
