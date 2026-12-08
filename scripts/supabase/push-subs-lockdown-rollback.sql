-- Rollback for supabase/migrations/20261224_push_subs_lockdown.sql
-- Restores the previous (insecure) anon update policy and grants. Use only if the lockdown breaks something.
-- Apply: node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/push-subs-lockdown-rollback.sql

DROP TRIGGER IF EXISTS trg_push_subscriptions_guard_is_admin ON public.push_subscriptions;
DROP FUNCTION IF EXISTS public.push_subscriptions_guard_is_admin();

DROP POLICY IF EXISTS push_subscriptions_public_insert ON public.push_subscriptions;
CREATE POLICY push_subscriptions_public_insert ON public.push_subscriptions
  FOR INSERT TO anon, authenticated
  WITH CHECK (endpoint IS NOT NULL AND length(btrim(endpoint)) > 8);

DROP POLICY IF EXISTS anon_update_own_push_sub ON public.push_subscriptions;
CREATE POLICY anon_update_own_push_sub ON public.push_subscriptions
  FOR UPDATE TO anon
  USING (true)
  WITH CHECK (true);

GRANT SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.push_subscriptions TO anon;
GRANT TRUNCATE, REFERENCES, TRIGGER ON public.push_subscriptions TO authenticated;