-- ================================================================
-- KK Brain safe acts — act log (brain/04-safe-acts phase 2)
-- One row per safe act attempt from the admin bell: preview, apply,
-- failure, or undo. Written only by the brain-safe-act edge function
-- (service role, phases 3-4); read by Justin in the bell's "Recent acts".
-- NOT APPLIED: Auto applies this to live in phase 6 (owner go).
-- ================================================================

CREATE TABLE IF NOT EXISTS public.brain_act_log (
  id                uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  notification_id   uuid,
  act_type          text          NOT NULL,
  product_id        uuid,
  variant_id        uuid,
  sku               text,
  before_qty        integer,
  after_qty         integer,
  sync_run_id       uuid,
  status            text          NOT NULL,
  undo_of           uuid,
  error             text,
  created_at        timestamptz   NOT NULL DEFAULT now(),
  created_by        uuid,
  CONSTRAINT brain_act_log_status_check
    CHECK (status IN ('previewed', 'applied', 'failed', 'undone'))
);

COMMENT ON TABLE public.brain_act_log IS
  'KK Brain safe acts audit log (v1: lower-only eBay qty). Service role writes via brain-safe-act; admin reads. status = previewed|applied|failed|undone; undo_of points at the applied row an undo reverses. Daily cap counts rows from here.';

-- Daily cap + recent-acts list.
CREATE INDEX IF NOT EXISTS brain_act_log_created_at_idx
  ON public.brain_act_log (created_at);

ALTER TABLE public.brain_act_log ENABLE ROW LEVEL SECURITY;

-- No public access; authenticated gets read only (RLS limits it to admins).
REVOKE ALL ON TABLE public.brain_act_log FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.brain_act_log FROM authenticated;
GRANT SELECT ON TABLE public.brain_act_log TO authenticated;
GRANT ALL ON TABLE public.brain_act_log TO service_role;

-- Admin-only read.
DROP POLICY IF EXISTS brain_act_log_admin_select ON public.brain_act_log;
CREATE POLICY brain_act_log_admin_select
  ON public.brain_act_log
  FOR SELECT TO authenticated
  USING (COALESCE(public.is_admin(), false));

-- Service role writes (brain-safe-act function).
DROP POLICY IF EXISTS brain_act_log_service_role_all ON public.brain_act_log;
CREATE POLICY brain_act_log_service_role_all
  ON public.brain_act_log
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);
