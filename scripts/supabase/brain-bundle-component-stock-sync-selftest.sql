BEGIN;
UPDATE ebay_listing_inventory_cache SET current_qty = 3 WHERE ebay_sku = 'KK-0067B';
UPDATE product_variants SET stock = 8 WHERE id = '32d040b8-5218-4aeb-a87f-2efd951dbad0';
DO $t$
DECLARE v_before int; v_after int; v_qty int; v_msg text;
BEGIN
  SELECT count(*) INTO v_before FROM inventory_sale_sync_queue q JOIN product_variants pv ON pv.id=q.variant_id JOIN products p ON p.id=pv.product_id
   WHERE p.code='KK-0067B' AND q.sync_context->>'trigger_source' = 'component_stock_change';
  UPDATE product_variants SET stock = 6 WHERE id = '32d040b8-5218-4aeb-a87f-2efd951dbad0';
  SELECT count(*), max(q.available_qty) INTO v_after, v_qty FROM inventory_sale_sync_queue q JOIN product_variants pv ON pv.id=q.variant_id JOIN products p ON p.id=pv.product_id
   WHERE p.code='KK-0067B' AND q.sync_context->>'trigger_source' = 'component_stock_change';
  SELECT string_agg(p.code || '=' || q.available_qty || '/' || q.status, ', ') INTO v_msg FROM inventory_sale_sync_queue q JOIN product_variants pv ON pv.id=q.variant_id JOIN products p ON p.id=pv.product_id
   WHERE q.sync_context->>'trigger_source' = 'component_stock_change';
  IF v_after = v_before + 1 AND v_qty = 2 THEN
    RAISE EXCEPTION 'bundle_component_stock_selftest_PASSED: KK-0067 8->6 enqueued %', v_msg;
  END IF;
  RAISE EXCEPTION 'bundle_component_stock_selftest_FAILED: before=% after=% qty=% rows=%', v_before, v_after, v_qty, v_msg;
END
$t$;
ROLLBACK;