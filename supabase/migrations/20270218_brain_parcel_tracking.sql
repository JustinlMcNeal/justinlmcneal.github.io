-- ================================================================
-- KK Brain parcel automation: tracking + receive checklist tables
-- (brain/31-parcel-automation phase 2)
--
-- NOT APPLIED. Apply only in gated phase 5 (auto-approved t182u) via
--   node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270218_brain_parcel_tracking.sql
--   node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270218b_brain_parcel_views.sql
-- Never supabase db push. Selftest after apply:
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-parcel-automation-selftest.sql --expect-error brain_parcel_automation_selftest_passed
-- Check (SELECT-only): scripts/supabase/brain-parcel-automation-check.sql
--
-- What this adds (README "Locked decisions"):
--   1. public.brain_parcel_tracking  manual inbound tracking, one row per
--      parcel_imports.id: tracking number, shipper, shipped_at, arrived_at,
--      status label_created | in_transit | delivered | exception | unknown.
--      Written only by brain-ebay-pulse mode parcel_tracking_save (service role).
--   2. public.brain_parcel_receipts  phone receive checklist: counts by
--      parcel_import_items.id, damage note, actual weight, charged grams
--      (COALESCE(actual_charged_weight_grams, xls_charged_weight_grams)),
--      weight delta. Append only, one per import per Eastern day (dedupe_key).
--      Written only by mode parcel_receipt_save. Never changes stock.
--   Both: RLS on, admin SELECT (authenticated + is_admin()), service role
--   ALL, anon and PUBLIC revoked, authenticated read-only.
--
-- No Edge function. No stock, channel quantity or supplier order write. No cron.
-- Re-apply safe: IF NOT EXISTS / DROP POLICY IF EXISTS.
-- ================================================================

-- ---------------------------------------------------------------
-- 1. Tracking
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.brain_parcel_tracking (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parcel_import_id  uuid NOT NULL REFERENCES public.parcel_imports(id) ON DELETE CASCADE,
  tracking_number   text NULL,
  shipper           text NOT NULL DEFAULT 'unknown',
  shipped_at        timestamptz NULL,
  arrived_at        timestamptz NULL,
  status            text NOT NULL DEFAULT 'unknown',
  note              text NULL,
  updated_by        uuid NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT brain_parcel_tracking_import_key UNIQUE (parcel_import_id),
  CONSTRAINT brain_parcel_tracking_status_check
    CHECK (status IN ('label_created', 'in_transit', 'delivered', 'exception', 'unknown')),
  CONSTRAINT brain_parcel_tracking_shipper_check
    CHECK (btrim(shipper) <> '' AND shipper = lower(btrim(shipper))),
  CONSTRAINT brain_parcel_tracking_number_check
    CHECK (tracking_number IS NULL OR btrim(tracking_number) <> ''),
  CONSTRAINT brain_parcel_tracking_dates_check
    CHECK (arrived_at IS NULL OR shipped_at IS NULL OR arrived_at >= shipped_at)
);

COMMENT ON TABLE public.brain_parcel_tracking IS
  'Plan 31: manual inbound tracking, one row per parcel import. Written only by brain-ebay-pulse mode parcel_tracking_save. Admin read; service role write.';

CREATE INDEX IF NOT EXISTS brain_parcel_tracking_status_idx
  ON public.brain_parcel_tracking (status, shipped_at);
CREATE INDEX IF NOT EXISTS brain_parcel_tracking_shipper_delivered_idx
  ON public.brain_parcel_tracking (shipper) WHERE status = 'delivered';

-- ---------------------------------------------------------------
-- 2. Receive checklist receipts
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.brain_parcel_receipts (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parcel_import_id      uuid NOT NULL REFERENCES public.parcel_imports(id) ON DELETE CASCADE,
  receipt_day           date NOT NULL DEFAULT ((now() AT TIME ZONE 'America/New_York')::date),
  counts                jsonb NOT NULL DEFAULT '{}'::jsonb,
  expected_units        integer NULL,
  counted_units         integer NULL,
  shortfall_units       integer NULL,
  damage_note           text NULL,
  actual_weight_grams   numeric(12,2) NULL,
  charged_grams         numeric(12,2) NULL,
  weight_delta_grams    numeric(12,2) NULL,
  saved_by              uuid NULL,
  dedupe_key            text NOT NULL,
  created_at            timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT brain_parcel_receipts_dedupe_key UNIQUE (dedupe_key),
  CONSTRAINT brain_parcel_receipts_counts_check
    CHECK (jsonb_typeof(counts) = 'object'),
  CONSTRAINT brain_parcel_receipts_units_check
    CHECK (COALESCE(expected_units, 0) >= 0 AND COALESCE(counted_units, 0) >= 0
           AND COALESCE(shortfall_units, 0) >= 0),
  CONSTRAINT brain_parcel_receipts_weight_check
    CHECK (COALESCE(actual_weight_grams, 0) >= 0 AND COALESCE(charged_grams, 0) >= 0),
  CONSTRAINT brain_parcel_receipts_dedupe_check
    CHECK (btrim(dedupe_key) <> '')
);

COMMENT ON TABLE public.brain_parcel_receipts IS
  'Plan 31: phone receive checklist (counts by parcel_import_items.id, damage, weight, charged grams, delta). Append only, dedupe parcel-receipt:<import>:<eastern day>. Never changes stock; Receive stays the existing admin RPC by a person''s tap.';

CREATE INDEX IF NOT EXISTS brain_parcel_receipts_import_idx
  ON public.brain_parcel_receipts (parcel_import_id, created_at DESC);

-- ---------------------------------------------------------------
-- 3. RLS and grants
-- ---------------------------------------------------------------
ALTER TABLE public.brain_parcel_tracking ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.brain_parcel_receipts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS brain_parcel_tracking_admin_select ON public.brain_parcel_tracking;
CREATE POLICY brain_parcel_tracking_admin_select ON public.brain_parcel_tracking
  FOR SELECT TO authenticated USING (COALESCE(public.is_admin(), false));
DROP POLICY IF EXISTS brain_parcel_tracking_service_all ON public.brain_parcel_tracking;
CREATE POLICY brain_parcel_tracking_service_all ON public.brain_parcel_tracking
  FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS brain_parcel_receipts_admin_select ON public.brain_parcel_receipts;
CREATE POLICY brain_parcel_receipts_admin_select ON public.brain_parcel_receipts
  FOR SELECT TO authenticated USING (COALESCE(public.is_admin(), false));
DROP POLICY IF EXISTS brain_parcel_receipts_service_all ON public.brain_parcel_receipts;
CREATE POLICY brain_parcel_receipts_service_all ON public.brain_parcel_receipts
  FOR ALL TO service_role USING (true) WITH CHECK (true);

REVOKE ALL ON TABLE public.brain_parcel_tracking FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.brain_parcel_receipts FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.brain_parcel_tracking TO authenticated;
GRANT SELECT ON TABLE public.brain_parcel_receipts TO authenticated;
GRANT ALL ON TABLE public.brain_parcel_tracking TO service_role;
GRANT ALL ON TABLE public.brain_parcel_receipts TO service_role;
