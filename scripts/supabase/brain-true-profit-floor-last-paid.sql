-- Last paid eBay label per SKU. SELECT only.
SELECT DISTINCT ON (l.product_id)
  l.product_id AS sku,
  v.shippo_label_cost_cents AS last_paid_cents,
  v.finance_synced_at
FROM line_items_raw l
JOIN v_ebay_order_profit v ON v.stripe_checkout_session_id = l.stripe_checkout_session_id
WHERE l.product_id IS NOT NULL
  AND v.shippo_label_cost_cents IS NOT NULL
  AND v.shippo_label_cost_cents > 0
ORDER BY l.product_id, v.finance_synced_at DESC NULLS LAST;
