-- ================================================================
-- KK Brain eBay order and finance sync - rollback
-- (brain/47-ebay-order-finance-sync phase 2)
-- Undoes supabase/migrations/20270232_ebay_order_finance_sync.sql:
--   unschedules the plan 47 poll cron (if scheduled), drops the lock and
--   relink functions and the runs/locks tables, and restores the pre-plan-47
--   v_ebay_order_profit (same columns; dependent views kept).
-- Finance session relinks are NOT reverted (rows now join their real order;
-- the old session ids joined nothing). Cron 97 schedule/timeouts are set by
-- phase 6 cron files; restore '0 6 * * *' there if needed.
-- Redeploy pre-plan-47 ebay-sync-orders / ebay-sync-finances first, since the
-- plan 47 functions call the lock helpers and write ebay_sync_runs.
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-ebay-order-finance-sync-rollback.sql
-- ================================================================

DO $rb$
BEGIN
  IF to_regclass('cron.job') IS NOT NULL THEN
    PERFORM cron.unschedule(j.jobid)
       FROM cron.job j
      WHERE j.jobname = 'ebay-sync-orders-poll-every-5m';
  END IF;
END
$rb$;

DROP FUNCTION IF EXISTS public.acquire_ebay_sync_lock(text, text);
DROP FUNCTION IF EXISTS public.release_ebay_sync_lock(text, text);
DROP FUNCTION IF EXISTS public.relink_ebay_finance_sessions();
DROP TABLE IF EXISTS public.ebay_sync_locks;
DROP TABLE IF EXISTS public.ebay_sync_runs;

-- Pre-plan-47 definition (read 2026-12-13, phase 2).
CREATE OR REPLACE VIEW public.v_ebay_order_profit
WITH (security_invoker = true)
AS
WITH sale_txn AS (
  SELECT ebay_finance_transactions.stripe_checkout_session_id,
         ebay_finance_transactions.ebay_order_id,
         ebay_finance_transactions.amount_cents AS sale_amount_cents,
         ebay_finance_transactions.total_fee_cents AS sale_fee_cents,
         ebay_finance_transactions.fee_final_value_cents,
         ebay_finance_transactions.fee_regulatory_cents,
         ebay_finance_transactions.fee_international_cents,
         ebay_finance_transactions.fee_other_cents,
         ebay_finance_transactions.fee_breakdown AS sale_fee_breakdown,
         ebay_finance_transactions.transaction_date AS finance_synced_at
    FROM public.ebay_finance_transactions
   WHERE ebay_finance_transactions.transaction_type = 'SALE'::text
), order_charges AS (
  SELECT ebay_finance_transactions.stripe_checkout_session_id,
         sum(ebay_finance_transactions.amount_cents) AS total_charge_cents,
         jsonb_agg(jsonb_build_object('transaction_id', ebay_finance_transactions.transaction_id,
                                      'amount_cents', ebay_finance_transactions.amount_cents,
                                      'fee_breakdown', ebay_finance_transactions.fee_breakdown)) AS charge_rows
    FROM public.ebay_finance_transactions
   WHERE ebay_finance_transactions.transaction_type = 'NON_SALE_CHARGE'::text
   GROUP BY ebay_finance_transactions.stripe_checkout_session_id
), item_costs AS (
  SELECT li.stripe_checkout_session_id,
         round(sum(public.order_line_cpi_usd(p.unit_cost, pv.unit_cost_override_cents::numeric, p.weight_g) * li.quantity::numeric) * 100::numeric)::integer AS product_cost_cents
    FROM public.line_items_raw li
    LEFT JOIN public.products p ON p.code = li.product_id
    LEFT JOIN public.product_variants pv ON pv.product_id = p.id AND NULLIF(TRIM(BOTH FROM li.variant), ''::text) IS NOT NULL AND lower(TRIM(BOTH FROM pv.option_value)) = lower(TRIM(BOTH FROM li.variant))
   GROUP BY li.stripe_checkout_session_id
)
SELECT o.stripe_checkout_session_id,
       o.kk_order_id,
       o.subtotal_paid_cents AS buyer_subtotal_cents,
       o.tax_cents AS buyer_tax_cents,
       o.total_paid_cents AS buyer_total_cents,
       st.sale_amount_cents,
       st.sale_fee_cents,
       st.fee_final_value_cents,
       st.fee_regulatory_cents,
       st.fee_international_cents,
       st.fee_other_cents,
       st.sale_fee_breakdown,
       st.finance_synced_at,
       COALESCE(oc.total_charge_cents, 0::bigint) AS per_order_ad_fee_cents,
       oc.charge_rows AS ad_fee_breakdown,
       CASE WHEN st.sale_amount_cents IS NOT NULL THEN st.sale_amount_cents - COALESCE(oc.total_charge_cents, 0::bigint) ELSE NULL::bigint END AS ebay_order_earnings_cents,
       CASE WHEN st.sale_amount_cents IS NOT NULL THEN st.sale_fee_cents + COALESCE(oc.total_charge_cents, 0::bigint) ELSE NULL::bigint END AS ebay_total_fee_cents,
       COALESCE(ic.product_cost_cents, 0) AS product_cost_cents,
       fs.label_cost_cents AS shippo_label_cost_cents,
       CASE
         WHEN st.sale_amount_cents IS NOT NULL AND (oc.total_charge_cents IS NOT NULL OR st.finance_synced_at < (now() - '01:00:00'::interval)) AND fs.label_cost_cents IS NOT NULL
           THEN st.sale_amount_cents - COALESCE(oc.total_charge_cents, 0::bigint) - COALESCE(ic.product_cost_cents, 0) - COALESCE(fs.label_cost_cents, 0)
         ELSE NULL::bigint
       END AS ebay_net_profit_cents,
       CASE
         WHEN st.sale_amount_cents IS NOT NULL AND oc.total_charge_cents IS NOT NULL AND fs.label_cost_cents IS NOT NULL THEN 'complete'::text
         WHEN st.sale_amount_cents IS NOT NULL AND oc.total_charge_cents IS NULL AND st.finance_synced_at >= (now() - '01:00:00'::interval) AND fs.label_cost_cents IS NOT NULL THEN 'estimated'::text
         WHEN st.sale_amount_cents IS NOT NULL AND oc.total_charge_cents IS NULL AND st.finance_synced_at < (now() - '01:00:00'::interval) AND fs.label_cost_cents IS NOT NULL THEN 'estimated_no_ad_fee'::text
         WHEN st.sale_amount_cents IS NOT NULL AND fs.label_cost_cents IS NULL THEN 'partial'::text
         WHEN st.sale_amount_cents IS NULL AND fs.label_cost_cents IS NOT NULL THEN 'pending_finances'::text
         ELSE 'missing'::text
       END AS finance_status
  FROM public.orders_raw o
  LEFT JOIN sale_txn st ON st.stripe_checkout_session_id = o.stripe_checkout_session_id
  LEFT JOIN order_charges oc ON oc.stripe_checkout_session_id = o.stripe_checkout_session_id
  LEFT JOIN item_costs ic ON ic.stripe_checkout_session_id = o.stripe_checkout_session_id
  LEFT JOIN public.fulfillment_shipments fs ON fs.stripe_checkout_session_id = o.stripe_checkout_session_id
 WHERE o.stripe_checkout_session_id ~~ 'ebay_api_%'::text OR o.stripe_checkout_session_id ~~ 'ebay_%'::text;
