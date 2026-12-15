-- ================================================================
-- KK Brain CTA / insert tests (brain/34-cta-ab-rotation phase 2)
--
-- NOT APPLIED. Apply only in gated phase 5 via
--   node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270221c_brain_cta_tests.sql
-- Never supabase db push.
--
-- public.brain_cta_tests: one row per shop-wide packing-insert / QR test. One lever per
-- test (offer / insert_copy / qr_placement). At most ONE open row (proposed or active)
-- shop-wide; a second open row is refused by a partial unique index. Control defaults
-- to today's direct15 (15%). Offer names are text only: this table never writes
-- promotions, labelPrint.js or print files. window_days default 28 lives only here
-- (CTA levers have no windowFor). Clock starts at started_at, set when Justin marks the
-- test active by hand. Outcome words reuse plan 45: keep / revert / inconclusive.
-- is_test rows are skipped by score / profit queries. Not linked to brain_experiments
-- (no insert there). label_type check on cta tables is untouched.
-- RLS like the act log: admin SELECT (authenticated + is_admin()), service role ALL,
-- anon / PUBLIC revoked, authenticated read-only.
-- No seed row. Re-apply safe: IF NOT EXISTS / DROP POLICY IF EXISTS.
-- ================================================================

CREATE TABLE IF NOT EXISTS public.brain_cta_tests (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  test_key         text NOT NULL,
  lever            text NOT NULL,
  status           text NOT NULL DEFAULT 'proposed',
  label_type       text NULL,
  control_label    text NOT NULL DEFAULT 'direct15',
  challenger_label text NULL,
  coupon_code      text NOT NULL DEFAULT 'direct15',
  window_days      integer NOT NULL DEFAULT 28,
  is_test          boolean NOT NULL DEFAULT false,
  decision_id      uuid NULL,
  baseline         jsonb NOT NULL DEFAULT '{}'::jsonb,
  result           jsonb NOT NULL DEFAULT '{}'::jsonb,
  outcome          text NULL,
  notes            text NULL,
  proposed_at      timestamptz NOT NULL DEFAULT now(),
  started_at       timestamptz NULL,
  ended_at         timestamptz NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT brain_cta_tests_key_unique UNIQUE (test_key),
  CONSTRAINT brain_cta_tests_lever_check CHECK (lever IN ('offer', 'insert_copy', 'qr_placement')),
  CONSTRAINT brain_cta_tests_status_check CHECK (status IN ('proposed', 'active', 'closed', 'cancelled')),
  CONSTRAINT brain_cta_tests_label_type_check CHECK (label_type IS NULL OR label_type IN ('review_cta', 'channel_cta')),
  CONSTRAINT brain_cta_tests_window_check CHECK (window_days BETWEEN 7 AND 120),
  CONSTRAINT brain_cta_tests_outcome_check CHECK (outcome IS NULL OR outcome IN ('keep', 'revert', 'inconclusive')),
  CONSTRAINT brain_cta_tests_outcome_closed_check CHECK (outcome IS NULL OR status = 'closed'),
  CONSTRAINT brain_cta_tests_active_started_check CHECK (status <> 'active' OR started_at IS NOT NULL),
  CONSTRAINT brain_cta_tests_ended_check CHECK (status IN ('proposed', 'active') OR ended_at IS NOT NULL),
  CONSTRAINT brain_cta_tests_code_check CHECK (btrim(coupon_code) <> '')
);

CREATE UNIQUE INDEX IF NOT EXISTS brain_cta_tests_one_open
  ON public.brain_cta_tests ((true)) WHERE status IN ('proposed', 'active');

CREATE INDEX IF NOT EXISTS brain_cta_tests_status_idx
  ON public.brain_cta_tests (status, proposed_at DESC);

COMMENT ON TABLE public.brain_cta_tests IS
  'KK Brain plan 34: shop-wide CTA / packing-insert tests. One lever, one open row. Names offers as text; never writes promotions or print files.';

ALTER TABLE public.brain_cta_tests ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS brain_cta_tests_admin_select ON public.brain_cta_tests;
CREATE POLICY brain_cta_tests_admin_select ON public.brain_cta_tests
  FOR SELECT TO authenticated USING (COALESCE(public.is_admin(), false));
DROP POLICY IF EXISTS brain_cta_tests_service_all ON public.brain_cta_tests;
CREATE POLICY brain_cta_tests_service_all ON public.brain_cta_tests
  FOR ALL TO service_role USING (true) WITH CHECK (true);
REVOKE ALL ON TABLE public.brain_cta_tests FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.brain_cta_tests TO authenticated;
GRANT ALL ON TABLE public.brain_cta_tests TO service_role;
