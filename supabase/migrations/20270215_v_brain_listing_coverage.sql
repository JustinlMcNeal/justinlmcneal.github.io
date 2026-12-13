-- ================================================================
-- KK Brain listing coverage view (brain/28-listing-creation-pipeline phase 5)
-- v_brain_listing_coverage: one row per product code answering
-- "listed everywhere?".
--   site_listed   = products.is_active IS TRUE (sellable on the site
--                   counts as listed on the site; no extra site API)
--   ebay_status   = products.ebay_status (pass-through)
--   ebay_blocked  = true unless products.ebay_do_not_list IS FALSE
--                   (fail closed: null blocks), or site_only_backorder
--                   is true (backorder SKUs stay KK-site only)
--   amazon_listed = false (PACKS.md; no Amazon API in this plan)
--   tiktok_listed = false (PACKS.md; no TikTok API in this plan)
-- Do-not-list rows stay in the view so the report shows them blocked.
-- Ranking sources (site best-sellers missing from eBay first):
--   sold_30d      = SUM(line_items_raw.quantity) last 30 days keyed by
--                   line_items_raw.product_id = products.code, excluding
--                   full refunds cancelled before ship (same rule as
--                   brain_restock_cover / v_order_summary_plus)
--   overall_score = v_brain_sku_scores_heat.overall_score (plan 06),
--                   joined on sku = products.code
--   ebay_missing  = site_listed AND NOT ebay_blocked AND ebay_status
--                   is not 'active'
--   coverage_rank = row_number over (ebay_missing DESC, sold_30d DESC,
--                   overall_score DESC NULLS LAST, code)
-- No listing-age column (plan 06 owns age). No fee constants.
-- security_invoker: callers see only what base-table RLS allows.
-- anon and PUBLIC revoked; authenticated + service_role SELECT.
-- NOT APPLIED: gated phase 12 applies this with owner go via
--   node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270215_v_brain_listing_coverage.sql
-- Never supabase db push.
-- Re-apply safe: CREATE OR REPLACE VIEW (column list is fixed).
-- ================================================================

CREATE OR REPLACE VIEW public.v_brain_listing_coverage
WITH (security_invoker = true)
AS
WITH sales AS (
  SELECT
    li.product_id                                               AS code,
    COALESCE(SUM(li.quantity), 0)::int                          AS sold_30d
  FROM public.line_items_raw li
  LEFT JOIN public.orders_raw o
    ON o.stripe_checkout_session_id = li.stripe_checkout_session_id
  WHERE li.order_date >= now() - interval '30 days'
    AND NOT (
      o.refund_status IS NOT DISTINCT FROM 'full'
      AND COALESCE(o.refund_reason, 'cancelled_before_ship') = 'cancelled_before_ship'
    )
  GROUP BY 1
),
base AS (
  SELECT
    p.id                                                        AS product_id,
    p.code,
    p.name,
    (p.is_active IS TRUE)                                       AS site_listed,
    p.ebay_status,
    p.ebay_do_not_list,
    p.site_only_backorder,
    (p.ebay_do_not_list IS DISTINCT FROM false
      OR p.site_only_backorder IS TRUE)                         AS ebay_blocked,
    false                                                       AS amazon_listed,
    false                                                       AS tiktok_listed,
    COALESCE(sa.sold_30d, 0)                                    AS sold_30d,
    h.overall_score
  FROM public.products p
  LEFT JOIN sales sa                         ON sa.code = p.code
  LEFT JOIN public.v_brain_sku_scores_heat h ON h.sku = p.code
  WHERE NULLIF(btrim(p.code), '') IS NOT NULL
)
SELECT
  b.product_id,
  b.code,
  b.name,
  b.site_listed,
  b.ebay_status,
  b.ebay_blocked,
  b.ebay_do_not_list,
  b.site_only_backorder,
  b.amazon_listed,
  b.tiktok_listed,
  b.sold_30d,
  b.overall_score,
  (b.site_listed
    AND NOT b.ebay_blocked
    AND b.ebay_status IS DISTINCT FROM 'active')                AS ebay_missing,
  row_number() OVER (
    ORDER BY
      (b.site_listed AND NOT b.ebay_blocked
        AND b.ebay_status IS DISTINCT FROM 'active') DESC,
      b.sold_30d DESC,
      b.overall_score DESC NULLS LAST,
      b.code
  )::int                                                        AS coverage_rank
FROM base b;

COMMENT ON VIEW public.v_brain_listing_coverage IS
  'KK Brain listing coverage (plan 28 phase 5). One row per product code: site_listed (products.is_active), ebay_status, ebay_blocked (true unless ebay_do_not_list is false, or site_only_backorder), amazon_listed false, tiktok_listed false, sold_30d (site line items 30d), overall_score (plan 06), ebay_missing, coverage_rank (missing-from-eBay best sellers first). Do-not-list rows included and shown blocked. security_invoker; no anon.';

REVOKE ALL ON TABLE public.v_brain_listing_coverage FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.v_brain_listing_coverage FROM authenticated;
GRANT SELECT ON TABLE public.v_brain_listing_coverage TO authenticated;
GRANT SELECT ON TABLE public.v_brain_listing_coverage TO service_role;
