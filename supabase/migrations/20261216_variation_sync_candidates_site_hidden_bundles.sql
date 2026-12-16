-- 2026-12-16: variation qty sync candidates now include products hidden on the KK site (is_active=false)
-- whose eBay listing is active/published (bundle packs such as KK-0059B), matching v_inventory_channel_sync_candidates.
-- kk_available_qty uses get_channel_sync_available_qty so virtual bundle availability is used instead of raw stock (0).
CREATE OR REPLACE VIEW public.v_inventory_ebay_variation_sync_candidates
WITH (security_invoker = true) AS
WITH variant_reserved AS (
         SELECT ir.variant_id,
            COALESCE(sum(ir.quantity), 0::bigint)::integer AS reserved_qty
           FROM inventory_reservations ir
          WHERE ir.status = 'reserved'::text AND ir.variant_id IS NOT NULL AND COALESCE(ir.is_shadow, false) = false
          GROUP BY ir.variant_id
        ), product_active_variants AS (
         SELECT product_variants.product_id,
            count(*)::integer AS active_variant_count
           FROM product_variants
          WHERE COALESCE(product_variants.is_active, true) = true
          GROUP BY product_variants.product_id
        ), variation_base AS (
         SELECT pv.id AS variant_id,
            p.id AS product_id,
            p.code AS product_code,
            COALESCE(NULLIF(btrim(pv.sku), ''::text), (p.code || '-'::text) || "left"(pv.id::text, 8)) AS variant_sku,
            pv.option_name,
            pv.option_value,
            p.ebay_item_group_key,
            p.ebay_listing_id AS parent_ebay_listing_id,
            COALESCE(p.ebay_status, 'not_listed'::text) AS parent_local_status,
            GREATEST(get_channel_sync_available_qty(pv.id), 0::numeric)::integer AS kk_available_qty,
            get_channel_sync_available_qty(pv.id)::integer AS kk_available_qty_raw,
            COALESCE(pav.active_variant_count, 0) AS product_active_variant_count,
            "left"(regexp_replace(upper(COALESCE(pv.option_value, ''::text)), '[^A-Z0-9]'::text, ''::text, 'g'::text), 6) AS option_suffix,
            COALESCE(NULLIF(btrim(pv.sku), ''::text),
                CASE
                    WHEN "left"(regexp_replace(upper(COALESCE(pv.option_value, ''::text)), '[^A-Z0-9]'::text, ''::text, 'g'::text), 6) <> ''::text THEN (p.code || '-'::text) || "left"(regexp_replace(upper(COALESCE(pv.option_value, ''::text)), '[^A-Z0-9]'::text, ''::text, 'g'::text), 6)
                    ELSE NULL::text
                END) AS expected_ebay_sku
           FROM product_variants pv
             JOIN products p ON p.id = pv.product_id
             LEFT JOIN variant_reserved vr ON vr.variant_id = pv.id
             LEFT JOIN product_active_variants pav ON pav.product_id = p.id
          WHERE COALESCE(pv.is_active, true) = true AND (COALESCE(p.is_active, true) = true OR lower(COALESCE(p.ebay_status, ''::text)) = ANY (ARRAY['active'::text, 'published'::text])) AND p.ebay_item_group_key IS NOT NULL AND btrim(p.ebay_item_group_key) <> ''::text AND COALESCE(pav.active_variant_count, 0) > 1
        ), cache_matches AS (
         SELECT vb.variant_id,
            c.id AS cache_row_id,
            c.ebay_sku AS cache_ebay_sku,
            c.current_qty AS ebay_child_qty,
            c.listing_status AS child_listing_status,
            NULLIF(btrim(c.raw_payload_json ->> 'offerId'::text), ''::text) AS child_offer_id,
            c.last_synced_at AS cache_last_synced_at,
            NOT c.variant_id IS DISTINCT FROM vb.variant_id AS matched_by_variant_id,
            c.ebay_sku = vb.expected_ebay_sku AS matched_by_expected_sku
           FROM variation_base vb
             LEFT JOIN ebay_listing_inventory_cache c ON c.product_id = vb.product_id AND (c.variant_id = vb.variant_id OR vb.expected_ebay_sku IS NOT NULL AND c.ebay_sku = vb.expected_ebay_sku OR NULLIF(btrim(vb.variant_sku), ''::text) IS NOT NULL AND c.ebay_sku = NULLIF(btrim(vb.variant_sku), ''::text))
        ), cache_agg AS (
         SELECT cache_matches.variant_id,
            count(cache_matches.cache_row_id)::integer AS match_count,
            max(cache_matches.cache_ebay_sku) FILTER (WHERE cache_matches.cache_row_id IS NOT NULL) AS cache_ebay_sku,
            max(cache_matches.ebay_child_qty) FILTER (WHERE cache_matches.cache_row_id IS NOT NULL) AS ebay_child_qty,
            max(cache_matches.child_listing_status) FILTER (WHERE cache_matches.cache_row_id IS NOT NULL) AS child_listing_status,
            max(cache_matches.child_offer_id) FILTER (WHERE cache_matches.cache_row_id IS NOT NULL) AS child_offer_id,
            max(cache_matches.cache_last_synced_at) FILTER (WHERE cache_matches.cache_row_id IS NOT NULL) AS cache_last_synced_at,
            bool_or(cache_matches.matched_by_variant_id) AS has_variant_id_match,
            bool_or(cache_matches.matched_by_expected_sku) AS has_expected_sku_match
           FROM cache_matches
          GROUP BY cache_matches.variant_id
        ), classified AS (
         SELECT vb.variant_id,
            vb.product_id,
            vb.product_code,
            vb.variant_sku,
            vb.option_name,
            vb.option_value,
            vb.ebay_item_group_key,
            vb.parent_ebay_listing_id,
            vb.parent_local_status,
            vb.kk_available_qty,
            vb.kk_available_qty_raw,
            vb.product_active_variant_count,
            vb.option_suffix,
            vb.expected_ebay_sku,
            ca.match_count,
                CASE
                    WHEN ca.match_count = 1 THEN ca.cache_ebay_sku
                    ELSE NULL::text
                END AS cache_ebay_sku,
                CASE
                    WHEN ca.match_count = 1 THEN ca.ebay_child_qty
                    ELSE NULL::integer
                END AS ebay_child_qty,
                CASE
                    WHEN ca.match_count = 1 THEN ca.child_listing_status
                    ELSE NULL::text
                END AS child_listing_status,
                CASE
                    WHEN ca.match_count = 1 THEN ca.child_offer_id
                    ELSE NULL::text
                END AS child_offer_id,
            ca.cache_last_synced_at,
            ca.has_variant_id_match,
            ca.has_expected_sku_match,
                CASE
                    WHEN vb.expected_ebay_sku IS NULL OR btrim(vb.expected_ebay_sku) = ''::text OR vb.parent_ebay_listing_id IS NULL OR btrim(vb.parent_ebay_listing_id) = ''::text THEN 'variation_mapping_missing'::text
                    WHEN (lower(vb.parent_local_status) = ANY (ARRAY['ended'::text, 'withdrawn'::text, 'inactive'::text, 'out_of_stock'::text])) OR ca.match_count = 1 AND (lower(COALESCE(ca.child_listing_status, ''::text)) = ANY (ARRAY['ended'::text, 'withdrawn'::text, 'inactive'::text, 'out_of_stock'::text])) THEN 'variation_parent_inactive'::text
                    WHEN ca.match_count > 1 THEN 'variation_mapping_ambiguous'::text
                    WHEN ca.match_count = 0 OR ca.cache_ebay_sku IS NULL THEN 'variation_qty_cache_missing'::text
                    WHEN ca.child_offer_id IS NULL OR btrim(ca.child_offer_id) = ''::text THEN 'variation_child_offer_missing'::text
                    WHEN ca.ebay_child_qty IS NOT NULL AND ca.ebay_child_qty = vb.kk_available_qty THEN 'variation_no_change'::text
                    WHEN ca.ebay_child_qty IS NOT NULL AND ca.ebay_child_qty <> vb.kk_available_qty THEN 'variation_update_qty'::text
                    WHEN vb.kk_available_qty <= 0 THEN 'variation_manual'::text
                    ELSE 'variation_manual'::text
                END AS candidate_state,
                CASE
                    WHEN vb.expected_ebay_sku IS NULL OR btrim(vb.expected_ebay_sku) = ''::text OR vb.parent_ebay_listing_id IS NULL THEN 'missing_group_or_parent_listing_or_expected_sku'::text
                    WHEN lower(vb.parent_local_status) = ANY (ARRAY['ended'::text, 'withdrawn'::text, 'inactive'::text, 'out_of_stock'::text]) THEN 'parent_listing_inactive'::text
                    WHEN ca.match_count > 1 THEN 'multiple_cache_rows_match_variant'::text
                    WHEN ca.match_count = 0 THEN 'no_child_cache_row'::text
                    WHEN ca.child_offer_id IS NULL OR btrim(ca.child_offer_id) = ''::text THEN 'child_offer_id_missing_in_cache_payload'::text
                    WHEN ca.ebay_child_qty IS NOT NULL AND ca.ebay_child_qty = vb.kk_available_qty THEN 'ebay_qty_matches_kk_available'::text
                    WHEN ca.ebay_child_qty IS NOT NULL AND ca.ebay_child_qty <> vb.kk_available_qty THEN 'ebay_qty_differs_from_kk_available'::text
                    WHEN vb.kk_available_qty <= 0 THEN 'kk_available_not_positive'::text
                    ELSE 'unclassified_variation_state'::text
                END AS candidate_reason
           FROM variation_base vb
             LEFT JOIN cache_agg ca ON ca.variant_id = vb.variant_id
        )
 SELECT product_id,
    variant_id,
    product_code,
    variant_sku,
    option_name,
    option_value,
    ebay_item_group_key,
    parent_ebay_listing_id,
    expected_ebay_sku,
    cache_ebay_sku,
    child_offer_id,
    child_listing_status,
    kk_available_qty,
    ebay_child_qty,
    ebay_child_qty - kk_available_qty AS qty_delta,
    candidate_state,
    candidate_reason,
    candidate_state = ANY (ARRAY['variation_update_qty'::text, 'variation_qty_cache_missing'::text]) AS is_actionable,
    candidate_state = 'variation_qty_cache_missing'::text OR cache_last_synced_at IS NULL OR cache_last_synced_at < (now() - '7 days'::interval) AS requires_cache_refresh,
        CASE
            WHEN candidate_state = ANY (ARRAY['variation_mapping_missing'::text, 'variation_mapping_ambiguous'::text, 'variation_child_offer_missing'::text, 'variation_parent_inactive'::text, 'variation_manual'::text]) THEN 'none'::text
            WHEN match_count = 1 AND has_variant_id_match AND has_expected_sku_match THEN 'high'::text
            WHEN match_count = 1 AND (has_variant_id_match OR has_expected_sku_match) THEN 'medium'::text
            WHEN match_count = 1 THEN 'low'::text
            ELSE 'none'::text
        END AS mapping_confidence,
    cache_last_synced_at,
    product_active_variant_count
   FROM classified;
