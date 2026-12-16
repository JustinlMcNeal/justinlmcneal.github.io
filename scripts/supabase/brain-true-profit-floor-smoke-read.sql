SELECT code, ebay_price_cents, price, ebay_ad_rate_pct, ebay_status
FROM products
WHERE code IN ('KK-0045', 'KK-0059', 'KK-0067', 'KK-0069', 'KK-0067-0069B')
ORDER BY code;

SELECT id, sku, lever, kind, status, is_test, before_value, after_value, experiment_id, written_at
FROM brain_price_offer_trials
WHERE sku = 'KK-0045'
ORDER BY created_at DESC
LIMIT 10;
