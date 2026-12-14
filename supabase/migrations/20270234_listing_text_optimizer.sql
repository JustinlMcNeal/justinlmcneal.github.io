-- ================================================================
-- KK Brain title and listing text optimizer (brain/49-listing-text-optimizer phase 2)
--
-- NOT APPLIED. Apply only in gated phase 6 (auto-approved t179u) via
--   node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270234_listing_text_optimizer.sql
-- Never supabase db push. Selftest after apply:
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-listing-text-optimizer-selftest.sql --expect-error brain_listing_text_optimizer_selftest_passed
-- Check (SELECT-only): scripts/supabase/brain-listing-text-optimizer-check.sql
-- Rollback:           scripts/supabase/brain-listing-text-optimizer-rollback.sql
--
-- What this adds (README "Locked decisions"):
--   1. public.brain_listing_text_champions  one row per (product, field):
--      the text that won (keep) or rested (inconclusive), its fingerprint,
--      settled profit per unit, and next_challenge_at (14-day rest).
--      field ebay_title | ebay_description.
--   2. public.brain_listing_text_trials  one row per draft / write / restore:
--      kind forward | restore (restores do not count toward the 14-day churn
--      limit), role initial | challenger, status drafted | refused | written |
--      readback_failed | live | kept | reverted | lost | inconclusive |
--      restored | skipped | failed; before/after text and fingerprints,
--      experiment and act log links, validation and brief jsonb (no buyer
--      names), profit per unit. A forward write of the same product, field
--      and fingerprint can exist only once (idempotency; refused, skipped
--      and failed drafts excluded). dedupe_key unique.
--   Both: RLS on, admin SELECT (authenticated + is_admin()), service role
--   ALL, anon and PUBLIC revoked, authenticated read-only.
--   3. brain_settings seeds (kept if set; no other flag or cap changes):
--      act_type_enabled.ebay_listing_text_auto = false
--      daily_caps.ebay_listing_text_auto       = 3
--
-- No Edge function. No listing write. No cron.
-- Re-apply safe: IF NOT EXISTS / DROP POLICY IF EXISTS; seeds keep existing values.
-- ================================================================

-- ---------------------------------------------------------------
-- 1. Champions
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.brain_listing_text_champions (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id             uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  sku                    text NOT NULL,
  ebay_item_id           text NULL,
  field                  text NOT NULL,
  champion_text          text NOT NULL,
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
  CONSTRAINT brain_listing_text_champions_field_check
    CHECK (field IN ('ebay_title', 'ebay_description')),
  CONSTRAINT brain_listing_text_champions_outcome_check
    CHECK (outcome IN ('keep', 'inconclusive')),
  CONSTRAINT brain_listing_text_champions_title_len_check
    CHECK (field <> 'ebay_title' OR char_length(champion_text) <= 80),
  CONSTRAINT brain_listing_text_champions_text_check
    CHECK (btrim(champion_text) <> '' AND btrim(champion_fingerprint) <> ''),
  CONSTRAINT brain_listing_text_champions_lost_check
    CHECK (challenges_lost >= 0),
  CONSTRAINT brain_listing_text_champions_product_field_key UNIQUE (product_id, field)
);

COMMENT ON TABLE public.brain_listing_text_champions IS
  'Plan 49: current champion eBay title or description per product (keep = won on settled profit per unit; inconclusive = kept live text and rested). next_challenge_at = 14-day rest before one challenger. Admin read, service role write.';

CREATE INDEX IF NOT EXISTS brain_listing_text_champions_challenge_idx
  ON public.brain_listing_text_champions (next_challenge_at);

CREATE INDEX IF NOT EXISTS brain_listing_text_champions_sku_idx
  ON public.brain_listing_text_champions (sku);

DROP TRIGGER IF EXISTS trg_brain_listing_text_champions_updated_at ON public.brain_listing_text_champions;
CREATE TRIGGER trg_brain_listing_text_champions_updated_at
  BEFORE UPDATE ON public.brain_listing_text_champions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.brain_listing_text_champions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS brain_listing_text_champions_admin_select ON public.brain_listing_text_champions;
CREATE POLICY brain_listing_text_champions_admin_select ON public.brain_listing_text_champions
  FOR SELECT TO authenticated USING (COALESCE(public.is_admin(), false));

DROP POLICY IF EXISTS brain_listing_text_champions_service_all ON public.brain_listing_text_champions;
CREATE POLICY brain_listing_text_champions_service_all ON public.brain_listing_text_champions
  FOR ALL TO service_role USING (true) WITH CHECK (true);

REVOKE ALL ON TABLE public.brain_listing_text_champions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.brain_listing_text_champions TO authenticated;
GRANT ALL ON TABLE public.brain_listing_text_champions TO service_role;

-- ---------------------------------------------------------------
-- 2. Trials (drafts, writes, restores)
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.brain_listing_text_trials (
  id                         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id                 uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  sku                        text NOT NULL,
  ebay_item_id               text NULL,
  field                      text NOT NULL,
  kind                       text NOT NULL DEFAULT 'forward',
  role                       text NOT NULL DEFAULT 'initial',
  status                     text NOT NULL DEFAULT 'drafted',
  is_test                    boolean NOT NULL DEFAULT false,
  before_text                text NULL,
  after_text                 text NULL,
  before_fingerprint         text NULL,
  after_fingerprint          text NULL,
  refusal_reason             text NULL,
  skip_reason                text NULL,
  model                      text NULL,
  brief                      jsonb NOT NULL DEFAULT '{}'::jsonb,
  validation                 jsonb NOT NULL DEFAULT '{}'::jsonb,
  act_log_id                 uuid NULL REFERENCES public.brain_act_log(id) ON DELETE SET NULL,
  experiment_id              uuid NULL REFERENCES public.brain_experiments(id) ON DELETE SET NULL,
  restore_of_trial_id        uuid NULL REFERENCES public.brain_listing_text_trials(id) ON DELETE SET NULL,
  champion_id                uuid NULL REFERENCES public.brain_listing_text_champions(id) ON DELETE SET NULL,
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
  CONSTRAINT brain_listing_text_trials_field_check
    CHECK (field IN ('ebay_title', 'ebay_description')),
  CONSTRAINT brain_listing_text_trials_kind_check
    CHECK (kind IN ('forward', 'restore')),
  CONSTRAINT brain_listing_text_trials_role_check
    CHECK (role IN ('initial', 'challenger', 'restore')),
  CONSTRAINT brain_listing_text_trials_status_check
    CHECK (status IN ('drafted', 'refused', 'written', 'readback_failed', 'live', 'kept',
                      'reverted', 'lost', 'inconclusive', 'restored', 'skipped', 'failed')),
  CONSTRAINT brain_listing_text_trials_experiment_outcome_check
    CHECK (experiment_outcome IS NULL OR experiment_outcome IN ('keep', 'revert', 'inconclusive', 'early_harm', 'cancelled')),
  CONSTRAINT brain_listing_text_trials_title_len_check
    CHECK (field <> 'ebay_title' OR after_text IS NULL OR char_length(after_text) <= 80),
  CONSTRAINT brain_listing_text_trials_refused_reason_check
    CHECK (status <> 'refused' OR NULLIF(btrim(COALESCE(refusal_reason, '')), '') IS NOT NULL),
  CONSTRAINT brain_listing_text_trials_written_check
    CHECK (status IN ('drafted', 'refused', 'skipped', 'failed') OR written_at IS NOT NULL),
  CONSTRAINT brain_listing_text_trials_attempt_check
    CHECK (attempt_count >= 0),
  CONSTRAINT brain_listing_text_trials_dedupe_key_key UNIQUE (dedupe_key)
);

COMMENT ON TABLE public.brain_listing_text_trials IS
  'Plan 49: one row per eBay title/description draft, auto write or restore. kind forward counts toward the 14-day churn limit; restore does not. Lost/reverted fingerprints are never retried. One forward write per product, field and fingerprint. No buyer names. Admin read, service role write.';

-- Idempotency: the same product, field and fingerprint is written forward at most once.
CREATE UNIQUE INDEX IF NOT EXISTS brain_listing_text_trials_forward_fp_uidx
  ON public.brain_listing_text_trials (product_id, field, after_fingerprint)
  WHERE kind = 'forward' AND after_fingerprint IS NOT NULL
    AND status NOT IN ('drafted', 'refused', 'skipped', 'failed');

-- Churn limit (forward writes in the last 14 days).
CREATE INDEX IF NOT EXISTS brain_listing_text_trials_churn_idx
  ON public.brain_listing_text_trials (product_id, written_at DESC)
  WHERE kind = 'forward' AND written_at IS NOT NULL;

-- Lost / reverted fingerprint refusal.
CREATE INDEX IF NOT EXISTS brain_listing_text_trials_lost_fp_idx
  ON public.brain_listing_text_trials (product_id, field, after_fingerprint)
  WHERE status IN ('reverted', 'lost');

CREATE INDEX IF NOT EXISTS brain_listing_text_trials_experiment_idx
  ON public.brain_listing_text_trials (experiment_id)
  WHERE experiment_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS brain_listing_text_trials_day_idx
  ON public.brain_listing_text_trials (eastern_date, status);

CREATE INDEX IF NOT EXISTS brain_listing_text_trials_sku_idx
  ON public.brain_listing_text_trials (sku, created_at DESC);

DROP TRIGGER IF EXISTS trg_brain_listing_text_trials_updated_at ON public.brain_listing_text_trials;
CREATE TRIGGER trg_brain_listing_text_trials_updated_at
  BEFORE UPDATE ON public.brain_listing_text_trials
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.brain_listing_text_trials ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS brain_listing_text_trials_admin_select ON public.brain_listing_text_trials;
CREATE POLICY brain_listing_text_trials_admin_select ON public.brain_listing_text_trials
  FOR SELECT TO authenticated USING (COALESCE(public.is_admin(), false));

DROP POLICY IF EXISTS brain_listing_text_trials_service_all ON public.brain_listing_text_trials;
CREATE POLICY brain_listing_text_trials_service_all ON public.brain_listing_text_trials
  FOR ALL TO service_role USING (true) WITH CHECK (true);

REVOKE ALL ON TABLE public.brain_listing_text_trials FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.brain_listing_text_trials TO authenticated;
GRANT ALL ON TABLE public.brain_listing_text_trials TO service_role;

-- Champion -> trial link (added after trials exists).
DO $fk$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                  WHERE conname = 'brain_listing_text_champions_source_trial_fkey') THEN
    ALTER TABLE public.brain_listing_text_champions
      ADD CONSTRAINT brain_listing_text_champions_source_trial_fkey
      FOREIGN KEY (source_trial_id) REFERENCES public.brain_listing_text_trials(id) ON DELETE SET NULL;
  END IF;
END
$fk$;

-- ---------------------------------------------------------------
-- 3. Seeds (kept if already set; other flags and caps untouched)
-- ---------------------------------------------------------------
UPDATE public.brain_settings
   SET act_type_enabled = COALESCE(act_type_enabled, '{}'::jsonb) || jsonb_build_object('ebay_listing_text_auto', false),
       updated_at = now()
 WHERE id = 1
   AND NOT (COALESCE(act_type_enabled, '{}'::jsonb) ? 'ebay_listing_text_auto');

UPDATE public.brain_settings
   SET daily_caps = COALESCE(daily_caps, '{}'::jsonb) || jsonb_build_object('ebay_listing_text_auto', 3),
       updated_at = now()
 WHERE id = 1
   AND NOT (COALESCE(daily_caps, '{}'::jsonb) ? 'ebay_listing_text_auto');
