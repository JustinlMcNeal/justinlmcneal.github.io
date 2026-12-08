-- eBay markdown / sale-event control from Admin eBay Listings
-- Per-product cache of owned item_price_markdown promotion

BEGIN;

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS ebay_markdown_promo_id text,
  ADD COLUMN IF NOT EXISTS ebay_markdown_pct numeric(5, 2),
  ADD COLUMN IF NOT EXISTS ebay_markdown_ends_at timestamptz;

COMMENT ON COLUMN public.products.ebay_markdown_promo_id IS
  'eBay Marketing item_price_markdown promotion id owned by this listing (KK-managed)';
COMMENT ON COLUMN public.products.ebay_markdown_pct IS
  'Buyer markdown percent off (percentageOffItem) when in a sale event';
COMMENT ON COLUMN public.products.ebay_markdown_ends_at IS
  'When the current markdown / sale event ends (UTC)';

COMMIT;
