-- ================================================================
-- KK Brain SKU score — schema, invariants & heat view
-- (brain/06-sku-score phase 2)
-- brain_sku_scores         : current score per (sku, platform)
-- brain_sku_score_history  : one row per (sku, platform, ET score_date)
-- v_brain_sku_scores_heat  : one row per sku, overall/ebay/site/amazon pivot
--                            for Plan 10 Scores tab, Plan 13, Plan 18.
-- NOT APPLIED: Smojo applies this to live in gated phase 10 via
--   node scripts/supabase/brain-exec-sql.mjs (never supabase db push).
-- Invariant: numeric score (0..100) iff state = 'scored'.
-- Platforms include tiktok (Plan 23). Excluded = hard block for that channel.
-- RLS pattern copied from 20261117_brain_act_log.sql.
-- Re-apply safe: IF NOT EXISTS / DROP POLICY IF EXISTS / CREATE OR REPLACE.
-- ================================================================

-- ----------------------------------------------------------------
-- 1. brain_sku_scores
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.brain_sku_scores (
  id                    uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  sku                   text          NOT NULL,
  product_id            uuid          REFERENCES public.products(id) ON DELETE SET NULL,
  platform              text          NOT NULL,
  state                 text          NOT NULL,
  score                 numeric(5,2),
  confidence            text          NOT NULL DEFAULT 'none',
  delta_prev            numeric(5,2),
  delta_7d              numeric(5,2),
  subscores             jsonb         NOT NULL DEFAULT '{}'::jsonb,
  why                   jsonb         NOT NULL DEFAULT '{}'::jsonb,
  coefficients_version  text          NOT NULL,
  computed_at           timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT brain_sku_scores_sku_platform_key
    UNIQUE (sku, platform),
  CONSTRAINT brain_sku_scores_platform_check
    CHECK (platform IN ('overall', 'ebay', 'site', 'amazon', 'tiktok')),
  CONSTRAINT brain_sku_scores_state_check
    CHECK (state IN ('scored', 'excluded', 'unscored', 'insufficient_data')),
  CONSTRAINT brain_sku_scores_score_range_check
    CHECK (score IS NULL OR (score >= 0 AND score <= 100)),
  CONSTRAINT brain_sku_scores_confidence_check
    CHECK (confidence IN ('high', 'medium', 'low', 'none')),
  CONSTRAINT brain_sku_scores_state_score_check
    CHECK ((state = 'scored' AND score IS NOT NULL)
        OR (state <> 'scored' AND score IS NULL))
);

COMMENT ON TABLE public.brain_sku_scores IS
  'KK Brain SKU score (Plan 06): current 0-100 score per (sku, platform). platform = overall|ebay|site|amazon|tiktok; state = scored|excluded|unscored|insufficient_data; numeric score iff state = scored (DB check). excluded (ebay_do_not_list) is a hard block for that channel. Written by brain-ebay-pulse mode:"score" (service role); admin reads.';

CREATE INDEX IF NOT EXISTS brain_sku_scores_platform_score_idx
  ON public.brain_sku_scores (platform, score ASC NULLS LAST);
CREATE INDEX IF NOT EXISTS brain_sku_scores_product_id_idx
  ON public.brain_sku_scores (product_id);

ALTER TABLE public.brain_sku_scores ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.brain_sku_scores FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.brain_sku_scores FROM authenticated;
GRANT SELECT ON TABLE public.brain_sku_scores TO authenticated;
GRANT ALL ON TABLE public.brain_sku_scores TO service_role;

DROP POLICY IF EXISTS brain_sku_scores_admin_select ON public.brain_sku_scores;
CREATE POLICY brain_sku_scores_admin_select
  ON public.brain_sku_scores
  FOR SELECT TO authenticated
  USING (COALESCE(public.is_admin(), false));

DROP POLICY IF EXISTS brain_sku_scores_service_role_all ON public.brain_sku_scores;
CREATE POLICY brain_sku_scores_service_role_all
  ON public.brain_sku_scores
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

-- ----------------------------------------------------------------
-- 2. brain_sku_score_history
-- score_date = America/New_York date; same-day re-runs upsert on
-- (sku, platform, score_date). Writer stores only scored/excluded rows.
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.brain_sku_score_history (
  id                    uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  score_date            date          NOT NULL,
  sku                   text          NOT NULL,
  platform              text          NOT NULL,
  state                 text          NOT NULL,
  score                 numeric(5,2),
  confidence            text          NOT NULL DEFAULT 'none',
  subscores             jsonb         NOT NULL DEFAULT '{}'::jsonb,
  why                   jsonb         NOT NULL DEFAULT '{}'::jsonb,
  coefficients_version  text          NOT NULL,
  computed_at           timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT brain_sku_score_history_sku_platform_date_key
    UNIQUE (sku, platform, score_date),
  CONSTRAINT brain_sku_score_history_platform_check
    CHECK (platform IN ('overall', 'ebay', 'site', 'amazon', 'tiktok')),
  CONSTRAINT brain_sku_score_history_state_check
    CHECK (state IN ('scored', 'excluded', 'unscored', 'insufficient_data')),
  CONSTRAINT brain_sku_score_history_score_range_check
    CHECK (score IS NULL OR (score >= 0 AND score <= 100)),
  CONSTRAINT brain_sku_score_history_confidence_check
    CHECK (confidence IN ('high', 'medium', 'low', 'none')),
  CONSTRAINT brain_sku_score_history_state_score_check
    CHECK ((state = 'scored' AND score IS NOT NULL)
        OR (state <> 'scored' AND score IS NULL))
);

COMMENT ON TABLE public.brain_sku_score_history IS
  'KK Brain SKU score history (Plan 06): one row per (sku, platform, ET score_date); feeds delta_prev / delta_7d. Same state/score invariant as brain_sku_scores. Service role writes; admin reads.';

CREATE INDEX IF NOT EXISTS brain_sku_score_history_sku_platform_date_idx
  ON public.brain_sku_score_history (sku, platform, score_date DESC);

ALTER TABLE public.brain_sku_score_history ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.brain_sku_score_history FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.brain_sku_score_history FROM authenticated;
GRANT SELECT ON TABLE public.brain_sku_score_history TO authenticated;
GRANT ALL ON TABLE public.brain_sku_score_history TO service_role;

DROP POLICY IF EXISTS brain_sku_score_history_admin_select ON public.brain_sku_score_history;
CREATE POLICY brain_sku_score_history_admin_select
  ON public.brain_sku_score_history
  FOR SELECT TO authenticated
  USING (COALESCE(public.is_admin(), false));

DROP POLICY IF EXISTS brain_sku_score_history_service_role_all ON public.brain_sku_score_history;
CREATE POLICY brain_sku_score_history_service_role_all
  ON public.brain_sku_score_history
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

-- ----------------------------------------------------------------
-- 3. v_brain_sku_scores_heat — one row per sku (security_invoker so
-- the admin-only RLS above applies to the caller).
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
  MAX(s.computed_at)                                                 AS computed_at
FROM public.brain_sku_scores s
LEFT JOIN public.products p
  ON p.id = s.product_id
GROUP BY s.sku;

COMMENT ON VIEW public.v_brain_sku_scores_heat IS
  'KK Brain SKU score heat list (Plan 06): one row per sku pivoting overall/ebay/site/amazon score, state, confidence, delta_7d, top_drag, excluded_reason, plus is_virtual_bundle. security_invoker = true (admin-only RLS of brain_sku_scores applies). Readers treat *_state = excluded as a hard block.';

REVOKE ALL ON TABLE public.v_brain_sku_scores_heat FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.v_brain_sku_scores_heat FROM authenticated;
GRANT SELECT ON TABLE public.v_brain_sku_scores_heat TO authenticated, service_role;
