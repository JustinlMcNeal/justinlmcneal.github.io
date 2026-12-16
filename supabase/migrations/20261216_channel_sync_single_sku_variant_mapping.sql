-- 2026-12-16: drift scan zeroed 4 single-SKU eBay listings on multi-variant products (KK-0020/KK-0009/KK-0015/KK-1013).
-- Cause: cache rows had variant_id NULL (listing sku = product code, variant sku null), and the candidates view
-- joined a NULL-variant cache row to every sibling variant, so 0-stock siblings pushed qty 0.
-- Fix: resolve the listed variant (sku match or listing-create queue), join NULL-variant rows only to that variant
-- on multi-variant products, and never mark an unlisted sibling variant update_qty.

-- Single-SKU eBay listing on a multi-variant product: resolve which variant the listing sells.
-- 1) a variant whose sku equals the listing sku; 2) the variant recorded by the plan 52 listing-create
-- queue (facts.shape.variantId) for the published single listing with this eBay listing id.
-- SECURITY DEFINER so the security_invoker candidates view can read the admin-only queue.
CREATE OR REPLACE FUNCTION public.ebay_cache_listed_variant_id(p_product_id uuid, p_ebay_sku text, p_ebay_item_id text)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
  SELECT COALESCE(
    (
      SELECT pv.id FROM public.product_variants pv
       WHERE pv.product_id = p_product_id
         AND COALESCE(pv.is_active, true)
         AND NULLIF(btrim(pv.sku), '') IS NOT NULL
         AND btrim(pv.sku) = btrim(COALESCE(p_ebay_sku, ''))
       ORDER BY pv.id LIMIT 1
    ),
    (
      SELECT pv.id
        FROM public.brain_listing_create_queue q
        JOIN public.product_variants pv
          ON pv.id = CASE WHEN (q.last_result->'facts'->'shape'->>'variantId') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                          THEN (q.last_result->'facts'->'shape'->>'variantId')::uuid END
       WHERE q.product_id = p_product_id
         AND pv.product_id = p_product_id
         AND q.status = 'published'
         AND q.last_result->'facts'->'shape'->>'shape' = 'single'
         AND (NULLIF(p_ebay_item_id, '') IS NULL OR q.last_result->'steps'->'publish'->>'listing_id' = p_ebay_item_id)
       ORDER BY q.created_at DESC
       LIMIT 1
    )
  );
$fn$;

REVOKE ALL ON FUNCTION public.ebay_cache_listed_variant_id(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ebay_cache_listed_variant_id(uuid, text, text) TO authenticated, service_role;


CREATE OR REPLACE VIEW public.v_inventory_channel_sync_candidates WITH (security_invoker = true) AS
WITH variant_reserved AS (
         SELECT ir.variant_id,
            COALESCE(sum(ir.quantity), 0::bigint)::integer AS reserved_qty
           FROM inventory_reservations ir
          WHERE ir.status = 'reserved'::text AND ir.variant_id IS NOT NULL AND COALESCE(ir.is_shadow, false) = false
          GROUP BY ir.variant_id
        ), amazon_mapped AS (
         SELECT DISTINCT ON (m.kk_variant_id) m.kk_variant_id,
            al.id AS amazon_listing_id,
            al.asin AS amazon_asin,
            al.seller_sku AS amazon_seller_sku,
            al.fbm_quantity AS amazon_current_qty,
            al.fulfillment_channel AS amazon_fulfillment_channel,
            al.fba_fulfillable_quantity,
            al.listing_status AS amazon_listing_status,
            al.listing_status_buyable AS amazon_listing_buyable,
            al.last_synced_at AS amazon_last_synced_at,
            upper(COALESCE(al.fulfillment_channel, ''::text)) ~~ '%AMAZON%'::text OR upper(COALESCE(al.fulfillment_channel, ''::text)) = 'AFN'::text OR COALESCE(al.fba_fulfillable_quantity, 0) > 0 AND COALESCE(al.fbm_quantity, 0) <= 0 AS amazon_is_afn
           FROM amazon_listing_mappings m
             JOIN amazon_listings al ON al.id = m.amazon_listing_id
          WHERE m.mapping_status = 'mapped'::text AND m.kk_variant_id IS NOT NULL
          ORDER BY m.kk_variant_id, m.mapped_at DESC NULLS LAST, m.created_at DESC
        ), product_active_variants AS (
         SELECT product_variants.product_id,
            count(*)::integer AS active_variant_count
           FROM product_variants
          WHERE COALESCE(product_variants.is_active, true) = true
          GROUP BY product_variants.product_id
        ), variant_base AS (
         SELECT pv.id AS variant_id,
            p.id AS product_id,
            COALESCE(p.name, 'Unknown'::text) AS product_label,
            COALESCE(NULLIF(btrim(pv.sku), ''::text), (p.code || '-'::text) || "left"(pv.id::text, 8)) AS internal_sku,
            COALESCE(pv.stock, 0) AS on_hand_qty,
            COALESCE(vr.reserved_qty, 0) AS reserved_qty,
            GREATEST(get_channel_sync_available_qty(pv.id), 0::numeric)::integer AS available_qty_nonneg,
            get_channel_sync_available_qty(pv.id)::integer AS available_qty,
            COALESCE(pv.stock, 0) AS kk_current_qty,
            get_channel_sync_available_qty(pv.id)::integer AS kk_target_qty,
            p.ebay_listing_id,
            p.ebay_sku,
            p.ebay_offer_id,
            p.ebay_item_group_key,
            COALESCE(p.ebay_status, 'not_listed'::text) AS ebay_local_status,
            ec.ebay_item_id AS ebay_cache_item_id,
            ec.ebay_sku AS ebay_cache_sku,
            ec.current_qty AS ebay_current_qty,
            ec.available_qty AS ebay_available_qty,
            ec.listing_status AS ebay_cache_status,
            ec.last_synced_at AS ebay_cache_synced_at,
            COALESCE(ec.listing_status, p.ebay_status, 'not_listed'::text) AS ebay_listing_status,
            am.amazon_listing_id,
            am.amazon_asin,
            am.amazon_seller_sku,
            am.amazon_current_qty,
            am.amazon_fulfillment_channel,
            am.amazon_listing_status,
            am.amazon_listing_buyable,
            am.amazon_last_synced_at,
            COALESCE(am.amazon_is_afn, false) AS amazon_is_afn,
            COALESCE(pav.active_variant_count, 0) AS product_active_variant_count,
            COALESCE(pv.is_active, true) AS is_active
           FROM product_variants pv
             JOIN products p ON p.id = pv.product_id
             LEFT JOIN variant_reserved vr ON vr.variant_id = pv.id
             LEFT JOIN amazon_mapped am ON am.kk_variant_id = pv.id
             LEFT JOIN product_active_variants pav ON pav.product_id = p.id
             LEFT JOIN LATERAL ( SELECT c.id,
                    c.product_id,
                    c.variant_id,
                    c.ebay_item_id,
                    c.ebay_sku,
                    c.listing_status,
                    c.current_qty,
                    c.quantity_sold,
                    c.available_qty,
                    c.listing_url,
                    c.last_synced_at,
                    c.raw_status,
                    c.raw_payload_json,
                    c.created_at,
                    c.updated_at
                   FROM ebay_listing_inventory_cache c
                  WHERE c.product_id = p.id AND (c.variant_id = pv.id OR (c.variant_id IS NULL AND (COALESCE(pav.active_variant_count, 0) <= 1 OR public.ebay_cache_listed_variant_id(p.id, c.ebay_sku, c.ebay_item_id) = pv.id)))
                  ORDER BY (c.variant_id IS NOT NULL) DESC, c.last_synced_at DESC NULLS LAST
                 LIMIT 1) ec ON true
          WHERE COALESCE(pv.is_active, true) = true AND (COALESCE(p.is_active, true) = true OR (lower(COALESCE(p.ebay_status, ''::text)) = ANY (ARRAY['active'::text, 'published'::text])) OR am.amazon_listing_id IS NOT NULL OR NULLIF(btrim(COALESCE(p.ebay_listing_id, ''::text)), ''::text) IS NOT NULL)
        )
 SELECT variant_id,
    product_id,
    product_label,
    internal_sku,
    on_hand_qty,
    reserved_qty,
    available_qty_nonneg,
    available_qty,
    kk_current_qty,
    kk_target_qty,
    ebay_listing_id,
    ebay_sku,
    ebay_offer_id,
    ebay_item_group_key,
    ebay_local_status,
    ebay_cache_item_id,
    ebay_cache_sku,
    ebay_current_qty,
    ebay_available_qty,
    ebay_cache_status,
    ebay_cache_synced_at,
    ebay_listing_status,
    amazon_listing_id,
    amazon_asin,
    amazon_seller_sku,
    amazon_current_qty,
    amazon_fulfillment_channel,
    amazon_listing_status,
    amazon_listing_buyable,
    amazon_last_synced_at,
    amazon_is_afn,
    product_active_variant_count,
    is_active,
        CASE
            WHEN available_qty < 0 THEN 'negative_available'::text
            WHEN reserved_qty > 0 AND kk_current_qty <> kk_target_qty THEN 'align_to_available'::text
            ELSE 'no_change'::text
        END AS kk_sync_action,
        CASE
            WHEN ebay_listing_id IS NULL AND (COALESCE(ebay_local_status, 'not_listed'::text) = ANY (ARRAY['not_listed'::text, ''::text])) AND ebay_offer_id IS NULL THEN 'no_active_listing'::text
            WHEN ebay_offer_id IS NOT NULL AND ebay_listing_id IS NULL THEN 'missing_mapping'::text
            WHEN lower(COALESCE(ebay_listing_status, ''::text)) = ANY (ARRAY['ended'::text, 'out_of_stock'::text, 'withdrawn'::text, 'inactive'::text]) THEN 'ended_needs_relist'::text
            WHEN product_active_variant_count > 1 AND ebay_item_group_key IS NULL AND ebay_cache_sku IS NULL AND EXISTS (SELECT 1 FROM ebay_listing_inventory_cache sc WHERE sc.product_id = vb.product_id AND lower(COALESCE(sc.listing_status, ''::text)) <> ALL (ARRAY['ended'::text, 'withdrawn'::text, 'inactive'::text])) THEN 'not_listed_variant'::text
            WHEN ebay_item_group_key IS NOT NULL AND product_active_variant_count > 1 AND ebay_cache_sku IS NULL THEN 'unsupported_variation'::text
            WHEN ebay_listing_id IS NOT NULL AND (COALESCE(ebay_listing_status, 'not_listed'::text) <> ALL (ARRAY['not_listed'::text, 'ended'::text, 'out_of_stock'::text, 'withdrawn'::text, 'inactive'::text])) AND (ebay_current_qty IS NULL OR ebay_current_qty <> available_qty) THEN 'update_qty'::text
            WHEN ebay_listing_id IS NOT NULL AND COALESCE(ebay_listing_status, 'not_listed'::text) <> 'not_listed'::text THEN 'no_change'::text
            ELSE 'unavailable'::text
        END AS ebay_sync_action,
        CASE
            WHEN amazon_is_afn THEN 'afn_skip'::text
            WHEN amazon_listing_id IS NULL THEN 'missing_mapping'::text
            WHEN amazon_current_qty IS NOT NULL AND amazon_current_qty <> available_qty AND (lower(COALESCE(amazon_listing_status, ''::text)) = ANY (ARRAY['inactive'::text, 'suppressed'::text, 'issue'::text])) THEN 'inactive_can_update'::text
            WHEN amazon_current_qty IS NOT NULL AND amazon_current_qty <> available_qty THEN 'update_qty'::text
            WHEN amazon_listing_id IS NOT NULL THEN 'no_change'::text
            ELSE 'missing_mapping'::text
        END AS amazon_sync_action,
    array_remove(ARRAY[
        CASE
            WHEN available_qty < 0 THEN 'negative_available'::text
            ELSE NULL::text
        END,
        CASE
            WHEN reserved_qty > 0 AND kk_current_qty <> kk_target_qty THEN 'kk_uses_on_hand_not_available'::text
            ELSE NULL::text
        END,
        CASE
            WHEN ebay_offer_id IS NOT NULL AND ebay_listing_id IS NULL THEN 'ebay_mapping_incomplete'::text
            ELSE NULL::text
        END,
        CASE
            WHEN lower(COALESCE(ebay_listing_status, ''::text)) = ANY (ARRAY['ended'::text, 'out_of_stock'::text]) THEN 'ebay_listing_ended'::text
            ELSE NULL::text
        END,
        CASE
            WHEN ebay_listing_id IS NOT NULL AND (COALESCE(ebay_listing_status, 'not_listed'::text) <> ALL (ARRAY['not_listed'::text, 'ended'::text, 'out_of_stock'::text, 'withdrawn'::text, 'inactive'::text])) AND ebay_current_qty IS NULL THEN 'ebay_qty_cache_missing'::text
            ELSE NULL::text
        END,
        CASE
            WHEN ebay_item_group_key IS NOT NULL AND product_active_variant_count > 1 AND ebay_cache_sku IS NULL THEN 'ebay_unsupported_variation'::text
            ELSE NULL::text
        END,
        CASE
            WHEN amazon_is_afn THEN 'amazon_afn_skip'::text
            ELSE NULL::text
        END,
        CASE
            WHEN amazon_listing_id IS NULL AND amazon_seller_sku IS NULL THEN 'amazon_not_mapped'::text
            ELSE NULL::text
        END,
        CASE
            WHEN NOT amazon_is_afn AND amazon_current_qty IS NOT NULL AND amazon_current_qty <> available_qty THEN 'amazon_qty_mismatch'::text
            ELSE NULL::text
        END], NULL::text) AS issue_flags,
    GREATEST(amazon_last_synced_at, ebay_cache_synced_at) AS last_synced_at
   FROM variant_base vb;

-- Backfill: tie existing product-level (variant_id null) cache rows on multi-variant products to the listed variant.
CREATE TABLE IF NOT EXISTS public.backup_ebay_cache_null_variant_20261216 AS
  SELECT * FROM public.ebay_listing_inventory_cache WHERE variant_id IS NULL;
REVOKE ALL ON public.backup_ebay_cache_null_variant_20261216 FROM PUBLIC, anon, authenticated;

UPDATE public.ebay_listing_inventory_cache c
   SET variant_id = public.ebay_cache_listed_variant_id(c.product_id, c.ebay_sku, c.ebay_item_id),
       updated_at = now()
 WHERE c.variant_id IS NULL
   AND (SELECT count(*) FROM public.product_variants pv WHERE pv.product_id = c.product_id AND COALESCE(pv.is_active, true)) > 1
   AND public.ebay_cache_listed_variant_id(c.product_id, c.ebay_sku, c.ebay_item_id) IS NOT NULL;
