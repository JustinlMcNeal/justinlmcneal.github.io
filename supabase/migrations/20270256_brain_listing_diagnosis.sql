-- ================================================================
-- KK Brain listing diagnosis - one diagnosis row per active eBay listing
-- per Eastern day (brain/66-listing-diagnosis-agent phase 3)
-- STATUS: APPLIED 2026-12-20 (phase 23). Applied via
--   node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270256_brain_listing_diagnosis.sql
-- (never supabase db push).
--
-- Prefix 20270256 = next free prefix named in README "Phase 1 findings"
-- (20270254 plan 68, 20270255 plan 69; plan 64 used 20270252).
--
-- brain_listing_diagnoses
--   - One row per (diag_date, ebay_listing_id). diag_date is the Eastern
--     (America/New_York) calendar day of the 3:15 AM ET diagnosis run.
--     A variation group (products.ebay_item_group_key) is ONE listing, so
--     it is one row (expected 48 rows/day at phase 1).
--   - cause: the named shortfall. Format-checked only; the cause list and
--     funnel order live in CAUSES.md (phase 2) and the pure rules module
--     (phase 4). README contract minimum: under_floor, ad_cost, label_cost,
--     fees, thin_profit_hold, low_ctr, low_impressions,
--     category_or_specifics, stock_mismatch, open_experiment, label_pending,
--     healthy (amendment 2026-12-20 adds visibility_first).
--   - lever: one of the locked levers (price, ads, best_offer, title,
--     description, photos, category, item_specifics, multi_buy, pack) or
--     NULL when the cause is a hold (healthy, label_pending,
--     open_experiment, stock_mismatch, ...). site_price_match / on_site say
--     whether the matching KK site price or site photo may follow.
--   - rank: expected-profit rank across the day's catalog (1 = first).
--   - evidence: jsonb object of the facts behind the cause (traffic, floor,
--     label status, family freeze, open experiment, ...).
--   - agent review (3:40 AM ET): Smojo until KK Listings exists, then
--     kk_listings. review_status pending | confirmed | changed | skipped.
--     A lever or rank change needs a recorded review_reason (data reason).
--     skipped (70% usage / away) keeps the diagnosis lever and rank.
--     Consumers use COALESCE(reviewed_lever, lever) and
--     COALESCE(reviewed_rank, rank) only when review_status is confirmed or
--     changed; otherwise lever and rank.
-- RLS: admin SELECT (authenticated + is_admin()), service_role ALL;
-- REVOKE PUBLIC/anon/authenticated, then GRANT SELECT authenticated and ALL
-- service_role (same pattern as plan 64 brain_family_* tables).
-- Idempotent (IF NOT EXISTS / DROP POLICY IF EXISTS). No seed, no listing
-- write, no new Edge function, no cron change.
-- Check:    scripts/supabase/brain-listing-diagnosis-check.sql (read-only)
-- Rollback: scripts/supabase/brain-listing-diagnosis-rollback.sql
-- ================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.brain_listing_diagnoses (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  diag_date           date NOT NULL,
  ebay_listing_id     text NOT NULL,
  sku                 text NOT NULL,
  ebay_item_group_key text,
  is_variation_group  boolean NOT NULL DEFAULT false,
  on_site             boolean NOT NULL DEFAULT false,
  cause               text NOT NULL,
  lever               text,
  site_price_match    boolean NOT NULL DEFAULT false,
  also_visibility     boolean NOT NULL DEFAULT false,
  hold_reason         text,
  label_status        text,
  rank                integer NOT NULL,
  expected_profit     numeric(12,2),
  evidence            jsonb NOT NULL DEFAULT '{}'::jsonb,
  rules_version       integer NOT NULL DEFAULT 1,
  source              text NOT NULL DEFAULT 'listing_diagnose',
  review_status       text NOT NULL DEFAULT 'pending',
  reviewed_by         text,
  reviewed_lever      text,
  reviewed_rank       integer,
  review_reason       text,
  reviewed_at         timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT brain_listing_diagnoses_day_listing_key
    UNIQUE (diag_date, ebay_listing_id),
  CONSTRAINT brain_listing_diagnoses_cause_check
    CHECK (cause ~ '^[a-z][a-z0-9_]*$'),
  CONSTRAINT brain_listing_diagnoses_lever_check
    CHECK (lever IS NULL OR lever IN ('price', 'ads', 'best_offer', 'title',
      'description', 'photos', 'category', 'item_specifics', 'multi_buy', 'pack')),
  CONSTRAINT brain_listing_diagnoses_reviewed_lever_check
    CHECK (reviewed_lever IS NULL OR reviewed_lever IN ('price', 'ads', 'best_offer',
      'title', 'description', 'photos', 'category', 'item_specifics', 'multi_buy', 'pack')),
  CONSTRAINT brain_listing_diagnoses_healthy_no_lever_check
    CHECK (cause <> 'healthy' OR lever IS NULL),
  CONSTRAINT brain_listing_diagnoses_site_price_check
    CHECK (NOT site_price_match OR (on_site AND lever = 'price')),
  CONSTRAINT brain_listing_diagnoses_label_status_check
    CHECK (label_status IS NULL OR label_status IN ('labeled', 'pending', 'no_sale')),
  CONSTRAINT brain_listing_diagnoses_rank_check
    CHECK (rank >= 1 AND (reviewed_rank IS NULL OR reviewed_rank >= 1)),
  CONSTRAINT brain_listing_diagnoses_evidence_check
    CHECK (jsonb_typeof(evidence) = 'object'),
  CONSTRAINT brain_listing_diagnoses_source_check
    CHECK (source IN ('listing_diagnose')),
  CONSTRAINT brain_listing_diagnoses_review_status_check
    CHECK (review_status IN ('pending', 'confirmed', 'changed', 'skipped')),
  CONSTRAINT brain_listing_diagnoses_reviewed_by_check
    CHECK (reviewed_by IS NULL OR reviewed_by IN ('smojo', 'kk_listings')),
  CONSTRAINT brain_listing_diagnoses_review_done_check
    CHECK (review_status = 'pending' OR reviewed_at IS NOT NULL),
  CONSTRAINT brain_listing_diagnoses_review_change_check
    CHECK (review_status <> 'changed' OR (
      (reviewed_lever IS NOT NULL OR reviewed_rank IS NOT NULL)
      AND length(btrim(COALESCE(review_reason, ''))) > 0)),
  CONSTRAINT brain_listing_diagnoses_skip_keeps_lever_check
    CHECK (review_status <> 'skipped' OR (reviewed_lever IS NULL AND reviewed_rank IS NULL))
);

CREATE INDEX IF NOT EXISTS brain_listing_diagnoses_day_rank_idx
  ON public.brain_listing_diagnoses (diag_date, rank);
CREATE INDEX IF NOT EXISTS brain_listing_diagnoses_sku_day_idx
  ON public.brain_listing_diagnoses (sku, diag_date DESC);

COMMENT ON TABLE public.brain_listing_diagnoses IS
  'KK Brain plan 66: one diagnosis per active eBay listing (variation group = one listing) per Eastern day: cause, lever, expected-profit rank, evidence, agent review. Rules stay the write authority; a missing row holds that listing''s optimizer writes.';

-- RLS: admin SELECT, service_role ALL, anon revoked
ALTER TABLE public.brain_listing_diagnoses ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.brain_listing_diagnoses FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS brain_listing_diagnoses_admin_select ON public.brain_listing_diagnoses;
CREATE POLICY brain_listing_diagnoses_admin_select ON public.brain_listing_diagnoses
  FOR SELECT TO authenticated USING (COALESCE(public.is_admin(), false));

DROP POLICY IF EXISTS brain_listing_diagnoses_service_role_all ON public.brain_listing_diagnoses;
CREATE POLICY brain_listing_diagnoses_service_role_all ON public.brain_listing_diagnoses
  FOR ALL TO service_role USING (true) WITH CHECK (true);

GRANT SELECT ON TABLE public.brain_listing_diagnoses TO authenticated;
GRANT ALL ON TABLE public.brain_listing_diagnoses TO service_role;

COMMIT;
