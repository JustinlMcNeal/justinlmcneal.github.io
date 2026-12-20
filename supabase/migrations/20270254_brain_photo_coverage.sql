-- ================================================================
-- KK Brain listing photo coverage (brain/68-listing-photo-coverage phase 3)
--
-- NOT APPLIED. Apply only in gated phase 12 via:
--   node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270254_brain_photo_coverage.sql
-- Never supabase db push.
-- Selftest after apply:
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-photo-coverage-selftest.sql --expect-error brain_photo_coverage_selftest_passed
-- Check (SELECT-only): scripts/supabase/brain-photo-coverage-check.sql
-- Rollback:           scripts/supabase/brain-photo-coverage-rollback.sql
--
-- Tables:
--   1. public.brain_photo_labels          one shot-type label per (product_id, live_url)
--   2. public.brain_photo_shot_overrides  per-listing not_applicable shot overrides
--   3. public.brain_photo_coverage        daily coverage score per active listing
-- Seeds (kept if already set):
--   act_type_enabled.photo_coverage_ebay = false
--   daily_caps.photo_coverage            = 10
-- Re-apply safe: IF NOT EXISTS / DROP POLICY IF EXISTS.
-- ================================================================

-- ---------------------------------------------------------------
-- 1. brain_photo_labels
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.brain_photo_labels (
  id                uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id        uuid          NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  live_url          text          NOT NULL,
  source_url        text          NULL,
  phash             text          NULL,
  shot_type         text          NOT NULL,
  origin            text          NOT NULL DEFAULT 'real',
  label_source      text          NOT NULL DEFAULT 'agent',
  confidence        numeric(4,3)  NOT NULL DEFAULT 1.000,
  confirmed_at      timestamptz   NULL,
  queued_for_add    boolean       NOT NULL DEFAULT false,
  queued_at         timestamptz   NULL,
  added_at          timestamptz   NULL,
  added_act_log_id  uuid          NULL,
  created_at        timestamptz   NOT NULL DEFAULT now(),
  updated_at        timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT brain_photo_labels_product_url_key UNIQUE (product_id, live_url),
  CONSTRAINT brain_photo_labels_url_nonempty CHECK (length(btrim(live_url)) > 0),
  CONSTRAINT brain_photo_labels_shot_type_chk CHECK (
    shot_type IN (
      'main','angle_3_4','side_angle','back','top_down',
      'detail_primary','detail_hardware','scale','included_items',
      'lifestyle','packaging','infographic','condition'
    )
  ),
  CONSTRAINT brain_photo_labels_origin_chk CHECK (origin IN ('real', 'generated')),
  CONSTRAINT brain_photo_labels_source_chk CHECK (label_source IN ('agent', 'owner', 'upload')),
  CONSTRAINT brain_photo_labels_conf_chk CHECK (confidence >= 0 AND confidence <= 1)
);

CREATE INDEX IF NOT EXISTS brain_photo_labels_product_idx
  ON public.brain_photo_labels (product_id);

CREATE INDEX IF NOT EXISTS brain_photo_labels_phash_idx
  ON public.brain_photo_labels (phash)
  WHERE phash IS NOT NULL;

CREATE INDEX IF NOT EXISTS brain_photo_labels_queued_idx
  ON public.brain_photo_labels (product_id, queued_at)
  WHERE queued_for_add = true;

CREATE INDEX IF NOT EXISTS brain_photo_labels_unconfirmed_idx
  ON public.brain_photo_labels (product_id)
  WHERE confirmed_at IS NULL;

ALTER TABLE public.brain_photo_labels ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.brain_photo_labels FROM anon, authenticated, PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE public.brain_photo_labels TO authenticated;
GRANT ALL ON TABLE public.brain_photo_labels TO service_role;

DROP POLICY IF EXISTS brain_photo_labels_admin_select ON public.brain_photo_labels;
CREATE POLICY brain_photo_labels_admin_select
  ON public.brain_photo_labels FOR SELECT TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS brain_photo_labels_admin_insert ON public.brain_photo_labels;
CREATE POLICY brain_photo_labels_admin_insert
  ON public.brain_photo_labels FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS brain_photo_labels_admin_update ON public.brain_photo_labels;
CREATE POLICY brain_photo_labels_admin_update
  ON public.brain_photo_labels FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS brain_photo_labels_service_all ON public.brain_photo_labels;
CREATE POLICY brain_photo_labels_service_all
  ON public.brain_photo_labels FOR ALL TO service_role
  USING (true) WITH CHECK (true);

-- ---------------------------------------------------------------
-- 2. brain_photo_shot_overrides
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.brain_photo_shot_overrides (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id      uuid        NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  shot_type       text        NOT NULL,
  not_applicable  boolean     NOT NULL DEFAULT true,
  set_at          timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT brain_photo_shot_overrides_product_shot_key UNIQUE (product_id, shot_type),
  CONSTRAINT brain_photo_shot_overrides_shot_type_chk CHECK (
    shot_type IN (
      'main','angle_3_4','side_angle','back','top_down',
      'detail_primary','detail_hardware','scale','included_items',
      'lifestyle','packaging','infographic','condition'
    )
  )
);

CREATE INDEX IF NOT EXISTS brain_photo_shot_overrides_product_idx
  ON public.brain_photo_shot_overrides (product_id);

ALTER TABLE public.brain_photo_shot_overrides ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.brain_photo_shot_overrides FROM anon, authenticated, PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE public.brain_photo_shot_overrides TO authenticated;
GRANT ALL ON TABLE public.brain_photo_shot_overrides TO service_role;

DROP POLICY IF EXISTS brain_photo_shot_overrides_admin_select ON public.brain_photo_shot_overrides;
CREATE POLICY brain_photo_shot_overrides_admin_select
  ON public.brain_photo_shot_overrides FOR SELECT TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS brain_photo_shot_overrides_admin_insert ON public.brain_photo_shot_overrides;
CREATE POLICY brain_photo_shot_overrides_admin_insert
  ON public.brain_photo_shot_overrides FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS brain_photo_shot_overrides_admin_update ON public.brain_photo_shot_overrides;
CREATE POLICY brain_photo_shot_overrides_admin_update
  ON public.brain_photo_shot_overrides FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS brain_photo_shot_overrides_service_all ON public.brain_photo_shot_overrides;
CREATE POLICY brain_photo_shot_overrides_service_all
  ON public.brain_photo_shot_overrides FOR ALL TO service_role
  USING (true) WITH CHECK (true);

-- ---------------------------------------------------------------
-- 3. brain_photo_coverage
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.brain_photo_coverage (
  id            uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id    uuid          NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  checked_on    date          NOT NULL,
  product_type  text          NOT NULL,
  live_count    integer       NOT NULL DEFAULT 0,
  slot_max      integer       NOT NULL DEFAULT 24,
  required      integer       NOT NULL DEFAULT 0,
  present       integer       NOT NULL DEFAULT 0,
  missing       text[]        NOT NULL DEFAULT '{}'::text[],
  unlabeled     integer       NOT NULL DEFAULT 0,
  score         numeric(5,4)  NOT NULL DEFAULT 0,
  queued        integer       NOT NULL DEFAULT 0,
  created_at    timestamptz   NOT NULL DEFAULT now(),
  updated_at    timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT brain_photo_coverage_product_date_key UNIQUE (product_id, checked_on),
  CONSTRAINT brain_photo_coverage_product_type_chk CHECK (
    product_type IN (
      'charms_keychains','hats_headwear','bags_belts',
      'jewelry_pins','coins_collectibles','plush_novelty','general'
    )
  ),
  CONSTRAINT brain_photo_coverage_counts_chk CHECK (
    live_count >= 0 AND slot_max > 0 AND required >= 0 AND present >= 0
    AND unlabeled >= 0 AND queued >= 0 AND score >= 0 AND score <= 1
  )
);

CREATE INDEX IF NOT EXISTS brain_photo_coverage_date_idx
  ON public.brain_photo_coverage (checked_on DESC, product_id);

ALTER TABLE public.brain_photo_coverage ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.brain_photo_coverage FROM anon, authenticated, PUBLIC;
GRANT SELECT ON TABLE public.brain_photo_coverage TO authenticated;
GRANT ALL ON TABLE public.brain_photo_coverage TO service_role;

DROP POLICY IF EXISTS brain_photo_coverage_admin_select ON public.brain_photo_coverage;
CREATE POLICY brain_photo_coverage_admin_select
  ON public.brain_photo_coverage FOR SELECT TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS brain_photo_coverage_service_all ON public.brain_photo_coverage;
CREATE POLICY brain_photo_coverage_service_all
  ON public.brain_photo_coverage FOR ALL TO service_role
  USING (true) WITH CHECK (true);

-- ---------------------------------------------------------------
-- 4. brain_settings seeds (preserve existing values)
-- ---------------------------------------------------------------
UPDATE public.brain_settings
   SET act_type_enabled = COALESCE(act_type_enabled, '{}'::jsonb)
                          || jsonb_build_object('photo_coverage_ebay', false),
       updated_at = now()
 WHERE id = 1
   AND NOT (COALESCE(act_type_enabled, '{}'::jsonb) ? 'photo_coverage_ebay');

UPDATE public.brain_settings
   SET daily_caps = COALESCE(daily_caps, '{}'::jsonb)
                    || jsonb_build_object('photo_coverage', 10),
       updated_at = now()
 WHERE id = 1
   AND NOT (COALESCE(daily_caps, '{}'::jsonb) ? 'photo_coverage');
