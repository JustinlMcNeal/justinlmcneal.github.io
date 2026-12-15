-- ================================================================
-- KK Brain cashflow forecast - cash alert settings
-- (brain/37-cashflow-forecast phase 2)
--
-- Phase 1 found brain_settings has no cash_alerts_enabled /
-- alert_runway_days, so this adds them:
--   cash_alerts_enabled boolean NOT NULL DEFAULT false
--   alert_runway_days   integer NOT NULL DEFAULT 30 (1..365)
-- Turning alerts on or inserting a cashflow bell is a write, not a phase;
-- this file never sets the flag true.
-- No authenticated UPDATE grant here; admins keep read-only access via the
-- existing brain_settings policies. Changes go through brain-safe-act.
--
-- NOT APPLIED: phase 5 applies via
--   node scripts/supabase/brain-exec-sql.mjs --file <this file>
-- (never supabase db push). Idempotent: ADD COLUMN IF NOT EXISTS.
-- Rollback:
--   ALTER TABLE public.brain_settings DROP COLUMN IF EXISTS cash_alerts_enabled;
--   ALTER TABLE public.brain_settings DROP COLUMN IF EXISTS alert_runway_days;
-- ================================================================

ALTER TABLE public.brain_settings
  ADD COLUMN IF NOT EXISTS cash_alerts_enabled boolean NOT NULL DEFAULT false;

ALTER TABLE public.brain_settings
  ADD COLUMN IF NOT EXISTS alert_runway_days integer NOT NULL DEFAULT 30
  CHECK (alert_runway_days BETWEEN 1 AND 365);

COMMENT ON COLUMN public.brain_settings.cash_alerts_enabled IS
  'Cashflow alerts (plan 37). Default off. Flipping on is an owner write, not a phase.';
COMMENT ON COLUMN public.brain_settings.alert_runway_days IS
  'Cashflow alert threshold in coverage days (plan 37). Default 30. Read-only to authenticated.';
