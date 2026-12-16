-- Plan 65 dry floor audit. SELECT only. No writes.
WITH active AS (
  SELECT
    p.id,
    p.code,
    p.ebay_sku,
    p.ebay_price_cents,
    COALESCE(p.ebay_ad_rate_pct, 0) AS ad_pct,
    p.unit_cost,
    p.weight_g,
    p.ebay_do_not_list,
    p.site_only_backorder
  FROM products p
  WHERE p.ebay_status = 'active'
    AND COALESCE(p.ebay_sku, p.code) IS NOT NULL
),
variant_cost AS (
  SELECT
    v.product_id,
    MAX(v.unit_cost_override_cents) FILTER (WHERE v.is_active IS DISTINCT FROM false AND v.unit_cost_override_cents IS NOT NULL) AS max_override_cents
  FROM product_variants v
  GROUP BY v.product_id
),
labels AS (
  SELECT sku, avg_label_cents
  FROM v_brain_label_cost
  WHERE avg_label_cents IS NOT NULL AND avg_label_cents > 0
)
SELECT
  a.code,
  a.ebay_sku,
  a.ebay_price_cents,
  a.ad_pct,
  a.unit_cost,
  a.weight_g,
  a.ebay_do_not_list,
  a.site_only_backorder,
  vc.max_override_cents,
  GREATEST(COALESCE(lc.avg_label_cents, 0), COALESCE(ls.avg_label_cents, 0)) AS paid_label_cents
FROM active a
LEFT JOIN variant_cost vc ON vc.product_id = a.id
LEFT JOIN labels lc ON lc.sku = a.code
LEFT JOIN labels ls ON ls.sku = a.ebay_sku
ORDER BY a.code;
