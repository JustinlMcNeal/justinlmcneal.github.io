-- ================================================================
-- KK Brain books view (brain/36-books-and-tax phase 2)
-- v_brain_books_expense_class: every expenses row classified by
--   CATEGORY-MAP.md (exclude / overhead / mileage / overhead_unmapped).
-- v_brain_true_pl: monthly labelled books total =
--   SUM(v_order_summary_plus.profit_cents) on order_date (America/New_York)
--   minus mapped overhead on expense_date.
-- report_label is the constant 'not_the_gate'. The gate stays
-- v_order_summary_plus.profit_cents (PROFIT-SOT). Do not feed this view
-- to a score or a gate.
-- No fee recompute: landed CPI, Shippo labels and marketplace fees are
-- already inside profit_cents, so Fees / Inventory / Shipping rows and any
-- 'Auto-imported from eBay Finances' or 'selling fees' rows are excluded.
-- Null profit stays null (no COALESCE to 0); null_profit_orders counts them.
-- security_invoker: callers see only what expenses / order RLS allows,
-- plus an admin-or-service guard. anon and public revoked.
-- NOT APPLIED: phase 5 applies via
--   node scripts/supabase/brain-exec-sql.mjs --file <this file>
-- Re-apply safe: CREATE OR REPLACE VIEW (column lists fixed).
-- ================================================================

CREATE OR REPLACE VIEW public.v_brain_books_expense_class
WITH (security_invoker = true)
AS
SELECT
  e.id                                            AS expense_id,
  e.expense_date,
  e.category,
  e.description,
  e.vendor,
  e.miles,
  e.mileage_rate,
  COALESCE(e.amount_cents::bigint,
           ROUND(COALESCE(e.miles, 0) * COALESCE(e.mileage_rate, 0))::bigint) AS amount_cents,
  CASE
    WHEN COALESCE(e.notes, '') ILIKE '%Auto-imported from eBay Finances%' THEN 'exclude'
    WHEN COALESCE(e.description, '') ~* 'selling fees'                   THEN 'exclude'
    WHEN e.category IN ('Fees', 'Inventory', 'Shipping')                  THEN 'exclude'
    WHEN e.category = 'Mileage'                                           THEN 'mileage'
    WHEN e.category IN ('Software', 'Platform Fees', 'Office', 'Supplies',
                        'Website / Hosting', 'Bank Fees', 'Advertising',
                        'Professional Fees', 'Phone / Internet',
                        'Travel / Meals', 'Other')                        THEN 'overhead'
    ELSE 'overhead_unmapped'
  END                                             AS books_class
FROM public.expenses e
WHERE current_user NOT IN ('anon', 'authenticated')
   OR COALESCE(public.is_admin(), false);

CREATE OR REPLACE VIEW public.v_brain_true_pl
WITH (security_invoker = true)
AS
WITH orders_m AS (
  SELECT date_trunc('month', o.order_date AT TIME ZONE 'America/New_York')::date AS month_start,
         COUNT(*)                                         AS orders,
         COUNT(*) FILTER (WHERE o.profit_cents IS NULL)   AS null_profit_orders,
         SUM(o.profit_cents)::bigint                      AS gate_profit_cents
  FROM public.v_order_summary_plus o
  WHERE o.order_date IS NOT NULL
    AND (current_user NOT IN ('anon', 'authenticated')
         OR COALESCE(public.is_admin(), false))
  GROUP BY 1
),
exp_m AS (
  SELECT date_trunc('month', c.expense_date)::date AS month_start,
         COALESCE(SUM(c.amount_cents) FILTER (WHERE c.books_class IN ('overhead', 'overhead_unmapped')), 0)::bigint AS overhead_cents,
         COALESCE(SUM(c.amount_cents) FILTER (WHERE c.books_class = 'mileage'), 0)::bigint AS mileage_cents,
         COALESCE(SUM(c.miles)        FILTER (WHERE c.books_class = 'mileage'), 0)          AS miles,
         COUNT(*) FILTER (WHERE c.books_class = 'overhead_unmapped')                        AS unmapped_rows,
         COALESCE(SUM(c.amount_cents) FILTER (WHERE c.books_class = 'exclude'), 0)::bigint  AS excluded_cents
  FROM public.v_brain_books_expense_class c
  WHERE c.expense_date IS NOT NULL
  GROUP BY 1
)
SELECT
  COALESCE(o.month_start, x.month_start)                     AS month_start,
  'not_the_gate'::text                                       AS report_label,
  COALESCE(o.orders, 0)                                      AS orders,
  COALESCE(o.null_profit_orders, 0)                          AS null_profit_orders,
  o.gate_profit_cents,
  COALESCE(x.overhead_cents, 0) + COALESCE(x.mileage_cents, 0) AS books_overhead_cents,
  COALESCE(x.overhead_cents, 0)                              AS overhead_cents,
  COALESCE(x.mileage_cents, 0)                               AS mileage_cents,
  COALESCE(x.miles, 0)                                       AS miles,
  COALESCE(x.unmapped_rows, 0)                               AS unmapped_rows,
  COALESCE(x.excluded_cents, 0)                              AS excluded_cents,
  -- null gate profit stays null (no orders in month => 0 profit by definition)
  CASE
    WHEN o.month_start IS NULL THEN 0::bigint - COALESCE(x.overhead_cents, 0) - COALESCE(x.mileage_cents, 0)
    WHEN o.gate_profit_cents IS NULL THEN NULL::bigint
    ELSE o.gate_profit_cents - COALESCE(x.overhead_cents, 0) - COALESCE(x.mileage_cents, 0)
  END                                                        AS books_total_cents
FROM orders_m o
FULL OUTER JOIN exp_m x ON x.month_start = o.month_start;

REVOKE ALL ON TABLE public.v_brain_books_expense_class FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.v_brain_true_pl FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.v_brain_books_expense_class FROM authenticated;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.v_brain_true_pl FROM authenticated;
GRANT SELECT ON TABLE public.v_brain_books_expense_class TO authenticated, service_role;
GRANT SELECT ON TABLE public.v_brain_true_pl TO authenticated, service_role;

COMMENT ON VIEW public.v_brain_true_pl IS
  'Labelled books report (not_the_gate). Gate = v_order_summary_plus.profit_cents. Not a profit source of truth. Plan 36.';
