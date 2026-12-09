-- ================================================================
-- KK Brain support drafts - rollback
-- (brain/12-support-drafts phase 4)
-- Undoes supabase/migrations/20261226_brain_support_drafts.sql. Owner-run only:
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-support-rollback.sql
--
-- WARNING: deletes every support draft row (paste + ingest). brain_decisions
-- and brain_notifications rows that point at drafts stay (plain uuid
-- links, never DELETE decisions). After this runs, brain-ebay-pulse
-- mode:"support" and brain-safe-act mode:"support_send" fail until the
-- migration is re-applied. Reverse order of the migration.
-- ================================================================

-- 1) Queue view first (depends on the table).
DROP VIEW IF EXISTS public.v_brain_support_queue;

-- 2) Status guard trigger, then its function.
DROP TRIGGER IF EXISTS brain_support_drafts_status_guard_trg ON public.brain_support_drafts;
DROP FUNCTION IF EXISTS public.brain_support_drafts_status_guard();

-- 3) Table (policies + indexes drop with it).
DROP TABLE IF EXISTS public.brain_support_drafts;
