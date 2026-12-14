-- ================================================================
-- KK Brain seller-initiated offers (brain/42-seller-initiated-offers phase 2)
--
-- NOT APPLIED. Apply only in gated phase 5 (auto-approved t182u) via
--   node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270227_seller_initiated_offers.sql
-- Never supabase db push. Selftest after apply:
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-seller-offer-selftest.sql --expect-error brain_seller_offer_selftest_passed
-- Check (SELECT-only): scripts/supabase/brain-seller-offer-check.sql
--
-- What this adds (README "Locked decisions"):
--   1. public.brain_seller_offer_log  one row per planned / drafted / sent /
--      skipped / failed seller-initiated offer (eBay Negotiation API).
--      listing id, sku, discount pct (5 | 10 | 15), list, offer and floor
--      cents, status, offer id, idempotency key (listing id + Eastern date),
--      sent_at, expires_at, judged outcome and settled profit. A sent offer
--      must be at or above the hard floor. One live row per idempotency key.
--      No buyer names.
--      RLS on, admin SELECT (authenticated + is_admin()), service role ALL,
--      anon and PUBLIC revoked, authenticated read-only.
--   2. brain_settings seeds (kept if set; no other flag or cap changes):
--      act_type_enabled.ebay_seller_offer = false
--      act_type_enabled.seller_offer_auto = false
--      daily_caps.ebay_seller_offer       = 5   (code clamps to max 10)
--      Missing flag fails closed in code.
--
-- No Edge function. No eBay call. No cron (phase 3 writes it, phase 5 schedules it).
-- Re-apply safe: IF NOT EXISTS / DROP POLICY IF EXISTS; seeds keep existing values.
-- ================================================================

CREATE TABLE IF NOT EXISTS public.brain_seller_offer_log (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id          text NOT NULL,
  sku                 text NULL,
  product_id          uuid NULL REFERENCES public.products(id) ON DELETE SET NULL,
  mode                text NOT NULL DEFAULT 'auto',
  status              text NOT NULL DEFAULT 'planned',
  discount_pct        integer NULL,
  list_price_cents    integer NULL,
  offer_price_cents   integer NULL,
  floor_cents         integer NULL,
  skip_reasons        text[] NOT NULL DEFAULT '{}',
  idempotency_key     text NOT NULL,
  eastern_date        date NOT NULL DEFAULT ((now() AT TIME ZONE 'America/New_York')::date),
  offer_id            text NULL,
  attempts            integer NOT NULL DEFAULT 0,
  error               text NULL,
  decision_id         uuid NULL,
  sent_at             timestamptz NULL,
  expires_at          timestamptz NULL,
  judged_at           timestamptz NULL,
  outcome             text NULL,
  order_id            text NULL,
  sale_price_cents    integer NULL,
  profit_cents        integer NULL,
  is_test             boolean NOT NULL DEFAULT false,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT brain_seller_offer_log_mode_check
    CHECK (mode IN ('auto', 'confirm', 'smoke', 'test')),
  CONSTRAINT brain_seller_offer_log_status_check
    CHECK (status IN ('planned', 'drafted', 'sent', 'skipped', 'failed')),
  CONSTRAINT brain_seller_offer_log_discount_check
    CHECK (discount_pct IS NULL OR discount_pct IN (5, 10, 15)),
  CONSTRAINT brain_seller_offer_log_listing_check
    CHECK (btrim(listing_id) <> ''),
  CONSTRAINT brain_seller_offer_log_key_check
    CHECK (btrim(idempotency_key) <> ''),
  CONSTRAINT brain_seller_offer_log_sent_floor_check
    CHECK (status <> 'sent' OR (discount_pct IS NOT NULL AND offer_price_cents IS NOT NULL
           AND floor_cents IS NOT NULL AND offer_price_cents >= floor_cents AND sent_at IS NOT NULL)),
  CONSTRAINT brain_seller_offer_log_drafted_floor_check
    CHECK (status <> 'drafted' OR (discount_pct IS NOT NULL AND offer_price_cents IS NOT NULL
           AND floor_cents IS NOT NULL AND offer_price_cents >= floor_cents)),
  CONSTRAINT brain_seller_offer_log_outcome_check
    CHECK (outcome IS NULL OR (outcome IN ('converted', 'not_converted') AND status = 'sent' AND judged_at IS NOT NULL)),
  CONSTRAINT brain_seller_offer_log_attempts_check
    CHECK (attempts BETWEEN 0 AND 3)
);

COMMENT ON TABLE public.brain_seller_offer_log IS
  'Plan 42: seller-initiated eBay offers to interested buyers. One live row (drafted/sent) per listing per Eastern day; sent offers at or above plan 54 hard floor; outcome judged after 3 days with settled profit. No buyer names. Admin read, service role write.';

CREATE UNIQUE INDEX IF NOT EXISTS brain_seller_offer_log_live_key_uidx
  ON public.brain_seller_offer_log (idempotency_key)
  WHERE status IN ('drafted', 'sent') AND NOT is_test;

CREATE INDEX IF NOT EXISTS brain_seller_offer_log_listing_idx
  ON public.brain_seller_offer_log (listing_id, sent_at DESC);

CREATE INDEX IF NOT EXISTS brain_seller_offer_log_day_idx
  ON public.brain_seller_offer_log (eastern_date, status);

CREATE INDEX IF NOT EXISTS brain_seller_offer_log_judge_idx
  ON public.brain_seller_offer_log (sent_at)
  WHERE status = 'sent' AND judged_at IS NULL;

DROP TRIGGER IF EXISTS trg_brain_seller_offer_log_updated_at ON public.brain_seller_offer_log;
CREATE TRIGGER trg_brain_seller_offer_log_updated_at
  BEFORE UPDATE ON public.brain_seller_offer_log
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.brain_seller_offer_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS brain_seller_offer_log_admin_select ON public.brain_seller_offer_log;
CREATE POLICY brain_seller_offer_log_admin_select ON public.brain_seller_offer_log
  FOR SELECT TO authenticated USING (COALESCE(public.is_admin(), false));

DROP POLICY IF EXISTS brain_seller_offer_log_service_all ON public.brain_seller_offer_log;
CREATE POLICY brain_seller_offer_log_service_all ON public.brain_seller_offer_log
  FOR ALL TO service_role USING (true) WITH CHECK (true);

REVOKE ALL ON TABLE public.brain_seller_offer_log FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.brain_seller_offer_log TO authenticated;
GRANT ALL ON TABLE public.brain_seller_offer_log TO service_role;

-- ---------------------------------------------------------------
-- Seeds (kept if already set; other flags and caps untouched)
-- ---------------------------------------------------------------
UPDATE public.brain_settings
   SET act_type_enabled = jsonb_build_object(
         'ebay_seller_offer', false,
         'seller_offer_auto', false
       ) || COALESCE(act_type_enabled, '{}'::jsonb),
       updated_at = now()
 WHERE id = 1
   AND NOT (COALESCE(act_type_enabled, '{}'::jsonb) ?& ARRAY['ebay_seller_offer', 'seller_offer_auto']);

UPDATE public.brain_settings
   SET daily_caps = jsonb_build_object('ebay_seller_offer', 5) || COALESCE(daily_caps, '{}'::jsonb),
       updated_at = now()
 WHERE id = 1
   AND NOT (COALESCE(daily_caps, '{}'::jsonb) ? 'ebay_seller_offer');
