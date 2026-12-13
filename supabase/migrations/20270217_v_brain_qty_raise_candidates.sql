-- ================================================================
-- KK Brain qty raise candidates (brain/30-restock-raise-acts phase 2)
-- v_brain_qty_raise_candidates: one row per active eBay-listed variant
-- where admin sellable qty is above the cached eBay qty.
-- Sources (README "Phase 1 findings"):
--   v_inventory_channel_sync_candidates  keys product_id / variant_id,
--     sellable = available_qty_nonneg (get_channel_sync_available_qty,
--     which already covers virtual-bundle parents). That view has no
--     bundle-rule column and no code column; neither is used or summed.
--   products.ebay_do_not_list   fail closed: only IS FALSE passes
--     (true and null are excluded).
--   products.site_only_backorder  true is excluded (plan 17).
--   v_ebay_listing_workspace.sold_qty_30d  AS sold_30d (left join).
-- Ended statuses (ended, out_of_stock, withdrawn, inactive) and
-- not_listed are excluded; those are relist proposals, not raises.
-- Unknown eBay qty (cache null) is excluded, not treated as 0.
-- Read-only proposal source. brain-safe-act recomputes at confirm and
-- still runs the do-not-list, backorder guard, policy, and live
-- deduction checks itself. No new table.
-- security_invoker: callers see only what base-table RLS allows.
-- anon and PUBLIC revoked; authenticated SELECT.
-- NOT APPLIED: phase 12 applies this with owner go via
--   node scripts/supabase/brain-exec-sql.mjs --file <this file>
-- Re-apply safe: CREATE OR REPLACE VIEW (column list is fixed).
-- ================================================================

CREATE OR REPLACE VIEW public.v_brain_qty_raise_candidates
WITH (security_invoker = true)
AS
SELECT
  c.variant_id,
  c.product_id,
  c.product_label,
  c.internal_sku,
  c.available_qty_nonneg                                        AS sellable_qty,
  c.ebay_current_qty                                            AS ebay_qty,
  (c.available_qty_nonneg - c.ebay_current_qty)                 AS raise_gap,
  c.ebay_listing_id,
  c.ebay_sku,
  c.ebay_offer_id,
  c.ebay_item_group_key,
  c.ebay_cache_item_id,
  c.ebay_cache_sku,
  c.ebay_listing_status,
  c.ebay_cache_synced_at,
  c.ebay_sync_action,
  c.product_active_variant_count,
  (c.ebay_item_group_key IS NOT NULL AND c.product_active_variant_count > 1)
                                                                AS is_variation_child,
  p.ebay_do_not_list,
  p.site_only_backorder,
  w.sold_qty_30d                                                AS sold_30d
FROM public.v_inventory_channel_sync_candidates c
JOIN public.products p
  ON p.id = c.product_id
LEFT JOIN public.v_ebay_listing_workspace w
  ON w.product_id = c.product_id
WHERE c.is_active IS TRUE
  AND NULLIF(btrim(COALESCE(c.ebay_listing_id, '')), '') IS NOT NULL
  AND lower(COALESCE(c.ebay_listing_status, 'not_listed')) <> ALL (
        ARRAY['not_listed', 'ended', 'out_of_stock', 'withdrawn', 'inactive']
      )
  AND c.ebay_current_qty IS NOT NULL
  AND c.available_qty_nonneg IS NOT NULL
  AND c.available_qty_nonneg > c.ebay_current_qty
  AND p.ebay_do_not_list IS FALSE
  AND p.site_only_backorder IS NOT TRUE
  -- Admin-only read (plan 30 phase 12 RLS audit): a signed-in non-admin sees 0 rows. The service role
  -- (brain-safe-act / brain-ebay-pulse) keeps full access.
  AND (COALESCE(public.is_admin(), false) OR auth.role() = 'service_role');

COMMENT ON VIEW public.v_brain_qty_raise_candidates IS
  'KK Brain qty raise candidates (plan 30 phase 2). Active eBay-listed variants where available_qty_nonneg (sync candidates view, virtual bundles included) is above the cached eBay qty. ebay_do_not_list IS FALSE only; site_only_backorder true excluded; ended statuses excluded. sold_30d = v_ebay_listing_workspace.sold_qty_30d. Proposal source only; brain-safe-act recomputes at confirm. security_invoker.';

REVOKE ALL ON TABLE public.v_brain_qty_raise_candidates FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.v_brain_qty_raise_candidates FROM authenticated;
GRANT SELECT ON TABLE public.v_brain_qty_raise_candidates TO authenticated;
GRANT SELECT ON TABLE public.v_brain_qty_raise_candidates TO service_role;
