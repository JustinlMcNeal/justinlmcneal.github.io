-- Unlabeled eBay finance-complete orders. SELECT only. No buyer names.
SELECT
  count(*) FILTER (WHERE finance_status IN ('complete', 'estimated_no_ad_fee')) AS settled_like,
  count(*) FILTER (
    WHERE finance_status IN ('complete', 'estimated_no_ad_fee')
      AND COALESCE(shippo_label_cost_cents, 0) <= 0
  ) AS settled_label_unknown
FROM v_ebay_order_profit
WHERE finance_synced_at >= now() - interval '90 days';

SELECT kk_order_id, finance_status, shippo_label_cost_cents, ebay_net_profit_cents
FROM v_ebay_order_profit
WHERE kk_order_id = 'EBAY-19-15559-32899';
