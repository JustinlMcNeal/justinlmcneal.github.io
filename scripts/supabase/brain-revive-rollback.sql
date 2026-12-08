-- ================================================================
-- KK Brain revive workflow - rollback
-- (brain/08-revive-workflow phase 4)
-- Drops the read-only board view added by
-- supabase/migrations/20261221_brain_revive_board.sql. No tables or
-- columns to undo (the plan adds none). Owner-run only:
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-revive-rollback.sql
-- ================================================================

DROP VIEW IF EXISTS public.v_brain_revive_board;
