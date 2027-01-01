-- Products flagged here stay on the KK website and are never sent to marketplaces.
-- Separate from ebay_do_not_list: other eBay-blocked products keep their Amazon behavior.
BEGIN;

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS marketplace_do_not_list boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.products.marketplace_do_not_list IS
  'Never list, relist, or push this product to any marketplace. KK website remains allowed.';

CREATE OR REPLACE FUNCTION public.amazon_marketplace_block(p_skus text[])
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  WITH blocked AS (
    SELECT p.id, p.code
    FROM public.products p
    WHERE p.marketplace_do_not_list
    UNION
    SELECT bp.id, bp.code
    FROM public.inventory_bundle_rules br
    JOIN public.product_variants cv ON cv.id = br.component_variant_id
    JOIN public.products cp ON cp.id = cv.product_id AND cp.marketplace_do_not_list
    JOIN public.product_variants bv ON bv.id = br.bundle_variant_id
    JOIN public.products bp ON bp.id = bv.product_id
    WHERE br.is_active
  ), aliases AS (
    SELECT b.id, x.sku
    FROM blocked b
    JOIN public.products p ON p.id = b.id
    CROSS JOIN LATERAL (
      SELECT p.code AS sku
      UNION SELECT p.ebay_sku
      UNION SELECT v.sku FROM public.product_variants v WHERE v.product_id = b.id
      UNION SELECT d.seller_sku FROM public.amazon_listing_drafts d WHERE d.kk_product_id = b.id
      UNION SELECT d.kk_sku FROM public.amazon_listing_drafts d WHERE d.kk_product_id = b.id
      UNION SELECT al.seller_sku
        FROM public.amazon_listing_mappings m
        JOIN public.amazon_listings al ON al.id = m.amazon_listing_id
        LEFT JOIN public.product_variants mv ON mv.id = m.kk_variant_id
        WHERE m.kk_product_id = b.id OR mv.product_id = b.id
      UNION SELECT al.seller_sku
        FROM public.amazon_listings al
        JOIN public.product_variants av ON av.id = al.kk_variant_id
        WHERE av.product_id = b.id
    ) x
    WHERE nullif(btrim(x.sku), '') IS NOT NULL
  ), normalized AS (
    SELECT a.id,
           replace(upper(btrim(s.sku)), '_', '-') AS input,
           replace(upper(btrim(a.sku)), '_', '-') AS alias
    FROM aliases a
    CROSS JOIN unnest(coalesce(p_skus, ARRAY[]::text[])) AS s(sku)
  )
  SELECT coalesce(b.code, b.id::text)
  FROM normalized n
  JOIN blocked b ON b.id = n.id
  WHERE n.input = n.alias OR left(n.input, length(n.alias) + 1) = n.alias || '-'
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.amazon_marketplace_block(text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.amazon_marketplace_block(text[]) TO service_role;

CREATE OR REPLACE FUNCTION public.guard_amazon_marketplace_do_not_list()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  r jsonb := to_jsonb(NEW);
  found_code text;
  product_ids uuid[] := ARRAY[]::uuid[];
  skus text[] := ARRAY[]::text[];
BEGIN
  -- Allow cleanup that does not send anything to a marketplace.
  IF TG_TABLE_NAME = 'amazon_listing_drafts' AND r->>'draft_status' = 'archived' THEN RETURN NEW; END IF;
  IF TG_TABLE_NAME = 'amazon_push_queue' AND r->>'status' IN ('cancelled', 'failed') THEN RETURN NEW; END IF;
  IF TG_TABLE_NAME = 'amazon_listing_mappings' AND r->>'mapping_status' IN ('ignored', 'legacy') THEN RETURN NEW; END IF;

  IF r->>'kk_product_id' IS NOT NULL THEN
    product_ids := array_append(product_ids, (r->>'kk_product_id')::uuid);
  END IF;
  IF r->>'kk_variant_id' IS NOT NULL THEN
    product_ids := product_ids || ARRAY(
      SELECT v.product_id FROM public.product_variants v WHERE v.id = (r->>'kk_variant_id')::uuid
    );
  END IF;
  skus := ARRAY[r->>'kk_sku', r->>'seller_sku'];

  IF TG_TABLE_NAME = 'amazon_push_queue' AND r->>'draft_id' IS NOT NULL THEN
    product_ids := product_ids || ARRAY(
      SELECT d.kk_product_id FROM public.amazon_listing_drafts d
      WHERE d.id = (r->>'draft_id')::uuid AND d.kk_product_id IS NOT NULL
    );
    product_ids := product_ids || ARRAY(
      SELECT v.product_id FROM public.amazon_listing_drafts d
      JOIN public.product_variants v ON v.id = d.kk_variant_id
      WHERE d.id = (r->>'draft_id')::uuid
    );
    skus := skus || ARRAY(
      SELECT x FROM public.amazon_listing_drafts d,
      LATERAL unnest(ARRAY[d.kk_sku, d.seller_sku]) x
      WHERE d.id = (r->>'draft_id')::uuid
    );
  END IF;

  IF TG_TABLE_NAME = 'amazon_listing_mappings' AND r->>'amazon_listing_id' IS NOT NULL THEN
    skus := skus || ARRAY(
      SELECT al.seller_sku FROM public.amazon_listings al
      WHERE al.id = (r->>'amazon_listing_id')::uuid
    );
  END IF;

  SELECT coalesce(p.code, p.id::text) INTO found_code
  FROM public.products p
  WHERE p.id = ANY(product_ids)
    AND (
      p.marketplace_do_not_list
      OR EXISTS (
        SELECT 1
        FROM public.product_variants bv
        JOIN public.inventory_bundle_rules br ON br.bundle_variant_id = bv.id AND br.is_active
        JOIN public.product_variants cv ON cv.id = br.component_variant_id
        JOIN public.products cp ON cp.id = cv.product_id
        WHERE bv.product_id = p.id AND cp.marketplace_do_not_list
      )
    )
  LIMIT 1;

  IF found_code IS NULL THEN
    found_code := public.amazon_marketplace_block(skus);
  END IF;

  IF found_code IS NOT NULL THEN
    RAISE EXCEPTION 'marketplace_do_not_list: % cannot be posted to marketplaces', found_code
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_amazon_marketplace_do_not_list() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guard_amazon_marketplace_do_not_list ON public.amazon_listing_drafts;
CREATE TRIGGER trg_guard_amazon_marketplace_do_not_list
  BEFORE INSERT OR UPDATE ON public.amazon_listing_drafts
  FOR EACH ROW EXECUTE FUNCTION public.guard_amazon_marketplace_do_not_list();

DROP TRIGGER IF EXISTS trg_guard_amazon_marketplace_do_not_list ON public.amazon_listing_mappings;
CREATE TRIGGER trg_guard_amazon_marketplace_do_not_list
  BEFORE INSERT OR UPDATE ON public.amazon_listing_mappings
  FOR EACH ROW EXECUTE FUNCTION public.guard_amazon_marketplace_do_not_list();

DROP TRIGGER IF EXISTS trg_guard_amazon_marketplace_do_not_list ON public.amazon_push_queue;
CREATE TRIGGER trg_guard_amazon_marketplace_do_not_list
  BEFORE INSERT OR UPDATE ON public.amazon_push_queue
  FOR EACH ROW EXECUTE FUNCTION public.guard_amazon_marketplace_do_not_list();

DO $migration$
DECLARE
  d text;
  a text;
  b text;
  blocked_ready text := $e$EXISTS (SELECT 1 FROM public.products mp WHERE mp.id = rb.kk_product_id AND mp.marketplace_do_not_list)$e$;
  blocked_sync text := $e$EXISTS (SELECT 1 FROM public.products mp WHERE mp.id = vb.product_id AND mp.marketplace_do_not_list)$e$;
BEGIN
  d := pg_get_viewdef('public.v_amazon_ready_to_push_products'::regclass, true);
  IF strpos(d, 'marketplace_do_not_list') = 0 THEN
    a := 'WHEN NOT has_stock OR NOT has_price THEN ''blocked''::text';
    b := 'array_remove(ARRAY[';
    IF strpos(d, a) = 0 OR strpos(d, b) = 0 THEN
      RAISE EXCEPTION 'Unexpected v_amazon_ready_to_push_products definition';
    END IF;
    d := replace(d, a, 'WHEN ' || blocked_ready || ' THEN ''blocked''::text' || E'\n' || a);
    d := replace(d, b, b || E'\n CASE WHEN ' || blocked_ready || ' THEN ''Blocked from all marketplaces''::text ELSE NULL::text END,');
    EXECUTE 'CREATE OR REPLACE VIEW public.v_amazon_ready_to_push_products WITH (security_invoker = true) AS ' || d;
  END IF;

  d := pg_get_viewdef('public.v_inventory_channel_sync_candidates'::regclass, true);
  IF strpos(d, 'marketplace_do_not_list') = 0 THEN
    a := 'WHEN amazon_is_afn THEN ''afn_skip''::text';
    IF strpos(d, a) = 0 THEN
      RAISE EXCEPTION 'Unexpected v_inventory_channel_sync_candidates definition';
    END IF;
    d := replace(d, a, 'WHEN ' || blocked_sync || ' THEN ''marketplace_do_not_list''::text' || E'\n' || a);
    EXECUTE 'CREATE OR REPLACE VIEW public.v_inventory_channel_sync_candidates WITH (security_invoker = true) AS ' || d;
  END IF;
END;
$migration$;

UPDATE public.products
SET marketplace_do_not_list = true
WHERE id = 'eb5b6f0c-3d26-4d1b-b0d1-971a31f7316e'
  AND code = 'KK-0045'
  AND NOT marketplace_do_not_list;

NOTIFY pgrst, 'reload schema';
COMMIT;
