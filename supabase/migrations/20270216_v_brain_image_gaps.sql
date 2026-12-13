-- ================================================================
-- KK Brain image-gap view (brain/29-image-pipeline phase 3)
-- v_brain_image_gaps: one row per product with the image fields
-- phase 1 confirmed (README "Phase 1 findings"):
--   products.primary_image_url, catalog_image_url, catalog_hover_url,
--   ebay_do_not_list, ebay_status
--   product_variants.preview_image_url (active variants only)
--   product_gallery_images.is_active (active gallery count)
-- Reports what is missing. It does not invent a shot type: there is no
-- role column on products, variants, or gallery (roles are job labels
-- on brain_image_jobs, phase 4). No new table.
-- ebay_do_not_list is passed through as-is (may be null). Consumers
-- must refuse unless ebay_do_not_list = false (fail closed).
-- security_invoker: callers see only what the base-table RLS allows.
-- anon and PUBLIC revoked; authenticated SELECT.
-- NOT APPLIED: phase 13 applies this with owner go via
--   node scripts/supabase/brain-exec-sql.mjs --file <this file>
-- Re-apply safe: CREATE OR REPLACE VIEW (column list is fixed).
-- ================================================================

CREATE OR REPLACE VIEW public.v_brain_image_gaps
WITH (security_invoker = true)
AS
WITH variant_gaps AS (
  SELECT
    v.product_id,
    count(*)                                                    AS active_variant_count,
    count(*) FILTER (WHERE NULLIF(btrim(v.preview_image_url), '') IS NULL)
                                                                AS variants_missing_preview
  FROM public.product_variants v
  WHERE v.is_active IS TRUE
  GROUP BY v.product_id
),
gallery AS (
  SELECT
    g.product_id,
    count(*)                                                    AS active_gallery_count
  FROM public.product_gallery_images g
  WHERE g.is_active IS TRUE
    AND NULLIF(btrim(g.url), '') IS NOT NULL
  GROUP BY g.product_id
)
SELECT
  p.id                                                          AS product_id,
  (NULLIF(btrim(p.primary_image_url), '') IS NULL)              AS missing_primary,
  (NULLIF(btrim(p.catalog_image_url), '') IS NULL)              AS missing_catalog,
  (NULLIF(btrim(p.catalog_hover_url), '') IS NULL)              AS missing_hover,
  COALESCE(vg.active_variant_count, 0)                          AS active_variant_count,
  COALESCE(vg.variants_missing_preview, 0)                      AS variants_missing_preview,
  (COALESCE(vg.variants_missing_preview, 0) > 0)                AS missing_variant_preview,
  COALESCE(ga.active_gallery_count, 0)                          AS active_gallery_count,
  p.ebay_do_not_list,
  p.ebay_status
FROM public.products p
LEFT JOIN variant_gaps vg ON vg.product_id = p.id
LEFT JOIN gallery ga      ON ga.product_id = p.id;

COMMENT ON VIEW public.v_brain_image_gaps IS
  'KK Brain image gaps (plan 29 phase 3). Per product: missing primary / catalog / hover, active variants missing preview_image_url, active gallery count, ebay_do_not_list (pass-through; refuse unless false), ebay_status. Confirmed columns only; no role column. security_invoker; admin read via base-table RLS.';

REVOKE ALL ON TABLE public.v_brain_image_gaps FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.v_brain_image_gaps FROM authenticated;
GRANT SELECT ON TABLE public.v_brain_image_gaps TO authenticated;
GRANT SELECT ON TABLE public.v_brain_image_gaps TO service_role;
