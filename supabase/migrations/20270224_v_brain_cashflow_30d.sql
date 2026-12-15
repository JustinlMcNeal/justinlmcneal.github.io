-- ================================================================
-- KK Brain cashflow forecast view (brain/37-cashflow-forecast phase 2)
-- v_brain_cashflow_30d: one row, read-only 30-day cash picture.
--   cash in   = trailing 30d SUM(v_order_summary_plus.profit_cents) on
--               order_date (contribution, NOT a bank balance; PROFIT-SOT).
--   cash out  = planned parcel (parcel_plan_items status='planned', goods +
--               seller freight, CNY -> USD at latest parcel_imports
--               effective_fx_rate, fallback 7.21) + overhead tools trailing
--               30d (v_brain_books_expense_class overhead rows; tools are
--               shown, never in the gate).
--   restock bell cash_usd is reported as "suggested" only, never summed with
--   planned parcel (DOUBLE-COUNT.md).
--   safe parcel cap = min($500, 50% of trailing profit); $0 when profit is
--   null, zero, or negative. Gate distances vs $100 / $150 / $200.
-- No fee recompute: Fees / Inventory / Shipping / eBay-imported rows are
-- already excluded by v_brain_books_expense_class. personal_expenses never
-- read. v_brain_true_pl is not read here (books context only).
-- security_invoker + admin-or-service guard. anon and public revoked.
-- NOT APPLIED: phase 5 applies via
--   node scripts/supabase/brain-exec-sql.mjs --file <this file>
-- Re-apply safe: CREATE OR REPLACE VIEW (column list fixed).
-- ================================================================

CREATE OR REPLACE VIEW public.v_brain_cashflow_30d
WITH (security_invoker = true)
AS
WITH guard AS (
  SELECT (current_user NOT IN ('anon', 'authenticated')
          OR COALESCE(public.is_admin(), false)) AS ok
),
ord AS (
  SELECT COUNT(*)                                       AS orders_30d,
         COUNT(*) FILTER (WHERE o.profit_cents IS NULL) AS null_profit_orders_30d,
         SUM(o.profit_cents)::bigint                    AS trailing_profit_cents
  FROM public.v_order_summary_plus o
  CROSS JOIN guard g
  WHERE g.ok
    AND o.order_date IS NOT NULL
    AND o.order_date >= now() - interval '30 days'
),
fx AS (
  SELECT COALESCE((
           SELECT p.effective_fx_rate
           FROM public.parcel_imports p
           WHERE p.effective_fx_rate > 0
           ORDER BY p.created_at DESC
           LIMIT 1
         ), 7.21)::numeric AS cny_per_usd
),
parcel AS (
  SELECT COUNT(*)                                                         AS planned_items,
         COALESCE(SUM(i.qty), 0)::bigint                                  AS planned_qty,
         COALESCE(SUM(i.unit_price_cny * i.qty
                      + COALESCE(i.seller_freight_cny, 0)), 0)::numeric   AS planned_cny
  FROM public.parcel_plan_items i
  CROSS JOIN guard g
  WHERE g.ok AND i.status = 'planned'
),
tools AS (
  SELECT COALESCE(SUM(c.amount_cents), 0)::bigint AS tools_cents_30d,
         COUNT(*)                                 AS tools_rows_30d
  FROM public.v_brain_books_expense_class c
  CROSS JOIN guard g
  WHERE g.ok
    AND c.books_class IN ('overhead', 'overhead_unmapped')
    AND c.expense_date >= ((now() AT TIME ZONE 'America/New_York')::date - 30)
),
restock AS (
  SELECT ROUND(COALESCE((
           SELECT (n.payload ->> 'cash_usd')::numeric
           FROM public.brain_notifications n
           CROSS JOIN guard g
           WHERE g.ok
             AND n.theme = 'restock'
             AND n.dismissed_at IS NULL AND n.acted_at IS NULL
             AND (n.payload ->> 'cash_usd') ~ '^[0-9]+(\.[0-9]+)?$'
           ORDER BY n.created_at DESC
           LIMIT 1
         ), 0) * 100)::bigint AS restock_suggested_cents
),
base AS (
  SELECT o.orders_30d,
         o.null_profit_orders_30d,
         o.trailing_profit_cents,
         ROUND(o.trailing_profit_cents::numeric / 30, 2)            AS run_rate_cents_per_day,
         p.planned_items,
         p.planned_qty,
         p.planned_cny,
         f.cny_per_usd,
         ROUND(p.planned_cny / f.cny_per_usd * 100)::bigint         AS planned_parcel_cents,
         t.tools_cents_30d,
         t.tools_rows_30d,
         r.restock_suggested_cents
  FROM ord o CROSS JOIN parcel p CROSS JOIN fx f CROSS JOIN tools t CROSS JOIN restock r
)
SELECT
  now()                                                        AS as_of,
  'not_a_bank_balance'::text                                   AS report_label,
  b.orders_30d,
  b.null_profit_orders_30d,
  b.trailing_profit_cents,
  b.run_rate_cents_per_day,
  b.planned_items,
  b.planned_qty,
  b.planned_cny,
  b.cny_per_usd,
  b.planned_parcel_cents,
  b.tools_cents_30d,
  b.tools_rows_30d,
  b.restock_suggested_cents,
  (b.planned_parcel_cents + b.tools_cents_30d)                 AS cash_out_cents,
  CASE
    WHEN b.run_rate_cents_per_day IS NULL OR b.run_rate_cents_per_day <= 0 THEN NULL
    ELSE GREATEST(0, FLOOR((b.trailing_profit_cents - b.planned_parcel_cents - b.tools_cents_30d)
                           / b.run_rate_cents_per_day))::int
  END                                                          AS coverage_days,
  CASE
    WHEN b.trailing_profit_cents IS NULL OR b.trailing_profit_cents <= 0 THEN 0::bigint
    ELSE LEAST(50000::bigint, FLOOR(b.trailing_profit_cents * 0.5)::bigint)
  END                                                          AS safe_parcel_cap_cents,
  GREATEST(0, 10000 - COALESCE(b.trailing_profit_cents, 0))::bigint AS gate_100_gap_cents,
  GREATEST(0, 15000 - COALESCE(b.trailing_profit_cents, 0))::bigint AS gate_150_gap_cents,
  GREATEST(0, 20000 - COALESCE(b.trailing_profit_cents, 0))::bigint AS gate_200_gap_cents
FROM base b;

REVOKE ALL ON TABLE public.v_brain_cashflow_30d FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.v_brain_cashflow_30d FROM authenticated;
GRANT SELECT ON TABLE public.v_brain_cashflow_30d TO authenticated, service_role;

COMMENT ON VIEW public.v_brain_cashflow_30d IS
  'Plan 37 30-day cash forecast (not_a_bank_balance). Cash in = trailing 30d profit_cents contribution. Read-only; never spends or orders. Gate stays v_order_summary_plus.profit_cents.';
