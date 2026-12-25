-- ================================================================
-- KK Brain listing photo optimizer (brain/51-listing-photo-optimizer phase 2)
--
-- NOT APPLIED. Apply only in gated phase 5 (auto-approved t183u) via
--   node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270236_listing_photo_optimizer.sql
-- Never supabase db push. Selftest after apply:
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-listing-photo-optimizer-selftest.sql --expect-error brain_listing_photo_optimizer_selftest_passed
-- Check (SELECT-only): scripts/supabase/brain-listing-photo-optimizer-check.sql
-- Rollback:           scripts/supabase/brain-listing-photo-optimizer-rollback.sql
--
-- What this adds (README "Locked decisions"):
--   1. public.brain_listing_photo_champions  one row per (product, channel):
--      the photo set (URLs) that won (keep) or rested (inconclusive), its
--      fingerprint, settled profit per unit, next_challenge_at.
--   2. public.brain_listing_photo_trials  one row per candidate / apply /
--      site copy / restore. Real photos only: every forward candidate past
--      drafting records source_url (a real photo of the item), a non-empty
--      edit_list of allowed ops (reorder, crop, brighten, resize,
--      jpeg_encode), provenance = real_item_photo and output_format = jpeg.
--      Frozen adult coins KK-0025, KK-0034, KK-0034B, KK-0054 are refused by CHECK.
--      Same product, channel and forward fingerprint applied at most once.
--   Both: RLS on, admin SELECT (authenticated + is_admin()), service role
--   ALL, anon and PUBLIC revoked, authenticated read-only.
--   3. brain_settings seeds (kept if set; nothing else changed):
--      act_type_enabled.image_optimize_ebay       = false (armed in phase 5)
--      act_type_enabled.image_optimize_site       = false
--      act_type_enabled.image_optimize_amazon     = false
--      act_type_enabled.image_sync_site_from_ebay = true
--      daily_caps.image_auto                      = 3
--
-- No Edge function. No image or listing write. No cron. No generator.
-- Re-apply safe: IF NOT EXISTS / DROP POLICY IF EXISTS; seeds keep existing values.
-- ================================================================

-- ---------------------------------------------------------------
-- 1. Champions
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.brain_listing_photo_champions (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id             uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  sku                    text NOT NULL,
  ebay_item_id           text NULL,
  channel                text NOT NULL DEFAULT 'ebay',
  champion_urls          text[] NOT NULL,
  champion_fingerprint   text NOT NULL,
  outcome                text NOT NULL DEFAULT 'keep',
  profit_per_unit        numeric(12,4) NULL,
  units                  integer NULL,
  source_trial_id        uuid NULL,
  source_experiment_id   uuid NULL REFERENCES public.brain_experiments(id) ON DELETE SET NULL,
  crowned_at             timestamptz NOT NULL DEFAULT now(),
  next_challenge_at      timestamptz NOT NULL DEFAULT (now() + interval '14 days'),
  last_challenge_at      timestamptz NULL,
  challenges_lost        integer NOT NULL DEFAULT 0,
  created_at             timestamptz NOT NULL DEFAULT now(),
  updated_at             timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT brain_listing_photo_champions_channel_check
    CHECK (channel IN ('ebay', 'site')),
  CONSTRAINT brain_listing_photo_champions_outcome_check
    CHECK (outcome IN ('keep', 'inconclusive')),
  CONSTRAINT brain_listing_photo_champions_urls_check
    CHECK (cardinality(champion_urls) >= 1 AND btrim(champion_fingerprint) <> ''),
  CONSTRAINT brain_listing_photo_champions_coin_check
    CHECK (upper(btrim(sku)) NOT IN ('KK-0025', 'KK-0034', 'KK-0034B', 'KK-0054')),
  CONSTRAINT brain_listing_photo_champions_lost_check
    CHECK (challenges_lost >= 0),
  CONSTRAINT brain_listing_photo_champions_product_channel_key UNIQUE (product_id, channel)
);

COMMENT ON TABLE public.brain_listing_photo_champions IS
  'Plan 51: current champion photo set per product and channel (keep = won on settled profit per unit; inconclusive = kept live set and rested). Real item photos only. Frozen coins refused. Admin read, service role write.';

CREATE INDEX IF NOT EXISTS brain_listing_photo_champions_challenge_idx
  ON public.brain_listing_photo_champions (next_challenge_at);

CREATE INDEX IF NOT EXISTS brain_listing_photo_champions_sku_idx
  ON public.brain_listing_photo_champions (sku);

DROP TRIGGER IF EXISTS trg_brain_listing_photo_champions_updated_at ON public.brain_listing_photo_champions;
CREATE TRIGGER trg_brain_listing_photo_champions_updated_at
  BEFORE UPDATE ON public.brain_listing_photo_champions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.brain_listing_photo_champions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS brain_listing_photo_champions_admin_select ON public.brain_listing_photo_champions;
CREATE POLICY brain_listing_photo_champions_admin_select ON public.brain_listing_photo_champions
  FOR SELECT TO authenticated USING (COALESCE(public.is_admin(), false));

DROP POLICY IF EXISTS brain_listing_photo_champions_service_all ON public.brain_listing_photo_champions;
CREATE POLICY brain_listing_photo_champions_service_all ON public.brain_listing_photo_champions
  FOR ALL TO service_role USING (true) WITH CHECK (true);

REVOKE ALL ON TABLE public.brain_listing_photo_champions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.brain_listing_photo_champions TO authenticated;
GRANT ALL ON TABLE public.brain_listing_photo_champions TO service_role;

-- ---------------------------------------------------------------
-- 2. Trials (candidates, applies, site copies, restores)
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.brain_listing_photo_trials (
  id                         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id                 uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  sku                        text NOT NULL,
  ebay_item_id               text NULL,
  channel                    text NOT NULL DEFAULT 'ebay',
  kind                       text NOT NULL DEFAULT 'forward',
  role                       text NOT NULL DEFAULT 'initial',
  edit_type                  text NULL,
  status                     text NOT NULL DEFAULT 'drafted',
  is_test                    boolean NOT NULL DEFAULT false,
  source_url                 text NULL,
  edit_list                  jsonb NOT NULL DEFAULT '[]'::jsonb,
  provenance                 text NOT NULL DEFAULT 'real_item_photo',
  output_format              text NULL,
  before_urls                text[] NULL,
  after_urls                 text[] NULL,
  before_fingerprint         text NULL,
  after_fingerprint          text NULL,
  refusal_reason             text NULL,
  skip_reason                text NULL,
  validation                 jsonb NOT NULL DEFAULT '{}'::jsonb,
  act_log_id                 uuid NULL REFERENCES public.brain_act_log(id) ON DELETE SET NULL,
  experiment_id              uuid NULL REFERENCES public.brain_experiments(id) ON DELETE SET NULL,
  restore_of_trial_id        uuid NULL REFERENCES public.brain_listing_photo_trials(id) ON DELETE SET NULL,
  champion_id                uuid NULL REFERENCES public.brain_listing_photo_champions(id) ON DELETE SET NULL,
  profit_per_unit_before     numeric(12,4) NULL,
  profit_per_unit_after      numeric(12,4) NULL,
  champion_profit_per_unit   numeric(12,4) NULL,
  experiment_outcome         text NULL,
  attempt_count              integer NOT NULL DEFAULT 0,
  dedupe_key                 text NOT NULL,
  eastern_date               date NOT NULL DEFAULT ((now() AT TIME ZONE 'America/New_York')::date),
  written_at                 timestamptz NULL,
  read_back_at               timestamptz NULL,
  decided_at                 timestamptz NULL,
  restored_at                timestamptz NULL,
  last_error                 text NULL,
  created_at                 timestamptz NOT NULL DEFAULT now(),
  updated_at                 timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT brain_listing_photo_trials_channel_check
    CHECK (channel IN ('ebay', 'site')),
  CONSTRAINT brain_listing_photo_trials_kind_check
    CHECK (kind IN ('forward', 'site_copy', 'restore')),
  CONSTRAINT brain_listing_photo_trials_role_check
    CHECK (role IN ('initial', 'challenger', 'restore', 'copy')),
  CONSTRAINT brain_listing_photo_trials_edit_type_check
    CHECK (edit_type IS NULL OR edit_type IN ('reorder', 'crop', 'brighten')),
  CONSTRAINT brain_listing_photo_trials_status_check
    CHECK (status IN ('drafted', 'refused', 'written', 'readback_failed', 'live', 'kept',
                      'reverted', 'lost', 'inconclusive', 'restored', 'skipped', 'failed')),
  CONSTRAINT brain_listing_photo_trials_experiment_outcome_check
    CHECK (experiment_outcome IS NULL OR experiment_outcome IN ('keep', 'revert', 'inconclusive', 'early_harm', 'cancelled')),
  -- Real item photos only: no generated, inpainted or other provenance.
  CONSTRAINT brain_listing_photo_trials_provenance_check
    CHECK (provenance = 'real_item_photo'),
  CONSTRAINT brain_listing_photo_trials_format_check
    CHECK (output_format IS NULL OR output_format = 'jpeg'),
  CONSTRAINT brain_listing_photo_trials_edit_list_shape_check
    CHECK (jsonb_typeof(edit_list) = 'array'),
  -- Allowed ops only (every element must be an object whose op is allowed).
  CONSTRAINT brain_listing_photo_trials_edit_ops_check
    CHECK (NOT jsonb_path_exists(edit_list,
      '$[*] ? (!(@.op == "reorder" || @.op == "crop" || @.op == "brighten" || @.op == "resize" || @.op == "jpeg_encode"))')),
  -- A forward candidate past drafting needs an edit type, a real source photo, edits and JPEG output.
  CONSTRAINT brain_listing_photo_trials_forward_provenance_check
    CHECK (kind <> 'forward' OR status IN ('drafted', 'refused', 'skipped', 'failed')
           OR (edit_type IS NOT NULL
               AND NULLIF(btrim(COALESCE(source_url, '')), '') IS NOT NULL
               AND jsonb_array_length(edit_list) >= 1
               AND output_format = 'jpeg')),
  CONSTRAINT brain_listing_photo_trials_coin_check
    CHECK (upper(btrim(sku)) NOT IN ('KK-0025', 'KK-0034', 'KK-0034B', 'KK-0054')),
  CONSTRAINT brain_listing_photo_trials_refused_reason_check
    CHECK (status <> 'refused' OR NULLIF(btrim(COALESCE(refusal_reason, '')), '') IS NOT NULL),
  CONSTRAINT brain_listing_photo_trials_written_check
    CHECK (status IN ('drafted', 'refused', 'skipped', 'failed') OR written_at IS NOT NULL),
  CONSTRAINT brain_listing_photo_trials_attempt_check
    CHECK (attempt_count >= 0),
  CONSTRAINT brain_listing_photo_trials_dedupe_key_key UNIQUE (dedupe_key)
);

COMMENT ON TABLE public.brain_listing_photo_trials IS
  'Plan 51: one row per photo candidate, eBay apply, site copy or restore. Real item photos only (reorder, crop, brighten; JPEG). source_url + edit_list = provenance. Lost/reverted fingerprints are never retried. Frozen coins refused. Admin read, service role write.';

-- Idempotency: the same product, channel and fingerprint is applied forward at most once.
CREATE UNIQUE INDEX IF NOT EXISTS brain_listing_photo_trials_forward_fp_uidx
  ON public.brain_listing_photo_trials (product_id, channel, after_fingerprint)
  WHERE kind = 'forward' AND after_fingerprint IS NOT NULL
    AND status NOT IN ('drafted', 'refused', 'skipped', 'failed');

-- Lost / reverted fingerprint refusal.
CREATE INDEX IF NOT EXISTS brain_listing_photo_trials_lost_fp_idx
  ON public.brain_listing_photo_trials (product_id, channel, after_fingerprint)
  WHERE status IN ('reverted', 'lost');

-- One change per listing per run / nightly cap.
CREATE INDEX IF NOT EXISTS brain_listing_photo_trials_day_idx
  ON public.brain_listing_photo_trials (eastern_date, status);

CREATE INDEX IF NOT EXISTS brain_listing_photo_trials_experiment_idx
  ON public.brain_listing_photo_trials (experiment_id)
  WHERE experiment_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS brain_listing_photo_trials_sku_idx
  ON public.brain_listing_photo_trials (sku, created_at DESC);

DROP TRIGGER IF EXISTS trg_brain_listing_photo_trials_updated_at ON public.brain_listing_photo_trials;
CREATE TRIGGER trg_brain_listing_photo_trials_updated_at
  BEFORE UPDATE ON public.brain_listing_photo_trials
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.brain_listing_photo_trials ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS brain_listing_photo_trials_admin_select ON public.brain_listing_photo_trials;
CREATE POLICY brain_listing_photo_trials_admin_select ON public.brain_listing_photo_trials
  FOR SELECT TO authenticated USING (COALESCE(public.is_admin(), false));

DROP POLICY IF EXISTS brain_listing_photo_trials_service_all ON public.brain_listing_photo_trials;
CREATE POLICY brain_listing_photo_trials_service_all ON public.brain_listing_photo_trials
  FOR ALL TO service_role USING (true) WITH CHECK (true);

REVOKE ALL ON TABLE public.brain_listing_photo_trials FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.brain_listing_photo_trials TO authenticated;
GRANT ALL ON TABLE public.brain_listing_photo_trials TO service_role;

-- Champion -> trial link (added after trials exists).
DO $fk$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                  WHERE conname = 'brain_listing_photo_champions_source_trial_fkey') THEN
    ALTER TABLE public.brain_listing_photo_champions
      ADD CONSTRAINT brain_listing_photo_champions_source_trial_fkey
      FOREIGN KEY (source_trial_id) REFERENCES public.brain_listing_photo_trials(id) ON DELETE SET NULL;
  END IF;
END
$fk$;

-- ---------------------------------------------------------------
-- 3. Seeds (kept if already set; other flags and caps untouched)
-- ---------------------------------------------------------------
UPDATE public.brain_settings
   SET act_type_enabled = jsonb_build_object(
         'image_optimize_ebay', false,
         'image_optimize_site', false,
         'image_optimize_amazon', false,
         'image_sync_site_from_ebay', true
       ) || COALESCE(act_type_enabled, '{}'::jsonb),
       updated_at = now()
 WHERE id = 1
   AND NOT (COALESCE(act_type_enabled, '{}'::jsonb) ?& ARRAY['image_optimize_ebay', 'image_optimize_site',
                                                            'image_optimize_amazon', 'image_sync_site_from_ebay']);

UPDATE public.brain_settings
   SET daily_caps = COALESCE(daily_caps, '{}'::jsonb) || jsonb_build_object('image_auto', 3),
       updated_at = now()
 WHERE id = 1
   AND NOT (COALESCE(daily_caps, '{}'::jsonb) ? 'image_auto');
