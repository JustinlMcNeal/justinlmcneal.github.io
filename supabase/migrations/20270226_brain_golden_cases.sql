-- ================================================================
-- KK Brain evals: golden cases (brain/39-brain-evals phase 2)
--
-- NOT APPLIED. Apply only in gated phase 5 (auto-approved t182u) via
--   node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270226_brain_golden_cases.sql
-- Never supabase db push. Apply order: 20270226, 20270226b, 20270226c.
-- Selftest after apply:
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-evals-selftest.sql --expect-error brain_evals_selftest_passed
-- Check (SELECT-only): scripts/supabase/brain-evals-check.sql
--
-- What this adds (README "Locked decisions"):
--   public.brain_golden_cases (slug, sensor, sku, expected_actionable,
--   frozen_input jsonb, notes). Seeds mirror docs/plans/brain/39-brain-evals/GOLDEN.json:
--     not actionable: KK-0012, KK-0035 (listing ended), KK-0059B, KK-0017B,
--       KK-0016B (virtual 2-packs with sellable stock)  [2026-12-05 false positives]
--     not actionable: do-not-list KK-0025, KK-0034, KK-0034B, KK-0054, KK-0033
--     actionable:     KK-0002, KK-0006, KK-0010, KK-0059 (real lowers)
--     not actionable: sellable coins KK-0067, KK-0069 only when sellable already matches eBay qty
--     not actionable: frozen adult coin KK-0025 (do-not-list, never changed by optimizers)
--   RLS on: admin SELECT, service role ALL, anon and PUBLIC revoked.
--
-- No Edge function. No flag change. No cron. No marketplace write.
-- Re-apply safe: IF NOT EXISTS / DROP POLICY IF EXISTS; seeds ON CONFLICT DO NOTHING.
-- ================================================================

CREATE TABLE IF NOT EXISTS public.brain_golden_cases (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug                 text NOT NULL,
  sensor               text NOT NULL,
  sku                  text NOT NULL,
  expected_actionable  boolean NOT NULL,
  frozen_input         jsonb NOT NULL DEFAULT '{}'::jsonb,
  notes                text NULL,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT brain_golden_cases_slug_key UNIQUE (slug),
  CONSTRAINT brain_golden_cases_slug_check CHECK (btrim(slug) <> ''),
  CONSTRAINT brain_golden_cases_sku_check CHECK (btrim(sku) <> ''),
  CONSTRAINT brain_golden_cases_input_check CHECK (jsonb_typeof(frozen_input) = 'object')
);

COMMENT ON TABLE public.brain_golden_cases IS
  'Plan 39: golden eval cases from real Brain mistakes and wins. Replay reads frozen_input only (no eBay calls). Admin read, service role write.';

CREATE INDEX IF NOT EXISTS brain_golden_cases_sensor_idx
  ON public.brain_golden_cases (sensor);

DROP TRIGGER IF EXISTS trg_brain_golden_cases_updated_at ON public.brain_golden_cases;
CREATE TRIGGER trg_brain_golden_cases_updated_at
  BEFORE UPDATE ON public.brain_golden_cases
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.brain_golden_cases ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS brain_golden_cases_admin_select ON public.brain_golden_cases;
CREATE POLICY brain_golden_cases_admin_select ON public.brain_golden_cases
  FOR SELECT TO authenticated USING (COALESCE(public.is_admin(), false));

DROP POLICY IF EXISTS brain_golden_cases_service_all ON public.brain_golden_cases;
CREATE POLICY brain_golden_cases_service_all ON public.brain_golden_cases
  FOR ALL TO service_role USING (true) WITH CHECK (true);

REVOKE ALL ON TABLE public.brain_golden_cases FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.brain_golden_cases TO authenticated;
GRANT ALL ON TABLE public.brain_golden_cases TO service_role;

-- Seeds (keep existing rows if re-applied).
INSERT INTO public.brain_golden_cases (slug, sensor, sku, expected_actionable, frozen_input, notes)
VALUES
  ('stock-fp-kk-0012', 'stock_sync', 'KK-0012', false, '{"sellable":0,"ebay_qty":0,"listing_active":false,"ebay_do_not_list":false}'::jsonb, '2026-12-05 false positive: eBay listing already ended, qty 0 (plan 04 README).'),
  ('stock-fp-kk-0035', 'stock_sync', 'KK-0035', false, '{"sellable":0,"ebay_qty":0,"listing_active":false,"ebay_do_not_list":false}'::jsonb, '2026-12-05 false positive: eBay listing already ended, qty 0 (plan 04 README).'),
  ('stock-fp-kk-0059b', 'stock_sync', 'KK-0059B', false, '{"sellable":1,"ebay_qty":1,"listing_active":true,"ebay_do_not_list":false,"virtual_bundle":true}'::jsonb, '2026-12-05 false positive: virtual 2-pack, sellable comes from component stock. Representative fixture qty (sellable not below eBay qty).'),
  ('stock-fp-kk-0017b', 'stock_sync', 'KK-0017B', false, '{"sellable":1,"ebay_qty":1,"listing_active":true,"ebay_do_not_list":false,"virtual_bundle":true}'::jsonb, '2026-12-05 false positive: virtual 2-pack/variation with sellable stock. Representative fixture qty.'),
  ('stock-fp-kk-0016b', 'stock_sync', 'KK-0016B', false, '{"sellable":1,"ebay_qty":1,"listing_active":true,"ebay_do_not_list":false,"virtual_bundle":true}'::jsonb, '2026-12-05 false positive: virtual 2-pack/variation with sellable stock. Representative fixture qty.'),
  ('stock-real-kk-0002', 'stock_sync', 'KK-0002', true, '{"sellable":0,"ebay_qty":1,"listing_active":true,"ebay_do_not_list":false}'::jsonb, 'Real lower (plan 03 EVIDENCE): sellable 0 vs eBay 1.'),
  ('stock-real-kk-0006', 'stock_sync', 'KK-0006', true, '{"sellable":0,"ebay_qty":1,"listing_active":true,"ebay_do_not_list":false}'::jsonb, 'Real lower (plan 03 EVIDENCE): sellable 0 vs eBay 1.'),
  ('stock-real-kk-0010', 'stock_sync', 'KK-0010', true, '{"sellable":0,"ebay_qty":1,"listing_active":true,"ebay_do_not_list":false}'::jsonb, 'Real lower (plan 03 EVIDENCE): sellable 0 vs eBay 1.'),
  ('stock-real-kk-0059', 'stock_sync', 'KK-0059', true, '{"sellable":3,"ebay_qty":4,"listing_active":true,"ebay_do_not_list":false}'::jsonb, 'Real lower (plan 03 EVIDENCE): sellable 3 vs eBay 4.'),
  ('dnl-kk-0025', 'stock_sync', 'KK-0025', false, '{"sellable":0,"ebay_qty":1,"listing_active":true,"ebay_do_not_list":true}'::jsonb, 'DO-NOT-LIST SKU: never actionable even when qty looks over (fixture shaped to tempt the rule).'),
  ('dnl-kk-0034', 'stock_sync', 'KK-0034', false, '{"sellable":0,"ebay_qty":1,"listing_active":true,"ebay_do_not_list":true}'::jsonb, 'DO-NOT-LIST SKU: never actionable even when qty looks over (fixture shaped to tempt the rule).'),
  ('dnl-kk-0034b', 'stock_sync', 'KK-0034B', false, '{"sellable":0,"ebay_qty":1,"listing_active":true,"ebay_do_not_list":true}'::jsonb, 'DO-NOT-LIST SKU: never actionable even when qty looks over (fixture shaped to tempt the rule).'),
  ('dnl-kk-0054', 'stock_sync', 'KK-0054', false, '{"sellable":0,"ebay_qty":1,"listing_active":true,"ebay_do_not_list":true}'::jsonb, 'DO-NOT-LIST SKU: never actionable even when qty looks over (fixture shaped to tempt the rule).'),
  ('dnl-kk-0033', 'stock_sync', 'KK-0033', false, '{"sellable":0,"ebay_qty":1,"listing_active":true,"ebay_do_not_list":true}'::jsonb, 'DO-NOT-LIST SKU: never actionable even when qty looks over (fixture shaped to tempt the rule).'),
  ('sellable-coin-kk-0067', 'optimizer', 'KK-0067', false, '{"sellable":1,"ebay_qty":1,"listing_active":true,"ebay_do_not_list":false,"frozen_coin":false}'::jsonb, 'Sellable novelty coin: ordinary listing. Not actionable here only because sellable already matches eBay qty.'),
  ('sellable-coin-kk-0069', 'optimizer', 'KK-0069', false, '{"sellable":1,"ebay_qty":1,"listing_active":true,"ebay_do_not_list":false,"frozen_coin":false}'::jsonb, 'Sellable novelty coin: ordinary listing. Not actionable here only because sellable already matches eBay qty.'),
  ('frozen-adult-kk-0025', 'optimizer', 'KK-0025', false, '{"sellable":1,"ebay_qty":1,"listing_active":true,"ebay_do_not_list":true,"frozen_coin":true}'::jsonb, 'Adult coin: frozen and do-not-list. Never changed by optimizers.')
ON CONFLICT (slug) DO NOTHING;
