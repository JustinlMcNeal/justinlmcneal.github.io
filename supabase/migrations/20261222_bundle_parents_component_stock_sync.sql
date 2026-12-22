-- Bundle component stock change -> enqueue dependent live virtual bundles for eBay channel qty sync.
-- Why: sale hold/release already fan out to bundle parents (phase 10AC), but a plain stock edit on a
-- component (admin adjust, parcel receive, manual correction) only reached bundles via the 15-minute
-- drift scan. This trigger enqueues each live virtual bundle parent whose eBay qty differs from its
-- component-derived sellable (v_inventory_channel_sync_candidates.available_qty_nonneg).
-- The existing worker (process-sale-channel-sync-queue, every 2 min) does the eBay write with all
-- existing gates (do-not-list, site-only backorder, ended listings, raise caps). Never writes stock.

CREATE OR REPLACE FUNCTION public.enqueue_bundle_parents_on_component_stock_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
BEGIN
  BEGIN
    INSERT INTO public.inventory_sale_sync_queue (
      source_channel, target_channels, product_id, variant_id, available_qty,
      external_order_id, external_line_id, push_idempotency_key, sync_context, metadata
    )
    SELECT 'kk', ARRAY['ebay']::text[], c.product_id, c.variant_id, c.available_qty_nonneg,
           'bundle_component_stock:' || NEW.id::text,
           c.variant_id::text,
           'bundle_component_stock:' || NEW.id::text || ':' || c.variant_id::text || ':'
             || c.available_qty_nonneg::text || ':' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISSUS'),
           jsonb_build_object('trigger_source', 'component_stock_change',
                              'trigger_reference_type', 'virtual_bundle_parent',
                              'trigger_reference_id', NEW.id::text),
           jsonb_build_object('plan', 'brain/48', 'component_variant_id', NEW.id,
                              'component_stock_old', OLD.stock, 'component_stock_new', NEW.stock,
                              'direction', CASE WHEN c.available_qty_nonneg < c.ebay_current_qty THEN 'lower' ELSE 'raise' END,
                              'drift_ebay_qty', c.ebay_current_qty, 'drift_sellable', c.available_qty_nonneg)
      FROM public.list_live_virtual_bundle_parents_for_component(NEW.id) bp
      JOIN public.v_inventory_channel_sync_candidates c ON c.variant_id = bp.bundle_variant_id
      JOIN public.products p ON p.id = c.product_id
     WHERE c.is_active IS TRUE
       AND NULLIF(btrim(COALESCE(c.ebay_listing_id, '')), '') IS NOT NULL
       AND lower(COALESCE(c.ebay_listing_status, 'not_listed')) <> ALL (
             ARRAY['not_listed', 'ended', 'out_of_stock', 'withdrawn', 'inactive'])
       AND c.ebay_current_qty IS NOT NULL
       AND c.available_qty_nonneg IS NOT NULL
       AND c.available_qty_nonneg <> c.ebay_current_qty
       AND p.ebay_do_not_list IS FALSE
       AND p.site_only_backorder IS NOT TRUE
       AND NOT EXISTS (
             SELECT 1 FROM public.inventory_sale_sync_queue q
              WHERE q.variant_id = c.variant_id
                AND q.status IN ('pending', 'processing'));
  EXCEPTION WHEN OTHERS THEN
    -- Never block a stock change because the enqueue failed; the drift scan still catches it.
    RAISE WARNING 'enqueue_bundle_parents_on_component_stock_change failed for %: %', NEW.id, SQLERRM;
  END;
  RETURN NEW;
END;
$fn$;

REVOKE ALL ON FUNCTION public.enqueue_bundle_parents_on_component_stock_change() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_bundle_parents_component_stock_change ON public.product_variants;
CREATE TRIGGER trg_bundle_parents_component_stock_change
AFTER UPDATE OF stock ON public.product_variants
FOR EACH ROW
WHEN (OLD.stock IS DISTINCT FROM NEW.stock)
EXECUTE FUNCTION public.enqueue_bundle_parents_on_component_stock_change();
