-- ================================================================
-- KK Brain family listing learning - family map + pattern memory + refusals
-- (brain/64-family-listing-learning phase 2)
-- STATUS: APPLIED 2026-12-20 (gated phase 11, owner go) via
--   node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270252_brain_family_listing_learning.sql
-- (never supabase db push).
--
-- 1. brain_family_members - the tight product-type family map (README
--    "Phase 1 findings" + KK-0067B, live 2026-12-20). One row per listing;
--    a variation group (products.ebay_item_group_key) is ONE listing.
--    Packs are their own family (beanie_pack, charm_pack, coin_pack).
--    role: eligible | teach_only | excluded.
--      teach_only = frozen coins KK-0067, KK-0069, KK-0067-0069B: may teach
--                   observational priors only, never receive a write, never
--                   teach a target_keep.
--      excluded   = held out of transfers and teaching (KK-0067B, see seed).
-- 2. brain_family_patterns - family pattern memory, one row per
--    (family_key, lever, pattern_key). Levers: title, description, photo,
--    category, specifics. No price / ads / Best Offer.
--    Amendment 2026-12-20: a plan 67 target_keep teaches (no 200-impression
--    floor); observational priors are weak and never count as a family keep.
--    Photo priors only main_image_swap or unused_real_append.
--    status active | demoted: a family-watch harm or sibling revert demotes
--    immediately; a later target_keep restores.
-- 3. brain_family_refusals - a real revert (incl. family-watch harm revert)
--    refuses that pattern for that family and lever on sibling listings.
--    inconclusive, neutral_keep, neutral_revert, not_enough_traffic never
--    teach and never refuse.
-- 4. brain_family_transfers - adapted sibling writes under a family watch
--    (rules_version 2 experiment), for probe freeze and harm demotion.
--    Transfer rows are written only by later phases; no listing is touched here.
-- RLS on every table: admin SELECT (authenticated + is_admin()), service_role
-- ALL; REVOKE PUBLIC/anon/authenticated, then GRANT SELECT authenticated and
-- ALL service_role (same pattern as brain_experiments / brain_choice_snoozes).
-- Idempotent (IF NOT EXISTS / ON CONFLICT DO NOTHING). Seeds only the family
-- map. No listing write, no new Edge function, no cron change.
-- Check:    scripts/supabase/brain-family-listing-learning-check.sql (read-only)
-- Selftest: scripts/supabase/brain-family-listing-learning-selftest.sql (rolled back)
-- Rollback: scripts/supabase/brain-family-listing-learning-rollback.sql
-- ================================================================

BEGIN;

-- ----------------------------------------------------------------
-- 1. Family map
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.brain_family_members (
  sku                 text PRIMARY KEY,
  family_key          text NOT NULL,
  is_pack             boolean NOT NULL DEFAULT false,
  is_variation_group  boolean NOT NULL DEFAULT false,
  role                text NOT NULL DEFAULT 'eligible',
  near_duplicate_of   text,
  note                text,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT brain_family_members_role_check
    CHECK (role IN ('eligible', 'teach_only', 'excluded')),
  CONSTRAINT brain_family_members_pack_family_check
    CHECK (is_pack = (family_key LIKE '%\_pack')),
  CONSTRAINT brain_family_members_frozen_teach_only_check
    CHECK (sku NOT IN ('KK-0067', 'KK-0069', 'KK-0067-0069B') OR role = 'teach_only'),
  CONSTRAINT brain_family_members_family_key_check
    CHECK (family_key ~ '^[a-z][a-z0-9_]*$')
);

CREATE INDEX IF NOT EXISTS brain_family_members_family_idx
  ON public.brain_family_members (family_key, role);

COMMENT ON TABLE public.brain_family_members IS
  'KK Brain plan 64: tight product-type family map, one row per listing (variation group = one listing). teach_only = frozen coins (never receive writes). Packs are their own family.';

-- ----------------------------------------------------------------
-- 2. Family pattern memory
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.brain_family_patterns (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  family_key             text NOT NULL,
  lever                  text NOT NULL,
  pattern_key            text NOT NULL,
  pattern                jsonb NOT NULL DEFAULT '{}'::jsonb,
  photo_prior_kind       text,
  strength               text NOT NULL DEFAULT 'target_keep',
  status                 text NOT NULL DEFAULT 'active',
  teacher_sku            text NOT NULL,
  teacher_experiment_id  uuid REFERENCES public.brain_experiments(id) ON DELETE SET NULL,
  taught_closed_reason   text,
  taught_at              timestamptz NOT NULL DEFAULT now(),
  keep_count             integer NOT NULL DEFAULT 1,
  demoted_at             timestamptz,
  demoted_reason         text,
  demoted_by_sku         text,
  demoted_experiment_id  uuid REFERENCES public.brain_experiments(id) ON DELETE SET NULL,
  seasonal_expires_at    date,
  is_test                boolean NOT NULL DEFAULT false,
  created_at             timestamptz NOT NULL DEFAULT now(),
  updated_at             timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT brain_family_patterns_lever_check
    CHECK (lever IN ('title', 'description', 'photo', 'category', 'specifics')),
  CONSTRAINT brain_family_patterns_strength_check
    CHECK (strength IN ('target_keep', 'observational')),
  CONSTRAINT brain_family_patterns_status_check
    CHECK (status IN ('active', 'demoted')),
  CONSTRAINT brain_family_patterns_teach_reason_check
    CHECK (
      (strength = 'target_keep' AND taught_closed_reason = 'target_keep')
      OR (strength = 'observational' AND taught_closed_reason IS NULL)
    ),
  CONSTRAINT brain_family_patterns_frozen_no_keep_check
    CHECK (strength <> 'target_keep' OR teacher_sku NOT IN ('KK-0067', 'KK-0069', 'KK-0067-0069B')),
  CONSTRAINT brain_family_patterns_photo_prior_check
    CHECK (
      (lever = 'photo' AND photo_prior_kind IS NOT NULL AND photo_prior_kind IN ('main_image_swap', 'unused_real_append'))
      OR (lever <> 'photo' AND photo_prior_kind IS NULL)
    ),
  CONSTRAINT brain_family_patterns_demoted_reason_check
    CHECK (demoted_reason IS NULL OR demoted_reason IN ('family_watch_harm', 'sibling_revert')),
  CONSTRAINT brain_family_patterns_demoted_state_check
    CHECK (status <> 'demoted' OR (demoted_at IS NOT NULL AND demoted_reason IS NOT NULL)),
  CONSTRAINT brain_family_patterns_keep_count_check CHECK (keep_count >= 0),
  CONSTRAINT brain_family_patterns_family_lever_pattern_key UNIQUE (family_key, lever, pattern_key)
);

CREATE INDEX IF NOT EXISTS brain_family_patterns_family_lever_idx
  ON public.brain_family_patterns (family_key, lever, status);

COMMENT ON TABLE public.brain_family_patterns IS
  'KK Brain plan 64: family pattern memory. Taught by a plan 67 target_keep (no impression floor) or a weak observational prior. Family-watch harm or sibling revert demotes. Levers title/description/photo/category/specifics only.';

-- ----------------------------------------------------------------
-- 3. Family refusals
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.brain_family_refusals (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  family_key              text NOT NULL,
  lever                   text NOT NULL,
  pattern_key             text NOT NULL,
  pattern                 jsonb NOT NULL DEFAULT '{}'::jsonb,
  refused_by_sku          text NOT NULL,
  refused_experiment_id   uuid REFERENCES public.brain_experiments(id) ON DELETE SET NULL,
  refusal_reason          text NOT NULL DEFAULT 'revert',
  active                  boolean NOT NULL DEFAULT true,
  lifted_at               timestamptz,
  lifted_reason           text,
  is_test                 boolean NOT NULL DEFAULT false,
  created_at              timestamptz NOT NULL DEFAULT now(),
  updated_at              timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT brain_family_refusals_lever_check
    CHECK (lever IN ('title', 'description', 'photo', 'category', 'specifics')),
  CONSTRAINT brain_family_refusals_reason_check
    CHECK (refusal_reason IN ('revert', 'family_watch_harm')),
  CONSTRAINT brain_family_refusals_lifted_check
    CHECK (active OR lifted_at IS NOT NULL)
);

CREATE UNIQUE INDEX IF NOT EXISTS brain_family_refusals_active_key
  ON public.brain_family_refusals (family_key, lever, pattern_key)
  WHERE active;

COMMENT ON TABLE public.brain_family_refusals IS
  'KK Brain plan 64: family refusals. A real revert on a family pattern refuses it for sibling listings in that family and lever. Thin or neutral closes never refuse.';

-- ----------------------------------------------------------------
-- 4. Family transfers (adapted sibling writes under a family watch)
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.brain_family_transfers (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pattern_id            uuid REFERENCES public.brain_family_patterns(id) ON DELETE SET NULL,
  family_key            text NOT NULL,
  lever                 text NOT NULL,
  pattern_key           text NOT NULL,
  teacher_sku           text,
  receiver_sku          text NOT NULL,
  prior_strength        text NOT NULL DEFAULT 'target_keep',
  experiment_id         uuid REFERENCES public.brain_experiments(id) ON DELETE SET NULL,
  before_text           text,
  after_text            text,
  status                text NOT NULL DEFAULT 'active',
  harm                  boolean NOT NULL DEFAULT false,
  harm_reason           text,
  is_test               boolean NOT NULL DEFAULT false,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT brain_family_transfers_lever_check
    CHECK (lever IN ('title', 'description', 'photo', 'category', 'specifics')),
  CONSTRAINT brain_family_transfers_prior_check
    CHECK (prior_strength IN ('target_keep', 'observational')),
  CONSTRAINT brain_family_transfers_status_check
    CHECK (status IN ('active', 'kept', 'reverted', 'cancelled')),
  CONSTRAINT brain_family_transfers_not_self_check
    CHECK (teacher_sku IS NULL OR teacher_sku <> receiver_sku),
  CONSTRAINT brain_family_transfers_receiver_not_frozen_check
    CHECK (receiver_sku NOT IN ('KK-0067', 'KK-0069', 'KK-0067-0069B')),
  CONSTRAINT brain_family_transfers_no_exact_copy_check
    CHECK (before_text IS NULL OR after_text IS NULL OR before_text <> after_text)
);

CREATE INDEX IF NOT EXISTS brain_family_transfers_family_lever_idx
  ON public.brain_family_transfers (family_key, lever, status);

CREATE INDEX IF NOT EXISTS brain_family_transfers_receiver_idx
  ON public.brain_family_transfers (receiver_sku, lever, status);

COMMENT ON TABLE public.brain_family_transfers IS
  'KK Brain plan 64: adapted family transfer on a sibling under a family watch. Probe freeze is enforced by later phases from active rows. Frozen coins never receive.';

-- ----------------------------------------------------------------
-- RLS: admin SELECT, service_role ALL, anon revoked
-- ----------------------------------------------------------------
ALTER TABLE public.brain_family_members   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.brain_family_patterns  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.brain_family_refusals  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.brain_family_transfers ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.brain_family_members   FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.brain_family_patterns  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.brain_family_refusals  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.brain_family_transfers FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS brain_family_members_admin_select ON public.brain_family_members;
CREATE POLICY brain_family_members_admin_select ON public.brain_family_members
  FOR SELECT TO authenticated USING (COALESCE(public.is_admin(), false));
DROP POLICY IF EXISTS brain_family_members_service_role_all ON public.brain_family_members;
CREATE POLICY brain_family_members_service_role_all ON public.brain_family_members
  FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS brain_family_patterns_admin_select ON public.brain_family_patterns;
CREATE POLICY brain_family_patterns_admin_select ON public.brain_family_patterns
  FOR SELECT TO authenticated USING (COALESCE(public.is_admin(), false));
DROP POLICY IF EXISTS brain_family_patterns_service_role_all ON public.brain_family_patterns;
CREATE POLICY brain_family_patterns_service_role_all ON public.brain_family_patterns
  FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS brain_family_refusals_admin_select ON public.brain_family_refusals;
CREATE POLICY brain_family_refusals_admin_select ON public.brain_family_refusals
  FOR SELECT TO authenticated USING (COALESCE(public.is_admin(), false));
DROP POLICY IF EXISTS brain_family_refusals_service_role_all ON public.brain_family_refusals;
CREATE POLICY brain_family_refusals_service_role_all ON public.brain_family_refusals
  FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS brain_family_transfers_admin_select ON public.brain_family_transfers;
CREATE POLICY brain_family_transfers_admin_select ON public.brain_family_transfers
  FOR SELECT TO authenticated USING (COALESCE(public.is_admin(), false));
DROP POLICY IF EXISTS brain_family_transfers_service_role_all ON public.brain_family_transfers;
CREATE POLICY brain_family_transfers_service_role_all ON public.brain_family_transfers
  FOR ALL TO service_role USING (true) WITH CHECK (true);

GRANT SELECT ON TABLE public.brain_family_members   TO authenticated;
GRANT SELECT ON TABLE public.brain_family_patterns  TO authenticated;
GRANT SELECT ON TABLE public.brain_family_refusals  TO authenticated;
GRANT SELECT ON TABLE public.brain_family_transfers TO authenticated;
GRANT ALL ON TABLE public.brain_family_members   TO service_role;
GRANT ALL ON TABLE public.brain_family_patterns  TO service_role;
GRANT ALL ON TABLE public.brain_family_refusals  TO service_role;
GRANT ALL ON TABLE public.brain_family_transfers TO service_role;

-- ----------------------------------------------------------------
-- Seed: family map (live products 2026-12-20, ebay_status = active).
-- Existing rows are left as they are (ON CONFLICT DO NOTHING).
-- ----------------------------------------------------------------
INSERT INTO public.brain_family_members
  (sku, family_key, is_pack, is_variation_group, role, near_duplicate_of, note)
VALUES
  ('KK-0016',  'beanie', false, true,  'eligible', NULL, NULL),
  ('KK-0017',  'beanie', false, true,  'eligible', NULL, 'near-duplicate pair with KK-1012'),
  ('KK-0022',  'beanie', false, true,  'eligible', NULL, NULL),
  ('KK-0035',  'beanie', false, false, 'eligible', NULL, 'site_stock 0 at 2026-12-20'),
  ('KK-1012',  'beanie', false, true,  'eligible', 'KK-0017', 'near-duplicate of KK-0017; hold until owner marks canonical'),
  ('KK-1013',  'beanie', false, false, 'eligible', NULL, NULL),
  ('KK-0001',  'earflap_beanie', false, true, 'eligible', NULL, 'site_stock 0 at 2026-12-20'),
  ('KK-0070',  'balaclava', false, true, 'eligible', NULL, NULL),
  ('KK-0016B', 'beanie_pack', true, true,  'eligible', NULL, 'site_stock 0 at 2026-12-20'),
  ('KK-0017B', 'beanie_pack', true, false, 'eligible', NULL, 'site_stock 0 at 2026-12-20'),
  ('KK_0064',  'charm_keychain', false, false, 'eligible', NULL, NULL),
  ('KK_0066',  'charm_keychain', false, false, 'eligible', NULL, NULL),
  ('KK-0008',  'charm_keychain', false, false, 'eligible', NULL, NULL),
  ('KK-0013',  'charm_keychain', false, false, 'eligible', NULL, NULL),
  ('KK-0023',  'charm_keychain', false, true,  'eligible', NULL, NULL),
  ('KK-0045',  'charm_keychain', false, true,  'eligible', NULL, NULL),
  ('KK-0051',  'charm_keychain', false, true,  'eligible', NULL, NULL),
  ('KK-0059',  'charm_keychain', false, true,  'eligible', NULL, NULL),
  ('KK-0071',  'charm_keychain', false, false, 'eligible', NULL, NULL),
  ('KK-0072',  'charm_keychain', false, true,  'eligible', NULL, NULL),
  ('KK-1052',  'charm_keychain', false, false, 'eligible', NULL, NULL),
  ('KK-0059B', 'charm_pack', true, true, 'eligible', NULL, 'site_stock 0 at 2026-12-20'),
  ('KK-0041',  'wristlet_keychain', false, true, 'eligible', NULL, NULL),
  ('KK-0042',  'wristlet_keychain', false, true, 'eligible', NULL, NULL),
  ('KK-0043',  'wristlet_keychain', false, true, 'eligible', NULL, NULL),
  ('KK-1053',  'wristlet_keychain', false, false, 'eligible', NULL, NULL),
  ('KK-0073',  'carabiner_keychain', false, false, 'eligible', NULL, NULL),
  ('KK-0067',  'coin', false, false, 'teach_only', NULL, 'frozen coin: teaches observational priors only, never receives a write'),
  ('KK-0069',  'coin', false, false, 'teach_only', NULL, 'frozen coin: teaches observational priors only, never receives a write'),
  ('KK-0067-0069B', 'coin_pack', true, false, 'teach_only', NULL, 'frozen Lucky Set: teaches observational priors only, never receives a write'),
  ('KK-0067B', 'coin_pack', true, false, 'excluded', NULL, 'new since phase 1 (listed 2026-12-17); site_stock 0; not named in the frozen list; held out pending owner call'),
  ('KK-0002',  'bag', false, true,  'eligible', NULL, NULL),
  ('KK-0006',  'bag', false, true,  'eligible', NULL, NULL),
  ('KK-0020',  'bag', false, false, 'eligible', NULL, NULL),
  ('KK-0010',  'bracelet', false, true, 'eligible', NULL, NULL),
  ('KK-0014',  'bracelet', false, true, 'eligible', NULL, NULL),
  ('KK-0015',  'necklace', false, false, 'eligible', NULL, NULL),
  ('KK-0039',  'necklace', false, false, 'eligible', NULL, NULL),
  ('KK-0029',  'belt', false, false, 'eligible', NULL, NULL),
  ('KK-0031',  'belt', false, false, 'eligible', NULL, NULL),
  ('KK-0032',  'pin', false, false, 'eligible', NULL, NULL),
  ('KK-0009',  'plush', false, false, 'eligible', NULL, NULL),
  ('KK-0046',  'plush', false, false, 'eligible', NULL, NULL),
  ('KK-0018',  'hardware', false, true,  'eligible', NULL, NULL),
  ('KK-0019',  'hardware', false, false, 'eligible', NULL, NULL),
  ('KK-0028',  'hardware', false, false, 'eligible', 'KK-0099', 'near-duplicate pair with KK-0099; hold until owner marks canonical'),
  ('KK-0099',  'hardware', false, false, 'eligible', 'KK-0028', 'near-duplicate pair with KK-0028; hold until owner marks canonical'),
  ('KK-0012',  'fidget', false, true, 'eligible', NULL, 'site_stock 0 at 2026-12-20')
ON CONFLICT (sku) DO NOTHING;

COMMIT;
