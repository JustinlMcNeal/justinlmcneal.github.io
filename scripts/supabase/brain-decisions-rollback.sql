-- ================================================================
-- KK Brain decision log — ROLLBACK (brain/05-decision-log phase 9)
-- RUN ONLY ON OWNER REQUEST (Justin), or by Auto in phase 11 only if
-- the schema is half-applied and unusable (README stop rules).
--
-- Undoes 20261210 / 20261209 / 20261208 in reverse dependency order:
--   1. triggers  2. functions (RPC + trigger functions)  3. views
--   4. decision_id columns (+ indexes) on brain_act_log and
--      brain_notifications  5. brain_metric_snapshots,
--      brain_decision_events, brain_decisions
-- Bell (brain_notifications) and act-log (brain_act_log) rows are
-- untouched: only their added decision_id column is dropped. All
-- decision history (decisions, events, snapshots) is lost.
-- Idempotent: every DROP uses IF EXISTS. One transaction.
-- ================================================================

BEGIN;

-- 1. Triggers
DROP TRIGGER IF EXISTS brain_notifications_owner_move    ON public.brain_notifications;
DROP TRIGGER IF EXISTS brain_notifications_link_decision ON public.brain_notifications;
DROP TRIGGER IF EXISTS brain_decisions_write_event       ON public.brain_decisions;
DROP TRIGGER IF EXISTS brain_decisions_guard             ON public.brain_decisions;

-- 2. Functions
DROP FUNCTION IF EXISTS public.brain_expire_open_decisions(date, text[], boolean);
DROP FUNCTION IF EXISTS public.brain_notifications_owner_move();
DROP FUNCTION IF EXISTS public.brain_notifications_link_decision();
DROP FUNCTION IF EXISTS public.brain_decisions_write_event();
DROP FUNCTION IF EXISTS public.brain_decisions_guard();

-- 3. Views
DROP VIEW IF EXISTS public.v_brain_decisions_open;
DROP VIEW IF EXISTS public.v_brain_decisions_recent;

-- 4. decision_id links (indexes, then columns)
DROP INDEX IF EXISTS public.brain_act_log_decision_id_idx;
ALTER TABLE IF EXISTS public.brain_act_log DROP COLUMN IF EXISTS decision_id;

DROP INDEX IF EXISTS public.brain_notifications_decision_id_idx;
ALTER TABLE IF EXISTS public.brain_notifications DROP COLUMN IF EXISTS decision_id;

-- 5. Tables (children first)
DROP TABLE IF EXISTS public.brain_metric_snapshots;
DROP TABLE IF EXISTS public.brain_decision_events;
DROP TABLE IF EXISTS public.brain_decisions;

COMMIT;
