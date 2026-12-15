-- ================================================================
-- KK Brain seasonal engine — season calendar + SKU season tags
-- (brain/32-seasonal-engine phase 3)
-- Seasons are rows, not code. Justin edits them on the phone through
-- brain-ebay-pulse mode season_upsert (service role). Seed source:
-- docs/plans/brain/32-seasonal-engine/SEASONS.md.
-- lead_days (35) and post_season_days (14) are calendar columns on the
-- row, NOT plan 07 experiment windows (windowFor("season") is null).
-- NOT APPLIED here: phase 13 applies via brain-exec-sql.mjs (owner go).
-- ================================================================

CREATE TABLE IF NOT EXISTS public.brain_seasons (
  slug              text          PRIMARY KEY,
  name              text          NOT NULL,
  kind              text          NOT NULL DEFAULT 'event',
  event_on          date,
  lead_days         integer       NOT NULL DEFAULT 35,
  post_season_days  integer       NOT NULL DEFAULT 14,
  window_start      date,
  window_end        date,
  themed_share_pct  integer       NOT NULL DEFAULT 25,
  active            boolean       NOT NULL DEFAULT true,
  created_at        timestamptz   NOT NULL DEFAULT now(),
  updated_at        timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT brain_seasons_kind_check
    CHECK (kind IN ('event', 'span')),
  CONSTRAINT brain_seasons_share_check
    CHECK (themed_share_pct BETWEEN 25 AND 50),
  CONSTRAINT brain_seasons_lead_check
    CHECK (lead_days >= 0),
  CONSTRAINT brain_seasons_post_check
    CHECK (post_season_days >= 0),
  CONSTRAINT brain_seasons_window_order_check
    CHECK (window_start IS NULL OR window_end IS NULL OR window_start <= window_end),
  -- An active row must have a full window; inactive rows may stay null.
  CONSTRAINT brain_seasons_active_window_check
    CHECK (NOT active OR (window_start IS NOT NULL AND window_end IS NOT NULL))
);

COMMENT ON TABLE public.brain_seasons IS
  'KK Brain seasonal calendar (plan 32). One row per season. in_window = window_start..window_end; in_lead = lead_days before window_start; post_season = post_season_days after window_end. themed_share_pct 25-50. Service role writes (season_upsert); admin reads.';

CREATE TABLE IF NOT EXISTS public.brain_sku_season_tags (
  id            uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id    uuid          NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  season_slug   text          NOT NULL REFERENCES public.brain_seasons(slug) ON UPDATE CASCADE ON DELETE CASCADE,
  source        text          NOT NULL DEFAULT 'manual',
  created_at    timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT brain_sku_season_tags_unique UNIQUE (product_id, season_slug),
  CONSTRAINT brain_sku_season_tags_source_check
    CHECK (source IN ('seed', 'manual', 'phone'))
);

COMMENT ON TABLE public.brain_sku_season_tags IS
  'KK Brain SKU-to-season tags (plan 32). A tagged SKU with 90-day sales is in-season, not dead. Seed tags only winter_beanie for plan 13 shrug-list codes that exist.';

CREATE INDEX IF NOT EXISTS brain_sku_season_tags_season_idx
  ON public.brain_sku_season_tags (season_slug);

-- ---------------- RLS (copied from 20261117_brain_act_log.sql) ----------------
ALTER TABLE public.brain_seasons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.brain_sku_season_tags ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.brain_seasons FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.brain_seasons FROM authenticated;
GRANT SELECT ON TABLE public.brain_seasons TO authenticated;
GRANT ALL ON TABLE public.brain_seasons TO service_role;

REVOKE ALL ON TABLE public.brain_sku_season_tags FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.brain_sku_season_tags FROM authenticated;
GRANT SELECT ON TABLE public.brain_sku_season_tags TO authenticated;
GRANT ALL ON TABLE public.brain_sku_season_tags TO service_role;

DROP POLICY IF EXISTS brain_seasons_admin_select ON public.brain_seasons;
CREATE POLICY brain_seasons_admin_select
  ON public.brain_seasons
  FOR SELECT TO authenticated
  USING (COALESCE(public.is_admin(), false));

DROP POLICY IF EXISTS brain_seasons_service_role_all ON public.brain_seasons;
CREATE POLICY brain_seasons_service_role_all
  ON public.brain_seasons
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS brain_sku_season_tags_admin_select ON public.brain_sku_season_tags;
CREATE POLICY brain_sku_season_tags_admin_select
  ON public.brain_sku_season_tags
  FOR SELECT TO authenticated
  USING (COALESCE(public.is_admin(), false));

DROP POLICY IF EXISTS brain_sku_season_tags_service_role_all ON public.brain_sku_season_tags;
CREATE POLICY brain_sku_season_tags_service_role_all
  ON public.brain_sku_season_tags
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

-- ---------------- Seed: fixed seasons (SEASONS.md) ----------------
-- Lead 35, share 25, post-season 14. Moving-date rows stay inactive with
-- null dates until Justin sets them. ON CONFLICT DO NOTHING keeps phone edits.
INSERT INTO public.brain_seasons
  (slug, name, kind, event_on, lead_days, post_season_days, window_start, window_end, themed_share_pct, active)
VALUES
  ('winter_beanie',  'Winter beanie',     'span',  NULL,         35, 14, DATE '2026-11-01', DATE '2027-02-15', 25, true),
  ('christmas',      'Christmas',         'event', DATE '2026-12-25', 35, 14, DATE '2026-11-15', DATE '2026-12-24', 25, true),
  ('valentines',     'Valentine''s Day',  'event', DATE '2027-02-14', 35, 14, DATE '2027-01-10', DATE '2027-02-14', 25, true),
  ('july4',          'July 4th',          'event', DATE '2027-07-04', 35, 14, DATE '2027-06-15', DATE '2027-07-04', 25, true),
  ('halloween',      'Halloween',         'event', DATE '2027-10-31', 35, 14, DATE '2027-10-01', DATE '2027-10-31', 25, true),
  ('easter',         'Easter',            'event', NULL,         35, 14, NULL, NULL, 25, false),
  ('mothers_day',    'Mother''s Day',     'event', NULL,         35, 14, NULL, NULL, 25, false),
  ('back_to_school', 'Back to school',    'span',  NULL,         35, 14, NULL, NULL, 25, false)
ON CONFLICT (slug) DO NOTHING;

-- ---------------- Seed: winter_beanie tags ----------------
-- Join on products.code; a missing code simply yields no row (no hard fail).
INSERT INTO public.brain_sku_season_tags (product_id, season_slug, source)
SELECT p.id, 'winter_beanie', 'seed'
FROM public.products p
WHERE p.code IN ('KK-0001', 'KK-0016', 'KK-0017', 'KK-0022', 'KK-0035')
ON CONFLICT (product_id, season_slug) DO NOTHING;
