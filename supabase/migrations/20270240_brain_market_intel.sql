-- ================================================================
-- KK Brain market intel (brain/33-market-intel phase 2)
--
-- APPLIED 2026-12-14 (phase 5). Apply only in gated phase 5 (auto-approved t183u) via
--   node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270240_brain_market_intel.sql
-- Never supabase db push. Selftest after apply:
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-market-intel-selftest.sql --expect-error brain_market_intel_selftest_passed
-- Check (SELECT-only): scripts/supabase/brain-market-intel-check.sql
--
-- What this adds (README "Locked decisions", POLICY.md):
--   1. public.brain_market_imports  one row per ingest batch (paste or own
--      data pull). source limited to the POLICY.md allowlist; is_test;
--      voided_at / void_reason for comps_void.
--   2. public.brain_market_comps    one row per comp / demand observation,
--      linked to its import. Same source allowlist. Optional product_id/sku.
--      No buyer names stored.
--   RLS on both: admin SELECT, service role ALL, anon denied.
--   Views and gap proposals come in phase 3 (same migration or 20270240b).
--
-- Allowed sources: 'own_sales', 'own_analytics', 'ebay_api_own', 'seller_hub_export_paste', 'terapeak_export_paste'.
-- Forbidden: eBay/Seller Hub/Terapeak page scraping, competitor crawls, Apify.
-- Re-apply safe: IF NOT EXISTS; policies dropped and recreated.
-- ================================================================

-- ---------------------------------------------------------------
-- 1. Imports (batches)
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.brain_market_imports (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source       text NOT NULL,
  label        text NULL,
  row_count    integer NOT NULL DEFAULT 0,
  is_test      boolean NOT NULL DEFAULT false,
  imported_by  uuid NULL,
  note         text NULL,
  voided_at    timestamptz NULL,
  voided_by    uuid NULL,
  void_reason  text NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT brain_market_imports_source_check
    CHECK (source IN ('own_sales', 'own_analytics', 'ebay_api_own', 'seller_hub_export_paste', 'terapeak_export_paste')),
  CONSTRAINT brain_market_imports_row_count_check CHECK (row_count >= 0),
  CONSTRAINT brain_market_imports_void_reason_check
    CHECK (voided_at IS NULL OR NULLIF(btrim(COALESCE(void_reason, '')), '') IS NOT NULL)
);

COMMENT ON TABLE public.brain_market_imports IS
  'Plan 33: market intel ingest batches. Sources limited to POLICY.md allowlist (own data, official eBay API for our account, pasted Seller Hub/Terapeak exports). No scraping, no Apify. Admin read, service role write.';

CREATE INDEX IF NOT EXISTS brain_market_imports_created_idx
  ON public.brain_market_imports (created_at DESC);

-- ---------------------------------------------------------------
-- 2. Comps / demand rows
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.brain_market_comps (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  import_id       uuid NOT NULL REFERENCES public.brain_market_imports(id) ON DELETE CASCADE,
  source          text NOT NULL,
  product_id      uuid NULL REFERENCES public.products(id) ON DELETE SET NULL,
  sku             text NULL,
  title           text NULL,
  keywords        text[] NOT NULL DEFAULT '{}'::text[],
  price_cents     integer NULL,
  shipping_cents  integer NULL,
  currency        text NOT NULL DEFAULT 'USD',
  sold_qty        integer NULL,
  listed_qty      integer NULL,
  views           integer NULL,
  observed_on     date NOT NULL DEFAULT (now() AT TIME ZONE 'America/New_York')::date,
  is_test         boolean NOT NULL DEFAULT false,
  voided_at       timestamptz NULL,
  raw             jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT brain_market_comps_source_check
    CHECK (source IN ('own_sales', 'own_analytics', 'ebay_api_own', 'seller_hub_export_paste', 'terapeak_export_paste')),
  CONSTRAINT brain_market_comps_cents_check
    CHECK ((price_cents IS NULL OR price_cents >= 0) AND (shipping_cents IS NULL OR shipping_cents >= 0)),
  CONSTRAINT brain_market_comps_qty_check
    CHECK ((sold_qty IS NULL OR sold_qty >= 0) AND (listed_qty IS NULL OR listed_qty >= 0)
           AND (views IS NULL OR views >= 0)),
  CONSTRAINT brain_market_comps_currency_check CHECK (currency ~ '^[A-Z]{3}$')
);

COMMENT ON TABLE public.brain_market_comps IS
  'Plan 33: market comps and demand rows from allowed sources only (see brain_market_imports). No buyer names. Voided rows (voided_at) and is_test rows are excluded from views. Admin read, service role write.';

CREATE INDEX IF NOT EXISTS brain_market_comps_import_idx  ON public.brain_market_comps (import_id);
CREATE INDEX IF NOT EXISTS brain_market_comps_product_idx ON public.brain_market_comps (product_id, observed_on DESC);
CREATE INDEX IF NOT EXISTS brain_market_comps_sku_idx     ON public.brain_market_comps (sku);

-- ---------------------------------------------------------------
-- 3. RLS + grants: admin SELECT, service role ALL, anon denied
-- ---------------------------------------------------------------
ALTER TABLE public.brain_market_imports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.brain_market_comps   ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS brain_market_imports_admin_select ON public.brain_market_imports;
CREATE POLICY brain_market_imports_admin_select ON public.brain_market_imports
  FOR SELECT TO authenticated USING (COALESCE(public.is_admin(), false));
DROP POLICY IF EXISTS brain_market_imports_service_all ON public.brain_market_imports;
CREATE POLICY brain_market_imports_service_all ON public.brain_market_imports
  FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS brain_market_comps_admin_select ON public.brain_market_comps;
CREATE POLICY brain_market_comps_admin_select ON public.brain_market_comps
  FOR SELECT TO authenticated USING (COALESCE(public.is_admin(), false));
DROP POLICY IF EXISTS brain_market_comps_service_all ON public.brain_market_comps;
CREATE POLICY brain_market_comps_service_all ON public.brain_market_comps
  FOR ALL TO service_role USING (true) WITH CHECK (true);

REVOKE ALL ON TABLE public.brain_market_imports FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.brain_market_comps   FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.brain_market_imports TO authenticated;
GRANT SELECT ON TABLE public.brain_market_comps   TO authenticated;
GRANT ALL ON TABLE public.brain_market_imports TO service_role;
GRANT ALL ON TABLE public.brain_market_comps   TO service_role;
