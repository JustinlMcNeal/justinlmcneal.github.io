-- Plan 65 smoke snapshot. SELECT only.
SELECT code, ebay_sku, ebay_price_cents, ebay_ad_rate_pct, ebay_status, ebay_do_not_list
FROM products
WHERE code IN ('KK-0059', 'KK-0067', 'KK-0069', 'KK-0067-0069B')
   OR ebay_sku IN ('KK-0059', 'KK-0067', 'KK-0069', 'KK-0067-0069B');

SELECT sku, lever, platform, status, is_test, started_at, window_ends_at
FROM brain_experiments
WHERE status IN ('proposed', 'active')
  AND is_test = false
ORDER BY sku, started_at;
