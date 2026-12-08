-- ================================================================
-- KK Brain push and chat - rollback
-- (brain/11-push-and-chat phase 4)
-- Undoes supabase/migrations/20261223_brain_push_prefs.sql. Owner-run only:
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-push-rollback.sql
--
-- WARNING: after this runs, send-push-notification cannot read prefs, so
-- every themed Brain push is skipped (prefs_unavailable - fail closed) and
-- mode:"prefs" fails. Stripe order pushes (no theme) keep working.
-- ================================================================

-- 1) Drop the push prefs table (policies drop with it).
DROP TABLE IF EXISTS public.brain_push_prefs;

-- 2) LAST RESORT ONLY - left commented on purpose.
-- Dropping email_fallback makes brain-ebay-pulse mode:"send" read an
-- undefined flag and brain-safe-act settings_update reject/ignore it until
-- functions are redeployed from a pre-plan-11 snapshot. Only uncomment if
-- the column itself is broken; otherwise leave it (default true = email on).
-- ALTER TABLE public.brain_settings DROP COLUMN IF EXISTS email_fallback;
