-- ================================================================
-- KK Brain support drafts — schema (brain/12-support-drafts phase 2)
-- One row per buyer message turned into a reply draft (paste or
-- Message API ingest). Drafts are written only by brain-ebay-pulse
-- mode:"support" and brain-safe-act mode:"support_send" (service role);
-- Justin reads them on Brain #support. Nothing here sends anything.
-- NOT APPLIED: gated phase 12 applies via brain-exec-sql.mjs (owner go).
-- Status moves enforced by the BEFORE trigger below:
--   draft    -> approved | rejected | copied | expired
--   approved -> sent | copied | rejected
--   sent / copied / rejected / expired are terminal.
-- RLS pattern copied from 20261117_brain_act_log.sql; view pattern
-- from 20261208_brain_decisions.sql (security_invoker).
-- Re-apply safe: IF NOT EXISTS / DROP ... IF EXISTS / CREATE OR REPLACE.
-- ================================================================

-- ----------------------------------------------------------------
-- 1. brain_support_drafts
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.brain_support_drafts (
  id                uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  source            text          NOT NULL DEFAULT 'paste',
  platform          text          NOT NULL DEFAULT 'ebay',
  external_id       text,
  conversation_id   text,
  item_id           text,
  order_ref         text,
  sku               text,
  buyer_text        text          NOT NULL,
  draft_text        text,
  order_context     jsonb         NOT NULL DEFAULT '{}'::jsonb,
  status            text          NOT NULL DEFAULT 'draft',
  status_note       text,
  decision_id       uuid,
  notification_id   uuid,
  error             text,
  is_test           boolean       NOT NULL DEFAULT false,
  created_at        timestamptz   NOT NULL DEFAULT now(),
  updated_at        timestamptz   NOT NULL DEFAULT now(),
  approved_at       timestamptz,
  approved_by       uuid,
  CONSTRAINT brain_support_drafts_source_check
    CHECK (source IN ('paste', 'api')),
  CONSTRAINT brain_support_drafts_status_check
    CHECK (status IN ('draft', 'approved', 'sent', 'copied', 'rejected', 'expired'))
);

COMMENT ON TABLE public.brain_support_drafts IS
  'KK Brain support drafts: one row per buyer message (source paste|api) with a template reply draft and order_context. status = draft|approved|sent|copied|rejected|expired; legal moves enforced by brain_support_drafts_status_guard. decision_id / notification_id are plain uuid links (no FK). Service role writes via brain-ebay-pulse mode support / brain-safe-act mode support_send; admin reads. Evidence/decisions store id + status only, never buyer_text.';

-- Ingest dedupe: one row per platform message id.
CREATE UNIQUE INDEX IF NOT EXISTS brain_support_drafts_platform_external_uidx
  ON public.brain_support_drafts (platform, external_id)
  WHERE external_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS brain_support_drafts_status_created_idx
  ON public.brain_support_drafts (status, created_at DESC);
CREATE INDEX IF NOT EXISTS brain_support_drafts_decision_id_idx
  ON public.brain_support_drafts (decision_id);
CREATE INDEX IF NOT EXISTS brain_support_drafts_conversation_id_idx
  ON public.brain_support_drafts (conversation_id);

-- ----------------------------------------------------------------
-- 2. Status guard (BEFORE INSERT OR UPDATE)
-- ----------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.brain_support_drafts_status_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status IS DISTINCT FROM 'draft' THEN
      RAISE EXCEPTION 'brain_support_drafts: new rows must start as draft (got %)', NEW.status
        USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;

  NEW.updated_at := now();

  IF NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NEW;
  END IF;

  IF NOT (
       (OLD.status = 'draft'    AND NEW.status IN ('approved', 'rejected', 'copied', 'expired'))
    OR (OLD.status = 'approved' AND NEW.status IN ('sent', 'copied', 'rejected'))
  ) THEN
    RAISE EXCEPTION 'brain_support_drafts: illegal status move % -> %', OLD.status, NEW.status
      USING ERRCODE = 'check_violation';
  END IF;

  IF NEW.status = 'approved' AND NEW.approved_at IS NULL THEN
    NEW.approved_at := now();
  END IF;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.brain_support_drafts_status_guard() IS
  'KK Brain support drafts guard: inserts start as draft; draft -> approved|rejected|copied|expired; approved -> sent|copied|rejected; sent/copied/rejected/expired terminal. Bumps updated_at.';

REVOKE ALL ON FUNCTION public.brain_support_drafts_status_guard() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS brain_support_drafts_status_guard_trg ON public.brain_support_drafts;
CREATE TRIGGER brain_support_drafts_status_guard_trg
  BEFORE INSERT OR UPDATE ON public.brain_support_drafts
  FOR EACH ROW
  EXECUTE FUNCTION public.brain_support_drafts_status_guard();

-- ----------------------------------------------------------------
-- 3. RLS (act-log pattern: admin SELECT, service_role all, anon none)
--    Status writes go through Edge modes; no authenticated UPDATE.
-- ----------------------------------------------------------------
ALTER TABLE public.brain_support_drafts ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.brain_support_drafts FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.brain_support_drafts FROM authenticated;
GRANT SELECT ON TABLE public.brain_support_drafts TO authenticated;
GRANT ALL ON TABLE public.brain_support_drafts TO service_role;

DROP POLICY IF EXISTS brain_support_drafts_admin_select ON public.brain_support_drafts;
CREATE POLICY brain_support_drafts_admin_select
  ON public.brain_support_drafts
  FOR SELECT TO authenticated
  USING (COALESCE(public.is_admin(), false));

DROP POLICY IF EXISTS brain_support_drafts_service_role_all ON public.brain_support_drafts;
CREATE POLICY brain_support_drafts_service_role_all
  ON public.brain_support_drafts
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

-- ----------------------------------------------------------------
-- 4. Queue view (security_invoker: caller's RLS applies)
--    Open = draft | approved, real rows only.
-- ----------------------------------------------------------------
CREATE OR REPLACE VIEW public.v_brain_support_queue
  WITH (security_invoker = true) AS
SELECT
  s.*,
  (now()::date - (s.created_at AT TIME ZONE 'UTC')::date)::integer AS days_open
FROM public.brain_support_drafts s
WHERE NOT s.is_test
  AND s.status IN ('draft', 'approved');

COMMENT ON VIEW public.v_brain_support_queue IS
  'KK Brain open support drafts (draft|approved), test rows excluded, with days_open. security_invoker; admin only via table RLS.';

REVOKE ALL ON TABLE public.v_brain_support_queue FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.v_brain_support_queue FROM authenticated;
GRANT SELECT ON TABLE public.v_brain_support_queue TO authenticated;
GRANT SELECT ON TABLE public.v_brain_support_queue TO service_role;
