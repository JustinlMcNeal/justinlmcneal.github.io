-- Permanent eBay opt-out for products we will not sell on eBay again
-- (e.g. challenge coins removed for adult-policy). Auto qty/relist/migrate
-- must skip these even if leftover listing IDs exist.

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS ebay_do_not_list boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.products.ebay_do_not_list IS
  'When true, never auto-push qty, relist, migrate-link, or cache-backfill eBay for this product.';

CREATE INDEX IF NOT EXISTS products_ebay_do_not_list_idx
  ON public.products (id)
  WHERE ebay_do_not_list = true;
