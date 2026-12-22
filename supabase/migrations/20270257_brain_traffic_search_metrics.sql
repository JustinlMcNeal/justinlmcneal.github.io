-- ================================================================
-- KK Brain eBay search-only traffic metrics (Plan 67 click-formula fix)
-- Adds search_impressions (LISTING_IMPRESSION_SEARCH_RESULTS_PAGE) and
-- search_views (LISTING_VIEWS_SOURCE_SEARCH_RESULTS_PAGE) to
-- public.brain_ebay_listing_traffic so v2 click-step experiments use
-- exact search clicks & search CTR instead of TOTAL_IMPRESSION_TOTAL * CTR.
-- Idempotent. Applied via node scripts/supabase/brain-exec-sql.mjs.
-- ================================================================

ALTER TABLE public.brain_ebay_listing_traffic
  ADD COLUMN IF NOT EXISTS search_impressions integer CHECK (search_impressions IS NULL OR search_impressions >= 0),
  ADD COLUMN IF NOT EXISTS search_views       integer CHECK (search_views IS NULL OR search_views >= 0);

COMMENT ON COLUMN public.brain_ebay_listing_traffic.search_impressions IS
  'eBay Sell Analytics LISTING_IMPRESSION_SEARCH_RESULTS_PAGE (denominator of CLICK_THROUGH_RATE). NULL until backfilled.';

COMMENT ON COLUMN public.brain_ebay_listing_traffic.search_views IS
  'eBay Sell Analytics LISTING_VIEWS_SOURCE_SEARCH_RESULTS_PAGE (numerator of CLICK_THROUGH_RATE; used as clicks in Plan 67 v2 experiments). NULL until backfilled.';

COMMENT ON TABLE public.brain_ebay_listing_traffic IS
  'KK Brain eBay listing traffic (plan 44 + search metrics) from GET /sell/analytics/v1/traffic_report: TOTAL_IMPRESSION_TOTAL, LISTING_VIEWS_TOTAL, LISTING_IMPRESSION_SEARCH_RESULTS_PAGE, LISTING_VIEWS_SOURCE_SEARCH_RESULTS_PAGE, CLICK_THROUGH_RATE, SALES_CONVERSION_RATE, TRANSACTION. One Eastern day per row. listing_id maps to products.ebay_listing_id. Read-only import; changes no listing.';
