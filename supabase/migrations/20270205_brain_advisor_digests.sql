-- ================================================================
-- KK Brain Advisor — weekly digests (brain/18-advisor phase 2)
-- One row per week: Smojo's heavy suggestions digest (process, tools,
-- gate-raise sentences, usage and cost, what worked and what failed).
-- Suggestions only; nothing here writes back to settings or gates.
-- Written by service role (Smojo via brain-exec-sql, phase 7); admin reads.
-- notification_id points at the theme 'advisor' brain_notifications bell.
-- NOT APPLIED: Smojo applies this to live in phase 6 (gated, standing go).
-- ================================================================

CREATE TABLE IF NOT EXISTS public.brain_advisor_digests (
  id                uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  week_start        date          NOT NULL,
  body              text          NOT NULL,
  suggestions       jsonb         NOT NULL DEFAULT '[]'::jsonb,
  usage_class       text          NOT NULL DEFAULT 'heavy',
  status            text          NOT NULL DEFAULT 'draft',
  notification_id   uuid,
  created_at        timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT brain_advisor_digests_week_start_key UNIQUE (week_start),
  CONSTRAINT brain_advisor_digests_status_check
    CHECK (status IN ('draft', 'published')),
  CONSTRAINT brain_advisor_digests_usage_class_check
    CHECK (usage_class IN ('light', 'heavy'))
);

COMMENT ON TABLE public.brain_advisor_digests IS
  'KK Brain Advisor weekly digest (plan 18). One row per week_start. status = draft|published; usage_class defaults heavy. notification_id = the advisor bell in brain_notifications. Suggestions only. Service role writes; admin reads.';

-- Recent-digests list (brainAdvisor.js reads published, newest first).
CREATE INDEX IF NOT EXISTS brain_advisor_digests_created_at_idx
  ON public.brain_advisor_digests (created_at);

ALTER TABLE public.brain_advisor_digests ENABLE ROW LEVEL SECURITY;

-- No public access; authenticated gets read only (RLS limits it to admins).
REVOKE ALL ON TABLE public.brain_advisor_digests FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.brain_advisor_digests FROM authenticated;
GRANT SELECT ON TABLE public.brain_advisor_digests TO authenticated;
GRANT ALL ON TABLE public.brain_advisor_digests TO service_role;

-- Admin-only read.
DROP POLICY IF EXISTS brain_advisor_digests_admin_select ON public.brain_advisor_digests;
CREATE POLICY brain_advisor_digests_admin_select
  ON public.brain_advisor_digests
  FOR SELECT TO authenticated
  USING (COALESCE(public.is_admin(), false));

-- Service role writes (Smojo phase 7 publish).
DROP POLICY IF EXISTS brain_advisor_digests_service_role_all ON public.brain_advisor_digests;
CREATE POLICY brain_advisor_digests_service_role_all
  ON public.brain_advisor_digests
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);
