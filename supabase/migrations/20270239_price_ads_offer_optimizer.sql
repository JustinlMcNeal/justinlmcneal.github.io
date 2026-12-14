-- ================================================================
-- KK Brain price, ads, and Best Offer optimizer (brain/54-price-ads-offer-optimizer phase 2)
--
-- NOT APPLIED. Apply only in gated phase 6 (auto-approved t179u) via
--   node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270239_price_ads_offer_optimizer.sql
-- Never supabase db push. Selftest after apply:
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-price-ads-offer-optimizer-selftest.sql --expect-error brain_price_ads_offer_optimizer_selftest_passed
-- Check (SELECT-only): scripts/supabase/brain-price-ads-offer-optimizer-check.sql
-- Rollback:           scripts/supabase/brain-price-ads-offer-optimizer-rollback.sql
--
-- What this adds (README "Locked decisions"):
--   1. public.brain_price_offer_champions  one row per (product, lever):
--      the value that won (keep) or rested (inconclusive), fingerprint,
--      settled profit per unit, next_challenge_at (14-day rest).
--      lever ebay_price | ebay_ads | ebay_best_offer | site_price;
--      channel ebay | site (site_price is the only site lever).
--   2. public.brain_price_offer_trials  one row per draft / write / restore:
--      kind forward | restore (restores do not count toward the 14-day lever
--      churn limit), role initial | challenger | restore, status drafted |
--      refused | written | readback_failed | live | kept | reverted | lost |
--      inconclusive | restored | skipped | failed. before/after value jsonb
--      plus typed price cents, ad rate and Best Offer cents, hard floor and
--      minimum margin cents. Constraints: written forward price at or above
--      floor + minimum margin; forward price move at most 10% (min 1 cent);
--      ad rate 0 (remove) or 2..10, never raised above 10 (an existing rate
--      above 10 may only be lowered); Best Offer auto-accept below list and
--      at/above floor, auto-decline at/above floor and below auto-accept.
--      One non-test forward write per product, lever and fingerprint
--      (idempotency; refused, skipped, failed and drafted rows excluded).
--      dedupe_key unique. No buyer names.
--   3. public.brain_price_offer_config  one row (id = 1): ad-exposure
--      baseline (sum of ad rates over advertised active listings, recorded
--      in phase 6), +10% headroom, max ad rate 10, and the protected coin
--      campaign and promotion ids (never changed).
--   All three: RLS on, admin SELECT (authenticated + is_admin()), service
--   role ALL, anon and PUBLIC revoked, authenticated read-only.
--   4. brain_settings seeds (kept if set; no other flag or cap changes):
--      act_type_enabled.ebay_price_optimize_auto      = false
--      act_type_enabled.ebay_ads_optimize_auto        = false
--      act_type_enabled.ebay_best_offer_optimize_auto = false
--      act_type_enabled.site_price_optimize_auto      = false
--      act_type_enabled.amazon_price_optimize_auto    = false
--      daily_caps.ebay_price_optimize_auto      = 3
--      daily_caps.ebay_ads_optimize_auto        = 2
--      daily_caps.ebay_best_offer_optimize_auto = 2
--      daily_caps.site_price_optimize_auto      = 2
--      daily_caps.price_offer_optimize_nightly  = 3   (all levers per night)
--      Missing flag fails closed in code.
--
-- No Edge function. No listing or price write. No cron.
-- Re-apply safe: IF NOT EXISTS / DROP POLICY IF EXISTS; seeds keep existing values.
-- ================================================================

-- ---------------------------------------------------------------
-- 1. Champions
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.brain_price_offer_champions (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id             uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  sku                    text NOT NULL,
  channel                text NOT NULL,
  lever                  text NOT NULL,
  ebay_item_id           text NULL,
  ebay_offer_id          text NULL,
  champion_value         jsonb NOT NULL,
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
  CONSTRAINT brain_price_offer_champions_lever_check
    CHECK (lever IN ('ebay_price', 'ebay_ads', 'ebay_best_offer', 'site_price')),
  CONSTRAINT brain_price_offer_champions_channel_check
    CHECK ((channel = 'site' AND lever = 'site_price') OR (channel = 'ebay' AND lever <> 'site_price')),
  CONSTRAINT brain_price_offer_champions_outcome_check
    CHECK (outcome IN ('keep', 'inconclusive')),
  CONSTRAINT brain_price_offer_champions_fp_check
    CHECK (btrim(champion_fingerprint) <> ''),
  CONSTRAINT brain_price_offer_champions_lost_check
    CHECK (challenges_lost >= 0),
  CONSTRAINT brain_price_offer_champions_product_lever_key UNIQUE (product_id, lever)
);

COMMENT ON TABLE public.brain_price_offer_champions IS
  'Plan 54: current champion eBay price, ad rate, Best Offer terms or site price per product (keep = won on settled profit per unit; inconclusive = kept live value and rested). next_challenge_at = 14-day rest. Admin read, service role write.';

CREATE INDEX IF NOT EXISTS brain_price_offer_champions_challenge_idx
  ON public.brain_price_offer_champions (next_challenge_at);

CREATE INDEX IF NOT EXISTS brain_price_offer_champions_sku_idx
  ON public.brain_price_offer_champions (sku);

DROP TRIGGER IF EXISTS trg_brain_price_offer_champions_updated_at ON public.brain_price_offer_champions;
CREATE TRIGGER trg_brain_price_offer_champions_updated_at
  BEFORE UPDATE ON public.brain_price_offer_champions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.brain_price_offer_champions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS brain_price_offer_champions_admin_select ON public.brain_price_offer_champions;
CREATE POLICY brain_price_offer_champions_admin_select ON public.brain_price_offer_champions
  FOR SELECT TO authenticated USING (COALESCE(public.is_admin(), false));

DROP POLICY IF EXISTS brain_price_offer_champions_service_all ON public.brain_price_offer_champions;
CREATE POLICY brain_price_offer_champions_service_all ON public.brain_price_offer_champions
  FOR ALL TO service_role USING (true) WITH CHECK (true);

REVOKE ALL ON TABLE public.brain_price_offer_champions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.brain_price_offer_champions TO authenticated;
GRANT ALL ON TABLE public.brain_price_offer_champions TO service_role;

-- ---------------------------------------------------------------
-- 2. Trials (drafts, writes, restores)
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.brain_price_offer_trials (
  id                           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id                   uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  sku                          text NOT NULL,
  channel                      text NOT NULL,
  lever                        text NOT NULL,
  ebay_item_id                 text NULL,
  ebay_offer_id                text NULL,
  kind                         text NOT NULL DEFAULT 'forward',
  role                         text NOT NULL DEFAULT 'initial',
  status                       text NOT NULL DEFAULT 'drafted',
  is_test                      boolean NOT NULL DEFAULT false,
  before_value                 jsonb NULL,
  after_value                  jsonb NULL,
  before_fingerprint           text NULL,
  after_fingerprint            text NULL,
  price_before_cents           integer NULL,
  price_after_cents            integer NULL,
  ad_rate_before_pct           numeric(5,2) NULL,
  ad_rate_after_pct            numeric(5,2) NULL,
  bo_enabled_after             boolean NULL,
  bo_auto_accept_cents         integer NULL,
  bo_auto_decline_cents        integer NULL,
  floor_cents                  integer NULL,
  min_margin_cents             integer NULL,
  refusal_reason               text NULL,
  skip_reason                  text NULL,
  brief                        jsonb NOT NULL DEFAULT '{}'::jsonb,
  validation                   jsonb NOT NULL DEFAULT '{}'::jsonb,
  act_log_id                   uuid NULL REFERENCES public.brain_act_log(id) ON DELETE SET NULL,
  experiment_id                uuid NULL REFERENCES public.brain_experiments(id) ON DELETE SET NULL,
  restore_of_trial_id          uuid NULL REFERENCES public.brain_price_offer_trials(id) ON DELETE SET NULL,
  champion_id                  uuid NULL REFERENCES public.brain_price_offer_champions(id) ON DELETE SET NULL,
  profit_per_unit_before       numeric(12,4) NULL,
  profit_per_unit_after        numeric(12,4) NULL,
  champion_profit_per_unit     numeric(12,4) NULL,
  experiment_outcome           text NULL,
  attempt_count                integer NOT NULL DEFAULT 0,
  dedupe_key                   text NOT NULL,
  eastern_date                 date NOT NULL DEFAULT ((now() AT TIME ZONE 'America/New_York')::date),
  written_at                   timestamptz NULL,
  read_back_at                 timestamptz NULL,
  decided_at                   timestamptz NULL,
  restored_at                  timestamptz NULL,
  last_error                   text NULL,
  created_at                   timestamptz NOT NULL DEFAULT now(),
  updated_at                   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT brain_price_offer_trials_lever_check
    CHECK (lever IN ('ebay_price', 'ebay_ads', 'ebay_best_offer', 'site_price')),
  CONSTRAINT brain_price_offer_trials_channel_check
    CHECK ((channel = 'site' AND lever = 'site_price') OR (channel = 'ebay' AND lever <> 'site_price')),
  CONSTRAINT brain_price_offer_trials_kind_check
    CHECK (kind IN ('forward', 'restore')),
  CONSTRAINT brain_price_offer_trials_role_check
    CHECK (role IN ('initial', 'challenger', 'restore')),
  CONSTRAINT brain_price_offer_trials_status_check
    CHECK (status IN ('drafted', 'refused', 'written', 'readback_failed', 'live', 'kept',
                      'reverted', 'lost', 'inconclusive', 'restored', 'skipped', 'failed')),
  CONSTRAINT brain_price_offer_trials_experiment_outcome_check
    CHECK (experiment_outcome IS NULL OR experiment_outcome IN ('keep', 'revert', 'inconclusive', 'early_harm', 'cancelled')),
  CONSTRAINT brain_price_offer_trials_refused_reason_check
    CHECK (status <> 'refused' OR NULLIF(btrim(COALESCE(refusal_reason, '')), '') IS NOT NULL),
  CONSTRAINT brain_price_offer_trials_written_check
    CHECK (status IN ('drafted', 'refused', 'skipped', 'failed') OR written_at IS NOT NULL),
  CONSTRAINT brain_price_offer_trials_attempt_check
    CHECK (attempt_count >= 0),
  CONSTRAINT brain_price_offer_trials_price_positive_check
    CHECK ((price_before_cents IS NULL OR price_before_cents > 0)
       AND (price_after_cents IS NULL OR price_after_cents > 0)),
  -- Hard floor: a written forward price clears floor + minimum margin (never at a loss).
  CONSTRAINT brain_price_offer_trials_price_floor_check
    CHECK (kind <> 'forward'
        OR lever NOT IN ('ebay_price', 'site_price')
        OR status IN ('drafted', 'refused', 'skipped', 'failed')
        OR (price_after_cents IS NOT NULL AND floor_cents IS NOT NULL AND min_margin_cents IS NOT NULL
            AND min_margin_cents >= 100
            AND price_after_cents - floor_cents >= min_margin_cents)),
  -- Move cap: a forward price change is at most 10% of the current price (at least 1 cent allowed).
  CONSTRAINT brain_price_offer_trials_price_move_check
    CHECK (kind <> 'forward' OR price_before_cents IS NULL OR price_after_cents IS NULL
        OR abs(price_after_cents - price_before_cents) <= GREATEST(1, floor(price_before_cents * 0.10))),
  -- Ad rate: 0 removes the ad (never a 0 bid), otherwise 2..10; a rate above 10 is only ever lowered.
  CONSTRAINT brain_price_offer_trials_ad_rate_check
    CHECK (ad_rate_after_pct IS NULL
        OR (ad_rate_after_pct >= 0 AND ad_rate_after_pct <= 100
            AND (ad_rate_after_pct = 0 OR ad_rate_after_pct >= 2))),
  CONSTRAINT brain_price_offer_trials_ad_raise_check
    CHECK (kind <> 'forward' OR ad_rate_after_pct IS NULL
        OR ad_rate_after_pct <= 10
        OR (ad_rate_before_pct IS NOT NULL AND ad_rate_after_pct < ad_rate_before_pct)),
  CONSTRAINT brain_price_offer_trials_ad_step_check
    CHECK (kind <> 'forward' OR ad_rate_after_pct IS NULL OR ad_rate_before_pct IS NULL
        OR ad_rate_after_pct <= ad_rate_before_pct + 2),
  -- Best Offer: auto-accept at/above floor and below list; auto-decline at/above floor and below auto-accept.
  CONSTRAINT brain_price_offer_trials_best_offer_check
    CHECK (kind <> 'forward'
        OR lever <> 'ebay_best_offer'
        OR status IN ('drafted', 'refused', 'skipped', 'failed')
        OR COALESCE(bo_enabled_after, true) = false
        OR (floor_cents IS NOT NULL
            AND (bo_auto_accept_cents IS NULL
                 OR (bo_auto_accept_cents >= floor_cents
                     AND (price_before_cents IS NULL OR bo_auto_accept_cents < price_before_cents)))
            AND (bo_auto_decline_cents IS NULL
                 OR (bo_auto_decline_cents >= floor_cents
                     AND (bo_auto_accept_cents IS NULL OR bo_auto_decline_cents < bo_auto_accept_cents))))),
  CONSTRAINT brain_price_offer_trials_dedupe_key_key UNIQUE (dedupe_key)
);

COMMENT ON TABLE public.brain_price_offer_trials IS
  'Plan 54: one row per eBay price / ad rate / Best Offer or site price draft, auto write or restore. kind forward counts toward the 14-day per-lever churn limit; restore does not. Lost/reverted fingerprints are never retried. One non-test forward write per product, lever and fingerprint. eBay rows never carry a site price write and vice versa. No buyer names. Admin read, service role write.';

-- Idempotency: the same product, lever and fingerprint is written forward at most once (smoke tests excluded).
CREATE UNIQUE INDEX IF NOT EXISTS brain_price_offer_trials_forward_fp_uidx
  ON public.brain_price_offer_trials (product_id, lever, after_fingerprint)
  WHERE kind = 'forward' AND NOT is_test AND after_fingerprint IS NOT NULL
    AND status NOT IN ('drafted', 'refused', 'skipped', 'failed');

-- Churn limit (forward writes per lever in the last 14 days).
CREATE INDEX IF NOT EXISTS brain_price_offer_trials_churn_idx
  ON public.brain_price_offer_trials (product_id, lever, written_at DESC)
  WHERE kind = 'forward' AND written_at IS NOT NULL;

-- Lost / reverted value refusal.
CREATE INDEX IF NOT EXISTS brain_price_offer_trials_lost_fp_idx
  ON public.brain_price_offer_trials (product_id, lever, after_fingerprint)
  WHERE status IN ('reverted', 'lost');

CREATE INDEX IF NOT EXISTS brain_price_offer_trials_experiment_idx
  ON public.brain_price_offer_trials (experiment_id)
  WHERE experiment_id IS NOT NULL;

-- Nightly and per-lever daily caps.
CREATE INDEX IF NOT EXISTS brain_price_offer_trials_day_idx
  ON public.brain_price_offer_trials (eastern_date, lever, status);

CREATE INDEX IF NOT EXISTS brain_price_offer_trials_sku_idx
  ON public.brain_price_offer_trials (sku, created_at DESC);

DROP TRIGGER IF EXISTS trg_brain_price_offer_trials_updated_at ON public.brain_price_offer_trials;
CREATE TRIGGER trg_brain_price_offer_trials_updated_at
  BEFORE UPDATE ON public.brain_price_offer_trials
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.brain_price_offer_trials ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS brain_price_offer_trials_admin_select ON public.brain_price_offer_trials;
CREATE POLICY brain_price_offer_trials_admin_select ON public.brain_price_offer_trials
  FOR SELECT TO authenticated USING (COALESCE(public.is_admin(), false));

DROP POLICY IF EXISTS brain_price_offer_trials_service_all ON public.brain_price_offer_trials;
CREATE POLICY brain_price_offer_trials_service_all ON public.brain_price_offer_trials
  FOR ALL TO service_role USING (true) WITH CHECK (true);

REVOKE ALL ON TABLE public.brain_price_offer_trials FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.brain_price_offer_trials TO authenticated;
GRANT ALL ON TABLE public.brain_price_offer_trials TO service_role;

-- Champion -> trial link (added after trials exists).
DO $fk$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                  WHERE conname = 'brain_price_offer_champions_source_trial_fkey') THEN
    ALTER TABLE public.brain_price_offer_champions
      ADD CONSTRAINT brain_price_offer_champions_source_trial_fkey
      FOREIGN KEY (source_trial_id) REFERENCES public.brain_price_offer_trials(id) ON DELETE SET NULL;
  END IF;
END
$fk$;

-- ---------------------------------------------------------------
-- 3. Config (one row)
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.brain_price_offer_config (
  id                          smallint PRIMARY KEY DEFAULT 1,
  ad_exposure_baseline_pct    numeric(8,2) NULL,
  ad_exposure_listings        integer NULL,
  ad_exposure_headroom_pct    numeric(5,2) NOT NULL DEFAULT 10,
  baseline_recorded_at        timestamptz NULL,
  max_ad_rate_pct             numeric(5,2) NOT NULL DEFAULT 10,
  max_ad_raise_points         numeric(5,2) NOT NULL DEFAULT 2,
  protected_campaign_ids      text[] NOT NULL DEFAULT ARRAY['4743005716017', '4742943564017', '4813202156017']::text[],
  protected_promotion_ids     text[] NOT NULL DEFAULT ARRAY['1616568917307', '1616568972607']::text[],
  note                        text NULL,
  created_at                  timestamptz NOT NULL DEFAULT now(),
  updated_at                  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT brain_price_offer_config_one_row_check CHECK (id = 1),
  CONSTRAINT brain_price_offer_config_baseline_check
    CHECK (ad_exposure_baseline_pct IS NULL OR ad_exposure_baseline_pct >= 0),
  CONSTRAINT brain_price_offer_config_headroom_check
    CHECK (ad_exposure_headroom_pct >= 0 AND ad_exposure_headroom_pct <= 10),
  CONSTRAINT brain_price_offer_config_max_rate_check
    CHECK (max_ad_rate_pct > 0 AND max_ad_rate_pct <= 10),
  CONSTRAINT brain_price_offer_config_raise_check
    CHECK (max_ad_raise_points > 0 AND max_ad_raise_points <= 2)
);

COMMENT ON TABLE public.brain_price_offer_config IS
  'Plan 54: one row. Ad-exposure baseline (sum of ad rates over advertised active eBay listings, recorded at go-live in phase 6); the total may not rise above baseline * (1 + headroom/100). Max ad rate 10, raises +2 points at most. Protected coin campaigns and promotions are never changed. Admin read, service role write.';

DROP TRIGGER IF EXISTS trg_brain_price_offer_config_updated_at ON public.brain_price_offer_config;
CREATE TRIGGER trg_brain_price_offer_config_updated_at
  BEFORE UPDATE ON public.brain_price_offer_config
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.brain_price_offer_config ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS brain_price_offer_config_admin_select ON public.brain_price_offer_config;
CREATE POLICY brain_price_offer_config_admin_select ON public.brain_price_offer_config
  FOR SELECT TO authenticated USING (COALESCE(public.is_admin(), false));

DROP POLICY IF EXISTS brain_price_offer_config_service_all ON public.brain_price_offer_config;
CREATE POLICY brain_price_offer_config_service_all ON public.brain_price_offer_config
  FOR ALL TO service_role USING (true) WITH CHECK (true);

REVOKE ALL ON TABLE public.brain_price_offer_config FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.brain_price_offer_config TO authenticated;
GRANT ALL ON TABLE public.brain_price_offer_config TO service_role;

INSERT INTO public.brain_price_offer_config (id) VALUES (1)
ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------
-- 4. Seeds (kept if already set; other flags and caps untouched)
-- ---------------------------------------------------------------
UPDATE public.brain_settings
   SET act_type_enabled = jsonb_build_object(
         'ebay_price_optimize_auto', false,
         'ebay_ads_optimize_auto', false,
         'ebay_best_offer_optimize_auto', false,
         'site_price_optimize_auto', false,
         'amazon_price_optimize_auto', false
       ) || COALESCE(act_type_enabled, '{}'::jsonb),
       updated_at = now()
 WHERE id = 1
   AND NOT (COALESCE(act_type_enabled, '{}'::jsonb) ?& ARRAY['ebay_price_optimize_auto', 'ebay_ads_optimize_auto',
            'ebay_best_offer_optimize_auto', 'site_price_optimize_auto', 'amazon_price_optimize_auto']);

UPDATE public.brain_settings
   SET daily_caps = jsonb_build_object(
         'ebay_price_optimize_auto', 3,
         'ebay_ads_optimize_auto', 2,
         'ebay_best_offer_optimize_auto', 2,
         'site_price_optimize_auto', 2,
         'price_offer_optimize_nightly', 3
       ) || COALESCE(daily_caps, '{}'::jsonb),
       updated_at = now()
 WHERE id = 1
   AND NOT (COALESCE(daily_caps, '{}'::jsonb) ?& ARRAY['ebay_price_optimize_auto', 'ebay_ads_optimize_auto',
            'ebay_best_offer_optimize_auto', 'site_price_optimize_auto', 'price_offer_optimize_nightly']);
