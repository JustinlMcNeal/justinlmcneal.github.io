-- KK Brain plan 15 (bundles engine) phase 3 — candidate SQL
-- STATUS: NOT APPLIED. Apply only in gated phase 10 (owner go) via:
--   node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270202_brain_bundle_candidates.sql
-- Never supabase db push.
--
-- public.brain_bundle_candidates(): read-only rows for the bundle draft
-- (plan 15 phase 5). No new table. SECURITY INVOKER, so callers' RLS applies.
--
-- Rows: active products that are NOT ebay_do_not_list (fail closed: only
-- ebay_do_not_list IS FALSE passes) and NOT one of the three shipped 2-pack
-- shells (KK-0016B, KK-0017B, KK-0059B). Sellable qty is summed per product_id
-- from public.get_channel_sync_available_qty (never raw stock). Component qty
-- comes from public.inventory_bundle_rules (phase 1 finding) for live
-- rule_type = 'virtual_bundle' rules only.

BEGIN;

CREATE OR REPLACE FUNCTION public.brain_bundle_candidates()
RETURNS TABLE (
  product_id                 uuid,
  code                       text,
  name                       text,
  category_id                uuid,
  price                      numeric,
  ebay_price_cents           integer,
  unit_cost                  numeric,
  ebay_status                text,
  ebay_listing_id            text,
  active_variant_count       integer,
  sellable_qty               numeric,
  is_virtual_bundle_parent   boolean,
  virtual_bundle_rule_count  integer,
  component_qty_in_bundles   numeric,
  live_bundle_parent_count   integer
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  WITH eligible AS (
    SELECT p.*
    FROM public.products p
    WHERE COALESCE(p.is_active, true) = true
      AND p.ebay_do_not_list IS FALSE
      AND UPPER(COALESCE(p.code, '')) NOT IN ('KK-0016B', 'KK-0017B', 'KK-0059B')
  ),
  variant_qty AS (
    SELECT
      pv.product_id,
      COUNT(*)::integer AS active_variant_count,
      SUM(GREATEST(COALESCE(public.get_channel_sync_available_qty(pv.id), 0), 0))::numeric AS sellable_qty
    FROM public.product_variants pv
    JOIN eligible e ON e.id = pv.product_id
    WHERE COALESCE(pv.is_active, true) = true
    GROUP BY pv.product_id
  ),
  live_rules AS (
    SELECT r.bundle_variant_id, r.component_variant_id, r.component_qty
    FROM public.inventory_bundle_rules r
    WHERE r.rule_type = 'virtual_bundle'
      AND r.is_active = true
      AND public.is_bundle_live_deduction_enabled(r.bundle_variant_id)
  ),
  as_parent AS (
    SELECT pv.product_id, COUNT(*)::integer AS rule_count
    FROM live_rules lr
    JOIN public.product_variants pv ON pv.id = lr.bundle_variant_id
    GROUP BY pv.product_id
  ),
  as_component AS (
    SELECT
      pv.product_id,
      SUM(lr.component_qty)::numeric AS component_qty,
      COUNT(DISTINCT lr.bundle_variant_id)::integer AS parent_count
    FROM live_rules lr
    JOIN public.product_variants pv ON pv.id = lr.component_variant_id
    GROUP BY pv.product_id
  )
  SELECT
    e.id                                   AS product_id,
    e.code::text                           AS code,
    e.name::text                           AS name,
    e.category_id                          AS category_id,
    e.price::numeric                       AS price,
    e.ebay_price_cents                     AS ebay_price_cents,
    e.unit_cost::numeric                   AS unit_cost,
    COALESCE(e.ebay_status, 'not_listed')  AS ebay_status,
    e.ebay_listing_id::text                AS ebay_listing_id,
    vq.active_variant_count                AS active_variant_count,
    vq.sellable_qty                        AS sellable_qty,
    (ap.product_id IS NOT NULL)            AS is_virtual_bundle_parent,
    COALESCE(ap.rule_count, 0)             AS virtual_bundle_rule_count,
    COALESCE(ac.component_qty, 0)          AS component_qty_in_bundles,
    COALESCE(ac.parent_count, 0)           AS live_bundle_parent_count
  FROM eligible e
  JOIN variant_qty vq ON vq.product_id = e.id
  LEFT JOIN as_parent ap ON ap.product_id = e.id
  LEFT JOIN as_component ac ON ac.product_id = e.id
  WHERE vq.sellable_qty > 0
  ORDER BY e.code;
$$;

COMMENT ON FUNCTION public.brain_bundle_candidates() IS
  'KK Brain plan 15 phase 3: bundle candidates. Active, ebay_do_not_list IS FALSE, excludes shipped 2-packs KK-0016B/KK-0017B/KK-0059B; sellable qty via get_channel_sync_available_qty; live virtual_bundle rule context from inventory_bundle_rules. Read-only, no table.';

REVOKE ALL ON FUNCTION public.brain_bundle_candidates() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.brain_bundle_candidates() FROM anon;
GRANT EXECUTE ON FUNCTION public.brain_bundle_candidates() TO authenticated;
GRANT EXECUTE ON FUNCTION public.brain_bundle_candidates() TO service_role;

COMMIT;
