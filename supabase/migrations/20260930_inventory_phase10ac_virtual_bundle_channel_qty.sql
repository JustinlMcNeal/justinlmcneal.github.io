-- Phase 10AC: Virtual bundle channel qty sync
-- Marketplace available qty for live virtual parents = virtual_bundle_available
-- (not parent on-hand). Include marketplace-linked inactive KK products.

BEGIN;

-- ---------------------------------------------------------------------------
-- get_channel_sync_available_qty(variant_id)
-- Live virtual bundle parent → virtual_bundle_available; else stock − reserved.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_channel_sync_available_qty(p_variant_id uuid)
RETURNS numeric
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT CASE
    WHEN public.is_bundle_live_deduction_enabled(p_variant_id)
      AND EXISTS (
        SELECT 1
        FROM public.inventory_bundle_rules r
        WHERE r.bundle_variant_id = p_variant_id
          AND r.rule_type = 'virtual_bundle'
          AND r.is_active = true
      )
    THEN COALESCE(
      (
        SELECT s.virtual_bundle_available
        FROM public.v_inventory_bundle_summary_preview s
        WHERE s.bundle_variant_id = p_variant_id
        LIMIT 1
      ),
      0
    )::numeric
    ELSE (
      COALESCE(
        (
          SELECT COALESCE(pv.stock, 0)
          FROM public.product_variants pv
          WHERE pv.id = p_variant_id
          LIMIT 1
        ),
        0
      )
      - COALESCE(
        (
          SELECT COALESCE(SUM(ir.quantity), 0)
          FROM public.inventory_reservations ir
          WHERE ir.variant_id = p_variant_id
            AND ir.status = 'reserved'
            AND COALESCE(ir.is_shadow, false) = false
        ),
        0
      )
    )::numeric
  END;
$$;

COMMENT ON FUNCTION public.get_channel_sync_available_qty(uuid) IS
  'Phase 10AC: channel push qty — virtual_bundle_available for live virtual parents, else stock−reserved.';

GRANT EXECUTE ON FUNCTION public.get_channel_sync_available_qty(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_channel_sync_available_qty(uuid) TO service_role;

-- ---------------------------------------------------------------------------
-- list_live_virtual_bundle_parents_for_component(component_variant_id)
-- Reverse lookup for sale/admin fan-out after a component stock change.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.list_live_virtual_bundle_parents_for_component(
  p_component_variant_id uuid
)
RETURNS TABLE (
  bundle_variant_id uuid,
  product_id uuid,
  sku text,
  virtual_bundle_available numeric
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT
    r.bundle_variant_id,
    pv.product_id,
    COALESCE(NULLIF(BTRIM(pv.sku), ''), NULLIF(BTRIM(p.code), ''), r.bundle_variant_id::text) AS sku,
    public.get_channel_sync_available_qty(r.bundle_variant_id) AS virtual_bundle_available
  FROM public.inventory_bundle_rules r
  JOIN public.product_variants pv ON pv.id = r.bundle_variant_id
  JOIN public.products p ON p.id = pv.product_id
  WHERE r.component_variant_id = p_component_variant_id
    AND r.rule_type = 'virtual_bundle'
    AND r.is_active = true
    AND public.is_bundle_live_deduction_enabled(r.bundle_variant_id)
  GROUP BY r.bundle_variant_id, pv.product_id, pv.sku, p.code;
$$;

COMMENT ON FUNCTION public.list_live_virtual_bundle_parents_for_component(uuid) IS
  'Phase 10AC: live virtual bundle parents that consume this component variant.';

GRANT EXECUTE ON FUNCTION public.list_live_virtual_bundle_parents_for_component(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_live_virtual_bundle_parents_for_component(uuid) TO service_role;

-- ---------------------------------------------------------------------------
-- Replace channel sync candidates (extends Phase 7D; no DROP — dependents exist)
-- - available_qty via get_channel_sync_available_qty
-- - include inactive products when marketplace-linked
-- - active eBay listing with null qty cache → update_qty
-- ---------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.v_inventory_channel_sync_candidates AS
WITH variant_reserved AS (
  SELECT
    ir.variant_id,
    COALESCE(SUM(ir.quantity), 0)::integer AS reserved_qty
  FROM public.inventory_reservations ir
  WHERE ir.status = 'reserved'
    AND ir.variant_id IS NOT NULL
    AND COALESCE(ir.is_shadow, false) = false
  GROUP BY ir.variant_id
),
amazon_mapped AS (
  SELECT DISTINCT ON (m.kk_variant_id)
    m.kk_variant_id,
    al.id AS amazon_listing_id,
    al.asin AS amazon_asin,
    al.seller_sku AS amazon_seller_sku,
    al.fbm_quantity AS amazon_current_qty,
    al.fulfillment_channel AS amazon_fulfillment_channel,
    al.fba_fulfillable_quantity,
    al.listing_status AS amazon_listing_status,
    al.listing_status_buyable AS amazon_listing_buyable,
    al.last_synced_at AS amazon_last_synced_at,
    (
      UPPER(COALESCE(al.fulfillment_channel, '')) LIKE '%AMAZON%'
      OR UPPER(COALESCE(al.fulfillment_channel, '')) = 'AFN'
      OR (
        COALESCE(al.fba_fulfillable_quantity, 0) > 0
        AND COALESCE(al.fbm_quantity, 0) <= 0
      )
    ) AS amazon_is_afn
  FROM public.amazon_listing_mappings m
  JOIN public.amazon_listings al ON al.id = m.amazon_listing_id
  WHERE m.mapping_status = 'mapped'
    AND m.kk_variant_id IS NOT NULL
  ORDER BY m.kk_variant_id, m.mapped_at DESC NULLS LAST, m.created_at DESC
),
product_active_variants AS (
  SELECT product_id, COUNT(*)::integer AS active_variant_count
  FROM public.product_variants
  WHERE COALESCE(is_active, true) = true
  GROUP BY product_id
),
variant_base AS (
  SELECT
    pv.id AS variant_id,
    p.id AS product_id,
    COALESCE(p.name, 'Unknown') AS product_label,
    COALESCE(
      NULLIF(BTRIM(pv.sku), ''),
      p.code || '-' || LEFT(pv.id::text, 8)
    ) AS internal_sku,
    COALESCE(pv.stock, 0) AS on_hand_qty,
    COALESCE(vr.reserved_qty, 0) AS reserved_qty,
    GREATEST(public.get_channel_sync_available_qty(pv.id), 0)::integer AS available_qty_nonneg,
    public.get_channel_sync_available_qty(pv.id)::integer AS available_qty,
    COALESCE(pv.stock, 0) AS kk_current_qty,
    public.get_channel_sync_available_qty(pv.id)::integer AS kk_target_qty,
    p.ebay_listing_id,
    p.ebay_sku,
    p.ebay_offer_id,
    p.ebay_item_group_key,
    COALESCE(p.ebay_status, 'not_listed') AS ebay_local_status,
    ec.ebay_item_id AS ebay_cache_item_id,
    ec.ebay_sku AS ebay_cache_sku,
    ec.current_qty AS ebay_current_qty,
    ec.available_qty AS ebay_available_qty,
    ec.listing_status AS ebay_cache_status,
    ec.last_synced_at AS ebay_cache_synced_at,
    COALESCE(ec.listing_status, p.ebay_status, 'not_listed') AS ebay_listing_status,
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
  FROM public.product_variants pv
  JOIN public.products p ON p.id = pv.product_id
  LEFT JOIN variant_reserved vr ON vr.variant_id = pv.id
  LEFT JOIN amazon_mapped am ON am.kk_variant_id = pv.id
  LEFT JOIN product_active_variants pav ON pav.product_id = p.id
  LEFT JOIN LATERAL (
    SELECT c.*
    FROM public.ebay_listing_inventory_cache c
    WHERE c.product_id = p.id
      AND (c.variant_id = pv.id OR c.variant_id IS NULL)
    ORDER BY (c.variant_id IS NOT NULL) DESC, c.last_synced_at DESC NULLS LAST
    LIMIT 1
  ) ec ON true
  WHERE COALESCE(pv.is_active, true) = true
    AND (
      COALESCE(p.is_active, true) = true
      OR LOWER(COALESCE(p.ebay_status, '')) IN ('active', 'published')
      OR am.amazon_listing_id IS NOT NULL
      OR NULLIF(BTRIM(COALESCE(p.ebay_listing_id, '')), '') IS NOT NULL
    )
)
SELECT
  vb.*,
  CASE
    WHEN vb.available_qty < 0 THEN 'negative_available'
    WHEN vb.reserved_qty > 0 AND vb.kk_current_qty <> vb.kk_target_qty THEN 'align_to_available'
    ELSE 'no_change'
  END AS kk_sync_action,
  CASE
    WHEN vb.ebay_listing_id IS NULL
      AND COALESCE(vb.ebay_local_status, 'not_listed') IN ('not_listed', '')
      AND vb.ebay_offer_id IS NULL
      THEN 'no_active_listing'
    WHEN vb.ebay_offer_id IS NOT NULL AND vb.ebay_listing_id IS NULL
      THEN 'missing_mapping'
    WHEN LOWER(COALESCE(vb.ebay_listing_status, '')) IN ('ended', 'out_of_stock', 'withdrawn', 'inactive')
      THEN 'ended_needs_relist'
    WHEN vb.ebay_item_group_key IS NOT NULL
      AND vb.product_active_variant_count > 1
      AND vb.ebay_cache_sku IS NULL
      THEN 'unsupported_variation'
    -- Active listing: push when cache missing OR qty drift (virtual parents need this)
    WHEN vb.ebay_listing_id IS NOT NULL
      AND COALESCE(vb.ebay_listing_status, 'not_listed') NOT IN (
        'not_listed', 'ended', 'out_of_stock', 'withdrawn', 'inactive'
      )
      AND (
        vb.ebay_current_qty IS NULL
        OR vb.ebay_current_qty <> vb.available_qty
      )
      THEN 'update_qty'
    WHEN vb.ebay_listing_id IS NOT NULL
      AND COALESCE(vb.ebay_listing_status, 'not_listed') NOT IN ('not_listed')
      THEN 'no_change'
    ELSE 'unavailable'
  END AS ebay_sync_action,
  CASE
    WHEN vb.amazon_is_afn THEN 'afn_skip'
    WHEN vb.amazon_listing_id IS NULL THEN 'missing_mapping'
    WHEN vb.amazon_current_qty IS NOT NULL
      AND vb.amazon_current_qty <> vb.available_qty
      AND LOWER(COALESCE(vb.amazon_listing_status, '')) IN ('inactive', 'suppressed', 'issue')
      THEN 'inactive_can_update'
    WHEN vb.amazon_current_qty IS NOT NULL
      AND vb.amazon_current_qty <> vb.available_qty
      THEN 'update_qty'
    WHEN vb.amazon_listing_id IS NOT NULL THEN 'no_change'
    ELSE 'missing_mapping'
  END AS amazon_sync_action,
  ARRAY_REMOVE(ARRAY[
    CASE WHEN vb.available_qty < 0 THEN 'negative_available' END,
    CASE WHEN vb.reserved_qty > 0 AND vb.kk_current_qty <> vb.kk_target_qty THEN 'kk_uses_on_hand_not_available' END,
    CASE WHEN vb.ebay_offer_id IS NOT NULL AND vb.ebay_listing_id IS NULL THEN 'ebay_mapping_incomplete' END,
    CASE WHEN LOWER(COALESCE(vb.ebay_listing_status, '')) IN ('ended', 'out_of_stock') THEN 'ebay_listing_ended' END,
    CASE WHEN vb.ebay_listing_id IS NOT NULL
      AND COALESCE(vb.ebay_listing_status, 'not_listed') NOT IN ('not_listed', 'ended', 'out_of_stock', 'withdrawn', 'inactive')
      AND vb.ebay_current_qty IS NULL
      THEN 'ebay_qty_cache_missing' END,
    CASE WHEN vb.ebay_item_group_key IS NOT NULL
      AND vb.product_active_variant_count > 1
      AND vb.ebay_cache_sku IS NULL
      THEN 'ebay_unsupported_variation' END,
    CASE WHEN vb.amazon_is_afn THEN 'amazon_afn_skip' END,
    CASE WHEN vb.amazon_listing_id IS NULL AND vb.amazon_seller_sku IS NULL THEN 'amazon_not_mapped' END,
    CASE
      WHEN NOT vb.amazon_is_afn
        AND vb.amazon_current_qty IS NOT NULL
        AND vb.amazon_current_qty <> vb.available_qty
      THEN 'amazon_qty_mismatch'
    END
  ]::text[], NULL) AS issue_flags,
  GREATEST(vb.amazon_last_synced_at, vb.ebay_cache_synced_at) AS last_synced_at
FROM variant_base vb;

COMMENT ON VIEW public.v_inventory_channel_sync_candidates IS
  'Phase 10AC: channel sync candidates — live virtual parents use virtual_bundle_available; '
  'includes marketplace-linked inactive products (e.g. KK-0034B).';

ALTER VIEW public.v_inventory_channel_sync_candidates SET (security_invoker = true);

GRANT SELECT ON public.v_inventory_channel_sync_candidates TO authenticated, service_role;

COMMIT;
