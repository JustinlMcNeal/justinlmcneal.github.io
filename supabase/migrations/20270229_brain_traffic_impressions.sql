-- ================================================================
-- KK Brain traffic and impressions (brain/44-traffic-impressions phase 2)
-- First-party site page views (no customer identity), daily site totals,
-- eBay listing traffic from GET /sell/analytics/v1/traffic_report, and
-- import status. Storefront writes only through record_site_page_view
-- (anon execute, SECURITY DEFINER); anon cannot SELECT any traffic table.
-- NOT APPLIED: applied to live in phase 12 (gated, owner go) via
-- node scripts/supabase/brain-exec-sql.mjs. Never supabase db push.
-- Rollback: scripts/supabase/brain-traffic-rollback.sql (phase 3).
-- ================================================================

-- ---------------------------------------------------------------
-- 1) Site page-view events (pruned to 90 days by traffic_import)
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.brain_site_page_views (
  id             bigserial     PRIMARY KEY,
  seen_at        timestamptz   NOT NULL DEFAULT now(),
  metric_date    date          NOT NULL,
  session_key    text          NOT NULL,
  path           text          NOT NULL,
  product_code   text,
  referrer_host  text,
  CONSTRAINT brain_site_page_views_session_len CHECK (char_length(session_key) BETWEEN 8 AND 80),
  CONSTRAINT brain_site_page_views_path_len    CHECK (char_length(path) BETWEEN 1 AND 200),
  CONSTRAINT brain_site_page_views_code_len    CHECK (product_code IS NULL OR char_length(product_code) <= 80),
  CONSTRAINT brain_site_page_views_ref_len     CHECK (referrer_host IS NULL OR char_length(referrer_host) <= 120),
  CONSTRAINT brain_site_page_views_no_admin    CHECK (lower(path) NOT LIKE '/pages/admin%')
);

COMMENT ON TABLE public.brain_site_page_views IS
  'KK Brain first-party page views (plan 44). No email, name, phone, IP, or account id. session_key = random browser id (localStorage kk_site_sid). metric_date = America/New_York date. Written only by record_site_page_view; events older than 90 days are deleted by brain-ebay-pulse traffic_import.';

CREATE INDEX IF NOT EXISTS brain_site_page_views_dedupe_idx
  ON public.brain_site_page_views (session_key, path, COALESCE(product_code, ''), seen_at DESC);
CREATE INDEX IF NOT EXISTS brain_site_page_views_seen_at_idx
  ON public.brain_site_page_views (seen_at);
CREATE INDEX IF NOT EXISTS brain_site_page_views_product_date_idx
  ON public.brain_site_page_views (product_code, metric_date)
  WHERE product_code IS NOT NULL;

-- ---------------------------------------------------------------
-- 2) Site daily totals (kept after event pruning)
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.brain_site_traffic_daily (
  id             bigserial     PRIMARY KEY,
  metric_date    date          NOT NULL,
  path           text          NOT NULL,
  product_code   text,
  page_views     integer       NOT NULL DEFAULT 0 CHECK (page_views >= 0),
  sessions       integer       NOT NULL DEFAULT 0 CHECK (sessions >= 0),
  updated_at     timestamptz   NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS brain_site_traffic_daily_uniq
  ON public.brain_site_traffic_daily (metric_date, path, COALESCE(product_code, ''));
CREATE INDEX IF NOT EXISTS brain_site_traffic_daily_product_idx
  ON public.brain_site_traffic_daily (product_code, metric_date)
  WHERE product_code IS NOT NULL;

COMMENT ON TABLE public.brain_site_traffic_daily IS
  'KK Brain daily site totals per path/product (plan 44). page_views = deduped views (one per session/path/product per 30 min); sessions = distinct session keys that day. Incremented by record_site_page_view.';

-- ---------------------------------------------------------------
-- 3) eBay listing traffic (Analytics traffic_report, LISTING, EBAY_US)
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.brain_ebay_listing_traffic (
  id                     bigserial     PRIMARY KEY,
  listing_id             text          NOT NULL,
  product_code           text,
  metric_date            date          NOT NULL,
  impressions            integer       NOT NULL DEFAULT 0 CHECK (impressions >= 0),
  views                  integer       NOT NULL DEFAULT 0 CHECK (views >= 0),
  click_through_rate     numeric(9,6),
  sales_conversion_rate  numeric(9,6),
  transactions           integer       NOT NULL DEFAULT 0 CHECK (transactions >= 0),
  fetched_at             timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT brain_ebay_listing_traffic_uniq UNIQUE (listing_id, metric_date)
);

CREATE INDEX IF NOT EXISTS brain_ebay_listing_traffic_product_idx
  ON public.brain_ebay_listing_traffic (product_code, metric_date);

COMMENT ON TABLE public.brain_ebay_listing_traffic IS
  'KK Brain eBay listing traffic (plan 44) from GET /sell/analytics/v1/traffic_report: TOTAL_IMPRESSION_TOTAL, LISTING_VIEWS_TOTAL, CLICK_THROUGH_RATE, SALES_CONVERSION_RATE, TRANSACTION. One Eastern day per row. listing_id maps to products.ebay_listing_id. Read-only import; changes no listing.';

-- ---------------------------------------------------------------
-- 4) Import status (one row per import day)
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.brain_traffic_import_status (
  metric_date    date          PRIMARY KEY,
  status         text          NOT NULL,
  rows_stored    integer       NOT NULL DEFAULT 0,
  detail         text,
  updated_at     timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT brain_traffic_import_status_check
    CHECK (status IN ('ok', 'scope_missing', 'error')),
  CONSTRAINT brain_traffic_import_status_detail_len
    CHECK (detail IS NULL OR char_length(detail) <= 500)
);

COMMENT ON TABLE public.brain_traffic_import_status IS
  'KK Brain traffic import status per day (plan 44). status ok|scope_missing|error. detail never holds token text. scope_missing = token lacks sell.analytics.readonly (owner reconnect; this plan adds no scopes).';

-- ---------------------------------------------------------------
-- 5) RLS + grants (admin read, service role all, no anon/public)
-- ---------------------------------------------------------------
DO $rls$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'brain_site_page_views',
    'brain_site_traffic_daily',
    'brain_ebay_listing_traffic',
    'brain_traffic_import_status'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon', t);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM authenticated', t);
    EXECUTE format('GRANT SELECT ON TABLE public.%I TO authenticated', t);
    EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role', t);

    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_admin_select', t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (COALESCE(public.is_admin(), false))',
      t || '_admin_select', t);

    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_service_role_all', t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL TO service_role USING (true) WITH CHECK (true)',
      t || '_service_role_all', t);
  END LOOP;
END
$rls$;

-- Sequences: only service role (and the definer RPC) may use them.
REVOKE ALL ON SEQUENCE public.brain_site_page_views_id_seq      FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE public.brain_site_traffic_daily_id_seq   FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE public.brain_ebay_listing_traffic_id_seq FROM PUBLIC, anon, authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.brain_site_page_views_id_seq      TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.brain_site_traffic_daily_id_seq   TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.brain_ebay_listing_traffic_id_seq TO service_role;

-- ---------------------------------------------------------------
-- 6) record_site_page_view: anon-callable, validated, definer write
--    Returns text: 'recorded' | 'duplicate' | 'rejected:<reason>'
-- ---------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_site_page_view(
  p_session_key   text,
  p_path          text,
  p_product_code  text DEFAULT NULL,
  p_referrer_host text DEFAULT NULL
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
DECLARE
  v_session  text := btrim(COALESCE(p_session_key, ''));
  v_path     text := btrim(COALESCE(p_path, ''));
  v_code     text := NULLIF(btrim(COALESCE(p_product_code, '')), '');
  v_ref      text := NULLIF(lower(btrim(COALESCE(p_referrer_host, ''))), '');
  v_now      timestamptz := now();
  v_date     date := (now() AT TIME ZONE 'America/New_York')::date;
  v_ua       text;
  v_new_sess boolean;
BEGIN
  -- Size + shape checks (README constraints).
  IF char_length(v_session) < 8 OR char_length(v_session) > 80 THEN
    RETURN 'rejected:session_key';
  END IF;
  IF v_session !~ '^[A-Za-z0-9_-]+$' THEN
    RETURN 'rejected:session_key';
  END IF;
  IF char_length(v_path) < 1 OR char_length(v_path) > 200 OR left(v_path, 1) <> '/' THEN
    RETURN 'rejected:path';
  END IF;
  IF v_code IS NOT NULL AND char_length(v_code) > 80 THEN
    RETURN 'rejected:product_code';
  END IF;
  IF v_ref IS NOT NULL AND char_length(v_ref) > 120 THEN
    RETURN 'rejected:referrer_host';
  END IF;

  -- Admin paths are never recorded.
  IF lower(v_path) LIKE '/pages/admin%' THEN
    RETURN 'rejected:admin_path';
  END IF;

  -- Obvious bots (PostgREST request header, when present).
  BEGIN
    v_ua := lower(COALESCE(current_setting('request.headers', true)::json ->> 'user-agent', ''));
  EXCEPTION WHEN others THEN
    v_ua := '';
  END;
  IF v_ua ~ '(bot|crawl|spider|slurp|preview)' THEN
    RETURN 'rejected:bot';
  END IF;

  -- Dedupe: one view per session key, path, product code within 30 minutes.
  IF EXISTS (
    SELECT 1
      FROM public.brain_site_page_views v
     WHERE v.session_key = v_session
       AND v.path = v_path
       AND COALESCE(v.product_code, '') = COALESCE(v_code, '')
       AND v.seen_at > v_now - interval '30 minutes'
  ) THEN
    RETURN 'duplicate';
  END IF;

  -- First view of this path/product by this session today => +1 session.
  v_new_sess := NOT EXISTS (
    SELECT 1
      FROM public.brain_site_page_views v
     WHERE v.session_key = v_session
       AND v.metric_date = v_date
       AND v.path = v_path
       AND COALESCE(v.product_code, '') = COALESCE(v_code, '')
  );

  INSERT INTO public.brain_site_page_views
    (seen_at, metric_date, session_key, path, product_code, referrer_host)
  VALUES
    (v_now, v_date, v_session, v_path, v_code, v_ref);

  INSERT INTO public.brain_site_traffic_daily
    (metric_date, path, product_code, page_views, sessions, updated_at)
  VALUES
    (v_date, v_path, v_code, 1, CASE WHEN v_new_sess THEN 1 ELSE 0 END, v_now)
  ON CONFLICT (metric_date, path, COALESCE(product_code, ''))
  DO UPDATE SET
    page_views = public.brain_site_traffic_daily.page_views + 1,
    sessions   = public.brain_site_traffic_daily.sessions + EXCLUDED.sessions,
    updated_at = EXCLUDED.updated_at;

  RETURN 'recorded';
END;
$fn$;

COMMENT ON FUNCTION public.record_site_page_view(text, text, text, text) IS
  'KK Brain storefront page view (plan 44). Anon-callable; validates sizes, rejects /pages/admin paths and bot user agents, dedupes per session/path/product within 30 min, stores no identity, increments brain_site_traffic_daily. Returns recorded|duplicate|rejected:<reason>.';

REVOKE ALL ON FUNCTION public.record_site_page_view(text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_site_page_view(text, text, text, text) TO anon, authenticated, service_role;

-- ---------------------------------------------------------------
-- 7) v_brain_traffic_summary (admin read; security_invoker)
--    One row per product code seen in site or eBay traffic, plus a
--    site-wide row (product_code IS NULL, scope = 'site_total').
-- ---------------------------------------------------------------
CREATE OR REPLACE VIEW public.v_brain_traffic_summary
WITH (security_invoker = true)
AS
WITH et AS (
  SELECT (now() AT TIME ZONE 'America/New_York')::date AS today
),
site_total AS (
  SELECT
    COALESCE(SUM(d.page_views) FILTER (WHERE d.metric_date > et.today - 30), 0)::bigint AS site_page_views_30d,
    COALESCE(SUM(d.page_views) FILTER (WHERE d.metric_date > et.today - 90), 0)::bigint AS site_page_views_90d,
    COALESCE(SUM(d.sessions)   FILTER (WHERE d.metric_date > et.today - 30), 0)::bigint AS site_sessions_30d,
    COALESCE(SUM(d.sessions)   FILTER (WHERE d.metric_date > et.today - 90), 0)::bigint AS site_sessions_90d
  FROM et
  LEFT JOIN public.brain_site_traffic_daily d
    ON d.metric_date > et.today - 90
),
site_product AS (
  SELECT
    d.product_code,
    COALESCE(SUM(d.page_views) FILTER (WHERE d.metric_date > et.today - 30), 0)::bigint AS site_product_views_30d,
    COALESCE(SUM(d.page_views), 0)::bigint                                              AS site_product_views_90d,
    COALESCE(SUM(d.sessions)   FILTER (WHERE d.metric_date > et.today - 30), 0)::bigint AS site_product_sessions_30d,
    COALESCE(SUM(d.sessions), 0)::bigint                                                AS site_product_sessions_90d
  FROM public.brain_site_traffic_daily d
  CROSS JOIN et
  WHERE d.product_code IS NOT NULL
    AND d.metric_date > et.today - 90
  GROUP BY d.product_code
),
ebay_90 AS (
  SELECT
    t.product_code,
    COALESCE(SUM(t.impressions) FILTER (WHERE t.metric_date > et.today - 30), 0)::bigint AS ebay_impressions_30d,
    COALESCE(SUM(t.impressions), 0)::bigint                                              AS ebay_impressions_90d,
    COALESCE(SUM(t.views)       FILTER (WHERE t.metric_date > et.today - 30), 0)::bigint AS ebay_views_30d,
    COALESCE(SUM(t.views), 0)::bigint                                                    AS ebay_views_90d,
    COALESCE(SUM(t.transactions), 0)::bigint                                             AS ebay_transactions_90d
  FROM public.brain_ebay_listing_traffic t
  CROSS JOIN et
  WHERE t.product_code IS NOT NULL
    AND t.metric_date > et.today - 90
  GROUP BY t.product_code
),
ebay_latest AS (
  SELECT DISTINCT ON (t.product_code)
    t.product_code,
    t.listing_id             AS ebay_listing_id,
    t.metric_date            AS ebay_latest_date,
    t.impressions            AS ebay_latest_impressions,
    t.views                  AS ebay_latest_views,
    t.click_through_rate     AS ebay_latest_ctr,
    t.sales_conversion_rate  AS ebay_latest_conversion,
    t.transactions           AS ebay_latest_transactions
  FROM public.brain_ebay_listing_traffic t
  WHERE t.product_code IS NOT NULL
  ORDER BY t.product_code, t.metric_date DESC, t.fetched_at DESC
),
latest_import AS (
  SELECT s.metric_date AS import_metric_date, s.status AS import_status, s.updated_at AS import_updated_at
  FROM public.brain_traffic_import_status s
  ORDER BY s.metric_date DESC
  LIMIT 1
),
codes AS (
  SELECT product_code FROM site_product
  UNION
  SELECT product_code FROM ebay_90
  UNION
  SELECT product_code FROM ebay_latest
)
SELECT
  'product'::text AS scope,
  c.product_code,
  st.site_page_views_30d,
  st.site_page_views_90d,
  st.site_sessions_30d,
  st.site_sessions_90d,
  COALESCE(sp.site_product_views_30d, 0)    AS site_product_views_30d,
  COALESCE(sp.site_product_views_90d, 0)    AS site_product_views_90d,
  COALESCE(sp.site_product_sessions_30d, 0) AS site_product_sessions_30d,
  COALESCE(sp.site_product_sessions_90d, 0) AS site_product_sessions_90d,
  COALESCE(e9.ebay_impressions_30d, 0)      AS ebay_impressions_30d,
  COALESCE(e9.ebay_impressions_90d, 0)      AS ebay_impressions_90d,
  COALESCE(e9.ebay_views_30d, 0)            AS ebay_views_30d,
  COALESCE(e9.ebay_views_90d, 0)            AS ebay_views_90d,
  COALESCE(e9.ebay_transactions_90d, 0)     AS ebay_transactions_90d,
  el.ebay_listing_id,
  el.ebay_latest_date,
  el.ebay_latest_impressions,
  el.ebay_latest_views,
  el.ebay_latest_ctr,
  el.ebay_latest_conversion,
  el.ebay_latest_transactions,
  li.import_metric_date,
  li.import_status,
  li.import_updated_at
FROM codes c
CROSS JOIN site_total st
LEFT JOIN site_product sp ON sp.product_code = c.product_code
LEFT JOIN ebay_90 e9      ON e9.product_code = c.product_code
LEFT JOIN ebay_latest el  ON el.product_code = c.product_code
LEFT JOIN latest_import li ON true
UNION ALL
SELECT
  'site_total'::text AS scope,
  NULL::text AS product_code,
  st.site_page_views_30d,
  st.site_page_views_90d,
  st.site_sessions_30d,
  st.site_sessions_90d,
  0::bigint, 0::bigint, 0::bigint, 0::bigint,
  0::bigint, 0::bigint, 0::bigint, 0::bigint, 0::bigint,
  NULL::text, NULL::date, NULL::integer, NULL::integer,
  NULL::numeric, NULL::numeric, NULL::integer,
  li.import_metric_date,
  li.import_status,
  li.import_updated_at
FROM site_total st
LEFT JOIN latest_import li ON true
-- site_total is an aggregate that always yields a row; show it only to admins/service (RLS audit, phase 12).
WHERE COALESCE(public.is_admin(), false) OR current_user IN ('service_role', 'postgres');

COMMENT ON VIEW public.v_brain_traffic_summary IS
  'KK Brain traffic summary (plan 44). security_invoker; admin read via table RLS. scope=site_total row holds site page views/sessions (30d/90d); scope=product rows hold per-product site views and eBay impressions/views/transactions plus latest-day CTR and conversion, and latest import status.';

REVOKE ALL ON public.v_brain_traffic_summary FROM PUBLIC, anon;
REVOKE ALL ON public.v_brain_traffic_summary FROM authenticated;
GRANT SELECT ON public.v_brain_traffic_summary TO authenticated;
GRANT SELECT ON public.v_brain_traffic_summary TO service_role;
