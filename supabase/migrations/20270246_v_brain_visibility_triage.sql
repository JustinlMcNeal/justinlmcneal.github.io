-- ================================================================
-- KK Brain eBay visibility triage view (brain/61-ebay-visibility-triage phase 2)
-- v_brain_visibility_triage: one row per listable active eBay listing
--   (ebay_status='active', ebay_listing_id set, ebay_do_not_list false).
--   impressions_30d / views_30d / transactions_30d / ctr_30d from
--     brain_ebay_listing_traffic (plan 44), last 30 Eastern days.
--   traffic_days = distinct metric_date rows in that window (phase 1 found
--     only 2 days stored, so the window is labelled; window_ok needs >= 7).
--   units_30d = v_ebay_listing_workspace.sold_qty_30d; price_cents = eBay
--     price, else site price.
--   cohort: A (>= 500 impressions), B (< 50), M (between).
--   best_quartile_ctr = 75th percentile ctr of our own listings with >= 100
--     impressions; lost_clicks = max(impressions * best_quartile_ctr - views, 0).
--   blocked_reason: backorder, frozen adult coins KK-0025, KK-0034, KK-0034B,
--     KK-0054 (do-not-list rows are excluded entirely). Blocked rows
--     keep their numbers but rank_lost is NULL and they are never fixed.
-- Read-only. No listing write.
-- security_invoker: callers see only what each source's RLS allows.
-- NOT APPLIED: phase 5 applies via
--   node scripts/supabase/brain-exec-sql.mjs --file <this file>
-- Re-apply safe: CREATE OR REPLACE VIEW (column list fixed).
-- ================================================================

CREATE OR REPLACE VIEW public.v_brain_visibility_triage
WITH (security_invoker = true)
AS
WITH win AS (
  SELECT ((now() AT TIME ZONE 'America/New_York')::date - 30) AS since
),
traffic AS (
  SELECT
    t.listing_id,
    sum(t.impressions)::int                      AS impressions_30d,
    sum(t.views)::int                            AS views_30d,
    sum(t.transactions)::int                     AS transactions_30d,
    count(DISTINCT t.metric_date)::int           AS listing_traffic_days,
    max(t.metric_date)                           AS latest_metric_date
  FROM public.brain_ebay_listing_traffic t, win
  WHERE t.metric_date >= win.since
  GROUP BY t.listing_id
),
days AS (
  SELECT count(DISTINCT t.metric_date)::int AS traffic_days
  FROM public.brain_ebay_listing_traffic t, win
  WHERE t.metric_date >= win.since
),
base AS (
  SELECT
    p.code                                                     AS sku,
    p.name                                                     AS product_name,
    p.ebay_listing_id                                          AS listing_id,
    p.ebay_category_id                                         AS category_id,
    coalesce(p.ebay_price_cents, round(p.price * 100)::int)    AS price_cents,
    coalesce(tr.impressions_30d, 0)                            AS impressions_30d,
    coalesce(tr.views_30d, 0)                                  AS views_30d,
    coalesce(tr.transactions_30d, 0)                           AS transactions_30d,
    coalesce(tr.listing_traffic_days, 0)                       AS listing_traffic_days,
    tr.latest_metric_date,
    coalesce(w.sold_qty_30d, 0)                                AS units_30d,
    w.gallery_image_count,
    w.active_variant_stock_total                               AS site_stock,
    w.issue_flags,
    p.created_at                                               AS product_created_at,
    CASE
      WHEN coalesce(p.site_only_backorder, false)              THEN 'backorder'
      WHEN upper(replace(p.code, '_', '-')) IN ('KK-0025', 'KK-0034', 'KK-0034B', 'KK-0054') THEN 'frozen_coin'
    END                                                        AS blocked_reason
  FROM public.products p
  LEFT JOIN traffic tr ON tr.listing_id = p.ebay_listing_id
  LEFT JOIN public.v_ebay_listing_workspace w ON w.product_id = p.id
  WHERE p.ebay_status = 'active'
    AND p.ebay_listing_id IS NOT NULL
    AND NOT coalesce(p.ebay_do_not_list, false)
    -- phase 5: products is storefront-readable, so gate rows to admin / service callers
    AND (current_user IN ('service_role', 'postgres') OR coalesce(public.is_admin(), false))
),
ctr AS (
  SELECT
    b.*,
    CASE WHEN b.impressions_30d > 0
         THEN round(b.views_30d::numeric / b.impressions_30d, 6) END AS ctr_30d
  FROM base b
),
bench AS (
  SELECT coalesce(
    (SELECT percentile_cont(0.75) WITHIN GROUP (ORDER BY c.ctr_30d)
       FROM ctr c WHERE c.impressions_30d >= 100 AND c.blocked_reason IS NULL),
    (SELECT sum(c.views_30d)::numeric / nullif(sum(c.impressions_30d), 0) FROM ctr c),
    0
  )::numeric AS best_quartile_ctr
),
scored AS (
  SELECT
    c.*,
    CASE WHEN c.impressions_30d >= 500 THEN 'A'
         WHEN c.impressions_30d < 50   THEN 'B'
         ELSE 'M' END                                          AS cohort,
    round(bench.best_quartile_ctr, 6)                          AS best_quartile_ctr,
    greatest(round(c.impressions_30d * bench.best_quartile_ctr) - c.views_30d, 0)::int AS lost_clicks,
    days.traffic_days,
    (days.traffic_days >= 7)                                   AS window_ok
  FROM ctr c, bench, days
)
SELECT
  s.sku,
  s.product_name,
  s.listing_id,
  s.category_id,
  s.price_cents,
  s.impressions_30d,
  s.views_30d,
  s.ctr_30d,
  s.transactions_30d,
  s.units_30d,
  s.cohort,
  s.best_quartile_ctr,
  s.lost_clicks,
  CASE WHEN s.blocked_reason IS NULL
       THEN rank() OVER (PARTITION BY (s.blocked_reason IS NULL)
                         ORDER BY s.lost_clicks DESC, s.impressions_30d DESC, s.sku) END AS rank_lost,
  s.gallery_image_count,
  s.site_stock,
  s.issue_flags,
  s.listing_traffic_days,
  s.latest_metric_date,
  s.traffic_days,
  s.window_ok,
  s.product_created_at,
  s.blocked_reason,
  (s.blocked_reason IS NOT NULL)                               AS blocked
FROM scored s;

COMMENT ON VIEW public.v_brain_visibility_triage IS
  'KK Brain plan 61: per listable active eBay listing 30d impressions, views, click-through, units, price, cohort (A >= 500 imp, B < 50, M) and lost clicks vs the best-quartile click-through of our own listings. traffic_days labels the real window; window_ok needs >= 7 days. Do-not-list excluded; backorder and frozen coins blocked (rank_lost NULL). Read-only.';

REVOKE ALL ON TABLE public.v_brain_visibility_triage FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.v_brain_visibility_triage TO authenticated;
GRANT SELECT ON TABLE public.v_brain_visibility_triage TO service_role;
