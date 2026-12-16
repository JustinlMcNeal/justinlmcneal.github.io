SELECT code, ebay_price_cents, price, ebay_ad_rate_pct, ebay_status
FROM products
WHERE code IN ('KK-0045', 'KK-0059', 'KK-0067', 'KK-0069', 'KK-0067-0069B')
ORDER BY code;

SELECT id, sku, lever, kind, status, is_test, before_value, after_value, experiment_id
FROM brain_price_offer_trials
WHERE sku = 'KK-0045'
ORDER BY created_at DESC
LIMIT 10;

SELECT id, sku, lever, platform, status, is_test, closed_reason
FROM brain_experiments
WHERE id = '90d1cd0e-adbd-4518-8f09-432c09516955'
   OR (sku = 'KK-0059' AND is_test = false AND status IN ('proposed', 'active'));
