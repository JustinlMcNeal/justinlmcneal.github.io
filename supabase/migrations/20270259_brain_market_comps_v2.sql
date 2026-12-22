-- ================================================================
-- KK Brain eBay market comps (brain/71-ebay-market-comps phase 2)
--
-- NOT APPLIED. Apply only in gated phase 7 (after owner go) via
--   node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270259_brain_market_comps_v2.sql
-- Never supabase db push. Selftest after apply:
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-market-comps-selftest.sql --expect-error brain_market_comps_selftest_passed
-- Check (read-only): scripts/supabase/brain-market-comps-check.sql
-- Rollback: scripts/supabase/brain-market-comps-rollback.sql
--
-- What this adds (README "Locked decisions" + Phase 1 findings (a)(b)(g)(k)(m)(n);
-- PHASES phase 2 column lists):
--   1. public.brain_market_active_snapshots  one row per listing per ET day:
--      clean active count, raw_count, junk_excluded_count, api_total, landed
--      p25 / median / p75, top10_n + top10_median_landed_cents (null under 5),
--      free_ship_pct, top_keywords, top10_mobile_phrases, Top-10 teardown
--      (top10_free_shipping_pct, top10_avg_photo_count, top10_top_rated_pct;
--      returns / handling-time absent on ItemSummary per phase 1 (a), optional
--      signals in teardown jsonb), filters jsonb, our side for teardown gaps
--      (our_landed_cents, our_photo_count, our_free_shipping), thin_market.
--   2. public.brain_market_sold_cache   summary only, unique (provider, query_key)
--      so sibling listings that normalize to the same market query share a row.
--   3. public.brain_market_provider_calls  monthly call ledger (with query_key).
--   4. public.brain_market_comps_config  singleton config (phase 1 (g)).
--   5. public.v_brain_market_comps_context  latest snapshot + unexpired sold cache
--      (joined by query_key) + our landed price. security_invoker.
--   6. public.brain_market_claim_provider_call(...)  cap-claim helper: counts this
--      month's non-failed claims per provider and refuses at the cap.
--   RLS on all tables: admin SELECT, service role ALL, anon revoked.
--   Does not touch any plan 33 object (brain_market_imports, brain_market_comps,
--   their constraints or views). Re-apply safe: IF NOT EXISTS / CREATE OR REPLACE.
-- ================================================================

-- ---------------------------------------------------------------
-- 1. Active-market snapshots
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.brain_market_active_snapshots (
  id                          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id                  uuid NULL REFERENCES public.products(id) ON DELETE SET NULL,
  listing_id                  text NULL,
  sku                         text NOT NULL,
  query                       text NULL,
  market_query                text NOT NULL,
  family_key                  text NULL,
  et_date                     date NOT NULL DEFAULT (now() AT TIME ZONE 'America/New_York')::date,
  active_count                integer NOT NULL DEFAULT 0,
  raw_count                   integer NOT NULL DEFAULT 0,
  junk_excluded_count         integer NOT NULL DEFAULT 0,
  api_total                   integer NULL,
  landed_p25_cents            integer NULL,
  landed_median_cents         integer NULL,
  landed_p75_cents            integer NULL,
  top10_n                     integer NOT NULL DEFAULT 0,
  top10_median_landed_cents   integer NULL,
  free_ship_pct               numeric(6,2) NULL,
  top_keywords                jsonb NOT NULL DEFAULT '[]'::jsonb,
  top10_mobile_phrases        jsonb NOT NULL DEFAULT '[]'::jsonb,
  top10_free_shipping_pct     numeric(6,2) NULL,
  top10_avg_photo_count       numeric(6,2) NULL,
  top10_top_rated_pct         numeric(6,2) NULL,
  teardown                    jsonb NOT NULL DEFAULT '{}'::jsonb,
  filters                     jsonb NOT NULL DEFAULT '{}'::jsonb,
  our_landed_cents            integer NULL,
  our_photo_count             integer NULL,
  our_free_shipping           boolean NULL,
  sample_size                 integer NOT NULL DEFAULT 0,
  thin_market                 boolean NOT NULL DEFAULT false,
  summary                     jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at                  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT brain_market_active_snapshots_sku_day_key UNIQUE (sku, et_date),
  CONSTRAINT brain_market_active_snapshots_sku_check CHECK (NULLIF(btrim(sku), '') IS NOT NULL),
  CONSTRAINT brain_market_active_snapshots_market_query_check CHECK (NULLIF(btrim(market_query), '') IS NOT NULL),
  CONSTRAINT brain_market_active_snapshots_counts_check
    CHECK (active_count >= 0 AND raw_count >= 0 AND junk_excluded_count >= 0
           AND (api_total IS NULL OR api_total >= 0) AND sample_size >= 0
           AND top10_n >= 0 AND top10_n <= 10),
  CONSTRAINT brain_market_active_snapshots_cents_check
    CHECK ((landed_p25_cents IS NULL OR landed_p25_cents >= 0)
           AND (landed_median_cents IS NULL OR landed_median_cents >= 0)
           AND (landed_p75_cents IS NULL OR landed_p75_cents >= 0)
           AND (top10_median_landed_cents IS NULL OR top10_median_landed_cents >= 0)
           AND (our_landed_cents IS NULL OR our_landed_cents >= 0)
           AND (our_photo_count IS NULL OR our_photo_count >= 0)),
  CONSTRAINT brain_market_active_snapshots_top10_min_check
    CHECK (top10_n >= 5 OR top10_median_landed_cents IS NULL),
  CONSTRAINT brain_market_active_snapshots_pct_check
    CHECK ((free_ship_pct IS NULL OR (free_ship_pct >= 0 AND free_ship_pct <= 100))
           AND (top10_free_shipping_pct IS NULL OR (top10_free_shipping_pct >= 0 AND top10_free_shipping_pct <= 100))
           AND (top10_top_rated_pct IS NULL OR (top10_top_rated_pct >= 0 AND top10_top_rated_pct <= 100))
           AND (top10_avg_photo_count IS NULL OR top10_avg_photo_count >= 0))
);

COMMENT ON TABLE public.brain_market_active_snapshots IS
  'Plan 71: one active-market snapshot per eBay listing per ET day from the official Browse API (item_summary/search, app token). market_query is the normalized market query (= sold cache query_key). active_count = clean non-own sample count (phase 1 (n)). Top-10 teardown fields are null when the API field is absent, never 0. Admin read, service role write.';
COMMENT ON COLUMN public.brain_market_active_snapshots.top10_median_landed_cents IS
  'Median landed price of the first 10 clean non-own rows in Best Match order; null when top10_n < 5.';
COMMENT ON COLUMN public.brain_market_active_snapshots.filters IS
  'Filters applied server-side vs enforced client-side for this search.';

CREATE INDEX IF NOT EXISTS brain_market_active_snapshots_market_query_idx
  ON public.brain_market_active_snapshots (market_query, et_date DESC);
CREATE INDEX IF NOT EXISTS brain_market_active_snapshots_product_idx
  ON public.brain_market_active_snapshots (product_id, et_date DESC);

-- ---------------------------------------------------------------
-- 2. Sold-comps cache (keyed by provider + normalized query_key)
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.brain_market_sold_cache (
  id                        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider                  text NOT NULL,
  query_key                 text NOT NULL,
  family_key                text NULL,
  first_sku                 text NULL,
  window_days               integer NULL,
  sold_count                integer NULL,
  sold_median_landed_cents  integer NULL,
  sold_p25_landed_cents     integer NULL,
  sold_p75_landed_cents     integer NULL,
  best_offer_share          numeric(6,4) NULL,
  fetched_at                timestamptz NOT NULL DEFAULT now(),
  expires_at                timestamptz NOT NULL DEFAULT (now() + interval '30 days'),
  summary                   jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at                timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT brain_market_sold_cache_provider_query_key UNIQUE (provider, query_key),
  CONSTRAINT brain_market_sold_cache_provider_check CHECK (provider IN ('compsniper', 'soldgraph')),
  CONSTRAINT brain_market_sold_cache_query_key_check CHECK (NULLIF(btrim(query_key), '') IS NOT NULL),
  CONSTRAINT brain_market_sold_cache_counts_check
    CHECK ((window_days IS NULL OR window_days > 0) AND (sold_count IS NULL OR sold_count >= 0)),
  CONSTRAINT brain_market_sold_cache_cents_check
    CHECK ((sold_median_landed_cents IS NULL OR sold_median_landed_cents >= 0)
           AND (sold_p25_landed_cents IS NULL OR sold_p25_landed_cents >= 0)
           AND (sold_p75_landed_cents IS NULL OR sold_p75_landed_cents >= 0)),
  CONSTRAINT brain_market_sold_cache_offer_share_check
    CHECK (best_offer_share IS NULL OR (best_offer_share >= 0 AND best_offer_share <= 1)),
  CONSTRAINT brain_market_sold_cache_expiry_check CHECK (expires_at > fetched_at)
);

COMMENT ON TABLE public.brain_market_sold_cache IS
  'Plan 71: cached sold-comps summaries (no buyer names, no raw item dump), one row per provider + normalized query_key so color / size / family siblings share one row and one call. family_key and first_sku record who it was fetched for. Zero-sold answers are cached too. Admin read, service role write.';

CREATE INDEX IF NOT EXISTS brain_market_sold_cache_query_key_idx
  ON public.brain_market_sold_cache (query_key, expires_at DESC);

-- ---------------------------------------------------------------
-- 3. Provider call ledger
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.brain_market_provider_calls (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider     text NOT NULL,
  month_key    text NOT NULL DEFAULT to_char(now() AT TIME ZONE 'America/New_York', 'YYYY-MM'),
  claimed_at   timestamptz NOT NULL DEFAULT now(),
  status       text NOT NULL DEFAULT 'claimed',
  sku          text NULL,
  query_key    text NULL,
  http_status  integer NULL,
  note         text NULL,
  CONSTRAINT brain_market_provider_calls_provider_check CHECK (provider IN ('compsniper', 'soldgraph')),
  CONSTRAINT brain_market_provider_calls_month_key_check CHECK (month_key ~ '^[0-9]{4}-[0-9]{2}$'),
  CONSTRAINT brain_market_provider_calls_status_check
    CHECK (status IN ('claimed', 'ok', 'zero_results', 'failed', 'rate_limited', 'quota_exceeded', 'timeout'))
);

COMMENT ON TABLE public.brain_market_provider_calls IS
  'Plan 71: sold-comps call ledger. A row is claimed BEFORE the request so a crash cannot undercount. Monthly cap counts non-failed claims (status <> failed) per provider per ET month. Admin read, service role write.';

CREATE INDEX IF NOT EXISTS brain_market_provider_calls_month_idx
  ON public.brain_market_provider_calls (provider, month_key);
CREATE INDEX IF NOT EXISTS brain_market_provider_calls_query_key_idx
  ON public.brain_market_provider_calls (query_key, claimed_at DESC);

-- ---------------------------------------------------------------
-- 4. Config (singleton, brain_price_offer_config pattern)
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.brain_market_comps_config (
  id                        smallint PRIMARY KEY DEFAULT 1,
  browse_daily_cap          integer NOT NULL DEFAULT 40,
  sold_monthly_cap          integer NOT NULL DEFAULT 80,
  cache_days                integer NOT NULL DEFAULT 30,
  thin_market_min           integer NOT NULL DEFAULT 5,
  price_gap_pct             numeric(6,2) NOT NULL DEFAULT 10,
  max_comps_age_days        integer NOT NULL DEFAULT 7,
  sell_through_high_pct     numeric(6,2) NOT NULL DEFAULT 50,
  sell_through_low_pct      numeric(6,2) NOT NULL DEFAULT 20,
  price_below_pct           numeric(6,2) NOT NULL DEFAULT 15,
  top10_min_rows            integer NOT NULL DEFAULT 5,
  top10_phrase_min_titles   integer NOT NULL DEFAULT 3,
  ebay_seller_username      text NULL,
  default_condition         text NOT NULL DEFAULT 'NEW',
  our_free_shipping         boolean NULL,
  note                      text NULL,
  created_at                timestamptz NOT NULL DEFAULT now(),
  updated_at                timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT brain_market_comps_config_one_row_check CHECK (id = 1),
  CONSTRAINT brain_market_comps_config_caps_check
    CHECK (browse_daily_cap >= 0 AND sold_monthly_cap >= 0 AND sold_monthly_cap <= 100 AND cache_days > 0),
  CONSTRAINT brain_market_comps_config_thresholds_check
    CHECK (thin_market_min >= 0 AND price_gap_pct >= 0 AND max_comps_age_days >= 0
           AND price_below_pct >= 0 AND top10_min_rows >= 1 AND top10_min_rows <= 10
           AND top10_phrase_min_titles >= 1),
  CONSTRAINT brain_market_comps_config_demand_check
    CHECK (sell_through_low_pct >= 0 AND sell_through_low_pct <= sell_through_high_pct AND sell_through_high_pct <= 100)
);

COMMENT ON TABLE public.brain_market_comps_config IS
  'Plan 71: one row. Browse daily cap 40, sold cap 80 / provider / month (free tier 100), cache 30 days, thin market under 5 clean comps, price gap 10%, max comps age 7 days, sell-through high 50 / low 20, priced-below 15%, Top-10 min rows 5, phrase min titles 3. ebay_seller_username (phase 1 (b)), default_condition NEW, our_free_shipping (phase 1 (m), null until verified). Admin read, service role write.';

DROP TRIGGER IF EXISTS trg_brain_market_comps_config_updated_at ON public.brain_market_comps_config;
CREATE TRIGGER trg_brain_market_comps_config_updated_at
  BEFORE UPDATE ON public.brain_market_comps_config
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.brain_market_comps_config (id) VALUES (1)
ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------
-- 5. RLS + grants: admin SELECT, service role ALL, anon revoked
-- ---------------------------------------------------------------
ALTER TABLE public.brain_market_active_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.brain_market_sold_cache       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.brain_market_provider_calls   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.brain_market_comps_config     ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS brain_market_active_snapshots_admin_select ON public.brain_market_active_snapshots;
CREATE POLICY brain_market_active_snapshots_admin_select ON public.brain_market_active_snapshots
  FOR SELECT TO authenticated USING (COALESCE(public.is_admin(), false));
DROP POLICY IF EXISTS brain_market_active_snapshots_service_all ON public.brain_market_active_snapshots;
CREATE POLICY brain_market_active_snapshots_service_all ON public.brain_market_active_snapshots
  FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS brain_market_sold_cache_admin_select ON public.brain_market_sold_cache;
CREATE POLICY brain_market_sold_cache_admin_select ON public.brain_market_sold_cache
  FOR SELECT TO authenticated USING (COALESCE(public.is_admin(), false));
DROP POLICY IF EXISTS brain_market_sold_cache_service_all ON public.brain_market_sold_cache;
CREATE POLICY brain_market_sold_cache_service_all ON public.brain_market_sold_cache
  FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS brain_market_provider_calls_admin_select ON public.brain_market_provider_calls;
CREATE POLICY brain_market_provider_calls_admin_select ON public.brain_market_provider_calls
  FOR SELECT TO authenticated USING (COALESCE(public.is_admin(), false));
DROP POLICY IF EXISTS brain_market_provider_calls_service_all ON public.brain_market_provider_calls;
CREATE POLICY brain_market_provider_calls_service_all ON public.brain_market_provider_calls
  FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS brain_market_comps_config_admin_select ON public.brain_market_comps_config;
CREATE POLICY brain_market_comps_config_admin_select ON public.brain_market_comps_config
  FOR SELECT TO authenticated USING (COALESCE(public.is_admin(), false));
DROP POLICY IF EXISTS brain_market_comps_config_service_all ON public.brain_market_comps_config;
CREATE POLICY brain_market_comps_config_service_all ON public.brain_market_comps_config
  FOR ALL TO service_role USING (true) WITH CHECK (true);

REVOKE ALL ON TABLE public.brain_market_active_snapshots FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.brain_market_sold_cache       FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.brain_market_provider_calls   FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.brain_market_comps_config     FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.brain_market_active_snapshots TO authenticated;
GRANT SELECT ON TABLE public.brain_market_sold_cache       TO authenticated;
GRANT SELECT ON TABLE public.brain_market_provider_calls   TO authenticated;
GRANT SELECT ON TABLE public.brain_market_comps_config     TO authenticated;
GRANT ALL ON TABLE public.brain_market_active_snapshots TO service_role;
GRANT ALL ON TABLE public.brain_market_sold_cache       TO service_role;
GRANT ALL ON TABLE public.brain_market_provider_calls   TO service_role;
GRANT ALL ON TABLE public.brain_market_comps_config     TO service_role;

-- ---------------------------------------------------------------
-- 6. Cap-claim helper
-- ---------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.brain_market_claim_provider_call(
  p_provider  text,
  p_query_key text,
  p_sku       text DEFAULT NULL
) RETURNS TABLE (claimed boolean, call_id uuid, used integer, cap integer, reason text)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $fn$
DECLARE
  v_month text := to_char(now() AT TIME ZONE 'America/New_York', 'YYYY-MM');
  v_cap   integer;
  v_used  integer;
  v_id    uuid;
BEGIN
  IF p_provider IS NULL OR p_provider NOT IN ('compsniper', 'soldgraph') THEN
    RETURN QUERY SELECT false, NULL::uuid, NULL::integer, NULL::integer, 'unknown_provider'::text;
    RETURN;
  END IF;

  -- Serialize claims per provider so two concurrent claims cannot both pass the cap.
  PERFORM pg_advisory_xact_lock(hashtext('brain_market_provider_calls:' || p_provider));

  SELECT COALESCE(c.sold_monthly_cap, 80) INTO v_cap
    FROM public.brain_market_comps_config c WHERE c.id = 1;
  v_cap := COALESCE(v_cap, 80);

  SELECT count(*)::integer INTO v_used
    FROM public.brain_market_provider_calls k
   WHERE k.provider = p_provider AND k.month_key = v_month AND k.status <> 'failed';

  IF v_used >= v_cap THEN
    RETURN QUERY SELECT false, NULL::uuid, v_used, v_cap, 'cap_reached'::text;
    RETURN;
  END IF;

  INSERT INTO public.brain_market_provider_calls (provider, month_key, status, sku, query_key)
  VALUES (p_provider, v_month, 'claimed', p_sku, p_query_key)
  RETURNING id INTO v_id;

  RETURN QUERY SELECT true, v_id, v_used + 1, v_cap, 'claimed'::text;
END;
$fn$;

COMMENT ON FUNCTION public.brain_market_claim_provider_call(text, text, text) IS
  'Plan 71: claim one sold-comps call before the request. Counts this ET month''s non-failed ledger rows for the provider; refuses (claimed = false, reason cap_reached) at sold_monthly_cap. Mark a claim failed afterwards to release it.';

REVOKE ALL ON FUNCTION public.brain_market_claim_provider_call(text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.brain_market_claim_provider_call(text, text, text) TO service_role;

-- ---------------------------------------------------------------
-- 7. Context view
-- ---------------------------------------------------------------
CREATE OR REPLACE VIEW public.v_brain_market_comps_context
WITH (security_invoker = true) AS
WITH cfg AS (
  SELECT
    COALESCE(c.thin_market_min, 5)           AS thin_market_min,
    COALESCE(c.top10_min_rows, 5)            AS top10_min_rows,
    COALESCE(c.sell_through_high_pct, 50)    AS sell_through_high_pct,
    COALESCE(c.sell_through_low_pct, 20)     AS sell_through_low_pct,
    c.our_free_shipping                      AS cfg_our_free_shipping
  FROM (SELECT 1) one
  LEFT JOIN public.brain_market_comps_config c ON c.id = 1
),
latest AS (
  SELECT DISTINCT ON (s.sku) s.*
    FROM public.brain_market_active_snapshots s
   ORDER BY s.sku, s.et_date DESC, s.created_at DESC
),
sold AS (
  SELECT DISTINCT ON (k.query_key) k.*
    FROM public.brain_market_sold_cache k
   WHERE k.expires_at > now()
   ORDER BY k.query_key,
            CASE k.provider WHEN 'compsniper' THEN 0 ELSE 1 END,
            k.fetched_at DESC
),
photos AS (
  SELECT DISTINCT ON (pc.product_id) pc.product_id, pc.live_count
    FROM public.brain_photo_coverage pc
   ORDER BY pc.product_id, pc.checked_on DESC
),
base AS (
  SELECT
    l.*,
    p.id                                                        AS p_id,
    COALESCE(l.our_landed_cents, p.ebay_price_cents, round(p.price * 100)::int) AS our_landed,
    COALESCE(l.our_photo_count, ph.live_count)                   AS our_photos,
    COALESCE(l.our_free_shipping, cfg.cfg_our_free_shipping)     AS our_free,
    fm.family_key                                               AS fm_family_key,
    sc.provider                                                 AS sold_provider,
    sc.sold_count                                               AS sc_sold_count,
    sc.sold_median_landed_cents                                 AS sc_sold_median,
    sc.sold_p25_landed_cents                                    AS sc_sold_p25,
    sc.sold_p75_landed_cents                                    AS sc_sold_p75,
    sc.window_days                                              AS sc_window_days,
    sc.best_offer_share                                         AS sc_best_offer_share,
    sc.fetched_at                                               AS sc_fetched_at,
    sc.expires_at                                               AS sc_expires_at,
    (l.top10_n >= cfg.top10_min_rows AND l.top10_median_landed_cents IS NOT NULL) AS top10_ok,
    cfg.thin_market_min, cfg.sell_through_high_pct, cfg.sell_through_low_pct
  FROM latest l
  CROSS JOIN cfg
  LEFT JOIN public.products p
    ON (l.product_id IS NOT NULL AND p.id = l.product_id)
    OR (l.product_id IS NULL AND upper(p.code) = upper(btrim(l.sku)))
  LEFT JOIN photos ph ON ph.product_id = COALESCE(l.product_id, p.id)
  LEFT JOIN public.brain_family_members fm ON upper(fm.sku) = upper(btrim(l.sku))
  LEFT JOIN sold sc ON sc.query_key = l.market_query
),
calc AS (
  SELECT b.*,
    CASE WHEN b.sc_sold_count IS NOT NULL AND (b.active_count + b.sc_sold_count) > 0
         THEN round(b.sc_sold_count::numeric / (b.active_count + b.sc_sold_count), 4)
    END AS str_rate,
    (b.thin_market OR b.active_count < b.thin_market_min) AS thin
  FROM base b
)
SELECT
  c.sku,
  COALESCE(c.product_id, c.p_id)                                   AS product_id,
  c.listing_id,
  c.query,
  c.market_query,
  COALESCE(c.family_key, c.fm_family_key)                          AS family_key,
  c.et_date                                                        AS snapshot_et_date,
  c.active_count,
  c.raw_count,
  c.junk_excluded_count,
  c.api_total,
  c.landed_p25_cents                                               AS active_p25_landed,
  c.landed_median_cents                                            AS active_median_landed,
  c.landed_p75_cents                                               AS active_p75_landed,
  c.top10_n,
  CASE WHEN c.top10_ok THEN c.top10_median_landed_cents END        AS top10_median_landed,
  c.free_ship_pct,
  c.top_keywords                                                   AS top_competitor_keywords,
  c.top10_mobile_phrases,
  c.top10_free_shipping_pct,
  c.top10_avg_photo_count,
  c.top10_top_rated_pct,
  c.teardown,
  c.filters,
  c.sample_size,
  c.our_landed                                                     AS our_landed_cents,
  c.our_photos                                                     AS our_photo_count,
  c.our_free                                                       AS our_free_shipping,
  CASE WHEN c.landed_median_cents > 0 AND c.our_landed IS NOT NULL
       THEN round((c.our_landed - c.landed_median_cents)::numeric * 100 / c.landed_median_cents, 2)
  END                                                              AS our_vs_active_pct,
  CASE WHEN c.top10_ok AND c.top10_median_landed_cents > 0 AND c.our_landed IS NOT NULL
       THEN round((c.our_landed - c.top10_median_landed_cents)::numeric * 100 / c.top10_median_landed_cents, 2)
  END                                                              AS our_vs_top10_pct,
  CASE WHEN c.top10_ok THEN 'top10' ELSE 'active' END              AS price_reference,
  c.sold_provider,
  COALESCE(c.sold_provider, 'none')                                AS sold_source,
  c.sc_sold_count                                                  AS sold_count,
  c.sc_sold_median                                                 AS sold_median_landed,
  c.sc_sold_p25                                                    AS sold_p25_landed,
  c.sc_sold_p75                                                    AS sold_p75_landed,
  c.sc_window_days                                                 AS sold_window_days,
  c.sc_best_offer_share                                            AS sold_best_offer_share,
  c.sc_fetched_at                                                  AS sold_fetched_at,
  c.str_rate                                                       AS sell_through_rate,
  CASE WHEN c.str_rate IS NULL OR c.thin THEN NULL
       WHEN c.str_rate * 100 >= c.sell_through_high_pct THEN 'high_demand'
       WHEN c.str_rate * 100 <  c.sell_through_low_pct  THEN 'crowded'
       ELSE 'balanced'
  END                                                              AS demand_tier,
  ARRAY_REMOVE(ARRAY[
    CASE WHEN c.our_photos IS NOT NULL AND c.top10_avg_photo_count IS NOT NULL
              AND c.our_photos < c.top10_avg_photo_count THEN 'photo_count_below_top10' END,
    CASE WHEN c.our_free = false AND c.top10_free_shipping_pct >= 50 THEN 'shipping_paid_vs_top10_free' END
  ], NULL)                                                         AS teardown_gaps,
  ((now() AT TIME ZONE 'America/New_York')::date - c.et_date)       AS comps_age_days,
  c.thin                                                           AS thin_market
FROM calc c;

COMMENT ON VIEW public.v_brain_market_comps_context IS
  'Plan 71: latest active-market snapshot per SKU + unexpired sold cache joined by market_query = query_key (CompSniper preferred) + our landed price. sell_through_rate = sold_count / (active_count + sold_count) only with unexpired sold data and denominator > 0 (relative demand-vs-competition ratio). top10_median_landed null under top10_min_rows. security_invoker; admin read via table RLS.';

REVOKE ALL ON TABLE public.v_brain_market_comps_context FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.v_brain_market_comps_context TO authenticated;
GRANT SELECT ON TABLE public.v_brain_market_comps_context TO service_role;
