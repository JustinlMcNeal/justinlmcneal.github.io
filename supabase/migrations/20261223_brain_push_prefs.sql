-- ================================================================
-- KK Brain push and chat — push prefs + email_fallback
-- (brain/11-push-and-chat phase 2)
--
-- 1) public.brain_push_prefs: one row per Brain theme with an enabled
--    switch for admin Web Push digests. send-push-notification reads it
--    (fail closed: unreadable prefs or all matched themes disabled = skip
--    themed push). Toggles go through send-push-notification mode:"prefs"
--    as service_role — authenticated has SELECT only (admin RLS), zero writes.
-- 2) public.brain_settings.email_fallback: gates brain-ebay-pulse
--    mode:"send" (Pulse email). Default true; flipped to false via
--    brain-safe-act settings_update only after phase 11 smoke sent >= 1.
--
-- NOT APPLIED: Smojo applies this to live in gated phase 10 via
-- node scripts/supabase/brain-exec-sql.mjs (never supabase db push).
-- Requires 20261222_brain_settings.sql (Plan 09) applied first.
-- Idempotent: IF NOT EXISTS / ON CONFLICT DO NOTHING / DROP POLICY IF EXISTS.
-- Rollback: scripts/supabase/brain-push-rollback.sql (phase 4).
-- ================================================================

-- ----------------------------------------------------------------
-- 1) Push prefs table
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.brain_push_prefs (
  id          uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  theme       text          NOT NULL UNIQUE,
  enabled     boolean       NOT NULL DEFAULT true,
  updated_at  timestamptz   NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.brain_push_prefs IS
  'KK Brain admin push prefs: one row per theme (stock_sync, multi_buy, listing_health, ads, soft_profit, revive, velocity, support, health, experiment). Only severity=action items push, as one digest per store run, when a matched theme is enabled. Unknown theme or unreadable prefs = no themed push (fail closed). Service role writes via send-push-notification mode:"prefs"; admin reads.';

-- Seed: ten themes, all enabled.
INSERT INTO public.brain_push_prefs (theme, enabled)
VALUES
  ('stock_sync',     true),
  ('multi_buy',      true),
  ('listing_health', true),
  ('ads',            true),
  ('soft_profit',    true),
  ('revive',         true),
  ('velocity',       true),
  ('support',        true),
  ('health',         true),
  ('experiment',     true)
ON CONFLICT (theme) DO NOTHING;

-- ----------------------------------------------------------------
-- RLS (copied from 20261117_brain_act_log.sql)
-- ----------------------------------------------------------------
ALTER TABLE public.brain_push_prefs ENABLE ROW LEVEL SECURITY;

-- No public access; authenticated gets read only (RLS limits it to admins).
REVOKE ALL ON TABLE public.brain_push_prefs FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.brain_push_prefs FROM authenticated;
GRANT SELECT ON TABLE public.brain_push_prefs TO authenticated;
GRANT ALL ON TABLE public.brain_push_prefs TO service_role;

-- Admin-only read (Plan 10 Usage tab prefs subsection).
DROP POLICY IF EXISTS brain_push_prefs_admin_select ON public.brain_push_prefs;
CREATE POLICY brain_push_prefs_admin_select
  ON public.brain_push_prefs
  FOR SELECT TO authenticated
  USING (COALESCE(public.is_admin(), false));

-- Service role writes (send-push-notification mode:"prefs").
DROP POLICY IF EXISTS brain_push_prefs_service_role_all ON public.brain_push_prefs;
CREATE POLICY brain_push_prefs_service_role_all
  ON public.brain_push_prefs
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

-- ----------------------------------------------------------------
-- 2) email_fallback on Plan 09 brain_settings (gates mode:"send" only)
-- ----------------------------------------------------------------
ALTER TABLE public.brain_settings
  ADD COLUMN IF NOT EXISTS email_fallback boolean NOT NULL DEFAULT true;

COMMENT ON COLUMN public.brain_settings.email_fallback IS
  'When false, brain-ebay-pulse mode:"send" skips sendPulseEmail. Default true; set false via settings_update only after an admin push smoke returns sent >= 1.';
