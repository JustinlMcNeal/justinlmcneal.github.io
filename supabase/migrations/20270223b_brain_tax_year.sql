-- ================================================================
-- KK Brain tax-year export (brain/36-books-and-tax phase 2)
-- brain_tax_year(year int): line items for one calendar tax year
-- (order_date in America/New_York, expense_date as stored).
-- Every row carries disclaimer = 'Not tax advice' and
-- report_label = 'not_the_gate'. Includes miles. Never files anything.
-- No SSN, EIN, bank or account ids, buyer identity. Reuses
-- v_brain_books_expense_class (same category map, no second formula).
-- SECURITY INVOKER: callers see only what RLS allows. EXECUTE revoked
-- from PUBLIC and anon; granted to authenticated (admin RLS) and
-- service_role.
-- Depends on 20270223_v_brain_true_pl.sql.
-- NOT APPLIED: phase 5 applies via
--   node scripts/supabase/brain-exec-sql.mjs --file <this file>
-- Re-apply safe: CREATE OR REPLACE FUNCTION (signature fixed).
-- ================================================================

CREATE OR REPLACE FUNCTION public.brain_tax_year(year int)
RETURNS TABLE (
  disclaimer    text,
  report_label  text,
  tax_year      int,
  line_order    int,
  line_type     text,
  category      text,
  row_count     bigint,
  amount_cents  bigint,
  miles         numeric
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $fn$
  WITH gate AS (
    SELECT COUNT(*)::bigint AS n, SUM(o.profit_cents)::bigint AS cents
    FROM public.v_order_summary_plus o
    WHERE EXTRACT(YEAR FROM (o.order_date AT TIME ZONE 'America/New_York'))::int = brain_tax_year.year
      AND (current_user NOT IN ('anon', 'authenticated')
           OR COALESCE(public.is_admin(), false))
  ),
  exp AS (
    SELECT c.books_class, c.category,
           COUNT(*)::bigint                     AS n,
           COALESCE(SUM(c.amount_cents), 0)::bigint AS cents,
           COALESCE(SUM(c.miles), 0)::numeric   AS miles
    FROM public.v_brain_books_expense_class c
    WHERE EXTRACT(YEAR FROM c.expense_date)::int = brain_tax_year.year
      AND c.books_class <> 'exclude'
    GROUP BY c.books_class, c.category
  ),
  lines AS (
    SELECT 1 AS line_order, 'gate_profit'::text AS line_type, NULL::text AS category,
           g.n AS row_count, g.cents AS amount_cents, NULL::numeric AS miles
    FROM gate g
    UNION ALL
    SELECT CASE e.books_class WHEN 'mileage' THEN 3 ELSE 2 END,
           CASE e.books_class WHEN 'mileage' THEN 'mileage'
                              WHEN 'overhead_unmapped' THEN 'overhead_unmapped'
                              ELSE 'overhead' END,
           e.category, e.n, e.cents,
           CASE e.books_class WHEN 'mileage' THEN e.miles ELSE NULL END
    FROM exp e
    UNION ALL
    SELECT 4, 'books_total', NULL,
           NULL::bigint,
           CASE WHEN g.cents IS NULL AND g.n > 0 THEN NULL::bigint
                ELSE COALESCE(g.cents, 0) - COALESCE((SELECT SUM(e2.cents) FROM exp e2), 0)
           END,
           COALESCE((SELECT SUM(e3.miles) FROM exp e3 WHERE e3.books_class = 'mileage'), 0)
    FROM gate g
  )
  SELECT 'Not tax advice'::text, 'not_the_gate'::text, brain_tax_year.year,
         l.line_order, l.line_type, l.category, l.row_count, l.amount_cents, l.miles
  FROM lines l
  ORDER BY l.line_order, l.category NULLS FIRST;
$fn$;

REVOKE ALL ON FUNCTION public.brain_tax_year(int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.brain_tax_year(int) TO authenticated, service_role;

COMMENT ON FUNCTION public.brain_tax_year(int) IS
  'Not tax advice. Labelled tax-year lines (not_the_gate) incl. miles. Never files. Plan 36.';
