-- ================================================================
-- KK Brain restock and parcel — cover + cash-cap helpers
-- (brain/13-restock-parcel phase 2)
--
-- NOT APPLIED: Smojo applies this to live in gated phase 10 via
-- node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20261225_brain_restock_cover.sql
-- (never supabase db push). Idempotent: CREATE OR REPLACE / ON CONFLICT DO NOTHING.
-- Rollback: scripts/supabase/brain-restock-rollback.sql (phase 4).
--
-- 1) public.brain_restock_cover(p_cover_days int default 45)
--    Product-level restock candidates (same grain as the old
--    parcel_planner_restock_suggestions helper, which stays UNCHANGED).
--    - velocity: 30d units primary; 90d rate only when units_30d = 0
--    - cancelled-before-ship orders excluded (full refund, reason
--      cancelled_before_ship or null — same rule as v_order_summary_plus)
--    - sellable = SUM(get_channel_sync_available_qty) over active variants
--      that are NOT live virtual parents (inventory_bundle_rules
--      rule_type = 'virtual_bundle' AND is_active) — order components instead
--    - fail-closed on products.ebay_do_not_list (only = false passes)
--    - candidate when per_day > 0 AND days_of_cover < p_cover_days
--    - suggested_qty = max(0, ceil(per_day * p_cover_days * 1.5) - sellable)
--    - unit_weight_g = last parcel mapping (grams / qty) else products.weight_g
-- 2) public.brain_restock_cash_cap()
--    Single row: profit_30d_cents from v_order_summary_plus filtered by
--    order_date in the last 30 days (PROFIT-SOT: never "latest N rows"),
--    soft_cap_usd = min(500, max(0, profit_30d_cents / 100 * 0.5)).
-- 3) Conditional seed of theme 'restock' into brain_push_prefs (Plan 11)
--    when that table exists. Fail-open if it does not.
--
-- SECURITY INVOKER: callers only see rows their RLS allows (admin tables).
-- No new columns, no new tables, no writes outside the optional prefs seed.
-- ================================================================

-- ----------------------------------------------------------------
-- 1) Cover
-- ----------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.brain_restock_cover(
  p_cover_days integer DEFAULT 45
)
RETURNS TABLE (
  product_id          uuid,
  code                text,
  name                text,
  sellable            integer,
  units_30d           integer,
  units_90d           integer,
  days_of_cover       numeric,
  suggested_qty       integer,
  unit_weight_g       numeric,
  last_unit_price_cny numeric,
  sell_price_usd      numeric
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  WITH sales AS (
    SELECT
      li.product_id AS code,
      COALESCE(SUM(li.quantity) FILTER (
        WHERE li.order_date >= now() - interval '30 days'
      ), 0)::int AS units_30d,
      COALESCE(SUM(li.quantity), 0)::int AS units_90d
    FROM line_items_raw li
    LEFT JOIN orders_raw o
      ON o.stripe_checkout_session_id = li.stripe_checkout_session_id
    WHERE li.order_date >= now() - interval '90 days'
      AND NOT (
        o.refund_status IS NOT DISTINCT FROM 'full'
        AND COALESCE(o.refund_reason, 'cancelled_before_ship') = 'cancelled_before_ship'
      )
    GROUP BY 1
  ),
  live_virtual_parents AS (
    SELECT DISTINCT r.bundle_variant_id AS variant_id
    FROM inventory_bundle_rules r
    WHERE r.rule_type = 'virtual_bundle'
      AND r.is_active = true
  ),
  sellable AS (
    SELECT
      v.product_id,
      COALESCE(SUM(GREATEST(public.get_channel_sync_available_qty(v.id), 0)), 0)::int AS sellable
    FROM product_variants v
    WHERE v.is_active
      AND NOT EXISTS (
        SELECT 1 FROM live_virtual_parents vp WHERE vp.variant_id = v.id
      )
    GROUP BY 1
  ),
  last_buy AS (
    SELECT DISTINCT ON (m.product_id)
      m.product_id, i.unit_price_cny, i.item_weight_grams, i.quantity
    FROM parcel_import_item_mappings m
    JOIN parcel_import_items i ON i.id = m.parcel_import_item_id
    WHERE m.product_id IS NOT NULL
    ORDER BY m.product_id, i.created_at DESC
  ),
  base AS (
    SELECT
      p.id,
      p.code,
      p.name,
      COALESCE(se.sellable, 0) AS sellable,
      sa.units_30d,
      sa.units_90d,
      CASE
        WHEN sa.units_30d > 0 THEN sa.units_30d::numeric / 30
        ELSE sa.units_90d::numeric / 90
      END AS per_day,
      lb.unit_price_cny,
      COALESCE(
        CASE WHEN lb.quantity > 0 AND lb.item_weight_grams > 0
             THEN round(lb.item_weight_grams / lb.quantity, 1) END,
        p.weight_g
      ) AS unit_weight_g,
      COALESCE(p.ebay_price_cents / 100.0, p.price) AS sell_price_usd
    FROM products p
    JOIN sales sa ON sa.code = p.code
    LEFT JOIN sellable se ON se.product_id = p.id
    LEFT JOIN last_buy lb ON lb.product_id = p.id
    WHERE p.is_active
      AND p.ebay_do_not_list = false
      -- Skip products whose only active variants are live virtual parents
      -- (order the components instead).
      AND EXISTS (
        SELECT 1 FROM product_variants v2
        WHERE v2.product_id = p.id
          AND v2.is_active
          AND NOT EXISTS (
            SELECT 1 FROM live_virtual_parents vp WHERE vp.variant_id = v2.id
          )
      )
  )
  SELECT
    b.id,
    b.code,
    b.name,
    b.sellable,
    b.units_30d,
    b.units_90d,
    round(b.sellable / b.per_day, 1) AS days_of_cover,
    GREATEST(CEIL(b.per_day * p_cover_days * 1.5) - b.sellable, 0)::int AS suggested_qty,
    b.unit_weight_g,
    b.unit_price_cny AS last_unit_price_cny,
    b.sell_price_usd
  FROM base b
  WHERE b.per_day > 0
    AND b.sellable / b.per_day < p_cover_days
  ORDER BY b.sellable / b.per_day ASC, b.units_30d DESC, b.units_90d DESC;
$$;

COMMENT ON FUNCTION public.brain_restock_cover(integer) IS
  'KK Brain plan 13: product-level restock candidates (30d velocity, 90d fallback, cancelled-before-ship excluded, sellable via get_channel_sync_available_qty, live virtual parents and ebay_do_not_list skipped). Read-only; Pulse restock loader consumes it. Leaves parcel_planner_restock_suggestions unchanged.';

REVOKE ALL ON FUNCTION public.brain_restock_cover(integer) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.brain_restock_cover(integer) TO authenticated, service_role;

-- ----------------------------------------------------------------
-- 2) Cash cap
-- ----------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.brain_restock_cash_cap()
RETURNS TABLE (
  profit_30d_cents bigint,
  soft_cap_usd     numeric
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  WITH p AS (
    SELECT COALESCE(SUM(v.profit_cents), 0)::bigint AS profit_30d_cents
    FROM v_order_summary_plus v
    WHERE v.order_date >= now() - interval '30 days'
  )
  SELECT
    p.profit_30d_cents,
    round(LEAST(500, GREATEST(0, p.profit_30d_cents / 100.0 * 0.5)), 2) AS soft_cap_usd
  FROM p;
$$;

COMMENT ON FUNCTION public.brain_restock_cash_cap() IS
  'KK Brain plan 13: trailing-30d Orders profit (v_order_summary_plus.profit_cents filtered by order_date) and restock soft cap = min($500, 50% of profit, floor $0).';

REVOKE ALL ON FUNCTION public.brain_restock_cash_cap() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.brain_restock_cash_cap() TO authenticated, service_role;

-- ----------------------------------------------------------------
-- 3) Optional push-prefs seed (Plan 11 soft dependency)
-- ----------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.brain_push_prefs') IS NOT NULL THEN
    INSERT INTO public.brain_push_prefs (theme, enabled)
    VALUES ('restock', true)
    ON CONFLICT (theme) DO NOTHING;
  END IF;
END
$$;
