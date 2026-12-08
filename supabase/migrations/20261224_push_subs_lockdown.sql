-- 20261224_push_subs_lockdown.sql
-- Lock down public.push_subscriptions so only the service role (send-push-notification
-- register_admin_device mode) can set or keep is_admin = true.
--
-- Before: policy anon_update_own_push_sub (UPDATE, anon, USING true, WITH CHECK true) let anyone with the
-- public anon key flip is_admin on any row. push_subscriptions_public_insert let anon/authenticated insert
-- rows with is_admin = true. anon/authenticated also held table-level SELECT/UPDATE/DELETE/TRUNCATE grants.
--
-- After:
--   * anon_update_own_push_sub dropped. anon has no UPDATE/DELETE policy, so anon cannot update or delete.
--   * public insert kept for customer opt-in (old cached pwa.js), but WITH CHECK requires is_admin = false.
--   * BEFORE INSERT OR UPDATE trigger forces is_admin = false (insert) / OLD.is_admin (update) unless the
--     effective role is service_role, postgres or supabase_admin. This also binds signed-in admins.
--   * anon: SELECT, UPDATE, DELETE, TRUNCATE revoked (keeps INSERT). authenticated: TRUNCATE revoked.
--   Customer refresh/unsubscribe move to send-push-notification modes upsert_subscription / unsubscribe.
-- Apply: node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20261224_push_subs_lockdown.sql
-- Rollback: scripts/supabase/push-subs-lockdown-rollback.sql

DROP POLICY IF EXISTS anon_update_own_push_sub ON public.push_subscriptions;

DROP POLICY IF EXISTS push_subscriptions_public_insert ON public.push_subscriptions;
CREATE POLICY push_subscriptions_public_insert ON public.push_subscriptions
  FOR INSERT TO anon, authenticated
  WITH CHECK (
    endpoint IS NOT NULL
    AND length(btrim(endpoint)) > 8
    AND COALESCE(is_admin, false) = false
  );

CREATE OR REPLACE FUNCTION public.push_subscriptions_guard_is_admin()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF current_user IN ('service_role', 'postgres', 'supabase_admin') THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.is_admin := false;
  ELSE
    NEW.is_admin := OLD.is_admin;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.push_subscriptions_guard_is_admin() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_push_subscriptions_guard_is_admin ON public.push_subscriptions;
CREATE TRIGGER trg_push_subscriptions_guard_is_admin
  BEFORE INSERT OR UPDATE ON public.push_subscriptions
  FOR EACH ROW
  EXECUTE FUNCTION public.push_subscriptions_guard_is_admin();

REVOKE SELECT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.push_subscriptions FROM anon;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON public.push_subscriptions FROM authenticated;