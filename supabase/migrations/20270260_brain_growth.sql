-- ================================================================
-- KK Brain winner cloning and organic impression growth
-- (brain/72-winner-cloning-and-impression-growth phase 2)
--
-- STATUS: NOT APPLIED. Apply only in the plan's apply phase via
--   node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270260_brain_growth.sql
-- Never supabase db push.
-- Selftest after apply (always rolls back):
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-growth-selftest.sql --expect-error brain_growth_selftest_passed
-- Check (SELECT-only): scripts/supabase/brain-growth-check.sql
-- Rollback:            scripts/supabase/brain-growth-rollback.sql
--
-- Phase 1 findings baked in (README 2026-12-22):
--   - Finding (k): qty_available reads v_brain_sku_cover.available;
--     days_of_stock reads v_brain_sku_cover.days_of_cover (NULL when velocity = 0).
--   - Finding (l): brain_market_comps already retains daily visibility_rank_probe
--     history (source = 'ebay_api_own', raw->>'kind' = 'visibility_rank_probe',
--     observed_on, raw->>'position', raw->>'keyword'). Therefore
--     public.brain_growth_rank_snapshots is NOT created. SKU join normalizes
--     hyphens/underscores (KK-0064 / KK_0064) and matches raw->>'listing_id'.
--   - Finding (n): brain_family_refusals is family-only, has no category scope,
--     no TTL/expiry, and writes on first revert. Therefore we create the new
--     public.brain_growth_antipatterns table (default kept) and do not touch
--     plan 64 tables.
--   - Finding (o): v_brain_market_comps_context is per-SKU grain; the scorecard
--     view aggregates it by products.ebay_category_id directly (not evidence.market).
--
-- What this adds:
--   1. public.brain_growth_config               (one row id = 1; NOT brain_settings)
--   2. public.brain_growth_proposals            (clone / aspect_fill / ad_boost /
--                                                margin_recovery_price / ad_taper /
--                                                fresh_relist; fresh_relist decision lock)
--   3. public.brain_growth_antipatterns         (family / category; title / photo; TTL)
--   4. public.v_brain_growth_winners            (security_invoker; proven converters +
--                                                stock, organic rank, demand_tier)
--   5. public.v_brain_category_domination_scorecard (security_invoker; read-only)
--
-- Does not use brain_settings. Does not touch plan 64, 70, or 71 tables.
-- No Edge function. No listing write. No cron.
-- Re-apply safe: IF NOT EXISTS / DROP ... IF EXISTS / CREATE OR REPLACE VIEW.
-- ================================================================

-- ---------------------------------------------------------------
-- 1. Config (one row, id = 1)
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.brain_growth_config (
  id                              smallint      PRIMARY KEY DEFAULT 1,
  -- Cloning & winners
  clone_max_receivers_per_win     integer       NOT NULL DEFAULT 3,
  clone_category_scope            boolean       NOT NULL DEFAULT true,
  winner_min_sales_30d            integer       NOT NULL DEFAULT 2,
  winner_ad_enabled               boolean       NOT NULL DEFAULT false,
  winner_ad_max_rate_pct          numeric(5,2)  NULL DEFAULT NULL,
  winner_ad_raise_points          numeric(5,2)  NOT NULL DEFAULT 2,
  winner_ad_max_listings          integer       NOT NULL DEFAULT 3,
  aspect_fill_daily_cap           integer       NOT NULL DEFAULT 3,
  offer_context_enabled           boolean       NOT NULL DEFAULT false,
  offer_above_median_pct          numeric(5,2)  NOT NULL DEFAULT 5,
  -- Stock & organic-rank guards
  min_ad_boost_stock              integer       NOT NULL DEFAULT 3,
  min_ad_boost_days_of_stock      integer       NOT NULL DEFAULT 14,
  velocity_window_days            integer       NOT NULL DEFAULT 30,
  ad_boost_organic_skip_top       integer       NOT NULL DEFAULT 3,
  ad_boost_rank_max               integer       NOT NULL DEFAULT 25,
  rank_max_age_days               integer       NOT NULL DEFAULT 7,
  -- Demand weights (plan 71 demand_tier)
  demand_weight_high              numeric(6,3)  NOT NULL DEFAULT 1.5,
  demand_weight_balanced          numeric(6,3)  NOT NULL DEFAULT 1.0,
  demand_weight_crowded           numeric(6,3)  NOT NULL DEFAULT 0.5,
  -- Margin recovery (proposal-only; no price writer in plan 72)
  margin_recovery_enabled         boolean       NOT NULL DEFAULT false,
  margin_recovery_step_min_pct    numeric(5,2)  NOT NULL DEFAULT 5,
  margin_recovery_step_max_pct    numeric(5,2)  NOT NULL DEFAULT 10,
  -- Ad taper (Promoted Listings launchpad)
  ad_taper_enabled                boolean       NOT NULL DEFAULT false,
  ad_taper_top_rank               integer       NOT NULL DEFAULT 3,
  ad_taper_hold_days              integer       NOT NULL DEFAULT 14,
  ad_taper_step_points            numeric(5,2)  NOT NULL DEFAULT 2,
  -- Category / family anti-patterns
  antipattern_min_reverts         integer       NOT NULL DEFAULT 2,
  antipattern_window_days         integer       NOT NULL DEFAULT 90,
  antipattern_ttl_days            integer       NOT NULL DEFAULT 180,
  -- Fresh relist (proposal-only, owner-gated; no end/relist writer)
  fresh_relist_enabled            boolean       NOT NULL DEFAULT false,
  fresh_relist_min_stock          integer       NOT NULL DEFAULT 3,
  fresh_relist_zero_sales_days    integer       NOT NULL DEFAULT 60,
  fresh_relist_stalled_impressions integer      NOT NULL DEFAULT 25,
  fresh_relist_min_sell_through   numeric(6,2)  NULL DEFAULT NULL,
  -- Metadata
  note                            text          NULL,
  created_at                      timestamptz   NOT NULL DEFAULT now(),
  updated_at                      timestamptz   NOT NULL DEFAULT now(),

  CONSTRAINT brain_growth_config_one_row_check
    CHECK (id = 1),
  CONSTRAINT brain_growth_config_clone_receivers_check
    CHECK (clone_max_receivers_per_win BETWEEN 1 AND 20),
  CONSTRAINT brain_growth_config_winner_sales_check
    CHECK (winner_min_sales_30d >= 1),
  CONSTRAINT brain_growth_config_winner_ad_max_rate_check
    CHECK (winner_ad_max_rate_pct IS NULL OR (winner_ad_max_rate_pct >= 2 AND winner_ad_max_rate_pct <= 10)),
  CONSTRAINT brain_growth_config_winner_ad_raise_check
    CHECK (winner_ad_raise_points > 0 AND winner_ad_raise_points <= 10),
  CONSTRAINT brain_growth_config_winner_ad_max_listings_check
    CHECK (winner_ad_max_listings >= 1),
  CONSTRAINT brain_growth_config_aspect_cap_check
    CHECK (aspect_fill_daily_cap >= 0),
  CONSTRAINT brain_growth_config_offer_above_median_check
    CHECK (offer_above_median_pct >= 0 AND offer_above_median_pct <= 50),
  CONSTRAINT brain_growth_config_stock_guard_check
    CHECK (min_ad_boost_stock >= 1 AND min_ad_boost_days_of_stock >= 1 AND velocity_window_days BETWEEN 7 AND 90),
  CONSTRAINT brain_growth_config_rank_guard_check
    CHECK (ad_boost_organic_skip_top >= 1 AND ad_boost_rank_max >= 1 AND ad_boost_rank_max > ad_boost_organic_skip_top AND rank_max_age_days BETWEEN 1 AND 30),
  CONSTRAINT brain_growth_config_demand_weights_check
    CHECK (demand_weight_high > 0 AND demand_weight_high <= 5
           AND demand_weight_balanced > 0 AND demand_weight_balanced <= 5
           AND demand_weight_crowded > 0 AND demand_weight_crowded <= 5),
  CONSTRAINT brain_growth_config_margin_recovery_step_check
    CHECK (margin_recovery_step_min_pct > 0 AND margin_recovery_step_min_pct <= 10
           AND margin_recovery_step_max_pct > 0 AND margin_recovery_step_max_pct <= 10
           AND margin_recovery_step_max_pct >= margin_recovery_step_min_pct),
  CONSTRAINT brain_growth_config_ad_taper_check
    CHECK (ad_taper_top_rank >= 1 AND ad_taper_hold_days >= 1
           AND ad_taper_step_points >= 1 AND ad_taper_step_points <= 10),
  CONSTRAINT brain_growth_config_antipattern_check
    CHECK (antipattern_min_reverts >= 2 AND antipattern_window_days BETWEEN 7 AND 365
           AND antipattern_ttl_days BETWEEN 7 AND 730),
  CONSTRAINT brain_growth_config_fresh_relist_check
    CHECK (fresh_relist_min_stock >= 1 AND fresh_relist_zero_sales_days >= 14
           AND fresh_relist_stalled_impressions >= 0
           AND (fresh_relist_min_sell_through IS NULL OR (fresh_relist_min_sell_through >= 0 AND fresh_relist_min_sell_through <= 100)))
);

COMMENT ON TABLE public.brain_growth_config IS
  'Plan 72: singleton config (id = 1) for winner cloning, Recommended aspects, proven-converter ad boost/taper, demand weights, anti-patterns, margin recovery, and fresh-relist proposals. All write/proposal flags ship false and winner_ad_max_rate_pct ships NULL until Justin sets ceilings in phase 9. Admin read, service role write.';

DROP TRIGGER IF EXISTS trg_brain_growth_config_updated_at ON public.brain_growth_config;
CREATE TRIGGER trg_brain_growth_config_updated_at
  BEFORE UPDATE ON public.brain_growth_config
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.brain_growth_config ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS brain_growth_config_admin_select ON public.brain_growth_config;
CREATE POLICY brain_growth_config_admin_select ON public.brain_growth_config
  FOR SELECT TO authenticated USING (COALESCE(public.is_admin(), false));

DROP POLICY IF EXISTS brain_growth_config_service_all ON public.brain_growth_config;
CREATE POLICY brain_growth_config_service_all ON public.brain_growth_config
  FOR ALL TO service_role USING (true) WITH CHECK (true);

REVOKE ALL ON TABLE public.brain_growth_config FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.brain_growth_config TO authenticated;
GRANT ALL ON TABLE public.brain_growth_config TO service_role;

INSERT INTO public.brain_growth_config (id) VALUES (1)
ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------
-- 2. Proposals (all 6 plan 72 kinds)
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.brain_growth_proposals (
  id                uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  kind              text          NOT NULL,
  ebay_listing_id   text          NOT NULL,
  sku               text          NOT NULL,
  product_id        uuid          NULL REFERENCES public.products(id) ON DELETE SET NULL,
  family_key        text          NULL,
  ebay_category_id  text          NULL,
  pattern_key       text          NOT NULL DEFAULT '',
  payload           jsonb         NOT NULL DEFAULT '{}'::jsonb,
  priority_score    numeric(14,4) NULL,
  growth_rank_score numeric(14,4) NULL,
  status            text          NOT NULL DEFAULT 'proposed',
  dry_run           boolean       NOT NULL DEFAULT false,
  decided_at        timestamptz   NULL,
  decided_by        text          NULL,
  decision_reason   text          NULL,
  applied_at        timestamptz   NULL,
  created_at        timestamptz   NOT NULL DEFAULT now(),
  updated_at        timestamptz   NOT NULL DEFAULT now(),

  CONSTRAINT brain_growth_proposals_kind_check
    CHECK (kind IN ('clone', 'aspect_fill', 'ad_boost', 'margin_recovery_price', 'ad_taper', 'fresh_relist')),
  CONSTRAINT brain_growth_proposals_status_check
    CHECK (status IN ('proposed', 'queued', 'applied', 'dismissed', 'expired')),
  CONSTRAINT brain_growth_proposals_listing_check
    CHECK (btrim(ebay_listing_id) <> ''),
  CONSTRAINT brain_growth_proposals_sku_check
    CHECK (btrim(sku) <> ''),
  CONSTRAINT brain_growth_proposals_fresh_relist_decided_check
    CHECK (kind <> 'fresh_relist' OR status = 'proposed' OR (decided_by IS NOT NULL AND btrim(decided_by) <> ''))
);

COMMENT ON TABLE public.brain_growth_proposals IS
  'Plan 72: ranked growth proposals (clone, aspect_fill, ad_boost, margin_recovery_price, ad_taper, fresh_relist). One open proposal (proposed/queued) per (ebay_listing_id, kind, pattern_key, dry_run). fresh_relist cannot leave proposed without decided_by. Admin read, service role write.';

CREATE UNIQUE INDEX IF NOT EXISTS brain_growth_proposals_open_uniq
  ON public.brain_growth_proposals (ebay_listing_id, kind, pattern_key, dry_run)
  WHERE status IN ('proposed', 'queued');

CREATE INDEX IF NOT EXISTS brain_growth_proposals_status_kind_rank_idx
  ON public.brain_growth_proposals (status, kind, growth_rank_score DESC NULLS LAST);

CREATE INDEX IF NOT EXISTS brain_growth_proposals_cat_kind_status_idx
  ON public.brain_growth_proposals (ebay_category_id, kind, status);

CREATE INDEX IF NOT EXISTS brain_growth_proposals_sku_kind_status_idx
  ON public.brain_growth_proposals (sku, kind, status);

DROP TRIGGER IF EXISTS trg_brain_growth_proposals_updated_at ON public.brain_growth_proposals;
CREATE TRIGGER trg_brain_growth_proposals_updated_at
  BEFORE UPDATE ON public.brain_growth_proposals
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.brain_growth_proposals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS brain_growth_proposals_admin_select ON public.brain_growth_proposals;
CREATE POLICY brain_growth_proposals_admin_select ON public.brain_growth_proposals
  FOR SELECT TO authenticated USING (COALESCE(public.is_admin(), false));

DROP POLICY IF EXISTS brain_growth_proposals_service_all ON public.brain_growth_proposals;
CREATE POLICY brain_growth_proposals_service_all ON public.brain_growth_proposals
  FOR ALL TO service_role USING (true) WITH CHECK (true);

REVOKE ALL ON TABLE public.brain_growth_proposals FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.brain_growth_proposals TO authenticated;
GRANT ALL ON TABLE public.brain_growth_proposals TO service_role;

-- ---------------------------------------------------------------
-- 3. Anti-patterns (new table per Phase 1 finding n)
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.brain_growth_antipatterns (
  id                uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  scope             text          NOT NULL,
  family_key        text          NULL,
  ebay_category_id  text          NULL,
  lever             text          NOT NULL,
  pattern_key       text          NOT NULL,
  reverted_count    integer       NOT NULL DEFAULT 2,
  experiment_ids    uuid[]        NOT NULL DEFAULT '{}'::uuid[],
  first_reverted_at timestamptz   NOT NULL,
  last_reverted_at  timestamptz   NOT NULL,
  expires_at        timestamptz   NOT NULL,
  status            text          NOT NULL DEFAULT 'active',
  note              text          NULL,
  created_at        timestamptz   NOT NULL DEFAULT now(),
  updated_at        timestamptz   NOT NULL DEFAULT now(),

  CONSTRAINT brain_growth_antipatterns_scope_check
    CHECK (scope IN ('family', 'category')),
  CONSTRAINT brain_growth_antipatterns_scope_key_check
    CHECK (
      (scope = 'family' AND family_key IS NOT NULL AND btrim(family_key) <> '')
      OR (scope = 'category' AND ebay_category_id IS NOT NULL AND btrim(ebay_category_id) <> '')
    ),
  CONSTRAINT brain_growth_antipatterns_lever_check
    CHECK (lever IN ('title', 'photo')),
  CONSTRAINT brain_growth_antipatterns_pattern_key_check
    CHECK (btrim(pattern_key) <> ''),
  CONSTRAINT brain_growth_antipatterns_reverted_count_check
    CHECK (reverted_count >= 2),
  CONSTRAINT brain_growth_antipatterns_experiment_ids_check
    CHECK (cardinality(experiment_ids) >= 2),
  CONSTRAINT brain_growth_antipatterns_time_order_check
    CHECK (last_reverted_at >= first_reverted_at AND expires_at > last_reverted_at),
  CONSTRAINT brain_growth_antipatterns_status_check
    CHECK (status IN ('active', 'expired', 'lifted'))
);

COMMENT ON TABLE public.brain_growth_antipatterns IS
  'Plan 72: title/photo patterns that closed reverted >= antipattern_min_reverts times in antipattern_window_days within a family_key or ebay_category_id (real experiments only, is_test = false). Separate from plan 64 brain_family_refusals per Phase 1 finding (n). Admin read, service role write.';

CREATE UNIQUE INDEX IF NOT EXISTS brain_growth_antipatterns_active_uniq
  ON public.brain_growth_antipatterns (
    scope,
    COALESCE(family_key, ''),
    COALESCE(ebay_category_id, ''),
    lever,
    pattern_key
  )
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS brain_growth_antipatterns_status_expires_idx
  ON public.brain_growth_antipatterns (status, expires_at);

DROP TRIGGER IF EXISTS trg_brain_growth_antipatterns_updated_at ON public.brain_growth_antipatterns;
CREATE TRIGGER trg_brain_growth_antipatterns_updated_at
  BEFORE UPDATE ON public.brain_growth_antipatterns
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.brain_growth_antipatterns ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS brain_growth_antipatterns_admin_select ON public.brain_growth_antipatterns;
CREATE POLICY brain_growth_antipatterns_admin_select ON public.brain_growth_antipatterns
  FOR SELECT TO authenticated USING (COALESCE(public.is_admin(), false));

DROP POLICY IF EXISTS brain_growth_antipatterns_service_all ON public.brain_growth_antipatterns;
CREATE POLICY brain_growth_antipatterns_service_all ON public.brain_growth_antipatterns
  FOR ALL TO service_role USING (true) WITH CHECK (true);

REVOKE ALL ON TABLE public.brain_growth_antipatterns FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.brain_growth_antipatterns TO authenticated;
GRANT ALL ON TABLE public.brain_growth_antipatterns TO service_role;

-- ---------------------------------------------------------------
-- 4. View: v_brain_growth_winners (proven converters)
-- ---------------------------------------------------------------
CREATE OR REPLACE VIEW public.v_brain_growth_winners
WITH (security_invoker = true)
AS
WITH gcfg AS (
  SELECT
    COALESCE(max(c.winner_min_sales_30d), 2)          AS winner_min_sales_30d,
    COALESCE(max(c.winner_ad_raise_points), 2::numeric) AS winner_ad_raise_points,
    COALESCE(max(c.min_ad_boost_stock), 3)            AS min_ad_boost_stock,
    COALESCE(max(c.min_ad_boost_days_of_stock), 14)   AS min_ad_boost_days_of_stock,
    COALESCE(max(c.ad_boost_organic_skip_top), 3)     AS ad_boost_organic_skip_top,
    COALESCE(max(c.ad_boost_rank_max), 25)            AS ad_boost_rank_max,
    COALESCE(max(c.rank_max_age_days), 7)             AS rank_max_age_days
  FROM public.brain_growth_config c
  WHERE c.id = 1
),
ctrcfg AS (
  SELECT COALESCE(max(c.bayes_prior_impressions), 100) AS bayes_prior_impressions
  FROM public.brain_ctr_benchmark_config c
  WHERE c.id = 1
),
store_bench AS (
  SELECT p75_search_ctr, pooled_search_ctr
  FROM public.v_brain_search_ctr_benchmark
  WHERE basis = 'store' AND group_key = 'store'
  LIMIT 1
),
latest_rank AS (
  SELECT DISTINCT ON (
    COALESCE(NULLIF(btrim(mc.raw->>'listing_id'), ''), replace(upper(btrim(mc.sku)), '-', '_'))
  )
    NULLIF(btrim(mc.raw->>'listing_id'), '')         AS probe_listing_id,
    replace(upper(btrim(mc.sku)), '-', '_')          AS norm_sku,
    CASE WHEN (mc.raw->>'position') ~ '^[0-9]+$'
         THEN (mc.raw->>'position')::integer
         ELSE NULL
    END                                              AS organic_rank,
    mc.observed_on                                   AS organic_rank_date,
    NULLIF(btrim(mc.raw->>'keyword'), '')            AS organic_rank_keyword
  FROM public.brain_market_comps mc
  WHERE mc.source = 'ebay_api_own'
    AND mc.raw->>'kind' = 'visibility_rank_probe'
    AND COALESCE(mc.is_test, false) = false
    AND mc.voided_at IS NULL
  ORDER BY
    COALESCE(NULLIF(btrim(mc.raw->>'listing_id'), ''), replace(upper(btrim(mc.sku)), '-', '_')),
    mc.observed_on DESC,
    mc.created_at DESC
),
base AS (
  SELECT
    p.id                                             AS product_id,
    p.code                                           AS sku,
    s.listing_id                                     AS ebay_listing_id,
    p.ebay_category_id,
    fm.family_key,
    s.search_impressions_30d,
    s.search_views_30d,
    s.search_ctr_30d,
    CASE WHEN cb.meets_min IS TRUE THEN 'category:' || p.ebay_category_id ELSE 'store' END AS ctr_basis,
    COALESCE(CASE WHEN cb.meets_min IS TRUE THEN cb.p75_search_ctr END, sb.p75_search_ctr) AS p75_search_ctr,
    COALESCE(CASE WHEN cb.meets_min IS TRUE THEN cb.pooled_search_ctr END, sb.pooled_search_ctr) AS pooled_search_ctr,
    round(
      (s.search_views_30d::numeric
        + ctrcfg.bayes_prior_impressions::numeric
          * COALESCE(CASE WHEN cb.meets_min IS TRUE THEN cb.pooled_search_ctr END, sb.pooled_search_ctr, 0::numeric)
      ) / NULLIF(s.search_impressions_30d::numeric + ctrcfg.bayes_prior_impressions::numeric, 0),
      6
    )                                                AS smoothed_search_ctr,
    COALESCE(vel.ebay_units_30d, 0)::integer         AS sales_30d,
    vel.units_per_day_30d,
    p.ebay_price_cents,
    p.ebay_ad_id,
    p.ebay_ad_rate_pct,
    pu.profit_per_unit_cents,
    CASE WHEN p.ebay_price_cents IS NOT NULL
         THEN round(p.ebay_price_cents::numeric * gcfg.winner_ad_raise_points / 100.0)::integer
         ELSE NULL
    END                                              AS proposed_ad_fee_cents,
    CASE WHEN pu.profit_per_unit_cents IS NOT NULL AND p.ebay_price_cents IS NOT NULL
         THEN pu.profit_per_unit_cents
              - round(p.ebay_price_cents::numeric * gcfg.winner_ad_raise_points / 100.0)::integer
         ELSE NULL
    END                                              AS profit_after_ad_fee_cents,
    COALESCE(cov.available, 0)::integer              AS qty_available,
    cov.days_of_cover                                AS days_of_stock,
    rk.organic_rank,
    rk.organic_rank_date,
    rk.organic_rank_keyword,
    CASE WHEN rk.organic_rank_date IS NOT NULL
         THEN ((now() AT TIME ZONE 'America/New_York')::date - rk.organic_rank_date)
         ELSE NULL
    END                                              AS organic_rank_age_days,
    mkt.demand_tier,
    mkt.sell_through_rate,
    mkt.top10_median_landed,
    mkt.our_landed_cents,
    mkt.comps_age_days,
    gcfg.winner_min_sales_30d,
    gcfg.min_ad_boost_stock,
    gcfg.min_ad_boost_days_of_stock,
    gcfg.ad_boost_organic_skip_top,
    gcfg.ad_boost_rank_max,
    gcfg.rank_max_age_days
  FROM public.v_brain_search_ctr_30d s
  JOIN public.products p
    ON p.ebay_listing_id = s.listing_id
   AND p.code = s.product_code
  CROSS JOIN gcfg
  CROSS JOIN ctrcfg
  LEFT JOIN store_bench sb ON true
  LEFT JOIN public.v_brain_search_ctr_benchmark cb
    ON cb.basis = 'category' AND cb.group_key = p.ebay_category_id
  LEFT JOIN public.brain_family_members fm
    ON fm.sku = p.code
  LEFT JOIN public.v_brain_sku_velocity vel
    ON vel.product_id = p.id
  LEFT JOIN public.v_brain_sku_cover cov
    ON cov.product_id = p.id
  LEFT JOIN public.v_brain_sku_profit_unit pu
    ON pu.product_id = p.id AND pu.channel = 'ebay'
  LEFT JOIN public.v_brain_market_comps_context mkt
    ON mkt.product_id = p.id
  LEFT JOIN LATERAL (
    SELECT r.organic_rank, r.organic_rank_date, r.organic_rank_keyword
    FROM latest_rank r
    WHERE r.probe_listing_id = p.ebay_listing_id
       OR r.norm_sku = replace(upper(btrim(p.code)), '-', '_')
    ORDER BY (r.probe_listing_id = p.ebay_listing_id) DESC, r.organic_rank_date DESC
    LIMIT 1
  ) rk ON true
  WHERE s.usable IS TRUE
    AND COALESCE(p.ebay_do_not_list, false) = false
    AND COALESCE(p.site_only_backorder, false) = false
    AND upper(p.code) NOT IN (
      'KK-0025', 'KK-0034', 'KK-0034B', 'KK-0054',
      'KK-0067', 'KK-0069', 'KK-0067-0069B'
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.brain_experiments e
      WHERE e.sku = p.code
        AND e.status = 'active'
        AND COALESCE(e.is_test, false) = false
        AND e.lever IN ('price', 'ebay_price', 'ads', 'ebay_ads', 'best_offer', 'ebay_best_offer')
    )
)
SELECT
  b.product_id,
  b.sku,
  b.ebay_listing_id,
  b.ebay_category_id,
  b.family_key,
  b.search_impressions_30d,
  b.search_views_30d,
  b.search_ctr_30d,
  b.smoothed_search_ctr,
  b.p75_search_ctr,
  b.ctr_basis,
  b.sales_30d,
  b.units_per_day_30d,
  b.ebay_price_cents,
  b.ebay_ad_id,
  b.ebay_ad_rate_pct,
  b.profit_per_unit_cents,
  b.proposed_ad_fee_cents,
  b.profit_after_ad_fee_cents,
  b.qty_available,
  b.days_of_stock,
  b.organic_rank,
  b.organic_rank_date,
  b.organic_rank_keyword,
  b.organic_rank_age_days,
  b.demand_tier,
  b.sell_through_rate,
  b.top10_median_landed,
  b.our_landed_cents,
  b.comps_age_days,
  (b.qty_available >= b.min_ad_boost_stock
   AND (b.days_of_stock IS NULL OR b.days_of_stock >= b.min_ad_boost_days_of_stock)) AS stock_guard_ok,
  (b.organic_rank IS NOT NULL
   AND b.organic_rank_age_days IS NOT NULL
   AND b.organic_rank_age_days <= b.rank_max_age_days
   AND b.organic_rank > b.ad_boost_organic_skip_top
   AND b.organic_rank <= b.ad_boost_rank_max) AS rank_guard_ok
FROM base b
WHERE b.p75_search_ctr IS NOT NULL
  AND b.smoothed_search_ctr >= b.p75_search_ctr
  AND b.sales_30d >= b.winner_min_sales_30d
  AND b.qty_available > 0
  AND b.profit_after_ad_fee_cents >= 200;

COMMENT ON VIEW public.v_brain_growth_winners IS
  'Plan 72: proven converters (usable plan 70 search CTR, smoothed_search_ctr >= p75_search_ctr, sales_30d >= winner_min_sales_30d, in stock, profit after proposed ad fee >= $2 floor, no open price/ads/best_offer experiment, excluding do-not-list, backorder, and frozen coins) with qty_available, days_of_stock, latest plan 61 organic rank + date, and plan 71 demand_tier. Read-only, security_invoker.';

REVOKE ALL ON TABLE public.v_brain_growth_winners FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.v_brain_growth_winners TO authenticated;
GRANT SELECT ON TABLE public.v_brain_growth_winners TO service_role;

-- ---------------------------------------------------------------
-- 5. View: v_brain_category_domination_scorecard (read-only)
-- ---------------------------------------------------------------
CREATE OR REPLACE VIEW public.v_brain_category_domination_scorecard
WITH (security_invoker = true)
AS
WITH gcfg AS (
  SELECT
    COALESCE(max(c.rank_max_age_days), 7)             AS rank_max_age_days,
    COALESCE(max(c.min_ad_boost_stock), 3)            AS min_ad_boost_stock,
    COALESCE(max(c.min_ad_boost_days_of_stock), 14)   AS min_ad_boost_days_of_stock
  FROM public.brain_growth_config c
  WHERE c.id = 1
),
ctrcfg AS (
  SELECT COALESCE(max(c.bayes_prior_impressions), 100) AS bayes_prior_impressions
  FROM public.brain_ctr_benchmark_config c
  WHERE c.id = 1
),
mktcfg AS (
  SELECT
    COALESCE(max(c.max_comps_age_days), 7)            AS max_comps_age_days,
    COALESCE(max(c.sell_through_high_pct), 50::numeric) AS sell_through_high_pct,
    COALESCE(max(c.sell_through_low_pct), 20::numeric)  AS sell_through_low_pct
  FROM public.brain_market_comps_config c
  WHERE c.id = 1
),
store_bench AS (
  SELECT p75_search_ctr, pooled_search_ctr
  FROM public.v_brain_search_ctr_benchmark
  WHERE basis = 'store' AND group_key = 'store'
  LIMIT 1
),
active_listings AS (
  SELECT
    p.id               AS product_id,
    p.code             AS sku,
    p.ebay_listing_id,
    p.ebay_category_id
  FROM public.products p
  WHERE p.is_active IS TRUE
    AND p.ebay_status = 'active'
    AND p.ebay_listing_id IS NOT NULL
    AND btrim(p.ebay_listing_id) <> ''
    AND p.ebay_category_id IS NOT NULL
    AND btrim(p.ebay_category_id) <> ''
    AND COALESCE(p.ebay_do_not_list, false) = false
    AND COALESCE(p.site_only_backorder, false) = false
    AND upper(p.code) NOT IN (
      'KK-0025', 'KK-0034', 'KK-0034B', 'KK-0054',
      'KK-0067', 'KK-0069', 'KK-0067-0069B'
    )
),
latest_rank AS (
  SELECT DISTINCT ON (
    COALESCE(NULLIF(btrim(mc.raw->>'listing_id'), ''), replace(upper(btrim(mc.sku)), '-', '_'))
  )
    NULLIF(btrim(mc.raw->>'listing_id'), '')         AS probe_listing_id,
    replace(upper(btrim(mc.sku)), '-', '_')          AS norm_sku,
    CASE WHEN (mc.raw->>'position') ~ '^[0-9]+$'
         THEN (mc.raw->>'position')::integer
         ELSE NULL
    END                                              AS organic_rank,
    mc.observed_on                                   AS organic_rank_date
  FROM public.brain_market_comps mc
  WHERE mc.source = 'ebay_api_own'
    AND mc.raw->>'kind' = 'visibility_rank_probe'
    AND COALESCE(mc.is_test, false) = false
    AND mc.voided_at IS NULL
  ORDER BY
    COALESCE(NULLIF(btrim(mc.raw->>'listing_id'), ''), replace(upper(btrim(mc.sku)), '-', '_')),
    mc.observed_on DESC,
    mc.created_at DESC
),
listing_metrics AS (
  SELECT
    al.ebay_category_id,
    al.product_id,
    al.sku,
    al.ebay_listing_id,
    CASE
      WHEN rk.organic_rank IS NOT NULL
       AND rk.organic_rank <= 10
       AND ((now() AT TIME ZONE 'America/New_York')::date - rk.organic_rank_date) <= gcfg.rank_max_age_days
      THEN 1 ELSE 0
    END                                              AS is_top10_organic,
    CASE WHEN s.usable IS TRUE THEN
      round(
        (s.search_views_30d::numeric
          + ctrcfg.bayes_prior_impressions::numeric
            * COALESCE(CASE WHEN cb.meets_min IS TRUE THEN cb.pooled_search_ctr END, sb.pooled_search_ctr, 0::numeric)
        ) / NULLIF(s.search_impressions_30d::numeric + ctrcfg.bayes_prior_impressions::numeric, 0),
        6
      )
    END                                              AS smoothed_search_ctr,
    CASE WHEN mkt.comps_age_days IS NOT NULL AND mkt.comps_age_days <= mktcfg.max_comps_age_days
         THEN mkt.top10_free_shipping_pct END        AS top10_free_shipping_pct,
    CASE WHEN mkt.comps_age_days IS NOT NULL AND mkt.comps_age_days <= mktcfg.max_comps_age_days
         THEN mkt.our_free_shipping END              AS our_free_shipping,
    CASE WHEN mkt.comps_age_days IS NOT NULL AND mkt.comps_age_days <= mktcfg.max_comps_age_days
         THEN mkt.top10_avg_photo_count END          AS top10_avg_photo_count,
    CASE WHEN mkt.comps_age_days IS NOT NULL AND mkt.comps_age_days <= mktcfg.max_comps_age_days
         THEN mkt.our_photo_count END                AS our_photo_count,
    CASE WHEN mkt.comps_age_days IS NOT NULL AND mkt.comps_age_days <= mktcfg.max_comps_age_days
          AND NOT COALESCE(mkt.thin_market, false)
         THEN mkt.sell_through_rate END              AS sell_through_rate
  FROM active_listings al
  CROSS JOIN gcfg
  CROSS JOIN ctrcfg
  CROSS JOIN mktcfg
  LEFT JOIN store_bench sb ON true
  LEFT JOIN public.v_brain_search_ctr_benchmark cb
    ON cb.basis = 'category' AND cb.group_key = al.ebay_category_id
  LEFT JOIN public.v_brain_search_ctr_30d s
    ON s.listing_id = al.ebay_listing_id AND s.product_code = al.sku
  LEFT JOIN public.v_brain_market_comps_context mkt
    ON mkt.product_id = al.product_id
  LEFT JOIN LATERAL (
    SELECT r.organic_rank, r.organic_rank_date
    FROM latest_rank r
    WHERE r.probe_listing_id = al.ebay_listing_id
       OR r.norm_sku = replace(upper(btrim(al.sku)), '-', '_')
    ORDER BY (r.probe_listing_id = al.ebay_listing_id) DESC, r.organic_rank_date DESC
    LIMIT 1
  ) rk ON true
),
open_aspect_gaps AS (
  SELECT
    p.ebay_category_id,
    count(*)::integer AS recommended_gap_count
  FROM public.brain_growth_proposals p
  WHERE p.kind = 'aspect_fill'
    AND p.status IN ('proposed', 'queued')
    AND p.dry_run = false
    AND p.ebay_category_id IS NOT NULL
  GROUP BY p.ebay_category_id
),
short_stock_winners AS (
  SELECT
    w.ebay_category_id,
    count(*)::integer AS short_stock_winner_count
  FROM public.v_brain_growth_winners w
  CROSS JOIN gcfg
  WHERE w.ebay_category_id IS NOT NULL
    AND (w.qty_available < gcfg.min_ad_boost_stock
         OR (w.days_of_stock IS NOT NULL AND w.days_of_stock < gcfg.min_ad_boost_days_of_stock))
  GROUP BY w.ebay_category_id
),
cat_agg AS (
  SELECT
    lm.ebay_category_id,
    count(*)::integer                                AS active_listing_count,
    sum(lm.is_top10_organic)::integer                AS top10_organic_count,
    round((percentile_cont(0.5) WITHIN GROUP (ORDER BY lm.smoothed_search_ctr))::numeric, 6) AS median_smoothed_search_ctr,
    max(sb.p75_search_ctr)                           AS p75_search_ctr,
    round(avg(lm.top10_free_shipping_pct), 2)        AS top10_free_shipping_pct,
    round(
      100.0 * avg(
        CASE WHEN lm.our_free_shipping IS TRUE THEN 1.0
             WHEN lm.our_free_shipping IS FALSE THEN 0.0
             ELSE NULL
        END
      ),
      2
    )                                                AS our_free_shipping_pct,
    round(avg(lm.top10_avg_photo_count), 2)          AS top10_avg_photo_count,
    round(avg(lm.our_photo_count), 2)                AS our_photo_count,
    round(avg(lm.sell_through_rate), 4)              AS sell_through_rate,
    COALESCE(max(ag.recommended_gap_count), 0)::integer AS recommended_gap_count,
    COALESCE(max(ssw.short_stock_winner_count), 0)::integer AS short_stock_winner_count
  FROM listing_metrics lm
  LEFT JOIN store_bench sb ON true
  LEFT JOIN open_aspect_gaps ag ON ag.ebay_category_id = lm.ebay_category_id
  LEFT JOIN short_stock_winners ssw ON ssw.ebay_category_id = lm.ebay_category_id
  GROUP BY lm.ebay_category_id
),
scored AS (
  SELECT
    ca.*,
    CASE WHEN ca.p75_search_ctr IS NOT NULL AND ca.median_smoothed_search_ctr IS NOT NULL
         THEN round(ca.p75_search_ctr - ca.median_smoothed_search_ctr, 6)
         ELSE NULL
    END AS ctr_gap,
    CASE
      WHEN ca.sell_through_rate IS NULL THEN NULL
      WHEN ca.sell_through_rate * 100.0 >= mktcfg.sell_through_high_pct THEN 'high_demand'
      WHEN ca.sell_through_rate * 100.0 < mktcfg.sell_through_low_pct   THEN 'crowded'
      ELSE 'balanced'
    END AS demand_tier,
    CASE WHEN ca.top10_free_shipping_pct IS NOT NULL AND ca.our_free_shipping_pct IS NOT NULL
          AND ca.top10_free_shipping_pct > ca.our_free_shipping_pct
         THEN round((ca.top10_free_shipping_pct - ca.our_free_shipping_pct) / 100.0, 4)
         ELSE 0::numeric
    END AS free_shipping_gap,
    CASE WHEN ca.top10_avg_photo_count IS NOT NULL AND ca.top10_avg_photo_count > 0
          AND ca.our_photo_count IS NOT NULL AND ca.top10_avg_photo_count > ca.our_photo_count
         THEN round((ca.top10_avg_photo_count - ca.our_photo_count) / ca.top10_avg_photo_count, 4)
         ELSE 0::numeric
    END AS photo_count_gap,
    CASE WHEN ca.active_listing_count > 0 AND ca.recommended_gap_count > 0
         THEN round(LEAST(1.0, ca.recommended_gap_count::numeric / ca.active_listing_count::numeric), 4)
         ELSE 0::numeric
    END AS recommended_specifics_gap,
    CASE WHEN ca.p75_search_ctr IS NOT NULL AND ca.p75_search_ctr > 0
          AND ca.median_smoothed_search_ctr IS NOT NULL AND ca.p75_search_ctr > ca.median_smoothed_search_ctr
         THEN round((ca.p75_search_ctr - ca.median_smoothed_search_ctr) / ca.p75_search_ctr, 4)
         ELSE 0::numeric
    END AS search_ctr_gap
  FROM cat_agg ca
  CROSS JOIN mktcfg
)
SELECT
  sc.ebay_category_id,
  sc.active_listing_count,
  sc.top10_organic_count,
  sc.median_smoothed_search_ctr,
  sc.p75_search_ctr,
  sc.ctr_gap,
  sc.top10_free_shipping_pct,
  sc.our_free_shipping_pct,
  sc.top10_avg_photo_count,
  sc.our_photo_count,
  sc.sell_through_rate,
  sc.demand_tier,
  sc.recommended_gap_count,
  CASE
    WHEN GREATEST(sc.free_shipping_gap, sc.photo_count_gap, sc.recommended_specifics_gap, sc.search_ctr_gap) <= 0
      THEN 'none'
    WHEN sc.free_shipping_gap >= GREATEST(sc.photo_count_gap, sc.recommended_specifics_gap, sc.search_ctr_gap)
      THEN 'free_shipping'
    WHEN sc.photo_count_gap >= GREATEST(sc.recommended_specifics_gap, sc.search_ctr_gap)
      THEN 'photo_count'
    WHEN sc.recommended_specifics_gap >= sc.search_ctr_gap
      THEN 'recommended_specifics'
    ELSE 'search_ctr'
  END AS top_structural_gap,
  sc.short_stock_winner_count,
  CASE
    WHEN sc.demand_tier = 'high_demand'
    THEN (row_number() OVER (
           PARTITION BY (sc.demand_tier = 'high_demand')
           ORDER BY sc.sell_through_rate DESC NULLS LAST,
                    sc.short_stock_winner_count DESC,
                    sc.ebay_category_id ASC
         ))::integer
    ELSE NULL
  END AS sourcing_priority
FROM scored sc;

COMMENT ON VIEW public.v_brain_category_domination_scorecard IS
  'Plan 72: read-only per-category domination scorecard aggregating active listable listings, fresh plan 61 Top-10 organic rank count, median plan 70 smoothed search CTR vs store p75, plan 71 market teardown/demand (aggregated from per-SKU v_brain_market_comps_context per Phase 1 finding o), open aspect_fill gaps, largest normalized structural gap (free_shipping > photo_count > recommended_specifics > search_ctr > none), and high_demand sourcing_priority plus short_stock_winner_count. security_invoker.';

REVOKE ALL ON TABLE public.v_brain_category_domination_scorecard FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.v_brain_category_domination_scorecard TO authenticated;
GRANT SELECT ON TABLE public.v_brain_category_domination_scorecard TO service_role;
