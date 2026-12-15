-- ================================================================
-- KK Brain SKU score accuracy — schema (brain/43-sku-score-accuracy phase 2)
--
-- NOT APPLIED. Apply only in gated phase 5 (auto-approved t183u) via
--   node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270228_brain_sku_score_accuracy.sql
-- Never supabase db push. Selftest after apply:
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-sku-score-accuracy-selftest.sql --expect-error brain_sku_score_accuracy_selftest_passed
-- Check (SELECT-only): scripts/supabase/brain-sku-score-accuracy-check.sql
--
-- What this adds (README "Locked decisions"):
--   1. products.seasonal_quiet boolean NOT NULL DEFAULT false (plan 50 season hold).
--   2. public.brain_set_product_seasonal_quiet(product_id, value): admin setter.
--      SECURITY DEFINER; allowed only for JWT app_metadata.is_admin (is_admin())
--      or the service role (auth.role() = 'service_role'); anyone else gets 42501.
--      EXECUTE revoked from PUBLIC and anon.
--   3. v_brain_sku_scores_heat: existing columns kept in order, new columns
--      appended (CREATE OR REPLACE VIEW only allows appends):
--      {overall,ebay,site}_subscores, _profit_orders, _units_90d,
--      platform_gap, platform_gap_flag (gap >= 20), days_of_cover, seasonal_quiet.
--      Numeric why keys are read defensively (non-numeric -> NULL).
--      Phase 4 writer fills why.profit_orders, why.units_90d,
--      why.platform_gap and why.days_of_cover.
--      security_invoker = true, so admin-only RLS of brain_sku_scores applies.
--
-- No Edge function. No cron. No marketplace call. Score tables unchanged.
-- Re-apply safe: IF NOT EXISTS / CREATE OR REPLACE.
-- ================================================================

-- ----------------------------------------------------------------
-- 1. products.seasonal_quiet
-- ----------------------------------------------------------------
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS seasonal_quiet boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.products.seasonal_quiet IS
  'KK Brain (plan 43): true = SKU is in its quiet season; scores note it and plan 50 season hold skips relist/optimize pressure. Set via brain_set_product_seasonal_quiet (admin or service role).';

-- ----------------------------------------------------------------
-- 2. Admin setter
-- ----------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.brain_set_product_seasonal_quiet(
  p_product_id uuid,
  p_value      boolean
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_role text := COALESCE(auth.role(), '');
  v_new  boolean;
BEGIN
  IF NOT (COALESCE(public.is_admin(), false) OR v_role = 'service_role') THEN
    RAISE EXCEPTION 'brain_set_product_seasonal_quiet: admin or service role required'
      USING ERRCODE = '42501';
  END IF;
  IF p_product_id IS NULL OR p_value IS NULL THEN
    RAISE EXCEPTION 'brain_set_product_seasonal_quiet: product_id and value are required'
      USING ERRCODE = '22004';
  END IF;

  UPDATE public.products
     SET seasonal_quiet = p_value
   WHERE id = p_product_id
  RETURNING seasonal_quiet INTO v_new;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'brain_set_product_seasonal_quiet: product % not found', p_product_id
      USING ERRCODE = 'P0002';
  END IF;
  RETURN v_new;
END
$fn$;

COMMENT ON FUNCTION public.brain_set_product_seasonal_quiet(uuid, boolean) IS
  'KK Brain (plan 43): set products.seasonal_quiet. Admin (is_admin()) or service role only; others get 42501. Returns the stored value.';

REVOKE ALL ON FUNCTION public.brain_set_product_seasonal_quiet(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.brain_set_product_seasonal_quiet(uuid, boolean) TO authenticated, service_role;

-- ----------------------------------------------------------------
-- 3. v_brain_sku_scores_heat — append plan 43 columns
-- ----------------------------------------------------------------
CREATE OR REPLACE VIEW public.v_brain_sku_scores_heat
WITH (security_invoker = true) AS
SELECT
  s.sku,
  (array_agg(s.product_id) FILTER (WHERE s.product_id IS NOT NULL))[1] AS product_id,
  MAX(p.name)                                                        AS product_name,
  MAX(p.ebay_status)                                                 AS ebay_status,
  -- overall
  MAX(s.score)          FILTER (WHERE s.platform = 'overall')        AS overall_score,
  MAX(s.state)          FILTER (WHERE s.platform = 'overall')        AS overall_state,
  MAX(s.confidence)     FILTER (WHERE s.platform = 'overall')        AS overall_confidence,
  MAX(s.delta_7d)       FILTER (WHERE s.platform = 'overall')        AS overall_delta_7d,
  MAX(s.why->>'top_drag') FILTER (WHERE s.platform = 'overall')      AS overall_top_drag,
  MAX(s.why->>'excluded') FILTER (WHERE s.platform = 'overall')      AS overall_excluded_reason,
  -- ebay
  MAX(s.score)          FILTER (WHERE s.platform = 'ebay')           AS ebay_score,
  MAX(s.state)          FILTER (WHERE s.platform = 'ebay')           AS ebay_state,
  MAX(s.confidence)     FILTER (WHERE s.platform = 'ebay')           AS ebay_confidence,
  MAX(s.delta_7d)       FILTER (WHERE s.platform = 'ebay')           AS ebay_delta_7d,
  MAX(s.why->>'top_drag') FILTER (WHERE s.platform = 'ebay')         AS ebay_top_drag,
  MAX(s.why->>'excluded') FILTER (WHERE s.platform = 'ebay')         AS ebay_excluded_reason,
  -- site
  MAX(s.score)          FILTER (WHERE s.platform = 'site')           AS site_score,
  MAX(s.state)          FILTER (WHERE s.platform = 'site')           AS site_state,
  MAX(s.confidence)     FILTER (WHERE s.platform = 'site')           AS site_confidence,
  MAX(s.delta_7d)       FILTER (WHERE s.platform = 'site')           AS site_delta_7d,
  MAX(s.why->>'top_drag') FILTER (WHERE s.platform = 'site')         AS site_top_drag,
  MAX(s.why->>'excluded') FILTER (WHERE s.platform = 'site')         AS site_excluded_reason,
  -- amazon
  MAX(s.score)          FILTER (WHERE s.platform = 'amazon')         AS amazon_score,
  MAX(s.state)          FILTER (WHERE s.platform = 'amazon')         AS amazon_state,
  MAX(s.confidence)     FILTER (WHERE s.platform = 'amazon')         AS amazon_confidence,
  MAX(s.delta_7d)       FILTER (WHERE s.platform = 'amazon')         AS amazon_delta_7d,
  MAX(s.why->>'top_drag') FILTER (WHERE s.platform = 'amazon')       AS amazon_top_drag,
  MAX(s.why->>'excluded') FILTER (WHERE s.platform = 'amazon')       AS amazon_excluded_reason,
  -- row-level
  COALESCE(bool_or((s.why->>'is_virtual_bundle')::boolean), false)  AS is_virtual_bundle,
  MAX(s.coefficients_version)                                        AS coefficients_version,
  MAX(s.computed_at)                                                 AS computed_at,
  -- plan 43: overall why-it-landed columns
  (array_agg(s.subscores) FILTER (WHERE s.platform = 'overall'))[1]            AS overall_subscores,
  (MAX(CASE WHEN s.why->>'profit_orders' ~ '^-?[0-9]+(\.[0-9]+)?$' THEN (s.why->>'profit_orders')::numeric END) FILTER (WHERE s.platform = 'overall'))::integer AS overall_profit_orders,
  (MAX(CASE WHEN s.why->>'units_90d' ~ '^-?[0-9]+(\.[0-9]+)?$' THEN (s.why->>'units_90d')::numeric END) FILTER (WHERE s.platform = 'overall'))::integer AS overall_units_90d,
  -- plan 43: ebay why-it-landed columns
  (array_agg(s.subscores) FILTER (WHERE s.platform = 'ebay'))[1]            AS ebay_subscores,
  (MAX(CASE WHEN s.why->>'profit_orders' ~ '^-?[0-9]+(\.[0-9]+)?$' THEN (s.why->>'profit_orders')::numeric END) FILTER (WHERE s.platform = 'ebay'))::integer AS ebay_profit_orders,
  (MAX(CASE WHEN s.why->>'units_90d' ~ '^-?[0-9]+(\.[0-9]+)?$' THEN (s.why->>'units_90d')::numeric END) FILTER (WHERE s.platform = 'ebay'))::integer AS ebay_units_90d,
  -- plan 43: site why-it-landed columns
  (array_agg(s.subscores) FILTER (WHERE s.platform = 'site'))[1]            AS site_subscores,
  (MAX(CASE WHEN s.why->>'profit_orders' ~ '^-?[0-9]+(\.[0-9]+)?$' THEN (s.why->>'profit_orders')::numeric END) FILTER (WHERE s.platform = 'site'))::integer AS site_profit_orders,
  (MAX(CASE WHEN s.why->>'units_90d' ~ '^-?[0-9]+(\.[0-9]+)?$' THEN (s.why->>'units_90d')::numeric END) FILTER (WHERE s.platform = 'site'))::integer AS site_units_90d,
  -- plan 43: platform gap (writer stores why.platform_gap on the overall row)
  (MAX(CASE WHEN s.why->>'platform_gap' ~ '^-?[0-9]+(\.[0-9]+)?$' THEN (s.why->>'platform_gap')::numeric END) FILTER (WHERE s.platform = 'overall')) AS platform_gap,
  COALESCE(MAX(CASE WHEN s.why->>'platform_gap' ~ '^-?[0-9]+(\.[0-9]+)?$' THEN (s.why->>'platform_gap')::numeric END) FILTER (WHERE s.platform = 'overall') >= 20, false) AS platform_gap_flag,
  (MAX(CASE WHEN s.why->>'days_of_cover' ~ '^-?[0-9]+(\.[0-9]+)?$' THEN (s.why->>'days_of_cover')::numeric END) FILTER (WHERE s.platform = 'overall')) AS days_of_cover,
  COALESCE(bool_or(p.seasonal_quiet), false)                         AS seasonal_quiet
FROM public.brain_sku_scores s
LEFT JOIN public.products p
  ON p.id = s.product_id
GROUP BY s.sku;

COMMENT ON VIEW public.v_brain_sku_scores_heat IS
  'KK Brain SKU score heat list (Plan 06, extended Plan 43): one row per sku pivoting overall/ebay/site/amazon score, state, confidence, delta_7d, top_drag, excluded_reason, is_virtual_bundle; plan 43 adds per-platform subscores, profit_orders, units_90d, platform_gap (+ flag at >= 20), days_of_cover and seasonal_quiet. security_invoker = true (admin-only RLS of brain_sku_scores applies). Readers treat *_state = excluded as a hard block.';

REVOKE ALL ON TABLE public.v_brain_sku_scores_heat FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.v_brain_sku_scores_heat FROM authenticated;
GRANT SELECT ON TABLE public.v_brain_sku_scores_heat TO authenticated, service_role;
