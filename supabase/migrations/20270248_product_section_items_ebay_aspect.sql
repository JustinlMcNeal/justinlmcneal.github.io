-- 20270248 (2026-12-15, t212u): allow plan 53 pack specifics rows in product_section_items.
-- bundleListingCreate stores copied eBay item specifics on pack shells as section 'ebay_aspect'
-- ("Name: value" rows, read back by brainListingCreateDraft buildListingAspects). The check
-- constraint only allowed description/sizing/care, so every pack_specifics write failed.
-- Site and admin renderers only show description/sizing/care, so ebay_aspect rows are not displayed.
ALTER TABLE public.product_section_items DROP CONSTRAINT IF EXISTS product_section_items_section_check;
ALTER TABLE public.product_section_items ADD CONSTRAINT product_section_items_section_check
  CHECK (section = ANY (ARRAY['description'::text, 'sizing'::text, 'care'::text, 'ebay_aspect'::text]));
