-- ================================================================
-- KK Brain decision log — triggers, guard and expiry RPC
-- (brain/05-decision-log phase 3)
-- NOT APPLIED: Auto applies this to live in phase 11 (standing go),
-- right after 20261208_brain_decisions.sql. Backfill (phase 4,
-- 20261210_brain_decisions_backfill.sql) runs after this so its status
-- moves go through the guard and write events.
--
-- (a) brain_decisions_guard           BEFORE INSERT OR UPDATE on brain_decisions
--     Rejects any status move outside the README legal-move table, sets
--     updated_at, decided_at (first move past proposed), decided_by.
-- (b) brain_decisions_write_event     AFTER INSERT OR UPDATE OF status
--     Appends one brain_decision_events row per insert / status change.
-- (c) brain_notifications_link_decision  AFTER INSERT (and UPDATE OF decision_id)
--     on brain_notifications: sets brain_decisions.notification_id.
-- (d) brain_notifications_owner_move  AFTER UPDATE OF dismissed_at, acted_at
--     on brain_notifications: proposed -> dismissed (owner_dismiss) /
--     proposed -> approved (owner_act_link). Never raises.
-- (e) brain_expire_open_decisions(p_today, p_live_issue_keys, p_apply_cleared)
--     service_role only. Expires proposed rows (aged_out / cleared).
--
-- Legal moves (README lock; everything else rejected):
--   proposed -> approved | dismissed | expired
--   approved -> acted | failed | inconclusive
--   acted    -> reverted | inconclusive
--   failed   -> approved | inconclusive
--   reverted -> approved
--   dismissed, expired, inconclusive are terminal.
--
-- Every function sets search_path = public. Re-apply safe:
-- CREATE OR REPLACE FUNCTION + DROP TRIGGER IF EXISTS.
-- ================================================================

-- ----------------------------------------------------------------
-- (a) Guard: legal moves + timestamps
-- ----------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.brain_decisions_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  NEW.updated_at := now();

  IF TG_OP = 'INSERT' THEN
    IF NEW.status IS DISTINCT FROM 'proposed' THEN
      NEW.decided_at := COALESCE(NEW.decided_at, now());
      IF v_uid IS NOT NULL THEN
        NEW.decided_by := v_uid;
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  -- UPDATE: only a real status change is a move.
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NOT (
         (OLD.status = 'proposed' AND NEW.status IN ('approved', 'dismissed', 'expired'))
      OR (OLD.status = 'approved' AND NEW.status IN ('acted', 'failed', 'inconclusive'))
      OR (OLD.status = 'acted'    AND NEW.status IN ('reverted', 'inconclusive'))
      OR (OLD.status = 'failed'   AND NEW.status IN ('approved', 'inconclusive'))
      OR (OLD.status = 'reverted' AND NEW.status = 'approved')
    ) THEN
      RAISE EXCEPTION 'brain_decisions: illegal status move % -> % (decision %)',
        OLD.status, NEW.status, OLD.id
        USING ERRCODE = 'check_violation';
    END IF;

    IF OLD.status = 'proposed' AND OLD.decided_at IS NULL THEN
      NEW.decided_at := now();
    END IF;

    IF v_uid IS NOT NULL THEN
      NEW.decided_by := v_uid;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS brain_decisions_guard ON public.brain_decisions;
CREATE TRIGGER brain_decisions_guard
  BEFORE INSERT OR UPDATE ON public.brain_decisions
  FOR EACH ROW
  EXECUTE FUNCTION public.brain_decisions_guard();

-- ----------------------------------------------------------------
-- (b) Event writer: one brain_decision_events row per insert and per
--     status change (from_status null on insert).
-- ----------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.brain_decisions_write_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.brain_decision_events
      (decision_id, from_status, to_status, by_user, note)
    VALUES
      (NEW.id, NULL, NEW.status, auth.uid(), NEW.status_note);
  ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO public.brain_decision_events
      (decision_id, from_status, to_status, by_user, note)
    VALUES
      (NEW.id, OLD.status, NEW.status, auth.uid(), NEW.status_note);
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS brain_decisions_write_event ON public.brain_decisions;
CREATE TRIGGER brain_decisions_write_event
  AFTER INSERT OR UPDATE OF status ON public.brain_decisions
  FOR EACH ROW
  EXECUTE FUNCTION public.brain_decisions_write_event();

-- ----------------------------------------------------------------
-- (c) Bell -> decision link: when a bell row carries decision_id, set
--     brain_decisions.notification_id (only if still null). Also fires
--     when decision_id is stamped later (pulse heal, backfill step 2).
--     Never raises: a link fault must not block storing the bell row.
-- ----------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.brain_notifications_link_decision()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  BEGIN
    IF NEW.decision_id IS NOT NULL
       AND (TG_OP = 'INSERT' OR OLD.decision_id IS DISTINCT FROM NEW.decision_id) THEN
      UPDATE public.brain_decisions
         SET notification_id = NEW.id
       WHERE id = NEW.decision_id
         AND notification_id IS NULL;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'brain_notifications_link_decision: bell % decision %: % (%)',
      NEW.id, NEW.decision_id, SQLERRM, SQLSTATE;
  END;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS brain_notifications_link_decision ON public.brain_notifications;
CREATE TRIGGER brain_notifications_link_decision
  AFTER INSERT OR UPDATE OF decision_id ON public.brain_notifications
  FOR EACH ROW
  EXECUTE FUNCTION public.brain_notifications_link_decision();

-- ----------------------------------------------------------------
-- (d) Owner bell clicks move the decision (no function in the path:
--     js/shared/adminNav.js mark() writes dismissed_at / acted_at).
--     dismissed_at null -> set: proposed -> dismissed (owner_dismiss)
--     acted_at     null -> set: proposed -> approved  (owner_act_link)
--     No-op once the decision is past proposed. Never raises.
-- ----------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.brain_notifications_owner_move()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  BEGIN
    IF NEW.decision_id IS NOT NULL THEN
      IF OLD.dismissed_at IS NULL AND NEW.dismissed_at IS NOT NULL THEN
        UPDATE public.brain_decisions
           SET status = 'dismissed',
               status_note = 'owner_dismiss'
         WHERE id = NEW.decision_id
           AND status = 'proposed';
      END IF;

      IF OLD.acted_at IS NULL AND NEW.acted_at IS NOT NULL THEN
        UPDATE public.brain_decisions
           SET status = 'approved',
               status_note = 'owner_act_link'
         WHERE id = NEW.decision_id
           AND status = 'proposed';
      END IF;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'brain_notifications_owner_move: bell % decision %: % (%)',
      NEW.id, NEW.decision_id, SQLERRM, SQLSTATE;
  END;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS brain_notifications_owner_move ON public.brain_notifications;
CREATE TRIGGER brain_notifications_owner_move
  AFTER UPDATE OF dismissed_at, acted_at ON public.brain_notifications
  FOR EACH ROW
  EXECUTE FUNCTION public.brain_notifications_owner_move();

-- ----------------------------------------------------------------
-- (e) Expiry RPC (service role only; called by brain-ebay-pulse store
--     in phase 8 with p_apply_cleared = false).
--     aged_out: proposed rows with ts older than 14 days before p_today.
--     cleared:  only when p_apply_cleared is true and p_live_issue_keys
--               is not null: proposed rows with ts before p_today whose
--               issue_key is not in p_live_issue_keys.
--     Skips is_test rows. Returns the number of rows expired.
-- ----------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.brain_expire_open_decisions(
  p_today date,
  p_live_issue_keys text[],
  p_apply_cleared boolean
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_today   date := COALESCE(p_today, (now() AT TIME ZONE 'UTC')::date);
  v_aged    integer := 0;
  v_cleared integer := 0;
BEGIN
  UPDATE public.brain_decisions
     SET status = 'expired',
         status_note = 'aged_out'
   WHERE status = 'proposed'
     AND NOT is_test
     AND ts < ((v_today - 14)::timestamp AT TIME ZONE 'UTC');
  GET DIAGNOSTICS v_aged = ROW_COUNT;

  IF COALESCE(p_apply_cleared, false) AND p_live_issue_keys IS NOT NULL THEN
    UPDATE public.brain_decisions
       SET status = 'expired',
           status_note = 'cleared'
     WHERE status = 'proposed'
       AND NOT is_test
       AND issue_key IS NOT NULL
       AND ts < (v_today::timestamp AT TIME ZONE 'UTC')
       AND NOT (issue_key = ANY (p_live_issue_keys));
    GET DIAGNOSTICS v_cleared = ROW_COUNT;
  END IF;

  RETURN v_aged + v_cleared;
END;
$$;

COMMENT ON FUNCTION public.brain_expire_open_decisions(date, text[], boolean) IS
  'KK Brain: expire proposed decisions (aged_out after 14 days; cleared only when p_apply_cleared). Skips is_test. Service role only.';

-- ----------------------------------------------------------------
-- Grants: RPC is service_role only. Trigger functions are not callable
-- by API roles either (triggers still fire; EXECUTE is checked only at
-- CREATE TRIGGER time).
-- ----------------------------------------------------------------
REVOKE EXECUTE ON FUNCTION public.brain_expire_open_decisions(date, text[], boolean)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.brain_expire_open_decisions(date, text[], boolean)
  TO service_role;

REVOKE EXECUTE ON FUNCTION public.brain_decisions_guard()             FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.brain_decisions_write_event()       FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.brain_notifications_link_decision() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.brain_notifications_owner_move()    FROM PUBLIC, anon, authenticated;
