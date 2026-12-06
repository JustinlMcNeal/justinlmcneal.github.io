-- ================================================================
-- KK Brain notifications — admin bell inbox (brain/03-notifications phase 2)
-- One row per Brain item per day. Written by the daily build job
-- (service role, phase 3); read/dismissed/acted by Justin in the admin bell.
-- OWNER-RUN: Justin applies this to live after review. Not auto-applied.
-- ================================================================

CREATE TABLE IF NOT EXISTS public.brain_notifications (
  id                uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  dedupe_key        text          NOT NULL,
  theme             text          NOT NULL,
  severity          text,
  sku               text,
  title             text          NOT NULL,
  detail            text,
  propose           text,
  payload           jsonb         NOT NULL DEFAULT '{}'::jsonb,
  created_for_date  date          NOT NULL,
  created_at        timestamptz   NOT NULL DEFAULT now(),
  dismissed_at      timestamptz,
  acted_at          timestamptz,
  CONSTRAINT brain_notifications_dedupe_key_key UNIQUE (dedupe_key)
);

COMMENT ON TABLE public.brain_notifications IS
  'KK Brain admin bell items (eBay Pulse v1). Service role writes; admin reads/dismisses. dedupe_key = <created_for_date>:<item id>.';

-- Bell query: today''s open items.
CREATE INDEX IF NOT EXISTS brain_notifications_open_by_date_idx
  ON public.brain_notifications (created_for_date)
  WHERE dismissed_at IS NULL AND acted_at IS NULL;

ALTER TABLE public.brain_notifications ENABLE ROW LEVEL SECURITY;

-- No public access.
REVOKE ALL ON TABLE public.brain_notifications FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.brain_notifications FROM authenticated;
GRANT SELECT, UPDATE ON TABLE public.brain_notifications TO authenticated;
GRANT ALL ON TABLE public.brain_notifications TO service_role;

-- Admin-only read.
DROP POLICY IF EXISTS brain_notifications_admin_select ON public.brain_notifications;
CREATE POLICY brain_notifications_admin_select
  ON public.brain_notifications
  FOR SELECT TO authenticated
  USING (COALESCE(public.is_admin(), false));

-- Admin-only update (dismiss / act).
DROP POLICY IF EXISTS brain_notifications_admin_update ON public.brain_notifications;
CREATE POLICY brain_notifications_admin_update
  ON public.brain_notifications
  FOR UPDATE TO authenticated
  USING (COALESCE(public.is_admin(), false))
  WITH CHECK (COALESCE(public.is_admin(), false));

-- Service role writes (daily build job).
DROP POLICY IF EXISTS brain_notifications_service_role_all ON public.brain_notifications;
CREATE POLICY brain_notifications_service_role_all
  ON public.brain_notifications
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);
