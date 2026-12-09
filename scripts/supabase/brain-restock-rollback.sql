-- ================================================================
-- KK Brain restock and parcel - rollback
-- (brain/13-restock-parcel phase 4)
-- Undoes supabase/migrations/20261225_brain_restock_cover.sql:
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-restock-rollback.sql
--
-- Drops only the two plan 13 helpers. Leaves the old
-- parcel_planner_restock_suggestions helper untouched.
--
-- NOTE: the optional Plan 11 seed row brain_push_prefs(theme = 'restock')
-- may remain. It is harmless (no sensor emits theme restock once the
-- loader is gone). Delete it by hand only if you also want the prefs
-- table back to its 10 seed themes:
--   DELETE FROM public.brain_push_prefs WHERE theme = 'restock';
-- ================================================================

BEGIN;

DROP FUNCTION IF EXISTS public.brain_restock_cover(integer);
DROP FUNCTION IF EXISTS public.brain_restock_cash_cap();

COMMIT;
