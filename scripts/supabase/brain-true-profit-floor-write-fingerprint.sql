-- Plan 65 dry-run fingerprint. SELECT only.
SELECT
  (SELECT count(*) FROM brain_price_offer_trials) AS trials,
  (SELECT count(*) FROM brain_price_offer_champions) AS champions,
  (SELECT count(*) FROM brain_experiments) AS experiments,
  (SELECT count(*) FROM brain_decisions) AS decisions,
  (SELECT count(*) FROM brain_act_log) AS acts,
  (SELECT md5(string_agg(code || ':' || coalesce(ebay_price_cents::text, '') || ':' || coalesce(ebay_ad_rate_pct::text, '') || ':' || coalesce(price::text, ''), ',' ORDER BY code))
     FROM products WHERE ebay_status = 'active') AS ebay_price_fingerprint;
