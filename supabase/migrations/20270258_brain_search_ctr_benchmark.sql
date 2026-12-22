-- ================================================================
-- KK Brain search-CTR benchmark config, search-CTR views, priority column
-- (brain/70-smart-ctr-and-nonblocking-multibuy phase 2)
-- STATUS: NOT APPLIED. Apply only in the plan's apply phase via
--   node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270258_brain_search_ctr_benchmark.sql
-- (never supabase db push).
--
-- Prefix 20270258 = next free prefix per README "Phase 1 findings" (k)
-- (20270255 gap; plan 71 reserves 20270259, plan 72 20270260).
--
--   1. public.brain_ctr_benchmark_config  one row (id = 1). Every
--      search-CTR / exhaustion / priority threshold lives here, NOT in
--      brain_settings (fixed-column singleton of flags and caps). Code
--      reads it at run time with the same defaults if the row is missing.
--      RLS on, admin SELECT (authenticated + is_admin()), service role
--      ALL, anon and PUBLIC revoked. Seeded ON CONFLICT DO NOTHING.
--   2. public.v_brain_search_ctr_30d  one row per listable active eBay
--      listing (ebay_status = 'active', ebay_listing_id set, not
--      ebay_do_not_list). One listing id = one row, so a variation group
--      (one group listing) counts once. Sums search_impressions /
--      search_views over the last search_window_days Eastern days,
--      search_days = days with search data, raw search_ctr_30d,
--      usable = search_days >= min_search_days AND
--               search_impressions_30d >= min_search_impressions.
--   3. public.v_brain_search_ctr_benchmark  over usable listings only:
--      basis 'store' (group_key 'store') plus one 'category' row per
--      products.ebay_category_id. p75_search_ctr = 75th percentile of raw
--      search CTR (the benchmark); pooled_search_ctr = sum views / sum
--      impressions of the group's usable listings (the smoothing prior,
--      per Phase 1 decision 2). meets_min = category has at least
--      min_category_listings usable listings (store: at least 1).
--   4. brain_listing_diagnoses.priority_score numeric(14,4) (missed
--      upside; written by the diagnosis run in a later phase).
--
-- Does not touch v_brain_visibility_triage or brain_settings.
-- No Edge function. No listing write. No cron.
-- Re-apply safe: IF NOT EXISTS / DROP ... IF EXISTS / CREATE OR REPLACE
-- VIEW; the seed keeps existing values.
-- Rollback: scripts/supabase/brain-search-ctr-rollback.sql
-- ================================================================

-- ---------------------------------------------------------------
-- 1. Config (one row)
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.brain_ctr_benchmark_config (
  id                        smallint PRIMARY KEY DEFAULT 1,
  min_search_days           integer       NOT NULL DEFAULT 7,
  min_search_impressions    integer       NOT NULL DEFAULT 200,
  bayes_prior_impressions   integer       NOT NULL DEFAULT 100,
  ctr_floor_start           numeric(6,4)  NOT NULL DEFAULT 0.015,
  ctr_floor_target          numeric(6,4)  NOT NULL DEFAULT 0.020,
  zero_sales_min_views      integer       NOT NULL DEFAULT 10,
  ctr_exhaust_window_days   integer       NOT NULL DEFAULT 90,
  ctr_exhaust_max_fails     integer       NOT NULL DEFAULT 2,
  ctr_floor_ramp            numeric(6,4)  NOT NULL DEFAULT 0.6,
  min_category_listings     integer       NOT NULL DEFAULT 4,
  search_window_days        integer       NOT NULL DEFAULT 30,
  priority_funnel_weight    numeric(10,4) NOT NULL DEFAULT 1,
  note                      text          NULL,
  created_at                timestamptz   NOT NULL DEFAULT now(),
  updated_at                timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT brain_ctr_benchmark_config_one_row_check CHECK (id = 1),
  CONSTRAINT brain_ctr_benchmark_config_search_days_check
    CHECK (min_search_days BETWEEN 1 AND 90),
  CONSTRAINT brain_ctr_benchmark_config_search_imp_check
    CHECK (min_search_impressions BETWEEN 1 AND 100000),
  CONSTRAINT brain_ctr_benchmark_config_prior_imp_check
    CHECK (bayes_prior_impressions BETWEEN 0 AND 100000),
  CONSTRAINT brain_ctr_benchmark_config_floor_check
    CHECK (ctr_floor_start > 0 AND ctr_floor_start <= 0.2
       AND ctr_floor_target >= ctr_floor_start AND ctr_floor_target <= 0.2),
  CONSTRAINT brain_ctr_benchmark_config_zero_views_check
    CHECK (zero_sales_min_views BETWEEN 1 AND 10000),
  CONSTRAINT brain_ctr_benchmark_config_exhaust_window_check
    CHECK (ctr_exhaust_window_days BETWEEN 7 AND 365),
  CONSTRAINT brain_ctr_benchmark_config_exhaust_fails_check
    CHECK (ctr_exhaust_max_fails BETWEEN 1 AND 10),
  CONSTRAINT brain_ctr_benchmark_config_ramp_check
    CHECK (ctr_floor_ramp > 0 AND ctr_floor_ramp <= 1),
  CONSTRAINT brain_ctr_benchmark_config_min_cat_check
    CHECK (min_category_listings BETWEEN 1 AND 100),
  CONSTRAINT brain_ctr_benchmark_config_window_check
    CHECK (search_window_days BETWEEN 7 AND 90),
  CONSTRAINT brain_ctr_benchmark_config_weight_check
    CHECK (priority_funnel_weight >= 0 AND priority_funnel_weight <= 1000)
);

COMMENT ON TABLE public.brain_ctr_benchmark_config IS
  'Plan 70: one row. Search-CTR judging thresholds (min search days/impressions, Bayes prior impressions, floor start/target/ramp, min category listings, search window), CTR-exhaustion window and max failed search-card experiments, zero-sales min views, and priority_funnel_weight. Read at run time with code defaults if missing; not brain_settings. Admin read, service role write.';

DROP TRIGGER IF EXISTS trg_brain_ctr_benchmark_config_updated_at ON public.brain_ctr_benchmark_config;
CREATE TRIGGER trg_brain_ctr_benchmark_config_updated_at
  BEFORE UPDATE ON public.brain_ctr_benchmark_config
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.brain_ctr_benchmark_config ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS brain_ctr_benchmark_config_admin_select ON public.brain_ctr_benchmark_config;
CREATE POLICY brain_ctr_benchmark_config_admin_select ON public.brain_ctr_benchmark_config
  FOR SELECT TO authenticated USING (COALESCE(public.is_admin(), false));

DROP POLICY IF EXISTS brain_ctr_benchmark_config_service_all ON public.brain_ctr_benchmark_config;
CREATE POLICY brain_ctr_benchmark_config_service_all ON public.brain_ctr_benchmark_config
  FOR ALL TO service_role USING (true) WITH CHECK (true);

REVOKE ALL ON TABLE public.brain_ctr_benchmark_config FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.brain_ctr_benchmark_config TO authenticated;
GRANT ALL ON TABLE public.brain_ctr_benchmark_config TO service_role;

INSERT INTO public.brain_ctr_benchmark_config (id) VALUES (1)
ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------
-- 2. Per-listing search CTR (last search_window_days Eastern days)
-- ---------------------------------------------------------------
CREATE OR REPLACE VIEW public.v_brain_search_ctr_30d
WITH (security_invoker = true)
AS
WITH cfg AS (
  -- Aggregate over the singleton: always one row; code defaults if missing.
  SELECT
    COALESCE(max(c.min_search_days), 7)          AS min_search_days,
    COALESCE(max(c.min_search_impressions), 200) AS min_search_impressions,
    COALESCE(max(c.search_window_days), 30)      AS search_window_days
  FROM public.brain_ctr_benchmark_config c
  WHERE c.id = 1
),
win AS (
  SELECT (now() AT TIME ZONE 'America/New_York')::date AS today_et, cfg.*
  FROM cfg
),
listings AS (
  -- One row per eBay listing id: a variation group is one listing.
  SELECT
    p.ebay_listing_id                          AS listing_id,
    min(p.code)                                AS product_code,
    min(p.ebay_category_id)                    AS ebay_category_id,
    bool_or(p.ebay_item_group_key IS NOT NULL) AS is_variation_group
  FROM public.products p
  WHERE p.ebay_status = 'active'
    AND p.ebay_listing_id IS NOT NULL
    AND COALESCE(p.ebay_do_not_list, false) = false
  GROUP BY p.ebay_listing_id
),
tr AS (
  SELECT
    t.listing_id,
    sum(t.search_impressions)::bigint             AS search_impressions_30d,
    sum(COALESCE(t.search_views, 0))::bigint      AS search_views_30d,
    count(DISTINCT t.metric_date)::int            AS search_days
  FROM public.brain_ebay_listing_traffic t
  CROSS JOIN win w
  WHERE t.search_impressions IS NOT NULL
    AND t.metric_date >  w.today_et - w.search_window_days
    AND t.metric_date <= w.today_et
  GROUP BY t.listing_id
)
SELECT
  l.listing_id,
  l.product_code,
  l.ebay_category_id,
  l.is_variation_group,
  COALESCE(tr.search_impressions_30d, 0)::bigint AS search_impressions_30d,
  COALESCE(tr.search_views_30d, 0)::bigint       AS search_views_30d,
  COALESCE(tr.search_days, 0)::int               AS search_days,
  CASE WHEN COALESCE(tr.search_impressions_30d, 0) > 0
       THEN round(tr.search_views_30d::numeric / tr.search_impressions_30d, 6)
  END                                            AS search_ctr_30d,
  (COALESCE(tr.search_days, 0) >= w.min_search_days
   AND COALESCE(tr.search_impressions_30d, 0) >= w.min_search_impressions) AS usable,
  w.search_window_days,
  w.min_search_days,
  w.min_search_impressions
FROM listings l
CROSS JOIN win w
LEFT JOIN tr ON tr.listing_id = l.listing_id;

COMMENT ON VIEW public.v_brain_search_ctr_30d IS
  'KK Brain plan 70: per listable active eBay listing (variation group = one listing), search impressions/views summed over the last search_window_days Eastern days from brain_ebay_listing_traffic, search_days with data, raw search_ctr_30d = views / impressions, usable = meets min_search_days and min_search_impressions from brain_ctr_benchmark_config. Read-only.';

REVOKE ALL ON TABLE public.v_brain_search_ctr_30d FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.v_brain_search_ctr_30d TO authenticated;
GRANT SELECT ON TABLE public.v_brain_search_ctr_30d TO service_role;

-- ---------------------------------------------------------------
-- 3. Benchmarks (usable listings only): store + per category
-- ---------------------------------------------------------------
CREATE OR REPLACE VIEW public.v_brain_search_ctr_benchmark
WITH (security_invoker = true)
AS
WITH cfg AS (
  SELECT COALESCE(max(c.min_category_listings), 4) AS min_category_listings
  FROM public.brain_ctr_benchmark_config c
  WHERE c.id = 1
),
u AS (
  SELECT s.*
  FROM public.v_brain_search_ctr_30d s
  WHERE s.usable
)
SELECT
  'store'::text                                   AS basis,
  'store'::text                                   AS group_key,
  count(*)::int                                   AS listing_count,
  round((percentile_cont(0.75) WITHIN GROUP (ORDER BY u.search_ctr_30d))::numeric, 6) AS p75_search_ctr,
  round(sum(u.search_views_30d)::numeric / NULLIF(sum(u.search_impressions_30d), 0), 6) AS pooled_search_ctr,
  (count(*) >= 1)                                 AS meets_min
FROM u
UNION ALL
SELECT
  'category'::text,
  u.ebay_category_id,
  count(*)::int,
  round((percentile_cont(0.75) WITHIN GROUP (ORDER BY u.search_ctr_30d))::numeric, 6),
  round(sum(u.search_views_30d)::numeric / NULLIF(sum(u.search_impressions_30d), 0), 6),
  (count(*) >= max(cfg.min_category_listings))
FROM u
CROSS JOIN cfg
WHERE u.ebay_category_id IS NOT NULL
GROUP BY u.ebay_category_id;

COMMENT ON VIEW public.v_brain_search_ctr_benchmark IS
  'KK Brain plan 70: search-CTR benchmarks over usable listings of v_brain_search_ctr_30d. basis store (group_key store) or category (group_key = products.ebay_category_id). p75_search_ctr = top-quartile raw search CTR (benchmark); pooled_search_ctr = sum views / sum impressions (smoothing prior). meets_min = category has >= min_category_listings usable listings; otherwise code falls back to store. Read-only.';

REVOKE ALL ON TABLE public.v_brain_search_ctr_benchmark FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.v_brain_search_ctr_benchmark TO authenticated;
GRANT SELECT ON TABLE public.v_brain_search_ctr_benchmark TO service_role;

-- ---------------------------------------------------------------
-- 4. Diagnosis priority column
-- ---------------------------------------------------------------
ALTER TABLE public.brain_listing_diagnoses
  ADD COLUMN IF NOT EXISTS priority_score numeric(14,4);

COMMENT ON COLUMN public.brain_listing_diagnoses.priority_score IS
  'Plan 70: deterministic missed-upside score (low_ctr: weight x search impressions x max(0, target - smoothed CTR); low_conversion: weight x warm views x unit value; other causes: expected profit USD). Catalog rank sorts by it DESC, then expected_profit DESC, then sku ASC. NULL on rows written before plan 70.';
