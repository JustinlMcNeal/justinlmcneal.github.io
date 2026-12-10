-- KK Brain plan 25 (profit-sot-audit) phase 4: estimated-status view fix
-- Defect D3 (docs/plans/brain/25-profit-sot-audit/DEFECTS.md).
--
-- Before: v_order_summary_plus.profit_cents was
--   COALESCE(ebay arm, amazon arm, f.profit_cents).
-- COALESCE skips null, so an eBay session with finance_status = 'estimated'
-- (ebay arm null) fell through to fee-blind v_order_financials.profit_cents.
--
-- After: an outer CASE returns NULL when ep.finance_status = 'estimated', so the
-- fee-blind fallback is never used for estimated eBay sessions. The estimated
-- row counts as pending, not as a profit figure.
--
-- Unchanged: eBay 'complete' / 'estimated_no_ad_fee' still use
-- ebay_net_profit_cents; Amazon 'complete' / 'partial' still use
-- amazon_net_profit_cents; all other rows keep the same precedence. No fee math
-- change, no Stripe column, columns and column order identical to 20260822.
--
-- CREATE OR REPLACE (not DROP) keeps dependents and existing grants. Phase 1
-- recorded the current repo state from 20261103_security_phase3_security_invoker_views.sql:
-- security_invoker = true, SELECT to authenticated + service_role, no anon.
-- CREATE OR REPLACE VIEW resets view reloptions, so the existing invoker
-- setting is re-applied below (restore, not a new option). The 20260822 anon
-- grant is NOT restored because 20261103 already revoked it.
--
-- Shipments: phase 1 found fulfillment_shipments is one row per session
-- (upsert onConflict stripe_checkout_session_id), so no label aggregation here.
--
-- Do not edit 20260822 in place. Apply only in phase 12 via
-- node scripts/supabase/brain-exec-sql.mjs --file <this file>.

BEGIN;

CREATE OR REPLACE VIEW public.v_order_summary_plus AS
SELECT
  s.*,
  f.product_cost_total_cents,
  f.label_cost_cents,
  f.label_status,
  CASE
    -- Estimated eBay finances: no fee-blind fallthrough. Pending (NULL).
    WHEN ep.finance_status = 'estimated' THEN NULL
    ELSE COALESCE(
      CASE
        WHEN ep.finance_status IN ('complete', 'estimated_no_ad_fee')
        THEN ep.ebay_net_profit_cents::integer
      END,
      CASE
        WHEN ap.finance_status IN ('complete', 'partial')
        THEN ap.amazon_net_profit_cents
      END,
      f.profit_cents
    )
  END                            AS profit_cents,
  f.refund_status,
  f.refund_reason,
  f.refund_amount_cents
FROM public.v_order_summary s
LEFT JOIN public.v_order_financials f USING (stripe_checkout_session_id)
LEFT JOIN public.v_ebay_order_profit ep USING (stripe_checkout_session_id)
LEFT JOIN public.v_amazon_order_profit ap USING (stripe_checkout_session_id);

-- Restore the security state phase 1 recorded (20261103), unchanged.
ALTER VIEW public.v_order_summary_plus SET (security_invoker = true);
REVOKE ALL ON public.v_order_summary_plus FROM anon;
GRANT SELECT ON public.v_order_summary_plus TO authenticated, service_role;

COMMENT ON VIEW public.v_order_summary_plus IS
  'Orders profit SOT (plan 25). profit_cents is NULL for eBay finance_status = estimated (no fallthrough to v_order_financials).';

COMMIT;
