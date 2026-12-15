-- ================================================================
-- KK Brain books and tax - drift / health check (SELECT-only)
-- (brain/36-books-and-tax phase 2)
-- Read-only: zero INSERT/UPDATE/DELETE/DDL. Counts and totals only.
-- Run after phase 5 apply and any time later:
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/36-books-and-tax-check.sql --split
-- Expected (healthy): check_1 all true; check_2 bad_grants = 0;
-- check_3 both true; check_4 bad_label_rows = 0; check_5
-- unmapped_categories = 0 (else add to CATEGORY-MAP.md + both SQL files);
-- check_6 bad_disclaimer_rows = 0 and has_books_total = true;
-- check_7 info: gate vs books totals side by side (trailing 90 days).
-- ================================================================

-- check_1: objects exist.
SELECT 'check_1_objects' AS check_name,
       to_regclass('public.v_brain_true_pl') IS NOT NULL             AS true_pl_present,
       to_regclass('public.v_brain_books_expense_class') IS NOT NULL AS expense_class_present,
       to_regprocedure('public.brain_tax_year(integer)') IS NOT NULL  AS tax_year_present;

-- check_2: grant drift (must be 0).
SELECT 'check_2_grant_drift' AS check_name,
       (has_table_privilege('anon', 'public.v_brain_true_pl', 'SELECT')::int
        + has_table_privilege('anon', 'public.v_brain_books_expense_class', 'SELECT')::int
        + has_function_privilege('anon', 'public.brain_tax_year(integer)', 'EXECUTE')::int
        + has_table_privilege('authenticated', 'public.v_brain_true_pl', 'INSERT')::int
        + has_table_privilege('authenticated', 'public.v_brain_true_pl', 'UPDATE')::int
        + has_table_privilege('authenticated', 'public.v_brain_true_pl', 'DELETE')::int
        + (NOT has_table_privilege('authenticated', 'public.v_brain_true_pl', 'SELECT'))::int
        + (NOT has_function_privilege('authenticated', 'public.brain_tax_year(integer)', 'EXECUTE'))::int
        + COALESCE((SELECT p.prosecdef::int FROM pg_proc p
                     WHERE p.oid = to_regprocedure('public.brain_tax_year(integer)')), 1)
       ) AS bad_grants;

-- check_3: views stay security_invoker.
SELECT 'check_3_security_invoker' AS check_name,
       COALESCE((SELECT 'security_invoker=true' = ANY (c.reloptions) OR 'security_invoker=on' = ANY (c.reloptions)
                   FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                  WHERE n.nspname = 'public' AND c.relname = 'v_brain_true_pl'), false) AS true_pl_invoker,
       COALESCE((SELECT 'security_invoker=true' = ANY (c.reloptions) OR 'security_invoker=on' = ANY (c.reloptions)
                   FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                  WHERE n.nspname = 'public' AND c.relname = 'v_brain_books_expense_class'), false) AS expense_class_invoker;

-- check_4: report_label is the constant not_the_gate (must be 0).
SELECT 'check_4_report_label' AS check_name,
       COUNT(*) FILTER (WHERE report_label IS DISTINCT FROM 'not_the_gate') AS bad_label_rows,
       COUNT(*) AS months
FROM public.v_brain_true_pl;

-- check_5: every live expenses category is in CATEGORY-MAP.md (must be 0).
SELECT 'check_5_category_map' AS check_name,
       COUNT(DISTINCT category) AS unmapped_categories,
       string_agg(DISTINCT category, ', ') AS unmapped_list
FROM public.v_brain_books_expense_class
WHERE books_class = 'overhead_unmapped';

-- check_6: tax-year rows all carry the disclaimer (must be 0).
SELECT 'check_6_tax_year_disclaimer' AS check_name,
       COUNT(*) FILTER (WHERE disclaimer IS DISTINCT FROM 'Not tax advice') AS bad_disclaimer_rows,
       bool_or(line_type = 'books_total') AS has_books_total,
       COUNT(*) AS lines
FROM public.brain_tax_year(EXTRACT(YEAR FROM now() AT TIME ZONE 'America/New_York')::int);

-- check_7 (info): gate vs labelled books total, trailing 90 days by month.
SELECT 'check_7_gate_vs_books' AS check_name,
       month_start, report_label, orders, gate_profit_cents,
       books_overhead_cents, books_total_cents
FROM public.v_brain_true_pl
WHERE month_start >= date_trunc('month', (now() AT TIME ZONE 'America/New_York') - interval '90 days')::date
ORDER BY month_start;
