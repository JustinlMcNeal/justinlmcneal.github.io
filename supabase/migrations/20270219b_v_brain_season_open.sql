-- ================================================================
-- KK Brain seasonal engine — open-season views
-- (brain/32-seasonal-engine phase 4)
-- v_brain_season_open: active seasons that are in_window, in_lead, or
--   post_season on today's date (America/New_York). Themed parcel share
--   applies when in_window OR in_lead (is_open). post_season rows feed
--   season_stop proposals only.
-- v_brain_sku_in_season: tagged SKUs whose season is open (in_window or
--   in_lead). A SKU here with 90-day sales is in-season, not dead.
-- lead_days / post_season_days come from the brain_seasons row; no
-- hardcoded experiment window (windowFor("season") is null).
-- security_invoker = true; anon/public revoked; authenticated SELECT only.
-- NOT APPLIED here: phase 13 applies via brain-exec-sql.mjs (owner go).
-- Depends on 20270219_brain_seasons.sql.
-- ================================================================

CREATE OR REPLACE VIEW public.v_brain_season_open
WITH (security_invoker = true)
AS
WITH today AS (
  SELECT (now() AT TIME ZONE 'America/New_York')::date AS d
),
flags AS (
  SELECT
    s.slug,
    s.name,
    s.kind,
    s.event_on,
    s.window_start,
    s.window_end,
    s.lead_days,
    s.post_season_days,
    LEAST(GREATEST(s.themed_share_pct, 25), 50) AS themed_share_pct,
    t.d AS as_of,
    (t.d BETWEEN s.window_start AND s.window_end) AS in_window,
    (t.d >= s.window_start - s.lead_days AND t.d < s.window_start) AS in_lead,
    (t.d > s.window_end AND t.d <= s.window_end + s.post_season_days) AS post_season
  FROM public.brain_seasons s
  CROSS JOIN today t
  WHERE s.active
    AND s.window_start IS NOT NULL
    AND s.window_end IS NOT NULL
)
SELECT
  f.slug,
  f.name,
  f.kind,
  f.event_on,
  f.window_start,
  f.window_end,
  f.lead_days,
  f.post_season_days,
  f.themed_share_pct,
  f.as_of,
  f.in_window,
  f.in_lead,
  f.post_season,
  (f.in_window OR f.in_lead) AS is_open,
  CASE
    WHEN f.in_lead THEN f.window_start - f.as_of
    ELSE NULL
  END AS days_to_window
FROM flags f
WHERE f.in_window OR f.in_lead OR f.post_season;

COMMENT ON VIEW public.v_brain_season_open IS
  'KK Brain plan 32: active seasons in_window, in_lead (lead_days before window_start), or post_season (post_season_days after window_end) on today (America/New_York). is_open = in_window OR in_lead; themed share applies when is_open.';

-- Fix 2026-12-14 (phase 10 bug): plan 50 revive (brainRevive.ts) filters this view
-- on `sku` and reads `seasonal` / `in_season`. One row per tagged SKU (all tagged
-- seasons, open or not) so an off-season seasonal SKU is held, not skipped.
--   sku       = products.code (alias kept: `code`)
--   seasonal  = true (the SKU has at least one season tag)
--   in_season = true when any tagged season is in_window or in_lead today
-- Score (brainScore.ts) selects `code` WHERE in_season, so off-season rows do not
-- mark a SKU seasonal_quiet.
CREATE OR REPLACE VIEW public.v_brain_sku_in_season
WITH (security_invoker = true)
AS
WITH today AS (
  SELECT (now() AT TIME ZONE 'America/New_York')::date AS d
),
tagged AS (
  SELECT
    g.product_id,
    g.season_slug,
    g.source,
    s.window_start,
    s.window_end,
    LEAST(GREATEST(s.themed_share_pct, 25), 50) AS themed_share_pct,
    t.d AS as_of,
    COALESCE(s.active AND s.window_start IS NOT NULL AND s.window_end IS NOT NULL
      AND t.d BETWEEN s.window_start AND s.window_end, false) AS in_window,
    COALESCE(s.active AND s.window_start IS NOT NULL AND s.window_end IS NOT NULL
      AND t.d >= s.window_start - s.lead_days AND t.d < s.window_start, false) AS in_lead
  FROM public.brain_sku_season_tags g
  JOIN public.brain_seasons s
    ON s.slug = g.season_slug
  CROSS JOIN today t
)
SELECT
  tg.product_id,
  p.code AS sku,
  p.code,
  true AS seasonal,
  bool_or(tg.in_window OR tg.in_lead) AS in_season,
  array_agg(tg.season_slug ORDER BY tg.season_slug) AS season_slugs,
  array_agg(tg.season_slug ORDER BY tg.season_slug) FILTER (WHERE tg.in_window OR tg.in_lead) AS open_season_slugs,
  bool_or(tg.in_window) AS in_window,
  bool_or(tg.in_lead) AS in_lead,
  max(tg.themed_share_pct) FILTER (WHERE tg.in_window OR tg.in_lead) AS themed_share_pct,
  min(tg.window_start) AS window_start,
  max(tg.window_end) AS window_end,
  min(tg.as_of) AS as_of
FROM tagged tg
JOIN public.products p
  ON p.id = tg.product_id
GROUP BY tg.product_id, p.code;

COMMENT ON VIEW public.v_brain_sku_in_season IS
  'KK Brain plan 32: one row per season-tagged SKU. sku = products.code; seasonal = true; in_season = any tagged season in_window or in_lead today. Revive (plan 50) filters sku and holds seasonal AND NOT in_season; score reads code WHERE in_season. Not a marketplace act.';

-- ---------------- Grants: authenticated SELECT only ----------------
REVOKE ALL ON TABLE public.v_brain_season_open FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.v_brain_season_open FROM authenticated;
GRANT SELECT ON TABLE public.v_brain_season_open TO authenticated;

REVOKE ALL ON TABLE public.v_brain_sku_in_season FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.v_brain_sku_in_season FROM authenticated;
GRANT SELECT ON TABLE public.v_brain_sku_in_season TO authenticated;
