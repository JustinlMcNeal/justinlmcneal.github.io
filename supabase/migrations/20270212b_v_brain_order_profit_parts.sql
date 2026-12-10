-- 20270212b_v_brain_order_profit_parts.sql
--
-- Plan brain/25-profit-sot-audit, phase 5. Parts view for the profit SOT tie-out.
--
-- One row per stripe_checkout_session_id. profit_cents is v_order_summary_plus.profit_cents
-- (the only profit figure). The other columns are components that explain the tie-out.
-- They are NOT a second total, and multi-line orders are not prorated.
--
-- stripe_fee_cents is always NULL: no Stripe fee is stored anywhere in the repo
-- (see README "Phase 1 findings"). Do not invent 2.9% + $0.30.
--
-- Security: security_invoker = true. No anon. SELECT for authenticated and service_role.
-- Runs after 20270212_v_order_summary_estimated_null.sql, which recreates v_order_summary_plus.
-- Not applied by the phase 5 worker. Phase 12 applies it with
--   node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270212b_v_brain_order_profit_parts.sql

DROP VIEW IF EXISTS public.v_brain_order_profit_parts;

CREATE VIEW public.v_brain_order_profit_parts
WITH (security_invoker = true) AS
WITH lines AS (
  SELECT
    li.stripe_checkout_session_id,
    COUNT(*)::integer                                        AS line_count,
    SUM(COALESCE(li.quantity, 0))::integer                   AS unit_count,
    array_agg(DISTINCT li.product_id ORDER BY li.product_id)
      FILTER (WHERE li.product_id IS NOT NULL)               AS product_codes
  FROM public.line_items_raw li
  GROUP BY li.stripe_checkout_session_id
)
SELECT
  sp.stripe_checkout_session_id,
  sp.order_date,
  CASE
    WHEN sp.stripe_checkout_session_id LIKE 'ebay_%'    THEN 'ebay'
    WHEN sp.stripe_checkout_session_id LIKE 'amazon_%'  THEN 'amazon'
    WHEN sp.stripe_checkout_session_id LIKE 'cs_live_%'
      OR sp.stripe_checkout_session_id LIKE 'cs_test_%' THEN 'site'
    ELSE 'other'
  END                                                        AS channel,
  CASE
    WHEN sp.stripe_checkout_session_id LIKE 'ebay_%'   THEN ep.finance_status
    WHEN sp.stripe_checkout_session_id LIKE 'amazon_%' THEN ap.finance_status
    ELSE NULL
  END                                                        AS finance_status,

  -- SOT: the view column, never recomputed here.
  sp.profit_cents,

  -- Components (explain the number; not a second total).
  CASE
    WHEN sp.stripe_checkout_session_id LIKE 'ebay_%'
      THEN ep.ebay_order_earnings_cents
    WHEN sp.stripe_checkout_session_id LIKE 'amazon_%'
      THEN ap.amazon_order_earnings_cents
    ELSE f.total_paid_cents - COALESCE(f.refund_amount_cents, 0)
  END                                                        AS earnings_cents,
  CASE
    WHEN sp.stripe_checkout_session_id LIKE 'ebay_%'
      THEN ep.sale_fee_cents
    WHEN sp.stripe_checkout_session_id LIKE 'amazon_%'
      THEN ap.amazon_total_fee_cents
    ELSE NULL
  END                                                        AS sale_fee_cents,
  CASE
    WHEN sp.stripe_checkout_session_id LIKE 'ebay_%'
      THEN ep.per_order_ad_fee_cents
    ELSE NULL
  END                                                        AS per_order_ad_fee_cents,
  sp.label_cost_cents                                        AS label_cost_cents,
  sp.label_status,
  sp.product_cost_total_cents                                AS landed_cpi_cents,
  NULL::integer                                              AS stripe_fee_cents,

  sp.refund_status,
  sp.refund_reason,
  sp.refund_amount_cents,
  COALESCE(l.line_count, 0)                                  AS line_count,
  COALESCE(l.unit_count, 0)                                  AS unit_count,
  l.product_codes
FROM public.v_order_summary_plus sp
LEFT JOIN public.v_order_financials   f  USING (stripe_checkout_session_id)
LEFT JOIN public.v_ebay_order_profit  ep USING (stripe_checkout_session_id)
LEFT JOIN public.v_amazon_order_profit ap USING (stripe_checkout_session_id)
LEFT JOIN lines l                        USING (stripe_checkout_session_id);

COMMENT ON VIEW public.v_brain_order_profit_parts IS
  'Plan 25 parts view. One row per session. profit_cents = v_order_summary_plus.profit_cents (SOT). Components explain the tie-out and are not a second total. stripe_fee_cents is always NULL (not stored). Multi-line orders are not prorated.';

REVOKE ALL ON public.v_brain_order_profit_parts FROM anon;
REVOKE ALL ON public.v_brain_order_profit_parts FROM PUBLIC;
GRANT SELECT ON public.v_brain_order_profit_parts TO authenticated, service_role;
