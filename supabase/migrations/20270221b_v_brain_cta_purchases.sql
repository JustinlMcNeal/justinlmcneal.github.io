-- ================================================================
-- KK Brain CTA coupon purchase view (brain/34-cta-ab-rotation phase 2)
--
-- NOT APPLIED. Apply only in gated phase 5 via
--   node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270221b_v_brain_cta_purchases.sql
-- Never supabase db push.
--
-- One row per ISO week (Monday, UTC) and coupon code (upper-cased): site orders from
-- orders_raw where coupon_code_used is set. This is the only purchase signal; there is
-- no scan-to-order join (cohort attribution, ATTRIBUTION.md). THANKS- codes are
-- excluded. is_direct15 marks today's control offer (case-insensitive). No name,
-- email, phone, address, session or order id is selected. Read-only; promotions is
-- not touched. security_invoker; admin / service role only; anon / PUBLIC revoked.
-- Re-apply safe: CREATE OR REPLACE VIEW.
-- ================================================================

CREATE OR REPLACE VIEW public.v_brain_cta_purchases
WITH (security_invoker = true) AS
SELECT date_trunc('week', o.order_date AT TIME ZONE 'UTC')::date     AS week_start,
       upper(btrim(o.coupon_code_used))                              AS coupon_code,
       (upper(btrim(o.coupon_code_used)) = 'DIRECT15')               AS is_direct15,
       count(*)::int                                                 AS orders,
       COALESCE(sum(o.total_paid_cents), 0)::bigint                  AS revenue_cents,
       COALESCE(sum(o.order_savings_code_cents), 0)::bigint          AS code_savings_cents,
       min(o.order_date)                                             AS first_order_at,
       max(o.order_date)                                             AS last_order_at
FROM public.orders_raw o
WHERE o.coupon_code_used IS NOT NULL
  AND btrim(o.coupon_code_used) <> ''
  AND upper(btrim(o.coupon_code_used)) NOT LIKE 'THANKS-%'
  AND o.order_date IS NOT NULL
  AND (COALESCE(public.is_admin(), false) OR auth.role() = 'service_role')
GROUP BY 1, 2, 3;

COMMENT ON VIEW public.v_brain_cta_purchases IS
  'KK Brain plan 34: site orders per ISO week and coupon code (THANKS- excluded, no PII). Cohort purchase signal for CTA tests. Read-only.';

REVOKE ALL ON public.v_brain_cta_purchases FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_brain_cta_purchases TO authenticated, service_role;
