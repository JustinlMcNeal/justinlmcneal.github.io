-- ================================================================
-- KK Brain trust and seatbelts — rollback
-- (brain/09-trust-and-seatbelts phase 5)
-- Undoes supabase/migrations/20261222_brain_settings.sql and the 8 AM
-- heartbeat cron (scripts/supabase/brain-heartbeat-cron.sql). Owner-run only:
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-settings-rollback.sql
--
-- WARNING: after this runs, brain-safe-act fails closed (settings_unavailable)
-- and refuses every preview/confirm/undo until the migration is re-applied
-- or the functions are redeployed from a pre-plan-09 snapshot. Leaves the
-- 7 AM brain-notifications-build-7am-et job untouched.
-- ================================================================

-- 1) Unschedule the 8 AM ET heartbeat job if present.
DO $rb$
BEGIN
  IF to_regclass('cron.job') IS NOT NULL
     AND EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'brain-pulse-heartbeat-8am-et') THEN
    PERFORM cron.unschedule('brain-pulse-heartbeat-8am-et');
  END IF;
END
$rb$;

-- 2) Drop the health RPC.
DROP FUNCTION IF EXISTS public.brain_check_morning_pulse_health(timestamptz);

-- 3) Drop the settings table (policies drop with it).
DROP TABLE IF EXISTS public.brain_settings;
