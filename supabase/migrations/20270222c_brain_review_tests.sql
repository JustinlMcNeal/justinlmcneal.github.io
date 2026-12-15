-- ================================================================
-- KK Brain review timing tests (brain/35-reviews-and-ugc phase 2)
--
-- NOT APPLIED. Apply only in gated phase 6 via
--   node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270222c_brain_review_tests.sql
-- Never supabase db push.
--
-- public.brain_review_tests: one row per review-request timing / coupon test
-- (for example delay_days 7 vs 10). Holds settings and aggregate results only.
-- No email, phone, name or order-level columns. Not linked to brain_experiments
-- (no insert there). RLS like the act log: admin SELECT (authenticated + is_admin()),
-- service role ALL, anon / PUBLIC revoked, authenticated read-only.
-- No seed row. Re-apply safe: IF NOT EXISTS / DROP POLICY IF EXISTS.
-- ================================================================

CREATE TABLE IF NOT EXISTS public.brain_review_tests (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  test_key         text NOT NULL,
  kind             text NOT NULL DEFAULT 'timing',
  status           text NOT NULL DEFAULT 'open',
  delay_days       integer NULL,
  mto_delay_days   integer NULL,
  coupon_percent   numeric(5,2) NULL,
  baseline         jsonb NOT NULL DEFAULT '{}'::jsonb,
  result           jsonb NOT NULL DEFAULT '{}'::jsonb,
  note             text NULL,
  started_at       timestamptz NOT NULL DEFAULT now(),
  ended_at         timestamptz NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT brain_review_tests_key_unique UNIQUE (test_key),
  CONSTRAINT brain_review_tests_kind_check CHECK (kind IN ('timing', 'coupon')),
  CONSTRAINT brain_review_tests_status_check CHECK (status IN ('open', 'closed', 'cancelled')),
  CONSTRAINT brain_review_tests_delay_check CHECK (delay_days IS NULL OR delay_days BETWEEN 0 AND 365),
  CONSTRAINT brain_review_tests_mto_delay_check CHECK (mto_delay_days IS NULL OR mto_delay_days BETWEEN 0 AND 365),
  CONSTRAINT brain_review_tests_coupon_check CHECK (coupon_percent IS NULL OR coupon_percent BETWEEN 0 AND 5),
  CONSTRAINT brain_review_tests_ended_check CHECK (status = 'open' OR ended_at IS NOT NULL)
);

CREATE UNIQUE INDEX IF NOT EXISTS brain_review_tests_one_open_per_kind
  ON public.brain_review_tests (kind) WHERE status = 'open';

COMMENT ON TABLE public.brain_review_tests IS
  'KK Brain plan 35: review request timing / coupon tests. Aggregates only, no PII. Coupon never above 5%.';

ALTER TABLE public.brain_review_tests ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS brain_review_tests_admin_select ON public.brain_review_tests;
CREATE POLICY brain_review_tests_admin_select ON public.brain_review_tests
  FOR SELECT TO authenticated USING (COALESCE(public.is_admin(), false));
DROP POLICY IF EXISTS brain_review_tests_service_all ON public.brain_review_tests;
CREATE POLICY brain_review_tests_service_all ON public.brain_review_tests
  FOR ALL TO service_role USING (true) WITH CHECK (true);
REVOKE ALL ON TABLE public.brain_review_tests FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.brain_review_tests TO authenticated;
GRANT ALL ON TABLE public.brain_review_tests TO service_role;
